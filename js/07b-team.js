"use strict";
/* ============================================================
   ★ 模块 I2：属性族 + 五维 + 元素 + 多英雄小队
   ------------------------------------------------------------
   本文件是「装备词条 → 战斗属性 → 小队协同」的公共数据底座：
     · STA          全部属性定义（名称/分组/百分比/上限/说明）
     · DIM_*        五维主属性 → 战斗面板的换算
     · ELEM_*        六大元素
     · HERO_DEF     五名英雄（职业/流派/元素/成长）
     · 队伍         上阵最多 3 人，第 1 位站前排
   两版（2D / 1D）共用同一份，禁止分叉。
   ============================================================ */

/* ===== 属性族：分组 ===== */
const STA_GROUP = [
  { id: "pri", n: "五维 · 基础主属性", ic: "💠" },
  { id: "off", n: "输出 · 增伤与暴击", ic: "🔥" },
  { id: "def", n: "防御 · 生存与抗性", ic: "🛡️" },
  { id: "uti", n: "机制 · 控制与辅助", ic: "⚙️" }
];

/* ===== 属性定义 =====
   pct: 以 % 显示；cap: 面板上限；g: 分组；d: 帮助页说明 */
const STA = {
  /* —— 五维 —— */
  str: { n: "力量", ic: "💪", g: "pri", cap: 999999, d: "+3 物攻，+0.4% 物理增伤" },
  int: { n: "智力", ic: "🔮", g: "pri", cap: 999999, d: "+2 魔攻，+0.4% 元素增伤，+4 法力" },
  agi: { n: "敏捷", ic: "🌪️", g: "pri", cap: 999999, d: "+0.12% 攻速，+0.7 命中，+0.5 闪避，+0.06% 行动条" },
  vit: { n: "活力", ic: "💚", g: "pri", cap: 999999, d: "+6 生命，+0.04 回血" },
  ten: { n: "坚韧", ic: "🪨", g: "pri", cap: 999999, d: "+0.1% 减伤，+0.4% 全抗" },

  /* —— 输出 —— */
  pdmg: { n: "物理增伤", ic: "🗡️", g: "off", pct: 1, cap: 200, d: "物理伤害直接提升" },
  edmg: { n: "元素增伤", ic: "✨", g: "off", pct: 1, cap: 200, d: "元素伤害直接提升（全元素通用）" },
  eFire: { n: "火焰伤害", ic: "🔥", g: "off", pct: 1, cap: 150, d: "火属性伤害增幅，对火属性敌人额外加成" },
  eIce: { n: "寒冰伤害", ic: "❄️", g: "off", pct: 1, cap: 150, d: "冰属性伤害增幅" },
  eThunder: { n: "雷电伤害", ic: "⚡", g: "off", pct: 1, cap: 150, d: "雷属性伤害增幅" },
  ePoison: { n: "毒素伤害", ic: "☠️", g: "off", pct: 1, cap: 150, d: "毒属性伤害增幅" },
  eShadow: { n: "暗影伤害", ic: "🌑", g: "off", pct: 1, cap: 150, d: "暗属性伤害增幅" },
  eHoly: { n: "神圣伤害", ic: "🌟", g: "off", pct: 1, cap: 150, d: "圣属性伤害增幅" },
  crit: { n: "暴击率", ic: "💥", g: "off", pct: 1, cap: 50, d: "暴击概率（面板含基础 5%）" },
  critDmg: { n: "暴击伤害", ic: "🔥", g: "off", pct: 1, cap: 10000, d: "暴击时的伤害倍率（含基础 150%）" },
  aspd: { n: "攻速", ic: "⚡", g: "off", pct: 1, cap: 200, d: "行动条推进速度，直接决定出手频率" },
  ls: { n: "吸血", ic: "🩸", g: "off", pct: 1, cap: 20, d: "造成伤害后按最大生命回复" },
  pierce: { n: "破甲", ic: "🎯", g: "off", pct: 1, cap: 60, d: "无视目标该比例的闪避" },
  combo: { n: "连击", ic: "🌀", g: "off", pct: 1, cap: 40, d: "概率追加一次 60% 伤害的追击" },
  splash: { n: "溅射", ic: "💫", g: "off", pct: 1, cap: 120, d: "对主目标追加额外伤害（单体战全额折算）" },
  hitPct: { n: "命中修正", ic: "🎯", g: "off", pct: 1, cap: 40, d: "直接提高命中率估值" },
  ohDmg: { n: "溢出治疗转伤", ic: "⚡", g: "off", pct: 1, cap: 200, d: "手套专属：满血时溢出的治疗/吸血按比例转化为对怪物的额外伤害" },
  resPierce: { n: "抗性穿透", ic: "🗝️", g: "off", pct: 1, cap: 40, d: "无视目标该比例的元素抗性" },
  rage: { n: "怒气效率", ic: "🍃", g: "off", pct: 1, cap: 120, d: "全队怒气获取速度，决定奥义频率" },

  /* —— 防御 —— */
  hp: { n: "生命", ic: "❤️", g: "def", cap: 99999999, d: "生命上限" },
  def: { n: "防御", ic: "🛡️", g: "def", cap: 99999999, d: "按 防御/(防御+敌攻) 提供基础减伤" },
  eva: { n: "闪避", ic: "💨", g: "def", cap: 99999999, d: "闪避值，与敌人命中对抗" },
  red: { n: "减伤", ic: "🪖", g: "def", pct: 1, cap: 50, d: "受到的伤害再按此比例削减（与防御乘算）" },
  allres: { n: "全元素抗", ic: "🧿", g: "def", pct: 1, cap: 50, d: "减免受到的元素伤害" },
  absorb: { n: "伤害吸收", ic: "🫧", g: "def", pct: 1, cap: 30, d: "每次受击按比例吸收伤害" },
  shield: { n: "护盾", ic: "🔰", g: "def", cap: 99999999, d: "受击优先消耗的护盾值（每秒自动回充一部分）" },
  healShield: { n: "治疗转盾", ic: "💠", g: "def", pct: 1, cap: 50, d: "受到的治疗按比例转化为护盾" },
  regen: { n: "回血", ic: "💗", g: "def", pct: 1, cap: 60, d: "每秒回复最大生命的百分比（面板单位为 0.1%）" },
  thorns: { n: "反伤", ic: "🌵", g: "def", pct: 1, cap: 200, d: "把受到的伤害按比例反弹给攻击者" },
  undying: { n: "濒死无敌", ic: "🕯️", g: "def", pct: 1, cap: 25, d: "致命一击时概率以 1 点生命存活（30 秒冷却）" },

  /* —— 机制 —— */
  actSpd: { n: "行动条速度", ic: "⏱️", g: "uti", pct: 1, cap: 80, d: "行动条推进加成，先手与出手频率" },
  taunt: { n: "嘲讽", ic: "📢", g: "uti", pct: 1, cap: 150, d: "提高敌人攻击自己的权重，保护后排" },
  dispel: { n: "驱散", ic: "🧹", g: "uti", pct: 1, cap: 100, d: "每次行动概率清除自身一个负面状态" },
  mastery: { n: "效果精通", ic: "🎼", g: "uti", pct: 1, cap: 80, d: "延长自身施加的护盾/治疗/增益效果" },
  resistPush: { n: "抗推条", ic: "🧱", g: "uti", pct: 1, cap: 60, d: "减免敌人技能对行动条的推后" },
  debuffRed: { n: "负面抗性", ic: "🧪", g: "uti", pct: 1, cap: 60, d: "缩短自身负面状态持续时间" },
  healBoost: { n: "治疗提升", ic: "💞", g: "uti", pct: 1, cap: 100, d: "提高自身治疗与护盾量" },
  loot: { n: "战利", ic: "💰", g: "uti", pct: 1, cap: 100, d: "金币与经验收益提升" }
};

/* 面板统计顺序（五维 → 输出 → 防御 → 机制） */
const STA_ORDER = [
  "str", "int", "agi", "vit", "ten",
  "pdmg", "edmg", "eFire", "eIce", "eThunder", "ePoison", "eShadow", "eHoly",
  "crit", "critDmg", "aspd", "ls", "pierce", "combo", "splash", "hitPct", "resPierce", "rage", "ohDmg",
  "hp", "def", "eva", "red", "allres", "absorb", "shield", "healShield", "regen", "thorns", "undying",
  "actSpd", "taunt", "dispel", "mastery", "resistPush", "debuffRed", "healBoost", "loot"
];
const DIM_KEYS = ["str", "int", "agi", "vit", "ten"];
const ELEM_KEYS = ["eFire", "eIce", "eThunder", "ePoison", "eShadow", "eHoly"];

/* ===== 五维 → 战斗面板换算 ===== */
const DIM_CONV = {
  str: { atk: 3, pdmg: 0.4 },
  int: { atk: 2, edmg: 0.4, mp: 4 },
  agi: { aspd: 0.12, hit: 0.7, eva: 0.5, actSpd: 0.06 },
  vit: { hp: 6, regen: 0.04 },
  ten: { red: 0.1, allres: 0.4 }
};
function dimBonus(A) {
  const o = {};
  for (const k of DIM_KEYS) {
    const v = A[k] || 0;
    if (!v) continue;
    const c = DIM_CONV[k];
    for (const t in c) o[t] = (o[t] || 0) + v * c[t];
  }
  return o;
}

/* ===== 六大元素 ===== */
const ELEM_DEF = [
  { id: 0, n: "火", ic: "🔥", col: "#ff7a45" },
  { id: 1, n: "冰", ic: "❄️", col: "#6fd0ff" },
  { id: 2, n: "雷", ic: "⚡", col: "#ffe14a" },
  { id: 3, n: "毒", ic: "☠️", col: "#8ede5a" },
  { id: 4, n: "暗", ic: "🌑", col: "#b06cff" },
  { id: 5, n: "圣", ic: "🌟", col: "#fff0a8" }
];
function elemKey(id) { return ELEM_KEYS[id] || ELEM_KEYS[0]; }

/* ===== 英雄定义 ===== */
const TEAM_MAX = 3;
const HERO_DEF = [
  {
    id: "sword", n: "剑士", ic: "🗡️", style: "melee", elem: -1,
    tag: "前排 · 坦克",
    d: "全队肉盾。生命与减伤最高，自带嘲讽，为后排挡刀；奥义为破军斩。",
    color: "#8fb4ff",
    base: (lv) => ({ pow: 9 + lv * 2.8, hp: 95 + lv * 17, def: 6 + lv * 2.0, acc: 12 + lv * 2.2, rng: 10 + lv, mag: 10 + lv }),
    mod: { hpPct: 0.30, defPct: 0.15, red: 10, taunt: 70 }
  },
  {
    id: "ranger", n: "游侠", ic: "🏹", style: "ranged", elem: -1,
    tag: "后排 · 物理",
    d: "高速连射。攻速与连击最高，靠行动条抢手；奥义为万箭齐发。",
    color: "#8ee7a8",
    base: (lv) => ({ pow: 10 + lv * 3.0, hp: 58 + lv * 10, def: 3 + lv * 1.1, acc: 14 + lv * 2.4, rng: 14 + lv * 2.6, mag: 10 + lv }),
    mod: { aspd: 12, combo: 8 }
  },
  {
    id: "mage", n: "法师", ic: "🔮", style: "magic", elem: 0,
    tag: "后排 · 元素",
    d: "元素爆发。元素增伤与法力最高，攻击附带火元素；奥义为元素风暴。",
    color: "#c08fff",
    base: (lv) => ({ pow: 8 + lv * 2.6, hp: 46 + lv * 8, def: 3 + lv * 1.0, acc: 10 + lv, rng: 10 + lv, mag: 16 + lv * 3.2 }),
    mod: { edmg: 30, hpPct: -0.10 }
  },
  {
    id: "priest", n: "祭司", ic: "✨", style: "magic", elem: 5,
    tag: "后排 · 治疗",
    d: "团队续航。每秒为最残血队友回复，圣属性攻击；奥义为圣光洗礼（全体治疗＋护盾）。",
    color: "#ffe6a0",
    base: (lv) => ({ pow: 6 + lv * 1.9, hp: 62 + lv * 11, def: 4 + lv * 1.4, acc: 10 + lv, rng: 10 + lv, mag: 12 + lv * 2.4 }),
    mod: { healBoost: 35, hpPct: 0.10 }
  },
  {
    id: "assassin", n: "刺客", ic: "🔪", style: "melee", elem: 4,
    tag: "中排 · 爆发",
    d: "单体爆发。暴击与破甲极高，攻击附带暗元素；奥义为影袭（无视闪避）。",
    color: "#ff9fb0",
    base: (lv) => ({ pow: 11 + lv * 3.3, hp: 52 + lv * 8.5, def: 3 + lv * 1.0, acc: 15 + lv * 2.6, rng: 10 + lv, mag: 10 + lv }),
    mod: { crit: 12, pierce: 12 }
  }
];
const HERO_UNLOCK = [
  { d: "初始英雄" },
  { lv: 40, d: "任一战斗技能 Lv40" },
  { lv: 60, d: "任一战斗技能 Lv60" },
  { lv: 80, d: "任一战斗技能 Lv80" },
  { reb: 1, d: "第 1 次转生" }
];

/* ===== 队伍协同（团队配合） ===== */
const TEAM_SYNERGY = [
  { id: "mix", n: "职业搭配", d: "每多一名不同职业上阵，全队伤害 +4%（最多 +8%）" },
  { id: "holy", n: "圣盾同盟", d: "剑士＋祭司：剑士减伤 +10%，祭司治疗 +15%" },
  { id: "hunt", n: "猎影疾行", d: "游侠＋刺客：全队暴击 +8%，攻速 +8%" },
  { id: "elem", n: "元素圣祷", d: "法师＋祭司：全队元素增伤 +18%" },
  { id: "burst", n: "爆裂箭雨", d: "法师＋游侠：全队溅射 +10%" },
  { id: "tri", n: "铁三角", d: "剑士＋法师＋祭司：全队伤害 +8%" },
  { id: "aura", n: "祭司光环", d: "祭司上阵：按祭司等级给全队回血/爆伤/暴击/攻击/防御加成（见英雄页）" }
];
/* ★ 祭司光环：祭司✨上阵时按自身等级给全队温和增益。
   曲线（L=祭司等级）：爆伤 +0.6L、回血 +0.15L（面板单位0.1%）、防御 +0.05L%、
   攻击(全队伤害) +0.03L%、暴击 +0.02L%。Lv120 时约 +72爆伤/+1.8%回血/+6%防/+3.6%攻/+2.4%暴击，
   高等级靠 AFFIX_CAP 钳制，不变态也不鸡肋。 */
const PRIEST_CLS = (() => { const i = HERO_DEF.findIndex((h) => h.id === "priest"); return i >= 0 ? i : 3; })();
function priestAura() {
  const o = { lv: 0, critDmg: 0, regen: 0, defPct: 0, dmg: 0, crit: 0 };
  const team = activeTeam();
  for (const i of team) {
    const h = heroAt(i);
    if (!h || (h.cls | 0) !== PRIEST_CLS) continue;
    o.lv = Math.max(1, h.lv | 0);
    break;   /* 队伍里最多一名祭司，取最高等级 */
  }
  if (!o.lv) return o;
  const L = o.lv;
  o.critDmg = Math.floor(L * 0.6);
  o.regen = Math.floor(L * 0.15);
  o.defPct = +(L * 0.05).toFixed(1);
  o.dmg = +(L * 0.03).toFixed(1);
  o.crit = +(L * 0.02).toFixed(1);
  return o;
}
function teamClasses() {
  const out = [];
  const team = (S && Array.isArray(S.team)) ? S.team : [0];
  for (const idx of team) {
    const h = heroAt(idx);
    if (!h) continue;
    const id = HERO_DEF[h.cls | 0] ? HERO_DEF[h.cls | 0].id : "sword";
    if (out.indexOf(id) < 0) out.push(id);
  }
  return out;
}
function teamBuffs() {
  const cls = teamClasses();
  const has = (id) => cls.indexOf(id) >= 0;
  const o = { dmg: 0, crit: 0, aspd: 0, edmg: 0, heal: 0, red: 0, splash: 0,
    critDmg: 0, regen: 0, defPct: 0, list: [] };
  const add = (k, v, n, d) => { o[k] = (o[k] || 0) + v; o.list.push({ k, v, n, d }); };
  if (cls.length > 1) add("dmg", Math.min(8, (cls.length - 1) * 4), "职业搭配", `${cls.length} 名不同职业上阵，全队伤害 +${Math.min(8, (cls.length - 1) * 4)}%`);
  if (has("sword") && has("priest")) { add("red", 10, "圣盾同盟", "剑士减伤 +10%"); add("heal", 15, "圣盾同盟", "祭司治疗 +15%"); }
  if (has("ranger") && has("assassin")) { add("crit", 8, "猎影疾行", "全队暴击 +8%"); add("aspd", 8, "猎影疾行", "全队攻速 +8%"); }
  if (has("mage") && has("priest")) { add("edmg", 18, "元素圣祷", "全队元素增伤 +18%"); }
  if (has("mage") && has("ranger")) { add("splash", 10, "爆裂箭雨", "全队溅射 +10%"); }
  if (has("sword") && has("mage") && has("priest")) { add("dmg", 8, "铁三角", "战法牧齐备，全队伤害 +8%"); }
  /* ★ 祭司光环：按祭司等级给全队五项温和增益 */
  const au = priestAura();
  if (au.lv) {
    o.critDmg += au.critDmg; o.regen += au.regen; o.defPct += au.defPct;
    o.dmg += au.dmg; o.crit += au.crit;
    o.list.push({ k: "aura", v: au.lv, n: "祭司光环", d: `祭司 Lv${au.lv}：全队爆伤+${au.critDmg}、回血+${(au.regen/10).toFixed(1)}%/s、防御+${au.defPct}%、攻击+${au.dmg}%、暴击+${au.crit}%` });
  }
  return o;
}
function activeSynergy() {
  const cls = teamClasses();
  const has = (id) => cls.indexOf(id) >= 0;
  const on = [];
  if (cls.length > 1) on.push("mix");
  if (has("sword") && has("priest")) on.push("holy");
  if (has("ranger") && has("assassin")) on.push("hunt");
  if (has("mage") && has("priest")) on.push("elem");
  if (has("mage") && has("ranger")) on.push("burst");
  if (has("sword") && has("mage") && has("priest")) on.push("tri");
  if (priestAura().lv) on.push("aura");
  return on;
}

/* ===== 英雄状态存取 ===== */
function heroLvCap() { return (typeof effCap === "function") ? effCap() : 100; }
/* 主将（剑士）等级 = 自身最高战斗技能等级：打怪涨技能即涨等级。
   主将的面板与装备需求仍由技能等级决定，这里只是把「英雄等级」这条展示线接到技能上，
   避免出现「技能 100 级、剑士却一直 Lv1」的怪象。 */
function mainSkillLv() {
  if (!S || !S.skills || typeof S.skills !== "object") return 1;
  let m = 1;
  for (const k in S.skills) {
    const v = S.skills[k] && (S.skills[k].lv | 0);
    if (v > m) m = v;
  }
  return Math.max(1, Math.min(heroLvCap(), m));
}
function syncMainHeroLv() {
  if (!S || !Array.isArray(S.heroes) || !S.heroes.length) return 1;
  const h = S.heroes[0];
  if (!h) return 1;
  h.lv = mainSkillLv();
  h.xp = 0;              /* 主将的经验来自技能，不走英雄经验条 */
  return h.lv;
}
function heroUnlocked(i) {
  i = i | 0;
  if (i <= 0) return true;
  const u = HERO_UNLOCK[i];
  if (!u) return false;
  if (u.reb != null) return (S ? (S.reb || 0) : 0) >= u.reb;
  if (u.lv != null) return (typeof maxCombatLv === "function" ? maxCombatLv() : 1) >= u.lv;
  return true;
}
function heroAt(i) {
  i = i | 0;
  if (!S) return null;
  if (!Array.isArray(S.heroes) || !S.heroes.length) ensureHeroes();
  return S.heroes[i] || S.heroes[0] || null;
}
function heroDef(i) {
  const h = heroAt(i);
  return HERO_DEF[(h ? h.cls : i) | 0] || HERO_DEF[0];
}
function heroEq(i) {
  i = i | 0;
  if (!S) return {};
  if (i <= 0) return S.eq || (S.eq = { weapon: null, helmet: null, armor: null, boots: null, gloves: null, ring: null });
  const h = heroAt(i);
  if (!h) return {};
  if (!h.eq || typeof h.eq !== "object") h.eq = { weapon: null, helmet: null, armor: null, boots: null, gloves: null, ring: null };
  for (const sl of SLOTS) if (!(sl.id in h.eq)) h.eq[sl.id] = null;
  return h.eq;
}
function heroHp(i) {
  i = i | 0;
  if (i <= 0) return S ? (S.hp || 0) : 0;
  const h = heroAt(i);
  return h ? Math.max(0, h.hp || 0) : 0;
}
function setHeroHp(i, v) {
  i = i | 0;
  v = Math.max(0, +v || 0);
  if (i <= 0) { S.hp = v; return; }
  const h = heroAt(i); if (h) h.hp = v;
}
function heroXpNeed(lv) { return Math.floor((200 * lv + 14 * lv * lv) * (typeof cfg === "function" ? cfg("xpCf") : 1)); }
function addHeroXp(i, amt) {
  i = i | 0;
  if (i === 0) return;      /* 主将不喝英雄经验：等级由技能等级同步，避免两套成长打架 */
  const h = heroAt(i); if (!h || !(amt > 0)) return;
  const cap = heroLvCap();
  if (h.lv >= cap) return;
  h.xp = (h.xp || 0) + amt;
  let ups = 0;
  while (h.lv < cap && h.xp >= heroXpNeed(h.lv)) { h.xp -= heroXpNeed(h.lv); h.lv++; ups++; }
  if (ups) {
    __pCacheReset();   /* 英雄等级变化 → 清空离线面板缓存 */
    if (i !== 0) log(`🎖️ ${HERO_DEF[h.cls].ic}${HERO_DEF[h.cls].n} 升到 Lv${h.lv}！`);
  }
}
/* 上阵英雄（第 1 位为前排） */
function activeTeam() {
  if (!S) return [0];
  if (!Array.isArray(S.team) || !S.team.length) ensureHeroes();
  return Array.isArray(S.team) && S.team.length ? S.team : [0];
}
function teamSize() { return activeTeam().length; }

/* ===== 初始化 / 迁移 ===== */
function ensureHeroes() {
  if (!S) return;
  if (!Array.isArray(S.heroes)) S.heroes = [];
  for (let i = 0; i < HERO_DEF.length; i++) {
    let h = S.heroes[i];
    if (!h || typeof h !== "object") { h = {}; S.heroes[i] = h; }
    h.cls = i;
    if (!(h.lv >= 1)) h.lv = 1;
    h.lv = Math.max(1, Math.min(heroLvCap(), h.lv | 0));
    if (h.xp == null || !isFinite(h.xp)) h.xp = 0;
    if (h.ab == null || !isFinite(h.ab)) h.ab = 0;
    if (h.deadT == null || !isFinite(h.deadT)) h.deadT = 0;
    if (h.sh == null || !isFinite(h.sh)) h.sh = 0;
    if (h.undCd == null || !isFinite(h.undCd)) h.undCd = 0;
    if (i === 0) { h.lv = mainSkillLv(); h.xp = 0; delete h.eq; continue; }
    if (!h.eq || typeof h.eq !== "object") h.eq = { weapon: null, helmet: null, armor: null, boots: null, gloves: null, ring: null };
    for (const sl of SLOTS) if (!(sl.id in h.eq)) h.eq[sl.id] = null;
    /* 首次出场（新档/旧档补全）且身上全空 → 发一套初始装备；只发一次，之后玩家全卸下也不会自动补发 */
    if (!h.starter) {
      const allEmpty = SLOTS.every((sl) => !h.eq[sl.id]);
      if (allEmpty && typeof starterGearSet === "function") {
        try { h.eq = starterGearSet(); } catch (e) {}
      }
      h.starter = 1;
    }
    if (h.hp == null || !isFinite(h.hp) || h.hp < 0) h.hp = -1;   /* -1 = 待填满 */
  }
  S.heroes.length = HERO_DEF.length;
  if (!Array.isArray(S.team)) S.team = [0, 1, 2];
  const seen = {};
  S.team = S.team.filter((x) => {
    x = x | 0;
    if (x < 0 || x >= HERO_DEF.length || seen[x]) return false;
    seen[x] = 1;
    return heroUnlocked(x);
  });
  if (S.team.indexOf(0) < 0) S.team.unshift(0);
  S.team = S.team.slice(0, TEAM_MAX);
  if (!S.team.length) S.team = [0];
  if (S.teamRage == null || !isFinite(S.teamRage)) S.teamRage = 0;
  S.teamRage = Math.max(0, Math.min(100, S.teamRage));
  /* 副将首次出场补满血 */
  for (let i = 1; i < HERO_DEF.length; i++) {
    const h = S.heroes[i];
    if (h.hp < 0) { try { h.hp = P(i).maxHp; } catch (e) { h.hp = 100; } }
  }
}
function migrateHeroes() {
  ensureHeroes();
  /* 旧档：主将沿用原流派与装备，队伍先只上阵主将，由玩家自行招募 */
  if (!S.team || !S.team.length) S.team = [0];
  if (S.teamRage == null) S.teamRage = 0;
  /* 兜底修复：刚转生（技能还全是 1 级）却带着高等级副将 → 是旧版本转生没清副将的残留，按转生规则补一次 */
  if (rebornFresh() && S.heroes.some((h, idx) => idx > 0 && h && (h.lv | 0) > 1)) {
    resetHeroesForRebirth();
    try { log("🛠️ 检测到转生后残留的副将等级，已按转生规则自动重置"); } catch (e) {}
  }
}
/* 技能是否刚被转生重置过（全部为 Lv1） */
function rebornFresh() {
  if (!S || !S.skills) return false;
  let n = 0, sum = 0;
  for (const k in S.skills) { n++; sum += (S.skills[k].lv | 0); }
  return n > 0 && sum === n;
}
/* 转生：副将与主将同等对待——等级归 1、清空身上装备、重新发初始六件套
   （主将的 S.eq 由 giveStarterGear 处理，这里只管 heroes[1..]） */
function resetHeroesForRebirth() {
  if (!S) return;
  ensureHeroes();
  let n = 0;
  for (let i = 1; i < S.heroes.length; i++) {
    const h = S.heroes[i];
    if (!h) continue;
    h.lv = 1; h.xp = 0;
    h.ab = 0; h.deadT = 0; h.sh = 0; h.undCd = 0;
    h.eq = (typeof starterGearSet === "function")
      ? starterGearSet()
      : { weapon: null, helmet: null, armor: null, boots: null, gloves: null, ring: null };
    try { h.hp = P(i).maxHp; } catch (e) { h.hp = -1; }
    n++;
  }
  S.team = [0];
  S.teamRage = 0;
  syncMainHeroLv();      /* 转生后技能已回 Lv1，主将等级随之回 1 */
  if (n) log(`🦸 副将已重置：${n} 名英雄等级归 Lv1、装备清空并换上玄铁新手六件套（队伍回到主将单上阵）`);
}
/* 队伍变动：上阵 / 下阵 / 调整前后排 */
function setTeamOrder(list) {
  if (!Array.isArray(list)) return;
  const out = [0];   /* 主将固定前排第一 */
  for (const v of list) {
    const x = v | 0;
    if (x === 0 || out.indexOf(x) >= 0) continue;
    if (x < 0 || x >= HERO_DEF.length || !heroUnlocked(x)) continue;
    out.push(x);
    if (out.length >= TEAM_MAX) break;
  }
  S.team = out;
  log(`👥 出战队伍：${out.map((i) => `${HERO_DEF[i].ic}${HERO_DEF[i].n}`).join(" → ")}（第1位前排）`);
  saveGame(); renderTop(); renderPanel();
}
function toggleHeroTeam(i) {
  i = i | 0;
  if (i === 0) { log("🗡️ 主将固定上阵且站前排，无法下阵"); return; }
  if (!heroUnlocked(i)) {
    const u = HERO_UNLOCK[i];
    log(`🔒 ${HERO_DEF[i].n} 未解锁：需 ${u ? u.d : "?"}`);
    return;
  }
  const t = activeTeam().slice();
  const at = t.indexOf(i);
  if (at >= 0) { t.splice(at, 1); setTeamOrder(t); return; }
  if (t.length >= TEAM_MAX) { log(`⚠️ 最多上阵 ${TEAM_MAX} 人，请先下阵一位`); return; }
  t.push(i);
  setTeamOrder(t);
}
/* 一键装备最优：按「主属性 + 词条强度」估价，给指定英雄补齐六槽 */
function eqScore(e, i) {
  if (!e) return -1;
  const v = eqVal(e);
  let s = 0;
  s += (v.atk || 0) * 1.0 + (v.hp || 0) * 0.22 + (v.def || 0) * 1.6 + (v.eva || 0) * 1.2;
  s += (v.crit || 0) * 26 + (v.critDmg || 0) * 0.7 + (v.aspd || 0) * 12 + (v.ls || 0) * 14;
  s += (v.pierce || 0) * 14 + (v.combo || 0) * 16 + (v.red || 0) * 20 + (v.regen || 0) * 9;
  s += (v.thorns || 0) * 5 + (v.loot || 0) * 8;
  for (const k of STA_ORDER) {
    if (["hp", "def", "eva", "crit", "critDmg", "aspd", "ls", "pierce", "combo", "red", "regen", "thorns", "loot"].indexOf(k) >= 0) continue;
    const val = v[k] || 0;
    if (val) s += val * (STA[k] && STA[k].pct ? 6 : 4);
  }
  return s;
}
function autoEquipBest(i) {
  i = i | 0;
  const eq = heroEq(i);
  let moved = 0;
  for (const sl of SLOTS) {
    let best = null, bestK = null, bestS = eqScore(eq[sl.id], i);
    for (const { key, e } of bagEquips()) {
      if (e.slot !== sl.id) continue;
      if (!canWearHero(e, i)) continue;
      const s = eqScore(e, i);
      if (s > bestS) { bestS = s; best = e; bestK = key; }
    }
    if (!best) continue;
    const old = eq[sl.id];
    delete S.slotMap[bestK];
    if (old) addEq(old, true);
    eq[sl.id] = best;
    moved++;
  }
  if (moved) { log(`⚡ ${heroDef(i).n}：自动更换了 ${moved} 件更优装备`); saveGame(); renderPanel(); }
  else log(`${heroDef(i).n}：当前已是最优配置（背包中没有更好的可穿装备）`);
}
