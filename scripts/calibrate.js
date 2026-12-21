#!/usr/bin/env node
// How well does the formula match real runs? Reads the public summary, compares every
// measured setup with today's forecast, and suggests per-machine tuning for calibration.json.
//
//   node scripts/calibrate.js                  fetch the live summary
//   node scripts/calibrate.js --file x.json    use a saved copy (data/setup_stats.json works)
//   node scripts/calibrate.js --write          also write the suggestions into calibration.json
//
// It only suggests a change when 2+ machines agree within 15% on 2+ models that fit on the card,
// because one machine can be an unusually fast or slow card (Kaggle session 1 was 15–50% slow).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { estimate, median, calibrationFor, overheadMsFor } from '../packages/core/src/index.js';
import { fetchStats } from './export-data.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = f => JSON.parse(readFileSync(join(ROOT, 'packages/core/data', f), 'utf8'));

/** The memory-speed share this run implies: what bandwidthEfficiency would have predicted it exactly. */
export function impliedEfficiency(hw, model, cal, tps, bits = 4, ctx = 4096) {
  const c = calibrationFor(hw, cal);
  const e = estimate(hw, model, { bits, ctx, calibration: cal });
  if (e.state !== 'clear') return null;
  const moe = model.activeB < model.totalB ? c.moeEfficiency : 1;
  const secs = 1 / tps - overheadMsFor(model, c) / 1000;
  return secs > 0 ? e.perTokenGB / (secs * hw.bandwidthGBs * moe) : null;
}

/** The fixed per-token cost (ms) this run implies, holding bandwidthEfficiency where it is. */
export function impliedOverheadMs(hw, model, cal, tps, bits = 4, ctx = 4096) {
  const c = calibrationFor(hw, cal);
  const e = estimate(hw, model, { bits, ctx, calibration: cal });
  if (e.state !== 'clear') return null;
  const moe = model.activeB < model.totalB ? c.moeEfficiency : 1;
  return (1 / tps - e.perTokenGB / (c.bandwidthEfficiency * hw.bandwidthGBs * moe)) * 1000;
}

export function report(rows, hardware, models, cal) {
  const out = [];
  for (const r of rows) {
    const hw = hardware.find(h => h.id === r.hardware_id), m = models.find(x => x.id === r.model_id);
    if (!hw || !m) continue;
    const bits = Number(r.bits) || 4, tps = Number(r.median_tps);
    const e = estimate(hw, m, { bits, ctx: 4096, calibration: cal });
    out.push({
      hw, m, bits, tps, forecast: e.tps, state: e.state, ratio: e.tps ? tps / e.tps : null,
      devices: Number(r.devices) || 0, agree: Number(r.agreeing_devices) || 0, vram: r.min_vram_share == null ? 1 : Number(r.min_vram_share),
      eff: Number(r.min_vram_share ?? 1) >= 0.98 ? impliedEfficiency(hw, m, cal, tps, bits) : null,
      overhead: Number(r.min_vram_share ?? 1) >= 0.98 ? impliedOverheadMs(hw, m, cal, tps, bits) : null
    });
  }
  return out;
}

export function suggest(rep, cal) {
  const byHw = new Map();
  for (const x of rep) {
    if (x.eff == null || x.m.activeB < x.m.totalB) continue;        // dense models that fit only
    if (!byHw.has(x.hw.id)) byHw.set(x.hw.id, []);
    byHw.get(x.hw.id).push(x);
  }
  const s = [];
  for (const [id, xs] of byHw) {
    const machines = Math.max(...xs.map(x => x.devices));
    const agree = Math.min(...xs.map(x => x.agree));        // machines within 15% of each other
    const now = calibrationFor(xs[0].hw, cal).bandwidthEfficiency;
    const want = Math.round(median(xs.map(x => x.eff)) * 100) / 100;
    s.push({ id, models: xs.length, machines, agree, now, want, ok: agree >= 2 && xs.length >= 2 && Math.abs(want - now) >= 0.03 });
  }
  return s;
}

async function main(argv) {
  const i = argv.indexOf('--file');
  let rows = i >= 0 ? JSON.parse(readFileSync(argv[i + 1], 'utf8')) : await fetchStats();
  if (!Array.isArray(rows)) rows = rows.setups || [];
  const hardware = data('hardware.json').hardware, models = data('models.json').models, cal = data('calibration.json');
  const rep = report(rows, hardware, models, cal);
  const f = n => n == null ? '–' : n >= 100 ? String(Math.round(n)) : n.toFixed(1);
  console.log(`${'Machine'.padEnd(18)}${'Model'.padEnd(20)}${'Measured'.padStart(9)}${'Forecast'.padStart(10)}${'Ratio'.padStart(7)}${'On GPU'.padStart(8)}${'Machines'.padStart(10)}${'ms/token'.padStart(10)}`);
  for (const x of rep) console.log(`${x.hw.name.padEnd(18)}${x.m.name.padEnd(20)}${f(x.tps).padStart(9)}${f(x.forecast).padStart(10)}${(x.ratio ? x.ratio.toFixed(2) : '–').padStart(7)}${(Math.round(x.vram * 100) + '%').padStart(8)}${String(x.devices).padStart(10)}${(x.overhead == null ? '–' : x.overhead.toFixed(2)).padStart(10)}`);
  console.log('ms/token: the fixed per-token cost each run implies (calibration overheadMs, + moeOverheadMs for MoE).');
  const sug = suggest(rep, cal);
  console.log('\nbandwidthEfficiency per machine (dense models that fit on the card):');
  for (const s of sug) console.log(`  ${s.id.padEnd(8)} now ${s.now.toFixed(2)}  runs say ${s.want.toFixed(2)}  from ${s.models} model(s), ${s.machines} machine(s), ${s.agree} agreeing  ${s.ok ? '→ worth changing' : '(not enough agreement yet)'}`);
  const apply = sug.filter(s => s.ok);
  if (argv.includes('--write') && apply.length) {
    for (const s of apply) cal.hardware[s.id] = { ...(cal.hardware[s.id] || {}), bandwidthEfficiency: s.want };
    writeFileSync(join(ROOT, 'packages/core/data/calibration.json'), JSON.stringify(cal, null, 2) + '\n');
    console.log(`\nWrote ${apply.length} change(s). Run npm run build:site and npm test next.`);
  } else if (apply.length) console.log('\nRun again with --write to save these.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
