import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

// Runs the real migration in an in-memory Postgres (no Docker needed).
test('setup_stats: median, verified, and spilled/held runs left out', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const ins = (dev, tps, vram = 1, status = 'ok', ip = 'net-' + dev) => db.query(
    `insert into runs (device_hash, ip_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps, vram_share, status)
     values ($1, $5, 'RTX 5060 Laptop', 'l5060', 'ollama', 'l8', 'llama3.1:8b', 4, $2, $3, $4)`, [dev, tps, vram, status, ip]);
  await ins('a', 41); await ins('b', 42);
  let s = (await db.query('select * from setup_stats')).rows[0];
  assert.equal(s.verified, false);            // only 2 machines so far
  await ins('c', 43); await ins('d', 44); await ins('e', 90);
  await ins('f', 9, 0.6);                     // spilled into RAM: not this setup
  await ins('g', 400, 1, 'outlier');          // held for review
  s = (await db.query('select * from setup_stats')).rows[0];
  assert.equal(Number(s.median_tps), 43);     // the broken 90 can't move the median
  assert.equal(s.devices, 5);
  assert.equal(s.agreeing_devices, 4);
  assert.equal(s.verified, true);
});

test('Verified needs 3 networks: many device keys from one place are not enough', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const ins = (dev, ip) => db.query(
    `insert into runs (device_hash, ip_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps)
     values ($1, $2, 'RTX 4090', 'd4090', 'ollama', 'l8', 'llama3.1:8b', 4, 130)`, [dev, ip]);
  for (const d of ['k1', 'k2', 'k3', 'k4']) await ins(d, 'same-house');
  let s = (await db.query('select * from setup_stats')).rows[0];
  assert.equal(s.devices, 4);
  assert.equal(s.verified, false);
  await ins('k5', 'friend-1'); await ins('k6', 'friend-2');
  s = (await db.query('select * from setup_stats')).rows[0];
  assert.equal(s.verified, true);
});

test('only the CLI can share: paste rows are refused, reported_stats is gone', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  await assert.rejects(db.query(`insert into runs (device_hash, ip_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps, source)
                  values ('p1', 'a', 'RTX 5060 Laptop', 'l5060', 'ollama', 'l3b', 'llama3.2:3b', 4, 88, 'paste')`), /runs_source_check/);
  const rep = await db.query(`select to_regclass('public.reported_stats') as v`);
  assert.equal(rep.rows[0].v, null);
});

test('Security Advisor fixes: invoker view, pinned search paths, anon still reads the summary only', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const opt = (await db.query(`select reloptions from pg_class where oid = 'public.setup_stats'::regclass`)).rows[0].reloptions;
  assert.ok(String(opt).includes('security_invoker=true'));
  const paths = (await db.query(`select proname, proconfig from pg_proc where proname in ('approve_run','hide_run','block_device','block_network','setup_stats_rows')`)).rows;
  assert.equal(paths.length, 5);
  for (const p of paths) assert.ok(String(p.proconfig).includes('search_path='), p.proname);
  await db.query(`insert into runs (device_hash, ip_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps)
                  values ('d1', 'n1', 'RTX 5060 Laptop', 'l5060', 'ollama', 'l8', 'llama3.1:8b', 4, 51.5)`);
  await db.exec('grant usage on schema public to anon;');   // Supabase grants this; PGlite doesn't
  await db.exec('set role anon');
  assert.equal(Number((await db.query('select median_tps from setup_stats')).rows[0].median_tps), 51.5);
  await assert.rejects(db.query('select * from runs'), /permission denied/);
  await db.exec('reset role');
});

test('review queue: owner-only, approve and block work', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const ins = (dev, tps, status) => db.query(
    `insert into runs (device_hash, ip_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps, estimate_tps, status)
     values ($1, 'net-' || $1, 'RTX 5060 Laptop', 'l5060', 'ollama', 'l8', 'llama3.1:8b', 4, $2, 45.8, $3) returning id`, [dev, tps, status]);
  const held = (await ins('d1', 90, 'outlier')).rows[0].id;
  const fake = (await ins('d2', 400, 'outlier')).rows[0].id;
  let q = (await db.query('select * from review_queue order by gen_tps')).rows;
  assert.equal(q.length, 2);
  assert.equal(Number(q[0].ratio), 1.97);
  // the public key can't see the queue, the block list or call the actions
  const priv = async (obj, p) => (await db.query(`select has_table_privilege('anon', '${obj}', '${p}') as ok`)).rows[0].ok;
  assert.equal(await priv('public.review_queue', 'select'), false);
  assert.equal(await priv('public.blocked', 'select'), false);
  const fn = (await db.query(`select has_function_privilege('anon', 'public.approve_run(uuid)', 'execute') as ok`)).rows[0].ok;
  assert.equal(fn, false);
  await db.query('select approve_run($1)', [held]);
  assert.equal(Number((await db.query('select median_tps from setup_stats')).rows[0].median_tps), 90);
  await db.query(`select block_device($1, 'fake')`, [fake]);
  assert.equal((await db.query(`select kind from blocked`)).rows[0].kind, 'device');
  assert.equal((await db.query(`select status from runs where id = $1`, [fake])).rows[0].status, 'hidden');
  assert.equal((await db.query('select * from review_queue')).rows.length, 0);
});

test('cloud GPUs: never Verified, and runs that spilled into RAM still count', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const ins = (dev, hw, model, tps, vram) => db.query(
    `insert into runs (device_hash, ip_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps, vram_share)
     values ($1, 'net-' || $1, 'x', $2, 'ollama', $3, 'tag', 4, $4, $5)`, [dev, hw, model, tps, vram]);
  for (const d of ['s1', 's2', 's3', 's4']) await ins(d, 't4', 'l8', 38, 1);       // 4 Kaggle sessions agree
  await ins('s1', 't4', 'g27', 2.5, 0.76); await ins('s2', 't4', 'g27', 2.6, 0.75); // partly in RAM
  await ins('w1', 'l5060', 'g27', 3, 0.5);                                           // laptop spill, nothing fit: shown
  const rows = (await db.query('select * from setup_stats order by hardware_id, model_id')).rows;
  const l8 = rows.find(r => r.hardware_id === 't4' && r.model_id === 'l8');
  assert.equal(l8.agreeing_devices, 4);
  assert.equal(l8.verified, false);
  assert.equal(l8.cloud, true);
  const g27 = rows.find(r => r.hardware_id === 't4' && r.model_id === 'g27');
  assert.equal(g27.devices, 2);
  assert.equal(Number(g27.min_tps), 2.5); assert.equal(Number(g27.max_tps), 2.6);
  assert.equal(Number(g27.min_vram_share), 0.75);
  const lap = rows.find(r => r.hardware_id === 'l5060' && r.model_id === 'g27');
  assert.equal(Number(lap.median_tps), 3);
  assert.equal(Number(lap.min_vram_share), 0.5);
  assert.equal(lap.cloud, false);
});

test('laptop runs that spilled into RAM show when no run of that setup fit on the card', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const ins = (dev, model, tps, vram) => db.query(
    `insert into runs (device_hash, ip_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps, vram_share)
     values ($1, 'net-' || $1, 'RTX 4050 Laptop', 'l4050', 'ollama', $2, 'tag', 4, $3, $4)`, [dev, model, tps, vram]);
  await ins('friend', 'l8', 21.27, 0.753); await ins('friend', 'l8', 21.23, 0.753);   // 8B on a 6 GB card: always spills
  await ins('friend', 'l3b', 77.52, 1);
  await ins('a', 'l3b', 12, 0.4);                                                     // a spill where others fit: left out
  const rows = (await db.query("select * from setup_stats where hardware_id = 'l4050' order by model_id")).rows;
  const l8 = rows.find(r => r.model_id === 'l8'), l3b = rows.find(r => r.model_id === 'l3b');
  assert.equal(Number(l8.median_tps), 21.25);
  assert.equal(Number(l8.min_vram_share), 0.753);
  assert.equal(Number(l3b.median_tps), 77.52);
  assert.equal(l3b.devices, 1);
});
