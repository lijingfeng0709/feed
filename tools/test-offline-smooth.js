"use strict";
/* 进入存档卡死修复回归：离线分片异步结算 / 进度提示 / 背包与面板缓存优化 */
const vm = require("vm"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");

let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log("OK   " + m); } else { fail++; console.log("FAIL " + m); } }

/* ================= A. 两版源码 / HTML 静态断言 ================= */
for (const V of ["2D版本", "1D版本"]) {
  const base = path.resolve(__dirname, "../../" + V);
  const src = (f) => fs.readFileSync(path.join(base, "js", f), "utf8");
  const bag = src("07-utils-bag.js"), attrs = src("10-attributes.js"), team = src("07b-team.js");
  const save = src("17-save.js"), auth = src("03-auth.js"), loop = src("18-loop.js");
  const html = fs.readFileSync(path.join(base, "index.html"), "utf8");
  ok(/let OFFLINE_SIM = false, SIM_PAUSED = false;/.test(bag) && /__pCacheReset/.test(bag), V + " 07-utils：离线/暂停/面板缓存全局状态就绪");
  ok(/function log\(m\) \{\s*if \(OFFLINE_SIM\) return;/.test(bag), V + " 07-utils：离线结算期间屏蔽日志刷屏");
  ok(/const _freeCur = .*WeakMap/.test(bag) && /_freeCur\.set\(sm, i\)/.test(bag), V + " 07-utils：背包空位查找使用游标缓存");
  ok(/if \(had > 0\) return true;/.test(bag), V + " 07-utils：已有物品累加跳过全背包槽位扫描");
  ok(/if \(__lvUp\) __pCacheReset\(\)/.test(bag), V + " 07-utils：技能升级清空离线面板缓存");
  ok(/if \(ups\) \{\s*__pCacheReset\(\)/.test(team), V + " 07b-team：英雄升级清空离线面板缓存");
  ok(/if \(__pCacheOn && __pCache\[i\]\) return __pCache\[i\];/.test(attrs) && /if \(__pCacheOn\) __pCache\[i\] = out;/.test(attrs), V + " 10-attributes：P() 离线缓存读写");
  ok(/if \(!LOGGED_IN \|\| !S \|\| SIM_PAUSED\) return;/.test(save), V + " 17-save：离线结算中阻止写入半成品存档");
  ok(/async function offline\(\)/.test(save) && /function showOfflineProgress/.test(save), V + " 17-save：离线结算已改为异步分片并带进度");
  ok(/await new Promise\(\(r\) => setTimeout\(r, 0\)\)/.test(save), V + " 17-save：离线分片定期让出主线程");
  ok(/const xpGain = Object\.assign\(\{\}, XP_GAIN \|\| \{\}\);\s*XP_GAIN = null;/.test(save), V + " 17-save：修复离线弹窗「获得经验」捕获时机");
  ok(/OFFLINE_SIM = false;\s*SIM_PAUSED = false;\s*__pCacheOn = false;/.test(save), V + " 17-save：finally 中恢复全局状态");
  ok(/Promise\.resolve\(offline\(\)\)\.then\(/.test(auth) && /try \{ saveGame\(\); \} catch \(e\) \{\}/.test(auth), V + " 03-auth：进入游戏异步结算并落盘离线收益");
  ok(/if \(!LOGGED_IN \|\| !S \|\| SIM_PAUSED\) return;/.test(loop) && /&& !SIM_PAUSED\) \{ fetchGlobalCfg/.test(loop), V + " 18-loop：离线结算期间暂停主循环与 60s 定时任务");
  ok(/id="offClose"/.test(html), V + " HTML：离线弹窗关闭按钮带 id（结算中可隐藏）");
  ok(!/\?v=133/.test(html) && /\?v=143/.test(html), V + " HTML：脚本缓存版本升至 v143");
}

/* ================= B. 背包与离线异步行为（07-utils-bag + 17-save 沙箱） ================= */
function makeEl(id) {
  const hist = [];
  return {
    id, style: {}, children: [], textContent: "", _hist: hist,
    get innerHTML() { return hist.length ? hist[hist.length - 1] : ""; },
    set innerHTML(v) { hist.push(String(v)); },
    get lastChild() { return { remove() { } }; },
    querySelector: () => null
  };
}
const els = {};
els.log = makeEl("log");
els.offBody = makeEl("offBody");
els.offH3 = makeEl("h3");
els.offModal = makeEl("offModal"); els.offModal.style = { display: "none" };
els.offModal.querySelector = (s) => (s === "h3" ? els.offH3 : null);
els.offClose = makeEl("offClose"); els.offClose.style = { display: "" };
const mem = {}; let writes = 0;
const localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { writes++; mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
const document = {
  readyState: "complete", body: makeEl("body"), documentElement: makeEl("html"),
  getElementById: (id) => els[id] || null,
  querySelector: () => null, querySelectorAll: () => [],
  createElement: (t) => makeEl(t), addEventListener() { }, activeElement: null
};
const sc = { simCalls: 0, badFlags: 0, yields: 0 };
let perfT = 0;
let realSetTimeout;
const sandbox = {
  console, document, localStorage,
  setTimeout: (fn, ms) => { sc.yields++; return realSetTimeout(fn, 0); },
  clearTimeout, setInterval: () => 0, clearInterval: () => { },
  alert: () => { }, confirm: () => true, prompt: () => null,
  navigator: { userAgent: "node" }, location: { href: "file:///test/", search: "" },
  performance: { now: () => (perfT += 25) }
};
sandbox.__sc = sc;
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const prelude = `
var LOGGED_IN = true, CUR = "guest", curSlot = 1, uid = 1;
var BOOT_SAVE = null, SIM_NOW = 0;
function safeSetItem(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
var MAX_PAGES = 2, PAGE_SIZE = 3;
var S = { lastTick: Date.now() - 200000, gold: 100, bag: {}, slotMap: {},
  skills: { a: { lv: 1, xp: 0 }, b: { lv: 1, xp: 0 } }, perks: { off: 0 } };
var SK = [{ id: "a", n: "A" }, { id: "b", n: "B" }];
var SKM = { a: { ic: "⭐", n: "A" }, b: { ic: "⭐", n: "B" } };
var IT = { a: { ic: "🅰️", n: "A" }, b: { ic: "🅱️", n: "B" }, c: { ic: "🌙", n: "C" }, d: { ic: "🔹", n: "D" }, e: { ic: "🔸", n: "E" }, x: { ic: "❌", n: "X" }, z: { ic: "⏱️", n: "Z" } };
function saveKeyOf(u, n) { return "k_" + u + "_" + n; }
function CLOUD_ON() { return false; }
function cloudSave() { }
function dnum(v) { return String(v); }
function simCore(dt) {
  __sc.simCalls++;
  if (!OFFLINE_SIM) __sc.badFlags++;
  if (!SIM_PAUSED) __sc.badFlags++;
  if (!__pCacheOn) __sc.badFlags++;
  S.gold += 10;
  XP_GAIN.a = (XP_GAIN.a || 0) + 5;
}
`;
vm.runInContext(prelude, sandbox, { filename: "prelude.js" });
realSetTimeout = setTimeout;

let main = "";
for (const f of ["07-utils-bag.js", "17-save.js"]) {
  main += "\n/*== " + f + " ==*/\n" + fs.readFileSync(path.join(ROOT, "js", f), "utf8") + "\n";
}
main += `
globalThis.__test = (async () => {
  const out = {};
  /* 1. findFreeSlot 游标 + addIt 跳过重复扫描 */
  S.bag = {}; S.slotMap = {};
  out.free0 = findFreeSlot();                       // 0_0
  addIt("x", 2);
  out.afterAddX = JSON.stringify({ bag: S.bag.x, keys: Object.keys(S.slotMap), k0: S.slotMap["0_0"] });
  addIt("x", 3);
  out.afterAddMore = JSON.stringify({ bag: S.bag.x, nkeys: Object.keys(S.slotMap).length });
  addIt("a", 1);
  out.secondSlot = Object.keys(S.slotMap).length;
  /* 填满 2×3=6 格后拒绝溢出 */
  addIt("b", 1); addIt("c", 1); addIt("d", 1); addIt("e", 1);
  out.full = JSON.stringify({ n: Object.keys(S.slotMap).length, addF: addIt("z", 1), hasZ: ("z" in S.bag) });
  /* 删除空洞后 findFreeSlot 仍能找到（回头扫描） */
  delete S.slotMap["0_1"];
  out.hole = findFreeSlot();

  /* 2. 离线期间日志屏蔽 */
  OFFLINE_SIM = true;
  const beforeLog = els_log();
  log("SHOULD_NOT_APPEAR");
  out.logSuppressed = (els_log() === beforeLog);
  OFFLINE_SIM = false;
  log("VISIBLE_LOG");
  out.logWorks = /VISIBLE_LOG/.test(els_log());

  /* 3. 离线结算中 saveGame 不写入 */
  SIM_PAUSED = true;
  const w0 = writes;
  saveGame();
  out.saveBlocked = (writes === w0);
  SIM_PAUSED = false;
  saveGame();
  out.saveOk = (writes > w0) && !!localStorage.getItem(saveKeyOf(CUR, curSlot));

  /* 4. 离线异步分片：立即返回 Promise、进度弹窗、结算结果、状态恢复 */
  S = { lastTick: Date.now() - 200000, gold: 100, bag: {}, slotMap: {},
        skills: { a: { lv: 1, xp: 0 }, b: { lv: 1, xp: 0 } }, perks: { off: 0 } };
  els_offBody()._hist.length = 0;
  els_offH3().textContent = "";
  els_offModal().style.display = "none";
  els_offClose().style.display = "";
  __sc.simCalls = 0; __sc.badFlags = 0; __sc.yields = 0;
  const pr = offline();
  out.isPromise = !!(pr && typeof pr.then === "function");
  await pr;
  out.simCalls = __sc.simCalls;
  out.badFlags = __sc.badFlags;
  out.yields = __sc.yields;
  out.gold = S.gold;
  const hist = els_offBody()._hist.join("\\n");
  out.progressShown = /正在结算离线收益/.test(hist) && /%/.test(hist);
  out.finalHasGain = /获得物品/.test(hist) && /获得经验/.test(hist);
  out.afterFlags = JSON.stringify({ OFFLINE_SIM, SIM_PAUSED, __pCacheOn, XP_GAIN });
  out.modalState = JSON.stringify({ modal: els_offModal().style.display, close: els_offClose().style.display, h3: els_offH3().textContent });
  return out;
})();
`;
function els_log() { return els.log.innerHTML; }
function els_offBody() { return els.offBody; }
function els_offModal() { return els.offModal; }
function els_offClose() { return els.offClose; }
function els_offH3() { return els.offH3; }
sandbox.els_log = els_log; sandbox.els_offBody = els_offBody; sandbox.els_offModal = els_offModal;
sandbox.els_offClose = els_offClose; sandbox.els_offH3 = els_offH3;
sandbox.writes = 0;
Object.defineProperty(sandbox, "writes", { get: () => writes });
/* prelude 中引用的 __sc 需挂载；函数参数内读取全局属性 */
vm.runInContext(main, sandbox, { filename: "bundle-offline.js" });
sandbox.__test.then((B) => {

ok(B.free0 === "0_0", "背包空位：初始返回 0_0（实际 " + B.free0 + "）");
ok(/"bag":2/.test(B.afterAddX) && /"keys":\["0_0"\]/.test(B.afterAddX) && /"k0":"x"/.test(B.afterAddX), "addIt 新物品：数量累加且写入空位 0_0");
ok(/"bag":5/.test(B.afterAddMore) && /"nkeys":1/.test(B.afterAddMore), "addIt 已有物品：只累加数量不重复占格（免全表扫描）");
ok(B.secondSlot === 2, "addIt 第二件不同物品占用下一格");
ok(/"n":6/.test(B.full) && /"addF":false/.test(B.full) && /"hasZ":false/.test(B.full), "背包满 6 格后溢出物品被拒绝且不残留数量");
ok(B.hole && B.hole !== "0_2", "删除产生空洞后 findFreeSlot 能回头找到空位（实际 " + B.hole + "）");
ok(B.logSuppressed === true && B.logWorks === true, "离线结算期间日志不刷 DOM，结算后正常输出");
ok(B.saveBlocked === true && B.saveOk === true, "离线结算期间 saveGame 被拦截，结束后正常落盘");
ok(B.isPromise === true, "offline() 立即返回 Promise（不阻塞点击事件）");
ok(B.simCalls === 100 || B.simCalls === 101, "200 秒离线按 2 秒步进约 100 步（实际 " + B.simCalls + " 步）");
ok(B.badFlags === 0, "模拟期间 OFFLINE_SIM/SIM_PAUSED/__pCacheOn 三标记全程生效");
ok(B.yields > 0, "耗时较长时多次让出主线程（yields=" + B.yields + "）");
ok(B.gold === 100 + B.simCalls * 10, "离线金币收益正确累计（实际 " + B.gold + "）");
ok(B.progressShown === true, "结算过程显示「正在结算离线收益… x%」进度");
ok(B.finalHasGain === true, "结算完成展示获得物品与获得经验（经验不再丢失）");
ok(/"OFFLINE_SIM":false/.test(B.afterFlags) && /"SIM_PAUSED":false/.test(B.afterFlags) && /"__pCacheOn":false/.test(B.afterFlags) && /"XP_GAIN":null/.test(B.afterFlags), "结算结束 finally 恢复全部全局标记并清空 XP_GAIN");
ok(/"modal":"flex"/.test(B.modalState) && /"close":""/.test(B.modalState) && /"h3":"欢迎回来！"/.test(B.modalState), "结果弹窗恢复标题与关闭按钮");

/* ================= C. 离线面板缓存 P()（完整属性模块沙箱，仿 test-team） ================= */
const ROOT_FULL = path.resolve(__dirname, "..");
const ORDER = [
  "00-runtime.js", "00-scale.js", "04-items.js", "05-definitions.js", "06-config-state.js",
  "07-utils-bag.js", "07b-team.js", "08a-equip-names.js", "08-equipment.js",
  "10-attributes.js", "12-combat.js", "16-progression.js"
];
const els2 = {};
function mkEl2(id) {
  return {
    id, style: {}, children: [], dataset: {}, className: "", innerHTML: "", textContent: "", value: "",
    classList: { add() { }, remove() { }, toggle() { }, contains: () => false },
    appendChild(c) { this.children.push(c); return c; }, removeChild() { }, remove() { },
    setAttribute() { }, getAttribute: () => null, addEventListener() { }, removeEventListener() { },
    querySelector: () => null, querySelectorAll: () => [], focus() { }, blur() { }, click() { },
    getBoundingClientRect: () => ({ width: 400, height: 200, top: 0, left: 0, right: 400, bottom: 200 }),
    firstChild: null, lastChild: { remove() { } }
  };
}
const mem2 = {};
const sandbox2 = {
  console,
  document: {
    readyState: "complete", body: mkEl2("body"), documentElement: mkEl2("html"),
    getElementById: (id) => (els2[id] || (els2[id] = mkEl2(id))),
    querySelector: () => null, querySelectorAll: () => [], createElement: (t) => mkEl2(t),
    addEventListener() { }, activeElement: null
  },
  localStorage: { getItem: (k) => (k in mem2 ? mem2[k] : null), setItem: (k, v) => { mem2[k] = String(v); }, removeItem: (k) => { delete mem2[k]; } },
  setTimeout: () => 0, clearTimeout: () => { }, setInterval: () => 0, clearInterval: () => { },
  navigator: { userAgent: "node" }, location: { href: "file:///test/", search: "" }
};
sandbox2.window = sandbox2; sandbox2.globalThis = sandbox2;
sandbox2.window.addEventListener = () => { }; sandbox2.window.removeEventListener = () => { };
sandbox2.window.matchMedia = () => ({ matches: false, addListener() { }, removeListener() { } });
vm.createContext(sandbox2);
let code2 = "const ENDLESS_GOLD_CAP=1000000, FLOOR_LIMIT=600, GOLD_PER_BELL=100000000;\n"
  + "let CUR=\"guest\", curSlot=1, MY_PN={}, SLOT_MAX=3, LOGGED_IN=true;\n"
  + "function saveGame(){} function renderTop(){} function renderPanel(){} function cloudSave(){} function log2(){} function hNum(v){return dnum(v);};\n";
for (const f of ORDER) code2 += "\n/*== " + f + " ==*/\n" + fs.readFileSync(path.join(ROOT_FULL, "js", f), "utf8") + "\n";
code2 += `
globalThis.__cacheRes = (() => {
  newGameState();
  ensureHeroes();
  S.team = [0];
  S.autoTrash = S.autoTrash || { mode: 0, rare: 1 };
  __pCacheOn = true; __pCacheReset();
  const p1 = P(0), p2 = P(0);
  S.skills.pow.lv += 5;
  const p3 = P(0);
  __pCacheReset();
  const p4 = P(0);
  /* addXp 升级自动清缓存 */
  const pa = P(0);
  S.skills.pow.xp = 0;
  addXp("pow", 1e9);
  const pb = P(0);
  __pCacheOn = false; __pCacheReset();
  return { sameRef: p1 === p2, staleSame: p3 === p1, resetDiff: p4 !== p1, powGrew: p4.pow > p1.pow,
    xpAutoDiff: pb !== pa, xpPowGrew: pb.pow > pa.pow, lvAfter: S.skills.pow.lv };
})();
`;
vm.runInContext(code2, sandbox2, { filename: "bundle-cache.js" });
const C = sandbox2.__cacheRes;
ok(C.sameRef === true, "P() 离线缓存：同一状态下重复调用复用同一面板对象");
ok(C.staleSame === true, "P() 离线缓存：未清缓存时不重复计算（返回缓存引用）");
ok(C.resetDiff === true && C.powGrew === true, "P() 离线缓存：清缓存后按新技能等级重算（攻击提升）");
ok(C.xpAutoDiff === true && C.xpPowGrew === true, "技能升级（addXp）自动清空缓存，后续面板即时更新");
ok(C.lvAfter > 1, "addXp 测试确实触发升级（Lv" + C.lvAfter + "）");

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
}).catch((e) => { console.error("测试执行异常：", e && e.stack || e); process.exit(1); });
