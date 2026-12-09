-- Two trust levels for shared numbers:
--   cli   = measured by `npx tokencast bench` (counts toward Measured and Verified)
--   paste = typed or pasted on the website from Ollama / LM Studio / llama.cpp output
--           (shown as Reported, never counts toward Verified)

alter table public.runs add column if not exists source text not null default 'cli'
  check (source in ('cli', 'paste'));

drop view if exists public.setup_stats;
create view public.setup_stats as
with ok as (
  select * from public.runs
  where status = 'ok' and source = 'cli' and hardware_id is not null and model_id is not null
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

-- Pasted numbers, summarised per machine + model + precision (all engines together).
create view public.reported_stats as
select hardware_id, model_id, bits,
       percentile_cont(0.5) within group (order by gen_tps)::numeric(8,2) as median_tps,
       count(*)                    as runs,
       count(distinct device_hash) as devices,
       max(created_at)             as last_run_at
from public.runs
where status = 'ok' and source = 'paste' and hardware_id is not null and model_id is not null
group by hardware_id, model_id, bits;

grant select on public.setup_stats, public.reported_stats to anon, authenticated, service_role;
