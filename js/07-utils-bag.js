"use strict";
/* ============================================================
   ★ 模块 I：工具函数 & 背包
   ============================================================ */
/* 离线结算状态：屏蔽日志刷屏 / 暂停主循环 / 开启 P() 面板缓存（仅离线模拟期间） */
let OFFLINE_SIM = false, SIM_PAUSED = false;
let __pCacheOn = false, __pCache = {};
function __pCacheReset() { __pCache = {}; }
const $ = (i) => document.getElementById(i);
const lv = (id) => S.skills[id].lv;
const totalLv = () => SK.reduce((a,s)=>a+lv(s.id),0);
const effCap = () => cfg("skillCap") + (S ? (S.reb||0) : 0) * 60;
function maxRare() { return Math.min(RARE_NAMES.length-1, 4 + (S ? (S.reb||0) : 0)); }
function maxCombatLv() { let m = 0; for (const k of COMBAT_SK) m = Math.max(m, lv(k)); return m; }
function log(m) {
  if (OFFLINE_SIM) return;   /* 离线结算期间不刷屏幕日志，收益统一在结算弹窗展示 */
  const e = $("log"); if (!e) return;
  e.innerHTML = `<div>[${new Date().toLocaleTimeString()}] ${m}</div>` + e.innerHTML;
  if (e.children.length > 80) e.lastChild.remove();
}
const bagN = (id) => S.bag[id] || 0;
function slotOf(id) { for (const k in S.slotMap) if (S.slotMap[k] === id) return k; return null; }
/* 背包空位查找：用 WeakMap 记录当前游标，避免物品多时每次从 0_0 重扫全表 */
const _freeCur = (typeof WeakMap !== "undefined") ? new WeakMap() : null;
function findFreeSlot() {
  const sm = S.slotMap || (S.slotMap = {});
  const total = MAX_PAGES * PAGE_SIZE;
  let cur = 0;
  if (_freeCur) { const c = _freeCur.get(sm); if (c != null) cur = c; }
  for (let i = cur; i < total; i++) {
    const k = (i / PAGE_SIZE | 0) + "_" + (i % PAGE_SIZE);
    if (!sm[k]) { if (_freeCur) _freeCur.set(sm, i); return k; }
  }
  /* 游标之后无空位（曾有删除留下空洞）：回头扫描补齐，避免“明明有空位却放不进” */
  for (let i = 0; i < cur; i++) {
    const k = (i / PAGE_SIZE | 0) + "_" + (i % PAGE_SIZE);
    if (!sm[k]) { if (_freeCur) _freeCur.set(sm, i); return k; }
  }
  return null;
}
function usedSlots() { return Object.keys(S.slotMap).length; }
function migrateBag() { if (!S.slotMap) S.slotMap = {}; for (const id in S.bag) { if (!slotOf(id)) { const k = findFreeSlot(); if (k) S.slotMap[k] = id; } } }
function addIt(id, n) {
  const had = S.bag[id] || 0;
  S.bag[id] = had + n;
  /* 已有该物品（读档净化/取用逻辑保证此时槽位映射存在）→ 直接累加，免去每次全背包扫描 */
  if (had > 0) return true;
  if (!slotOf(id)) {
    const k = findFreeSlot();
    if (!k) { S.bag[id] -= n; if (S.bag[id] <= 0) delete S.bag[id]; log(`🎒 背包已满，${IT[id].n} 无法拾取！`); return false; }
    S.slotMap[k] = id;
  }
  return true;
}
function take(id, n) {
  if (bagN(id) < n) return false;
  S.bag[id] -= n;
  if (S.bag[id] <= 0) {
    delete S.bag[id];
    for (const k in S.slotMap) { if (S.slotMap[k] === id) delete S.slotMap[k]; }
    if (selSlot && !S.slotMap[selSlot]) selSlot = null;
  }
  return true;
}
function bagEquips() { const r = []; for (const k in S.slotMap) { const v = S.slotMap[k]; if (v && typeof v === "object") r.push({key:k,e:v}); } return r; }
function lackOf(mats, gold) {
  const lack = [];
  if (gold != null && S.gold < gold) lack.push(`💰金币（还需 ${dcomma(gold-S.gold)}）`);
  for (const k in (mats||{})) { const need = mats[k]-bagN(k); if (need > 0) lack.push(`${IT[k].ic}${IT[k].n}（还需 ${need} 个，现有 ${bagN(k)}）`); }
  return lack.length ? lack.join("、") : null;
}
function addEq(e, skipAuto) {
  const at = S.autoTrash;
  if (!skipAuto && at && at.mode && e.rare <= at.rare && !e.lock) {
    if (at.mode === 1) { const g = sellPriceEq(e); S.gold += g; log(`⚡ 自动出售 ${e.n}（${RARE_NAMES[e.rare]}）+${dnum(g)}💰`); return true; }
    else {
      if (e.rare >= 3) {
        const mats = salvageRareMats(e);
        const added = [];
        let ok = true;
        for (const k in mats) {
          if (mats[k] > 0) {
            if (!addIt(k, mats[k])) { ok = false; break; }
            added.push([k, mats[k]]);
          }
        }
        if (ok) { log(`⚡ 自动分解 ${e.n}（${RARE_NAMES[e.rare]}）→ ${matsSummary(mats)}`); return true; }
        for (const [k, qty] of added) take(k, qty);
        log(`🎒 背包满，无法自动分解 ${e.n}，改为正常入库`);
      } else {
        const { mat, n } = salvageGain(e);
        if (addIt(mat, n)) {
          const bonus = Math.floor(sellPriceEq(e)*0.15); S.gold += bonus;
          log(`⚡ 自动分解 ${e.n}（${RARE_NAMES[e.rare]}）→ ${IT[mat].ic}${IT[mat].n}×${n}${bonus>0?` +${dnum(bonus)}💰`:""}`);
          return true;
        } log(`🎒 背包满，无法自动分解 ${e.n}，改为正常入库`);
      }
    }
  }
  const k = findFreeSlot();
  if (!k) { log(`🎒 背包已满，${e.n} 无法拾取！`); return false; }
  S.slotMap[k] = e; return true;
}
function findEqKey(uidNum) { for (const k in S.slotMap) { const v = S.slotMap[k]; if (v && typeof v === "object" && v.uid === uidNum) return k; } return null; }
/* 存档内最大装备 uid：云端旧档未保存 uid 时据此续号，避免新掉落与旧装备 uid 撞车 */
function maxEqUid(sv) {
  let m = 0;
  const scan = (e)=>{ if (e && typeof e === "object" && e.uid > m) m = e.uid; };
  const s = sv || (typeof S !== "undefined" ? S : null);
  if (!s) return 0;
  const sm = s.slotMap || {};
  for (const k in sm) scan(sm[k]);
  const eq = s.eq || {};
  for (const k in eq) scan(eq[k]);
  /* 副将装备也要扫描，否则云端旧档会让新掉落 uid 与副将装备撞车 */
  if (Array.isArray(s.heroes)) for (const hr of s.heroes) {
    if (!hr || !hr.eq) continue;
    for (const k in hr.eq) scan(hr.eq[k]);
  }
  return m;
}
function getEq(ref) {
  if (typeof ref === "string") {
    let m = ref.match(/^w:(.+)$/);
    if (m) return S.eq[m[1]] || null;
    m = ref.match(/^h(\d+):(.+)$/);          /* 副将装备：h2:weapon */
    if (m) return heroEq(+m[1])[m[2]] || null;
  }
  const k = findEqKey(ref); return k ? S.slotMap[k] : null;
}
function refAttr(ref) { return typeof ref === "string" ? `'${ref}'` : `${ref}`; }
function compactBag() {
  const items = [];
  for (const k in S.slotMap) {
    const v = S.slotMap[k];
    if (v == null) continue;
    if (typeof v === "string") { if (S.bag[v]) items.push(v); } else items.push(v);
  }
  items.sort((a,b)=>{ const ka=slotKeyOf(a), kb=slotKeyOf(b); const [pa,ca]=ka.split("_").map(Number); const [pb,cb]=kb.split("_").map(Number); return pa-pb||ca-cb; });
  S.slotMap = {};
  let idx = 0;
  items.forEach((v)=>{ S.slotMap[Math.floor(idx/PAGE_SIZE)+"_"+(idx%PAGE_SIZE)] = v; idx++; });
  selSlot = null; log("🎒 背包已整理"); renderPanel();
}
function slotKeyOf(v) { for (const k in S.slotMap) if (S.slotMap[k] === v) return k; return "999999_0"; }
function spBonus() { return S.sp*0.005; }
function houseBonus(sk) { return (S.houses[sk]||0)*0.02; }
function globalSpd() { return 1+spBonus(); }

let XP_GAIN = null;
function addXp(id, amt) {
  const s = S.skills[id];
  const cap = effCap();
  if (s.lv >= cap) return;
  const xb = S.xpMin > 0 ? 1+(S.xpMult||0) : 1;
  const real = amt*(1+spBonus()+houseBonus(id))*xb;
  if (XP_GAIN) XP_GAIN[id] = (XP_GAIN[id]||0)+real;
  s.xp += real;
  let __lvUp = false;
  while (s.xp >= xpNeed(s.lv) && s.lv < cap) { s.xp -= xpNeed(s.lv); s.lv++; __lvUp = true; checkLanes(); log(`⭐ [${SKM[id].n}] 升到 ${s.lv} 级！`); if (s.lv >= 100) log(`🔥 ${SKM[id].n} 已达100级，可执行转生！`); }
  if (__lvUp) __pCacheReset();   /* 等级变化 → 清空离线面板缓存 */
  /* 主将（剑士）等级跟随最高技能等级，技能一升这里立刻同步 */
  if (typeof syncMainHeroLv === "function") syncMainHeroLv();
}
function canAfford(mats, gold) { if (S.gold < gold) return false; for (const k in mats) if (bagN(k) < mats[k]) return false; return true; }
function payCost(mats, gold) { S.gold -= gold; for (const k in mats) take(k, mats[k]); }

