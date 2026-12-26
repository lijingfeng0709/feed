"use strict";
/* ============================================================
   ★ 模块 A：Supabase 云存档 + 全局配置 + 单点登录 + 回档备份
   ============================================================ */
const SB_URL = "https://scveickilldhyskrndkg.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNjdmVpY2tpbGxkaHlza3JuZGtnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE5NjEyMzQsImV4cCI6MjEwNzUzNzIzNH0.pjqsxqEE5vUcLa_2tkU2V26akUAaQnpwNpITVohvR5w";
const sb = (window.supabase && window.supabase.createClient) ? window.supabase.createClient(SB_URL, SB_KEY) : null;
const CLOUD_ON = () => !!sb;
const sbEmail = (u) => u.toLowerCase() + "@ranch.local";
const FLOOR_LIMIT = 600;
const ENDLESS_GOLD_CAP = 1000000;
const GOLD_PER_BELL = 100000000;
const SLOT_MAX = 3;
let curSlot = 1;
let SLOTDOC = null;
/* ★ 大档内存兜底：localStorage 配额满导致写不进时，把待加载存档暂放内存，
   loadGame() 优先取它，保证本局仍能用云端权威档进入游戏（见 v1.26.12 修复） */
let BOOT_SAVE = null;
const GEM_DROP_CAP = 25;
let MY_PN = { 1:null, 2:null, 3:null };
const PN_RE = /^[\u4e00-\u9fa5A-Za-z0-9_]{2,10}$/;

/* ★ 槽位数据解包——兼容 {S} / {S,uid} / 双层封装 / 裸S 各种历史格式 */
function unwrapSlot(v) {
  let x = v, depth = 0;
  while (x && typeof x === "object" && x.S && typeof x.S === "object" && depth < 4) { x = x.S; depth++; }
  return (x && typeof x === "object") ? x : null;
}

let SID = null;
async function cloudSetSid() {
  if (!CLOUD_ON()) return;
  const id = await cloudUid();
  if (!id) return;
  SID = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try { await sb.from("logins").upsert({ id: id, sid: SID, updated_at: new Date().toISOString() }); } catch (e) {}
}
async function cloudCheckSid() {
  if (!CLOUD_ON() || !SID || !LOGGED_IN || CUR === "guest") return;
  const snapSid = SID, snapCur = CUR;
  try {
    const id = await cloudUid();
    if (!id || !LOGGED_IN || SID !== snapSid || CUR !== snapCur) return;
    const { data, error } = await sb.from("logins").select("sid").eq("id", id).maybeSingle();
    if (error || !data || !LOGGED_IN || SID !== snapSid || CUR !== snapCur) return;
    if (data.sid !== snapSid) {
      SID = null;
      alert("⚠️ 您的账号已在其他设备登录，本设备已强制下线！");
      logout();
    } else {
      try { await sb.from("logins").update({ updated_at: new Date().toISOString() }).eq("id", id); } catch (e) {}
    }
  } catch (e) {}
}
setInterval(cloudCheckSid, 30000);

/* ★ 云端故障自诊断：把真实原因留下来，别被「账号不存在」这类通用文案吃掉。
   522/502/504/超时 = Supabase 项目侧不可用（常见于免费项目被暂停或源站过载），
   与玩家账号、密码无关，必须让玩家看到区别。 */
let CLOUD_LAST_ERR = "";       // 最近一次云调用失败的原始信息
let CLOUD_STATE = "unknown";   // unknown / ok / down / http<code> / nolib
const CLOUD_DOWN_RE = /522|502|504|503|timeout|timed out|Failed to fetch|NetworkError|network request failed|load failed|ERR_NETWORK|断网|网络不可达/i;
function cloudErrText(e) {
  const raw = (e && (e.message || e.msg || e.error_description)) || String(e || "");
  const s = String(raw).trim();
  if (!s) return "云端存档服务暂时不可用";
  if (CLOUD_DOWN_RE.test(s)) {
    return "云端连不上（522/超时），不是账号或密码问题——Supabase 项目暂时不可用。"
      + "稍后重试；若持续 10 分钟以上，请到 Supabase 控制台看项目是否被暂停（Paused）并 Restore。";
  }
  if (/Invalid login credentials/i.test(s)) return "账号不存在或密码错误（云端未找到该用户名+密码组合）";
  if (/Email not confirmed/i.test(s)) return "该账号邮箱未验证，请到 Supabase → Authentication 关闭 Confirm email 后重试";
  return s.slice(0, 200);
}
/* 真实探测一次云端可用性：登录页据此显示「已连接/不可用」，避免误以为是账号问题 */
async function cloudProbe() {
  if (!CLOUD_ON()) { CLOUD_STATE = "nolib"; return CLOUD_STATE; }
  try {
    const r = await fetch(SB_URL + "/auth/v1/health", { headers: { apikey: SB_KEY }, cache: "no-store" });
    CLOUD_STATE = r && r.ok ? "ok" : ("http" + (r ? r.status : 0));
  } catch (e) {
    CLOUD_STATE = "down";
  }
  return CLOUD_STATE;
}
function cloudStateText() {
  switch (CLOUD_STATE) {
    case "ok": return '<span class="cloudOk">☁️ 云存档已连接</span>';
    case "nolib": return '<span class="cloudNo">☁️ 云存档库未加载（CDN 被拦或断网）</span>';
    case "down": return '<span class="cloudNo">☁️ 云端连不上（服务器不可用）——不影响游玩：直接输用户名+密码即可离线进入，进度存本机</span>';
    default: return '<span class="cloudNo">☁️ 云端不可用（HTTP ' + String(CLOUD_STATE).replace("http", "") + '）——仍可直接输用户名+密码离线进入，进度存本机</span>';
  }
}
function sbErr(e) {
  const msg = (e && (e.message || e.msg)) || String(e);
  CLOUD_LAST_ERR = cloudErrText(e);
  log("☁️ 云同步失败：" + msg);
}

async function cloudSignUp(u, p) {
  if (!CLOUD_ON()) { CLOUD_LAST_ERR = "云端库未加载（CDN 失败或断网）"; authMsg("❌ Supabase 库未加载（CDN 被墙或断网），请检查网络", false); return false; }
  let resp = null;
  try { resp = await sb.auth.signUp({ email: sbEmail(u), password: p }); }
  catch (e) { resp = { data: null, error: e }; }
  const data = resp ? resp.data : null;
  const error = resp ? resp.error : null;
  if (error) { sbErr(error); return false; }
  if (data && !data.session && data.user && data.user.identities && data.user.identities.length === 0) {
    CLOUD_LAST_ERR = "账号已在云端注册"; authMsg("❌ 该邮箱已被注册（云端已有同名账号），请直接登录", false); return false;
  }
  if (data && !data.session) {
    CLOUD_LAST_ERR = "账号已在云端注册"; authMsg("❌ 云端要求邮箱验证：请到 Supabase → Authentication → Email 关闭 Confirm email", false); return false;
  }
  return true;
}

let LOGIN_UID = null;   // 本次登录成功时绑定的 uid；云读写必须与之匹配，防止串档
async function cloudSignIn(u, p, _retry) {
  if (!CLOUD_ON()) { CLOUD_LAST_ERR = "云端库未加载（CDN 失败或断网）"; return false; }
  // 先彻底清掉上一个账号的会话：logout() 里的 signOut 若未完成就与新 signIn 并发，
  // 残留的旧 JWT 会让 cloudUid() 指向上一个账号，把它的云端存档串给新账号
  LOGIN_UID = null;
  try { await sb.auth.signOut(); } catch (e) {}
  let resp = null;
  try {
    resp = await sb.auth.signInWithPassword({ email: sbEmail(u), password: p });
  } catch (e) {
    resp = { data: null, error: e };
  }
  /* 网络类抖动（Failed to fetch / 超时）自动重试一次：
     注意只重试「连不上」，密码错误、邮箱未验证这类确定性错误绝不重试，避免把账号锁掉 */
  if (resp && resp.error && _retry !== false && CLOUD_DOWN_RE.test(String(resp.error.message || resp.error))) {
    await new Promise((r) => setTimeout(r, 800));
    try { await sb.auth.signOut(); } catch (e) {}
    return cloudSignIn(u, p, false);
  }
  const data = resp ? resp.data : null;
  const error = resp ? resp.error : null;
  if (error) { sbErr(error); return false; }
  /* ★ 账号归属硬校验：以登录响应的 user 为准，不依赖可能残留的 getSession()
     若返回的邮箱不是本次输入用户名对应的邮箱，立即登出并拒绝，杜绝旧会话串档 */
  const user = data && data.user;
  const em = user && user.email ? String(user.email).toLowerCase() : "";
  if (!user || (em && em !== sbEmail(u).toLowerCase())) {
    LOGIN_UID = null;
    try { await sb.auth.signOut(); } catch (e) {}
    sbErr(new Error("登录身份与账号不一致（检测到旧会话残留），已中止本次登录，请重试"));
    return false;
  }
  LOGIN_UID = user.id || null;
  if (!LOGIN_UID) {
    try { const s = await sb.auth.getSession(); LOGIN_UID = (s && s.data && s.data.session && s.data.session.user) ? s.data.session.user.id : null; } catch (e) {}
  }
  if (!LOGIN_UID) sbErr(new Error("已登录但未取得用户身份，本次会话禁用云同步（防止串档）"));
  CLOUD_STATE = "ok"; CLOUD_LAST_ERR = "";   // 登录真的成功了，之前探测的失败状态作废
  try { await cloudSetSid(); } catch (e) {}
  return true;
}

/* 先同步解绑，再异步登出：避免 logout 的 signOut 迟到后把新登录的 LOGIN_UID 清空 */
async function cloudSignOut() {
  LOGIN_UID = null; SID = null;
  if (!CLOUD_ON()) return;
  try { await sb.auth.signOut(); } catch (e) {}
}

async function cloudUid() {
  if (!CLOUD_ON()) return null;
  const { data } = await sb.auth.getSession();
  return (data && data.session && data.session.user) ? data.session.user.id : null;
}

async function fetchMyPnames() {
  if (!pmCanUse()) return;
  try {
    const id = await cloudUid();
    if (!id || id !== LOGIN_UID) return;
    const { data, error } = await sb.from("pname_registry").select("pname,slot").eq("user_id", id);
    if (error) { pmSqlHint(error); return; }
    MY_PN = { 1:null, 2:null, 3:null };
    (data || []).forEach((r) => { const sl = Math.min(SLOT_MAX, Math.max(1, r.slot|0)); MY_PN[sl] = r.pname; });
    if (S && MY_PN[curSlot] && S.name !== MY_PN[curSlot]) {
      S.name = MY_PN[curSlot];
      saveGame(); renderTop();
    }
  } catch (e) {}
}
async function doRename() {
  if (!pmCanUse()) { log("⚠️ 游客无法设置玩家名字（需注册账号）"); return; }
  const el = $("pnNew"); if (!el) return;
  const pn = el.value.trim();
  if (!PN_RE.test(pn)) { log("⚠️ 名字需2~10位中文/字母/数字/下划线"); return; }
  log("⏳ 正在修改存档槽" + curSlot + "的玩家名字…");
  try {
    const cid = await cloudUid();
    if (!cid || cid !== LOGIN_UID) { log("⚠️ 云端身份与当前账号不一致，已取消改名（防止改到其他账号）"); return; }
    const { data, error } = await sb.rpc("claim_pname", { p_pname: pn, p_slot: curSlot, p_is_rename: true });
    if (error) throw error;
    MY_PN[curSlot] = pn;
    S.name = pn;
    saveGame(); renderTop(); renderPanel();
    log(`🪪 名字修改成功：存档槽${curSlot} →「${pn}」（排行榜与玩家市场将显示新名字）`);
  } catch (e) {
    log("❌ 修改失败：" + (e.message || e));
    pmSqlHint(e);
  }
}
/* ★ 榜单刷新：服务端 pg_cron 每小时整点全量重算（权威）；此处仅作客户端兜底，
   每账号每槽每小时最多一次；force=true 立即刷新当前槽（转生用） */
const LB_REFRESH_MS = 3600*1000;
function tryLbRefresh(force) {
  if (!CLOUD_ON() || CUR === "guest" || !LOGIN_UID) return;
  const key = "mr_lb_t_" + CUR + "_" + curSlot;
  const last = +(localStorage.getItem(key) || 0);
  if (!force && Date.now() - last < LB_REFRESH_MS) return;
  trySetItem(key, String(Date.now()));
  try {
    // sb.rpc() 返回惰性 thenable，必须调用 .then() 才会真正发出请求
    sb.rpc("refresh_leaderboard", { p_slot: curSlot }).then(
      () => {},
      (e) => { log("⚠️ 榜单刷新失败（服务端整点任务仍会兜底）：" + ((e && e.message) || e)); }
    );
  } catch (e) {}
}

async function cloudSave() {
  if (!CLOUD_ON() || CUR === "guest" || !LOGIN_UID) return;
  const snapCur = CUR, snapSlot = curSlot, snapUid = LOGIN_UID;
  const raw = localStorage.getItem(saveKeyOf(snapCur, snapSlot)) || ((typeof BOOT_SAVE === "string" && BOOT_SAVE) ? BOOT_SAVE : "");
  if (!raw) return;
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (e) { return; }
  const bareS = unwrapSlot(parsed && parsed.S ? parsed.S : parsed);
  if (!bareS || !bareS.skills) return;
  const id = await cloudUid();
  if (!LOGGED_IN || CUR !== snapCur || curSlot !== snapSlot || LOGIN_UID !== snapUid) return;
  // 会话与登录账号不一致时绝不上传，否则会把当前账号的进度写进上一个账号的 saves 行
  if (!id || id !== snapUid) {
    log("⚠️ 云端身份与当前账号不一致，已跳过本次同步（防止串档）");
    return;
  }
  let doc = { slots: {} };
  let cloudReadOK = false;
  try {
    const { data, error } = await sb.from("saves").select("name,data").eq("id", id).maybeSingle();
    if (!LOGGED_IN || CUR !== snapCur || curSlot !== snapSlot || LOGIN_UID !== snapUid) return;
    if (!error) {
      // ★ 归属校验：同一 uid 的云端行若属于另一个用户名，说明会话/缓存串了，绝不上传覆盖
      if (data && data.name && snapCur && String(data.name).trim().toLowerCase() !== String(snapCur).trim().toLowerCase()) {
        log(`⚠️ 云端存档归属「${data.name}」与当前账号「${snapCur}」不一致，已跳过本次同步（防止串档）`);
        return;
      }
      cloudReadOK = true;   // 空档（data=null）也算读取成功
      if (data && data.data) {
        if (data.data.spd10) { doc.spd10 = 1; setSpd10Account(); }   // 云端账号级解锁回写本地
        if (data.data.slots) doc.slots = data.data.slots;
        else if (data.data.S) doc.slots = { 1: unwrapSlot(data.data.S) };
      }
    }
  } catch (e) {}
  // 读失败时若继续 upsert，会把云端另外两个槽的存档一起抹掉
  if (!cloudReadOK) {
    log("⚠️ 云端存档读取失败，已跳过本次同步以避免覆盖其他存档槽");
    return;
  }
  /* ★ 连同全局装备 uid 一起上传：旧版只传 S，云端回读后 uid 归 1，会让新掉落与旧装备 uid 撞车，
     表现为升级/分解/穿戴作用到另一件装备上（玩家感知为“存档串了”） */
  doc.slots[snapSlot] = { S: bareS, uid: Math.max(1, Math.floor(Math.max(uid || 1, (parsed && parsed.uid) || 1))) };
  if (spd10Unlocked()) doc.spd10 = 1;   // 账号级：放在 data 顶层，不属于任何存档槽
  const { error } = await sb.from("saves").upsert({ id, name: snapCur, data: doc, version: 1 });
  if (error) sbErr(error);
  else {
    log("☁️ 存档已同步到云端（槽" + curSlot + "）");
    tryLbRefresh();
  }
  maybeBackup(id);
}
async function maybeBackup(id) {
  try {
    const key = "mr_bk_" + CUR;
    const last = +(localStorage.getItem(key) || 0);
    const now = Date.now();
    if (last !== 0 && now - last < 6*3600*1000) return;
    if (!trySetItem(key, String(now))) return;   /* 写不进就不做后续备份，避免异常 */
    const { data } = await sb.from("saves").select("data").eq("id", id).maybeSingle();
    if (!data || !data.data) return;
    const { error } = await sb.from("save_backups").insert({ id: id, name: CUR, data: data.data });
    if (!error) log("🗂️ 已创建云端存档快照（用于管理员回档）");
    try { await sb.from("save_backups").delete().lt("created_at", new Date(now - 3*86400*1000).toISOString()); } catch (e) {}
  } catch (e) {}
}

async function cloudFetch() {
  if (!CLOUD_ON() || !LOGIN_UID) return null;
  const id = await cloudUid();
  // 会话与登录账号不一致时绝不读取，否则会把上一个账号的存档灌进新账号
  if (!id || id !== LOGIN_UID) {
    log("⚠️ 云端身份与当前账号不一致，已跳过云存档读取（防止串档）");
    return null;
  }
  const { data, error } = await sb.from("saves").select("id,name,data,updated_at").eq("id", id).maybeSingle();
  if (error) { sbErr(error); return null; }
  if (!data || !data.data) return null;
  // ★ 二次归属校验：即便 uid 校验通过，云端行用户名与当前账号不符也拒绝加载
  if (data.name && CUR && String(data.name).trim().toLowerCase() !== String(CUR).trim().toLowerCase()) {
    log(`⚠️ 云端存档属于「${data.name}」，与当前账号「${CUR}」不一致，已拒绝加载（防止串档）`);
    return null;
  }
  return data;
}

function slotData(n) {
  let local = null;
  let lraw = localStorage.getItem(saveKeyOf(CUR, n));
  if (!lraw && n === 1) lraw = localStorage.getItem(saveKeyOf(CUR));
  if (lraw) {
    try {
      const d = JSON.parse(lraw);
      local = unwrapSlot(d.S != null ? d.S : d);
      if (local && !local.skills) local = null;
    } catch (e) { local = null; }
  }
  let cloud = null;
  if (SLOTDOC) {
    let cv = null;
    if (SLOTDOC.slots) cv = SLOTDOC.slots[n];
    else if (n === 1 && SLOTDOC.S) cv = SLOTDOC.S;
    if (cv) { cloud = unwrapSlot(cv); if (cloud && !cloud.skills) cloud = null; }
  }
  return { local, cloud, hasLocal: !!lraw };
}
function slotUse(n) {
  const d = slotData(n);
  if (d.local && d.cloud) return (d.cloud.lastTick || 0) >= (d.local.lastTick || 0) ? d.cloud : d.local;
  return d.cloud || d.local;
}
/* 云端该槽保存的全局装备 uid；旧版裸 S 没有 uid 时按最大装备 uid+1 续号 */
function slotUid(n) {
  if (!SLOTDOC) return 0;
  let cv = SLOTDOC.slots ? SLOTDOC.slots[n] : (n === 1 ? SLOTDOC.S : null);
  if (!cv || typeof cv !== "object") return 0;
  if (cv.uid != null && isFinite(cv.uid)) return Math.max(1, Math.floor(cv.uid));
  const s = unwrapSlot(cv);
  return s ? maxEqUid(s) + 1 : 0;
}
async function showSlotPicker() {
  try {
    SLOTDOC = null;
    if (CLOUD_ON() && CUR !== "guest") {
      const res = await cloudFetch();
      if (res && res.data) {
        SLOTDOC = res.data;
        if (res.data.spd10) setSpd10Account();   // 跨设备：云端账号级解锁
      }
    }
    migrateSpd10Account();                       // 兼容旧版：任一槽已解锁即升级为账号级
    let h = "";
    for (let n = 1; n <= SLOT_MAX; n++) {
      const d = slotData(n);
      const use = slotUse(n);
      let info = '<span style="color:#889">—— 空存档槽 ——</span>';
      if (d.hasLocal && !d.local) info = '<span style="color:#f66">⚠️ 本地数据损坏（可删除重开）</span>';
      else if (use) {
        const tl = use.skills ? Object.values(use.skills).reduce((a,s)=>a+(s.lv||1),0) : 0;
        const src = (d.local && d.cloud) ? ((d.cloud.lastTick||0) >= (d.local.lastTick||0) ? "☁️云端" : "💾本地") : (d.cloud ? "☁️云端" : "💾本地");
        const t = new Date(use.lastTick || 0).toLocaleString();
        info = `👤 <b>${use.name || "-"}</b>｜总等级 <b style="color:#ffd479">${tl}</b>｜💰${dnum(use.gold||0)}｜🌀${use.reb||0}转｜🌌当世${use.lifeBest||0}层<br><span class="info">${src}保存于 ${t}</span>`;
      }
      h += `<div class="row" style="background:#1c2036;flex-direction:column;align-items:stretch">`
        +`<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span class="name" style="color:#8af">存档槽 ${n}</span></div>`
        +`<div class="info" style="margin:2px 0">${info}</div>`
        +`<div style="display:flex;gap:6px">`
        +`<button class="act sm" style="background:#2a5;flex:1" onclick="chooseSlot(${n})">${use?"▶ 进入":"➕ 新存档"}</button>`
        +`<button class="act sm" style="background:#e55" ${(use || d.hasLocal)?"":"disabled"} onclick="deleteSlot(${n})">🗑️ 删除存档</button>`
        +`</div></div>`;
    }
    $("slotBody").innerHTML = h;
    hideAuth();
    $("slotPick").style.display = "flex";
  } catch (e) {
    console.error("存档选择页异常", e);
    try { log("⚠️ 存档选择页异常，已自动进入存档槽1：" + (e.message || e)); } catch (e2) {}
    try { $("slotPick").style.display = "none"; } catch (e2) {}
    curSlot = 1;
    if (CUR) trySetItem("mr_slot_" + CUR, "1");
    enterGame();
  }
}
function chooseSlot(n) {
  const d = slotData(n);
  const use = slotUse(n);
  if (use && use === d.cloud && (!d.local || (use.lastTick||0) > (d.local.lastTick||0))) {
    /* 优先用云端保存的 uid；旧云端裸档或本地旧档则按装备最大 uid 续号，避免新装备 uid 从 1 重开 */
    let useUid = slotUid(n);
    if (!useUid) {
      const lraw = localStorage.getItem(saveKeyOf(CUR, n));
      if (lraw) { try { const ld = JSON.parse(lraw); useUid = Math.max(1, Math.floor(ld.uid) || 1); } catch (e) {} }
    }
    if (!useUid) useUid = maxEqUid(use) + 1;
    const payload = JSON.stringify({ S: use, uid: useUid });
    /* ★ 配额安全写入：写不进就放内存兜底，绝不中断进入游戏流程 */
    if (!safeSetItem(saveKeyOf(CUR, n), payload)) BOOT_SAVE = payload;
  }
  curSlot = n;
  trySetItem("mr_slot_" + CUR, String(n));   /* ★ 配额满时不抛错，保证 enterGame 一定执行 */
  $("slotPick").style.display = "none";
  enterGame();
  if (typeof lbFetch === "function") lbFetch(true);   // 切槽后立即按新槽重拉榜单
}
async function deleteSlot(n) {
  const d = slotData(n);
  if (!d.hasLocal && !d.cloud) return;
  const nm = (slotUse(n) || {}).name || ("存档槽" + n);
  if (!confirm(`⚠️ 确认删除【存档槽 ${n}】「${nm}」？\n\n本地与云端该槽存档都将被删除，此操作不可恢复！\n（建议先在游戏内「💾导出」备份）`)) return;
  localStorage.removeItem(saveKeyOf(CUR, n));
  if (n === 1) localStorage.removeItem(saveKeyOf(CUR));
  if (CLOUD_ON() && CUR !== "guest" && SLOTDOC) {
    if (!SLOTDOC.slots) SLOTDOC = { slots: { 1: SLOTDOC.S ? unwrapSlot(SLOTDOC.S) : null }, spd10: SLOTDOC.spd10 || 0 };
    SLOTDOC.slots[n] = null;
    if (spd10Unlocked()) SLOTDOC.spd10 = 1;   // 删槽不影响账号级解锁标记
    const id = await cloudUid();
    if (!id || id !== LOGIN_UID) {
      log("⚠️ 云端身份与当前账号不一致，已跳过云端删槽（防止误删其他账号存档）");
    } else {
      const { error } = await sb.from("saves").upsert({ id, name: CUR, data: SLOTDOC, version: 1 });
      if (error) sbErr(error); else log(`🗑️ 云端存档槽 ${n} 已删除`);
    }
  }
  log(`🗑️ 本地存档槽 ${n} 已删除`);
  showSlotPicker();
}
function resetSlot() {
  if (!confirm(`确认清空当前存档槽（槽${curSlot}）并重新开始？\n\n云端该槽也会被覆盖为新档，不可恢复！\n⚠️ 注意：排行榜的累计成绩保留在云端榜单中，不会随清档消失。`)) return;
  localStorage.removeItem(saveKeyOf(CUR, curSlot));
  if (curSlot === 1) localStorage.removeItem(saveKeyOf(CUR));
  newGameState(); giveStarterGear(); refreshTasks(true); saveGame._t = 0; saveGame(); render();
  log(`🗑️ 存档槽 ${curSlot} 已重置，重新开始`);
}

