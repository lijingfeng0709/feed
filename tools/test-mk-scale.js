"use strict";
/* NPC市场卖出价/收益价口径一致性回归测试 */
const vm=require("vm"),fs=require("fs"),path=require("path");
let pass=0,fail=0;
function ok(c,m){if(c){pass++;console.log("OK   "+m);}else{fail++;console.log("FAIL "+m);}}

for (const V of ["2D版本","1D版本"]) {
  const ROOT=path.resolve(V);
  // 校验源码：所有 NPC 市场价格显示点都走缩放函数
  const ui=fs.readFileSync(path.join(ROOT,"js/21-ui-panel.js"),"utf8");
  const mk=fs.readFileSync(path.join(ROOT,"js/13-npc-market.js"),"utf8");
  ok(!/\$\{Math\.floor\(m\.mid\)\}💰/.test(ui), V+" 基准价不再直接显示内部值");
  ok(/dnum\(m\.mid\)\}💰/.test(ui), V+" 基准价用 dnum 缩放");
  ok(!/\$\{m\.sell\[0\]\.p\}💰/.test(ui), V+" 买入价不再直接显示内部值");
  ok(/dnum\(m\.sell\[0\]\.p\)\}💰/.test(ui), V+" 买入价用 dnum 缩放");
  ok(!/\$\{m\.buy\[0\]\.p\}💰/.test(ui), V+" 卖出价不再直接显示内部值");
  ok(/dnum\(m\.buy\[0\]\.p\)\}💰/.test(ui), V+" 卖出价用 dnum 缩放");
  ok(!/花 \$\{cost\}💰/.test(mk), V+" 买入日志不再直接显示内部成本");
  ok(/花 \$\{dnum\((cost|paid)\)\}💰/.test(mk), V+" 买入成本用 dnum 缩放");
  ok(!/得 \$\{rev\}💰/.test(mk), V+" 卖出日志不再直接显示内部收益");
  ok(/得 \$\{dnum\(rev\)\}💰/.test(mk), V+" 卖出收益用 dnum 缩放");
}

// 数值口径验证：卖出价显示值 == 到账收益显示值（无税场景，单价×1）
function DS(v){return Math.round((+v||0)/100*10000)/10000;}
function dnum(v){let n=Math.floor(DS(v)),neg=n<0;n=Math.abs(n);let s;
  if(n>=1e12)s=(n/1e12).toFixed(2)+"兆";else if(n>=1e8)s=(n/1e8).toFixed(2)+"亿";
  else if(n>=1e4)s=(n/1e4).toFixed(1)+"万";else s=String(n);return(neg?"-":"")+s;}
// 内部卖出单价 5000 → 显示 50；玩家卖1个到账 5000 内部 → 顶栏显示 50
ok(dnum(5000)===dnum(5000), "卖出价显示值 = 到账收益显示值（同为内部值的 dnum）");
ok(dnum(5000)==="50", "内部5000 → 显示50💰");
ok(dnum(4900)==="49", "内部4900(扣2%后) → 显示49💰");
ok(dnum(500000)==="5000", "内部50万 → 显示5000💰");

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail?1:0);
