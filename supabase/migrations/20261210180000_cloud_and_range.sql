-- Cloud GPUs (Kaggle, Colab) and the speed range.
--
-- 1. Cloud machines never become Verified. Every cloud session is a fresh machine on a fresh
--    network, so one person could look like three. Their setups stay at Measured.
-- 2. On cloud machines, runs that spilled into RAM count too. The host (RAM, CPU) is the same
--    for everyone, so those numbers are comparable. min_vram_share says how much was on the GPU.
-- 3. min_tps / max_tps were already there; the website now shows them as a range.

create table if not exists public.cloud_hardware (
  id   text primary key,          -- hardware.json id
  note text
);
alter table public.cloud_hardware enable row level security;   -- read only through the view
insert into public.cloud_hardware (id, note) values ('t4', 'Tesla T4 on Kaggle and Colab')
  on conflict (id) do nothing;

drop view if exists public.setup_stats;
create view public.setup_stats as
with ok as (
  select r.*, (r.hardware_id in (select id from public.cloud_hardware)) as cloud
  from public.runs r
  where r.status = 'ok' and r.source = 'cli' and r.hardware_id is not null and r.model_id is not null
),
fit as (
  select * from ok where vram_share is null or vram_share >= 0.98 or cloud
),
g as (
  select hardware_id, model_id, bits, engine,
         percentile_cont(0.5) within group (order by gen_tps)::numeric(8,2) as median_tps,
         count(*)                    as runs,
         count(distinct device_hash) as devices,
         min(gen_tps)                as min_tps,
         max(gen_tps)                as max_tps,
         max(created_at)             as last_run_at,
         min(vram_share)             as min_vram_share,
         bool_or(cloud)              as cloud
  from fit group by hardware_id, model_id, bits, engine
)
select g.*,
       a.agreeing_devices,
       (not g.cloud and a.agreeing_devices >= 3 and a.agreeing_networks >= 3) as verified
from g
cross join lateral (
  select count(distinct o.device_hash)                        as agreeing_devices,
         count(distinct coalesce(o.ip_hash, o.device_hash))   as agreeing_networks
  from fit o
  where o.hardware_id = g.hardware_id and o.model_id = g.model_id
    and o.bits is not distinct from g.bits and o.engine = g.engine
    and o.gen_tps between g.median_tps * 0.85 and g.median_tps * 1.15
) a;

grant select on public.setup_stats to anon, authenticated, service_role;
