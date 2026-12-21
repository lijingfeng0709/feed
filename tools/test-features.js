"use strict";
/* v1.26.18 回归：穿越转生（100牛铃自选0~12转、可上可下、保留装备）+ 祭司团队光环 + 转生传输已移除 */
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
  /* 转生传输已彻底移除 */
  ok(/const RB_JUMP_COST = 100/.test(prog), V + " 16-prog：穿越花费常量 100 牛铃");
  ok(!/function askRebirthJump\(\)/.test(prog) && !/async function rebirthJump\(/.test(prog), V + " 16-prog：转生传输函数已移除");
  ok(!/rbJumpTarget/.test(ui) && !/askRebirthJump\(\)/.test(ui), V + " 21-ui：转生传输 UI 已移除");
  ok(/v1\.26\.18/.test(help) && /移除/.test(help) && /转生传输/.test(help), V + " 帮助页新增 v1.26.18 移除说明");
  ok(!/FLOOR_CARRY_COST|carryFloorOn|toggleCarryFloor/.test(prog), V + " 16-prog：旧层数传输代码已移除");
  /* 穿越转生就位 */
  ok(/function askTimeTravel\(\)/.test(prog) && /async function timeTravel\(target\)/.test(prog), V + " 16-prog：穿越转生入口+执行函数");
  ok(/S\.bell -= RB_JUMP_COST/.test(prog), V + " 16-prog：穿越扣 100 牛铃");
  ok(/S\.reb = target/.test(prog), V + " 16-prog：穿越直接设置目标转生次数");
  ok(/S\.eq = keepMainEq/.test(prog), V + " 16-prog：主将装备保留");
  ok(/if \(keepHeroEq\[i\]\) h\.eq = keepHeroEq\[i\]/.test(prog), V + " 16-prog：副将装备保留");
  ok(/rbTimeTarget/.test(ui) && /askTimeTravel\(\)/.test(ui), V + " 21-ui：转生页穿越转生 UI");
  ok(/v1\.26\.17/.test(help) && /穿越转生/.test(help), V + " 帮助页新增 v1.26.17 穿越转生说明");
  ok(/限时超时自动降 5 层.*取消|取消.*限时超时自动降 5 层/.test(help), V + " 帮助页 v1.26.17 说明限时不掉层");
  /* 限时超时不掉层：12-combat 中不得再有 -5 层 */
  const combat = src("12-combat.js");
  ok(!/S\.floor = Math\.max\(1, S\.floor\s*-\s*5\)/.test(combat), V + " 12-combat：限时超时降 5 层已移除");
  ok(/楼层保持不变（不掉层），原地重新挑战/.test(combat), V + " 12-combat：限时超时原地重挑战");
  ok(!/\?v=140/.test(html) && /\?v=141/.test(html), V + " HTML：缓存版本升至 v141");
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
  rebirth, canRebirth, settleLife, RB_JUMP_COST, timeTravel, askTimeTravel,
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

/* ---- B2. 穿越转生（可上可下） ---- */
(async () => {
  // 转生传输函数确已移除
  ok(typeof A.rebirthJump === "undefined" && typeof A.askRebirthJump === "undefined", "转生传输函数已移除（沙箱无 rebirthJump/askRebirthJump）");
  // 非法目标：越界/等于当前：不动、不扣费
  {
    const S = freshState();
    S.bell = 500; S.reb = 3;
    await A.timeTravel(3);   // 等于当前
    await A.timeTravel(13);  // 超上限
    await A.timeTravel(-1);  // 负数
    ok(A.S().reb === 3 && A.S().bell === 500, "穿越：目标非法（等于当前/越界）：不穿越、不扣费");
  }
  // 牛铃不足：不穿越
  {
    const S = freshState();
    S.bell = 50; S.reb = 3;
    await A.timeTravel(1);
    ok(A.S().reb === 3 && A.S().bell === 50, "穿越：牛铃不足不穿越、不扣费");
  }
  // 向下穿越：5 转 → 2 转，扣费、装备保留、进度重置、倍率/技能点按低次数回调
  {
    const S = freshState();
    S.bell = 500; S.reb = 5; S.gold = 999; S.houses.acc = 5;
    S.skills.acc.lv = 120;
    S.endless = true; S.floor = 88; S.bestFloor = 88; S.lifeBest = 88; S.lbSnapFloor = 88;
    S.eq.weapon = fakeEq("weapon", "TT_MAIN_SWORD");
    A.ensureHeroes();
    const h1 = A.heroAt(1); h1.lv = 90; h1.eq.weapon = fakeEq("weapon", "TT_HERO1_BOW");
    const mainUid = S.eq.weapon.uid, heroUid = h1.eq.weapon.uid;
    await A.timeTravel(2);
    const r = A.S();
    ok(r.bell === 400, `向下穿越：扣 100 牛铃（实得 ${r.bell}）`);
    ok(r.reb === 2, `向下穿越：转生次数 = 2（实得 ${r.reb}）`);
    ok(r.sp === 20 + 2*20, `向下穿越：技能点按 2 转回调 = ${20+2*20}（实得 ${r.sp}）`);
    ok(r.eq.weapon && r.eq.weapon.uid === mainUid, "向下穿越：主将装备保留");
    ok(r.heroes[1] && r.heroes[1].eq.weapon && r.heroes[1].eq.weapon.uid === heroUid, "向下穿越：副将装备保留");
    ok(r.skills.acc.lv === 1 && Object.keys(r.houses).length === 0, "向下穿越：技能/房屋重置");
    ok(r.endless === false && r.floor === 1 && r.lifeBest === 0, "向下穿越：无尽楼层重置");
    ok(r.heroes[1].lv === 1 && r.team.length === 1 && r.team[0] === 0, "向下穿越：副将等级归1、队伍回主将");
  }
  // 向上穿越：2 转 → 4 转
  {
    const S = freshState();
    S.bell = 500; S.reb = 2;
    S.eq.armor = fakeEq("armor", "TT_UP_ARMOR");
    const uid = S.eq.armor.uid;
    await A.timeTravel(4);
    const r = A.S();
    ok(r.reb === 4 && r.bell === 400, `向上穿越：转生次数 4、扣 100 牛铃（实得 ${r.reb}/${r.bell}）`);
    ok(r.sp === 20 + 4*20, `向上穿越：技能点按 4 转给（实得 ${r.sp}）`);
    ok(r.eq.armor && r.eq.armor.uid === uid, "向上穿越：装备保留");
  }
  // 穿越到 0 转
  {
    const S = freshState();
    S.bell = 500; S.reb = 3;
    await A.timeTravel(0);
    ok(A.S().reb === 0 && A.S().bell === 400, "穿越到 0 转：允许，扣 100 牛铃");
  }
  // 普通转生仍清空装备（与穿越形成对照）
  {
    const S = freshState();
    S.eq.weapon = fakeEq("weapon", "SHOULD_BE_CLEARED");
    await A.rebirth();
    ok(!A.S().eq.weapon || A.S().eq.weapon.name !== "SHOULD_BE_CLEARED", "普通转生仍清空装备（对照）");
  }

  console.log("\n==== test-features 结果: PASS=" + pass + " FAIL=" + fail + " ====");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FATAL", e && e.stack || e); process.exit(1); });
