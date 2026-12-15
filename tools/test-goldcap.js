"use strict";
/* 装备消费金币封顶 5 亿 —— 数值回归测试 */
const vm = require("vm");
const fs = require("fs");
const path = require("path");

const ctx = { console, Math, Date, JSON, isFinite, parseInt, parseFloat, Number, String, Object, Array, RegExp };
ctx.globalThis = ctx;
ctx.S = { reb: 0 };
vm.createContext(ctx);

/* 08 依赖 07b-team.js 的属性表（STA/DIM_KEYS），先加载；07b 顶层只有声明，无副作用 */
let code = fs.readFileSync(path.join(__dirname, "../js/00-scale.js"), "utf8");
code += "\n" + fs.readFileSync(path.join(__dirname, "../js/07b-team.js"), "utf8");
code += "\n" + fs.readFileSync(path.join(__dirname, "../js/08-equipment.js"), "utf8");
code += "\nglobalThis.__out = { QUAL, UPGRADE, enhCost, enhFullCost, extCost, punchCost, capGoldCost, goldTxt, GOLD_COST_CAP, LV_TIERS };";
vm.runInContext(code, ctx, { filename: "08-equipment.js" });
const O = ctx.__out;

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log("OK   " + msg); }
  else { fail++; console.log("FAIL " + msg); }
}

const CAP = O.GOLD_COST_CAP;

/* 1. 常量与工具函数 */
ok(CAP === 500000000, "封顶常量 = 5亿 (" + CAP + ")");
ok(O.capGoldCost(600000000) === CAP, "capGoldCost(6亿) → 5亿");
ok(O.capGoldCost(499999999) === 499999999, "capGoldCost(未超) 原样");
ok(O.capGoldCost(-5) === 0, "capGoldCost(负数) → 0");
ok(O.capGoldCost("abc") === 0, "capGoldCost(NaN) → 0");
ok(O.capGoldCost(undefined) === 0, "capGoldCost(undefined) → 0");
ok(O.goldTxt(500000000) === "500万", "goldTxt(5亿→缩小后500万) = " + O.goldTxt(500000000));
ok(O.goldTxt(150000000) === "150万", "goldTxt(1.5亿→缩小后150万) = " + O.goldTxt(150000000));
ok(O.goldTxt(23000000) === "23万", "goldTxt(2300万→缩小后23万) = " + O.goldTxt(23000000));
ok(O.goldTxt(8000) === "80", "goldTxt(8000→缩小后80) = " + O.goldTxt(8000));

/* 2. 升品质表：全部 ≤ 5亿，且低档价格未被误改 */
const qualBad = O.QUAL.filter((q) => q && q.gold > CAP);
ok(qualBad.length === 0, "升品质全 16 档 ≤ 5亿" + (qualBad.length ? " 超标档位:" + qualBad.length : ""));
ok(O.QUAL[0].gold === 150, "最低档升品质仍 150（未被改动）");
ok(O.QUAL[9].gold === 100000000, "天道升阶仍 1亿（未超封顶不动）");
ok(O.QUAL[10].gold === 500000000, "混沌升阶 = 5亿");
ok(O.QUAL[11].gold === 500000000 && O.QUAL[15].gold === 500000000, "混沌~创世升阶均为 5亿（不再递增）");
ok(O.QUAL.filter((q) => q && q.gold === CAP).length === 6, "命中封顶的升品质档位 = 6 档（天道/混沌/归墟/永恒/不朽/主宰/创世的 5亿 部分）");

/* 3. 升档位表：全部 ≤ 5亿，低档不动 */
const upBad = O.UPGRADE.filter((u) => u && u.gold > CAP);
ok(upBad.length === 0, "升档位全 23 档 ≤ 5亿" + (upBad.length ? " 超标:" + upBad.length : ""));
ok(O.UPGRADE[0].gold === 500, "Lv15 升档仍 500（未改动）");
ok(O.UPGRADE[17].gold === 400000000, "Lv375 升档仍 4亿（未超封顶不动）");
ok(O.UPGRADE[18].gold === 500000000 && O.UPGRADE[22].gold === 500000000, "Lv400~Lv500 升档统一 5亿");
ok(O.UPGRADE.slice(18).filter(Boolean).every((u) => u.gold === CAP), "Lv400 及之后所有档位金币 = 5亿");

/* 4. 强化：任意等级/品质/强化加号组合都不超 5亿 */
const rares = O.QUAL.map((_, i) => i);
const lvs = O.LV_TIERS;
let worst = 0, worstCase = "";
let overCnt = 0;
for (const rv of lvs) {
  for (let plus = 0; plus <= 20; plus++) {
    for (const rare of rares) {
      const g = O.enhFullCost({ reqLv: rv, plus, rare }).gold;
      if (!isFinite(g) || g < 0) { overCnt++; }
      if (g > worst) { worst = g; worstCase = "Lv" + rv + " +" + plus + " " + rare + "品"; }
      if (g > CAP) overCnt++;
    }
  }
}
ok(overCnt === 0, "强化 24档×21加号×16品质 全部 ≤ 5亿（最大 " + O.goldTxt(worst) + " @ " + worstCase + "）");
ok(worst === CAP, "强化存在打满封顶的组合（确认封顶生效）");

/* 5. 封顶后「再加号不再涨钱」 */
const a = O.enhFullCost({ reqLv: 500, plus: 19, rare: 16 }).gold;
const b = O.enhFullCost({ reqLv: 500, plus: 20, rare: 16 }).gold;
ok(a === CAP && b === CAP, "创世 Lv500 +19/+20 均封顶 5亿（" + O.goldTxt(a) + " / " + O.goldTxt(b) + "）");

/* 6. 低等级强化仍按原公式走，没有被封顶干扰 */
const low = O.enhFullCost({ reqLv: 1, plus: 0, rare: 0 }).gold;
ok(low === 88, "Lv1 +0 普通强化仍 80×(1+0.1)=88💰（原公式未被破坏，实得 " + low + "）");
const mid = O.enhCost({ reqLv: 249, plus: 20 });
ok(mid === Math.floor(80 * (1 + 249 * 0.1) * Math.pow(1.7, 20)), "Lv249 +20 基础强化成本与公式一致（" + mid + "）");

/* 7. 打孔 */
let punchOk = true;
for (let h = 0; h < 4; h++) {
  const pc = O.punchCost({ holes: h });
  if (pc.gold > CAP) punchOk = false;
}
ok(punchOk, "打孔 0~3 孔金币 ≤ 5亿（最高 " + O.goldTxt(O.punchCost({ holes: 3 }).gold) + "）");

/* 8. extCost 各品质倍率均不越界 */
let extOk = true, extOver = [];
for (const rare of rares) {
  const g = O.extCost({ rare }, 400000000).gold;
  if (g > CAP) { extOk = false; extOver.push(rare); }
}
ok(extOk, "extCost 各品质倍率后 ≤ 5亿" + (extOver.length ? "（超标:" + extOver.join(",") + "）" : ""));

console.log("\n=== " + pass + " 通过 / " + fail + " 失败 ===");
process.exit(fail ? 1 : 0);
