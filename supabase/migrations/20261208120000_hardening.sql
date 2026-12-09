-- Open-community hardening:
--  * a salted hash of the uploader's network, for daily limits (the IP itself is never stored)
--  * Verified now needs 3 machines on 3 different networks, so one person can't fake it
--    by generating new device keys.

alter table public.runs add column if not exists ip_hash text;
create index if not exists runs_ip_time_idx on public.runs (ip_hash, created_at desc);

drop view if exists public.setup_stats;
create view public.setup_stats as
with ok as (
  select * from public.runs
  where status = 'ok' and hardware_id is not null and model_id is not null
    and (vram_share is null or vram_share >= 0.98)
),
g as (
  select hardware_id, model_id, bits, engine,
         percentile_cont(0.5) within group (order by gen_tps)::numeric(8,2) as median_tps,
         count(*)                    as runs,
         count(distinct device_hash) as devices,
         min(gen_tps)                as min_tps,
         max(gen_tps)                as max_tps,
         max(created_at)             as last_run_at
  from ok group by hardware_id, model_id, bits, engine
)
select g.*,
       a.agreeing_devices,
       (a.agreeing_devices >= 3 and a.agreeing_networks >= 3) as verified
from g
cross join lateral (
  select count(distinct o.device_hash)                        as agreeing_devices,
         count(distinct coalesce(o.ip_hash, o.device_hash))   as agreeing_networks
  from ok o
  where o.hardware_id = g.hardware_id and o.model_id = g.model_id
    and o.bits is not distinct from g.bits and o.engine = g.engine
    and o.gen_tps between g.median_tps * 0.85 and g.median_tps * 1.15
) a;

grant select on public.setup_stats to anon, authenticated;
