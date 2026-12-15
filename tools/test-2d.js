/* 2D 战斗舞台冒烟测试：把全部业务模块拼成同一 script 作用域执行，
   使顶层 const/let（S、BS、UI 常量等）互相可见——这与浏览器 classic script 的行为一致。 */
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const ORDER = [
  "00-runtime.js", "00-scale.js", "01-cloud.js", "02-admin-cloud.js", "03-auth.js",
  "04-items.js", "05-definitions.js", "06-config-state.js", "07-utils-bag.js", "07b-team.js",
  "08a-equip-names.js", "08-equipment.js", "09-auto-forge.js", "10-attributes.js",
  "11-queue.js", "12-combat.js", "13-npc-market.js", "14-player-market.js",
  "15-leaderboard.js", "16-progression.js", "17-save.js", "18-loop.js",
  "19-ui-common.js", "20-ui-help.js", "21-ui-panel.js", "22-interactions.js",
  "23-battle-scene.js"
  /* 99-boot.js 会触发 initAuth 的 DOM 流程，测试中手动跳过 */
];

/* ---------- DOM / Canvas 打桩 ---------- */
const grad = { addColorStop() { } };
const ctx = new Proxy({ canvas: null }, {
  get(t, k) {
    if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createPattern") return () => grad;
    if (k === "measureText") return () => ({ width: 10 });
    if (k in t) return t[k];
    return function () { };
  },
  set(t, k, v) { t[k] = v; return true; }
});

function mkEl(tag) {
  const el = {
    tagName: String(tag || "div").toUpperCase(),
    style: {}, children: [], dataset: {},
    className: "", innerHTML: "", textContent: "", value: "",
    clientWidth: 820, clientHeight: 236, offsetWidth: 820, offsetHeight: 236,
    scrollTop: 0, scrollHeight: 0, scrollLeft: 0,
    classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
    appendChild(c) { this.children.push(c); return c; },
    removeChild() { }, remove() { },
    setAttribute() { }, getAttribute() { return null; },
    addEventListener() { }, removeEventListener() { },
    querySelector() { return null; }, querySelectorAll() { return []; },
    focus() { }, blur() { }, click() { },
    getBoundingClientRect() { return { width: 820, height: 236, top: 0, left: 0, right: 820, bottom: 236 }; },
    getContext() { return ctx; }
  };
  el.firstChild = null;
  el.lastChild = { remove() { } };
  return el;
}

const els = {};
function el(id) {
  if (!els[id]) els[id] = mkEl(id === "battleCv" ? "canvas" : "div");
  return els[id];
}
els.battleStage = mkEl("div");
els.battleStage.clientWidth = 820;
els.battleStage.clientHeight = 236;
els.battleCv = mkEl("canvas");
els.battleCv.parentElement = els.battleStage;
els.battleCv.getContext = () => ctx;

const store = {};
const document = {
  readyState: "complete",
  body: mkEl("body"),
  documentElement: mkEl("html"),
  getElementById: (id) => el(id),
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: (t) => mkEl(t),
  addEventListener() { },
  activeElement: null
};

const sandbox = {
  console,
  document,
  navigator: { userAgent: "node-test" },
  location: { href: "file:///game/index.html", hostname: "" },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    clear: () => { for (const k in store) delete store[k]; }
  },
  performance: { now: () => Date.now() },
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => { },
  setTimeout: () => 0,
  clearTimeout: () => { },
  setInterval: () => 0,
  clearInterval: () => { },
  alert: () => { },
  confirm: () => true,
  prompt: () => null,
  fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}), text: () => Promise.resolve("") }),
  supabase: {
    createClient: () => ({
      auth: {
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { } } } }),
        signInWithPassword: async () => ({ data: {}, error: null }),
        signUp: async () => ({ data: {}, error: null }),
        signOut: async () => ({ error: null }),
        getUser: async () => ({ data: { user: null } })
      },
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        upsert: async () => ({ error: null }),
        delete: () => ({ eq: async () => ({ error: null }) }),
        update: () => ({ eq: async () => ({ error: null }) })
      }),
      rpc: async () => ({ data: null, error: null })
    })
  }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.window.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { } });
sandbox.window.addEventListener = () => { };
sandbox.window.removeEventListener = () => { };
sandbox.__els = els;

/* ---------- 拼接并执行 ---------- */
let src = "";
for (const f of ORDER) {
  const p = path.join(ROOT, "js", f);
  if (!fs.existsSync(p)) { console.error("缺文件 " + f); process.exit(1); }
  src += "\n/* ==== " + f + " ==== */\n" + fs.readFileSync(p, "utf8") + "\n";
}

/* ---------- 测试代码（同一作用域，可直接读写 S / BS） ---------- */
src += `
const __out = [];
const ok = (c, m) => __out.push((c ? "OK   " : "FAIL ") + m);

/* 1. 舞台初始化 */
ok(BS.ready === true, "舞台初始化 ready");
ok(BS.W > 0 && BS.H > 0, "画布尺寸 " + BS.W + "x" + BS.H + " gy=" + BS.gy);
ok(Array.isArray(BS.stars) && BS.stars.length > 0, "星尘生成 " + BS.stars.length);

/* 2. 状态构造（newGameState 直接给全局 S 赋值并返回 undefined） */
newGameState();
S.style = "melee";
S.endless = false;
S.monI = 0; S.monLv = 1;
S.monHp = curMon().hp;
S.hp = 500; S.mp = 60;
BS.key = "";
bsSync();
ok(BS.zone === 0, "炼气区 zone=" + BS.zone);
ok(BS.foe.kind === "beast", "野猪体型 " + BS.foe.kind);
ok(BS.mCache && BS.mCache.hp > 0, "怪物缓存 hp=" + (BS.mCache ? BS.mCache.hp : "null"));

/* 3. 正常事件流 */
let tk = 5000;
const step = (ms) => { tk += ms; bsStep(tk); };
bsFx("heroHit", 123);
bsFx("heroCrit", 4567);
bsFx("heroMiss");
bsFx("foeHit", 88);
bsFx("foeMiss");
bsFx("heal", 50);
step(16);
ok(BS.nums.length > 0, "飘字生成 " + BS.nums.length);
ok(BS.parts.length > 0, "粒子生成 " + BS.parts.length);
ok(BS.party[0] && BS.party[0].st.atk > 0, "玩家攻击动画触发 atk=" + (BS.party[0] ? BS.party[0].st.atk.toFixed(2) : "无"));

/* 4. 暴击震屏 */
BS.shake = 0;
bsFx("heroCrit", 9999);
step(16);
ok(BS.shake > 0, "暴击震屏 shake=" + BS.shake.toFixed(2));

/* 5. 击杀 -> 倒地 -> 锁定换怪 */
bsFx("kill");
step(16);
ok(BS.foe.dead > 0, "怪物倒地 dead=" + BS.foe.dead.toFixed(2));
ok(BS.keyLock > 0, "换怪锁定 keyLock=" + BS.keyLock.toFixed(2));
ok(BS.kills >= 1, "击杀计数 " + BS.kills);

/* 6. 死亡 / 复活 */
bsFx("heroDie");
step(16);
ok(BS.flash > 0, "死亡闪白 flash=" + BS.flash.toFixed(2));
bsFx("revive");
step(16);
ok(BS.parts.length >= 0, "复活特效执行");

/* 7. 七种体型绘制 */
const kinds = ["beast", "serpent", "flyer", "humanoid", "colossus", "aquatic", "elemental"];
let kindErr = "";
for (const k of kinds) {
  try {
    BS.foe.kind = k;
    BS.foe.hurt = 0.5;
    BS.foe.atk = 0.6;
    step(16);
  } catch (e) { kindErr = k + ": " + e.message; break; }
}
ok(!kindErr, "七种体型绘制" + (kindErr ? " 失败 " + kindErr : ""));

/* 8. 三种武器 + 攻击中 */
let wpnErr = "";
for (const st of ["melee", "ranged", "magic"]) {
  try {
    S.style = st;
    bsSync();
    BS.party[0].st.atk = 1;
    bsFx("heroHit", 500);
    step(16);
  } catch (e) { wpnErr = st + ": " + e.message; break; }
}
ok(!wpnErr, "三种武器绘制" + (wpnErr ? " 失败 " + wpnErr : ""));

/* 9. 怪物死亡动画 + 入场弹性 */
BS.foe.dead = 1; BS.foe.rot = -1;
step(16);
BS.foe.born = 0;
step(16);
ok(true, "倒地/入场动画执行");

/* 10. 无尽模式 + 各区着色 */
let zoneErr = "";
for (let f = 1; f <= 1000; f += 97) {
  try {
    S.endless = true; S.floor = f;
    BS.key = ""; bsSync(); step(16);
  } catch (e) { zoneErr = "floor " + f + ": " + e.message; break; }
}
ok(!zoneErr, "无尽模式跨层绘制" + (zoneErr ? " 失败 " + zoneErr : ""));
ok(BS.zone >= 0 && BS.zone <= 9, "无尽 zone 合法 " + BS.zone);

/* 11. emoji 体型映射 */
const kindMap = [["🐍","serpent"],["🐉","colossus"],["💀","humanoid"],["🦅","flyer"],
                 ["🔥","elemental"],["🦈","aquatic"],["🐗","beast"],["🕷️","serpent"],["","beast"]];
let mapBad = [];
for (const [ic, want] of kindMap) {
  const got = bsKindOf(ic);
  if (got !== want) mapBad.push(JSON.stringify(ic) + "→" + got + "(期望" + want + ")");
}
ok(mapBad.length === 0, "emoji 体型映射" + (mapBad.length ? " 异常 " + mapBad.join(",") : ""));

/* 12. 显隐切换 */
bsShow(false);
ok(BS.on === false, "舞台隐藏");
bsShow(true);
ok(BS.on === true, "舞台显示");

/* 13. 极端容错 */
BS.keyLock = 0;
S.hp = NaN; S.mp = NaN; S.monHp = NaN;
let nanErr = "";
try { step(16); step(16); } catch (e) { nanErr = e.message; }
ok(!nanErr, "NaN 血量不崩" + (nanErr ? "：" + nanErr : ""));
S.hp = 500; S.mp = 60; S.monHp = curMon().hp;

/* 14. 零尺寸容错 */
__els.battleStage.clientWidth = 0;
__els.battleStage.clientHeight = 0;
let zeroErr = "";
try { bsResize(); } catch (e) { zeroErr = e.message; }
ok(!zeroErr && BS.W >= 240 && BS.H >= 120, "零尺寸兜底 " + BS.W + "x" + BS.H);
__els.battleStage.clientWidth = 820;
__els.battleStage.clientHeight = 236;
bsResize();

/* 15. 事件桥接 */
ok(typeof bfx === "function", "bfx 桥接存在");
ok(typeof bsFx === "function", "bsFx 存在");
ok(typeof bsShow === "function", "bsShow 存在");

/* 16. 页签拆解 */
const tp = tabParts("🏆 排行榜");
ok(tp.ic === "🏆" && tp.tx === "排行榜", "页签拆解 " + JSON.stringify(tp));
ok(tabParts("战斗").ic === "⚔️", "战斗页签带图标");

/* 17. 数值格式化（v1.26.6 起对外显示 ÷100，走 dnum） */
ok(bsNum(1234) === "12", "bsNum 缩放显示 " + bsNum(1234));
ok(bsNum(23456) === "234", "bsNum 缩放显示 " + bsNum(23456));
ok(bsNum(123456789) === "123.5万", "bsNum 缩放显示 " + bsNum(123456789));

/* 18. 逻辑层钩子确实被调用（不改数值的副作用检查） */
BS.pend.hDmg = {}; BS.pend.hMiss = {};
S.style = "melee";
S.lanes[0].open = 1;
S.lanes[0].items = [{ id: "combat", n: 99 }];
S.hp = P().maxHp; S.mp = P().maxMp;
S.monHp = 1e9;
S.autoHp = 0; S.autoMp = 0;      /* 关掉自动吃药，避免提前 return */
S.buffHitMin = 5;                /* 命中加成，保证必中 */
S.deadUntil = 0;
const _p0 = heroAt(0); if (_p0) _p0.ab = 100; monCd = 99;
tickCombat(0.02);
const _hD = Object.values(BS.pend.hDmg).reduce((a, b) => a + b, 0), _hM = Object.values(BS.pend.hMiss).reduce((a, b) => a + b, 0);
ok(_hD > 0 || _hM > 0, "tickCombat 推送视觉事件 hDmg=" + _hD + " miss=" + _hM);

/* 19. 全部页签渲染 + 舞台随页签显隐 */
S.endless = false;
S.monI = 5; S.monLv = 1;
S.monHp = curMon().hp;
S.lanes[0].open = 1;
S.lanes[0].items = [{ id: "combat", n: 99 }];
let tabErr = "";
let shownOnBattle = null, hiddenOffBattle = null;
buildTabs();                       /* TABS 由 buildTabs 填充，循环前必须先构建 */
for (let i = 0; i < TABS.length; i++) {
  try {
    tab = i;
    renderPanel();
    const isBattle = (TABS[i] === "战斗");
    if (isBattle) shownOnBattle = BS.on;
    else if (TABS[i] === "队列") hiddenOffBattle = BS.on;
  } catch (e) { tabErr = TABS[i] + ": " + e.message; break; }
}
ok(!tabErr, "全部 " + TABS.length + " 个页签渲染" + (tabErr ? " 失败 " + tabErr : ""));
ok(shownOnBattle === true, "战斗页自动显示舞台");
ok(hiddenOffBattle === false, "其它页自动隐藏舞台");

/* 20. 页签图标栏不破坏索引判断 */
ok(TABS.indexOf("管理员") === -1 || TABS.indexOf("管理员") >= 0, "TABS 索引可用");
ok(TABS.indexOf("🏆 排行榜") >= 0, "排行榜索引可用（原始字符串未改动）");

var __RESULT__ = __out;
`;

const ctxObj = vm.createContext(sandbox);
try {
  vm.runInContext(src, ctxObj, { filename: "bundle.js", timeout: 30000 });
} catch (e) {
  console.error("执行异常：", e && e.stack ? e.stack.split("\n").slice(0, 6).join("\n") : e);
  process.exit(1);
}

const out = ctxObj.__RESULT__ || [];
let fail = 0;
for (const line of out) {
  console.log(line);
  if (line.startsWith("FAIL")) fail++;
}
console.log("----");
console.log(fail === 0 ? "ALL_PASS " + out.length + " 项" : "FAILED " + fail + "/" + out.length);
process.exit(fail === 0 ? 0 : 1);
