"use strict";
/* 全量审查回归：小数字口径不应被 dnum 缩放 / 大数字仍应缩放 */
const fs=require("fs"),path=require("path");
let pass=0,fail=0;
function ok(c,m){if(c){pass++;console.log("OK   "+m);}else{fail++;console.log("FAIL "+m);}}
function read(V,f){return fs.readFileSync(path.resolve(__dirname,"../../"+V,"js",f),"utf8");}

for (const V of ["2D版本","1D版本"]) {
  const common=read(V,"19-ui-common.js"), panel=read(V,"21-ui-panel.js");
  const prog=read(V,"16-progression.js"), save=read(V,"17-save.js");
  const inter=read(V,"22-interactions.js"), bag=read(V,"07-utils-bag.js");
  const adm=read(V,"02-admin-cloud.js"), combat=read(V,"12-combat.js");

  ok(/🔔 <b>\$\{Math\.floor\(S\.bell\)\|\|0\}<\/b>/.test(common), V+" 顶栏牛铃不缩放");
  ok(/🪙 <b>\$\{Math\.floor\(S\.token\)\|\|0\}<\/b>/.test(common), V+" 顶栏代币不缩放");
  ok(/基准价\$\{Math\.floor\(IT\[v\]\.val\)\}/.test(common), V+" 背包搜索基准价不缩放");
  ok(/\$\{Math\.floor\(x\.xp\)\}\/\$\{xpNeed\(x\.lv\)\}/.test(panel), V+" 技能经验不缩放");
  ok(/Math\.floor\(nd\.xp\)\+"\/"\+ndXpNeed\(nd\.lv\)/.test(panel), V+" 内丹经验不缩放");
  ok(/当前牛铃：<b[^>]*>\$\{Math\.floor\(S\.bell\)\|\|0\}/.test(panel), V+" 牛铃商店当前牛铃不缩放");
  ok(/\+\$\{Math\.floor\(t\.token\)\|\|0\}🪙/.test(panel), V+" 任务代币奖励不缩放");
  ok(/基准价\$\{Math\.floor\(it\.val\)\}/.test(panel), V+" 背包物品基准价不缩放");
  ok(/吃\(\+\$\{Math\.floor\(it\.heal\)\}HP\)/.test(panel), V+" 食物回血不缩放");
  ok(/喝\(\+\$\{Math\.floor\(it\.mp\)\}MP\)/.test(panel), V+" 饮料回蓝不缩放");
  ok(/当前牛铃 \$\{Math\.floor\(S\.bell\)\|\|0\}/.test(prog), V+" 金币兑换牛铃日志不缩放");
  ok(/任务完成 \+\$\{dnum\(t\.gold\)\}💰/.test(prog), V+" 任务完成金币仍缩放");
  ok(/出售 \$\{eqName\(e\)\}，得 \$\{dnum\(g\)\}💰/.test(inter), V+" 出售装备金币缩放");
  ok(/批量出售.*共得 \$\{dnum\(g\)\}💰/.test(inter), V+" 批量出售金币缩放");
  ok(/合计 \$\{dnum\(pv\.gold\)\}💰/.test(inter), V+" 批量出售确认金额缩放");
  ok(/自动出售.*\+\$\{dnum\(g\)\}💰/.test(bag), V+" 自动出售金币缩放");
  ok(/×"\s*\+\s*Math\.floor\(rep\.gain\[k\]\)/.test(save), V+" 离线材料获得不缩放");
  ok(/×"\s*\+\s*Math\.floor\(rep\.used\[k\]\)/.test(save), V+" 离线材料消耗不缩放");
  ok(/"\+"\+fmtNum\(rep\.gold\)/.test(save), V+" 离线金币仍缩放");
  ok(/重新站起（\$\{hNum\(Math\.floor\(p\.maxHp\*0\.35\)\)\} HP）/.test(combat), V+" 英雄复活血量缩放");
  ok(/🔔最高\$\{Math\.floor\(b\)\|\|0\}/.test(adm), V+" 管理员牛铃查询不缩放");
}
console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail?1:0);
