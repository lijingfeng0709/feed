"use strict";
/* v1.26.14 回归：转生层数传输（100牛铃）+ 祭司团队光环 */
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
  ok(/const FLOOR_CARRY_COST = 100/.test(prog), V + " 16-prog：层数传输价 100 牛铃");
  ok(/function toggleCarryFloor\(\)/.test(prog), V + " 16-prog：层数传输开关函数");
  ok(/wantCarry = carryFloorOn && carryLv > 1 && \(S\.bell \|\| 0\) >= FLOOR_CARRY_COST/.test(prog), V + " 16-prog：传输条件（层数>1 且牛铃足）");
  ok(/S\.bell -= FLOOR_CARRY_COST/.test(prog), V + " 16-prog：传输扣牛铃");
  ok(/S\.lbSnapFloor = carried/.test(prog) && /S\.lifeBest = carried/.test(prog), V + " 16-prog：传输层设置快照与当世最高层（防重复计分）");
  ok(/carryFloorOn = false;   \/\* 传输开关一次性/.test(prog), V + " 16-prog：转生后复位传输开关");
  ok(/toggleCarryFloor\(\)/.test(ui) && /FLOOR_CARRY_COST/.test(ui), V + " 21-ui：转生页层数传输开关 UI");
  ok(/function priestAura\(\)/.test(team) && /PRIEST_CLS/.test(team), V + " 07b-team：祭司光环函数");
  ok(/id: "aura"/.test(team), V + " 07b-team：祭司光环协同条目");
  ok(/o\.critDmg \+= au\.critDmg; o\.regen \+= au\.regen; o\.defPct \+= au\.defPct/.test(team), V + " 07b-team：teamBuffs 集成光环字段");
  ok(/if \(priestAura\(\)\.lv\) on\.push\("aura"\)/.test(team), V + " 07b-team：activeSynergy 激活祭司光环");
  ok(/baseDef \*= 1 \+ \(buff\.defPct \|\| 0\) \/ 100/.test(attr), V + " 10-attr：P() 消费防御光环");
  ok(/\(buff\.critDmg \|\| 0\)/.test(attr), V + " 10-attr：P() 消费爆伤光环");
  ok(/buff\.regen \|\| 0/.test(attr), V + " 10-attr：P() 消费回血光环");
  ok(/s\.id === "aura"/.test(common), V + " 19-ui：英雄页显示祭司光环实时数值");
  ok(/v1\.26\.14/.test(help), V + " 帮助页新增 v1.26.14 说明");
  ok(!/\?v=136/.test(html) && /\?v=137/.test(html), V + " HTML：缓存版本升至 v137");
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
  navigator: { userAgent: "node" }, location: { href: "file:///test/", search: "" } };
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
  rebirth, canRebirth, settleLife, FLOOR_CARRY_COST, toggleCarryFloor,
  getCarryOn: () => carryFloorOn, setCarryOn: (v) => { carryFloorOn = v; },
  defSkills, defLanes, giveStarterGear, resetHeroesForRebirth, lv
};`;
vm.runInContext(code, sandbox, { filename: "bundle.js" });
const A = sandbox.__api;

function freshState() {
  A.newGameState(); A.ensureHeroes();
  const S = A.S();
  S.skills.acc.lv = 120; S.skills.pow.lv = 120; S.skills.def.lv = 120; S.skills.hp.lv = 120;
  return S;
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
  // P() 面板应反映光环：对比祭司等级 1 vs 200 的剑士面板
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
  // 光环数值受 cap 钳制（回血 cap 60）
  const S = freshState();
  A.setTeamOrder([0, 3]);
  A.heroAt(3).lv = 600; A.__pCacheReset();
  const au = A.priestAura();
  const p = A.P(0);
  ok(au.regen >= 60 && p.regen <= 60, `回血光环受 cap60 钳制（raw ${au.regen}, panel ${p.regen}）`);
  ok(p.crit <= 50, `暴击面板受 cap50 钳制（${p.crit}）`);
}

/* ---- B2. 层数传输 ---- */
{
  const S = freshState();
  S.bell = 0; S.lifeBest = 100;
  A.setCarryOn(true);
  ok(A.getCarryOn() === true, "传输开关可开启");
  A.toggleCarryFloor();
  ok(A.getCarryOn() === false, "传输开关可切换关闭");
}
{
  // 牛铃不足：不传输，正常转生
  const S = freshState();
  S.bell = 50; S.lifeBest = 100; S.reb = 0;
  A.setCarryOn(true);
  (async () => {
    await A.rebirth();
    ok(A.S().floor === 1 && A.S().bestFloor === 0 && A.S().lifeBest === 0, "牛铃不足：不传输，层数正常重置");
    ok(A.S().bell === 50, "牛铃不足：不扣牛铃");
    ok(A.getCarryOn() === false, "转生后传输开关复位");

    // 牛铃充足 + 层数>1：传输成功
    const S2 = freshState();
    S2.bell = 500; S2.lifeBest = 88; S2.reb = 0; S2.cumFloor = 1000; S2.lbSnapFloor = 80;
    A.setCarryOn(true);
    const cumBefore = A.settleLife();  // 先看结算逻辑
    // 重新构造：模拟已结算到 88
    const S3 = freshState();
    S3.bell = 500; S3.lifeBest = 88; S3.reb = 0; S3.cumFloor = 1000; S3.lbSnapFloor = 88;
    A.setCarryOn(true);
    await A.rebirth();
    const r = A.S();
    ok(r.bell === 400, `传输成功：扣 100 牛铃（实得 ${r.bell}）`);
    ok(r.floor === 88 && r.bestFloor === 88 && r.lifeBest === 88 && r.lbSnapFloor === 88,
      `传输成功：起始层/解锁层/当世最高/快照均为 88（实得 ${r.floor}/${r.bestFloor}/${r.lifeBest}/${r.lbSnapFloor}）`);
    ok(r.cumFloor === 1000, "传输不重复计入累计层（cumFloor 未增加）");
    ok(A.getCarryOn() === false, "传输后开关复位");

    // 层数<=1 不传输（即使牛铃足）
    const S4 = freshState();
    S4.bell = 500; S4.lifeBest = 1; S4.reb = 0;
    A.setCarryOn(true);
    await A.rebirth();
    ok(A.S().floor === 1 && A.S().bell === 500, "当世最高层<=1 时不传输、不扣牛铃");

    console.log("\n==== test-features 结果: PASS=" + pass + " FAIL=" + fail + " ====");
    process.exit(fail ? 1 : 0);
  })().catch((e) => { console.log("FATAL", e && e.stack || e); process.exit(1); });
}
