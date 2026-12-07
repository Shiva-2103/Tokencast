import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRun } from '../functions/submit-run/validate.ts';

const good = {
  deviceKey: '7f3c2a10-1b2c-4d5e-8f90-abcdef012345', engine: 'ollama', gpuName: 'NVIDIA GeForce RTX 5060 Laptop GPU',
  hardwareId: 'l5060', modelId: 'l8', modelTag: 'llama3.1:8b', bits: 4, genTps: 42.3, estimateTps: 43.8,
  runs: [{ genTps: 41.9, promptTps: 1000, tokens: 256 }]
};

test('accepts a normal run', () => {
  const v = validateRun(good);
  assert.equal(v.ok, true);
  assert.equal(v.row.gen_tps, 42.3);
  assert.equal(v.row.status, 'ok');
  assert.equal(v.row.device_hash, undefined); // hashing happens in the function
});

test('rejects bad input', () => {
  assert.equal(validateRun(null).ok, false);
  assert.equal(validateRun({ ...good, deviceKey: 'short' }).ok, false);
  assert.equal(validateRun({ ...good, engine: 'vllm' }).ok, false);
  assert.equal(validateRun({ ...good, genTps: 99999 }).ok, false);
  assert.equal(validateRun({ ...good, genTps: '42' }).ok, false);
});

test('holds results far from the forecast', () => {
  assert.equal(validateRun({ ...good, genTps: 371 }).row.status, 'outlier');
});

test('drops ids that are not ours', () => {
  assert.equal(validateRun({ ...good, hardwareId: "l5060'; drop table runs;--" }).row.hardware_id, null);
});
