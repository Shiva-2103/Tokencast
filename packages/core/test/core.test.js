import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { estimate, matchHardware, kvKBPerToken, bitsFromQuant, bitsFromName, calibrationFor, median, forecastAll } from '../src/index.js';

const load = f => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const HW = load('hardware.json').hardware, MD = load('models.json').models;
const CAL = load('calibration.json');
const hw = id => HW.find(h => h.id === id), md = id => MD.find(m => m.id === id);

// Published single-user decode speeds (tok/s). Sources: NVIDIA "How NVIDIA DGX Spark's
// performance enables intensive AI tasks" and LMSYS's DGX Spark in-depth review.
const PUBLISHED = [
  ['spark', 'o120', 55.37, 'llama.cpp'],
  ['spark', 'o20', 82.74, 'llama.cpp'],
  ['spark', 'o20', 60.9, 'Ollama'],
  ['spark', 'l8', 38.65, 'FP4'],
  ['spark', 'q14', 22.71, 'FP4'],
  ['d5090', 'o20', 205.5, 'Ollama']
];

for (const [h, m, measured, engine] of PUBLISHED) {
  test(`within 25% of published: ${h} ${m} (${engine})`, () => {
    const r = estimate(hw(h), md(m), { bits: 4, ctx: 4096 });
    const drift = Math.abs(r.tps - measured) / measured;
    assert.ok(drift <= 0.25, `estimate ${r.tps.toFixed(1)} vs measured ${measured}: ${(drift * 100).toFixed(0)}% off`);
  });
}

test('the website example: RTX 5060 Laptop + Llama 3.1 8B forecasts the measured 51.5 tok/s', () => {
  const r = estimate(hw('l5060'), md('l8'), { bits: 4, ctx: 4096, calibration: CAL });
  assert.equal(r.state, 'clear');
  assert.ok(Math.abs(r.tps - 51.5) / 51.5 < 0.05, r.tps);
  assert.ok(Math.abs(r.weightsGB - 4.8) < 0.01);
});

// Owner runs (tok/s, a warm-up then 3 answers, median). The RTX 5090 rows are the Dec 2026
// field test on Ollama 0.40.21; 16K is the half-full control. T4 rows are 2 Kaggle sessions.
const MEASURED = [
  ['l5060', 'l8', 4096, 51.5],
  ['d5090', 'l3b', 4096, 452.0],
  ['d5090', 'l3b', 16384, 345.32],
  ['t4', 'l3b', 4096, 82.44],
  ['t4', 'l8', 4096, 38.8]
];
for (const [h, m, ctx, measured] of MEASURED) {
  test(`within 10% of an owner run: ${h} ${m} at ${ctx / 1024}K`, () => {
    const r = estimate(hw(h), md(m), { bits: 4, ctx, calibration: CAL });
    const drift = Math.abs(r.tps - measured) / measured;
    assert.ok(drift <= 0.1, `estimate ${r.tps.toFixed(1)} vs measured ${measured}: ${(drift * 100).toFixed(0)}% off`);
  });
}

test('fast cards are not capped: a tiny model on an RTX 5090 can forecast past 333 tok/s', () => {
  // the old fixed 3 ms per token capped every forecast at 1000 / 3 = 333 tok/s
  assert.ok(estimate(hw('d5090'), md('l3b'), { bits: 4, ctx: 4096, calibration: CAL }).tps > 400);
});

test('calibration layers: default < class (hardware category) < one machine', () => {
  const cal = { default: { overheadMs: 1 }, classes: { cloud: { overheadMs: 3 } }, hardware: { t4x2: { overheadMs: 4 } } };
  assert.equal(calibrationFor(hw('l5060'), cal).overheadMs, 1);
  assert.equal(calibrationFor(hw('t4'), cal).overheadMs, 3);
  assert.equal(calibrationFor(hw('t4x2'), cal).overheadMs, 4);
  assert.equal(calibrationFor(hw('l5060'), null).overheadMs, 0.5);
});

test('MoE models pay an extra routing cost per token; dense models do not', () => {
  const cal = { default: { moeOverheadMs: 0 } };
  assert.ok(estimate(hw('d5090'), md('o20'), {}).tps < estimate(hw('d5090'), md('o20'), { calibration: cal }).tps);
  assert.equal(estimate(hw('d5090'), md('l8'), {}).tps, estimate(hw('d5090'), md('l8'), { calibration: cal }).tps);
});

test('precision from file and tag names; null when the name does not say', () => {
  assert.equal(bitsFromName('Qwen3-32B-Q6_K.gguf'), 6);
  assert.equal(bitsFromName('qwen3:32b-q6_K'), 6);
  assert.equal(bitsFromName('llama3.2:3b-instruct-q8_0'), 8);
  assert.equal(bitsFromName('Qwen2.5-7B-Instruct-Q5_K_M.gguf'), 5);
  assert.equal(bitsFromName('gpt-oss-20b-mxfp4.gguf'), 4);
  assert.equal(bitsFromName('x-BF16.gguf'), 16);
  assert.equal(bitsFromName('x-IQ3_XXS.gguf'), 3);
  assert.equal(bitsFromName('qwen3:32b'), null);
  assert.equal(bitsFromName('Llama 3.1 8B'), null);
});

test('cloudy when it spills, storm when it cannot load', () => {
  assert.equal(estimate(hw('l4060'), md('q14'), { bits: 4 }).state, 'cloud');
  assert.equal(estimate(hw('l5090'), md('l70'), { bits: 8 }).state, 'storm');
  assert.equal(estimate(hw('l5090'), md('l70'), { bits: 8 }).tps, 0);
});

test('mixture-of-experts reads only active weights', () => {
  const big = estimate(hw('spark'), md('o120'), { bits: 4 });
  const dense = estimate(hw('spark'), md('l70'), { bits: 4 });
  assert.ok(big.weightsGB > dense.weightsGB && big.tps > dense.tps * 5);
});

test('engine calibration factor scales speed', () => {
  const cal = { default: {}, engines: { ollama: 0.8 } };
  const a = estimate(hw('d5090'), md('l8'), { calibration: cal });
  const b = estimate(hw('d5090'), md('l8'), { calibration: cal, engine: 'ollama' });
  assert.ok(Math.abs(b.tps / a.tps - 0.8) < 1e-9);
});

test('matches nvidia-smi GPU names', () => {
  const cases = {
    'NVIDIA GeForce RTX 5060 Laptop GPU': 'l5060',
    'NVIDIA GeForce RTX 5090': 'd5090',
    'NVIDIA GeForce RTX 5070 Ti': 'd5070ti',
    'NVIDIA GeForce RTX 5070': 'd5070',
    'NVIDIA GeForce RTX 4060 Ti': 'd4060ti',
    'NVIDIA GeForce RTX 4070 SUPER': 'd4070s',
    'NVIDIA GeForce RTX 5070 Ti Laptop GPU': 'l5070ti',
    'NVIDIA GB10': 'spark',
    'NVIDIA RTX PRO 6000 Blackwell Workstation Edition': 'pro6000'
  };
  for (const [name, id] of Object.entries(cases)) assert.equal(matchHardware(name, HW)?.id, id, name);
  assert.equal(matchHardware('NVIDIA GeForce GTX 1650', HW), null);
});

test('KV per token from a config: Llama 3.1 8B is 131 KB', () => {
  assert.equal(kvKBPerToken({ num_hidden_layers: 32, num_attention_heads: 32, num_key_value_heads: 8, hidden_size: 4096 }), 131);
  assert.equal(kvKBPerToken({ text_config: { num_hidden_layers: 2, num_attention_heads: 4, num_key_value_heads: 2, head_dim: 64 } }), 1);
});

test('quant labels and median', () => {
  assert.equal(bitsFromQuant('Q4_K_M'), 4);
  assert.equal(bitsFromQuant('MXFP4'), 4);
  assert.equal(bitsFromQuant('Q8_0'), 8);
  assert.equal(bitsFromQuant('F16'), 16);
  assert.equal(median([41, 42, 43, 44, 90]), 43);
  assert.equal(median([1, 3]), 2);
});

test('forecastAll puts storms last', () => {
  const list = forecastAll(hw('l5060'), MD);
  const firstStorm = list.findIndex(r => r.state === 'storm');
  assert.ok(list.slice(firstStorm).every(r => r.state === 'storm'));
});

test('moeEfficiency slows MoE models only, and only where calibrated', () => {
  const cal = { hardware: { l5060: { moeEfficiency: 0.5 } } };
  const moe = estimate(hw('l5060'), md('q30'), { bits: 4, ctx: 4096 });
  const moeCal = estimate(hw('l5060'), md('q30'), { bits: 4, ctx: 4096, calibration: cal });
  assert.ok(moeCal.tps < moe.tps);
  const dense = estimate(hw('l5060'), md('l8'), { bits: 4, ctx: 4096 }).tps;
  assert.equal(estimate(hw('l5060'), md('l8'), { bits: 4, ctx: 4096, calibration: cal }).tps, dense);
  const other = estimate(hw('l4060'), md('q30'), { bits: 4, ctx: 4096 }).tps;
  assert.equal(estimate(hw('l4060'), md('q30'), { bits: 4, ctx: 4096, calibration: cal }).tps, other);
});

test('modelForFile maps GGUF file names to our models', async () => {
  const { modelForFile } = await import('../src/index.js');
  const id = f => modelForFile(f, MD)?.id ?? null;
  assert.equal(id('Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf'), 'l8');
  assert.equal(id('/models/Llama-3.2-3B-Instruct-Q4_K_M.gguf'), 'l3b');
  assert.equal(id('C:\\models\\gemma-3-12b-it-Q4_K_M.gguf'), 'g12');
  assert.equal(id('Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf'), 'q30');
  assert.equal(id('Qwen3-14B-Q4_K_M.gguf'), 'q14');
  assert.equal(id('gpt-oss-20b-mxfp4.gguf'), 'o20');
  assert.equal(id('Mistral-Small-3.2-24B-Instruct-2506-Q4_K_M.gguf'), 'm24');
  assert.equal(id('Phi-4-mini-instruct-Q4_K_M.gguf'), null);
});
