-- ============================================================
-- ★ 银河牧场 · 全服游戏数据清空脚本（配合「数值缩小 100 倍 / 清档重来」）
-- ------------------------------------------------------------
-- 用途：把云端所有玩家的存档、排行榜、玩家市场、名字注册表、配置全部清空，
--       让所有玩家以新数值口径从零开始。表结构、函数、策略全部保留，
--       不需要重建数据库。
--
-- 用法：Supabase Dashboard → 左侧 SQL Editor → New query →
--       粘贴本文件全部内容 → 点 Run（右下角）。
--
-- ⚠️ 警告：本操作【不可恢复】。执行前请在 Dashboard → Database →
--       Backups 手动做一次备份，或先下载存档表到本地。
-- ============================================================

-- 0) 可选：关闭触发器/定时任务，避免清空过程中排行榜被自动重算写回
--    （pg_cron 任务需要单独暂停，见文件末尾「可选」段落）
-- SELECT cron.unschedule('lb_hourly_all');   -- 如确认要永久停用整点刷新再取消注释

-- 1) 清空全部业务数据表（表结构保留）
TRUNCATE TABLE public.saves;            -- 云存档（含所有存档槽）
TRUNCATE TABLE public.save_backups;     -- 管理员回档备份
TRUNCATE TABLE public.logins;           -- 登录会话/强制下线标记
TRUNCATE TABLE public.leaderboard;      -- 荣誉排行榜（累计层数/等级）
TRUNCATE TABLE public.market_orders;    -- 玩家市场挂单（全部状态）
TRUNCATE TABLE public.pname_registry;   -- 全服唯一玩家名字注册表
TRUNCATE TABLE public.game_config;      -- 全局配置（若你希望保留配置，注释掉本行）

-- 说明：TRUNCATE 会重置各表的自增序列（identity/serial），
--       市场挂单 id 从 1 重新开始，符合「清档重来」预期。

-- 2) 验证：确认各表已归零（执行后应全部返回 0）
-- SELECT 'saves' t, count(*) n FROM public.saves
-- UNION ALL SELECT 'save_backups', count(*) FROM public.save_backups
-- UNION ALL SELECT 'logins', count(*) FROM public.logins
-- UNION ALL SELECT 'leaderboard', count(*) FROM public.leaderboard
-- UNION ALL SELECT 'market_orders', count(*) FROM public.market_orders
-- UNION ALL SELECT 'pname_registry', count(*) FROM public.pname_registry
-- UNION ALL SELECT 'game_config', count(*) FROM public.game_config;

-- ============================================================
-- 可选 A：连登录账号一起清空（auth.users）
-- ------------------------------------------------------------
-- 上面 1) 只清游戏数据，账号本身还在——玩家用原账号密码登录即可重新开档（推荐）。
-- 若你希望所有账号密码也作废、玩家必须重新注册，取消下面注释执行：
--
-- DELETE FROM auth.users;
-- ⚠️ 这会删除所有用户，无法恢复；且 Supabase 免费版对 auth.users 的
--    直接写操作可能受限，建议在 Dashboard → Authentication → Users 页面批量删除。
-- ⚠️ 删除 auth.users 后，pname_registry 若设置了指向用户的外键，
--    需先执行上面 1) 清空 pname_registry 再删用户（本脚本已按此顺序）。

-- ============================================================
-- 可选 B：暂停排行榜整点刷新（当前端也未实现新榜前可临时停用）
-- ------------------------------------------------------------
-- 若之前执行过 leaderboard_hourly.sql 注册了 pg_cron 任务：
--   SELECT jobid, jobname, schedule FROM cron.job WHERE jobname LIKE 'lb%';
--   SELECT cron.unschedule('lb_hourly_all');   -- 停掉整点刷新
-- 恢复时重新执行 leaderboard_hourly.sql 末尾的 cron.schedule 即可。
-- ============================================================
