-- Show laptop and desktop runs that spilled into RAM (13 Dec 2026).
--
-- Before: on laptops and desktops, a run where the model didn't fully fit on the card was kept
-- but never shown. An RTX 4050 Laptop (6 GB) running Llama 3.1 8B always spills, so its two
-- real runs (21.2 tok/s) stayed hidden and the site kept showing the formula's guess.
-- Now: when a setup has no run that fit, its spilled runs are shown (the site marks them Cloudy
-- with the share that was on the GPU). When some runs of a setup did fit, those are used and a
-- spilled one (for example, another app was holding video memory) is still left out.
-- Same columns as before, so the public view doesn't change.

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
    -- runs that fit on the card; on cloud machines every run; and on laptops and desktops the
    -- runs that spilled into RAM when nobody has a run of that setup that fit (the model is
    -- simply too big for the card, so spilling is the real-world speed, shown as Cloudy)
    select o.* from ok o
    where o.vram_share is null or o.vram_share >= 0.98 or o.is_cloud
       or not exists (
         select 1 from ok f
         where f.hardware_id = o.hardware_id and f.model_id = o.model_id
           and f.bits is not distinct from o.bits and f.engine = o.engine
           and (f.vram_share is null or f.vram_share >= 0.98))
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
