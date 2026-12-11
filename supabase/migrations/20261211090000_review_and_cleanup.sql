-- Review held runs, block bad actors, and remove the old website-paste path.
--
-- Everything here is for the project owner in the Supabase SQL editor. None of it is
-- readable or callable with the public (publishable) key.
--
--   select * from review_queue;                       -- runs held for a look
--   select approve_run('<run id>');                   -- show it after all
--   select hide_run('<run id>');                      -- keep it hidden for good
--   select block_device('<run id>', 'fake numbers');  -- refuse future runs from that machine
--   select block_network('<run id>', 'spam');         -- ...or from that network

-- 1. The website no longer takes typed-in numbers.
drop view if exists public.reported_stats;

-- 2. Machines and networks whose runs are refused (salted hashes, never raw keys or IPs).
create table if not exists public.blocked (
  hash       text primary key,
  kind       text not null check (kind in ('device', 'network')),
  reason     text,
  created_at timestamptz not null default now()
);
alter table public.blocked enable row level security;
revoke all on public.blocked from anon, authenticated;
grant select on public.blocked to service_role;           -- the upload function checks it

-- 3. The queue: held runs with how far they were from the forecast.
create or replace view public.review_queue as
select r.id, r.created_at, r.gpu_name, r.hardware_id, r.model_tag, r.model_id, r.engine, r.bits, r.ctx,
       r.gen_tps, r.estimate_tps,
       case when r.estimate_tps > 0 then round(r.gen_tps / r.estimate_tps, 2) end as ratio,
       r.vram_share, r.cli_version,
       left(r.device_hash, 10) as device,
       left(r.ip_hash, 10)     as network,
       (select count(*) from public.runs x where x.device_hash = r.device_hash) as runs_from_device,
       (select count(*) from public.runs x where x.hardware_id = r.hardware_id and x.model_id = r.model_id
          and x.status = 'ok') as ok_runs_for_setup
from public.runs r
where r.status = 'outlier'
order by r.created_at desc;
revoke all on public.review_queue from anon, authenticated;

-- 4. Owner actions. Supabase lets anon run new functions by default, so revoke that.
create or replace function public.approve_run(run_id uuid) returns text
language sql as $$
  update public.runs set status = 'ok' where id = run_id and status = 'outlier' returning 'approved ' || id::text;
$$;
create or replace function public.hide_run(run_id uuid) returns text
language sql as $$
  update public.runs set status = 'hidden' where id = run_id returning 'hidden ' || id::text;
$$;
create or replace function public.block_device(run_id uuid, why text default null) returns text
language sql as $$
  update public.runs set status = 'hidden' where device_hash = (select device_hash from public.runs where id = run_id);
  insert into public.blocked (hash, kind, reason)
    select device_hash, 'device', why from public.runs where id = run_id
    on conflict (hash) do update set reason = excluded.reason
  returning 'blocked device ' || left(hash, 10);
$$;
create or replace function public.block_network(run_id uuid, why text default null) returns text
language sql as $$
  insert into public.blocked (hash, kind, reason)
    select ip_hash, 'network', why from public.runs where id = run_id and ip_hash is not null
    on conflict (hash) do update set reason = excluded.reason
  returning 'blocked network ' || left(hash, 10);
$$;
revoke all on function public.approve_run(uuid), public.hide_run(uuid),
  public.block_device(uuid, text), public.block_network(uuid, text) from public, anon, authenticated;

-- 5. Kaggle's two-card machine is a cloud machine too.
insert into public.cloud_hardware (id, note) values ('t4x2', 'Kaggle GPU T4 x2, measured with --gpus all')
  on conflict (id) do nothing;
