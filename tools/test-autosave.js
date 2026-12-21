"use strict";
/* 自动存档节奏（每10分钟） + 手动存档按钮 + 关闭页面手动存档提醒 回归测试 */
const vm = require("vm"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");

let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log("OK   " + m); } else { fail++; console.log("FAIL " + m); } }

/* ---------- 沙箱环境 ---------- */
const mem = {};
const els = {};
const logs = [];
const winHandlers = {};
let writes = 0;

function mkEl(id) {
  return {
    id, style: {}, children: [], dataset: {}, className: "", innerHTML: "", textContent: "", value: "",
    classList: { add() { }, remove() { }, toggle() { }, contains: () => false },
    appendChild(c) { this.children.push(c); return c; }, removeChild() { }, remove() { },
    setAttribute() { }, getAttribute: () => null, addEventListener() { }, removeEventListener() { },
    querySelector: () => null, querySelectorAll: () => [], focus() { }, blur() { }, click() { },
    getBoundingClientRect: () => ({ width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }),
    get lastChild() { return { remove() { } }; }
  };
}
els.leaveModal = mkEl("leaveModal");
els.leaveModal.style.display = "none";
els.leaveLastSave = mkEl("leaveLastSave");

const localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { writes++; mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
const document = {
  readyState: "complete", body: mkEl("body"), documentElement: mkEl("html"),
  getElementById: (id) => els[id] || (els[id] = mkEl(id)),
  querySelector: () => null, querySelectorAll: () => [],
  createElement: (t) => mkEl(t), addEventListener() { }, activeElement: null
};
const sandbox = {
  console, document, localStorage,
  navigator: { userAgent: "node-test" },
  location: { href: "file:///test/", search: "" },
  setTimeout: () => 0, clearTimeout: () => { }, setInterval: () => 0, clearInterval: () => { },
  alert: () => { }, confirm: () => true, prompt: () => null,
  addEventListener: (type, fn) => { winHandlers[type] = fn; },
  removeEventListener: () => { },
  matchMedia: () => ({ matches: false, addListener() { }, removeListener() { } })
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.__logs = logs;
sandbox.__mem = mem;
sandbox.__els = els;
sandbox.__winHandlers = winHandlers;
sandbox.__writes = () => writes;
vm.createContext(sandbox);

/* 预置依赖桩（真实运行时来自其它模块） */
const prelude = `
var LOGGED_IN = true, CUR = "guest", curSlot = 1, uid = 1;
var S = { lastTick: Date.now(), teaMin: 0, xpMin: 0, buffHitMin: 0, buffCdMin: 0, buffInvMin: 0, speed: 1 };
var IS_MOBILE = false;
var SIM_PAUSED = false, OFFLINE_SIM = false, __pCacheOn = false;
var BOOT_SAVE = null;
function safeSetItem(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
function __pCacheReset() { }
function saveKeyOf(u, s) { return "mr_save_" + u + "_" + s; }
function CLOUD_ON() { return false; }
function cloudSave() { }
function log(m) { __logs.push(String(m)); }
function $(id) { return document.getElementById(id); }
function tickQueue() { } function tickCombat() { } function mkDrift() { }
function autoForgeTick() { } function renderTop() { } function renderPanel() { }
function pmAutoRefresh() { }
`;
vm.runInContext(prelude, sandbox, { filename: "prelude.js" });

let main = "";
for (const f of ["17-save.js", "18-loop.js"]) {
  main += "\n/*== " + f + " ==*/\n" + fs.readFileSync(path.join(ROOT, "js", f), "utf8") + "\n";
}
main += `
var __out = [];
const __ok = (c, m) => { __out.push((c ? "OK   " : "FAIL ") + m); };
const __key = saveKeyOf(CUR, curSlot);

/* 1. 常量与函数 */
__ok(AUTO_SAVE_SEC === 600, "自动存档间隔 AUTO_SAVE_SEC = 600 秒（10分钟）");
__ok(typeof manualSave === "function" && typeof showLeaveModal === "function"
  && typeof closeLeaveModal === "function" && typeof leaveSaveNow === "function"
  && typeof resetAutoSaveTimer === "function", "手动存档/关闭提醒相关函数均已定义");

/* 2. 未满 10 分钟不触发自动存档 */
lastAutoSaveT = Date.now() - 599 * 1000;
S.lastTick = Date.now();
let __w = __writes();
loop();
__ok(__writes() === __w, "运行 599 秒时不触发自动存档");

/* 3. 满 10 分钟触发一次自动存档 */
lastAutoSaveT = Date.now() - 601 * 1000;
S.lastTick = Date.now();
__w = __writes();
loop();
__ok(__writes() === __w + 1, "满 10 分钟触发自动存档（写入本地 1 次，实际 " + (__writes() - __w) + "）");
__ok(!!__mem[__key] && /"S":/.test(__mem[__key]), "自动存档已写入本地存档数据");
__ok(__logs.some((m) => m.indexOf("自动存档完成") >= 0), "自动存档有日志提示");
__ok(lastAutoSaveT > Date.now() - 5000, "自动存档后倒计时立即重置");

/* 4. 刚存档后不重复写 */
__w = __writes();
S.lastTick = Date.now();
loop();
__ok(__writes() === __w, "刚自动存档后再次循环不会立刻重复存档");

/* 5. 手动存档：立即保存 + 重置倒计时 + 日志 */
lastAutoSaveT = Date.now() - 599 * 1000;
const __oldT = lastAutoSaveT;
delete __mem[__key];
__w = __writes();
const __r = manualSave();
__ok(__r === true, "manualSave() 返回 true");
__ok(__writes() === __w + 1 && !!__mem[__key] && /"S":/.test(__mem[__key]), "手动存档立即写入本地");
__ok(lastAutoSaveT > __oldT, "手动存档重置 10 分钟自动存档倒计时");
__ok(__logs.some((m) => m.indexOf("手动存档完成") >= 0), "手动存档有日志提示");

/* 6. 关闭页面拦截 + 游戏内提醒弹窗 */
let __pd = false;
const __ev = { preventDefault() { __pd = true; }, returnValue: "" };
__winHandlers.beforeunload(__ev);
__ok(__pd && String(__ev.returnValue).length > 0, "关闭/刷新页面触发浏览器离开确认拦截");
__ok(leaveTipArmed === true, "关闭拦截后已布置游戏内提醒弹窗");
armLeaveModal();
__ok(__els.leaveModal.style.display === "flex", "玩家选择留下后弹出游戏内手动存档提醒");
__ok(__els.leaveLastSave.textContent && __els.leaveLastSave.textContent !== "尚未存档", "提醒弹窗显示最近存档时间");
__w = __writes();
leaveSaveNow();
__ok(__writes() === __w + 1, "弹窗内「立即手动存档」可保存");
__ok(__els.leaveModal.style.display === "none", "保存后自动关闭提醒弹窗");

/* 7. 未进入游戏时关闭不拦截 */
LOGGED_IN = false;
__pd = false;
const __ev2 = { preventDefault() { __pd = true; }, returnValue: "" };
__winHandlers.beforeunload(__ev2);
__ok(!__pd, "未登录/未进入游戏时关闭页面不弹提醒");
LOGGED_IN = true;
`;

try {
  vm.runInContext(main, sandbox, { filename: "bundle-autosave.js", timeout: 30000 });
} catch (e) {
  console.error("执行异常：", e && e.stack ? e.stack.split("\n").slice(0, 8).join("\n") : e);
  process.exit(1);
}
for (const line of (sandbox.__out || [])) ok(line.startsWith("OK"), line.replace(/^(OK|FAIL)\s+/, ""));

/* ---------- 两版源码 / HTML 静态断言 ---------- */
for (const V of ["2D版本", "1D版本"]) {
  const base = path.resolve(__dirname, "../../" + V);
  const loopSrc = fs.readFileSync(path.join(base, "js/18-loop.js"), "utf8");
  const saveSrc = fs.readFileSync(path.join(base, "js/17-save.js"), "utf8");
  const uiSrc = fs.readFileSync(path.join(base, "js/19-ui-common.js"), "utf8");
  const html = fs.readFileSync(path.join(base, "index.html"), "utf8");
  ok(/const AUTO_SAVE_SEC = 600;/.test(loopSrc), V + " 源码：自动存档间隔 600 秒");
  ok(!/saveT > 5/.test(loopSrc) && !/saveT \+= real/.test(loopSrc), V + " 源码：已移除旧的每5秒自动存档");
  ok(/now - lastAutoSaveT >= AUTO_SAVE_SEC \* 1000/.test(loopSrc), V + " 源码：按真实时间戳判定 10 分钟");
  ok(/addEventListener\("beforeunload", \(e\) => \{[\s\S]{0,400}?e\.preventDefault\(\)/.test(loopSrc), V + " 源码：beforeunload 拦截关闭并提醒");
  ok(/showLeaveModal\(\)/.test(loopSrc) && /addEventListener\("focus", armLeaveModal\)/.test(loopSrc), V + " 源码：取消关闭后弹出游戏内提醒");
  ok(/function manualSave\(\)/.test(saveSrc), V + " 源码：manualSave 已实现");
  ok(/function showLeaveModal\(\)/.test(saveSrc) && /function leaveSaveNow\(\)/.test(saveSrc), V + " 源码：离开提醒弹窗函数已实现");
  ok(/onclick="manualSave\(\)"/.test(uiSrc), V + " 源码：顶栏含「💾 存档」按钮");
  ok(/id="leaveModal"/.test(html) && /id="leaveLastSave"/.test(html), V + " HTML：含离开提醒弹窗");
  ok(!/\?v=133/.test(html) && /\?v=141/.test(html), V + " HTML：脚本缓存版本已升至 v141");
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
