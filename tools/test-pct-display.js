"use strict";
/* 百分比属性显示回归：百分比按真实生效值显示（不再÷100），并带倍率/攻速间隔换算 */
const vm = require("vm"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const ORDER = [
  "00-runtime.js", "00-scale.js", "04-items.js", "05-definitions.js", "06-config-state.js",
  "07-utils-bag.js", "07b-team.js", "08a-equip-names.js", "08-equipment.js", "10-attributes.js"
];
const mem = {};
const localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
function mkEl(id) {
  return { id, style: {}, children: [], dataset: {}, className: "", innerHTML: "", textContent: "", value: "",
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild(c) { this.children.push(c); return c; }, removeChild() {}, remove() {},
    setAttribute() {}, getAttribute: () => null, addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], focus() {}, blur() {}, click() {} };
}
const document = { readyState: "complete", body: mkEl("body"), documentElement: mkEl("html"),
  getElementById: (id) => mkEl(id), querySelector: () => null, querySelectorAll: () => [],
  createElement: (t) => mkEl(t), addEventListener() {}, activeElement: null };
const sandbox = { console, document, localStorage, setTimeout, clearTimeout, setInterval, clearInterval,
  navigator: { userAgent: "node" }, location: { href: "file:///test/", search: "" } };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
sandbox.window.addEventListener = () => {}; sandbox.window.removeEventListener = () => {};
sandbox.window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
vm.createContext(sandbox);
let code = "";
for (const f of ORDER) code += "\n/*== " + f + " ==*/\n" + fs.readFileSync(path.join(ROOT, "js", f), "utf8") + "\n";
code += `
globalThis.__pct = { dpct, dcd, dspd, dregen, DS, dnum, statTxt };
`;
vm.runInContext(code, sandbox, { filename: "bundle-pct.js" });
const A = sandbox.__pct;
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log("OK   " + m); } else { fail++; console.log("FAIL " + m); } }
function eq(n, g, e) { ok(String(g) === String(e), n + " = " + e + "（实际 " + g + "）"); }

/* 1. 百分比不再 ÷100 */
eq("dpct(5)", A.dpct(5), 5);
eq("dpct(30)", A.dpct(30), 30);
eq("dpct(150)", A.dpct(150), 150);
eq("dpct(200)", A.dpct(200), 200);
eq("dpct(33.333)", A.dpct(33.333), 33.33);
eq("dpct(0)", A.dpct(0), 0);
/* 2. 暴伤倍率换算 */
eq("dcd(150)", A.dcd(150), "1.5");
eq("dcd(200)", A.dcd(200), "2");
eq("dcd(10000)", A.dcd(10000), "100");
eq("dcd(120)", A.dcd(120), "1.2");
/* 3. 攻速换算出手间隔（1.5 / (1 + aspd/100)） */
eq("dspd(0)", A.dspd(0), 1.5);
eq("dspd(70).toFixed(2)", A.dspd(70).toFixed(2), "0.88");
eq("dspd(29).toFixed(2)", A.dspd(29).toFixed(2), "1.16");
eq("dspd(200)", A.dspd(200), 0.5);
/* 4. 回血内部 0.1% 单位 → 每秒百分比 */
eq("dregen(60)", A.dregen(60), "6");
eq("dregen(5)", A.dregen(5), "0.5");
eq("dregen(28)", A.dregen(28), "2.8");
/* 5. 属性面板文本 */
eq("statTxt(crit,30)", A.statTxt("crit", 30), "💥暴击率+30%");
eq("statTxt(critDmg,150)", A.statTxt("critDmg", 150), "🔥暴击伤害+150%（×1.5）");
eq("statTxt(aspd,70)", A.statTxt("aspd", 70), "⚡攻速+70%");
eq("statTxt(red,50)", A.statTxt("red", 50), "🪖减伤+50%");
eq("statTxt(lifesteal 20)", A.statTxt("ls", 20), "🩸吸血+20%");
eq("statTxt(regen,60)", A.statTxt("regen", 60), "💗回血+6%/s");
/* 6. 点数类仍缩放（未被本次改动影响） */
eq("DS(10000)", A.DS(10000), 100);
eq("dnum(5000000)", A.dnum(5000000), "5.0万");
eq("dnum(30000)", A.dnum(30000), "300");
/* 7. 两版源码：装备属性行 / 顶部总览含倍率与间隔换算 */
for (const V of ["2D版本", "1D版本"]) {
  const eqSrc = fs.readFileSync(path.resolve(__dirname, "../../" + V, "js/08-equipment.js"), "utf8");
  const uiSrc = fs.readFileSync(path.resolve(__dirname, "../../" + V, "js/19-ui-common.js"), "utf8");
  ok(/if \(k==="regen"\) return `回血\+\$\{dregen\(x\)\}%\/s`/.test(eqSrc), V + " 装备回血用 dregen 显示");
  ok(/k === "critDmg" \? `\$\{ST_LABEL\[k\]\}\$\{dpct\(x\)\}%（×\$\{dcd\(x\)\}）`/.test(eqSrc), V + " 装备暴伤显示百分号+倍率");
  ok(/🔥暴伤 <b>\$\{dpct\(cdm\)\}%（×\$\{dcd\(cdm\)\}）<\/b>/.test(uiSrc), V + " 属性总览暴伤显示倍率");
  ok(/⚡攻速 <b>\+\$\{dpct\(p\.aspd\)\}%<\/b>.*间隔\$\{dspd\(p\.aspd\)\.toFixed\(2\)\}s\/次/.test(uiSrc), V + " 属性总览攻速显示出手间隔");
}
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
