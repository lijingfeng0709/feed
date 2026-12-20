"use strict";
/* v1.26.15 回归：转生传输（100牛铃直达指定转生次数，保留装备）+ 祭司团队光环 */
const vm = require("vm"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("OK   " + m); } else { fail++; console.log("FAIL " + m); } };

/* ================= A. 两版静态断言 ================= */
for (const V of ["2D版本", "1D版本"]) {
  const base = path.resolve(__dirname, "../../" + V);
  const src = (f) => fs.readFileSync(path.join(base, "js", f), "utf8");
  const prog = src("16-progression.js"), team = src("07b-team.js"), attr = src("10-attributes.js");
  const ui = src("21-ui-panel.js"), common = src("19-ui-common.js"), help = src("20-ui-help.js");
  const html = fs.readFileSync(path.join(base, "index.html"), "utf8");
  ok(/const RB_JUMP_COST = 100/.test(prog), V + " 16-prog：转生传输价 100 牛铃");
  ok(/async function rebirthJump\(target\)/.test(prog), V + " 16-prog：转生传输执行函数");
  ok(/function askRebirthJump\(\)/.test(prog), V + " 16-prog：转生传输入口（二次确认）");
  ok(/S\.bell -= RB_JUMP_COST/.test(prog), V + " 16-prog：传输扣 100 牛铃");
  ok(/S\.reb = target/.test(prog), V + " 16-prog：传输直接设置目标转生次数");
  ok(/S\.eq = keepMainEq/.test(prog), V + " 16-prog：主将装备保留");
  ok(/if \(keepHeroEq\[i\]\) h\.eq = keepHeroEq\[i\]/.test(prog), V + " 16-prog：副将装备保留");
  ok(!/FLOOR_CARRY_COST|carryFloorOn|toggleCarryFloor/.test(prog), V + " 16-prog：旧层数传输代码已移除");
  ok(/rbJumpTarget/.test(ui) && /askRebirthJump\(\)/.test(ui), V + " 21-ui：转生页转生传输 UI");
  ok(!/toggleCarryFloor\(\)/.test(ui) && !/FLOOR_CARRY_COST/.test(ui), V + " 21-ui：旧层数传输 UI 已移除");
  ok(/v1\.26\.15/.test(help) && /转生传输/.test(help), V + " 帮助页新增 v1.26.15 说明");
  ok(!/\?v=137/.test(html) && /\?v=139/.test(html), V + " HTML：缓存版本升至 v139");
  /* 祭司光环相关断言 */
  ok(/function priestAura\(\)/.test(team) && /PRIEST_CLS/.test(team), V + " 07b-team：祭司光环函数");
  ok(/id: "aura"/.test(team), V + " 07b-team：祭司光环协同条目");
  ok(/o\.critDmg \+= au\.critDmg; o\.regen \+= au\.regen; o\.defPct \+= au\.defPct/.test(team), V + " 07b-team：teamBuffs 集成光环字段");
  ok(/if \(priestAura\(\)\.lv\) on\.push\("aura"\)/.test(team), V + " 07b-team：activeSynergy 激活祭司光环");
  ok(/baseDef \*= 1 \+ \(buff\.defPct \|\| 0\) \/ 100/.test(attr), V + " 10-attr：P() 消费防御光环");
  ok(/\(buff\.critDmg \|\| 0\)/.test(attr), V + " 10-attr：P() 消费爆伤光环");
  ok(/buff\.regen \|\| 0/.test(attr), V + " 10-attr：P() 消费回血光环");
  ok(/s\.id === "aura"/.test(common), V + " 19-ui：英雄页显示祭司光环实时数值");
}

/* ================= B. 行为沙箱 ================= */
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
  const el = { id, style: {}, children: [], dataset: {}, className: "", innerHTML: "", textContent: "", value: "",
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild(c) { this.children.push(c); return c; }, removeChild() {}, remove() {},
    setAttribute() {}, getAttribute: () => null, addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], focus() {}, blur() {}, click() {},
    getBoundingClientRect: () => ({ width: 400, height: 200, top: 0, left: 0, right: 400, bottom: 200 }) };
  el.firstChild = null; el.lastChild = { remove() {} }; return el;
}
const els = {};
const document = { readyState: "complete", body: mkEl("body"), documentElement: mkEl("html"),
  getElementById: (id) => (els[id] || (els[id] = mkEl(id))), querySelector: () => null, querySelectorAll: () => [],
  createElement: (t) => mkEl(t), addEventListener() {}, activeElement: null };
const sandbox = { console, document, localStorage, setTimeout, clearTimeout, setInterval, clearInterval,
  navigator: { userAgent: "node" }, location: { href: "file:///test/", search: "" }, confirm: () => true };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
sandbox.window.addEventListener = () => {}; sandbox.window.removeEventListener = () => {};
sandbox.window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
vm.createContext(sandbox);
let code = "const ENDLESS_GOLD_CAP=1000000, FLOOR_LIMIT=600, GOLD_PER_BELL=100000000;\n"
  + "let CUR=\"guest\", curSlot=1, MY_PN={}, SLOT_MAX=3, LOGGED_IN=true;\n"
  + "function saveGame(){} function renderTop(){} function renderPanel(){} function cloudSave(){} function log2(){} function hNum(v){return dnum(v);};\n"
  + "function tryLbRefresh(){} function renderSpd(){} function fetchGlobalCfg(){} function claimMarket(){} function fetchMyPnames(){};\n";
for (const f of ORDER) code += "\n/*== " + f + " ==*/\n" + fs.readFileSync(path.join(ROOT, "js", f), "utf8") + "\n";
code += `
globalThis.__api = {
  S: () => S, setS: (v) => { S = v; }, newGameState, ensureHeroes, migrateHeroes,
  P, heroAt, heroDef, activeTeam, teamBuffs, activeSynergy, priestAura, PRIEST_CLS,
  setTeamOrder, toggleHeroTeam, heroLvCap, __pCacheReset,
  rebirth, canRebirth, settleLife, RB_JUMP_COST, rebirthJump, askRebirthJump,
  defSkills, defLanes, giveStarterGear, resetHeroesForRebirth, lv, REB_MAX
};`;
vm.runInContext(code, sandbox, { filename: "bundle.js" });
const A = sandbox.__api;

function freshState() {
  A.newGameState(); A.ensureHeroes();
  const S = A.S();
  S.skills.acc.lv = 120; S.skills.pow.lv = 120; S.skills.def.lv = 120; S.skills.hp.lv = 120;
  return S;
}
/* 造一件可识别的装备 */
function fakeEq(slot, tag) {
  return { uid: Math.floor(Math.random()*1e9), slot, fam:"iron", rare:5, plus:10, reqLv:200,
    hp:100, def:50, atk:30, holes:2, gems:[], lock:true, name:"TAG_"+tag, main2:null, ench:0 };
}

/* ---- B1. 祭司光环 ---- */
ok(A.PRIEST_CLS === 3, "祭司职业索引 = 3");
{
  const S = freshState();
  A.setTeamOrder([0, 1, 2]);  // 剑士/游侠/法师，无祭司
  const au = A.priestAura();
  ok(au.lv === 0 && au.critDmg === 0 && au.regen === 0, "无祭司上阵时光环为 0");
  ok(A.activeSynergy().indexOf("aura") < 0, "无祭司时协同列表无 aura");
}
{
  const S = freshState();
  A.setTeamOrder([0, 3]);     // 剑士 + 祭司
  const priest = A.heroAt(3);
  priest.lv = 100;
  const au = A.priestAura();
  ok(au.lv === 100, `祭司上阵时光环等级 = 100（实得 ${au.lv}）`);
  ok(au.critDmg === 60, `爆伤 +60（实得 ${au.critDmg}）`);
  ok(au.regen === 15, `回血 +15面板单位（实得 ${au.regen}）`);
  ok(au.defPct === 5, `防御 +5%（实得 ${au.defPct}）`);
  ok(au.dmg === 3 && au.crit === 2, `攻击 +3% / 暴击 +2%（实得 ${au.dmg}/${au.crit}）`);
  ok(A.activeSynergy().indexOf("aura") >= 0, "祭司上阵时协同列表含 aura");
  const tb = A.teamBuffs();
  ok(tb.critDmg === 60 && tb.regen === 15 && tb.defPct === 5, "teamBuffs 汇总了祭司光环字段");
}
{
  const S = freshState();
  A.setTeamOrder([0, 3]);
  A.heroAt(3).lv = 1; A.__pCacheReset();
  const pLow = A.P(0);
  A.heroAt(3).lv = 200; A.__pCacheReset();
  const pHigh = A.P(0);
  ok(pHigh.critDmg > pLow.critDmg, `祭司等级提升 → 全队爆伤增加 ${pLow.critDmg} → ${pHigh.critDmg}`);
  ok(pHigh.regen > pLow.regen, `祭司等级提升 → 全队回血增加 ${pLow.regen} → ${pHigh.regen}`);
  ok(pHigh.def > pLow.def, `祭司等级提升 → 全队防御增加 ${pLow.def} → ${pHigh.def}`);
  ok(pHigh.crit > pLow.crit, `祭司等级提升 → 全队暴击增加 ${pLow.crit} → ${pHigh.crit}`);
}
{
  const S = freshState();
  A.setTeamOrder([0, 3]);
  A.heroAt(3).lv = 600; A.__pCacheReset();
  const au = A.priestAura();
  const p = A.P(0);
  ok(au.regen >= 60 && p.regen <= 60, `回血光环受 cap60 钳制（raw ${au.regen}, panel ${p.regen}）`);
  ok(p.crit <= 50, `暴击面板受 cap50 钳制（${p.crit}）`);
}

/* ---- B2. 转生传输 ---- */
(async () => {
  // 牛铃不足：不传输
  {
    const S = freshState();
    S.bell = 50; S.reb = 0;
    await A.rebirthJump(3);
    ok(A.S().reb === 0 && A.S().bell === 50, "牛铃不足：不传输、不扣牛铃");
  }
  // 目标不合法：不传输
  {
    const S = freshState();
    S.bell = 500; S.reb = 2;
    await A.rebirthJump(2);   // 等于当前
    await A.rebirthJump(1);   // 小于当前
    await A.rebirthJump(99);  // 超上限
    ok(A.S().reb === 2 && A.S().bell === 500, "目标次数不合法（≤当前或>上限）：不传输");
  }
  // 正常传输：0转 → 3转，保留装备、重置进度
  {
    const S = freshState();
    S.bell = 500; S.reb = 0; S.gold = 999; S.houses.acc = 5;
    S.endless = true; S.floor = 88; S.bestFloor = 88; S.lifeBest = 88; S.lbSnapFloor = 88;
    S.cumFloor = 1000; S.neidan.lv = 20; S.wing.stage = 3;
    // 主将装备
    S.eq.weapon = fakeEq("weapon", "MAIN_SWORD");
    S.eq.armor  = fakeEq("armor", "MAIN_ARMOR");
    // 副将装备（游侠 index1）
    A.ensureHeroes();
    const h1 = A.heroAt(1); h1.lv = 90; h1.eq.weapon = fakeEq("weapon", "HERO1_BOW");
    const mainName = S.eq.weapon.name, heroName = h1.eq.weapon.name;
    const mainUid = S.eq.weapon.uid, heroUid = h1.eq.weapon.uid;
    await A.rebirthJump(3);
    const r = A.S();
    ok(r.bell === 400, `传输成功：扣 100 牛铃（实得 ${r.bell}）`);
    ok(r.reb === 3, `传输成功：转生次数 = 3（实得 ${r.reb}）`);
    ok(r.sp === 20 + 3*20, `技能点按新次数给 = ${20+3*20}（实得 ${r.sp}）`);
    // 装备保留
    ok(r.eq.weapon && r.eq.weapon.name === mainName && r.eq.weapon.uid === mainUid, "主将装备保留（名称/uid 一致）");
    ok(r.eq.armor && r.eq.armor.name === "TAG_MAIN_ARMOR", "主将第二件装备也保留");
    ok(r.heroes[1] && r.heroes[1].eq.weapon && r.heroes[1].eq.weapon.name === heroName && r.heroes[1].eq.weapon.uid === heroUid, "副将装备保留（名称/uid 一致）");
    // 进度重置
    ok(r.skills.acc.lv === 1 && r.skills.pow.lv === 1, "技能全部重置为 Lv1");
    ok(Object.keys(r.houses).length === 0, "房屋重置");
    ok(r.endless === false && r.floor === 1 && r.bestFloor === 0 && r.lifeBest === 0, "无尽楼层/当世最高重置");
    ok(r.neidan.lv === 20 && r.wing.stage === 3, "内丹/翅膀完整保留");
    ok(r.heroes[1].lv === 1, "副将等级归 1");
    ok(r.team.length === 1 && r.team[0] === 0, "队伍回到主将单上阵");
    ok(r.cumFloor === 1000 + 88 - 88 || r.cumFloor === 1000, "累计层结算幂等（快照已到 88 不重复加）");
  }
  // 普通转生仍清空装备（与传输形成对照）
  {
    const S = freshState();
    S.eq.weapon = fakeEq("weapon", "SHOULD_BE_CLEARED");
    await A.rebirth();
    ok(!A.S().eq.weapon || A.S().eq.weapon.name !== "SHOULD_BE_CLEARED", "普通转生仍清空装备（对照）");
  }

  console.log("\n==== test-features 结果: PASS=" + pass + " FAIL=" + fail + " ====");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FATAL", e && e.stack || e); process.exit(1); });
