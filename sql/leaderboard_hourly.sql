-- ============================================================
-- 银河牧场 · 排行榜改造（方案C：每存档槽独立上榜 + 每小时整点全局刷新）
-- 执行位置：Supabase → SQL Editor（postgres 角色），整份一次性执行，可重复执行（幂等）
-- 前置：Dashboard → Database → Extensions 启用 pg_cron（第 0 步会自动尝试）
-- 影响：重建 public.refresh_leaderboard(p_slot)；leaderboard 主键改为 (user_id, slot)
-- ============================================================

-- 0) 定时扩展
create extension if not exists pg_cron;

-- 1) 表改造：每槽一行。已有数据归入槽 1，不丢失
alter table public.leaderboard add column if not exists slot integer not null default 1;
alter table public.leaderboard drop constraint if exists leaderboard_pkey;
alter table public.leaderboard add constraint leaderboard_pkey primary key (user_id, slot);

-- 2) 内部工具：解包历史存档格式（{S} / {S,uid} / 双层 / 裸 S）
create or replace function public.lb_unwrap(p jsonb)
returns jsonb language plpgsql immutable set search_path = public, pg_temp as $$
declare
  x jsonb := p;
  i integer := 0;
begin
  while x is not null and jsonb_typeof(x) = 'object'
        and x ? 'S' and jsonb_typeof(x -> 'S') = 'object' and i < 4 loop
    x := x -> 'S';
    i := i + 1;
  end loop;
  return x;
end $$;

-- 取指定槽的裸存档；兼容 {slots:{1,2,3}} / {S} / 裸 S（后两者仅槽 1）
create or replace function public.lb_slot_doc(p_data jsonb, p_slot integer)
returns jsonb language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then return null; end if;
  if p_data ? 'slots' then
    return public.lb_unwrap(p_data -> 'slots' -> p_slot::text);
  end if;
  if p_slot = 1 and (p_data ? 'S') then
    return public.lb_unwrap(p_data -> 'S');
  end if;
  if p_slot = 1 and (p_data ? 'skills') then
    return public.lb_unwrap(p_data);
  end if;
  return null;
end $$;

-- 安全取整：非法值/超大值不会让整份刷新中断
create or replace function public.lb_json_int(p_obj jsonb, p_key text)
returns integer language plpgsql immutable set search_path = public, pg_temp as $$
declare v text;
begin
  v := p_obj ->> p_key;
  if v is null or v !~ '^-?[0-9]+$' then return 0; end if;
  return least(greatest(v::numeric, 0), 2147483647)::integer;
end $$;

-- 3) 单槽写入：成绩单调不减（清档 / 回档 / 删槽不抹除终身累计）
--    仅当成绩或名字实际变化时才更新 updated_at，保留「同分按达成先后」的排序语义
create or replace function public.lb_upsert_slot(
  p_uid uuid, p_slot integer, p_s jsonb, p_account_name text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_floor integer; v_lv integer; v_reb integer; v_name text;
  v_ofloor integer := 0; v_olv integer := 0; v_oreb integer := 0;
begin
  if p_s is null or jsonb_typeof(p_s) <> 'object' or not (p_s ? 'skills') then return; end if;
  v_floor := public.lb_json_int(p_s, 'cumFloor');
  v_lv    := public.lb_json_int(p_s, 'cumLv');
  v_reb   := public.lb_json_int(p_s, 'reb');

  select r.pname into v_name
    from public.pname_registry r
   where r.user_id = p_uid and r.slot = p_slot
   order by r.renamed_at desc nulls last, r.created_at desc
   limit 1;
  -- 不回退 saves.name（账号名）：账号名对所有槽相同，会让多个槽串成同一个名字
  v_name := coalesce(
    nullif(v_name, ''), nullif(p_s ->> 'name', ''),
    '访客' || (((hashtext(p_uid::text || '#' || p_slot::text))::bigint % 10000 + 10000) % 10000)::text
  );

  select cum_floor, cum_lv, reb into v_ofloor, v_olv, v_oreb
    from public.leaderboard where user_id = p_uid and slot = p_slot;
  if found then
    v_floor := greatest(v_floor, v_ofloor);
    v_lv    := greatest(v_lv, v_olv);
    v_reb   := greatest(v_reb, v_oreb);
  end if;

  insert into public.leaderboard (user_id, slot, name, cum_floor, cum_lv, reb, updated_at)
  values (p_uid, p_slot, v_name, v_floor, v_lv, v_reb, now())
  on conflict (user_id, slot) do update set
      name       = excluded.name,
      cum_floor  = excluded.cum_floor,
      cum_lv     = excluded.cum_lv,
      reb        = excluded.reb,
      updated_at = now()
  where public.leaderboard.name      is distinct from excluded.name
     or public.leaderboard.cum_floor is distinct from excluded.cum_floor
     or public.leaderboard.cum_lv    is distinct from excluded.cum_lv
     or public.leaderboard.reb       is distinct from excluded.reb;
end $$;

-- 4) 单人单槽 RPC：供前端转生强制刷新 / 客户端兜底调用（保持原名与原参数 p_slot）
--    先删同名旧函数，避免返回类型不同导致 create or replace 失败
do $$
declare r record;
begin
  for r in
    select pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'refresh_leaderboard'
  loop
    execute format('drop function public.refresh_leaderboard(%s)', r.args);
  end loop;
end $$;

create function public.refresh_leaderboard(p_slot integer default 1)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid; v_data jsonb; v_name text; v_doc jsonb; v_slot integer;
begin
  v_uid := auth.uid();
  if v_uid is null then return; end if;
  v_slot := least(3, greatest(1, coalesce(p_slot, 1)));
  select s.data, s.name into v_data, v_name from public.saves s where s.id = v_uid;
  if v_data is null then return; end if;
  v_doc := public.lb_slot_doc(v_data, v_slot);
  if v_doc is null then return; end if;
  perform public.lb_upsert_slot(v_uid, v_slot, v_doc, v_name);
end $$;

-- 5) 全量重算：pg_cron 调用，遍历所有账号的 3 个槽；不删除已失效的槽（保留历史累计）
create or replace function public.refresh_leaderboard_all()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record; v_doc jsonb; v_n integer := 0;
begin
  for r in select s.id, s.name, s.data from public.saves s loop
    for i_slot in 1..3 loop
      v_doc := public.lb_slot_doc(r.data, i_slot);
      if v_doc is null or jsonb_typeof(v_doc) <> 'object' or not (v_doc ? 'skills') then
        continue;
      end if;
      perform public.lb_upsert_slot(r.id, i_slot, v_doc, r.name);
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end $$;

-- 6) 权限 + RLS：客户端只能读，写入只能经 SECURITY DEFINER 函数
revoke all on function public.lb_unwrap(jsonb) from public, anon, authenticated;
revoke all on function public.lb_slot_doc(jsonb, integer) from public, anon, authenticated;
revoke all on function public.lb_json_int(jsonb, text) from public, anon, authenticated;
revoke all on function public.lb_upsert_slot(uuid, integer, jsonb, text) from public, anon, authenticated;
revoke all on function public.refresh_leaderboard_all() from public, anon, authenticated;

grant execute on function public.refresh_leaderboard(integer) to anon, authenticated;
grant execute on function public.refresh_leaderboard_all() to service_role;

alter table public.leaderboard enable row level security;
-- 移除任何允许客户端写榜的旧策略：写入只能走上面的 SECURITY DEFINER 函数
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
     where schemaname = 'public' and tablename = 'leaderboard' and cmd <> 'SELECT'
  loop
    execute format('drop policy %I on public.leaderboard', p.policyname);
  end loop;
end $$;
drop policy if exists leaderboard_read_all on public.leaderboard;
create policy leaderboard_read_all on public.leaderboard
  for select to anon, authenticated using (true);

-- 7) 每小时整点全量刷新（UTC 0 分；北京时间为整数时差，同样是整点）
do $$
declare j record;
begin
  for j in select jobid from cron.job where jobname = 'lb_hourly_all' loop
    perform cron.unschedule(j.jobid);
  end loop;
end $$;

select cron.schedule(
  'lb_hourly_all',
  '0 * * * *',
  $$select public.refresh_leaderboard_all()$$
);

-- 8) 首次立即执行 + 通知 PostgREST 重载 schema（新增 slot 列需 reload 才能被 REST 读取）
select public.refresh_leaderboard_all() as refreshed_slots;
notify pgrst, 'reload schema';

-- 9) 执行后自检（按需逐条运行）
-- select jobid, jobname, schedule, active from cron.job where jobname = 'lb_hourly_all';
-- select policyname, cmd, roles from pg_policies where tablename = 'leaderboard';
-- select user_id, slot, name, cum_floor, cum_lv, reb, updated_at from public.leaderboard order by cum_floor desc limit 20;
-- select public.refresh_leaderboard(1);  -- 登录态下验证单人 RPC
