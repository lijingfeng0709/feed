"use strict";
/* 回归：云端完全不可用时，登录/注册是否仍能进入游戏（离线本机账号） */
const fs = require("fs");
const vm = require("vm");
const path = require("path");

const SRC = fs.readFileSync(path.join(__dirname, "..", "js", "03-auth.js"), "utf8");

function makeCtx(opt) {
  const store = Object.assign({}, opt.accounts || {});
  const els = {};
  const ctx = {
    console, Date, Math, JSON, String, Number, Object, Array, RegExp, Promise,
    Uint8Array,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    crypto: { subtle: { digest: async () => new Uint8Array(32) } },
    TextEncoder: class { encode(s) { return new Uint8Array(Buffer.from(s, "utf8")); } },
    $: (id) => (els[id] = els[id] || {
      id, value: (opt.fields && opt.fields[id]) || "",
      checked: !!(opt.checked && opt.checked[id]),
      textContent: "", className: "", innerHTML: "", style: {},
      classList: { contains: () => false, add() {}, remove() {} }
    }),
    log() {},
    authMsg(t, ok) { ctx.lastMsg = t; ctx.lastOk = ok; },
    cloudSignOut: async () => {},
    cloudSignIn: async () => { ctx.CLOUD_LAST_ERR = opt.cloudErr || ""; return false; },
    cloudSignUp: async () => { ctx.CLOUD_LAST_ERR = opt.cloudErr || ""; return false; },
    cloudErrText: (e) => String(e || ""),
    CLOUD_LAST_ERR: opt.cloudErr || "",
    CLOUD_ON: () => (opt.cloudOn !== false),
    CLOUD_STATE: opt.cloudState || "down",
    CLOUD_DOWN_RE: /522|502|504|503|timeout|Failed to fetch|连不上/i,
    PN_RE: /^[\u4e00-\u9fa5A-Za-z0-9_]{2,10}$/,
    MY_PN: { 1: null, 2: null, 3: null },
    lbReset() {}, saveRemember() {}, clearRemember() {},
    showSlotPicker() { ctx.slotPicker = (ctx.slotPicker || 0) + 1; },
    setTimeout(fn) { fn(); }
  };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  vm.runInContext('aMode = ' + JSON.stringify(opt.mode || "login"), ctx);
  // 源码里的函数声明会覆盖上下文同名 stub，eval 之后再重新挂一次探针
  ctx.authMsg = (t, ok) => { ctx.lastMsg = t; ctx.lastOk = ok; };
  ctx.doLogin = (u) => { ctx.loggedIn = u; };
  try { vm.runInContext("trySetItem = function(k,v){ try{ localStorage.setItem(k,v); return true; }catch(e){ return false; } };", ctx); } catch (e) {}
  return { ctx, store };
}

const DOWN = "云端连不上（522/超时），不是账号或密码问题";
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("OK   " + name); }
  else { fail++; console.log("FAIL " + name + (extra ? "  → " + extra : "")); }
}
const accObj = (store) => { try { return JSON.parse(store["mr_accounts"] || "{}"); } catch (e) { return {}; } };

async function main() {
  // 1. 登录：本机没有账号记录 + 云端连不上 → 应创建离线账号并进入
  {
    const { ctx, store } = makeCtx({ fields: { aUser: "hero1", aPass: "abc123" }, cloudErr: DOWN });
    await ctx.authGo();
    check("云端挂+无本地账号：允许离线登录", ctx.loggedIn === "hero1" && !!accObj(store).hero1, "loggedIn=" + ctx.loggedIn);
    check("离线登录会进入存档选择", ctx.slotPicker === 1, "slotPicker=" + ctx.slotPicker);
  }
  // 2. 登录：本机有账号且密码正确 + 云端连不上 → 进入
  {
    const { ctx, store } = makeCtx({ fields: { aUser: "hero2", aPass: "abc123" }, cloudErr: DOWN });
    vm.runInContext('', ctx);
    const accs0 = accObj(store); accs0.hero2 = { ph: ctx.hashPw("abc123"), created: 1 };
    store["mr_accounts"] = JSON.stringify(accs0);
    await ctx.authGo();
    check("云端挂+本地密码正确：离线进入", ctx.loggedIn === "hero2", "loggedIn=" + ctx.loggedIn);
  }
  // 3. 登录：本机有账号但密码错误 → 必须拒绝
  {
    const { ctx, store } = makeCtx({ fields: { aUser: "hero3", aPass: "wrongpw" }, cloudErr: DOWN });
    const accs0 = accObj(store); accs0.hero3 = { ph: ctx.hashPw("rightpw"), created: 1 };
    store["mr_accounts"] = JSON.stringify(accs0);
    await ctx.authGo();
    check("云端挂+本地密码错误：拒绝进入", !ctx.loggedIn && /密码不匹配/.test(ctx.lastMsg || ""), "msg=" + ctx.lastMsg);
  }
  // 4. 登录：云端明确回「账号/密码错误」→ 必须拒绝（不能被离线兜底绕过）
  {
    const { ctx } = makeCtx({ fields: { aUser: "hero4", aPass: "abc123" }, cloudErr: "账号不存在或密码错误" });
    await ctx.authGo();
    check("云端明确密码错误：拒绝进入", !ctx.loggedIn && /登录失败/.test(ctx.lastMsg || ""), "msg=" + ctx.lastMsg);
  }
  // 5. 注册：云端连不上 → 本机离线注册并进入
  {
    const { ctx, store } = makeCtx({ mode: "reg", fields: { aUser: "hero5", aPass: "abc123", aPname: "测试侠" }, cloudErr: DOWN });
    await ctx.authGo();
    check("云端挂：允许离线注册并进入", ctx.loggedIn === "hero5" && !!accObj(store).hero5, "loggedIn=" + ctx.loggedIn);
  }
  // 6. 注册：云端明确「已注册」→ 拒绝（避免覆盖线上账号）
  {
    const { ctx } = makeCtx({ mode: "reg", fields: { aUser: "hero6", aPass: "abc123", aPname: "测试侠" }, cloudErr: "账号已在云端注册" });
    await ctx.authGo();
    check("云端明确已注册：拒绝离线注册", !ctx.loggedIn && /注册失败/.test(ctx.lastMsg || ""), "msg=" + ctx.lastMsg);
  }
  // 7. 云端正常时，登录仍走云端；cloudSignIn 成功 → 正常进入，不生成本地离线账号
  {
    const { ctx, store } = makeCtx({ fields: { aUser: "hero7", aPass: "abc123" } });
    ctx.cloudSignIn = async () => true;
    await ctx.authGo();
    check("云端正常：正常登录", ctx.loggedIn === "hero7" && ctx.slotPicker === 1, "loggedIn=" + ctx.loggedIn);
    check("云端正常：不误建离线账号", !accObj(store).hero7);
  }
  console.log("\n==== " + pass + " 通过 / " + fail + " 失败 ====");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
