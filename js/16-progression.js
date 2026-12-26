"use strict";
/* ============================================================
   ★ 模块 O：房屋 & 任务 & 转生 & 牛铃商店 & 内丹 & 翅膀
   ============================================================ */
function houseCost(sk) { return Math.floor(500*Math.pow(1.6, S.houses[sk]||0)); }
function upHouse(sk) {
  const c = houseCost(sk);
  if (S.gold < c) return;
  S.gold -= c; S.houses[sk] = (S.houses[sk]||0)+1;
  log(`🏠 ${SKM[sk].n}房屋升到 ${S.houses[sk]} 级`);
}
const TASKPOOL = ["milk","herb","flax","ore","log","bread","tea","cake","ingot","plank","cloth"];
function genTask() {
  const id = TASKPOOL[Math.random()*TASKPOOL.length|0];
  const qty = 20+Math.random()*40|0;
  return { id, qty, gold:Math.floor(IT[id].val*qty*1.6*(1+S.badge*0.15)), token:1+Math.random()*3|0, box:Math.random() < 0.25 };
}
function refreshTasks(free) {
  if (!free) { if (S.gold < 100) return; S.gold -= 100; }
  S.tasks = [genTask(), genTask(), genTask()];
  log("📋 任务板已刷新");
}
function doTask(i) {
  const t = S.tasks[i]; if (!t) return;
  if (!take(t.id, t.qty)) { log("材料不足"); return; }
  S.gold += t.gold; S.token += t.token;
  if (t.box) addIt("box", 1);
  log(`📋 任务完成 +${dnum(t.gold)}💰`);
  S.tasks[i] = genTask();
}
function upBadge() {
  const c = Math.floor(200*Math.pow(1.6, S.badge));
  if (S.badge >= 9 || S.gold < c) return;
  S.gold -= c; S.badge++;
  log(`🎖️ 任务徽章 +${S.badge}`);
}
function buyBell(id, cost, qty) {
  qty = Math.max(1, qty|0);
  if (S.bell < cost*qty) { log(`🔔 牛铃不足（需要 ${cost*qty}，现有 ${S.bell}）`); return; }
  for (let i = 0; i < qty; i++) { if (!addIt(id, 1)) { log(`🎒 背包已满（已购入 ${i} 个）`); qty = i; break; } }
  if (qty <= 0) return;
  S.bell -= cost*qty;
  log(`🛒 花费 ${cost*qty}🔔 购买 ${IT[id].ic}${IT[id].n}×${qty}`);
  renderPanel();
}
function goldToBell(qty) {
  qty = Math.max(1, Math.floor(qty|0));
  const cost = GOLD_PER_BELL * qty;
  if (S.gold < cost) { log(`🔁 金币不足：兑换 ${qty}🔔 需 ${dcomma(cost)}💰，现有 ${dcomma(S.gold)}💰`); return; }
  S.gold -= cost; S.bell += qty;
  log(`🔁 金币兑换成功：${dcomma(cost)}💰 → ${qty}🔔（当前牛铃 ${Math.floor(S.bell)||0}）`);
  renderTop(); renderPanel();
}
function redeemGold(id, qty) {
  const g = GOLD_REDEEM[id]; if (!g) return;
  const have = bagN(id);
  if (have < 1) { log(`⚠️ 背包中没有${IT[id].ic}${IT[id].n}`); return; }
  const want = Math.max(1, Math.floor(+qty || 1));
  qty = Math.min(want, have);
  if (!take(id, qty)) return;
  S.gold += g*qty;
  log(`💰 兑换 ${IT[id].ic}${IT[id].n}×${qty} → ${dcomma(g*qty)} 金币${want > have ? "（持有量不足，已按全部兑换）" : ""}！`);
  renderTop(); renderPanel();
}

/* 内丹 */
const ND_PILL_XP = { yaoDan:1, diLingDan:10, tianYuanDan:100 };
const ND_MAX_LV = 250;
function ndXpNeed(n) { return Math.floor(50*Math.pow(1.05,n)); }
function usePill(id, n) {
  if (!ND_PILL_XP[id]) return;
  n = Math.max(1, Math.min(n|0, bagN(id)));
  if (n < 1) { log(`背包中没有${IT[id].n}`); return; }
  const nd = S.neidan;
  if (nd.lv >= ND_MAX_LV) { log(`🧿 内丹已达 Lv${ND_MAX_LV} 满级（全属性+${(ND_MAX_LV*0.5).toFixed(0)}%）`); return; }
  take(id, n);
  nd.xp += n*ND_PILL_XP[id];
  let ups = 0;
  while (nd.lv < ND_MAX_LV && nd.xp >= ndXpNeed(nd.lv)) { nd.xp -= ndXpNeed(nd.lv); nd.lv++; ups++; }
  if (ups) log(`🧿 内丹升到 Lv${nd.lv}（全属性 +${(nd.lv*0.5).toFixed(1)}%）${ups>1?`（连升${ups}级！）`:""}`);
  else log(`🧿 服用 ${IT[id].ic}${IT[id].n}×${n}（+${n*ND_PILL_XP[id]} 经验，当前 ${nd.xp|0}/${ndXpNeed(nd.lv)}）`);
  saveGame(); renderTop(); renderPanel();
}

/* 翅膀 */
const WING_NAMES = ["凡羽","灵羽","玄羽","天羽","金羽","圣羽","神羽","鸿蒙之翼","太初之翼","无极之翼","天道之翼","混沌之翼"];
const WING_FEATHER = [10,30,80,200,500,1200,3000,7000,15000,35000,80000,180000];
const wingGold = (st) => capGoldCost(Math.floor(50000*Math.pow(2.2, st)));
function upWing() {
  const w = S.wing;
  if (w.stage >= 12) { log("🕊️ 已达混沌之翼（最高阶）"); return; }
  const need = WING_FEATHER[w.stage], gold = wingGold(w.stage);
  if (!need) return;
  if (bagN("yuLing") < need || S.gold < gold) {
    log(`🕊️ 升阶材料不足：需 🕊️羽翎×${need}（现有${bagN("yuLing")}）＋${goldTxt(gold)}💰（现有${dcomma(S.gold)}）`);
    return;
  }
  take("yuLing", need); S.gold -= gold;
  w.stage++;
  log(`🕊️ 翅膀升阶成功 →【${WING_NAMES[w.stage-1]}】全属性 +${w.stage*5}%！`);
  saveGame(); renderTop(); renderPanel();
}

/* ★ 榜单结算（转生 / 每日冲榜共用）
   cum 只存「已结算」的部分；当世实时成绩 = cum + (lifeBest - 快照) / (totalLv - 快照)。
   重复结算幂等，同一段进度不会被算两次。 */
function settleLife() {
  const f = Math.max(0, S.lifeBest|0), l = Math.max(0, totalLv());
  const sf = Math.max(0, S.lbSnapFloor|0), sl = Math.max(0, S.lbSnapLv|0);
  const df = Math.max(0, f - sf), dl = Math.max(0, l - sl);
  if (df) { S.cumFloor = (S.cumFloor||0) + df; S.lbSnapFloor = f; }
  if (dl) { S.cumLv = (S.cumLv||0) + dl; S.lbSnapLv = l; }
  return { df, dl };
}
const lbTotalFloor = () => (S.cumFloor||0) + Math.max(0, (S.lifeBest||0) - (S.lbSnapFloor||0));
const lbTotalLv = () => (S.cumLv||0) + Math.max(0, totalLv() - (S.lbSnapLv||0));
function canRebirth() { return SK.some((s)=>lv(s.id) >= 100); }
let rebirthArm = 0;
function askRebirth() {
  if (!canRebirth() || S.reb >= REB_MAX) return;
  if (Date.now() - rebirthArm < 5000) {
    rebirthArm = 0;
    rebirth();
    renderPanel();
    return;
  }
  rebirthArm = Date.now();
  log("🌀 5秒内再次点击红色「确认转生」按钮执行！注意：技能/装备/房屋/怪物解锁会全部重置，且转生后怪物属性增强！");
  renderPanel();
  setTimeout(() => {
    if (rebirthArm && Date.now() - rebirthArm >= 4900) { rebirthArm = 0; renderPanel(); }
  }, 5200);
}
async function rebirth() {
  if (!canRebirth() || S.reb >= REB_MAX) return;
  const keepOpen = S.lanes.map((l)=>l.open);
  const keepTrash = Object.assign({}, S.autoTrash);
  const keepAutoNext = S.autoNext;
  const keepPots = JSON.parse(JSON.stringify(S.pots));
  const keepNd = S.neidan, keepWing = S.wing;
  const keepName = S.name;
  const keepSpd10 = spd10Unlocked() ? 1 : (S.spd10 || 0);
  const settled = settleLife();     /* 先结算当世成绩；幂等，冲榜已结算过的部分不会重复累加 */
  const addFloor = settled.df, addLv = settled.dl;
  S.reb++;
  S.sp = 20+S.reb*20;
  S.name = keepName;
  S.skills = defSkills();
  for (const k in S.slotMap) { if (typeof S.slotMap[k] === "object") delete S.slotMap[k]; }
  S.eq = {weapon:null,helmet:null,armor:null,boots:null,gloves:null,ring:null};
  S.lanes = defLanes();
  S.lanes.forEach((l,i)=>{ l.open = keepOpen[i]||0; });
  S.autoTrash = keepTrash;
  S.autoNext = keepAutoNext;
  S.pots = keepPots;
  S.neidan = keepNd;
  S.wing = keepWing;
  S.houses = {};
  S.hp = 60;
  S.deadUntil = 0;
  S.endless = false;
  S.floor = 1;              /* 新世从无尽第 1 层重新往上打 */
  S.bestFloor = 0;
  S.lbSnapFloor = 0;
  S.lbSnapLv = 0;
  S.floorKills = {};
  S.lifeBest = 0;
  S.monI = 0;
  S.monLv = 1;
  S.kills = {};
  S.spd10 = keepSpd10;
  S.monHp = mon(0,1).hp;
  giveStarterGear();
  if (typeof resetHeroesForRebirth === "function") resetHeroesForRebirth();
  const cf = rebCf();
  log(`🌀 第 ${S.reb} 次转生完成！保留 ${S.sp} 技能点｜怪物属性增强至 ×${cf.toFixed(2)}｜技能等级上限 → ${effCap()}（每转+60）｜品质解锁 → ${RARE_NAMES[maxRare()]}（每转+1档）｜🧿内丹 Lv${S.neidan.lv} 与 🕊️${S.wing.stage?WING_NAMES[S.wing.stage-1]:"未觉醒翅膀"} 完整保留`);
  log(`🏆 转生累计：🌌终身 ${S.cumFloor.toLocaleString()} 层（本次+${addFloor}）｜⭐终身 ${S.cumLv.toLocaleString()} 级（本次+${addLv}）——已同步排行榜`);
  saveGame();
  try { await cloudSave(); } catch (e) {}
  tryLbRefresh(true);
}

/* ★ 穿越转生专属花费：固定 100 牛铃 */
const RB_JUMP_COST = 100;

/* ★ 穿越转生（可上可下）：花固定 100 牛铃，自选 0~REB_MAX 转。
   完全重置进度，但主将/副将身上装备全部保留；目标次数可低于当前（向下穿越），也可为 0 转。 */
function askTimeTravel() {
  const el = (typeof $ === "function") ? $("rbTimeTarget") : null;
  const target = Math.floor(+(el && el.value || 0));
  if (isNaN(target) || target < 0 || target > REB_MAX) { log(`⚠️ 目标转生次数需在 0~${REB_MAX} 之间`); return; }
  const oldReb = S.reb||0;
  if (target === oldReb) { log(`⚠️ 当前已是 ${oldReb} 转，无需穿越`); return; }
  if ((S.bell||0) < RB_JUMP_COST) { log(`⚠️ 牛铃不足：穿越转生需 ${RB_JUMP_COST}🔔（现有 ${Math.floor(S.bell)||0}）`); return; }
  const dir = target > oldReb ? `向上到 ${target} 转` : `向下到 ${target} 转`;
  if (!confirm(`⚠️ 确认花 ${RB_JUMP_COST}🔔 从 ${oldReb} 转穿越${dir}？\n\n`
    + `· 技能/房屋/楼层/怪物解锁全部重置，怪物属性变为 ×${Math.pow(1+cfg("rebMonCf"), target).toFixed(2)}\n`
    + `· 与普通转生不同：主将与副将身上已穿戴的装备全部保留\n`
    + `· 技能点重置为 ${20+target*20}，品质解锁上限变为【${RARE_NAMES[Math.min(RARE_NAMES.length-1,4+target)]}】\n`
    + `· 🧿内丹 / 🕊️翅膀 / ⏩10×加速解锁完整保留；当世层数与等级结算入榜`)) return;
  timeTravel(target);
}
async function timeTravel(target) {
  target = Math.floor(+target);
  const oldReb = S.reb||0;
  if (isNaN(target) || target < 0 || target > REB_MAX || target === oldReb) return;
  if ((S.bell||0) < RB_JUMP_COST) return;
  /* ★ 保留装备：主将 S.eq + 副将 h.eq 原样保留 */
  const keepMainEq = JSON.parse(JSON.stringify(S.eq || {}));
  const keepHeroEq = (S.heroes||[]).map((h)=> h && h.eq ? JSON.parse(JSON.stringify(h.eq)) : null);
  const keepOpen = S.lanes.map((l)=>l.open);
  const keepTrash = Object.assign({}, S.autoTrash);
  const keepAutoNext = S.autoNext;
  const keepPots = JSON.parse(JSON.stringify(S.pots));
  const keepNd = S.neidan, keepWing = S.wing;
  const keepName = S.name;
  const keepSpd10 = spd10Unlocked() ? 1 : (S.spd10 || 0);
  const settled = settleLife();     /* 当世成绩结算入榜，只结算一次，不重复累计 */
  const addFloor = settled.df, addLv = settled.dl;
  S.bell -= RB_JUMP_COST;
  S.reb = target;
  S.sp = 20 + target*20;
  S.name = keepName;
  S.skills = defSkills();
  for (const k in S.slotMap) { if (typeof S.slotMap[k] === "object") delete S.slotMap[k]; }
  S.eq = keepMainEq;                /* ★ 主将装备保留 */
  S.lanes = defLanes();
  S.lanes.forEach((l,i)=>{ l.open = keepOpen[i]||0; });
  S.autoTrash = keepTrash;
  S.autoNext = keepAutoNext;
  S.pots = keepPots;
  S.neidan = keepNd;
  S.wing = keepWing;
  S.houses = {};
  S.hp = 60;
  S.deadUntil = 0;
  S.endless = false;
  S.floor = 1;
  S.bestFloor = 0;
  S.lbSnapFloor = 0;
  S.lbSnapLv = 0;
  S.floorKills = {};
  S.lifeBest = 0;
  S.monI = 0;
  S.monLv = 1;
  S.kills = {};
  S.spd10 = keepSpd10;
  S.monHp = mon(0,1).hp;
  if (typeof __pCacheReset === "function") __pCacheReset();
  if (typeof ensureHeroes === "function") ensureHeroes();
  if (Array.isArray(S.heroes)) {
    for (let i=1;i<S.heroes.length;i++) {
      const h = S.heroes[i]; if (!h) continue;
      h.lv = 1; h.xp = 0; h.ab = 0; h.deadT = 0; h.sh = 0; h.undCd = 0;
      if (keepHeroEq[i]) h.eq = keepHeroEq[i];
      try { h.hp = P(i).maxHp; } catch (e) { h.hp = -1; }
    }
  }
  S.team = [0]; S.teamRage = 0;
  if (typeof syncMainHeroLv === "function") syncMainHeroLv();
  if (typeof __pCacheReset === "function") __pCacheReset();
  const cf = rebCf();
  const dirWord = target > oldReb ? "向上穿越到" : "向下穿越到";
  log(`🕳️ 穿越转生成功：花 ${RB_JUMP_COST}🔔 从 ${oldReb} 转${dirWord} ${target} 转！`);
  log(`🛡️ 与普通转生不同：主将/副将身上装备全部保留｜技能/房屋/楼层/怪物解锁已重置，怪物属性 ×${cf.toFixed(2)}｜技能上限 ${effCap()}｜品质 ${RARE_NAMES[maxRare()]}｜技能点 ${S.sp}｜🧿内丹 Lv${S.neidan.lv}、🕊️翅膀完整保留`);
  log(`🏆 转生累计：🌌终身 ${S.cumFloor.toLocaleString()} 层（本次+${addFloor}）｜⭐终身 ${S.cumLv.toLocaleString()} 级（本次+${addLv}）——已同步排行榜`);
  renderTop();
  saveGame();
  try { await cloudSave(); } catch (e) {}
  tryLbRefresh(true);
}

/* ★ 管理员「穿越转生」：直接设置当前转生次数，不重置进度/装备
   用于测试品质解锁与后期数值；同步技能点、名称缓存与榜单 */
function adminSetReb(v) {
  if (!isAdmin()) return;
  v = Math.min(REB_MAX, Math.max(0, Math.floor(+v) || 0));
  const old = S.reb || 0;
  if (v === old) { log(`🕳️ 当前已是 ${old} 转，无需穿越`); return; }
  if (!confirm(`⚠️ 确认将当前存档的转生次数从 ${old} 调整为 ${v}？\n\n`
    + `· 不重置主将进度、主将装备、技能与无尽楼层\n`
    + `· 副将（第 2~5 位）与真实转生一致：等级归 Lv1、装备清空并重新发放玄铁新手六件套\n`
    + `· 技能点按公式重置为 ${20 + v*20}（20 + 转生次数×20）\n`
    + `· 品质解锁上限变为【${RARE_NAMES[Math.min(RARE_NAMES.length-1, 4+v)]}】\n`
    + `· 怪物增强倍率同步为 ×${Math.pow(1+cfg("rebMonCf"), v).toFixed(2)}`)) return;
  S.reb = v;
  S.sp = 20 + v*20;
  if (typeof resetHeroesForRebirth === "function") resetHeroesForRebirth();
  if (S.eq) Object.values(S.eq).forEach((e)=>{ if (e) refreshEqName(e); });
  saveGame(); renderTop(); renderPanel();
  log(`🕳️ 穿越转生：${old} 转 → ${v} 转｜技能上限 ${effCap()}｜品质解锁 ${RARE_NAMES[maxRare()]}｜怪物属性 ×${rebCf().toFixed(2)}`);
  try { cloudSave(); } catch (e) {}
  tryLbRefresh(true);
}

