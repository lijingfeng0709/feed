"use strict";
/* ============================================================
   ★ 模块 R：UI 渲染
   ============================================================ */
let TABS = [];
/* 页签图标：仅用于显示，TABS 原始字符串保持纯净，
   因为 renderPanel 依赖 TABS.indexOf("管理员") 等做索引判断 */
const TAB_ICON = {
  "队列": "📋", "英雄": "🦸", "角色": "🧙", "修行": "🧘", "背包": "🎒", "战斗": "⚔️",
  "市场": "🏪", "锻造": "🔨", "房屋": "🏠", "任务": "📜", "转生": "🌀",
  "牛铃商店": "🔔", "账号": "👤", "管理员": "👑", "数值配置": "⚙️", "帮助": "❓"
};
/* 拆出字符串开头的 emoji（如 "🏆 排行榜" → {ic:"🏆", tx:"排行榜"}） */
function tabParts(t) {
  const m = String(t).match(/^([\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]+)\s*(.+)$/u);
  if (m && m[2]) return { ic: m[1].replace(/\uFE0F/g, ""), tx: m[2] };
  return { ic: TAB_ICON[t] || "", tx: t };
}
function buildTabs() {
  TABS = ["队列","英雄","角色","修行","背包","战斗","市场","锻造","房屋","任务","转生","牛铃商店","账号"];
  if (isAdmin()) TABS.push("管理员","数值配置");
  TABS.push("🏆 排行榜","帮助");
}
let tab = 0, zone = 0, qSel = "milk1", qNum = 10, eqHero = 0;
/* ===== 小队相关 UI 组件 ===== */
function hNum(n) {
  return dnum(n);   /* 数值缩放层：内部大数 → 对外显示 ÷100 */
}
function hpPctOf(i) {
  const p = P(i);
  return p.maxHp ? Math.max(0, Math.min(100, heroHp(i) / p.maxHp * 100)) : 0;
}
/* 出战队伍卡片：血条 + 行动条 + 护盾/倒地状态 */
function partyBarHTML() {
  const team = activeTeam();
  let h = `<div class="partyRow">`;
  for (let k = 0; k < TEAM_MAX; k++) {
    const idx = team[k];
    if (idx == null) {
      h += `<div class="heroCard empty"><span class="hcName">空位</span><span class="hcTag">🦸英雄页上阵</span></div>`;
      continue;
    }
    const hd = heroDef(idx), h0 = heroAt(idx), p = P(idx);
    const dead = heroHp(idx) <= 0;
    const ab = Math.min(100, h0.ab || 0);
    h += `<div class="heroCard ${dead ? "dead" : ""}" style="border-color:${hd.color}66">`
      + `<div class="hcTop"><span class="hcIc">${hd.ic}</span><span class="hcName" style="color:${hd.color}">${hd.n}</span>`
      + `${k === 0 ? `<span class="hcFront">前排</span>` : `<span class="hcBack">后排</span>`}</div>`
      + `<div class="hcLv">Lv${h0.lv}${dead ? ` 💀${Math.ceil(h0.deadT)}s` : ""}</div>`
      + `<div class="hcBar hp"><i style="width:${hpPctOf(idx)}%"></i></div>`
      + `<div class="hcBar ab"><i style="width:${ab}%"></i></div>`
      + `<div class="hcNum">${hNum(heroHp(idx))}/${hNum(p.maxHp)}${h0.sh > 0 ? ` 🔰${hNum(h0.sh)}` : ""}</div>`
      + `</div>`;
  }
  h += `</div>`;
  return h;
}
function rageHTML() {
  const r = Math.max(0, Math.min(100, S.teamRage || 0));
  return `<div class="rageWrap"><span class="rageTag">🔥 团队奥义</span>`
    + `<div class="rageBar"><i style="width:${r}%"></i></div>`
    + `<span class="rageNum">${Math.floor(r)}%</span></div>`;
}
/* 单名英雄的完整属性总览（分组） */
function statSheetHTML(i) {
  i = (i | 0) || 0;
  const p = P(i);
  const cdm = p.critDmg;
  let h = `<div class="statSheet">`;
  h += `<div class="statCore">`
    + `<span>⚔攻击 <b>${hNum(p.pow)}</b></span>`
    + `<span>🎯命中 <b>${hNum(p.acc)}</b></span>`
    + `<span>🏹远程 <b>${hNum(p.rng)}</b></span>`
    + `<span>🔮魔导 <b>${hNum(p.mag)}</b></span>`
    + `<span>🛡防御 <b>${hNum(p.def)}</b></span>`
    + `<span>❤生命 <b>${hNum(p.maxHp)}</b></span>`
    + `<span>💨闪避 <b>${hNum(p.eva)}</b></span>`
    + `<span>💥暴击 <b>${dpct(p.crit)}%</b></span>`
    + `<span>🔥暴伤 <b>${dpct(cdm)}%（×${dcd(cdm)}）</b></span>`
    + `<span>⚡攻速 <b>+${dpct(p.aspd)}%</b>${p.aspd>0?`<span class="info">（间隔${dspd(p.aspd).toFixed(2)}s/次）</span>`:""}</span>`
    + `<span>⏱行动 <b>+${dpct(p.actSpd)}%</b></span>`
    + `</div>`;
  for (const g of STA_GROUP) {
    const keys = STA_ORDER.filter((k) => STA[k].g === g.id).filter((k) => {
      const v = p[k];
      return v != null && v !== 0;
    });
    if (!keys.length) continue;
    h += `<div class="statG"><span class="statGN">${g.ic} ${g.n}</span>`
      + keys.map((k) => `<span class="statC">${statTxt(k, p[k])}</span>`).join("")
      + `</div>`;
  }
  const b = p.buff;
  if (b && b.list && b.list.length) {
    h += `<div class="statG"><span class="statGN">🤝 队伍协同</span>`
      + b.list.map((x) => `<span class="statC ok">${x.n}：${x.d}</span>`).join("")
      + `</div>`;
  }
  h += `</div>`;
  return h;
}
/* 英雄页 */
function heroPageHTML() {
  let h = `<div class="hint">🦸 <b style="color:#ffd479">小队出战</b>：最多 ${TEAM_MAX} 人，第 1 位固定<b>前排</b>（受击权重×2.2、减伤更高），后排输出更安全。全队共享 <b>🔥怒气</b>，攒满自动释放职业<b>奥义</b>；不同职业组合触发<b>协同加成</b>。副将随进度自动解锁，出战即可获得经验。</div>`;
  h += partyBarHTML();
  h += rageHTML();
  for (let i = 0; i < HERO_DEF.length; i++) {
    const hd = HERO_DEF[i], h0 = heroAt(i), p = P(i);
    const un = heroUnlocked(i);
    const on = activeTeam().indexOf(i) >= 0;
    h += `<div class="row heroRow" style="border-color:${un ? hd.color + "55" : "#333"}">`
      + `<span class="name" style="color:${un ? hd.color : "#666"}">${hd.ic} ${hd.n} <span class="info">${hd.tag}</span></span>`
      + `<span class="info">${un
        ? `Lv${h0.lv}${i === 0 ? "（技能同步）" : ""}｜❤${hNum(heroHp(i))}/${hNum(p.maxHp)}｜⚔${hNum(p.pow)}｜🛡${hNum(p.def)}｜经验 ${i === 0 ? "随技能升级" : (h0.lv >= heroLvCap() ? "MAX" : hNum(h0.xp) + "/" + hNum(heroXpNeed(h0.lv)))}`
        : `🔒 ${HERO_UNLOCK[i].d}`}</span>`
      + (un
        ? `<button class="act sm" style="background:${on ? (i === 0 ? "#3a4166" : "#e55") : "#2a5"}" ${i === 0 ? "disabled" : ""} onclick="toggleHeroTeam(${i})">${i === 0 ? "前排主将" : on ? "下阵" : "上阵"}</button>`
        : `<button class="act sm" disabled>未解锁</button>`)
      + `<button class="act sm" style="background:#49f" onclick="eqHero=${i};tab=${TABS.indexOf("背包")};renderPanel()">🎒 装备</button>`
      + (i > 0 && un ? `<button class="act sm" style="background:#a6f" onclick="eqHero=${i};autoEquipBest(${i})">⚡一键最优</button>` : "")
      + `</div>`;
    h += `<div class="hint" style="margin:-2px 0 4px 8px">${hd.d}</div>`;
    if (on) h += `<div class="row" style="margin-left:10px;background:#161a2c;flex-direction:column;align-items:stretch">${statSheetHTML(i)}</div>`;
  }
  h += `<div class="hint" style="color:#8af;margin-top:8px">━━━━━ 🤝 团队协同（按上阵职业自动生效） ━━━━━</div>`;
  const on = activeSynergy();
  const au = (typeof priestAura === "function") ? priestAura() : null;
  for (const s of TEAM_SYNERGY) {
    const act = on.indexOf(s.id) >= 0;
    let desc = s.d;
    if (s.id === "aura" && au && au.lv) desc = `✨祭司 Lv${au.lv}：全队 回血+${(au.regen/10).toFixed(1)}%/s｜爆伤+${au.critDmg}｜暴击+${au.crit}%｜攻击+${au.dmg}%｜防御+${au.defPct}%`;
    h += `<div class="row" style="background:${act ? "#1b2a1f" : "#1a1d2a"}"><span class="name" style="color:${act ? "#7ee0a0" : "#666"}">${act ? "✅" : "⬜"} ${s.n}</span><span class="info">${desc}</span></div>`;
  }
  h += `<div class="hint">📈 英雄等级：<b style="color:#ffd479">主将（剑士）等级 = 自身最高战斗技能等级</b>（打怪升技能即升等级，装备需求也看技能等级）｜副将随击杀获得英雄经验（${hNum(heroXpNeed(1))} 起，上限跟随技能上限 ${heroLvCap()}），装备需求看英雄等级。</div>`;
  return h;
}
const RARE_COLOR_ARR = RARE_COLOR;
const POT_ITEMS = Object.keys(IT).filter((id)=>IT[id].heal||IT[id].hpPct||IT[id].mp||XPIT[id]||POTBUFF[id]);
const BATCH_TIERS = [15,30,60,85,95,120,160,200,249];
/* ★ 加速条（10×未解锁显示锁与购买按钮；解锁状态为账号级，3 个存档槽通用） */
function renderSpd() {
  const unlocked = spd10Unlocked();
  $("spdwrap").innerHTML = `<span class="lb">⏩ ${IS_MOBILE?"加速":"游戏加速"}</span>`
    +SPEEDS.map((v)=>{
      const lk = (v === 10 && !unlocked);
      return `<button class="spd ${S.speed===v?"on":""}"${lk?" style='opacity:.5'":""} onclick="setSpd(${v})">${v}×${lk?"🔒":""}</button>`;
    }).join("")
    +(!unlocked?`<button class="spd" style="background:#a6f;border-color:#a6f;color:#141729" onclick="buySpd10()">🔓10×加速（${SPD10_COST}🔔·3槽通用）</button>`:"")
    +`<span class="info" style="margin-left:8px">当前 <b style="color:#ffd479">${S.speed}×</b>｜难度 <b style="color:#f80">${diff().toFixed(1)}×</b>${S.reb?`｜转生增强 <b style="color:#c5f">×${rebCf().toFixed(2)}</b>`:""}${isAdmin()?' <span class="adminTag">👑管理员</span>':''}｜`
    +(CLOUD_ON()&&CUR!=="guest"?'<span class="cloudOk">☁️ 云同步中</span>':'<span style="color:#889">☁️ 本地模式</span>')
    +`</span><span style="flex:1"></span>`
    +`<button class="spd" onclick="manualSave()" title="立即手动存档（系统自动存档每10分钟一次）">💾 存档</button>`
    +`<button class="spd" onclick="exportSave()">💾 导出</button>`
    +`<button class="spd" onclick="document.getElementById('saveFile').click()">📂 导入</button>`;
}
function renderTop() {
  const p = P();
  const left = isDead() ? Math.ceil(deadLeftMs()/1000) : 0;
  const deadTag = left > 0 ? `<span class="deadtag">💀 复活中 ${left}s</span>` : "";
  const endTag = S.endless ? `<span style="color:#c5f">🌌 无尽 <b>${S.floor}</b>层${S.autoNext===false?"⏸":""}</span><span class="timerTxt">⏱ ${Math.max(0,Math.ceil(floorLeftMs()/1000))}s</span>` : "";
  const atTag = S.autoTrash.mode ? `<span style="color:#8af">⚡ 自动${S.autoTrash.mode===1?"出售":"分解"}≤${RARE_NAMES[S.autoTrash.rare]}</span>` : "";
  const xpTag = S.xpMin > 0 ? `<span style="color:#6f6">📖 经验+${((S.xpMult||0)*100)|0}%（${Math.ceil(S.xpMin)}分）</span>` : "";
  const hitTag = S.buffHitMin > 0 ? `<span class="buffTxt">🧪 命中100%（${Math.ceil(S.buffHitMin)}分）</span>` : "";
  const cdTag = S.buffCdMin > 0 ? `<span class="buffTxt">💣 暴伤+10万%（${Math.ceil(S.buffCdMin)}分）</span>` : "";
  const invTag = S.buffInvMin > 0 ? `<span style="color:#5cf;font-weight:bold">🛉 无敌（${Math.ceil(S.buffInvMin)}分）</span>` : "";
  const who = CUR==="guest" ? "游客·"+S.name : (MY_PN[curSlot] || CUR);
  $("top").innerHTML = `<div>👤 <b>${who}</b><span style="color:#8af">（槽${curSlot}）</span>${isAdmin()?' <span class="adminTag">👑管理员</span>':""}</div>`
    +`<button class="act sm" style="background:#3a4166" onclick="logout()">退出</button>`
    +`<div>💰 <b>${dnum(S.gold)}</b></div><div>🔔 <b>${Math.floor(S.bell)||0}</b></div><div>🪙 <b>${Math.floor(S.token)||0}</b></div>`
    +`<div>总等级 <b>${totalLv()}</b></div><div>❤️ <b>${hNum(Math.max(0,S.hp|0))}/${hNum(p.maxHp)}</b></div><div>💧 <b>${hNum(S.mp|0)}/${hNum(p.maxMp)}</b></div>`
    +deadTag+endTag+atTag+xpTag+hitTag+cdTag+invTag
    +`<div>🧿 <b>Lv${S.neidan.lv}</b></div><div>🕊️ <b>+${S.wing.stage*5}%</b></div>`
    +`<div>🎒 <b>${usedSlots()}</b>格</div><div>✨ <b>Lv${lv("enh")}</b></div><div>🌀 <b>${S.reb}</b>/${REB_MAX}<span style="color:#889">（上限${effCap()}｜品质${RARE_NAMES[maxRare()]}）</span></div>`
    +`<div>🏆 <b>累计${lbTotalFloor().toLocaleString()}层/${lbTotalLv().toLocaleString()}级</b><span style="color:#889">（含当世·转生或冲榜入榜）</span></div>`
    +`<div>🗺️ <b>${Object.keys(S.kills).length}/500</b></div><div style="color:#f80">👹 <b>${diff().toFixed(1)}×</b></div>`;
}
function forgeRow(e, ref, hi) {
  hi = (hi == null) ? (eqHero | 0) : hi;
  const ef = enhFullCost(e); const r = enhRate(e); const maxed = e.plus >= ENH_MAX;
  const qMaxed = e.rare >= maxRare();
  const qc = (!qMaxed && QUAL[e.rare]) ? QUAL[e.rare] : null;
  const uc = upgCfg(e);
  const ur = tierRate(e);
  const ra = refAttr(ref);
  const ic = EQIC[e.slot] || "⚔️";
  const upBlock = uc && !canWearHero({ slot: e.slot, reqLv: uc.to }, hi);
  const curLv = hi === 0 ? tierWearLv(e) : (heroAt(hi) ? heroAt(hi).lv : 1);
  const wearWord = hi === 0 ? (e.slot === "weapon" ? "单项战斗" : "战斗均") : "英雄";
  let h = `<div class="row"><span class="name r${e.rare}" title="${eqFullTitle(e)}">${ic} ${eqNameFull(e)}</span>`
    +`<span class="info">【${RARE_NAMES[e.rare]}·${nameBandName(e.reqLv)}·Lv${e.reqLv}档】${eqValStr(e)}</span></div>`;
  h += `<div class="row" style="background:#1c2036;margin-left:14px">`
    +`<span class="info">🔨 强化 ${e.plus}/${ENH_MAX}：${maxed?"已满":`${matStr(ef.mats)}＋${goldTxt(ef.gold)}💰｜${(r*100).toFixed(0)}%｜失败不掉级`}</span>`
    +`<button class="act sm" ${maxed||!canAfford(ef.mats,ef.gold)?"disabled":""} onclick="doEnh(${ra});renderPanel()">强化</button>`
    +`<span class="info">🏆 升阶：${qMaxed?(e.rare>=RARE_NAMES.length-1?`${RARE_NAMES[e.rare]}已是最高`:`已达转生解锁上限【${RARE_NAMES[maxRare()]}】`):`${matStr(qc.mats)}＋${goldTxt(qc.gold)}💰｜${(qualRate(e.rare)*100).toFixed(0)}%`}</span>`
    +`<button class="act sm" style="background:#a6f" ${qMaxed||!canAfford(qc.mats,qc.gold)?"disabled":""} onclick="upQuality(${ra})">升阶</button>`
    +`</div>`;
  h += `<div class="row" style="background:#1c2036;margin-left:14px">`
    +`<span class="info">⬆️ 装备升级：${uc?(upBlock?`❌ 下一档 Lv${uc.to} 需 ${wearWord}Lv≥${uc.to}（当前 ${curLv}），先提升等级`:`Lv${e.reqLv}→Lv${uc.to}档｜<b style="color:#f80">${(ur*100).toFixed(0)}%</b>｜${matStr(uc.mats)}＋${goldTxt(uc.gold)}💰`):`已达 Lv${EQ_MAX_LV} 满档`}</span>`
    +`<button class="act sm" style="background:#2a5" ${!uc||upBlock||!canAfford(uc.mats,uc.gold)?"disabled":""} onclick="upTier(${ra})">升级</button>`
    +`</div>`;
  const holes = e.holes||0;
  const pc = punchCost(e);
  h += `<div class="row" style="background:#241a33;margin-left:14px;flex-direction:column;align-items:stretch">`
    +`<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span class="info">💎 宝石孔 ${holes}/${EQ_HOLES_MAX}：</span>`;
  for (let i = 0; i < EQ_HOLES_MAX; i++) {
    const g = (e.gems||[])[i];
    if (i < holes) {
      if (g) h += `<span class="gemCell">${GEM_T[g.t].ic}${GEM_T[g.t].n}Lv${g.l}（+${g.t==="critDmg"?dpct(gemVal(g.t,g.l)):dnum(gemVal(g.t,g.l))}${g.t==="critDmg"?"%":""}） <button class="act sm" style="background:#e55;padding:0 4px" onclick="unsocketGem(${ra},${i})">✕</button></span>`;
      else {
        const owned = Object.keys(S.bag).filter((id)=>/^gem_/.test(id));
        h += `<span class="gemCell" style="border-style:dashed;color:#889">孔${i+1}空 <select onchange="if(this.value)socketGem(${ra},${i},this.value)"><option value="">选择宝石…</option>${owned.map((id)=>`<option value="${id}">${IT[id].ic}${IT[id].n}×${bagN(id)}</option>`).join("")}</select></span>`;
      }
    } else h += `<span class="gemCell" style="border-color:#333;color:#555">🔒未打孔</span>`;
  }
  if (holes < EQ_HOLES_MAX) h += `<button class="act sm" style="background:#a6f" onclick="punchEq(${ra})">🔨打孔（${matStr(pc.mats)}＋${goldTxt(pc.gold)}💰）</button>`;
  h += `</div></div>`;
  return h;
}
function batchPreview(pred) {
  let cnt = 0, gold = 0, maxTier = 0, legend = 0;
  const mats = {};
  bagEquips().forEach(({e})=>{
    if (e.lock) return;
    if (e.rare >= 3) { legend++; return; }
    if (pred(e)) { cnt++; gold += sellPriceEq(e); if (e.reqLv > maxTier) maxTier = e.reqLv; const {mat,n} = salvageGain(e); mats[mat] = (mats[mat]||0)+n; }
  });
  return { cnt, gold, maxTier, legend, mats };
}
function matsSummary(mats) { return Object.entries(mats).map(([k,v])=>`${IT[k].ic}${IT[k].n}×${v}`).join("＋") || "无"; }
function eqCraftUI() {
  const a = ACT.find((x)=>x.id===qSel);
  if (!a || !a.outEq) return "";
  const skillLv = lv(a.sk);
  const avail = LV_TIERS.filter((t)=>t <= Math.min(skillLv, CRAFT_TIER_CAP));
  if (!avail.length) return `<span class="info" style="color:#f66">${SKM[a.sk].n} Lv${skillLv} 不足以制造装备</span>`;
  const defTier = avail.includes(a.lv) ? a.lv : avail[avail.length-1];
  const slots = a.slots || SLOTS.map((s)=>s.id);
  return `<span class="info">档位</span> `
    +`<select id="eqTier">`+LV_TIERS.map((t)=>{
        const lock = t > Math.min(skillLv, CRAFT_TIER_CAP);
        return `<option value="${t}" ${t===defTier?"selected":""} ${lock?"disabled":""}>Lv${t}${t>CRAFT_TIER_CAP?"（仅无尽掉落）":lock?`（需Lv${t}🔒）`:(tierIdx(t)>0?`（材料×${1+tierIdx(t)*2}）`:"")}</option>`;
      }).join("")+`</select> `
    +`<span class="info">槽位</span> `
    +`<select id="eqSlot">${slots.map((s)=>`<option value="${s}">${EQIC[s]} ${SLOTS.find((x)=>x.id===s).n}</option>`).join("")}</select>`;
}
function cfgRow(label, key, lo, hi) {
  return `<div class="cfgRow"><span class="cName">${label}</span>`
    +`<input class="cIn" type="number" value="${cfg(key)}" min="${lo}" max="${hi}" onchange="setCfgNum('${key}', this.value, ${lo}, ${hi});">`
    +`<span class="cDesc">当前 ${cfg(key)}｜允许 ${lo}~${hi}</span></div>`;
}
function bagSearchHTML() {
  const q = bagSearch.trim().toLowerCase();
  if (!q) return "";
  let rows = "";
  for (const k in S.slotMap) {
    const v = S.slotMap[k];
    if (typeof v === "string") {
      if (IT[v] && (IT[v].n.toLowerCase().includes(q) || v.toLowerCase().includes(q))) {
        rows += `<div class="row srchRow"><span class="name">${IT[v].ic} ${IT[v].n} ×${bagN(v)}</span><span class="info">基准价${Math.floor(IT[v].val)}｜位于第${(+k.split("_")[0])+1}页</span><button class="act sm" onclick="gotoPage(${+k.split("_")[0]});selSlot='${k}';renderPanel()">跳转</button></div>`;
      }
    } else {
      if (v.n.toLowerCase().includes(q)) {
        /* 装备行：跳转 + 穿搭（直接穿给背包页当前选中的英雄） */
        const pg = +k.split("_")[0];
        const hi = eqHero | 0;
        const ok = canWearHero(v, hi);
        const hn = heroDef(hi).n;
        rows += `<div class="row srchRow"><span class="name r${v.rare}" title="${eqFullTitle(v)}">${EQIC[v.slot]||"⚔️"} ${eqName(v)}</span><span class="info">【${RARE_NAMES[v.rare]}·${nameBandName(v.reqLv)}·Lv${v.reqLv}档】${eqValStr(v)}｜位于第${pg+1}页${v.lock?"｜🔒已锁定":""}</span>`
          + `<span style="display:flex;gap:4px;flex-shrink:0">`
          + `<button class="act sm" onclick="gotoPage(${pg});selSlot='${k}';renderPanel()">跳转</button>`
          + `<button class="act sm" style="background:${ok?"#2a5":"#666"}" title="${ok?`穿给 ${hn}`:`${hn}条件不足：${wearTxtHero(v,hi)}`}" onclick="eqHero=${hi};equipIt(${v.uid})">穿搭</button>`
          + `</span></div>`;
      }
    }
  }
  return `<div id="bagSearchRes">${rows || `<div class="hint">🔍 未找到「${escHtml(bagSearch)}」相关物品</div>`}</div>`;
}
function escHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
}
function renderBagSearchRes() {
  const box = $("bagSearchRes"); if (!box) return;
  const tmp = document.createElement("div");
  tmp.innerHTML = bagSearchHTML();
  box.replaceWith(tmp.firstElementChild ? tmp.firstElementChild : tmp);
}

/* 右键菜单 */
function openEqMenu(key, ev) {
  const v = S.slotMap[key];
  if (!v || typeof v !== "object") return;
  ev.preventDefault(); ev.stopPropagation();
  const e = v; const ra = e.uid;
  const ef = enhFullCost(e);
  const qMaxed = e.rare >= maxRare();
  const qc = (!qMaxed && QUAL[e.rare]) ? QUAL[e.rare] : null;
  const uc = upgCfg(e);
  const pc = punchCost(e);
  const okWear = canWearHero(e, eqHero);
  let h = `<div style="padding:4px 6px;color:#ffd479;font-size:12px;font-weight:bold" class="r${e.rare}">${EQIC[e.slot]} ${eqNameFull(e)}</div>`
    +`<div style="padding:0 6px 4px;color:#889;font-size:10px">【${RARE_NAMES[e.rare]}·${nameBandName(e.reqLv)}·Lv${e.reqLv}档】${eqValStr(e)}</div>`
    +`<button onclick="hideEqMenu();doEnh(${ra});renderPanel()" ${e.plus>=ENH_MAX||!canAfford(ef.mats,ef.gold)?"disabled":""}>🔨 强化（${e.plus>=ENH_MAX?"已满":(enhRate(e)*100).toFixed(0)+"%｜"+goldTxt(ef.gold)+"💰"}）</button>`
    +`<button onclick="hideEqMenu();upQuality(${ra})" ${qMaxed||!qc||!canAfford(qc.mats,qc.gold)?"disabled":""}>🏆 升阶（${qMaxed?(e.rare>=RARE_NAMES.length-1?"最高":"转生解锁上限"):(qualRate(e.rare)*100).toFixed(0)+"%｜"+goldTxt(qc.gold)+"💰"}）</button>`
    +`<button onclick="hideEqMenu();upTier(${ra})" ${!uc||!canWearAt(e,uc.to)||!canAfford(uc.mats,uc.gold)?"disabled":""}>⬆️ 升级档位（${uc?(canWearAt(e,uc.to)?"→Lv"+uc.to+"｜"+(tierRate(e)*100).toFixed(0)+"%":"需"+(e.slot==="weapon"?"单项":"均")+"Lv"+uc.to+"🔒"):"已满档"}）</button>`
    +`<button onclick="hideEqMenu();punchEq(${ra})" ${(e.holes||0)>=EQ_HOLES_MAX||!canAfford(pc.mats,pc.gold)?"disabled":""}>🔨 打孔（${(e.holes||0)>=EQ_HOLES_MAX?"已满4孔":goldTxt(pc.gold)+"💰"}）</button>`
    +(okWear?`<button onclick="hideEqMenu();equipIt(${ra})">⚔️ 穿戴</button>`:`<button disabled>⚔️ 穿戴（${wearTxtHero(e, eqHero)}）</button>`)
    +`<div class="sep"></div>`
    +`<button onclick="hideEqMenu();selSlot='${key}';renderPanel()" style="color:#5c5;border-color:#5c5">🎯 自动锻造设置（在下方详情行）</button>`
    +`<button onclick="hideEqMenu();toggleEqLock(${ra})" style="${e.lock?"color:#e55;border-color:#e55":"color:#8af;border-color:#8af"}">${e.lock?"🔓 解锁（恢复可出售/分解）":"🔒 锁定（防止出售/分解）"}</button>`;
  const menu = $("eqMenu");
  menu.innerHTML = h;
  menu.style.display = "block";
  menu.style.left = "0px"; menu.style.top = "0px";
  const r = menu.getBoundingClientRect();
  let x = ev.clientX+4, y = ev.clientY+4;
  if (x + r.width > window.innerWidth-8) x = window.innerWidth-8-r.width;
  if (y + r.height > window.innerHeight-8) y = window.innerHeight-8-r.height;
  menu.style.left = Math.max(4,x)+"px"; menu.style.top = Math.max(4,y)+"px";
}
function hideEqMenu() { const m = $("eqMenu"); if (m) m.style.display = "none"; }
document.addEventListener("click", () => { hideEqMenu(); });
document.addEventListener("contextmenu", (ev) => {
  const m = $("eqMenu");
  if (m && !m.contains(ev.target) && m.style.display === "block" && !(ev.target.closest && ev.target.closest(".cell"))) hideEqMenu();
});

