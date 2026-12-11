import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRun, firstRunHeld, farOff } from '../functions/submit-run/validate.ts';
import { estimate, matchHardware, modelForFile } from '../../packages/core/src/index.js';
import { readFileSync } from 'node:fs';

const load = f => JSON.parse(readFileSync(new URL(`../../packages/core/data/${f}`, import.meta.url), 'utf8'));
const HW = load('hardware.json').hardware, MODELS = load('models.json').models, CAL = load('calibration.json');
const checks = {
  matchHardware: n => matchHardware(n, HW)?.id ?? null,
  modelTags: id => MODELS.find(m => m.id === id)?.ollama ?? null,
  modelForFile: f => modelForFile(f, MODELS)?.id ?? null,
  estimate: (h, m, bits, ctx, engine) => {
    const r = estimate(HW.find(x => x.id === h), MODELS.find(x => x.id === m), { bits, ctx, engine, calibration: CAL });
    return r.state === 'clear' ? r.tps : null;
  }
};
const good = {
  deviceKey: '7f3c2a10-1b2c-4d5e-8f90-abcdef012345', engine: 'ollama', gpuName: 'NVIDIA GeForce RTX 5060 Laptop GPU',
  hardwareId: 'l5060', modelId: 'l8', modelTag: 'llama3.1:8b', bits: 4, ctx: 4096, genTps: 42.3, estimateTps: 43.8,
  runs: [{ genTps: 41.9, promptTps: 1000, tokens: 256 }]
};

test('accepts a normal run', () => {
  const v = validateRun(good, checks);
  assert.equal(v.ok, true);
  assert.equal(v.row.gen_tps, 42.3);
  assert.equal(v.row.hardware_id, 'l5060');
  assert.equal(v.row.status, 'ok');
  assert.ok(v.row.estimate_tps > 30);
  assert.equal(v.row.device_hash, undefined); // hashing happens in the function
});

test('rejects bad input', () => {
  assert.equal(validateRun(null).ok, false);
  assert.equal(validateRun([good]).ok, false);
  assert.equal(validateRun({ ...good, deviceKey: 'short' }).ok, false);
  assert.equal(validateRun({ ...good, engine: 'vllm' }).ok, false);
  assert.equal(validateRun({ ...good, genTps: 99999 }).ok, false);
  assert.equal(validateRun({ ...good, genTps: '42' }).ok, false);
});

test('the server decides the hardware from the GPU name', () => {
  assert.equal(validateRun({ ...good, hardwareId: 'd5090' }, checks).row.hardware_id, 'l5060');
  assert.equal(validateRun({ ...good, gpuName: 'NVIDIA GeForce GTX 1650' }, checks).row.hardware_id, null);
  assert.equal(validateRun({ ...good, hardwareId: "l5060'; drop table runs;--" }).row.hardware_id, null);
});

test('a model tag from another family is not counted', () => {
  assert.equal(validateRun({ ...good, modelTag: 'mistral:7b' }, checks).row.model_id, null);
  assert.equal(validateRun({ ...good, modelTag: 'llama3.1:8b-instruct-q4_K_M' }, checks).row.model_id, 'l8');
});

test('held when far from OUR forecast, whatever the client claims', () => {
  assert.equal(validateRun({ ...good, genTps: 371 }, checks).row.status, 'outlier');
  assert.equal(validateRun({ ...good, genTps: 371, estimateTps: 370 }, checks).row.status, 'outlier');
  assert.equal(validateRun({ ...good, genTps: 371, estimateTps: undefined }, checks).row.status, 'outlier');
});

test('typed-in (paste) runs are refused: only the CLI can share', () => {
  const paste = { source: 'paste', deviceKey: '0b6f1c2e-9a1d-4e5f-8a7b-123456789abc', engine: 'lmstudio', hardwareId: 'l5060', modelId: 'l8', bits: 4, genTps: 41.2 };
  const v = validateRun(paste, checks);
  assert.equal(v.ok, false);
  assert.match(v.error, /npx tokencast bench/);
  assert.equal(validateRun(good, checks).row.source, 'cli');
});

test('llama.cpp runs: the server reads the model from the GGUF file name', () => {
  const ll = { ...good, engine: 'llama.cpp', modelTag: 'Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf', modelId: 'q32' };
  assert.equal(validateRun(ll, checks).row.model_id, 'l8');           // the client's 'q32' is ignored
  assert.equal(validateRun({ ...ll, modelTag: 'mystery-model.gguf' }, checks).row.model_id, null);
});

test('the first run of a setup gets a narrower window', () => {
  assert.equal(firstRunHeld(51.5, 45.8), false);    // the real 5060 run, 1.12x
  assert.equal(firstRunHeld(80, 45.8), true);       // 1.75x: wait for a look
  assert.equal(firstRunHeld(20, 45.8), true);       // 0.44x
  assert.equal(firstRunHeld(20, null), false);      // no forecast, nothing to compare
  assert.equal(farOff(80, 45.8), false);            // later runs only use the 3x / quarter rule
});
