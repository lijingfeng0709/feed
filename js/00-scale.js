"use strict";
/* ============================================================
   ★ 数值缩放层：所有"对外可见"的数字统一缩小 100 倍
   ------------------------------------------------------------
   内部计算完全不动（攻防血比例关系不变 → 战斗平衡 100% 保持），
   只在"显示 / 存档 / 云端"三个出口把数值 ÷100。
   这样玩家看到的、存进存档文件的、写进数据库的数字都是原来的 1/100。

   NUM_SCALE  = 对外缩放倍数（100）
   DS(v)      = 内部数值 → 对外显示数值（÷100，保留合理精度）
   dnum(v)    = 内部数值 → 显示字符串（智能单位：万/亿/兆）
   dint(v)    = 内部数值 → 显示整数字符串（四舍五入到整数）
   dpct(v)    = 百分比属性 → 真实百分比数值（不缩放：内部 5 即 5%）
   dcd(v)     = 暴伤数值 → 倍率文本（150 → "1.5"，用于显示「×1.5」）
   dspd(v)    = 攻速加成 → 出手间隔秒数（1.5 / (1 + aspd/100)，下限 0.10s）
   dregen(v)  = 回血数值 → 每秒回血百分比（内部单位 0.1%，60 → "6" 即 6%/s）
   ============================================================ */
const NUM_SCALE = 100;

/* 内部点数 → 对外的点数（浮点，保留最多 4 位小数，去掉多余 0） */
function DS(v) {
  const x = (+v || 0) / NUM_SCALE;
  if (!isFinite(x)) return 0;
  return Math.round(x * 10000) / 10000;
}
/* 百分比属性不做 ÷100：内部值本身就是真实百分比（5 = 5%、150 = 150%）。
   上一版把百分比也除以 100，导致实际 5% 的暴击显示成 0.05%，现按真实生效值显示。 */
function dpct(v) {
  const x = +v || 0;
  if (!isFinite(x)) return 0;
  return Math.round(x * 100) / 100;
}
/* 暴伤倍率：150 → 1.5（面板显示「150%（×1.5）」） */
function dcd(v) {
  const x = (+v || 0) / 100;
  if (!isFinite(x) || x <= 0) return "0";
  return (Math.round(x * 100) / 100).toString();
}
/* 攻速加成 → 出手间隔（与战斗公式一致：1.5s / (1 + aspd/100)，下限 0.10s） */
function dspd(v) {
  const a = +v || 0;
  const t = 1.5 / (1 + a / 100);
  return Math.max(0.10, isFinite(t) ? t : 1.5);
}
/* 回血：内部单位 0.1%，60 → 6（即 6%/s） */
function dregen(v) {
  const x = (+v || 0) / 10;
  if (!isFinite(x)) return "0";
  return (Math.round(x * 100) / 100).toString();
}

/* 带千万亿单位的友好数字（用于大数值点数显示）
   ★ 缩放后不足 1 的值保留最多 2 位小数：新手/低档装备的基础四维
     （如攻击6、生命20、防御3）经 ÷100 后不再被 Math.floor 截断成 0；
     ≥1 仍取整数，万/亿/兆与大数值口径完全不变。 */
function dnum(v) {
  let n = DS(v);
  const neg = n < 0; n = Math.abs(n);
  let s;
  if (n >= 1e12) s = (n / 1e12).toFixed(2) + "兆";
  else if (n >= 1e8) s = (n / 1e8).toFixed(2) + "亿";
  else if (n >= 1e4) s = (n / 1e4).toFixed(1) + "万";
  else if (n >= 1) s = String(Math.floor(n));
  else if (n > 0) s = String(Math.round(n * 100) / 100);
  else s = "0";
  return (neg ? "-" : "") + s;
}
/* 保留 1 位小数的显示（用于缩放后偏小、需精度的值，如回血 6.6%/s） */
function d1(v) {
  const x = DS(v);
  return (Math.round(x * 10) / 10).toString();
}
/* 保留 2 位小数的显示 */
function d2(v) {
  const x = DS(v);
  return (Math.round(x * 100) / 100).toString();
}
/* 整数显示（四舍五入，用于缩放后可能非整数的点数） */
function dint(v) { return String(Math.round(DS(v))); }

/* 千分位整数（缩放后）——用于原本用 toLocaleString() 的地方 */
function dcomma(v) { return Math.round(DS(v)).toLocaleString(); }
/* 对外显示值 → 内部计算值（×100）——用于玩家输入框：玩家按缩小后的口径输入，写回内部/数据库前还原 */
function fromDisp(v) {
  const x = Math.round((+v || 0) * NUM_SCALE);
  return isFinite(x) ? x : 0;
}
