import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, toCsv, tidy } from '../export-data.js';
import { report, suggest, impliedEfficiency, impliedOverheadMs } from '../calibrate.js';
import { estimate } from '../../packages/core/src/index.js';

const fixture = fileURLToPath(new URL('./fixtures/setup_stats.json', import.meta.url));
const core = f => JSON.parse(readFileSync(new URL(`../../packages/core/data/${f}`, import.meta.url), 'utf8'));

test('export writes sorted JSON and CSV with a licence line', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tc-data-'));
  const rows = await run(['--file', fixture], dir);
  assert.equal(rows[0].hardware_id, 'l5060');
  const j = JSON.parse(readFileSync(join(dir, 'setup_stats.json'), 'utf8'));
  assert.equal(j.license, 'CC BY 4.0');
  assert.equal(j.setups.length, 6);
  const csv = readFileSync(join(dir, 'setup_stats.csv'), 'utf8').trim().split('\n');
  assert.match(csv[0], /^hardware_id,model_id,bits,engine,median_tps/);
  assert.equal(csv.length, 7);
  assert.equal(toCsv(tidy([{ hardware_id: 'a,b', model_id: 'x"y' }])).split('\n')[1].slice(0, 12), '"a,b","x""y"');
});

test('calibrate: implied efficiency, and no change from one machine alone', () => {
  const hw = core('hardware.json').hardware, md = core('models.json').models, cal = core('calibration.json');
  const l5060 = hw.find(h => h.id === 'l5060'), l3b = md.find(m => m.id === 'l3b');
  // a run at exactly the forecast implies exactly today's knobs: 0.7 efficiency, 0.5 ms per token
  const fc = estimate(l5060, l3b, { bits: 4, ctx: 4096, calibration: cal }).tps;
  assert.ok(Math.abs(impliedEfficiency(l5060, l3b, cal, fc) - 0.7) < 0.01);
  assert.ok(Math.abs(impliedOverheadMs(l5060, l3b, cal, fc) - 0.5) < 0.01);
  const rep = report(JSON.parse(readFileSync(fixture, 'utf8')), hw, md, cal);
  assert.equal(rep.find(x => x.hw.id === 't4' && x.m.id === 'g27').eff, null);  // partly in RAM: not used
  const s = suggest(rep, cal);
  assert.equal(s.find(x => x.id === 'l5060').ok, false);   // 1 machine: not enough
  const t4 = s.find(x => x.id === 't4');
  assert.equal(t4.machines, 2);
  assert.equal(t4.ok, false);                               // two T4s disagree by 40%: don't tune on that
});
