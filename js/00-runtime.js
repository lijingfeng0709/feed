"use strict";
const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent)
  || (window.matchMedia && window.matchMedia("(max-width:768px)").matches);

/* ★ 小数据安全写入：会话/槽号/账号记录等小键，配额满时也绝不抛异常，
   避免中断「登录→选档→进入游戏」主链路（大存档写入请用 safeSetItem）。 */
function trySetItem(key, value) {
  try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
}

