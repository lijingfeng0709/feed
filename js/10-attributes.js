"use strict";
/* ============================================================
   ★ 模块 K：属性面板与命中
   ------------------------------------------------------------
   P(i) = 第 i 位英雄的完整战斗面板。
   计算顺序：装备词条 → 五维换算 → 职业基础 → 内丹/翅膀乘算 →
             职业修正 → 队伍协同 → 各属性钳制。
   ============================================================ */
function P(i) {
  i = (i | 0) || 0;
  /* 离线结算时装备/队伍/内丹/翅膀不变，只有升级会触发清缓存，可安全复用面板 */
  if (__pCacheOn && __pCache[i]) return __pCache[i];
  const eq = (typeof heroEq === "function") ? heroEq(i) : S.eq;

  /* 1. 装备词条累加 */
  const A = {};
  for (const sl of SLOTS) {
    const e = eq && eq[sl.id]; if (!e) continue;
    const v = eqVal(e);
    for (const k in v) A[k] = (A[k] || 0) + v[k];
  }
  /* 2. 五维 → 战斗面板 */
  const dm = dimBonus(A);
  for (const k in dm) A[k] = (A[k] || 0) + dm[k];

  /* 3. 基础面板：主将走技能等级，副将走英雄等级（职业成长） */
  const h = (typeof heroAt === "function") ? heroAt(i) : null;
  const hd = (typeof heroDef === "function") ? heroDef(i) : null;
  const lvl = h ? Math.max(1, h.lv | 0) : 1;
  let pow, acc, rng, mag, baseHp, baseDef, eva, maxMp;
  if (i === 0) {
    pow = 5 + lv("pow") * 2 + (A.atk || 0);
    acc = 10 + lv("acc") * 2 + (A.atk || 0);
    rng = 10 + lv("rng") * 2 + (A.atk || 0);
    mag = 10 + lv("mag") * 2 + (A.atk || 0);
    baseDef = 5 + lv("def") * 2 + (A.def || 0);
    baseHp = 50 + Math.floor(Math.pow(lv("hp"), 1.6) * 6) + (A.hp || 0);
    eva = (10 + (A.def || 0)) * (1 + lv("eva") * 0.01 + (A.eva || 0) * 0.005);
    maxMp = 20 + lv("mag") * 5 + (A.mp || 0);
  } else {
    const b = hd.base(lvl);
    pow = b.pow + (A.atk || 0);
    acc = b.acc + (A.atk || 0) * 0.5;
    rng = b.rng + (A.atk || 0) * 0.5;
    mag = b.mag + (A.atk || 0) * 0.5;
    baseDef = b.def + (A.def || 0);
    baseHp = b.hp + (A.hp || 0);
    eva = 10 + (A.eva || 0) + b.acc * 0.15;
    maxMp = 20 + b.mag * 2 + (A.mp || 0);
  }

  /* 4. 内丹 / 翅膀：账号级乘算（对全队生效） */
  const ndMul = 1 + (S.neidan ? S.neidan.lv : 0) * 0.005;
  const wgMul = 1 + (S.wing ? S.wing.stage : 0) * 0.05;
  const GM = ndMul * wgMul;
  pow *= GM; acc *= GM; rng *= GM; mag *= GM;
  baseHp *= GM; baseDef *= GM; eva *= GM;

  /* 5. 职业修正 */
  const mod = (hd && hd.mod) || {};
  if (mod.hpPct) baseHp *= 1 + mod.hpPct;
  if (mod.defPct) baseDef *= 1 + mod.defPct;

  /* 6. 队伍协同 */
  const buff = (typeof teamBuffs === "function") ? teamBuffs() : { dmg: 0, crit: 0, aspd: 0, edmg: 0, heal: 0, red: 0, splash: 0, critDmg: 0, regen: 0, defPct: 0 };
  const dmgPct = buff.dmg || 0;
  pow *= 1 + dmgPct / 100;
  baseDef *= 1 + (buff.defPct || 0) / 100;   /* 祭司光环：防御力加成 */

  /* 7. 百分比词条汇总 + 钳制 */
  const cap = (k, v) => Math.max(0, Math.min(AFFIX_CAP[k] == null ? v : AFFIX_CAP[k], v));
  const out = {
    acc: Math.floor(acc), pow: Math.floor(pow), def: Math.floor(baseDef),
    maxHp: Math.floor(baseHp), rng: Math.floor(rng), mag: Math.floor(mag),
    maxMp: Math.floor(maxMp), eva: Math.floor(eva),
    crit: Math.min(100, 5 + (A.crit || 0) + (mod.crit || 0) + (buff.crit || 0)),
    critDmg: 150 + (A.critDmg || 0) + (buff.critDmg || 0),
    eqCritDmg: A.critDmg || 0,
    aspd: cap("aspd", (A.aspd || 0) + (mod.aspd || 0) + (buff.aspd || 0)),
    ls: Math.min(100, A.ls || 0),
    atkB: A.atk || 0, defB: A.def || 0, hpB: A.hp || 0,
    str: A.str || 0, int: A.int || 0, agi: A.agi || 0, vit: A.vit || 0, ten: A.ten || 0,
    ndMul, wgMul, buff, cls: i, lv: lvl
  };
  /* 其余属性统一按 AFFIX_CAP 钳制，战斗侧可放心直接使用 */
  const KEYS = ["pierce","combo","red","regen","thorns","loot","pdmg","edmg","splash","hitPct","resPierce","rage",
    "allres","absorb","healShield","undying","healBoost","actSpd","taunt","dispel","mastery","resistPush","debuffRed","ohDmg",
    "eFire","eIce","eThunder","ePoison","eShadow","eHoly"];
  for (const k of KEYS) out[k] = cap(k, A[k] || 0);
  out.hitPct = cap("hitPct", (A.hitPct || 0) + (A.hit || 0));
  out.regen = cap("regen", (A.regen || 0) + (buff.regen || 0));   /* 祭司光环：回血加成（面板单位 0.1%） */
  /* 职业元素亲和：带有元素的职业自带 30% 本元素增伤（对同属性敌人再放大） */
  if (hd && hd.elem >= 0) out[elemKey(hd.elem)] = cap(elemKey(hd.elem), (out[elemKey(hd.elem)] || 0) + 30);
  out.red = cap("red", (A.red || 0) + (mod.red || 0) + (buff.red || 0));
  out.edmg = cap("edmg", (A.edmg || 0) + (mod.edmg || 0) + (buff.edmg || 0));
  out.healBoost = cap("healBoost", (A.healBoost || 0) + (mod.healBoost || 0) + (buff.heal || 0));
  out.taunt = cap("taunt", (A.taunt || 0) + (mod.taunt || 0));
  out.combo = cap("combo", (A.combo || 0) + (mod.combo || 0));
  out.pierce = cap("pierce", (A.pierce || 0) + (mod.pierce || 0));
  out.splash = cap("splash", (A.splash || 0) + (buff.splash || 0));
  out.shield = Math.floor(A.shield || 0);
  out.elemId = hd ? hd.elem : -1;
  /* 主将保留「战斗流派」自由切换：魔法流派时按自身最高元素结算，其余流派为无属性 */
  out.style = (i === 0) ? (S.style || "melee") : (hd ? hd.style : "melee");
  if (i === 0) {
    if (out.style === "magic") {
      let best = 0, bv = -1;
      for (let m = 0; m < 6; m++) { const v = out[ELEM_KEYS[m]] || 0; if (v > bv) { bv = v; best = m; } }
      out.elemId = best;
    } else out.elemId = -1;
  }
  if (__pCacheOn) __pCache[i] = out;
  return out;
}
/* 元素增伤：全元素词条通用叠加；与怪物同元素时额外放大该元素并给固定加成 */
function elemBonus(p, me) {
  let s = 0;
  for (const k of ELEM_KEYS) s += p[k] || 0;
  if (me != null && me >= 0 && p.elemId === me) s += (p[elemKey(me)] || 0) * 1.5 + 25;
  return s;
}
function dmgReduce(def, atk) {
  if (atk + def <= 0) return 0.40;
  const ratio = def/(atk+def);
  return Math.min(0.85, 0.40 + ratio*0.45);
}
function gemTotals(i) {
  const o = {atk:0,def:0,hp:0,critDmg:0};
  const eq = (typeof heroEq === "function") ? heroEq(i | 0) : S.eq;
  for (const sl of SLOTS) {
    const e = eq[sl.id]; if (!e) continue;
    (e.gems||[]).forEach((g)=>{ if (g) o[g.t] = (o[g.t]||0) + gemVal(g.t, g.l); });
  }
  return o;
}
const hitRate = (a,e) => {
  const lo = Math.max(cfg("hitFloor")/100, 1 - cfg("evCapPct")/100);
  if (e <= 0) return 1;
  if (a <= 0) return lo;
  const raw = Math.pow(a,1.4)/(Math.pow(a,1.4)+Math.pow(e,1.4));
  return Math.max(lo, Math.min(1, raw));
};
/* 面板属性文本化（属性总览页 / 装备提示共用） */
function statTxt(k, v) {
  if (!v) return "";
  const s = STA[k];
  /* 数值缩放层 */
  if (k === "regen") return `💗回血+${dregen(v)}%/s`;
  if (!s) return `${k}+${dnum(v)}`;
  if (k === "shield") return `🔰${s.n}+${dnum(v)}`;
  if (s.pct) return k === "critDmg"
    ? `${s.ic}${s.n}+${dpct(v)}%（×${dcd(v)}）`
    : `${s.ic}${s.n}+${dpct(v)}%`;
  return `${s.ic}${s.n}+${dnum(v)}`;
}
