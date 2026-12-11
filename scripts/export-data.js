#!/usr/bin/env node
// Open data: the public per-setup summary, saved into the repo as JSON and CSV.
// Doubles as a weekly backup of what the site shows (the free Supabase plan has no
// point-in-time restore). Raw runs are never exported: they hold device and network hashes.
//
//   node scripts/export-data.js                 fetch from Supabase with the public key
//   node scripts/export-data.js --file x.json   use a saved copy (tests)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SUPABASE_URL = 'https://xhnagpzgycdiveuyyqrj.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_3kqs_Q7SEGhC083oXe3UWw_NJFd1iYs';   // read-only, public by design
export const COLS = ['hardware_id', 'model_id', 'bits', 'engine', 'median_tps', 'min_tps', 'max_tps', 'runs', 'devices',
  'agreeing_devices', 'verified', 'cloud', 'min_vram_share', 'last_run_at'];

export async function fetchStats() {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/setup_stats?select=${COLS.join(',')}`, { headers: { apikey: PUBLISHABLE_KEY, Accept: 'application/json' } });
  if (!r.ok) throw new Error(`setup_stats: HTTP ${r.status}`);
  return r.json();
}

const cell = v => v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
export function toCsv(rows) {
  return [COLS.join(','), ...rows.map(r => COLS.map(c => cell(r[c])).join(','))].join('\n') + '\n';
}
export function tidy(rows) {
  return rows.map(r => Object.fromEntries(COLS.map(c => [c, r[c] ?? null])))
    .sort((a, b) => String(a.hardware_id).localeCompare(b.hardware_id) || String(a.model_id).localeCompare(b.model_id)
      || (a.bits ?? 0) - (b.bits ?? 0) || String(a.engine).localeCompare(b.engine));
}

export async function run(argv = process.argv.slice(2), outDir = join(ROOT, 'data')) {
  const i = argv.indexOf('--file');
  const rows = tidy(i >= 0 ? JSON.parse(readFileSync(argv[i + 1], 'utf8')) : await fetchStats());
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'setup_stats.json'), JSON.stringify({ license: 'CC BY 4.0', source: 'https://tokencast.pages.dev', setups: rows }, null, 2) + '\n');
  writeFileSync(join(outDir, 'setup_stats.csv'), toCsv(rows));
  return rows;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().then(r => console.log(`Saved ${r.length} setups to data/setup_stats.json and .csv`)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
