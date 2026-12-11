-- Security Advisor fixes (11 Dec 2026).
--
-- 1. ERROR "Security Definer View" on setup_stats. The view had to read the private runs table
--    with its owner's rights. Now the rights sit in a function in a schema the API doesn't
--    expose (private), and the public view is an ordinary security-invoker view over it.
--    Same columns, same numbers; the public key still sees only the summary.
-- 2. WARN "Function Search Path Mutable" on the 4 review functions: pin search_path to ''
--    (every name inside them is already schema-qualified).
-- 3. Old website pastes: only the CLI can share now, so the runs table accepts source 'cli' only.

-- 1 ---------------------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.setup_stats_rows()
returns table (
  hardware_id text, model_id text, bits smallint, engine text,
  median_tps numeric, runs bigint, devices bigint, min_tps numeric, max_tps numeric,
  last_run_at timestamptz, min_vram_share numeric, cloud boolean,
  agreeing_devices bigint, verified boolean
)
language sql stable security definer set search_path = ''
as $$
  with ok as (
    select r.*, (r.hardware_id in (select c.id from public.cloud_hardware c)) as is_cloud
    from public.runs r
    where r.status = 'ok' and r.source = 'cli' and r.hardware_id is not null and r.model_id is not null
  ),
  fit as (
    select * from ok where vram_share is null or vram_share >= 0.98 or is_cloud
  ),
  g as (
    select hardware_id, model_id, bits, engine,
           (percentile_cont(0.5) within group (order by gen_tps))::numeric(8,2) as median_tps,
           count(*)                    as runs,
           count(distinct device_hash) as devices,
           min(gen_tps)                as min_tps,
           max(gen_tps)                as max_tps,
           max(created_at)             as last_run_at,
           min(vram_share)             as min_vram_share,
           bool_or(is_cloud)           as cloud
    from fit group by hardware_id, model_id, bits, engine
  )
  select g.hardware_id, g.model_id, g.bits, g.engine, g.median_tps, g.runs, g.devices, g.min_tps, g.max_tps,
         g.last_run_at, g.min_vram_share, g.cloud,
         a.agreeing_devices,
         (not g.cloud and a.agreeing_devices >= 3 and a.agreeing_networks >= 3) as verified
  from g
  cross join lateral (
    select count(distinct o.device_hash)                      as agreeing_devices,
           count(distinct coalesce(o.ip_hash, o.device_hash)) as agreeing_networks
    from fit o
    where o.hardware_id = g.hardware_id and o.model_id = g.model_id
      and o.bits is not distinct from g.bits and o.engine = g.engine
      and o.gen_tps between g.median_tps * 0.85 and g.median_tps * 1.15
  ) a;
$$;
revoke all on function private.setup_stats_rows() from public;
grant execute on function private.setup_stats_rows() to anon, authenticated, service_role;

drop view if exists public.setup_stats;
create view public.setup_stats with (security_invoker = true) as
  select * from private.setup_stats_rows();
grant select on public.setup_stats to anon, authenticated, service_role;

-- 2 ---------------------------------------------------------------------------------------
alter function public.approve_run(uuid)         set search_path = '';
alter function public.hide_run(uuid)            set search_path = '';
alter function public.block_device(uuid, text)  set search_path = '';
alter function public.block_network(uuid, text) set search_path = '';

-- 3 ---------------------------------------------------------------------------------------
update public.runs set source = 'cli' where source is null;
alter table public.runs drop constraint if exists runs_source_check;
alter table public.runs add constraint runs_source_check check (source = 'cli');
