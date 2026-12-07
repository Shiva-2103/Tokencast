import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

// Runs the real migration in an in-memory Postgres (no Docker needed).
test('setup_stats: median, verified, and spilled/held runs left out', async () => {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated;');
  await db.exec(readFileSync(new URL('../migrations/20261208000000_runs.sql', import.meta.url), 'utf8'));
  const ins = (dev, tps, vram = 1, status = 'ok') => db.query(
    `insert into runs (device_hash, gpu_name, hardware_id, engine, model_id, model_tag, bits, gen_tps, vram_share, status)
     values ($1, 'RTX 5060 Laptop', 'l5060', 'ollama', 'l8', 'llama3.1:8b', 4, $2, $3, $4)`, [dev, tps, vram, status]);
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
