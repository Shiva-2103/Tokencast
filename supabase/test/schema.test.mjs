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

test('pasted runs show in reported_stats only, never in setup_stats', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const ins = (dev, ip, src, tps) => db.query(
    `insert into runs (device_hash, ip_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps, source)
     values ($1, $2, 'RTX 5060 Laptop', 'l5060', 'ollama', 'l3b', 'llama3.2:3b', 4, $4, $3)`, [dev, ip, src, tps]);
  for (const [d, n] of [['p1', 'a'], ['p2', 'b'], ['p3', 'c']]) await ins(d, n, 'paste', 88);
  assert.equal((await db.query('select * from setup_stats')).rows.length, 0);
  const rep = (await db.query('select * from reported_stats')).rows[0];
  assert.equal(Number(rep.median_tps), 88);
  assert.equal(rep.devices, 3);
  await ins('c1', 'z', 'cli', 90.4);
  const s = (await db.query('select * from setup_stats')).rows[0];
  assert.equal(s.devices, 1);
  assert.equal(s.verified, false);
});
