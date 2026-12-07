-- Tokencast: shared benchmark runs and the per-setup summary the website reads.

create table public.runs (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  device_hash    text not null,              -- sha256 of the CLI's random device key; never the key itself
  cli_version    text,
  os             text,
  gpu_name       text not null,
  hardware_id    text,                       -- id from hardware.json, null if unknown GPU
  vram_gb        numeric(6,1),
  ram_gb         numeric(6,1),
  driver         text,
  engine         text not null check (engine in ('ollama', 'llama.cpp', 'lmstudio')),
  engine_version text,
  model_id       text,                       -- id from models.json, null if unknown model
  model_tag      text not null,              -- e.g. llama3.1:8b
  bits           smallint check (bits between 2 and 32),
  quant          text,                       -- e.g. Q4_K_M
  ctx            integer,
  gen_tps        numeric(8,2) not null check (gen_tps > 0 and gen_tps < 5000),
  prompt_tps     numeric(10,1),
  runs           jsonb not null default '[]'::jsonb,
  vram_share     numeric(4,3),               -- share of the model on the GPU; < 0.98 means it spilled
  estimate_tps   numeric(8,2),
  status         text not null default 'ok' check (status in ('ok', 'outlier', 'hidden'))
);

create index runs_setup_idx on public.runs (hardware_id, model_id, bits, engine) where status = 'ok';
create index runs_device_time_idx on public.runs (device_hash, created_at desc);

-- Raw rows are private: only the submit-run function (service role) writes or reads them.
alter table public.runs enable row level security;
revoke all on public.runs from anon, authenticated;

-- One row per setup (machine + model + precision + engine).
-- median_tps ignores the odd broken run; verified = 3+ different machines within 15% of the median.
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
       a.agreeing_devices >= 3 as verified
from g
cross join lateral (
  select count(distinct o.device_hash) as agreeing_devices
  from ok o
  where o.hardware_id = g.hardware_id and o.model_id = g.model_id
    and o.bits is not distinct from g.bits and o.engine = g.engine
    and o.gen_tps between g.median_tps * 0.85 and g.median_tps * 1.15
) a;

-- The website reads the summary with the public anon key. It never sees device hashes.
grant select on public.setup_stats to anon, authenticated;
