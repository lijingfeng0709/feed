"use strict";
/* ============================================================
   ★ 模块 M：小队战斗引擎
   ------------------------------------------------------------
   龙崖式自动战斗：
     · 每名英雄独立行动条（敏捷/攻速决定出手频率）
     · 第 1 位站前排承伤（受击权重 ×2.2），后排输出更安全
     · 全队共享怒气，攒满自动释放职业奥义（团队配合爆发）
     · 祭司自动续航，坦克嘲讽拉仇恨，刺客无视闪避爆发
     · 主将倒地仍可由队友撑住；全员倒地才判定死亡
   ============================================================ */
let atkCd = 0, monCd = 0, monSkillCd = 0, lastFloorLog = 0, lastUltLog = 0, lastOhLog = 0;
const AB_MAX = 100;
const HERO_REVIVE = 14;          /* 倒地后自动复活秒数 */
const MON_SKILL_CD = 8;          /* 怪物群体技能的间隔 */
/* 2D 战场视觉事件桥：舞台模块未加载时静默跳过，绝不影响战斗数值与流程 */
const bfx = (k, v, i) => { if (typeof bsFx === "function") bsFx(k, v, i); };

/* ---------- 小工具 ---------- */
function teamList() { return activeTeam().filter((i) => heroHp(i) > 0); }
function isFront(i) { const t = activeTeam(); return t[0] === (i | 0); }
function heroAlive(i) { return heroHp(i) > 0 && (heroAt(i) || {}).deadT <= 0; }
function aliveCount() { return activeTeam().filter(heroAlive).length; }
function allDown() {
  const t = activeTeam();
  for (const i of t) if (heroHp(i) > 0) return false;
  return true;
}
function abSpeed(p) {
  const intv = Math.max(0.10, 1.5 / (1 + (p.aspd || 0) / 100));
  return (AB_MAX / intv) * (1 + (p.actSpd || 0) / 100);
}
function healHero(i, amt, silent, tgt) {
  const p = P(i); const h = heroAt(i);
  const before = heroHp(i);
  const real = Math.max(1, Math.floor(amt));
  setHeroHp(i, Math.min(p.maxHp, before + real));
  /* 治疗转盾：溢出部分按比例转为护盾 */
  if (p.healShield > 0 && h) h.sh = Math.min(p.maxHp * 0.5, (h.sh || 0) + real * p.healShield / 100);
  /* ★ 手套专属「溢出治疗转伤」：仅主动治疗与吸血路径传 tgt 时触发，
     每秒自然回血与自动药品不走本函数，挂机不白嫖输出 */
  const over = Math.max(0, before + real - p.maxHp);
  if (over > 0 && p.ohDmg > 0 && tgt && S.monHp > 0) overhealBurst(i, over, p, tgt);
  if (!silent) bfx("heal", real, i);
  return real;
}
/* 溢出治疗 → 额外伤害：不吃暴击/连击/溅射，单次不超过怪物最大血量 100% */
function overhealBurst(i, over, p, m) {
  const cap = Math.max(1, Math.floor((m.hp || 0) * 1.0));
  const bonus = Math.min(cap, Math.floor(over * p.ohDmg / 100));
  if (bonus <= 0) return 0;
  S.monHp -= bonus;
  bfx("ohBurst", bonus, i);
  if (Date.now() - lastOhLog > 2500) {
    lastOhLog = Date.now();
    log(`⚡ ${heroDef(i).n} 溢出治疗转伤！造成 ${dcomma(bonus)} 额外伤害（溢出 ${dcomma(over)} × ${p.ohDmg}%）`);
  }
  return bonus;
}
function addShield(i, amt) {
  const p = P(i); const h = heroAt(i); if (!h) return;
  h.sh = Math.min(p.maxHp * 0.6, (h.sh || 0) + Math.abs(amt));
}
function hurtHero(i, raw, elem) {
  const p = P(i); const h = heroAt(i); if (!h) return 0;
  let d = Math.max(1, raw);
  if (elem != null) d *= 1 - (p.allres || 0) / 100;
  d *= 1 - (p.red || 0) / 100;
  d *= 1 - (p.absorb || 0) / 100;
  if (h.sh > 0) { const use = Math.min(h.sh, d); h.sh -= use; d -= use; }
  if (d >= heroHp(i) && (p.undying || 0) > 0 && (h.undCd || 0) <= 0 && Math.random() * 100 < p.undying) {
    setHeroHp(i, 1); h.undCd = 30;
    log(`🕯️ ${heroDef(i).n} 濒死无敌触发！以 1 点生命撑住`);
    bfx("undying", 0, i);
    return 0;
  }
  setHeroHp(i, heroHp(i) - d);
  return d;
}
/* 怪物选目标：前排权重 ×2.2，嘲讽按比例加权 */
function pickTarget() {
  const team = activeTeam().filter((i) => heroHp(i) > 0);
  if (!team.length) return -1;
  let total = 0;
  const w = team.map((i) => {
    const p = P(i);
    const v = (isFront(i) ? 2.2 : 1) * (1 + (p.taunt || 0) / 100);
    total += v;
    return { i, v };
  });
  let r = Math.random() * total;
  for (const x of w) { r -= x.v; if (r <= 0) return x.i; }
  return w[w.length - 1].i;
}

/* ---------- 消耗品格子（只服务主将，保持原有节奏） ---------- */
function tickPots(dt) {
  const p = P(0);
  for (const slot of S.pots) {
    if (!slot || !slot.id) continue;
    const it = IT[slot.id]; if (!it) continue;
    let ok = false;
    if (slot.cond === "cd") { slot.t = (slot.t == null ? slot.val : slot.t)-dt; if (slot.t > 0) continue; slot.t = slot.val; ok = true; }
    else if (slot.cond === "mp") ok = S.mp < p.maxMp*(slot.val||30)/100;
    else ok = S.hp < p.maxHp*(slot.val||30)/100;
    if (!ok) continue;
    if (!bagN(slot.id)) continue;
    if (!take(slot.id, 1)) continue;
    let used = false;
    if (it.heal) { S.hp = Math.min(p.maxHp, S.hp+it.heal); used = true; }
    if (it.hpPct) { S.hp = Math.min(p.maxHp, S.hp+p.maxHp*it.hpPct); used = true; }
    if (it.mp) { S.mp = Math.min(p.maxMp, S.mp+it.mp); used = true; }
    if (XPIT[slot.id]) { S.xpMult = XPIT[slot.id].m; S.xpMin = XPIT[slot.id].mm; used = true; }
    if (POTBUFF[slot.id]) {
      const b = POTBUFF[slot.id];
      if (b.k === "hit") { S.buffHit = b.v; S.buffHitMin = b.mm; }
      else if (b.k === "inv") { S.buffInv = b.v; S.buffInvMin = b.mm; }
      else { S.buffCd = b.v; S.buffCdMin = b.mm; }
      used = true;
    }
    if (used) {
      log(`🧪 消耗品格子自动使用 ${it.n}`);
      if (it.heal || it.hpPct) bfx("heal", it.heal || Math.round(p.maxHp * it.hpPct), 0);
    }
  }
}

/* ---------- 主循环 ---------- */
function tickCombat(dt) {
  const cl = combatLane(); if (!cl) return;
  let q = cl.items[0];
  let m = curMon();
  const team = activeTeam();

  /* 血上限钳制 + 护盾 / 濒死冷却回充 */
  for (const i of team) {
    const p = P(i), h = heroAt(i); if (!h) continue;
    if (heroHp(i) > p.maxHp) setHeroHp(i, p.maxHp);
    if (h.undCd > 0) h.undCd = Math.max(0, h.undCd - dt);
    const maxSh = p.shield || 0;
    if (maxSh > 0 && (h.sh || 0) < maxSh) h.sh = Math.min(maxSh, (h.sh || 0) + maxSh * 0.12 * dt);
  }
  S.mp = Math.min(S.mp, P(0).maxMp);
  tickPots(dt);

  /* 主将复活（死亡惩罚流程） */
  if (S.deadUntil > 0) {
    if (isDead()) return;
    reviveNow();
    log(`✨ 复活完成！全队回满，继续战斗。`);
    bfx("revive", 0, 0);
  }

  /* 自动补给（主将） */
  const p0 = P(0);
  if (S.hp < p0.maxHp*S.autoHp/100 && bagN("bread")) { take("bread",1); S.hp = Math.min(p0.maxHp,S.hp+IT.bread.heal); return; }
  if (S.hp < p0.maxHp*S.autoHp/100 && bagN("cake")) { take("cake",1); S.hp = Math.min(p0.maxHp,S.hp+IT.cake.heal); return; }
  if (S.mp < p0.maxMp*S.autoMp/100 && bagN("coffee")) { take("coffee",1); S.mp = Math.min(p0.maxMp,S.mp+IT.coffee.mp); return; }
  else if (S.mp < p0.maxMp*S.autoMp/100 && bagN("tea")) { take("tea",1); S.mp = Math.min(p0.maxMp,S.mp+IT.tea.mp); return; }

  /* 队伍全灭 = 死亡（无尽不掉层，原地复活 / 普通 30 秒复活） */
  if (allDown()) {
    if (S.deadUntil > 0) return;
    S.deadUntil = simNow()+RESPAWN_TIME*1000; S.hp = 0; S.mp = 0;
    if (S.endless) {
      /* 死亡不再掉落层数，原地复活后继续挑战当前层 */
      S.floorStart = simNow();
      log(`💀 小队在无尽 ${S.floor} 层被 ${m.n} 全灭！${RESPAWN_TIME}秒后原地复活，层数保持不变（不掉层）`);
    } else { log(`💀 小队被 ${m.n} 全灭！${RESPAWN_TIME}秒后复活…`); }
    S.monHp = curMon().hp;
    bfx("heroDie", 0, 0);
    return;
  }

  /* 回血（全队） */
  for (const i of team) {
    const p = P(i);
    if (p.regen > 0 && heroHp(i) > 0) setHeroHp(i, Math.min(p.maxHp, heroHp(i) + p.maxHp*(p.regen/1000)*dt));
  }

  /* 无尽限时（超时不再掉层：原地重置本层挑战，楼层保持不变） */
  if (S.endless) {
    if (!S.floorStart) S.floorStart = simNow();
    if (simNow() - S.floorStart > FLOOR_LIMIT*1000) {
      /* 超时不再自动降 5 层：楼层保持不变，仅重置本层怪物与计时，原地重新挑战 */
      S.floorStart = simNow();
      S.monHp = endlessMon(S.floor).hp;
      for (const i of team) { const h = heroAt(i); if (h) h.ab = 0; }
      monCd = 1.0; monSkillCd = MON_SKILL_CD;
      log(`⏰ 限时失败！${FLOOR_LIMIT/60}分钟内未能击败第 ${S.floor} 层，楼层保持不变（不掉层），原地重新挑战本层`);
      return;
    }
  }

  /* ---- 英雄行动条推进 ---- */
  for (const i of team) {
    const h = heroAt(i); if (!h) continue;
    const p = P(i);
    if (heroHp(i) <= 0) {
      if (h.deadT <= 0) { h.deadT = HERO_REVIVE; }
      h.deadT = Math.max(0, h.deadT - dt);
      if (h.deadT <= 0) {
        setHeroHp(i, Math.max(1, Math.floor(p.maxHp*0.35)));
        h.ab = 0;
        log(`✨ ${heroDef(i).n} 重新站起（${hNum(Math.floor(p.maxHp*0.35))} HP）`);
        bfx("revive", 0, i);
      }
      continue;
    }
    h.deadT = 0;
    h.ab += abSpeed(p) * dt;
    let guard = 0;
    while (h.ab >= AB_MAX && guard++ < 8 && S.monHp > 0 && q) {
      h.ab -= AB_MAX;
      if (heroAct(i, p, m, q, cl)) {
        q = cl.items[0];
        m = curMon();
        if (!q) return;
        break;
      }
    }
    if (S.monHp <= 0 || !q) break;
  }

  /* ---- 怪物行动 ---- */
  monCd -= dt;
  if (monCd <= 0 && S.monHp > 0 && q) {
    monCd = 1.8;
    if (!(S.buffInvMin > 0)) {
      const ti = pickTarget();
      if (ti >= 0) {
        const tp = P(ti);
        if (Math.random() < hitRate(m.atk, tp.eva)) {
          const md = Math.max(1, Math.floor(m.atk*(1-dmgReduce(tp.def, m.atk))*(0.8+Math.random()*0.4)));
          const d = hurtHero(ti, md, null);
          if (d > 0) bfx("foeHit", d, ti);
          /* 反伤：按受击英雄自己的反伤属性弹回 */
          if (tp.thorns > 0 && S.monHp > 0) {
            const back = Math.max(1, Math.floor(md*(tp.thorns/100)));
            S.monHp -= back;
            bfx("thorns", back, ti);
            if (S.monHp <= 0) {
              killMon(m, q, cl);
              q = cl.items[0];
              m = curMon();
              if (!q) return;
            }
          }
        } else bfx("foeMiss", 0, ti);
      }
    }
  }

  /* ---- 怪物群体技能：推条 + 群伤（抗推条与全抗可减免） ---- */
  monSkillCd -= dt;
  if (monSkillCd <= 0 && S.monHp > 0 && !isDead()) {
    monSkillCd = MON_SKILL_CD;
    const alive = team.filter((i) => heroHp(i) > 0);
    if (alive.length) {
      let total = 0;
      for (const i of alive) {
        const p = P(i);
        const push = 18 * (1 - (p.resistPush || 0) / 100);
        const h = heroAt(i); if (h) h.ab = Math.max(0, h.ab - push);
        if (S.buffInvMin > 0) continue;
        const md = Math.max(1, Math.floor(m.atk * 0.62 * (1 - dmgReduce(p.def, m.atk)) * (0.85 + Math.random()*0.3)));
        const d = hurtHero(i, md, m.elem);
        total += d;
        if (d > 0) bfx("foeHit", d, i);
      }
      bfx("monSkill", total, 0);
      if (Date.now() - lastUltLog > 8000) {
        lastUltLog = Date.now();
        log(`💢 ${m.n} 施展「${ELEM_DEF[m.elem == null ? 0 : m.elem].n}煞震击」！全队受伤并被打退行动条`);
      }
    }
  }
}

/* ---------- 单名英雄的一次行动 ---------- */
function heroAct(i, p, m, q, cl) {
  const hd = heroDef(i);
  const h = heroAt(i);
  /* 驱散：概率清掉自身负面 */
  if (p.dispel > 0 && h && h.debuff && Math.random()*100 < p.dispel) { h.debuff = null; }
  const style = p.style;
  /* 祭司：每 2 次行动穿插一次团队治疗 */
  if (hd.id === "priest") {
    h.hc = (h.hc || 0) + 1;
    if (h.hc % 2 === 0) {
      const low = activeTeam().filter((x) => heroHp(x) > 0).sort((a, b) => (heroHp(a)/P(a).maxHp) - (heroHp(b)/P(b).maxHp))[0];
      if (low != null) {
        const heal = p.pow * 1.9 * (1 + p.healBoost/100) * (1 + p.mastery/200);
        const real = healHero(low, heal, false, m);
        addShield(low, real * 0.35);
        if (S.monHp <= 0) killMon(m, q, cl);   /* 溢出转伤可能直接击杀，避免漏结算 */
        return;
      }
    }
  }
  const myAcc = (style === "melee" ? p.acc : style === "ranged" ? p.rng : p.mag) * (1 + (p.hitPct || 0)/100);
  /* 怒气满：本次行动直接改为团队奥义（保证一定放得出来，不会被抢杀吞掉） */
  if (S.teamRage >= 100 && S.monHp > 0) { return castTeamUlt(m, q, cl); }
  const mEvRaw = style === "melee"
    ? (i === 0 && S.eq.weapon ? (S.eq.weapon.dmgT === "slash" ? m.evS : S.eq.weapon.dmgT === "blunt" ? m.evB : m.evT) : m.evT)
    : style === "ranged" ? m.evR : m.evM;
  const mEv = p.pierce > 0 ? Math.max(0, Math.floor(mEvRaw*(1-p.pierce/100))) : mEvRaw;
  const hitOk = (i === 0 && S.buffHitMin > 0) || (Math.random() < hitRate(myAcc, mEv));
  S.teamRage = Math.min(100, (S.teamRage || 0) + 3.0 * (1 + (p.rage || 0)/100));
  if (!hitOk) { bfx("heroMiss", 0, i); return; }

  /* 基础伤害 */
  let dmg = p.pow * (0.8 + Math.random()*0.4);
  if (style !== "magic") dmg *= 1 + (p.pdmg || 0)/100;
  dmg *= 1 + elemBonus(p, m.elem)/100;                              /* 元素增伤 */
  const res = Math.max(0, (m.res || 0) - (p.resPierce || 0));
  dmg *= 1 - Math.min(0.75, res/100);                               /* 怪物抗性 */
  let crit = false;
  const cdm = p.critDmg + (i === 0 && S.buffCdMin > 0 ? S.buffCd : 0);
  if (Math.random()*100 < p.crit) { dmg *= cdm/100; crit = true; }
  dmg = Math.max(1, Math.floor(dmg));

  /* 溅射：单体战按额外一段折算 */
  let extra = 0;
  if (p.splash > 0) extra += Math.floor(dmg * (p.splash/100) * 0.45);
  /* 连击 */
  if (p.combo > 0 && Math.random()*100 < p.combo) extra += Math.max(1, Math.floor(dmg*0.6));

  const total = dmg + extra;
  S.monHp -= total;
  bfx(crit ? "heroCrit" : "heroHit", total, i);
  if (crit && total > m.hp*0.5 && !S.endless) log(`💥 ${hd.n} 暴击！造成 ${dcomma(total)} 伤害（暴伤 ${dpct(cdm)}%）`);
  /* 吸血 */
  if (p.ls > 0) healHero(i, Math.max(1, Math.floor(p.maxHp*p.ls/100)), true, m);
  if (S.monHp <= 0) { killMon(m, q, cl); return true; }
  return false;
}

/* ---------- 团队奥义：全队合击 + 职业特效 ---------- */
function castTeamUlt(m, q, cl) {
  S.teamRage = 0;
  const team = activeTeam().filter((i) => heroHp(i) > 0);
  if (!team.length) return;
  let dmg = 0;
  const parts = [];
  for (const i of team) {
    const p = P(i), hd = heroDef(i);
    let mult = 3.6;
    if (hd.id === "mage") mult = 4.2;
    if (hd.id === "assassin") mult = 5.4;
    if (hd.id === "ranger") mult = 3.0;
    if (hd.id === "priest") mult = 2.0;
    if (hd.id === "sword") mult = 4.0;
    const one = p.pow * mult * (1 + elemBonus(p, m.elem)/100) * (1 + (p.pdmg||0)/200);
    dmg += one;
    parts.push(`${hd.ic}${hd.n}`);
    if (hd.id === "priest") {
      /* 圣光洗礼：全队治疗 + 护盾 */
      for (const x of activeTeam()) {
        if (heroHp(x) <= 0) continue;
        const real = healHero(x, p.pow * 3.2 * (1 + p.healBoost/100), true, m);
        addShield(x, real * 0.6);
      }
      bfx("ultHeal", p.pow * 3.2, i);
    }
  }
  const res = Math.max(0, (m.res || 0) - 20);
  dmg = Math.max(1, Math.floor(dmg * (1 - Math.min(0.6, res/100))));
  S.monHp -= dmg;
  bfx("ult", dmg, 0);
  if (Date.now() - lastUltLog > 2500) {
    lastUltLog = Date.now();
    log(`🔥 团队奥义发动！${parts.join("＋")} 合击造成 ${dcomma(dmg)} 伤害`);
  }
  if (S.monHp <= 0) { killMon(m, q, cl); return true; }
  return false;
}

/* ---------- 掉落 ---------- */
function dropRareMat(f) {
  const drops = [[60,"xianGu",0.08],[100,"xianYu",0.05],[200,"soul",0.03],[300,"shenShi",0.02]];
  for (const [min,id,ch] of drops) {
    if (f >= min && Math.random() < ch) { if (addIt(id,1)) log(`✨ 无尽第${f}层掉落稀有材料 ${IT[id].ic}${IT[id].n}×1！`); }
  }
  if (f >= 500 && Math.random() < 0.05) { if (addIt("punch",1)) log(`🔨 无尽第${f}层掉落打孔锥×1！`); }
  if (f >= 1000 && Math.random() < 0.04) {
    const t = ["atk","def","hp","critDmg"][Math.random()*4|0];
    const l = Math.min(GEM_DROP_CAP, 1+Math.floor((f-1000)/50));
    const id = `gem_${t}_${l}`;
    if (addIt(id,1)) log(`💎 无尽第${f}层掉落 ${IT[id].n}（+${gemVal(t,l)}${t==="critDmg"?"%":""}${l>=GEM_DROP_CAP?"｜掉落已封顶，更高只能合成":""}）！`);
  }
  const NM = [[1500,"xingSui",0.05],[1800,"yunTie",0.04],[2100,"longJin",0.03],[2500,"fengYu",0.025],[2900,"daoZe",0.02],[3300,"hunDunJing",0.015],[3600,"hunYuan",0.012]];
  for (const [min,id,ch] of NM) {
    if (f >= min && Math.random() < ch) { if (addIt(id,1)) log(`✨ 无尽第${f}层掉落 ${IT[id].ic}${IT[id].n}×1！（高级锻造材料）`); }
  }
  if (f >= 1500 && Math.random() < 0.04) {
    const g = f >= 3000 ? 4 : f >= 2500 ? 3 : f >= 2000 ? 2 : 1;
    const id = "xingHui"+g;
    if (addIt(id,1)) log(`💠 无尽第${f}层掉落 ${IT[id].ic}${IT[id].n}×1！（可兑换 ${dcomma(GOLD_REDEEM[id])}💰）`);
  }
  if (Math.random() < 0.05) { if (addIt("yaoDan",1)) log(`🧿 无尽第${f}层掉落妖丹×1！（内丹材料 +1经验）`); }
  if (f >= 1000 && Math.random() < 0.03) { if (addIt("diLingDan",1)) log(`💊 无尽第${f}层掉落地灵丹×1！（内丹材料 +10经验）`); }
  if (f >= 2500 && Math.random() < 0.02) { if (addIt("tianYuanDan",1)) log(`🏮 无尽第${f}层掉落天元丹×1！（内丹材料 +100经验）`); }
  if (f >= 300 && Math.random() < 0.10) { if (addIt("yuLing",1)) log(`🕊️ 无尽第${f}层掉落羽翎×1！（翅膀升阶材料）`); }
}
function dropZoneGem(i) {
  const z = Math.min(9, (i/10)|0);
  if (z < 5) return;
  if (Math.random() >= 0.05) return;
  const t = ["atk","def","hp","critDmg"][Math.random()*4|0];
  const l = Math.min(11, zoneGemLv(z) + (Math.random()*3|0));
  const id = `gem_${t}_${l}`;
  if (addIt(id,1)) log(`💎 ${ELE[z]}怪物掉落 ${IT[id].n}（+${gemVal(t,l)}${t==="critDmg"?"%":""}）！`);
}
function rollHighRare(i) {
  const r = Math.random();
  const p5 = i >= 88 ? (i-88)*0.0012 : 0;
  const p4 = i >= 68 ? (i-68)*0.0015 : 0;
  const p3 = i >= 50 ? Math.min(0.25,(i-50)*0.005) : 0;
  if (r < p5) return 5;
  if (r < p5+p4) return 4;
  if (r < p5+p4+p3) return 3;
  return 0;
}
function dropEq(m) {
  const fam = ["iron","steel","bow","staff","leather","robe"][Math.random()*6|0];
  const e = rollEq(fam, m.eqLv, null, m.rb);
  let rr = rollHighRare(m.i < 10000 ? m.i : 99);
  if (S.endless && S.floor >= 1500 && Math.random() < 0.02) {
    const fq = Math.min(RARE_NAMES.length-1, 6 + Math.floor((S.floor-1500)/400));
    const q = Math.min(fq, maxRare());
    if (q > rr) rr = q;
  }
  rr = Math.min(rr, maxRare());
  if (rr > e.rare) { e.rare = rr; refreshEqName(e); rollSpecials(e); }
  const hp = m.hp;
  if (S.endless) e.plus = Math.min(ENH_MAX, Math.floor(hp/8000*Math.random()));
  else e.plus = Math.min(ENH_DROP_CAP, Math.floor(hp/2500*Math.random()));
  addEq(e);
  if (e.rare >= 3) log(`🌟 掉落 ${RARE_NAMES[e.rare]}品质 ${eqName(e)}（+${e.plus}）！`);
}
function killMon(m, q, lane) {
  const p = P(0);
  /* 战利：金币与经验按主将战利属性放大 */
  const lk = 1 + (p.loot||0)/100;
  const xpG = Math.floor(m.xp*lk);
  S.gold += Math.floor(m.gold*lk);
  if (q && q.n > 0) q.n--;
  bfx("kill");
  const st = S.style;
  if (st === "melee") { addXp("acc", xpG*0.5); addXp("pow", xpG*0.5); }
  if (st === "ranged") { addXp("rng", xpG); addXp("acc", xpG*0.15); }
  if (st === "magic") { addXp("mag", xpG); addXp("acc", xpG*0.12); }
  ["def","hp","eva"].forEach((k)=>addXp(k, xpG*0.25));
  /* 副将经验：出战即可成长（主将另有技能经验，不重复吃英雄经验） */
  for (const i of activeTeam()) if (i > 0) addHeroXp(i, xpG * 0.85);
  if (Math.random() < m.drop) dropEq(m);
  if (!S.endless && Math.random() < 0.05) {
    const n = m.i >= 90 ? 3 : 1;
    if (addIt("yaoDan", n)) log(`🧿 ${m.n} 掉落妖丹×${n}（内丹材料 +${n}经验）`);
  }
  const finishQ = () => {
    if (q && q.n <= 0 && lane && Array.isArray(lane.items)) {
      const idx = lane.items.indexOf(q);
      if (idx >= 0) lane.items.splice(idx, 1);
    }
  };
  if (S.endless) {
    dropRareMat(S.floor);
    S.floorKills[S.floor] = (S.floorKills[S.floor]||0)+1;
    if (S.floor > (S.lifeBest||0)) S.lifeBest = S.floor;
    S.floorStart = simNow();
    const nextF = S.floor + 1;                       /* 通关即解锁下一层（与是否自动前进无关） */
    if (nextF > (S.bestFloor||0)) {
      S.bestFloor = nextF;
      if (S.bestFloor%100 === 0) log(`🌌 无尽模式：解锁第 ${S.bestFloor} 层！`);
    }
    if (S.autoNext !== false) {
      S.floor = nextF;
    } else {
      if (Date.now()-lastFloorLog > 3000) { log(`🌌 第 ${S.floor} 层通关（累计 ${S.floorKills[S.floor]} 次），停留本层｜已解锁至第 ${S.bestFloor} 层`); lastFloorLog = Date.now(); }
    }
    S.monHp = endlessMon(S.floor).hp;
    for (const i of activeTeam()) { const h = heroAt(i); if (h) h.ab = Math.min(h.ab, 40); }
    finishQ();
    return;
  }
  dropZoneGem(m.i);
  S.kills[m.i+"-"+m.lv] = (S.kills[m.i+"-"+m.lv]||0)+1;
  S.monHp = mon(S.monI, S.monLv).hp;
  finishQ();
}
