import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const script = join(here, '../hf-sync.js');

test('sync fills params and KV from saved Hugging Face responses', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tc-'));
  const file = join(dir, 'models.json');
  writeFileSync(file, JSON.stringify({ models: [
    { id: 'l8', name: 'Llama 3.1 8B', hf: 'meta-llama/Llama-3.1-8B-Instruct', totalB: 1, activeB: 1, kvKBPerToken: 1 },
    { id: 'q30', name: 'Qwen3 30B-A3B', hf: 'Qwen/Qwen3-30B-A3B', totalB: 1, activeB: 3.3, kvKBPerToken: 1 },
    { id: 'gone', name: 'Missing', hf: 'nobody/missing', totalB: 5, activeB: 5, kvKBPerToken: 50 }
  ] }));
  const out = execFileSync('node', [script, '--fixtures', join(here, 'fixtures'), '--file', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const m = JSON.parse(readFileSync(file, 'utf8')).models;
  assert.equal(m[0].totalB, 8);
  assert.equal(m[0].activeB, 8);          // dense: active = total
  assert.equal(m[0].kvKBPerToken, 131);
  assert.equal(m[1].totalB, 30.5);
  assert.equal(m[1].activeB, 3.3);        // MoE: curated value kept
  assert.equal(m[1].kvKBPerToken, 98);
  assert.equal(m[1].experts, 128);
  assert.equal(m[2].totalB, 5);           // failed fetch keeps old values
  assert.match(out, /Updated/);
});

test('discover lists models we do not track', () => {
  const out = execFileSync('node', [script, '--fixtures', join(here, 'fixtures'), '--discover'], { encoding: 'utf8' });
  assert.match(out, /DeepSeek-R1-Distill-Qwen-7B/);
  assert.doesNotMatch(out, /Qwen3-30B-A3B\n/);
});
