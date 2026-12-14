"use strict";
/* ============================================================
   ★ 模块 S：2D 战斗舞台（Canvas 横版自动对战）
   ------------------------------------------------------------
   设计原则：与逻辑层完全解耦。
     · 逻辑层（12-combat.js，1 秒定时器）只调用 bsFx() 推视觉事件；
     · 本模块用 requestAnimationFrame 以 60fps 独立绘制；
     · 无论游戏加速到多少倍，画面都只按真实时间推进，不会因为
       simCore 一帧跑 N 次而上百次重绘。
   所有角色/场景均由代码程序化绘制，零图片素材，file:// 可离线运行。
   ============================================================ */

const BS = {
  cv: null, cx: null,
  W: 0, H: 0, dpr: 1, gy: 0,          /* gy = 地平线 y */
  ready: false, on: false, raf: 0,
  last: 0, t: 0, errs: 0,

  /* 角色动画状态 */
  party: [],                            /* 出战小队（前排 → 后排），由 bsSync 维护 */
  pState: {},                           /* 按英雄 id 保存的动画状态，换人不丢 */
  frontX: 0,                            /* 前排英雄的屏幕 x（伤害数字/飞行物起点） */
  foe:  { atk: 0, hurt: 0, lunge: 0, kind: "beast", dead: 0, born: 1, rot: 0 },

  /* 血条：S=当前平滑值；G=掉血残影（缓慢跟随） */
  hpS: [], mpS: 1, foeHpS: 1, foeHpG: 1, rageS: 0,

  /* 镜头 */
  shake: 0, flash: 0,

  /* 特效池 */
  nums: [], parts: [], beams: [],

  /* 事件累加器：由 bsFx 写入，渲染帧统一消费 */
  pend: { hDmg: {}, hCrit: {}, hMiss: {}, fDmg: {}, fMiss: {}, heal: {}, ult: 0, dies: {}, revives: {}, kills: 0 },

  /* 场景 */
  key: "", keyLock: 0, mCache: null, zone: 0, kills: 0,
  stars: [], dust: []
};

/* ---------- 数值小工具 ---------- */
const bsClamp = (v, a, b) => v < a ? a : v > b ? b : v;
const bsLerp = (a, b, t) => a + (b - a) * t;
function bsHex(h) {
  h = String(h).replace("#", "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
}
function bsMix(c1, c2, t) {
  const a = bsHex(c1), b = bsHex(c2);
  t = bsClamp(t, 0, 1);
  return `rgb(${(a[0] + (b[0] - a[0]) * t) | 0},${(a[1] + (b[1] - a[1]) * t) | 0},${(a[2] + (b[2] - a[2]) * t) | 0})`;
}
function bsRgba(c, al) {
  const a = bsHex(c);
  return `rgba(${a[0]},${a[1]},${a[2]},${al})`;
}
function bsNum(n) {
  n = Math.round(+n || 0);
  if (n >= 1e12) return (n / 1e12).toFixed(2) + "兆";
  if (n >= 1e8) return (n / 1e8).toFixed(2) + "亿";
  if (n >= 1e4) return (n / 1e4).toFixed(1) + "万";
  return String(n);
}
function bsTrim(s, n) {
  s = String(s || "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
/* 角色统一缩放：按画面高度驱动，保证不同尺寸下人物占比稳定（基准身高 74px） */
function bsActorScale() {
  return bsClamp((BS.H * 0.36) / 74, 0.8, 2.1);
}

/* ---------- 十境界配色：天空两端 + 主光色（中段色需足够饱和，才能一眼看出境界差异） ---------- */
const BS_ZONE = [
  ["#07130c", "#1b5535", "#6fe3a8"],
  ["#181206", "#5a4718", "#e3c470"],
  ["#1a1504", "#5e4a10", "#ffd85e"],
  ["#130a1a", "#4a1f70", "#c08fff"],
  ["#04161a", "#0f5566", "#6fe3e3"],
  ["#07122a", "#1b3f82", "#7fb0ff"],
  ["#0d0820", "#38226e", "#9f8fff"],
  ["#1a0410", "#5e1a46", "#ff8fd0"],
  ["#1a0505", "#5e1c1c", "#ff7a6f"],
  ["#141005", "#5e4a1c", "#fff2b0"]
];

/* ---------- emoji → 体型 ---------- */
const BS_KIND = {
  beast: "🐗🐺🐻🦊🐯🐕🐈🐹🐖🐄🐏🐐🐎🦌🐆🐅🐘🐿🦮",
  serpent: "🐍🦎🐛🦂🕷🪱🐙🦑",
  flyer: "🦇🦅🦋🦉🐦🕊🐝🦟🐞",
  humanoid: "💀☠🧟👻👹👺😈🎭🧘🧓👑🧙🧝🐷",
  colossus: "🗿🐢🦏🦕🦖🐲🐉🦍🐒🐵",
  aquatic: "🐟🦈🐋🐸",
  elemental: "🌀☁🌊🔥⚡💧❄🌪🌑⭐🌠💫🕯⚔🗡🏛☯🩸🦴👁🐅"
};
function bsKindOf(ic) {
  if (!ic) return "beast";
  const s = String(ic).replace(/\uFE0F/g, "");
  const ch = Array.from(s)[0] || "";
  for (const k in BS_KIND) if (BS_KIND[k].indexOf(ch) >= 0) return k;
  return "beast";
}

/* ---------- 初始化 / 尺寸 / 显隐 ---------- */
function bsInit() {
  if (BS.ready) return;
  const cv = document.getElementById("battleCv");
  if (!cv || typeof cv.getContext !== "function") return;
  BS.cv = cv;
  BS.cx = cv.getContext("2d");
  if (!BS.cx) return;
  BS.ready = true;
  bsResize();
  window.addEventListener("resize", bsResize);
  BS.last = performance.now();
  BS.raf = requestAnimationFrame(bsFrame);
}
function bsResize() {
  if (!BS.cv || !BS.cx) return;
  const stage = BS.cv.parentElement;
  if (!stage) return;
  const w = Math.max(240, Math.round(stage.clientWidth || 320));
  const h = Math.max(120, Math.round(stage.clientHeight || 220));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  BS.W = w; BS.H = h; BS.dpr = dpr;
  BS.cv.width = Math.round(w * dpr);
  BS.cv.height = Math.round(h * dpr);
  BS.cv.style.width = w + "px";
  BS.cv.style.height = h + "px";
  BS.cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  BS.gy = Math.round(h * 0.775);
  bsSeed();
}
function bsSeed() {
  const W = BS.W || 800, H = BS.H || 220;
  BS.stars = Array.from({ length: 44 }, () => ({
    x: Math.random() * W, y: Math.random() * H * 0.64,
    r: 0.6 + Math.random() * 1.4, a: 0.22 + Math.random() * 0.58,
    sp: 0.4 + Math.random() * 1.6, ph: Math.random() * 7
  }));
  BS.dust = Array.from({ length: 16 }, () => ({
    x: Math.random() * W, y: H * 0.62 + Math.random() * H * 0.38,
    r: 0.7 + Math.random() * 1.7, a: 0.08 + Math.random() * 0.22,
    sp: 5 + Math.random() * 14
  }));
}
function bsShow(on) {
  on = !!on;
  if (BS.on === on && BS.ready) return;
  BS.on = on;
  const st = document.getElementById("battleStage");
  if (st) st.style.display = on ? "block" : "none";
  if (document.body) document.body.classList.toggle("battle-on", on);
  if (on) {
    if (!BS.ready) bsInit();
    /* 从隐藏切到可见后尺寸才有效，下一帧补量一次 */
    requestAnimationFrame(() => { try { bsResize(); } catch (e) { } });
  }
}

/* ---------- 逻辑层 → 视觉层的事件入口 ---------- */
function bsFx(kind, val, hi) {
  const p = BS.pend;
  const i = (hi | 0) || 0;
  switch (kind) {
    case "heroHit": p.hDmg[i] = (p.hDmg[i] || 0) + (+val || 0); break;
    case "heroCrit": p.hDmg[i] = (p.hDmg[i] || 0) + (+val || 0); p.hCrit[i] = true; break;
    case "heroMiss": p.hMiss[i] = (p.hMiss[i] || 0) + 1; break;
    case "thorns": p.hDmg[i] = (p.hDmg[i] || 0) + (+val || 0); p.hCrit[i] = true; break;
    case "foeHit": p.fDmg[i] = (p.fDmg[i] || 0) + (+val || 0); break;
    case "foeMiss": p.fMiss[i] = (p.fMiss[i] || 0) + 1; break;
    case "kill": p.kills++; break;
    case "ult": p.ult += (+val || 0); break;
    case "ultHeal": p.heal[i] = (p.heal[i] || 0) + (+val || 0); break;
    case "monSkill": p.monSkill = 1; break;
    case "heroDie": p.dies[i] = (p.dies[i] || 0) + 1; p.wipe = 1; break;
    case "revive": p.revives[i] = (p.revives[i] || 0) + 1; break;
    case "heal": p.heal[i] = (p.heal[i] || 0) + (+val || 0); break;
    case "undying": p.undying = 1; break;
  }
}

/* ---------- 场景同步（从 S 读状态） ---------- */
function bsSync() {
  if (typeof S === "undefined" || !S) return;
  const mk = S.endless ? ("E" + S.floor) : ("N" + S.monI + "/" + S.monLv);
  if (BS.keyLock <= 0 && mk !== BS.key) {
    BS.key = mk;
    let m = null;
    try { m = curMon(); } catch (e) { m = null; }
    BS.mCache = m;
    BS.foe.kind = bsKindOf(m && m.ic);
    BS.foe.born = 0;
    BS.foe.dead = 0;
    BS.foe.hurt = 0;
    BS.foe.rot = 0;
    BS.foe.lunge = 0;
    BS.foeHpS = 1;
    BS.foeHpG = 1;
  }
  BS.zone = S.endless
    ? Math.min(9, (((S.floor - 1) % 100) / 10) | 0)
    : Math.min(9, (S.monI / 10) | 0);
  /* 小队：位置 / 造型 / 缩放（前排最大最靠前） */
  let team = [];
  try { team = activeTeam(); } catch (e) { team = [0]; }
  const POS = [[0.345, 0, 1.02], [0.185, -10, 0.80], [0.272, -18, 0.76]];
  BS.party = team.slice(0, 3).map((idx, slot) => {
    const pos = POS[slot] || POS[2];
    let hd = null, p = null;
    try { hd = heroDef(idx); p = P(idx); } catch (e) { hd = { style: "melee", ic: "🗡️", n: "?", color: "#8fb4ff", id: "sword" }; }
    const st = BS.pState[idx] || (BS.pState[idx] = { atk: 0, hurt: 0, lunge: 0, dead: 0 });
    return {
      idx, slot, hd, p, st,
      x: pos[0], y: pos[1], scale: pos[2],
      front: slot === 0
    };
  });
}

/* ---------- 每帧更新 ---------- */
function bsStep(now) {
  let dt = (now - BS.last) / 1000;
  BS.last = now;
  if (!isFinite(dt) || dt < 0) dt = 0;
  dt = Math.min(dt, 0.05);           /* 切标签页回来不跳帧 */
  BS.t += dt;

  bsSync();
  if (typeof S === "undefined" || !S) return;

  const f = BS.foe, p = BS.pend;
  const W = BS.W, gy = BS.gy;
  BS.frontX = W * 0.345;

  if (BS.keyLock > 0) BS.keyLock = Math.max(0, BS.keyLock - dt);

  /* ---- 血量目标值 ---- */
  const foeMax = Math.max(1, BS.mCache ? BS.mCache.hp : 1);
  /* 击杀瞬间逻辑层已把 monHp 换成新怪，锁定期内强制清空以播完倒地动画 */
  const foeT = BS.keyLock > 0 ? 0 : bsClamp((+S.monHp || 0) / foeMax, 0, 1);

  if (!Array.isArray(BS.hpS)) BS.hpS = [];
  for (let k = 0; k < BS.party.length; k++) {
    const hp = Math.max(1, BS.party[k].p.maxHp || 1);
    const t = bsClamp((+heroHp(BS.party[k].idx) || 0) / hp, 0, 1);
    BS.hpS[k] = BS.hpS[k] == null ? t : bsLerp(BS.hpS[k], t, Math.min(1, dt * 14));
    BS.hpS[k + 8] = BS.hpS[k + 8] == null ? t : (BS.hpS[k + 8] > BS.hpS[k] ? bsLerp(BS.hpS[k + 8], BS.hpS[k], Math.min(1, dt * 3.2)) : BS.hpS[k]);
  }
  BS.mpS = bsLerp(BS.mpS, bsClamp((+S.mp || 0) / Math.max(1, P(0).maxMp), 0, 1), Math.min(1, dt * 10));
  BS.foeHpS = bsLerp(BS.foeHpS, foeT, Math.min(1, dt * 16));
  BS.foeHpG = BS.foeHpG > BS.foeHpS ? bsLerp(BS.foeHpG, BS.foeHpS, Math.min(1, dt * 3.2)) : BS.foeHpS;
  BS.rageS = bsLerp(BS.rageS, bsClamp((+S.teamRage || 0) / 100, 0, 1), Math.min(1, dt * 8));

  /* ---- 消费事件累加器 ---- */
  const each = (obj, fn) => { for (const k in obj) { if (obj[k]) fn(+k, obj[k]); } };
  each(p.hDmg, (i, v) => {
    const st = (BS.party.find((x) => x.idx === i) || {}).st;
    if (st) st.atk = 1;
    bsHitFx("hero", v, !!p.hCrit[i], i);
    p.hCrit[i] = false;
  });
  each(p.hMiss, (i) => { const x = BS.party.find((q) => q.idx === i); if (x) x.st.atk = 1; bsMissFx("hero", i); });
  each(p.fDmg, (i, v) => {
    const x = BS.party.find((q) => q.idx === i);
    if (x) { x.st.atk = 1; x.st.hurt = 1; }
    bsHitFx("foe", v, false, i);
    BS.shake = Math.min(9, BS.shake + 3.5);
  });
  each(p.fMiss, (i) => { const x = BS.party.find((q) => q.idx === i); if (x) { x.st.atk = 1; } bsMissFx("foe", i); });
  each(p.heal, (i, v) => { bsText("hero", "+" + bsNum(v), "#6fe3a8", 13, false, i); });
  each(p.revives, (i) => {
    BS.flash = 0.3;
    const x = BS.party.find((q) => q.idx === i);
    if (x) bsBurst(heroScreenX(x), gy - 44, 20, "#7dffc0", 160, 0.6);
  });
  each(p.dies, (i) => {
    const x = BS.party.find((q) => q.idx === i); if (!x) return;
    x.st.hurt = 1;
    BS.shake = 12;
    bsBurst(heroScreenX(x), gy - 40, 20, "#ff6b6b", 170, 0.7);
  });
  if (p.wipe) { BS.flash = 0.65; p.wipe = 0; }
  if (p.ult) { bsUltFx(p.ult); p.ult = 0; }
  if (p.monSkill) { bsMonSkillFx(); p.monSkill = 0; }
  if (p.undying) { BS.flash = 0.25; p.undying = 0; }
  for (const k in p.hDmg) delete p.hDmg[k];
  for (const k in p.hMiss) delete p.hMiss[k];
  for (const k in p.fDmg) delete p.fDmg[k];
  for (const k in p.fMiss) delete p.fMiss[k];
  for (const k in p.heal) delete p.heal[k];
  for (const k in p.revives) delete p.revives[k];
  for (const k in p.dies) delete p.dies[k];
  if (p.kills > 0) {
    f.dead = 1;
    BS.keyLock = 0.55;               /* 锁住换怪，让倒地动画播完 */
    BS.kills += p.kills;
    bsKillFx();
    p.kills = 0;
  }

  /* ---- 动画衰减 ---- */
  for (const hp of BS.party) {
    const s = hp.st;
    s.atk = Math.max(0, s.atk - dt / 0.30);
    s.hurt = Math.max(0, s.hurt - dt / 0.22);
    s.lunge = s.atk > 0 ? Math.sin((1 - s.atk) * Math.PI) * 24 : bsLerp(s.lunge, 0, Math.min(1, dt * 10));
    s.dead = bsLerp(s.dead, heroHp(hp.idx) <= 0 ? 1 : 0, Math.min(1, dt * 6));
  }
  f.atk = Math.max(0, f.atk - dt / 0.34);
  f.hurt = Math.max(0, f.hurt - dt / 0.22);
  f.lunge = f.atk > 0 ? Math.sin((1 - f.atk) * Math.PI) * 18 : bsLerp(f.lunge, 0, Math.min(1, dt * 10));
  f.born = Math.min(1, f.born + dt / 0.35);
  f.dead = Math.max(0, f.dead - dt / 0.7);
  f.rot = f.dead > 0 ? -(1 - f.dead) * Math.PI * 0.62 : 0;
  BS.shake = Math.max(0, BS.shake - dt * 26);
  BS.flash = Math.max(0, BS.flash - dt * 2.2);

  /* ---- 特效推进 ---- */
  for (let i = BS.nums.length - 1; i >= 0; i--) {
    const n = BS.nums[i];
    n.life -= dt;
    n.y += n.vy * dt;
    n.x += n.drift * dt;
    n.vy += 34 * dt;
    if (n.life <= 0) BS.nums.splice(i, 1);
  }
  for (let i = BS.parts.length - 1; i >= 0; i--) {
    const q = BS.parts[i];
    q.life -= dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.vy += 210 * dt;
    q.vx *= 0.985;
    if (q.life <= 0) BS.parts.splice(i, 1);
  }
  for (let i = BS.beams.length - 1; i >= 0; i--) {
    const b = BS.beams[i];
    b.t += dt;
    if (b.t >= b.dur) BS.beams.splice(i, 1);
  }
  for (const d of BS.dust) {
    d.y -= d.sp * dt;
    if (d.y < gy - 8) { d.y = BS.H; d.x = Math.random() * W; }
  }

  bsDraw();
}

/* ---------- 特效产生 ---------- */
function partyBy(i) {
  const idx = (i | 0) || 0;
  for (const x of BS.party) if (x.idx === idx) return x;
  return BS.party[0] || null;
}
/* 英雄在屏幕上的实际 x（含前冲位移） */
function heroScreenX(x) {
  x = x || BS.party[0];
  if (!x) return (BS.W || 800) * 0.345;
  return (BS.W || 800) * x.x + (x.st ? x.st.lunge * x.scale : 0);
}
function bsText(target, txt, col, size, crit, hi) {
  const W = BS.W, gy = BS.gy;
  let bx, by;
  if (target === "hero") {
    const x = partyBy(hi);
    bx = x ? heroScreenX(x) : W * 0.345;
    by = gy - (x ? 66 * x.scale : 66);
  } else { bx = W * 0.73; by = gy - 64; }
  BS.nums.push({
    x: bx + (Math.random() * 22 - 11),
    y: by - Math.random() * 10,
    vy: -48, life: crit ? 1.15 : 0.88, max: crit ? 1.15 : 0.88,
    txt: String(txt), col: col || "#fff2b0",
    size: size || 14, crit: !!crit, drift: (Math.random() * 2 - 1) * 15
  });
  if (BS.nums.length > 26) BS.nums.splice(0, BS.nums.length - 26);
}
function bsBurst(x, y, n, col, spd, life) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.2832, v = spd * (0.35 + Math.random());
    BS.parts.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 18,
      life, max: life, col, r: 1 + Math.random() * 2.2
    });
  }
  if (BS.parts.length > 180) BS.parts.splice(0, BS.parts.length - 180);
}
function bsHitFx(side, dmg, crit, hi) {
  const W = BS.W, gy = BS.gy;
  if (side === "hero") {
    const x = partyBy(hi);
    const st = x ? ((x.p && x.p.style) || x.hd.style) : "melee";
    if (st === "ranged" || st === "magic") {
      BS.beams.push({
        kind: st === "ranged" ? "arrow" : "orb",
        x: heroScreenX(x) + 18, y: gy - 46, tx: W * 0.73 - 10, ty: gy - 40,
        t: 0, dur: st === "ranged" ? 0.13 : 0.15
      });
    }
    bsText("foe", bsNum(dmg), crit ? "#ffd84a" : "#fff2b0", crit ? 22 : 15, crit);
    if (crit) {
      BS.shake = Math.min(11, BS.shake + 6);
      bsBurst(W * 0.73, gy - 42, 14, "#ffd84a", 190, 0.5);
    } else {
      bsBurst(W * 0.73, gy - 42, 5, "#fff2b0", 105, 0.28);
    }
  } else {
    const x = partyBy(hi);
    bsText("hero", "-" + bsNum(dmg), "#ff6b6b", 14, false, hi);
    bsBurst(heroScreenX(x), gy - 42, 6, "#ff6b6b", 100, 0.3);
  }
}
function bsMissFx(side, hi) {
  const gy = BS.gy;
  bsText(side === "hero" ? "foe" : "hero", "MISS", "#8fa4b8", 13, false, hi);
  bsBurst(side === "hero" ? (BS.W * 0.73) : heroScreenX(partyBy(hi)), gy - 44, 4, "#8fa4b8", 80, 0.24);
}
function bsKillFx() {
  const W = BS.W, gy = BS.gy;
  const zc = (BS_ZONE[BS.zone] || BS_ZONE[0])[2];
  bsBurst(W * 0.73, gy - 42, 28, "#ffd479", 205, 0.72);
  bsBurst(W * 0.73, gy - 42, 16, zc, 140, 0.55);
  BS.shake = Math.min(10, BS.shake + 5);
}
/* 团队奥义：全队合击，金色冲击波 */
function bsUltFx(dmg) {
  const W = BS.W, gy = BS.gy;
  BS.flash = 0.42;
  BS.shake = Math.min(14, BS.shake + 9);
  bsText("foe", bsNum(dmg), "#ffd84a", 26, true);
  bsBurst(W * 0.73, gy - 44, 34, "#ffd84a", 240, 0.8);
  bsBurst(W * 0.73, gy - 44, 20, "#fff2b0", 170, 0.6);
  for (const x of BS.party) bsBurst(heroScreenX(x), gy - 46, 8, "#ffd84a", 150, 0.5);
}
/* 怪物群伤：红环扫过全队 */
function bsMonSkillFx() {
  const W = BS.W, gy = BS.gy;
  BS.shake = Math.min(13, BS.shake + 7);
  for (const x of BS.party) bsBurst(heroScreenX(x), gy - 30, 10, "#ff5b5b", 130, 0.45);
  BS.beams.push({ kind: "wave", x: W * 0.73, y: gy - 30, tx: W * 0.2, ty: gy - 30, t: 0, dur: 0.5 });
}

/* ============================================================
   绘制
   ============================================================ */
function bsFrame(now) {
  BS.raf = requestAnimationFrame(bsFrame);
  if (!BS.on || !BS.ready) { BS.last = now; return; }
  /* 移动端限到约 30fps：省电、降发热，视觉上几乎无差别 */
  if (typeof IS_MOBILE !== "undefined" && IS_MOBILE && now - BS.last < 30) return;
  try {
    bsStep(now);
  } catch (e) {
    BS.errs++;
    if (BS.errs <= 3) { try { console.warn("[battle2d]", e); } catch (_) { } }
  }
}

function bsDraw() {
  const cx = BS.cx, W = BS.W, H = BS.H;
  if (!cx) return;
  cx.setTransform(BS.dpr, 0, 0, BS.dpr, 0, 0);
  cx.clearRect(0, 0, W, H);

  cx.save();
  if (BS.shake > 0.2) {
    cx.translate((Math.random() * 2 - 1) * BS.shake, (Math.random() * 2 - 1) * BS.shake);
  }
  bsDrawBg(cx, W, H);
  bsDrawMid(cx, W, H);
  bsDrawGround(cx, W, H);
  bsBeams(cx);
  bsDrawFoe(cx, W, H);
  bsDrawParty(cx, W);
  bsParts(cx);
  cx.restore();

  bsNums(cx);
  bsHud(cx, W, H);

  if (BS.flash > 0.01) {
    cx.fillStyle = `rgba(255,240,200,${Math.min(0.55, BS.flash * 0.5)})`;
    cx.fillRect(0, 0, W, H);
  }
}

/* ---------- 背景 ---------- */
function bsDrawBg(cx, W, H) {
  const z = BS_ZONE[BS.zone] || BS_ZONE[0];
  const g = cx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, z[0]);
  g.addColorStop(0.70, z[1]);
  g.addColorStop(1, "#05070f");
  cx.fillStyle = g;
  cx.fillRect(0, 0, W, H);

  for (const s of BS.stars) {
    const tw = 0.5 + 0.5 * Math.sin(BS.t * s.sp + s.ph);
    cx.globalAlpha = s.a * tw;
    cx.fillStyle = z[2];
    cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 6.2832); cx.fill();
  }
  cx.globalAlpha = 1;

  bsRidge(cx, W, H, H * 0.70, 9, bsMix(z[1], "#000000", 0.28), 0.055, 1.7);
  bsRidge(cx, W, H, H * 0.76, 6, bsMix(z[1], "#000000", 0.48), 0.10, 4.1);

  const rg = cx.createRadialGradient(W * 0.5, H * 0.52, 0, W * 0.5, H * 0.52, Math.max(W * 0.42, 160));
  rg.addColorStop(0, bsRgba(z[2], 0.10));
  rg.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = rg;
  cx.fillRect(0, 0, W, H);
}
function bsRidge(cx, W, H, baseY, amp, col, spd, seed) {
  cx.beginPath();
  cx.moveTo(0, baseY);
  for (let x = 0; x <= W + 8; x += 8) {
    const k = x / Math.max(1, W);
    const y = baseY
      - Math.sin(k * 6.2832 * 1.3 + BS.t * spd + seed) * amp * 0.7
      - Math.sin(k * 6.2832 * 3.1 + BS.t * spd * 1.7 + seed * 2) * amp * 0.3;
    cx.lineTo(x, y);
  }
  cx.lineTo(W + 8, H);
  cx.lineTo(0, H);
  cx.closePath();
  cx.fillStyle = col;
  cx.fill();
}

/* ---------- 中景：石柱剪影 + 地平线雾带（填补地平线以上的空白） ---------- */
function bsDrawMid(cx, W, H) {
  const z = BS_ZONE[BS.zone] || BS_ZONE[0];
  const gy = BS.gy;
  const far = bsMix(z[1], "#000000", 0.52);
  const near = bsMix(z[1], "#000000", 0.70);

  const pillars = [
    [0.085, 0.21, 30, far], [0.435, 0.14, 38, far],
    [0.605, 0.18, 34, far], [0.905, 0.24, 26, near],
    [0.345, 0.10, 22, near], [0.775, 0.11, 20, near]
  ];
  for (const P of pillars) {
    const x = W * P[0], h = H * P[1], w = P[2];
    cx.beginPath();
    cx.moveTo(x - w * 0.55, gy - 4);
    cx.lineTo(x - w * 0.34, gy - 4 - h * 0.72);
    cx.lineTo(x - w * 0.10, gy - 4 - h);
    cx.lineTo(x + w * 0.24, gy - 4 - h * 0.86);
    cx.lineTo(x + w * 0.56, gy - 4);
    cx.closePath();
    cx.fillStyle = P[3];
    cx.fill();
    cx.strokeStyle = bsRgba(z[2], 0.15);
    cx.lineWidth = 1.4;
    cx.beginPath();
    cx.moveTo(x - w * 0.10, gy - 4 - h);
    cx.lineTo(x + w * 0.24, gy - 4 - h * 0.86);
    cx.stroke();
  }

  /* 地平线雾带，拉开纵深 */
  const fg = cx.createLinearGradient(0, gy - H * 0.20, 0, gy);
  fg.addColorStop(0, "rgba(0,0,0,0)");
  fg.addColorStop(1, bsRgba(z[2], 0.10));
  cx.fillStyle = fg;
  cx.fillRect(0, gy - H * 0.20, W, H * 0.20);
}

/* ---------- 地面 ---------- */
function bsDrawGround(cx, W, H) {
  const z = BS_ZONE[BS.zone] || BS_ZONE[0];
  const gy = BS.gy;
  const g = cx.createLinearGradient(0, gy - 6, 0, H);
  g.addColorStop(0, bsRgba(z[2], 0.16));
  g.addColorStop(0.22, "rgba(10,12,22,0.94)");
  g.addColorStop(1, "#04060c");
  cx.fillStyle = g;
  cx.fillRect(0, gy - 6, W, H - gy + 6);

  cx.strokeStyle = bsRgba(z[2], 0.5);
  cx.lineWidth = 1.4;
  cx.beginPath(); cx.moveTo(0, gy - 6); cx.lineTo(W, gy - 6); cx.stroke();

  for (const d of BS.dust) {
    cx.globalAlpha = d.a;
    cx.fillStyle = z[2];
    cx.beginPath(); cx.arc(d.x, d.y, d.r, 0, 6.2832); cx.fill();
  }
  cx.globalAlpha = 1;

  /* 碎石纹理：用确定性伪随机，保证每帧位置一致不闪烁 */
  cx.fillStyle = bsRgba(z[2], 0.13);
  const area = Math.max(1, H - gy - 12);
  for (let i = 0; i < 34; i++) {
    const sx = (i * 173.3 + 41) % W;
    const sy = gy + 10 + ((i * 91.7) % area);
    cx.fillRect(sx, sy, 2 + (i % 3), 1.2);
  }
}

/* ---------- 影子 ---------- */
function bsShadow(cx, x, y, rx, ry) {
  if (rx <= 0.5 || ry <= 0.5) return;
  cx.save();
  cx.beginPath();
  cx.ellipse(x, y, rx, ry, 0, 0, 6.2832);
  cx.fillStyle = "rgba(0,0,0,.42)";
  cx.fill();
  cx.restore();
}

/* ---------- 圆角矩形 ---------- */
function bsRound(cx, x, y, w, h, r) {
  if (w <= 0 || h <= 0) { cx.beginPath(); return; }
  r = Math.min(r, h / 2, w / 2);
  cx.beginPath();
  cx.moveTo(x + r, y);
  cx.lineTo(x + w - r, y);
  cx.quadraticCurveTo(x + w, y, x + w, y + r);
  cx.lineTo(x + w, y + h - r);
  cx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  cx.lineTo(x + r, y + h);
  cx.quadraticCurveTo(x, y + h, x, y + h - r);
  cx.lineTo(x, y + r);
  cx.quadraticCurveTo(x, y, x + r, y);
  cx.closePath();
}

/* 职业配色：剑士蓝 / 游侠绿 / 法师紫 / 祭司金 / 刺客红 */
const BS_TINT = {
  sword: ["#414c84", "#5d6cbc", "#b6c8ff"],
  ranger: ["#2c6b4c", "#48a878", "#c6f3d4"],
  mage: ["#4a2f7a", "#7d5cc8", "#dcc4ff"],
  priest: ["#7a6a2f", "#c9b256", "#fff3c4"],
  assassin: ["#6b2f3a", "#a44a5c", "#ffc6cf"]
};
/* ---------- 小队：后排先画，前排后画 ---------- */
function bsDrawParty(cx, W) {
  for (let k = BS.party.length - 1; k >= 0; k--) bsDrawHeroAt(cx, W, BS.party[k]);
}
function bsDrawHeroAt(cx, W, u) {
  if (!u || !u.hd) return;
  const st = u.st, hd = u.hd;
  const style = (u.p && u.p.style) || hd.style;
  const x = W * u.x + st.lunge * u.scale;
  const sc = bsActorScale() * u.scale;
  const bob = Math.sin(BS.t * 2.2 + u.idx * 1.7) * 2.0;
  const y = BS.gy + u.y + bob;

  bsShadow(cx, x, BS.gy + 2 + u.y, 26 * sc, 7 * sc);

  /* 脚下职业色光环：三人同框时用来区分站位 */
  cx.save();
  cx.globalCompositeOperation = "lighter";
  const rg = cx.createRadialGradient(x, BS.gy + u.y, 0, x, BS.gy + u.y, 44 * sc);
  rg.addColorStop(0, bsRgba(hd.color || "#9fb4ff", u.front ? 0.20 : 0.13));
  rg.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = rg;
  cx.beginPath();
  cx.ellipse(x, BS.gy + u.y, 44 * sc, 12 * sc, 0, 0, 6.2832);
  cx.fill();
  cx.restore();

  /* 倒地压暗 + 下沉 */
  cx.save();
  cx.globalAlpha = st.dead > 0 ? 1 - st.dead * 0.6 : 1;
  cx.translate(x, y + st.dead * 12 * u.scale);
  cx.scale(sc * (1 - st.dead * 0.06), sc * (1 - st.dead * 0.3));
  if (st.hurt > 0) cx.translate(-st.hurt * 6, 0);
  bsKnight(cx, style, st.atk, st.hurt, hd.id);
  cx.restore();

  /* 近战：旋转的新月斩击 */
  if (style === "melee" && st.atk > 0.12) {
    const p = 1 - st.atk;
    const a = Math.sin(p * Math.PI);
    cx.save();
    cx.globalCompositeOperation = "lighter";
    cx.translate(x, y);
    cx.scale(sc, sc);
    cx.translate(0, -38);
    cx.rotate(-0.42 + p * 1.25);
    const grd = cx.createLinearGradient(0, -34, 0, 14);
    grd.addColorStop(0, "rgba(190,220,255,0)");
    grd.addColorStop(0.55, `rgba(215,238,255,${a * 0.92})`);
    grd.addColorStop(1, "rgba(160,190,255,0)");
    cx.strokeStyle = grd;
    cx.lineWidth = 13 * a + 2;
    cx.lineCap = "round";
    cx.beginPath();
    cx.arc(0, 0, 33, -1.02, -0.02);
    cx.stroke();
    cx.strokeStyle = `rgba(255,255,255,${a * 0.75})`;
    cx.lineWidth = 3;
    cx.beginPath();
    cx.arc(0, 0, 33, -0.94, -0.09);
    cx.stroke();
    cx.restore();
  }

  /* 头顶：名字 + 血条（护盾描边）+ 倒地读秒 */
  const bw = (u.front ? 58 : 44) * bsActorScale();
  const by = BS.gy + u.y - (82 + (hd.id === "sword" ? 4 : 0)) * sc;
  const hp = BS.hpS[u.slot] == null ? 1 : BS.hpS[u.slot];
  const hg = BS.hpS[u.slot + 8] == null ? hp : BS.hpS[u.slot + 8];
  const bx = x - bw / 2;
  const dead = heroHp(u.idx) <= 0;

  cx.save();
  cx.textAlign = "center";
  cx.textBaseline = "bottom";
  cx.font = `bold ${u.front ? 10.5 : 9.5}px "Microsoft YaHei",system-ui,sans-serif`;
  cx.fillStyle = "rgba(2,4,10,.82)";
  cx.fillText(hd.n, x, by - 3.5);
  cx.fillStyle = dead ? "rgba(255,120,120,.95)" : bsRgba(hd.color || "#fff", 0.95);
  cx.fillText(dead ? "倒地" : hd.n, x, by - 4.5);

  cx.fillStyle = "rgba(0,0,0,.72)";
  bsRound(cx, bx - 1, by - 1, bw + 2, 6.5, 3.5);
  cx.fill();
  cx.fillStyle = "rgba(255,255,255,.28)";
  bsRound(cx, bx, by, bw * hg, 4.5, 2.5);
  cx.fill();
  const g2 = cx.createLinearGradient(bx, 0, bx + bw, 0);
  g2.addColorStop(0, dead ? "#7a2f2f" : "#3fd97a");
  g2.addColorStop(1, dead ? "#a13a3a" : "#8bffb0");
  cx.fillStyle = g2;
  bsRound(cx, bx, by, Math.max(0, bw * hp), 4.5, 2.5);
  cx.fill();
  const hhp = heroAt(u.idx);
  if (hhp && hhp.sh > 0 && !dead) {
    cx.strokeStyle = "rgba(120,210,255,.85)";
    cx.lineWidth = 1;
    bsRound(cx, bx, by, bw * hp, 4.5, 2.5);
    cx.stroke();
  }
  cx.restore();
}

function bsKnight(cx, style, atk, hurt, cls) {
  const k = hurt * 0.8;
  const tn = BS_TINT[cls] || BS_TINT.sword;
  const T = bsMix(tn[0], "#ffffff", k);
  const B = bsMix(tn[1], "#ffffff", k);
  const L = bsMix(tn[2], "#ffffff", k);
  const G = bsMix("#ffd479", "#ffffff", k);
  const swing = atk > 0 ? Math.sin((1 - atk) * Math.PI) : 0;

  cx.lineCap = "round";
  cx.lineJoin = "round";

  /* 披风 */
  cx.fillStyle = bsRgba("#5a7cff", 0.24 + swing * 0.18);
  cx.beginPath();
  cx.moveTo(-4, -50);
  cx.quadraticCurveTo(-24 - swing * 12, -30 + Math.sin(BS.t * 4) * 3, -16 - swing * 16, 2);
  cx.lineTo(2, -6);
  cx.closePath();
  cx.fill();

  /* 腿 */
  cx.strokeStyle = T;
  cx.lineWidth = 7;
  cx.beginPath(); cx.moveTo(-4, -26); cx.lineTo(-6 + swing * 4, -1); cx.stroke();
  cx.beginPath(); cx.moveTo(5, -26); cx.lineTo(9 - swing * 3, -1); cx.stroke();

  /* 躯干：带外发光，避免暗色剪影糊进背景 */
  cx.save();
  cx.shadowColor = "rgba(160,190,255,.9)";
  cx.shadowBlur = 12;
  cx.fillStyle = B;
  cx.beginPath();
  cx.moveTo(-9, -50); cx.lineTo(9, -50); cx.lineTo(7, -24); cx.lineTo(-7, -24);
  cx.closePath();
  cx.fill();
  cx.restore();

  /* 肩甲 + 腰带：金色点缀，在冷色背景上把人"钉"出来 */
  cx.fillStyle = G;
  cx.beginPath(); cx.ellipse(-8.5, -48, 4.2, 2.8, -0.35, 0, 6.2832); cx.fill();
  cx.beginPath(); cx.ellipse(8.5, -48, 4.2, 2.8, 0.35, 0, 6.2832); cx.fill();
  cx.fillRect(-6.5, -28.5, 13, 2.2);

  /* 胸甲高光 */
  cx.strokeStyle = bsRgba("#dae4ff", 0.7);
  cx.lineWidth = 1.6;
  cx.beginPath(); cx.moveTo(-6, -45); cx.lineTo(6, -45); cx.stroke();
  cx.strokeStyle = bsRgba("#dae4ff", 0.32);
  cx.lineWidth = 1.1;
  cx.beginPath(); cx.moveTo(-5, -37); cx.lineTo(5, -37); cx.stroke();

  /* 头 */
  cx.save();
  cx.shadowColor = "rgba(160,190,255,.95)";
  cx.shadowBlur = 11;
  cx.fillStyle = T;
  cx.beginPath(); cx.arc(0, -59, 8, 0, 6.2832); cx.fill();
  cx.restore();
  cx.strokeStyle = L;
  cx.lineWidth = 1.7;
  cx.stroke();

  /* 面甲缝隙 */
  cx.strokeStyle = bsRgba("#ffd479", 0.85);
  cx.lineWidth = 1.5;
  cx.beginPath(); cx.moveTo(-4.5, -59); cx.lineTo(4.5, -59); cx.stroke();

  /* 头盔尖 */
  cx.fillStyle = G;
  cx.beginPath(); cx.moveTo(0, -69); cx.lineTo(-4.5, -61); cx.lineTo(4.5, -61); cx.closePath(); cx.fill();

  /* 武器 */
  if (style === "melee") bsSword(cx, 11, -44, atk);
  else if (style === "ranged") bsBow(cx, 11, -44, atk);
  else bsStaff(cx, 11, -44, atk);
}

function bsSword(cx, hx, hy, atk) {
  const p = 1 - atk;
  const ang = atk > 0 ? (-2.45 + p * 2.75) : (-0.52 + Math.sin(BS.t * 2) * 0.06);
  cx.save();
  cx.translate(hx, hy);
  cx.rotate(ang);
  const grd = cx.createLinearGradient(0, 0, 0, -46);
  grd.addColorStop(0, "#dfe8ff");
  grd.addColorStop(1, "#7fa4ff");
  cx.strokeStyle = grd;
  cx.lineWidth = 4;
  cx.lineCap = "round";
  cx.beginPath(); cx.moveTo(0, -6); cx.lineTo(0, -46); cx.stroke();
  cx.strokeStyle = "#ffd479";
  cx.lineWidth = 3;
  cx.beginPath(); cx.moveTo(-7, -6); cx.lineTo(7, -6); cx.stroke();
  cx.restore();
}

function bsBow(cx, hx, hy, atk) {
  const p = 1 - atk;
  const pull = atk > 0 ? Math.sin(p * Math.PI) * 7 : 0;
  cx.save();
  cx.translate(hx, hy);
  cx.strokeStyle = "#c9a86a";
  cx.lineWidth = 3.2;
  cx.lineCap = "round";
  cx.beginPath();
  cx.arc(18, -2, 26, Math.PI - 1.15, Math.PI + 1.15);
  cx.stroke();
  cx.strokeStyle = "rgba(220,235,255,.7)";
  cx.lineWidth = 1.1;
  cx.beginPath();
  cx.moveTo(7.4, -25.7);
  cx.quadraticCurveTo(7.4 + Math.max(0, pull) * 2.4, -2, 7.4, 21.7);
  cx.stroke();
  if (pull > 0.2) {
    cx.strokeStyle = "rgba(255,240,180,.9)";
    cx.lineWidth = 2;
    cx.beginPath();
    cx.moveTo(7.4 + pull * 2.2, -2);
    cx.lineTo(18 + pull * 1.4, -2);
    cx.stroke();
  }
  cx.restore();
}

function bsStaff(cx, hx, hy, atk) {
  cx.save();
  cx.translate(hx, hy);
  cx.rotate(-0.18 + Math.sin(BS.t * 1.8) * 0.04 - (atk > 0 ? (1 - atk) * 0.35 : 0));
  cx.strokeStyle = "#8a6a4a";
  cx.lineWidth = 5;
  cx.lineCap = "round";
  cx.beginPath(); cx.moveTo(0, 6); cx.lineTo(0, -52); cx.stroke();

  const glow = 0.55 + 0.45 * Math.sin(BS.t * 3.4) + (atk > 0 ? 0.4 : 0);
  cx.globalCompositeOperation = "lighter";
  const rg = cx.createRadialGradient(0, -56, 0, 0, -56, 15);
  rg.addColorStop(0, `rgba(150,225,255,${Math.min(1, 0.85 * glow)})`);
  rg.addColorStop(1, "rgba(80,160,255,0)");
  cx.fillStyle = rg;
  cx.beginPath(); cx.arc(0, -56, 15, 0, 6.2832); cx.fill();
  cx.globalCompositeOperation = "source-over";
  cx.fillStyle = "#cfe9ff";
  cx.beginPath(); cx.arc(0, -56, 4.4, 0, 6.2832); cx.fill();
  cx.restore();
}

/* ---------- 怪物 ---------- */
function bsDrawFoe(cx, W) {
  const f = BS.foe;
  const x = W * 0.73 - f.lunge;
  const kSc = f.kind === "colossus" ? 1.16 : f.kind === "flyer" ? 0.9 : f.kind === "aquatic" ? 0.95 : 1;
  const sc = bsActorScale() * kSc;
  const bob = Math.sin(BS.t * 1.9 + 1.3) * (f.kind === "flyer" ? 5 : 1.8);
  const y = BS.gy + bob;
  const pop = 1 - Math.pow(1 - bsClamp(f.born, 0, 1), 3);
  const zc = (BS_ZONE[BS.zone] || BS_ZONE[0])[2];

  bsShadow(cx, x, BS.gy + 2, 30 * sc * pop, 8 * sc * pop);

  /* 暗色背光：不论背景是什么色系，怪物始终有一个"压暗"的底衬，保证剪影可读 */
  const cy0 = BS.gy - 24 * sc;
  const rg0 = cx.createRadialGradient(x, cy0, 0, x, cy0, 58 * sc);
  rg0.addColorStop(0, `rgba(0,0,0,${0.46 * pop})`);
  rg0.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = rg0;
  cx.beginPath();
  cx.arc(x, cy0, 58 * sc, 0, 6.2832);
  cx.fill();

  /* 脚下元素光环（与玩家呼应） */
  cx.save();
  cx.globalCompositeOperation = "lighter";
  const rge = cx.createRadialGradient(x, BS.gy, 0, x, BS.gy, 48 * sc);
  rge.addColorStop(0, bsRgba(zc, 0.14 * pop));
  rge.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = rge;
  cx.beginPath();
  cx.ellipse(x, BS.gy, 48 * sc, 13 * sc, 0, 0, 6.2832);
  cx.fill();
  cx.restore();

  cx.save();
  cx.translate(x, y);
  if (f.dead > 0) {
    cx.globalAlpha = Math.max(0, f.dead);
    cx.translate(-14, -6);
    cx.rotate(f.rot);
  }
  cx.scale(sc * pop, sc * pop);
  bsFoeBody(cx, f.kind, f.hurt, f.atk, zc);
  cx.restore();
  cx.globalAlpha = 1;
}

function bsFoeBody(cx, kind, hurt, atk, zc) {
  /* 本体压暗成剪影，只带一点点境界色；靠边缘光与脚下光环区分境界 */
  const base = bsMix("#251e33", zc, 0.12);
  const dk = bsMix("#171225", zc, 0.08);
  const T = bsMix(base, "#ffffff", hurt * 0.82);
  const D = bsMix(dk, "#ffffff", hurt * 0.82);
  const E = bsMix(zc, "#ffffff", hurt * 0.82);
  const p = atk > 0 ? (1 - atk) : 0;
  const a = atk > 0 ? Math.sin(p * Math.PI) : 0;
  cx.lineCap = "round";
  cx.lineJoin = "round";

  /* 一层轻微的元素色外发光，统一给所有体型"描边" */
  cx.save();
  cx.shadowColor = bsRgba(zc, 0.75);
  cx.shadowBlur = 6;

  if (kind === "serpent") bsFoeSerpent(cx, T, D, E, a, zc);
  else if (kind === "flyer") bsFoeFlyer(cx, T, D, E, a, zc);
  else if (kind === "humanoid") bsFoeHumanoid(cx, T, D, E, a, zc);
  else if (kind === "colossus") bsFoeColossus(cx, T, D, E, a, zc);
  else if (kind === "aquatic") bsFoeAquatic(cx, T, D, E, a, zc);
  else if (kind === "elemental") bsFoeElemental(cx, T, D, E, a, zc);
  else bsFoeBeast(cx, T, D, E, a, zc);

  cx.restore();
}

/* 四足兽 */
function bsFoeBeast(cx, T, D, E, a, zc) {
  cx.strokeStyle = D;
  cx.lineWidth = 6;
  [[-20, -14], [18, -14], [-14, 3], [14, 3]].forEach((L, i) => {
    const sw = Math.sin(BS.t * 3 + i * 1.6) * 2;
    cx.beginPath(); cx.moveTo(L[0], -16); cx.lineTo(L[0] + sw, 0); cx.stroke();
  });

  cx.fillStyle = T;
  cx.beginPath(); cx.ellipse(0, -26, 30, 17, 0, 0, 6.2832); cx.fill();
  cx.strokeStyle = bsRgba(zc, 0.5);
  cx.lineWidth = 2;
  cx.beginPath(); cx.ellipse(0, -26, 30, 17, 0, Math.PI * 1.05, Math.PI * 1.95); cx.stroke();

  const hx = 26 + a * 10, hy = -34 - a * 6;
  cx.fillStyle = T;
  cx.beginPath(); cx.ellipse(hx, hy, 14, 11, a * 0.2, 0, 6.2832); cx.fill();
  cx.beginPath(); cx.moveTo(hx - 6, hy - 9); cx.lineTo(hx - 10, hy - 21); cx.lineTo(hx - 1, hy - 11); cx.closePath(); cx.fill();
  cx.beginPath(); cx.moveTo(hx + 4, hy - 9); cx.lineTo(hx + 9, hy - 21); cx.lineTo(hx + 11, hy - 10); cx.closePath(); cx.fill();

  cx.fillStyle = E;
  cx.beginPath(); cx.arc(hx + 6, hy - 2, 2.4, 0, 6.2832); cx.fill();

  cx.strokeStyle = T;
  cx.lineWidth = 5;
  cx.beginPath();
  cx.moveTo(-29, -28);
  cx.quadraticCurveTo(-46, -40 + Math.sin(BS.t * 3) * 4, -52, -24);
  cx.stroke();

  if (a > 0.15) {
    cx.globalCompositeOperation = "lighter";
    cx.strokeStyle = bsRgba(zc, a * 0.75);
    cx.lineWidth = 2 + a * 3;
    [-1, 1].forEach((d) => {
      cx.beginPath();
      cx.arc(hx + 8, hy + 4, 15, -0.55 + d * 0.3, 0.55 + d * 0.3);
      cx.stroke();
    });
    cx.globalCompositeOperation = "source-over";
  }
}

/* 蛇 / 虫 */
function bsFoeSerpent(cx, T, D, E, a, zc) {
  const sway = Math.sin(BS.t * 2.4);
  cx.strokeStyle = T;
  cx.lineWidth = 13;
  cx.beginPath();
  cx.moveTo(-44, 0);
  cx.quadraticCurveTo(-30, -14, -14, -10);
  cx.quadraticCurveTo(0, -6, 8, -24);
  cx.quadraticCurveTo(14, -40, 24 - a * 8, -44 - a * 6);
  cx.stroke();

  cx.strokeStyle = bsRgba(zc, 0.42);
  cx.lineWidth = 2;
  cx.beginPath();
  cx.moveTo(-44, -6);
  cx.quadraticCurveTo(-30, -20, -14, -16);
  cx.quadraticCurveTo(0, -12, 8, -30);
  cx.stroke();

  const hx = 26 - a * 8, hy = -46 - a * 6;
  cx.fillStyle = T;
  cx.beginPath(); cx.ellipse(hx, hy, 11, 8, 0.25, 0, 6.2832); cx.fill();
  cx.fillStyle = E;
  cx.beginPath(); cx.arc(hx + 4, hy - 2, 2.1, 0, 6.2832); cx.fill();
  cx.beginPath(); cx.arc(hx + 8, hy + 2, 1.5, 0, 6.2832); cx.fill();

  /* 信子 */
  cx.strokeStyle = bsRgba(zc, 0.8);
  cx.lineWidth = 1.4;
  const tv = Math.sin(BS.t * 9) * 3;
  cx.beginPath();
  cx.moveTo(hx + 10, hy + 2);
  cx.lineTo(hx + 20, hy + 2 + tv);
  cx.stroke();

  for (let i = 0; i < 3; i++) {
    cx.strokeStyle = bsRgba(zc, 0.2 + sway * 0.1);
    cx.lineWidth = 1.2;
    cx.beginPath();
    cx.arc(-30 + i * 13, -8 - i * 4, 14 + i * 3, Math.PI * 1.15, Math.PI * 1.85);
    cx.stroke();
  }
}

/* 飞行 */
function bsFoeFlyer(cx, T, D, E, a, zc) {
  const flap = Math.sin(BS.t * 7) * 0.5;
  [-1, 1].forEach((d) => {
    cx.save();
    cx.scale(1, 1);
    cx.fillStyle = D;
    cx.beginPath();
    cx.moveTo(0, -34);
    cx.quadraticCurveTo(d * (26 + flap * 8), -48 - flap * 10, d * (40 + flap * 6), -30);
    cx.quadraticCurveTo(d * (26 + flap * 5), -26, 0, -26);
    cx.closePath();
    cx.fill();
    cx.strokeStyle = bsRgba(zc, 0.38);
    cx.lineWidth = 1.4;
    cx.stroke();
    cx.restore();
  });

  cx.fillStyle = T;
  cx.beginPath(); cx.ellipse(0, -32, 15, 19, 0, 0, 6.2832); cx.fill();
  cx.beginPath(); cx.arc(0, -52, 9, 0, 6.2832); cx.fill();
  cx.fillStyle = E;
  cx.beginPath(); cx.arc(-3.5, -53, 2.1, 0, 6.2832); cx.fill();
  cx.beginPath(); cx.arc(3.5, -53, 2.1, 0, 6.2832); cx.fill();
  cx.strokeStyle = T;
  cx.lineWidth = 3.5;
  cx.beginPath(); cx.moveTo(0, -14); cx.lineTo(0 + a * 6, 2); cx.stroke();

  if (a > 0.2) {
    cx.globalCompositeOperation = "lighter";
    cx.fillStyle = bsRgba(zc, a * 0.5);
    cx.beginPath(); cx.arc(0, -34, 26, 0, 6.2832); cx.fill();
    cx.globalCompositeOperation = "source-over";
  }
}

/* 人形 / 亡灵 */
function bsFoeHumanoid(cx, T, D, E, a, zc) {
  const sw = a;
  cx.strokeStyle = D;
  cx.lineWidth = 6.5;
  cx.beginPath(); cx.moveTo(-4, -26); cx.lineTo(-7 + sw * 4, -1); cx.stroke();
  cx.beginPath(); cx.moveTo(5, -26); cx.lineTo(9 - sw * 3, -1); cx.stroke();

  cx.fillStyle = T;
  cx.beginPath();
  cx.moveTo(-10, -52); cx.lineTo(10, -52); cx.lineTo(7, -24); cx.lineTo(-7, -24);
  cx.closePath(); cx.fill();

  cx.fillStyle = T;
  cx.beginPath(); cx.arc(0, -60, 8.5, 0, 6.2832); cx.fill();

  /* 尖角 */
  cx.fillStyle = bsRgba(zc, 0.75);
  cx.beginPath(); cx.moveTo(-7, -65); cx.lineTo(-12, -76); cx.lineTo(-3, -67); cx.closePath(); cx.fill();
  cx.beginPath(); cx.moveTo(7, -65); cx.lineTo(12, -76); cx.lineTo(3, -67); cx.closePath(); cx.fill();

  /* 眼 */
  cx.fillStyle = E;
  cx.beginPath(); cx.arc(-3.2, -60, 1.9, 0, 6.2832); cx.fill();
  cx.beginPath(); cx.arc(3.2, -60, 1.9, 0, 6.2832); cx.fill();

  /* 臂 + 爪 */
  cx.strokeStyle = T;
  cx.lineWidth = 5.5;
  cx.beginPath(); cx.moveTo(-9, -48); cx.lineTo(-16 - sw * 8, -38 + sw * 6); cx.stroke();
  cx.beginPath(); cx.moveTo(9, -48); cx.lineTo(17 + sw * 10, -40); cx.stroke();

  if (a > 0.2) {
    cx.globalCompositeOperation = "lighter";
    cx.strokeStyle = bsRgba(zc, a * 0.8);
    cx.lineWidth = 2 + a * 2.5;
    for (let i = 0; i < 3; i++) {
      cx.beginPath();
      cx.moveTo(17 + sw * 10, -40);
      cx.lineTo(24 + sw * 12, -44 + i * 5);
      cx.stroke();
    }
    cx.globalCompositeOperation = "source-over";
  }
}

/* 巨兽 */
function bsFoeColossus(cx, T, D, E, a, zc) {
  cx.strokeStyle = D;
  cx.lineWidth = 11;
  cx.beginPath(); cx.moveTo(-10, -30); cx.lineTo(-13 + a * 4, -1); cx.stroke();
  cx.beginPath(); cx.moveTo(10, -30); cx.lineTo(14 - a * 3, -1); cx.stroke();

  cx.fillStyle = T;
  cx.beginPath();
  cx.moveTo(-24, -62); cx.lineTo(24, -62); cx.lineTo(17, -28); cx.lineTo(-17, -28);
  cx.closePath(); cx.fill();

  cx.fillStyle = D;
  cx.beginPath(); cx.arc(0, -70, 12, 0, 6.2832); cx.fill();
  cx.fillStyle = E;
  cx.beginPath(); cx.arc(-4.5, -71, 2.6, 0, 6.2832); cx.fill();
  cx.beginPath(); cx.arc(4.5, -71, 2.6, 0, 6.2832); cx.fill();

  cx.strokeStyle = T;
  cx.lineWidth = 9;
  cx.beginPath(); cx.moveTo(-22, -56); cx.lineTo(-32 - a * 10, -34 + a * 8); cx.stroke();
  cx.beginPath(); cx.moveTo(22, -56); cx.lineTo(32 + a * 12, -36); cx.stroke();

  cx.strokeStyle = bsRgba(zc, 0.5);
  cx.lineWidth = 2;
  cx.beginPath(); cx.moveTo(-14, -58); cx.lineTo(14, -58); cx.stroke();
  cx.beginPath(); cx.moveTo(-10, -50); cx.lineTo(10, -50); cx.stroke();

  if (a > 0.2) {
    cx.globalCompositeOperation = "lighter";
    cx.fillStyle = bsRgba(zc, a * 0.4);
    cx.beginPath(); cx.arc(32 + a * 12, -36, 16, 0, 6.2832); cx.fill();
    cx.globalCompositeOperation = "source-over";
  }
}

/* 水族 */
function bsFoeAquatic(cx, T, D, E, a, zc) {
  cx.fillStyle = T;
  cx.beginPath(); cx.ellipse(0, -32, 32, 21, 0, 0, 6.2832); cx.fill();

  cx.fillStyle = D;
  cx.beginPath();
  cx.moveTo(-30, -32);
  cx.lineTo(-48, -46); cx.lineTo(-44, -30); cx.lineTo(-48, -16);
  cx.closePath(); cx.fill();

  cx.strokeStyle = bsRgba(zc, 0.45);
  cx.lineWidth = 2;
  cx.beginPath(); cx.ellipse(0, -32, 32, 21, 0, Math.PI * 1.1, Math.PI * 1.9); cx.stroke();

  cx.fillStyle = E;
  cx.beginPath(); cx.arc(16, -38, 2.6, 0, 6.2832); cx.fill();

  cx.fillStyle = D;
  cx.beginPath();
  cx.moveTo(4, -50); cx.lineTo(12, -62); cx.lineTo(18, -48);
  cx.closePath(); cx.fill();

  if (a > 0.2) {
    cx.globalCompositeOperation = "lighter";
    cx.strokeStyle = bsRgba(zc, a * 0.7);
    cx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      cx.beginPath();
      cx.arc(22, -34, 12 + i * 8, -0.55, 0.55);
      cx.stroke();
    }
    cx.globalCompositeOperation = "source-over";
  }
}

/* 元素 */
function bsFoeElemental(cx, T, D, E, a, zc) {
  const pulse = 0.7 + 0.3 * Math.sin(BS.t * 3.2);
  cx.globalCompositeOperation = "lighter";
  const rg = cx.createRadialGradient(0, -40, 0, 0, -40, 40);
  rg.addColorStop(0, bsRgba(zc, 0.55 * pulse + a * 0.2));
  rg.addColorStop(1, "rgba(0,0,0,0)");
  cx.fillStyle = rg;
  cx.beginPath(); cx.arc(0, -40, 40, 0, 6.2832); cx.fill();
  cx.globalCompositeOperation = "source-over";

  cx.fillStyle = T;
  cx.beginPath(); cx.arc(0, -40, 20, 0, 6.2832); cx.fill();

  cx.fillStyle = E;
  cx.beginPath(); cx.arc(0, -40, 9 + pulse * 2, 0, 6.2832); cx.fill();

  for (let i = 0; i < 5; i++) {
    const ang = BS.t * 1.5 + i * 1.2566;
    const rr = 30 + Math.sin(BS.t * 2.4 + i) * 5;
    const px = Math.cos(ang) * rr;
    const py = -40 + Math.sin(ang) * rr * 0.62;
    cx.fillStyle = bsRgba(zc, 0.75);
    cx.beginPath(); cx.arc(px, py, 2.6, 0, 6.2832); cx.fill();
  }

  if (a > 0.2) {
    cx.globalCompositeOperation = "lighter";
    cx.fillStyle = bsRgba(zc, a * 0.5);
    cx.beginPath(); cx.arc(0, -40, 46, 0, 6.2832); cx.fill();
    cx.globalCompositeOperation = "source-over";
  }
}

/* ---------- 飞行物 ---------- */
function bsBeams(cx) {
  for (const b of BS.beams) {
    const k = bsClamp(b.t / b.dur, 0, 1);
    const x = bsLerp(b.x, b.tx, k);
    const y = bsLerp(b.y, b.ty, k) - Math.sin(k * Math.PI) * 6;
    cx.save();
    cx.globalCompositeOperation = "lighter";
    if (b.kind === "wave") {
      /* 怪物群伤：横向扩散的红色冲击波 */
      cx.strokeStyle = `rgba(255,90,90,${(1 - k) * 0.55})`;
      cx.lineWidth = 3 + 5 * (1 - k);
      cx.beginPath();
      cx.ellipse(x, y, 26 + k * 60, 10 + k * 26, 0, 0, 6.2832);
      cx.stroke();
      cx.restore();
      continue;
    }
    if (b.kind === "arrow") {
      cx.strokeStyle = "rgba(220,240,255,.95)";
      cx.lineWidth = 2.4;
      cx.lineCap = "round";
      cx.beginPath();
      cx.moveTo(x - 14, y + 2);
      cx.lineTo(x + 4, y);
      cx.stroke();
      cx.strokeStyle = "rgba(140,200,255,.55)";
      cx.lineWidth = 5;
      cx.beginPath();
      cx.moveTo(x - 20, y + 3);
      cx.lineTo(x - 6, y + 1);
      cx.stroke();
    } else {
      const rg = cx.createRadialGradient(x, y, 0, x, y, 13);
      rg.addColorStop(0, "rgba(200,240,255,.95)");
      rg.addColorStop(0.4, "rgba(120,190,255,.7)");
      rg.addColorStop(1, "rgba(80,140,255,0)");
      cx.fillStyle = rg;
      cx.beginPath(); cx.arc(x, y, 13, 0, 6.2832); cx.fill();
      cx.strokeStyle = "rgba(160,220,255,.4)";
      cx.lineWidth = 2;
      cx.beginPath();
      cx.moveTo(x - 26, y); cx.lineTo(x - 8, y);
      cx.stroke();
    }
    cx.restore();
  }
}

/* ---------- 粒子 ---------- */
function bsParts(cx) {
  cx.save();
  cx.globalCompositeOperation = "lighter";
  for (const q of BS.parts) {
    const al = bsClamp(q.life / q.max, 0, 1);
    cx.globalAlpha = al;
    cx.fillStyle = q.col;
    cx.beginPath(); cx.arc(q.x, q.y, q.r * (0.5 + al * 0.7), 0, 6.2832); cx.fill();
  }
  cx.restore();
  cx.globalAlpha = 1;
}

/* ---------- 飘字 ---------- */
function bsNums(cx) {
  cx.save();
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  for (const n of BS.nums) {
    const k = bsClamp(n.life / n.max, 0, 1);
    const al = k > 0.75 ? (1 - k) / 0.25 : k / 0.75;
    cx.globalAlpha = bsClamp(al, 0, 1);
    cx.font = `bold ${Math.round(n.size * (n.crit ? 1 : 0.95))}px "Microsoft YaHei",system-ui,sans-serif`;
    if (n.crit) {
      cx.lineWidth = 4;
      cx.strokeStyle = "rgba(40,20,0,.75)";
      cx.strokeText(n.txt, n.x, n.y);
    }
    cx.fillStyle = n.col;
    cx.fillText(n.txt, n.x, n.y);
  }
  cx.restore();
  cx.globalAlpha = 1;
}

/* ---------- HUD ---------- */
function bsHud(cx, W, H) {
  const z = BS_ZONE[BS.zone] || BS_ZONE[0];
  const n = Math.max(1, BS.party.length);
  const pw = Math.min(216, W * 0.60);
  const rowH = 13;
  const ph = 17 + n * rowH + 11;
  const px = 8, py = 8;

  cx.save();
  cx.fillStyle = "rgba(8,10,20,.60)";
  bsRound(cx, px, py, pw, ph, 8);
  cx.fill();
  cx.strokeStyle = bsRgba(z[2], 0.28);
  cx.lineWidth = 1;
  cx.stroke();

  cx.font = 'bold 10px "Microsoft YaHei",system-ui,sans-serif';
  cx.textAlign = "left";
  cx.textBaseline = "middle";
  cx.fillStyle = "#e8e8f0";
  cx.fillText(`⚔ 小队 ${BS.party.length}/${typeof TEAM_MAX !== "undefined" ? TEAM_MAX : 3}`, px + 8, py + 8);

  const bgr = px + 44, bgw = Math.max(40, pw - 52);
  BS.party.forEach((u, k) => {
    const y = py + 17 + k * rowH;
    const hp = BS.hpS[k] == null ? 1 : BS.hpS[k];
    const ab = Math.max(0, Math.min(1, (heroAt(u.idx) ? (heroAt(u.idx).ab || 0) : 0) / 100));
    const dead = heroHp(u.idx) <= 0;

    cx.font = '9px "Microsoft YaHei",system-ui,sans-serif';
    cx.fillStyle = dead ? "#8d6a6a" : bsRgba(u.hd.color || "#dfe6ff", 0.95);
    cx.fillText(`${u.hd.ic}`, px + 8, y + 2);

    /* HP */
    cx.fillStyle = "rgba(0,0,0,.62)";
    bsRound(cx, bgr, y - 2, bgw, 5, 2.5); cx.fill();
    const hg = cx.createLinearGradient(bgr, 0, bgr + bgw, 0);
    hg.addColorStop(0, dead ? "#7a2f2f" : "#3fd97a");
    hg.addColorStop(1, dead ? "#a13a3a" : "#8bffb0");
    cx.fillStyle = hg;
    bsRound(cx, bgr, y - 2, Math.max(0, bgw * hp), 5, 2.5); cx.fill();
    /* 行动条（金色细条） */
    cx.fillStyle = "rgba(0,0,0,.5)";
    bsRound(cx, bgr, y + 4, bgw, 2.4, 1.2); cx.fill();
    cx.fillStyle = "rgba(255,212,121,.92)";
    bsRound(cx, bgr, y + 4, Math.max(0, bgw * ab), 2.4, 1.2); cx.fill();
  });

  /* 怒气 / 奥义 */
  const ry = py + 17 + n * rowH + 1;
  const rw = Math.max(40, pw - 52);
  cx.fillStyle = "rgba(0,0,0,.62)";
  bsRound(cx, bgr, ry, rw, 5.5, 2.75); cx.fill();
  const rg2 = cx.createLinearGradient(bgr, 0, bgr + rw, 0);
  rg2.addColorStop(0, "#ff8a3d");
  rg2.addColorStop(1, "#ffd84a");
  cx.fillStyle = rg2;
  bsRound(cx, bgr, ry, Math.max(0, rw * (BS.rageS || 0)), 5.5, 2.75); cx.fill();
  cx.font = '9px "Microsoft YaHei",system-ui,sans-serif';
  cx.fillStyle = (S && S.teamRage >= 100) ? "#ffe98a" : "rgba(255,200,140,.9)";
  cx.fillText("🔥奥义", px + 8, ry + 3);
  cx.restore();

  /* --- 右上：进度 --- */
  cx.save();
  cx.font = 'bold 12px "Microsoft YaHei",system-ui,sans-serif';
  cx.textAlign = "right";
  cx.textBaseline = "top";
  cx.fillStyle = bsRgba(z[2], 0.95);
  const tag = S && S.endless ? `🌌 第 ${S.floor} 层` : `${ELE[BS.zone] || ""}`;
  cx.fillText(tag, W - 10, 10);
  cx.font = '10px "Microsoft YaHei",system-ui,sans-serif';
  cx.fillStyle = "rgba(200,210,230,.7)";
  cx.fillText(`击杀 ${bsNum(BS.kills)}`, W - 10, 27);
  cx.restore();

  /* --- 怪物血条 --- */
  bsFoeBar(cx, W);
}

function bsFoeBar(cx, W) {
  const m = BS.mCache;
  if (!m) return;
  const f = BS.foe;
  const x = W * 0.73;
  const w = Math.min(150, W * 0.26);
  const bh = 9;
  /* 顶部偏移按体型调整，避免压在巨兽/人形头上 */
  const topOff = (62 + (f.kind === "colossus" ? 28 : f.kind === "humanoid" ? 8 : 0)) * bsActorScale() * 0.9;
  const by = BS.gy - topOff;
  const bx = x - w / 2;

  cx.save();
  cx.textAlign = "center";
  cx.textBaseline = "bottom";
  cx.font = 'bold 11.5px "Microsoft YaHei",system-ui,sans-serif';
  cx.fillStyle = "rgba(2,4,10,.85)";
  cx.fillText(bsTrim(m.n, W < 420 ? 10 : 16), x, by - 4.5);
  cx.fillStyle = "rgba(236,240,250,.95)";
  cx.fillText(bsTrim(m.n, W < 420 ? 10 : 16), x, by - 5.5);

  /* 底槽 */
  cx.fillStyle = "rgba(0,0,0,.7)";
  bsRound(cx, bx - 1.5, by - 1.5, w + 3, bh + 3, 4.5);
  cx.fill();
  /* 掉血残影 */
  cx.fillStyle = "rgba(255,255,255,.3)";
  bsRound(cx, bx, by, w * BS.foeHpG, bh, 4);
  cx.fill();
  /* 当前血量 */
  const g = cx.createLinearGradient(bx, 0, bx + w, 0);
  g.addColorStop(0, "#ff4d4d");
  g.addColorStop(1, "#ffa54a");
  cx.fillStyle = g;
  bsRound(cx, bx, by, Math.max(0, w * BS.foeHpS), bh, 4);
  cx.fill();

  /* 数值压在血条内居中，不再占用外部行高 */
  cx.font = '8.5px "Microsoft YaHei",system-ui,sans-serif';
  cx.textBaseline = "middle";
  cx.fillStyle = "rgba(0,0,0,.6)";
  cx.fillText(`${bsNum(Math.max(0, S.monHp))} / ${bsNum(m.hp)}`, x, by + bh / 2 + 0.8);
  cx.fillStyle = "rgba(255,255,255,.95)";
  cx.fillText(`${bsNum(Math.max(0, S.monHp))} / ${bsNum(m.hp)}`, x, by + bh / 2);
  cx.restore();
}

/* ---------- 启动时尝试预热（元素已在 DOM 中） ---------- */
(function bsBoot() {
  if (typeof document === "undefined") return;
  const go = () => { try { bsInit(); } catch (e) { } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go);
  else go();
})();
