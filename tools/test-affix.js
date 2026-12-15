"use strict";
/* 装备属性体系（14 属性 / 手套双主属性 / 部位词条池）回归测试 */
const vm = require("vm");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const ORDER = [
  "00-runtime.js", "00-scale.js", "04-items.js", "05-definitions.js", "06-config-state.js",
  "07-utils-bag.js", "07b-team.js", "08a-equip-names.js", "08-equipment.js", "10-attributes.js",
  "12-combat.js"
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
/* 拼成同一作用域执行，与浏览器 classic script 行为一致 */
let code = "";
for (const f of ORDER) code += "\n/*== " + f + " ==*/\n" + fs.readFileSync(path.join(ROOT, "js", f), "utf8") + "\n";
code += `
globalThis.__api = {
  rollEq, eqVal, eqValStr, P, S: () => S, newGameState,
  gloveAspd, slotMain2, affixRoll, rollSpecials, scaleEqStats, migrateEquips,
  AFFIX_CAP, AFFIX_POOL, AFFIX_MAX_N, AFFIX_RANGE, RARE_NAMES, RARE_MULT,
  LV_TIERS, EQFAM, SLOTS, cfg, CFG, tickCombat, curMon, atkCdRef: () => atkCd,
  setAtkCd: (v) => { atkCd = v; }, setMonCd: (v) => { monCd = v; },
  combatLane, addEq, bagN, IT, getUid: () => uid, setUid: (v) => { uid = v; },
  heroAt, STA_ORDER, setAb: (v) => { const h = heroAt(0); if (h) h.ab = v; },
  setS: (v) => { S = v; }, defSkills
};`;
vm.runInContext(code, sandbox, { filename: "bundle.js" });
const A = sandbox.__api;

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log("OK   " + msg); }
  else { fail++; console.log("FAIL " + msg); }
}

/* ================= 1. 手套攻速软上限曲线 ================= */
const ASPD_MAX = A.cfg("aspdMax");

let glovedMaxedLow = 0;
for (const lv of [1, 15, 30, 60]) {
  for (let r = 0; r < A.RARE_NAMES.length; r++) {
    if (A.gloveAspd(lv, r) >= ASPD_MAX) glovedMaxedLow++;
  }
}
ok(glovedMaxedLow === 0, "手套在 Lv1~Lv60 全品质无一封顶（0 个撞顶，旧版高品质 Lv1 即 200%）");

const g1 = A.gloveAspd(1, 0), g60 = A.gloveAspd(60, 0), g200 = A.gloveAspd(200, 10), g500 = A.gloveAspd(500, 16);
ok(g1 < 60, "Lv1普通手套攻速 " + g1 + "%（低档起步低）");
ok(g60 > g1 && g60 < ASPD_MAX, "Lv60普通手套攻速 " + g60 + "%（中期仍有成长且未封顶）");
ok(g200 > g60, "Lv200造化手套攻速 " + g200 + "%（继续成长）");
ok(g500 > g200, "Lv500创世手套攻速 " + g500 + "%（后期最高）");
ok(g500 < ASPD_MAX, "Lv500创世未强化 " + g500 + "% < 上限 " + ASPD_MAX + "%（留出强化空间）");
ok(A.gloveAspd(500, 16) <= ASPD_MAX, "手套攻速永不超上限");

/* 单调性：档位、品质任一提升，攻速不得下降 */
let monoBad = 0;
for (let r = 0; r < 17; r++) {
  for (let i = 1; i < A.LV_TIERS.length; i++) {
    if (A.gloveAspd(A.LV_TIERS[i], r) < A.gloveAspd(A.LV_TIERS[i - 1], r)) monoBad++;
  }
}
ok(monoBad === 0, "攻速曲线在全部 17 品质 × 24 档位单调不减（" + monoBad + " 处回退）");

/* ================= 2. 六属性上限常量 ================= */
const caps = A.AFFIX_CAP;
ok(caps.pierce === 60 && caps.combo === 40 && caps.red === 50, "破甲60/连击40/减伤50");
ok(caps.regen === 60 && caps.thorns === 200 && caps.loot === 100, "回血60(6%)/反伤200/战利100");

/* ================= 3. 部位第二主属性 ================= */
const expectMain = { weapon: "pierce", gloves: "pierce", helmet: "red", armor: "thorns", boots: "loot", ring: "regen" };
let mainBad = 0;
for (const sl of A.SLOTS) {
  const m = A.slotMain2(sl.id, 1, 0);
  if (!m || m.k !== expectMain[sl.id]) mainBad++;
}
ok(mainBad === 0, "六个部位第二主属性映射正确（武器/手套破甲、头盔减伤、护甲反伤、鞋战利、首饰回血）");

let mainUp = true;
for (const sl of A.SLOTS) {
  if (A.slotMain2(sl.id, 500, 16).v <= A.slotMain2(sl.id, 1, 0).v) mainUp = false;
}
ok(mainUp, "六个部位第二主属性均随档位/品质成长");

let mainCap = true;
for (const sl of A.SLOTS) {
  for (const lv of A.LV_TIERS) {
    for (let r = 0; r < 17; r++) {
      const m = A.slotMain2(sl.id, lv, r);
      if (m.v > A.AFFIX_CAP[m.k]) mainCap = false;
    }
  }
}
ok(mainCap, "第二主属性在全部 24档×17品质 组合下均不超各自上限");

/* ================= 4. 词条生成 ================= */
/* 测试用最小存档（不依赖 auth 模块的 MY_PN） */
function mkState() {
  return {
    name: "测试", gold: 0, bell: 0, token: 0, skills: A.defSkills(), eff: 0,
    lanes: Array.from({ length: 5 }, (_, i) => ({ open: i === 0 ? 1 : 0, items: [], prog: 0 })), bag: {}, slotMap: {},
    eq: { weapon: null, helmet: null, armor: null, boots: null, gloves: null, ring: null },
    style: "melee", monI: 0, monLv: 1, monHp: 100, hp: 100, mp: 100,
    endless: false, floor: 1, bestFloor: 0, lifeBest: 0, autoNext: true,
    floorKills: {}, floorStart: Date.now(), cumFloor: 0, cumLv: 0,
    lbSnapFloor: 0, lbSnapLv: 0, lbRushDay: "",
    autoHp: 30, autoMp: 20, teaMin: 0, xpMin: 0, xpMult: 0,
    buffHit: 0, buffHitMin: 0, buffCd: 0, buffCdMin: 0, buffInv: 0, buffInvMin: 0,
    pots: [null, null, null, null, null], houses: {}, badge: 0, tasks: [],
    reb: 0, sp: 0, kills: {}, perks: { q: 0, off: 0, mk: 0 }, spd10: 0,
    neidan: { lv: 0, xp: 0 }, wing: { stage: 0 }, speed: 1,
    autoTrash: { mode: 0, rare: 1 }, deadUntil: 0, lastTick: Date.now()
  };
}
A.setS(mkState());
const S = A.S();

function makeEq(slot, reqLv, rare, noMain) {
  const e = { uid: 9000 + Math.random() * 1e5 | 0, fam: "steel", reqLv, rare, plus: 0, slot, n: "", dt: "thrust", holes: 0, gems: [], lock: false, dmgT: "thrust" };
  if (!noMain) {
    const m2 = A.slotMain2(slot, reqLv, rare);
    if (m2) { e[m2.k] = m2.v; e.main2 = m2.k; }
    if (slot === "gloves") e.aspd = A.gloveAspd(reqLv, rare);
  }
  return e;
}

/* 词条数量随品质增长 */
const cntByRare = [];
for (let r = 0; r < 17; r++) {
  let maxN = 0;
  for (let t = 0; t < 40; t++) {
    const e = makeEq("weapon", 200, r, true);
    A.rollSpecials(e);
    const n = A.STA_ORDER.filter((k) => (e[k] || 0) > 0).length;   /* v2：统计全部属性族词条 */
    if (n > maxN) maxN = n;
  }
  cntByRare.push(maxN);
}
ok(cntByRare[0] === 1, "普通品质词条 1 条（实测 " + cntByRare[0] + "）");
ok(cntByRare[5] === 6, "创世品质词条 6 条（实测 " + cntByRare[5] + "，旧版封顶 4 条）");
ok(cntByRare[cntByRare.length - 1] === A.AFFIX_MAX_N, "最高品质词条数 = AFFIX_MAX_N(" + A.AFFIX_MAX_N + ")");

/* 词条池按部位限制：武器不得抽到红字里的生存向属性 */
let poolBad = 0;
for (let t = 0; t < 200; t++) {
  const e = makeEq("weapon", 400, 16);
  A.rollSpecials(e);
  if (e.red || e.regen || e.thorns || e.loot) poolBad++;
}
ok(poolBad === 0, "武器词条池不会出现减伤/回血/反伤/战利（部位加权生效）");

let armorBad = 0;
for (let t = 0; t < 200; t++) {
  const e = makeEq("armor", 400, 16);
  A.rollSpecials(e);
  if (e.pierce || e.combo || e.loot) armorBad++;
}
ok(armorBad === 0, "护甲词条池不会出现破甲/连击/战利");

/* 六属性都能真实生成 */
const seen = {};
for (const sl of A.SLOTS) {
  for (let t = 0; t < 300; t++) {
    const e = makeEq(sl.id, 400, 16);
    A.rollSpecials(e);
    for (const k of ["pierce","combo","red","regen","thorns","loot"]) if (e[k]) seen[k] = true;
  }
}
ok(["pierce","combo","red","regen","thorns","loot"].every((k) => seen[k]), "六种新属性均可通过词条/主属性获得：" + Object.keys(seen).join("/"));

/* 词条数值不超上限 */
let affixCapBad = 0;
for (let t = 0; t < 3000; t++) {
  const k = ["crit","critDmg","aspd","ls","pierce","combo","red","regen","thorns","loot"][t % 10];
  if (A.affixRoll(k, Math.random() * 1.2) > A.AFFIX_CAP[k]) affixCapBad++;
}
ok(affixCapBad === 0, "词条数值 3000 次随机均不超上限");

ok(A.affixRoll("pierce", -1) >= 0 && A.affixRoll("pierce", 5) <= A.AFFIX_CAP.pierce, "词条强度 t 越界（负数/超1）被安全钳制");

/* ================= 5. eqVal 强化与钳制 ================= */
const gEq = makeEq("gloves", 200, 10);
const v0 = A.eqVal(gEq);
const gEq20 = Object.assign({}, gEq, { plus: 20 });
const v20 = A.eqVal(gEq20);
ok(v20.aspd >= v0.aspd && v20.aspd <= ASPD_MAX, "手套攻速随强化上升且不超上限（" + v0.aspd + " → " + v20.aspd + "）");
ok(v20.pierce > v0.pierce && v20.pierce <= A.AFFIX_CAP.pierce, "破甲随强化成长且不超 60（" + v0.pierce + " → " + v20.pierce + "）");

const newKeys = ["pierce","combo","red","regen","thorns","loot"];
let valCapBad = 0;
for (const sl of A.SLOTS) {
  for (const lv of A.LV_TIERS) {
    for (const r of [0, 5, 10, 16]) {
      for (const plus of [0, 20]) {
        const e = makeEq(sl.id, lv, r);
        e.plus = plus;
        A.rollSpecials(e);
        const v = A.eqVal(e);
        for (const k of newKeys) if (v[k] != null && v[k] > A.AFFIX_CAP[k]) valCapBad++;
      }
    }
  }
}
ok(valCapBad === 0, "eqVal 在 6部位×24档×4品质×2强化 全组合下新属性均不超上限");

/* 强化半效：新属性 +20 倍率应明显小于基础属性 +20 倍率 */
const baseEq = makeEq("weapon", 300, 10);
baseEq.atk = 100; baseEq.pierce = 20;
const b0 = A.eqVal(baseEq), b20 = A.eqVal(Object.assign({}, baseEq, { plus: 20 }));
ok(b20.atk === Math.floor(100 * 4), "基础属性 +20 强化 ×4（" + b0.atk + " → " + b20.atk + "）");
ok(b20.pierce === Math.floor(20 * (1 + 20 * 0.07)), "新属性 +20 强化 ×2.4（" + b0.pierce + " → " + b20.pierce + "）");

/* ================= 6. 升档 / 升品属性重算 ================= */
const upEq = makeEq("armor", 60, 3);
A.rollSpecials(upEq);
const beforeThorns = upEq.thorns || 0;
upEq.reqLv = 85;
A.scaleEqStats(upEq, 85 * 0.15 + 1 > 0 ? (1 + 85 * 0.15) / (1 + 60 * 0.15) : 1);
ok((upEq.thorns || 0) >= beforeThorns, "升档后反伤未下降（" + beforeThorns + " → " + (upEq.thorns || 0) + "）");
ok(upEq.thorns <= A.AFFIX_CAP.thorns, "升档后反伤仍不超上限");

const gUp = makeEq("gloves", 60, 3);
const aspdBefore = gUp.aspd;
gUp.reqLv = 85;
A.scaleEqStats(gUp, 1.375);
ok(gUp.aspd > aspdBefore, "手套升档后攻速按新档位曲线提升（" + aspdBefore + " → " + gUp.aspd + "）");
ok(gUp.aspd === A.gloveAspd(85, 3), "手套攻速严格等于新档位公式值（不走倍率放大）");

/* ================= 7. 旧存档迁移 ================= */
const oldEq = { uid: 1, fam: "steel", reqLv: 300, rare: 8, plus: 10, slot: "armor", n: "旧护甲", dt: "thrust", holes: 0, gems: [], lock: false, def: 5000 };
S.eq.armor = oldEq;
S.slotMap = {};
A.migrateEquips();
ok(oldEq.thorns > 0, "旧档护甲自动补第二主属性反伤（" + oldEq.thorns + "）");
ok(oldEq.uid === 1, "迁移不改变已有 uid");

const oldGloves = { uid: 2, fam: "steel", reqLv: 400, rare: 12, plus: 20, slot: "gloves", n: "旧手套", dt: "thrust", holes: 0, gems: [], lock: false, aspd: 200 };
S.eq.gloves = oldGloves;
A.migrateEquips();
ok(oldGloves.aspd >= 200, "旧手套已封顶 200% 不被削弱（" + oldGloves.aspd + "）");
ok(oldGloves.pierce > 0, "旧手套补破甲（" + oldGloves.pierce + "）");

/* 完全没有新字段的装备 eqVal 不报错 */
const bare = { uid: 3, fam: "iron", reqLv: 1, rare: 0, plus: 0, slot: "weapon", n: "裸武器", atk: 6, holes: 0, gems: [] };
let bareErr = "";
try { A.eqVal(bare); } catch (e) { bareErr = e.message; }
ok(!bareErr, "缺新字段的旧装备 eqVal 不报错" + (bareErr ? "：" + bareErr : ""));

/* ================= 8. 战斗消费 ================= */
function setupCombat(opts) {
  A.setS(mkState());
  const s = A.S();
  s.style = "melee";
  s.eq.weapon = { uid: 1, fam: "steel", reqLv: 1, rare: 0, plus: 0, slot: "weapon", n: "w", atk: 10, dmgT: "thrust", holes: 0, gems: [] };
  s.eq.helmet = { uid: 2, fam: "steel", reqLv: 1, rare: 0, plus: 0, slot: "helmet", n: "h", hp: 100, holes: 0, gems: [] };
  s.eq.armor  = { uid: 3, fam: "steel", reqLv: 1, rare: 0, plus: 0, slot: "armor", n: "a", def: 10, holes: 0, gems: [] };
  s.eq.boots  = { uid: 4, fam: "steel", reqLv: 1, rare: 0, plus: 0, slot: "boots", n: "b", hp: 50, holes: 0, gems: [] };
  s.eq.gloves = { uid: 5, fam: "steel", reqLv: 1, rare: 0, plus: 0, slot: "gloves", n: "g", aspd: 40, holes: 0, gems: [] };
  s.eq.ring   = { uid: 6, fam: "steel", reqLv: 1, rare: 0, plus: 0, slot: "ring", n: "r", eva: 5, holes: 0, gems: [] };
  Object.assign(s.eq[opts.slot || "weapon"], opts.patch || {});
  s.lanes = Array.from({ length: 5 }, (_, i) => ({ open: i === 0 ? 1 : 0, items: i === 0 ? [{ id: "combat", n: 999 }] : [], prog: 0 }));
  s.monI = opts.monI != null ? opts.monI : 0;
  s.monLv = opts.monLv != null ? opts.monLv : 1;
  s.monHp = opts.monHp || 1e9;
  s.hp = opts.hp || 100;
  s.mp = 100;
  s.buffHitMin = 1;      /* 强制命中，便于验证其它分支 */
  A.setAtkCd(0); A.setMonCd(99);
  return s;
}

/* 8.1 破甲降低目标闪避 */
const sPierce = setupCombat({ slot: "weapon", patch: { pierce: 60 }, monHp: 1e9 });
const pNo = A.P();
const pPierce = A.P();
ok(pPierce.pierce === 60, "P() 汇总破甲 = 60（上限生效）");

const sNoPierce = setupCombat({ monHp: 1e9 });
ok(A.P().pierce === 0, "无破甲装备时 P().pierce = 0");

/* 8.2 连击追加伤害 */
const sCombo = setupCombat({ slot: "weapon", patch: { combo: 40 }, monHp: 1e9 });
let comboExtra = 0;
sCombo._testMon = 1e9;
for (let i = 0; i < 400; i++) {
  const s = setupCombat({ slot: "weapon", patch: { combo: 40 }, monHp: 1e9 });
  const pow = A.P().pow;
  const before = s.monHp;
  A.setAb(100); A.setMonCd(99);
  A.tickCombat(0.001);
  const dmg = before - s.monHp;
  if (dmg > pow * 1.2) comboExtra++;
}
ok(comboExtra > 0, "连击可触发追加伤害（400 次攻击中 " + comboExtra + " 次造成超额伤害）");

/* 8.3 战利加成金币 */
function goldOnce(patch) {
  const s = setupCombat({ slot: "boots", patch: patch || {}, monHp: 1 });
  s.gold = 0;
  const q = s.lanes[0].items[0];
  const m = A.curMon();
  A.setAtkCd(0);
  let guard = 0;
  while (s.monHp > 0 && guard++ < 100) A.tickCombat(0.5);
  return s.gold;
}
const goldBase = goldOnce({});
const goldLoot = goldOnce({ loot: 100 });
ok(goldLoot > goldBase, "战利 100% 时金币收益高于无战利（" + goldBase + " → " + goldLoot + "）");
ok(goldLoot >= Math.floor(goldBase * 1.8), "战利加成接近 2 倍（实测 ×" + (goldBase ? (goldLoot / goldBase).toFixed(2) : "n/a") + "）");

/* 8.4 减伤：同等怪物攻击下掉血更少（怪物命中是概率事件，取 300 次均值） */
function hpLossAvg(patch) {
  let sum = 0, hitCnt = 0;
  for (let i = 0; i < 300; i++) {
    const s = setupCombat({ slot: "helmet", patch: Object.assign({ hp: 200000 }, patch || {}), monI: 60, monLv: 5 });
    A.setAtkCd(999); A.setMonCd(999);
    A.tickCombat(0.001);                 /* 先把 hp 归一到 maxHp */
    const maxHp = A.P().maxHp;
    s.hp = maxHp;
    A.setMonCd(0); s.monHp = 1e9;
    A.tickCombat(0.001);
    const lost = maxHp - s.hp;
    if (lost > 0) { sum += lost; hitCnt++; }
  }
  return hitCnt ? sum / hitCnt : 0;
}
const lossBase = hpLossAvg({});
const lossRed = hpLossAvg({ red: 50 });
ok(lossRed < lossBase, "减伤 50% 时受到伤害更低（" + lossBase.toFixed(1) + " → " + lossRed.toFixed(1) + "）");
ok(lossBase > 0 && 1 - lossRed / lossBase > 0.35, "减伤幅度接近 50%（实测 " + (lossBase ? (1 - lossRed / lossBase).toFixed(2) : "n/a") + "）");

/* 8.5 回血：战斗中每秒回血 */
const sRegen = setupCombat({ slot: "ring", patch: { regen: 60 }, hp: 100 });
const maxHp = A.P().maxHp;
sRegen.hp = Math.floor(maxHp * 0.5);
const hpBefore = sRegen.hp;
A.setAtkCd(999); A.setMonCd(999);
A.tickCombat(1.0);
ok(sRegen.hp > hpBefore, "回血在战斗中生效（" + hpBefore + " → " + sRegen.hp + "）");
ok(sRegen.hp <= maxHp, "回血不超过最大生命");

/* 8.6 反伤：怪物攻击后血量下降（300 次内至少命中一次） */
let thornsHit = 0;
for (let i = 0; i < 300 && !thornsHit; i++) {
  const s = setupCombat({ slot: "armor", patch: { thorns: 200 }, monHp: 1e9 });
  A.setAtkCd(999); A.setMonCd(0);
  const before = s.monHp;
  A.tickCombat(0.001);
  if (s.monHp < before) thornsHit = before - s.monHp;
}
ok(thornsHit > 0, "反伤把伤害弹回给怪物（单次反弹 " + Math.round(thornsHit) + " 点）");

let thornsNone = 0;
for (let i = 0; i < 60; i++) {
  const s = setupCombat({ slot: "armor", patch: {}, monHp: 1e9 });
  A.setAtkCd(999); A.setMonCd(0);
  const before = s.monHp;
  A.tickCombat(0.001);
  if (s.monHp !== before && before - s.monHp > 0) thornsNone++;
}
ok(thornsNone === 0, "无反伤装备时怪物血量不会被弹回（" + thornsNone + " 次误触发）");

/* 8.7 无新属性时战斗行为与旧版一致（不误报） */
let legacyErr = "";
try {
  const s = setupCombat({});
  for (let i = 0; i < 50; i++) { A.setAtkCd(0); A.tickCombat(0.3); }
} catch (e) { legacyErr = e.message; }
ok(!legacyErr, "全零新属性的装备可正常战斗" + (legacyErr ? "：" + legacyErr : ""));

/* ================= 9. 数值型属性不能显示成百分比 ================= */
{
  let hpStr = "", defStr = "", evaStr = "";
  for (let tries = 0; tries < 80; tries++) {
    const eh = A.rollEq("steel", 300, "helmet", 20);
    const ea = A.rollEq("steel", 300, "armor", 20);
    const er = A.rollEq("steel", 300, "ring", 20);
    if (eh.hp) hpStr = A.eqValStr(eh);
    if (ea.def) defStr = A.eqValStr(ea);
    if (er.eva) evaStr = A.eqValStr(er);
    if (hpStr && defStr && evaStr) break;
  }
  ok(!!hpStr && /❤血\+\d+(\s|$)/.test(hpStr), "头盔生命显示为固定数值（❤血+数字，无 %）");
  ok(!/❤血\+\d+(\.\d+)?%/.test(hpStr), "头盔生命不带百分号");
  ok(!!defStr && /🛡防\+\d+(\s|$)/.test(defStr), "护甲防御显示为固定数值（🛡防+数字）");
  ok(!/🛡防\+\d+(\.\d+)?%/.test(defStr), "护甲防御不带百分号");
  ok(!!evaStr && /💨闪\+\d+(\s|$)/.test(evaStr), "首饰闪避显示为固定数值（💨闪+数字）");
  ok(!/💨闪\+\d+(\.\d+)?%/.test(evaStr), "首饰闪避不带百分号");
  /* 真正的百分比属性仍要带 % */
  ok(/破甲\+\d+(\.\d+)?%/.test(hpStr) || /减伤\+\d+(\.\d+)?%/.test(hpStr) || /暴击率?\+\d+(\.\d+)?%/.test(hpStr), "百分比词条（破甲/减伤/暴击）仍保留 %（数值已缩小100倍，可为小数）");
}

/* ================= 汇总 ================= */
console.log("\n" + pass + " passed, " + fail + " failed");
if (fail) process.exit(1);
