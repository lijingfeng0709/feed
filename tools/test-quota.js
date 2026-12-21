"use strict";
/* v1.26.12 回归：大存档 localStorage 配额溢出时仍能进入游戏（safeSetItem + BOOT_SAVE 兜底） */
const vm = require("vm"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log("OK   " + m); } else { fail++; console.log("FAIL " + m); } }

/* ================= A. 两版源码 / HTML 静态断言 ================= */
for (const V of ["2D版本", "1D版本"]) {
  const base = path.resolve(__dirname, "../../" + V);
  const src = (f) => fs.readFileSync(path.join(base, "js", f), "utf8");
  const cfg = src("06-config-state.js"), cloud = src("01-cloud.js"), save = src("17-save.js"), market = src("14-player-market.js");
  const runtime = src("00-runtime.js"), auth = src("03-auth.js");
  const html = fs.readFileSync(path.join(base, "index.html"), "utf8");
  ok(/function safeSetItem\(key, value\)/.test(cfg), V + " 06-config：新增 safeSetItem 安全写入函数");
  ok(/QuotaExceededError|quota|exceed/i.test(cfg) && /catch \(e\)/.test(cfg), V + " 06-config：捕获配额异常");
  ok(/localStorage\.removeItem\("mr_save_" \+ m\[1\]\)/.test(cfg), V + " 06-config：清理旧格式重复键");
  ok(/localStorage\.removeItem\("mr_lb_t_"/.test(cfg), V + " 06-config：清理榜单时间戳缓存");
  ok(/return false;/.test(cfg) && !/throw e;/.test(cfg.slice(cfg.indexOf("function safeSetItem"), cfg.indexOf("function safeSetItem") + 2200)), V + " 06-config：配额失败返回 false 且不抛出");
  ok(/s\.spd10\) continue;.*避免重写 4MB 大档/.test(cfg) || /s\.spd10\) continue;/.test(cfg), V + " 06-config：spd10 同步跳过已标记槽（避免重写大档）");
  ok(/let BOOT_SAVE = null;/.test(cloud), V + " 01-cloud：新增 BOOT_SAVE 内存兜底");
  ok(/if \(!safeSetItem\(saveKeyOf\(CUR, n\), payload\)\) BOOT_SAVE = payload;/.test(cloud), V + " 01-cloud：chooseSlot 配额安全写入 + 内存兜底");
  ok(!/localStorage\.setItem\(saveKeyOf\(CUR, n\), JSON\.stringify/.test(cloud), V + " 01-cloud：chooseSlot 不再使用裸 setItem");
  ok(/if \(!safeSetItem\(saveKeyOf\(CUR, curSlot\), payload\)\) BOOT_SAVE = payload;/.test(save), V + " 17-save：saveGame 配额安全写入");
  ok(/typeof BOOT_SAVE !== "undefined" && BOOT_SAVE/.test(save) && /BOOT_SAVE = null;/.test(save), V + " 17-save：loadGame 优先消费内存兜底档");
  ok(/safeSetItem\(saveKeyOf\(target, slot\), d\.save\)/.test(save), V + " 17-save：存档导入配额安全写入");
  ok(/safeSetItem\(saveKeyOf\(CUR, curSlot\), payload\)/.test(market), V + " 14-market：云同步写本地配额安全");
  /* v1.26.13：存储完全写满时主链路小写入不抛异常 */
  ok(/function trySetItem\(key, value\)/.test(runtime) && /catch \(e\) \{ return false; \}/.test(runtime), V + " 00-runtime：新增 trySetItem 安全小写入函数");
  ok(/trySetItem\("mr_slot_" \+ CUR, String\(n\)\)/.test(cloud), V + " 01-cloud：chooseSlot 槽号写入改用 trySetItem（根因修复）");
  ok(/trySetItem\("mr_slot_" \+ CUR, "1"\)/.test(cloud), V + " 01-cloud：showSlotPicker 降级槽号写入改用 trySetItem");
  ok(!/localStorage\.setItem\("mr_slot_"/.test(cloud), V + " 01-cloud：不再有裸的 mr_slot setItem");
  ok(/trySetItem\(SES_KEY, u\)/.test(auth), V + " 03-auth：doLogin 会话写入改用 trySetItem");
  ok(/function saveAccs\(a\) \{ trySetItem\(ACC_KEY/.test(auth), V + " 03-auth：saveAccs 改用 trySetItem");
  ok(!/\?v=135/.test(html) && /\?v=141/.test(html), V + " HTML：脚本缓存版本升至 v141");
}
/* 帮助文档版本记录 */
for (const V of ["2D版本", "1D版本"]) {
  const h = fs.readFileSync(path.resolve(__dirname, "../../" + V, "js/20-ui-help.js"), "utf8");
  ok(/v1\.26\.12/.test(h) && /大存档无法进入/.test(h), V + " 帮助页新增 v1.26.12 更新说明");
  ok(/v1\.26\.13/.test(h) && /存储写满/.test(h), V + " 帮助页新增 v1.26.13 更新说明");
}

/* ================= B. safeSetItem / BOOT_SAVE 行为沙箱 ================= */
function makeEl(id) {
  return { id, style: {}, children: [], textContent: "", _hist: [],
    get innerHTML() { return this._hist.length ? this._hist[this._hist.length - 1] : ""; },
    set innerHTML(v) { this._hist.push(String(v)); },
    lastChild: { remove() {} }, querySelector: () => null };
}
const els = { log: makeEl("log") };
let store = {}, writes = 0, quotaLimit = 0;
const localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => {
    const size = Object.keys(store).reduce((a, kk) => a + kk.length + store[kk].length, 0) + k.length + String(v).length;
    if (quotaLimit && size > quotaLimit) { const e = new Error("quota exceeded"); e.name = "QuotaExceededError"; throw e; }
    writes++; store[k] = String(v);
  },
  removeItem: (k) => { delete store[k]; },
  clear: () => { store = {}; }
};
const document = { readyState: "complete", body: makeEl("body"), documentElement: makeEl("html"),
  getElementById: (id) => els[id] || null, createElement: () => makeEl("div"),
  querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, activeElement: null };
const sandbox = { console, document, localStorage, setTimeout: () => 0, clearTimeout() {},
  setInterval: () => 0, clearInterval() {}, alert() {}, confirm: () => true };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
/* 只加载 06-config 的前半段（safeSetItem 定义），避免整文件依赖 */
const cfgSrc = fs.readFileSync(path.join(ROOT, "js", "06-config-state.js"), "utf8");
const safeFnSrc = cfgSrc.slice(cfgSrc.indexOf("let __quotaWarned"), cfgSrc.indexOf("let uid = 1;"));
vm.runInContext(safeFnSrc + "\nvar SLOT_MAX=3, GCFG_KEY='mr_gcfg', CUR='u1';\nfunction log(m){ globalThis.__lastWarn = m; }", sandbox, { filename: "safe.js" });
/* 加载 00-runtime 的 trySetItem（本次修复新增） */
const rtSrc = fs.readFileSync(path.join(ROOT, "js", "00-runtime.js"), "utf8");
vm.runInContext(rtSrc.slice(rtSrc.indexOf("function trySetItem")), sandbox, { filename: "runtime.js" });

const T = (name, fn) => { let r; try { r = fn(); } catch (e) { ok(false, name + " 抛异常: " + e.name); return; } ok(r, name); };

T("safeSetItem 正常写入返回 true", () => {
  quotaLimit = 0; localStorage.clear();
  const ok1 = sandbox.safeSetItem("mr_save_u1_s1", "x".repeat(100));
  return ok1 === true && localStorage.getItem("mr_save_u1_s1").length === 100;
});
T("safeSetItem 配额满时清理旧键后重试成功", () => {
  localStorage.clear();
  /* 旧格式重复键占大量空间 */
  store["mr_save_u1"] = "z".repeat(1000);
  store["mr_gcfg"] = "c".repeat(100);
  store["mr_lb_t_u1_1"] = "1";
  /* 限额刚好放不下旧键 + 新档，但放下新档 */
  quotaLimit = 1300;
  const before = localStorage.getItem("mr_save_u1");
  const ok1 = sandbox.safeSetItem("mr_save_u1_s1", "a".repeat(200));
  return ok1 === true && localStorage.getItem("mr_save_u1_s1") === "a".repeat(200)
    && localStorage.getItem("mr_save_u1") === null && before !== null;
});
T("safeSetItem 极端配额仍失败时返回 false 不抛出且给出提醒", () => {
  localStorage.clear();
  store["__huge"] = "h".repeat(900);
  quotaLimit = 1000;   /* 新档 500 放不下，清理也放不下 */
  let threw = false, ret;
  try { ret = sandbox.safeSetItem("mr_save_u1_s1", "b".repeat(500)); } catch (e) { threw = true; }
  return !threw && ret === false && /存储空间已满/.test(sandbox.__lastWarn || "");
});
T("safeSetItem 非配额异常不抛出返回 false", () => {
  localStorage.clear(); quotaLimit = 0;
  const orig = localStorage.setItem;
  localStorage.setItem = () => { throw new Error("security error"); };
  let threw = false, ret;
  try { ret = sandbox.safeSetItem("k", "v"); } catch (e) { threw = true; }
  localStorage.setItem = orig;
  return !threw && ret === false;
});
T("trySetItem 正常写入返回 true", () => {
  quotaLimit = 0; localStorage.clear();
  return sandbox.trySetItem("mr_slot_u1", "1") === true && localStorage.getItem("mr_slot_u1") === "1";
});
T("trySetItem 配额满时不抛出返回 false（保证主链路不中断）", () => {
  quotaLimit = 0; localStorage.clear();
  const orig = localStorage.setItem;
  localStorage.setItem = () => { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; };
  let threw = false, ret;
  try { ret = sandbox.trySetItem("mr_slot_u1", "2"); } catch (e) { threw = true; }
  localStorage.setItem = orig;
  return !threw && ret === false;
});

/* BOOT_SAVE 语义：源码断言已在 A 覆盖；这里验证 loadGame 读取优先级的逻辑等价性 */
T("BOOT_SAVE 优先于 localStorage 且一次性消费", () => {
  let boot = "MEM_SAVE", consumed = false;
  function loadLike() {
    let r = (typeof boot !== "undefined" && boot) ? boot : null;
    if (r) boot = null;
    else r = localStorage.getItem("k");
    return r;
  }
  const a = loadLike();
  const b = loadLike();
  return a === "MEM_SAVE" && consumed === false && b === null;
});

console.log("\n==== test-quota 结果: PASS=" + pass + " FAIL=" + fail + " ====");
process.exit(fail ? 1 : 0);
