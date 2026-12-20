"use strict";
/* ============================================================
   ★ 模块 Q：主循环
   ============================================================ */
let mkTimer = 0, simAcc = 0, uiT = 0, afT = 0;
/* ★ 系统自动存档：每 10 分钟一次（按真实时间戳判定，不受加速倍率与后台节流影响） */
const AUTO_SAVE_SEC = 600;
let lastAutoSaveT = Date.now();
function resetAutoSaveTimer() { lastAutoSaveT = Date.now(); }
function simCore(sec) {
  if (S.teaMin > 0) S.teaMin = Math.max(0, S.teaMin-sec/60);
  if (S.xpMin > 0) S.xpMin = Math.max(0, S.xpMin-sec/60);
  if (S.buffHitMin > 0) S.buffHitMin = Math.max(0, S.buffHitMin-sec/60);
  if (S.buffCdMin > 0) S.buffCdMin = Math.max(0, S.buffCdMin-sec/60);
  if (S.buffInvMin > 0) S.buffInvMin = Math.max(0, S.buffInvMin-sec/60);
  tickQueue(sec); tickCombat(sec);
  mkTimer += sec;
  if (mkTimer > 60) { mkTimer = 0; mkDrift(); }
}
function loop() {
  if (!LOGGED_IN || !S || SIM_PAUSED) return;
  const now = Date.now();
  let real = (now - (S.lastTick || now)) / 1000;
  if (!isFinite(real) || real < 0) real = 0;   /* 时钟回拨 / lastTick 损坏时不让主循环卡死 */
  real = Math.min(real, 5);
  S.lastTick = now;
  if (now - lastAutoSaveT >= AUTO_SAVE_SEC * 1000) {
    lastAutoSaveT = now;
    saveGame();
    log("💾 自动存档完成（每10分钟一次，关闭页面前可手动存档）");
  }
  afT += real;
  if (afT >= 1) { afT = 0; autoForgeTick(); }
  simAcc += real*(S.speed||1);
  if (!isFinite(simAcc)) simAcc = 0;
  let iter = 0;
  while (simAcc >= 1 && iter < 120) { simCore(1); simAcc -= 1; iter++; }
  if (iter >= 120) simAcc = 0;
  uiT++;
  if (!IS_MOBILE || uiT >= 3) {
    uiT = 0;
    const ae = document.activeElement;
    const busy = ae && (ae.tagName === "INPUT" || ae.tagName === "SELECT" || ae.tagName === "TEXTAREA");
    renderTop();
    if (!busy) renderPanel();
    pmAutoRefresh();
  }
}
setInterval(loop, 1000);
setInterval(() => { if (LOGGED_IN && CUR !== "guest" && !SIM_PAUSED) { fetchGlobalCfg(); claimMarket(); } }, 60000);
/* ★ 关闭游戏页面：拦截关闭并提醒手动存档；
   浏览器原生确认框文案由浏览器固定（不可自定义），玩家若选择留下，再弹游戏内提醒弹窗 */
let leaveTipArmed = false;
function armLeaveModal() {
  if (!leaveTipArmed) return;
  leaveTipArmed = false;
  if (typeof showLeaveModal === "function") showLeaveModal();
}
window.addEventListener("beforeunload", (e) => {
  if (!LOGGED_IN || !S) return;
  leaveTipArmed = true;
  e.preventDefault();
  e.returnValue = "自动存档每 10 分钟一次，当前进度可能尚未保存，确定离开吗？";
  setTimeout(armLeaveModal, 300);
  return e.returnValue;
});
window.addEventListener("focus", armLeaveModal);

