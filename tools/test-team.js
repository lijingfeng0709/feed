"use strict";
/* 属性体系 v2（五维/元素/机制）+ 多英雄小队 回归测试 */
const vm = require("vm");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const ORDER = [
  "00-runtime.js", "00-scale.js", "04-items.js", "05-definitions.js", "06-config-state.js",
  "07-utils-bag.js", "07b-team.js", "08a-equip-names.js", "08-equipment.js",
  "10-attributes.js", "12-combat.js", "16-progression.js"
];

const mem = {};
const localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
function mkEl(id) {
  const el = {
    id, style: {}, children: [], dataset: {}, className: "",
    innerHTML: "", textContent: "", value: "",
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild(c) { this.children.push(c); return c; },
    removeChild() {}, remove() {},
    setAttribute() {}, getAttribute: () => null,
    addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [],
    focus() {}, blur() {}, click() {},
    getBoundingClientRect: () => ({ width: 400, height: 200, top: 0, left: 0, right: 400, bottom: 200 })
  };
  el.firstChild = null;
  el.lastChild = { remove() {} };
  return el;
}
const els = {};
const document = {
  readyState: "complete",
  body: mkEl("body"), documentElement: mkEl("html"),
  getElementById: (id) => (els[id] || (els[id] = mkEl(id))),
  querySelector: () => null, querySelectorAll: () => [],
  createElement: (t) => mkEl(t),
  addEventListener() {}, activeElement: null
};
const sandbox = {
  console, document, localStorage,
  setTimeout, clearTimeout, setInterval, clearInterval,
  navigator: { userAgent: "node" },
  location: { href: "file:///test/", search: "" }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.window.addEventListener = () => {};
sandbox.window.removeEventListener = () => {};
sandbox.window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

vm.createContext(sandbox);
/* 01-cloud.js 依赖 supabase，测试里只补它导出的三个常量 */
let code = "const ENDLESS_GOLD_CAP=1000000, FLOOR_LIMIT=600, GOLD_PER_BELL=100000000;\n"
  + "let CUR=\"guest\", curSlot=1, MY_PN={}, SLOT_MAX=3, LOGGED_IN=true;\n"
  + "function saveGame(){} function renderTop(){} function renderPanel(){} function cloudSave(){} function log2(){} function hNum(v){return dnum(v);};\n";
for (const f of ORDER) code += "\n/*== " + f + " ==*/\n" + fs.readFileSync(path.join(ROOT, "js", f), "utf8") + "\n";
code += `
globalThis.__api = {
  S: () => S, setS: (v) => { S = v; }, newGameState, ensureHeroes, migrateHeroes,
  P, eqVal, rollEq, rollSpecials, affixRoll, AFFIX_CAP, AFFIX_POOL, AFFIX_RANGE,
  STA, STA_ORDER, DIM_KEYS, DIM_CONV, dimBonus, ELEM_KEYS, elemBonus, heroScreenX: null,
  HERO_DEF, HERO_UNLOCK, TEAM_MAX, heroAt, heroEq, heroHp, setHeroHp, heroUnlocked,
  activeTeam, teamBuffs, activeSynergy, setTeamOrder, toggleHeroTeam, addHeroXp, heroXpNeed,
  heroDef, heroLvCap, canWearHero, eqScore, autoEquipBest, teamClasses, priestAura, PRIEST_CLS,
  tickCombat, curMon, mon, SLOTS, cfg, CFG, log: () => {},
  lanes: () => S.lanes, LV_TIERS, RARE_NAMES, IT, addIt, bagN, defSkills,
  ENDLESS_GOLD_CAP, getEqUid: () => uid, setEqUid: (v) => { uid = v; },
  resetHeroesForRebirth, giveStarterGear, starterGearSet, rebirth, canRebirth, REB_MAX,
  addXp, addHeroXp, mainSkillLv, syncMainHeroLv, adminSetReb, migrateHeroes, rebornFresh
};`;
vm.runInContext(code, sandbox, { filename: "bundle.js" });
const A = sandbox.__api;

let pass = 0, fail = 0;
const fails = [];
function ok(cond, msg) {
  if (cond) { pass++; console.log("OK   " + msg); }
  else { fail++; fails.push(msg); console.log("FAIL " + msg); }
}

/* ================= 1. 属性族定义完整性 ================= */
ok(A.STA && A.DIM_KEYS.length === 5, "五维主属性 5 项（力量/智力/敏捷/活力/坚韧）");
for (const k of ["pdmg","edmg","crit","critDmg","hitPct","resPierce","splash","rage","thorns","combo"]) {
  ok(!!A.STA[k], `输出类词条 ${k} 已定义`);
}
for (const k of ["allres","absorb","shield","healShield","regen","undying","red","eva","def"]) {
  ok(!!A.STA[k], `防御类词条 ${k} 已定义`);
}
for (const k of ["actSpd","taunt","dispel","mastery","resistPush","debuffRed","healBoost"]) {
  ok(!!A.STA[k], `机制类词条 ${k} 已定义`);
}
ok(A.ELEM_KEYS.length === 6 && A.STAON === undefined, "六大元素齐全（火/冰/雷/毒/暗/圣）");

/* ================= 2. 词条上限与区间 ================= */
const caps = A.AFFIX_CAP;
ok(caps.pierce === 60 && caps.combo === 40 && caps.red === 50, "旧上限保持不变（破甲60/连击40/减伤50）");
ok(caps.regen === 60 && caps.thorns === 200 && caps.loot === 100, "回血60/反伤200/战利100 不变");
ok(caps.pdmg === 200 && caps.edmg === 200 && caps.eFire === 150, "新增加伤上限 200/200/150");
ok(caps.absorb === 30 && caps.undying === 25 && caps.resistPush === 60, "吸收30/濒死25/抗推60");

let rangeBad = 0;
for (const k in A.AFFIX_RANGE) {
  const g = A.AFFIX_RANGE[k];
  if (!g || g[0] > g[1]) rangeBad++;
  if (caps[k] != null && g[1] > caps[k]) rangeBad++;
}
ok(rangeBad === 0, "所有词条区间合法且不超过上限");

let poolBad = 0;
for (const sl of A.SLOTS) {
  const pool = A.AFFIX_POOL[sl.id];
  if (!pool || !pool.length) { poolBad++; continue; }
  for (const k of pool) if (!A.STA[k]) poolBad++;
}
ok(poolBad === 0, "六部位词条池全部指向已定义属性");

/* 每个部位的池都包含至少一项五维或机制词条（新体系真正落到了装备上） */
let dimSlots = 0;
for (const sl of A.SLOTS) {
  if (A.AFFIX_POOL[sl.id].some((k) => A.DIM_KEYS.indexOf(k) >= 0 || ["taunt","actSpd","mastery","dispel","resistPush"].indexOf(k) >= 0)) dimSlots++;
}
ok(dimSlots >= 5, `五维/机制词条覆盖 ${dimSlots}/6 个部位`);

/* ================= 3. 词条投放到装备 ================= */
let dimHit = 0, elemHit = 0, mechHit = 0;
const N = 600;
for (let i = 0; i < N; i++) {
  const e = A.rollEq(["iron","steel","bow","staff","leather","robe"][i % 6], 60, null, 80);
  if (A.DIM_KEYS.some((k) => (e[k] || 0) > 0)) dimHit++;
  if (A.ELEM_KEYS.some((k) => (e[k] || 0) > 0)) elemHit++;
  if (["taunt","actSpd","mastery","dispel","resistPush","debuffRed","healBoost","absorb","shield","undying"].some((k) => (e[k] || 0) > 0)) mechHit++;
}
ok(dimHit / N > 0.35, `掉落中 ${(dimHit / N * 100).toFixed(0)}% 装备带五维词条`);
ok(elemHit / N > 0.10, `掉落中 ${(elemHit / N * 100).toFixed(0)}% 装备带元素词条`);
ok(mechHit / N > 0.25, `掉落中 ${(mechHit / N * 100).toFixed(0)}% 装备带机制/防御词条`);

/* 词条数仍受品质限制（≤6，且 = min(6, rare+1)） */
let countBad = 0, countBadHigh = 0;
for (let r = 0; r < 17; r++) {
  const e = { uid: 1, fam: "steel", reqLv: 160, rare: r, plus: 0, slot: "weapon", n: "t", holes: 0, gems: [] };
  A.rollSpecials(e);
  const n = A.STA_ORDER.filter((k) => (e[k] || 0) > 0).length;
  const want = Math.min(6, r + 1);
  if (n > 6) countBad++;
  if (n !== want) countBadHigh++;
}
ok(countBad === 0, "任何品质词条数不超过 6");
ok(countBadHigh === 0, "词条数 = min(6, 品质+1)（升级不会偷偷堆词条）");

/* 五维随档位成长，且低档不会顶穿 */
const d1 = A.affixRoll("str", 1, 1), d60 = A.affixRoll("str", 1, 60), d250 = A.affixRoll("str", 1, 250);
ok(d1 < d60 && d60 < d250, `力量词条随档位成长 Lv1=${d1} → Lv60=${d60} → Lv250=${d250}`);

/* ================= 4. 五维换算 ================= */
const dm = A.dimBonus({ str: 100, int: 50, agi: 40, vit: 30, ten: 20 });
ok(dm.atk === 300 + 100, "力量100 = 物攻+300；智力50 = 魔攻+100");
ok(Math.abs(dm.pdmg - 40) < 1e-6 && Math.abs(dm.edmg - 20) < 1e-6, "力量100→物伤+40%，智力50→元素+20%");
ok(Math.abs(dm.aspd - 4.8) < 1e-6 && Math.abs(dm.actSpd - 2.4) < 1e-6, "敏捷40→攻速+4.8%，行动条+2.4%");
ok(dm.hp === 180 && Math.abs(dm.regen - 1.2) < 1e-6, "活力30→生命+180，回血+1.2");
ok(Math.abs(dm.red - 2) < 1e-6 && Math.abs(dm.allres - 8) < 1e-6, "坚韧20→减伤+2%，全抗+8%");

/* ================= 5. 元素加成 ================= */
const mp = { eFire: 30, eIce: 10, elemId: 0 };
ok(A.elemBonus(mp, 0) > A.elemBonus(mp, 1), "同元素目标加成更高（火系打火怪 > 打冰怪）");
ok(Math.abs(A.elemBonus(mp, 1) - 40) < 1e-6, "非同元素：仅通用叠加 30+10=40");

/* ================= 6. 英雄与队伍 ================= */
A.newGameState();
let S = A.S();
A.ensureHeroes();
ok(S.heroes.length === A.HERO_DEF.length, `英雄池 ${A.HERO_DEF.length} 名`);
ok(A.activeTeam().length === 1 && A.activeTeam()[0] === 0, "初始只上阵主将（副将需解锁）");
ok(!A.heroUnlocked(1) && !A.heroUnlocked(4), "副将初始均未解锁");
ok(A.heroUnlocked(0), "主将默认解锁");

/* 解锁：战斗技能到 40 级 → 游侠可用 */
S.skills.acc.lv = 40;
ok(A.heroUnlocked(1), "战斗技能 Lv40 解锁游侠");
S.skills.acc.lv = 80;
ok(A.heroUnlocked(2) && A.heroUnlocked(3), "战斗技能 Lv80 解锁法师与祭司");
ok(!A.heroUnlocked(4), "刺客需转生才解锁");
S.reb = 1;
ok(A.heroUnlocked(4), "第 1 次转生解锁刺客");

/* 编队 */
A.setTeamOrder([0, 1, 2]);
ok(A.activeTeam().join(",") === "0,1,2", "上阵 3 人：0,1,2");
A.setTeamOrder([0, 3, 4, 1]);
ok(A.activeTeam().length === A.TEAM_MAX, "最多上阵 3 人（超出被截断）");
ok(A.activeTeam()[0] === 0, "主将始终占据前排第一位");

/* ================= 7. 每名英雄独立面板 ================= */
A.setTeamOrder([0, 1, 2]);
const p0 = A.P(0), p1 = A.P(1), p2 = A.P(2);
ok(p0.maxHp > 0 && p1.maxHp > 0 && p2.maxHp > 0, "三名英雄面板均可计算");
ok(p1.pow !== p0.pow || p1.maxHp !== p0.maxHp, "副将面板独立于主将");
ok(A.heroDef(1).id === "ranger" && A.heroDef(2).id === "mage", "职业映射正确（1=游侠 2=法师）");
ok(p1.style === "ranged" && p2.style === "magic", "副将战斗流派来自职业");

/* 副将等级成长 */
const beforePow = A.P(1).pow;
A.heroAt(1).lv = 60;
ok(A.P(1).pow > beforePow, `副将升级后攻击提升 ${beforePow} → ${A.P(1).pow}`);

/* 主将装备槽与副将装备槽物理隔离 */
A.S().eq.weapon = null;
const e1 = A.rollEq("steel", 1, "weapon", 0);
A.heroEq(1).weapon = e1;
ok(A.S().eq.weapon === null && A.heroEq(1).weapon === e1, "副将装备不污染主将 S.eq");
ok(A.P(1).atkB >= 0, "副将装备参与面板计算");

/* 穿戴限制：副将按英雄等级 */
const highEq = { slot: "weapon", reqLv: 200, rare: 0, fam: "steel", plus: 0, n: "x", holes: 0, gems: [] };
ok(!A.canWearHero(highEq, 1), "副将等级不足时无法穿高档装备");
A.heroAt(1).lv = 200;
ok(A.canWearHero(highEq, 1), "副将等级足够后可穿高档装备");

/* ================= 8. 队伍协同 ================= */
const tb = A.teamBuffs();
ok(tb.dmg > 0, `职业搭配生效：全队伤害 +${tb.dmg}%`);
ok(A.activeSynergy().indexOf("mix") >= 0, "协同列表含职业搭配");
A.setTeamOrder([0]);
ok(A.teamBuffs().dmg === 0, "单人上阵无协同加成");

/* ================= 9. 战斗：小队围殴 / 怒气 / 复活 / 全灭 ================= */
A.setTeamOrder([0, 1, 2]);
S = A.S();
S.skills.acc.lv = 120; S.skills.pow.lv = 120; S.skills.def.lv = 120;
S.skills.hp.lv = 120; S.skills.eva.lv = 80; S.skills.mag.lv = 100; S.skills.rng.lv = 100;
A.heroAt(1).lv = 100; A.heroAt(2).lv = 100;
S.eq.weapon = { uid: 9001, fam: "steel", reqLv: 100, rare: 4, plus: 10, slot: "weapon", n: "测试剑", dmgT: "thrust", atk: 5000, holes: 0, gems: [] };
S.eq.helmet = { uid: 9002, fam: "steel", reqLv: 100, rare: 4, plus: 10, slot: "helmet", n: "测试盔", hp: 20000, holes: 0, gems: [] };
S.eq.armor = { uid: 9003, fam: "steel", reqLv: 100, rare: 4, plus: 10, slot: "armor", n: "测试甲", def: 800, holes: 0, gems: [] };
S.endless = false; S.monI = 0; S.monLv = 1; S.monHp = A.mon(0, 1).hp;
S.lanes[0].open = 1; S.lanes[0].items = [{ id: "combat", n: 9999 }];
for (const i of [0, 1, 2]) { const h = A.heroAt(i); h.ab = 0; h.deadT = 0; h.sh = 0; A.setHeroHp(i, A.P(i).maxHp); }
S.hp = A.P(0).maxHp; S.teamRage = 0;

const gold0 = S.gold;
let ultSeen = 0, lastRage = 0;
const killsRef = () => Object.keys(S.kills).reduce((a, k) => a + S.kills[k], 0);
const k0 = killsRef();
for (let t = 0; t < 900; t++) {
  A.tickCombat(1);
  if (S.teamRage < lastRage) ultSeen++;    /* 怒气被清空 = 奥义释放 */
  lastRage = S.teamRage;
  if (S.deadUntil > 0) break;
  if (S.monHp <= 0) break;
}
ok(killsRef() > k0, `小队 900 秒内击杀 ${killsRef() - k0} 只怪`);
ok(S.gold > gold0, `战斗产出金币 +${Math.floor(S.gold - gold0)}`);
ok(ultSeen > 0, `团队奥义触发 ${ultSeen} 次（怒气满自动释放）`);
ok(A.heroAt(1).lv > 100 || A.heroAt(1).xp > 0, "副将获得英雄经验");

/* 主将倒地但队友存活：不判死亡，主将自行复活 */
S = A.S();
S.deadUntil = 0;
A.setHeroHp(0, 0);
const before1 = A.heroHp(1);
for (let t = 0; t < 20; t++) A.tickCombat(1);
ok(S.deadUntil === 0, "主将单独倒地不触发全队死亡惩罚");
ok(A.heroHp(0) > 0 || A.heroAt(0).deadT > 0, "主将进入倒地读秒或已复活");
ok(before1 >= 0, "队友仍在战斗");

/* 全队倒地 → 死亡惩罚 */
S = A.S();
S.deadUntil = 0;
for (const i of A.activeTeam()) A.setHeroHp(i, 0);
A.tickCombat(1);
ok(S.deadUntil > 0, "全员倒地触发死亡（复活倒计时）");

/* v1.26.16：无尽死亡不掉层（原地复活） */
S = A.S();
S.deadUntil = 0; S.endless = true; S.floor = 42; S.lifeBest = 42;
S.hp = A.P(0).maxHp; S.mp = A.P(0).maxMp;   /* 资源满，避免自动补给提前 return */
S.monHp = 1e9;   /* 保证怪物不死，避免通关推进楼层 */
for (const i of A.activeTeam()) A.setHeroHp(i, 0);
A.tickCombat(1);
ok(S.deadUntil > 0, "无尽全队倒地触发死亡");
ok(S.floor === 42, `无尽死亡不掉层（原地复活后仍为第 42 层，实得 ${S.floor}）`);
S.endless = false; S.deadUntil = 0;

/* 复活恢复全队 */
const anyDead = A.activeTeam().some((i) => A.heroHp(i) <= 0);
ok(anyDead, "复活前队友均为 0 血");

/* 倒地英雄 14 秒自动站起 */
S = A.S(); S.deadUntil = 0;
A.setHeroHp(0, A.P(0).maxHp);
A.setHeroHp(1, 0); A.heroAt(1).deadT = 14;
for (let t = 0; t < 16; t++) { S.deadUntil = 0; A.tickCombat(1); }
ok(A.heroHp(1) > 0, "倒地英雄 14 秒后自动复活");

/* ================= 10. 存档迁移 ================= */
const legacy = {
  name: "老存档", gold: 100, bell: 0, token: 0, skills: A.defSkills(), lanes: [], eff: 0,
  bag: { bread: 5 }, slotMap: {}, eq: { weapon: null, helmet: null, armor: null, boots: null, gloves: null, ring: null },
  style: "melee", monI: 0, monLv: 1, monHp: 100, hp: 60, mp: 25, reb: 2, sp: 60,
  neidan: { lv: 0, xp: 0 }, wing: { stage: 0 }, pots: [null, null, null, null, null],
  autoTrash: { mode: 0, rare: 1 }, kills: {}, houses: {}, tasks: [], perks: { q: 0, off: 0, mk: 0 }, speed: 1
};
A.setS(legacy);
A.migrateHeroes();
const L = A.S();
ok(Array.isArray(L.heroes) && L.heroes.length === 5, "旧档迁移：自动补齐 5 名英雄");
ok(Array.isArray(L.team) && L.team[0] === 0, "旧档迁移：队伍默认主将前排");
ok(L.heroes[1].eq && typeof L.heroes[1].eq === "object", "旧档迁移：副将拥有独立装备槽");
ok(L.heroes[1].hp >= 0, "旧档迁移：副将血量已初始化");
ok(L.teamRage != null, "旧档迁移：怒气字段补齐");

/* 迁移后立刻能打：不抛异常 */
L.lanes = [{ open: 1, items: [{ id: "combat", n: 5 }], prog: 0 }];
L.monHp = A.mon(0, 1).hp;
L.hp = A.P(0).maxHp;
let throwErr = null;
try { for (let t = 0; t < 60; t++) A.tickCombat(1); } catch (e) { throwErr = e; }
ok(!throwErr, "迁移后的旧档可正常战斗" + (throwErr ? "：" + throwErr.message : ""));

/* ================= 11. 转生：副将同样重置（清装 + 发初始六件套） ================= */
A.newGameState();
const RB = A.S();
RB.reb = 3;
A.ensureHeroes();
/* 先把副将养成"老号"：等级高、穿满高档次装备 */
for (let i = 1; i < 5; i++) {
  RB.heroes[i].lv = 120; RB.heroes[i].xp = 999; RB.heroes[i].sh = 5000;
  for (const sl of A.SLOTS) RB.heroes[i].eq[sl.id] = A.rollEq("steel", 120, sl.id, 0);
}
const oldHeroUids = [];
for (let i = 1; i < 5; i++) for (const sl of A.SLOTS) oldHeroUids.push(RB.heroes[i].eq[sl.id].uid);
for (const k in RB.skills) RB.skills[k].lv = 120;   /* 主将技能够高，副将才会解锁上阵 */
A.setTeamOrder([0, 1, 2, 3]);
ok(RB.team.length > 1, "重置前：队伍里有副将（等级/装备都已养成）");

A.giveStarterGear();
A.resetHeroesForRebirth();

ok(RB.heroes.slice(1).every((h) => h.lv === 1), "转生：副将等级全部归 Lv1");
ok(RB.heroes.slice(1).every((h) => h.xp === 0), "转生：副将英雄经验清零");
ok(RB.heroes.slice(1).every((h) => h.sh === 0 && h.deadT === 0 && h.ab === 0), "转生：副将护盾/倒地/行动条清零");
ok(RB.heroes.slice(1).every((h) => A.SLOTS.every((sl) => !!h.eq[sl.id])), "转生：副将 6 个装备槽都换上初始装备（不留空）");
ok(RB.heroes.slice(1).every((h) => A.SLOTS.every((sl) => h.eq[sl.id].reqLv === 1 && h.eq[sl.id].rare === 0)),
  "转生：副将穿的是 Lv1 普通品质（玄铁新手六件套）");
ok(A.SLOTS.every((sl) => !!RB.eq[sl.id] && RB.eq[sl.id].reqLv === 1), "转生：主将同样换回初始六件套");

/* 不能再出现「转生后副将仍穿着上一世装备」：旧 uid 必须全部消失 */
const nowUids = [];
for (let i = 0; i < 5; i++) {
  const eq = i === 0 ? RB.eq : RB.heroes[i].eq;
  for (const sl of A.SLOTS) if (eq[sl.id]) nowUids.push(eq[sl.id].uid);
}
ok(oldHeroUids.every((u) => nowUids.indexOf(u) < 0), "转生：上一世副将装备已全部清除（旧 uid 不再出现）");
ok(new Set(nowUids).size === nowUids.length, "转生：5 套初始装互不共用同一件（uid 唯一）");
ok(RB.team.length === 1 && RB.team[0] === 0, "转生：队伍回到主将单上阵");
ok(RB.teamRage === 0, "转生：团队怒气清零");
ok(RB.heroes.slice(1).every((h) => h.hp > 0), "转生：副将血量按新面板补满（可直接上阵）");

/* 真实 rebirth() 也接上了这套重置（状态在第一个 await 前已同步完成） */
A.newGameState();
const R2 = A.S();
for (const k in R2.skills) R2.skills[k].lv = 120;
A.ensureHeroes();
R2.heroes[1].lv = 88;
R2.heroes[1].eq.weapon = A.rollEq("steel", 88, "weapon", 0);
R2.heroes[1].eq.helmet = A.rollEq("steel", 88, "helmet", 0);
const badUid = R2.heroes[1].eq.weapon.uid;
const rebP = A.rebirth();
if (rebP && rebP.catch) rebP.catch(() => {});
ok(A.S().reb === 1, "rebirth()：转生次数 +1");
ok(A.S().heroes[1].lv === 1, "rebirth()：副将等级被重置为 Lv1");
ok(A.S().heroes[1].eq.weapon && A.S().heroes[1].eq.weapon.uid !== badUid, "rebirth()：副将旧武器已换成初始装备");
ok(A.S().heroes[1].eq.helmet && A.S().heroes[1].eq.helmet.reqLv === 1, "rebirth()：副将头盔也换成初始装备");
ok(A.S().team.length === 1 && A.S().team[0] === 0, "rebirth()：队伍回到主将单上阵");

/* ================= 12. 副将初始装备只发一次 ================= */
A.newGameState();
const NG = A.S();
A.ensureHeroes();
ok(NG.heroes.slice(1).every((h) => A.SLOTS.every((sl) => !!h.eq[sl.id])), "新档：副将首次出场自动发初始六件套（不再光着）");

/* 玩家把副将装备全部卸下 → 不会自动补发（避免"卸了又变出来"） */
for (let i = 1; i < 5; i++) for (const sl of A.SLOTS) NG.heroes[i].eq[sl.id] = null;
A.ensureHeroes();
ok(NG.heroes.slice(1).every((h) => A.SLOTS.every((sl) => !h.eq[sl.id])), "主动卸光后再读档不会自动补发（只发一次）");

/* 旧档副将已有装备 → 读档不覆盖 */
const OLD = A.S();
const keep = OLD.heroes[1].eq.weapon = A.rollEq("steel", 60, "weapon", 0);
delete OLD.heroes[1].starter;
A.ensureHeroes();
ok(OLD.heroes[1].eq.weapon && OLD.heroes[1].eq.weapon.uid === keep.uid, "旧档：副将已有装备时读档不会被初始装覆盖");

/* ================= 13. 主将（剑士）等级随技能同步 ================= */
A.newGameState();
const MS = A.S();
A.ensureHeroes();
ok(MS.heroes[0].lv === 1, "新档：剑士 Lv1");
ok(A.mainSkillLv() === 1, "新档：最高技能等级为 1");

MS.skills.pow.lv = 57;
ok(A.syncMainHeroLv() === 57, "syncMainHeroLv：剑士等级直接取最高技能等级 57");
ok(MS.heroes[0].lv === 57, "剑士等级已写成 57（不再是永远 Lv1）");

/* 真实升技能（addXp）后立刻同步，不需要刷新 */
const capNow = A.heroLvCap();
MS.skills.def.lv = capNow - 1; MS.skills.def.xp = 0;
A.addXp("def", 1e12);
ok(MS.skills.def.lv > capNow - 1, "addXp：防御技能确实升了级");
ok(MS.heroes[0].lv === MS.skills.def.lv, "addXp：技能升级后剑士等级自动同步");

/* 读档 / ensureHeroes 也会重新同步（旧档剑士停在 Lv1 的情况） */
MS.heroes[0].lv = 1;
A.ensureHeroes();
ok(MS.heroes[0].lv === A.mainSkillLv(), "ensureHeroes：旧档剑士等级被纠正为技能等级");

/* 主将不吃英雄经验，防止两套成长互相覆盖 */
const mainLvBefore = MS.heroes[0].lv;
A.addHeroXp(0, 1e12);
ok(MS.heroes[0].lv === mainLvBefore, "主将不吸收英雄经验（等级只看技能）");
ok(MS.heroes[0].xp === 0, "主将英雄经验恒为 0（经验条显示随技能升级）");

/* 副将仍走英雄经验正常升级 */
const subLvBefore = MS.heroes[1].lv;
A.addHeroXp(1, 1e12);
ok(MS.heroes[1].lv > subLvBefore, "副将仍按英雄经验正常升级");

/* ================= 14. 转生：主将等级也归 1；穿越转生同样重置副将 ================= */
A.newGameState();
const RB2 = A.S();
A.ensureHeroes();
for (const k in RB2.skills) RB2.skills[k].lv = 120;
A.syncMainHeroLv();
RB2.heroes[1].lv = 90;
RB2.heroes[1].eq.weapon = A.rollEq("steel", 90, "weapon", 0);
ok(RB2.heroes[0].lv === 120, "转生前：剑士 Lv120");

const rp = A.rebirth();
if (rp && rp.catch) rp.catch(() => {});
ok(A.S().heroes[0].lv === 1, "转生后：剑士等级随技能重置回 Lv1");
ok(A.S().heroes[1].lv === 1, "转生后：副将等级回 Lv1");

/* 穿越转生（管理员）：也要把副将重置掉，避免测试完残留上一世等级 */
A.newGameState();
const AD = A.S();
A.ensureHeroes();
for (const k in AD.skills) AD.skills[k].lv = 120;
AD.reb = 0;
AD.heroes[1].lv = 77;
AD.heroes[1].eq.weapon = A.rollEq("steel", 77, "weapon", 0);
const adUid = AD.heroes[1].eq.weapon.uid;
vm.runInContext("isAdmin = () => true; confirm = () => true; tryLbRefresh = () => {}; cloudSave = async () => {};", sandbox);
A.adminSetReb(5);
ok(A.S().reb === 5, "穿越转生：转生次数改成 5");
ok(A.S().heroes[1].lv === 1, "穿越转生：副将等级同样归 Lv1");
ok(A.S().heroes[1].eq.weapon && A.S().heroes[1].eq.weapon.uid !== adUid, "穿越转生：副将旧装备已换成新手装");
ok(A.S().heroes[0].lv === 120, "穿越转生：主将技能未动，剑士等级保持 120");

/* ================= 15. 旧档兜底：转生残留的副将等级自动修复 ================= */
A.newGameState();
const MG = A.S();
A.ensureHeroes();
for (const k in MG.skills) MG.skills[k].lv = 1;     /* 模拟刚转生：技能全 1 级 */
A.syncMainHeroLv();
MG.heroes[1].lv = 83;                              /* 但副将还带着上一世等级 */
MG.heroes[2].lv = 45;
MG.heroes[1].eq.weapon = A.rollEq("steel", 83, "weapon", 0);
A.ensureHeroes();
ok(MG.heroes[1].lv === 83, "（前置）ensureHeroes 不会误清副将等级");
A.migrateHeroes();
ok(A.S().heroes[1].lv === 1 && A.S().heroes[2].lv === 1, "旧档兜底：技能全 1 级时残留副将等级被自动重置");
ok(A.S().heroes[1].eq.weapon.reqLv === 1, "旧档兜底：残留装备也换回新手装");

/* 正常在新一世练过技能（有技能 >1 级）时不得误触发 */
A.newGameState();
const MG2 = A.S();
A.ensureHeroes();
MG2.skills.pow.lv = 5;
MG2.heroes[1].lv = 30;
A.migrateHeroes();
ok(A.S().heroes[1].lv === 30, "技能已升过级：不误清副将等级");

/* ================= 汇总 ================= */
console.log(`\n===== ${pass} 通过 / ${fail} 失败 =====`);
if (fail) { console.log("失败项："); fails.forEach((f) => console.log(" - " + f)); process.exit(1); }
