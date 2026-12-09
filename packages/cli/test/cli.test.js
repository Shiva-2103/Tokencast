import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNvidiaSmi } from '../src/detect.js';
import { modelForTag, ollamaBase } from '../src/ollama.js';

const bin = fileURLToPath(new URL('../bin/tokencast.js', import.meta.url));
const MODELS = JSON.parse(readFileSync(new URL('../../core/data/models.json', import.meta.url))).models;

function serve(handler) {
  return new Promise(res => {
    const s = http.createServer(async (req, resp) => {
      let body = ''; for await (const ch of req) body += ch;
      const out = await handler(req.url, body ? JSON.parse(body) : null);
      resp.writeHead(out.status || 200, { 'content-type': 'application/json' });
      resp.end(JSON.stringify(out.body ?? out));
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}
const run = (args, env) => new Promise(res =>
  execFile('node', [bin, ...args], { env: { ...process.env, NO_COLOR: '1', ...env } }, (err, stdout, stderr) => res({ code: err ? err.code : 0, stdout, stderr })));

// A pretend Ollama with one installed model, writing 256 tokens at about 42 tok/s
function fakeOllama(calls) {
  let n = 0;
  return serve((url, body) => {
    calls.push(url);
    if (url === '/api/version') return { version: '0.13.0' };
    if (url === '/api/tags') return { models: [{ name: 'llama3.1:8b', details: { parameter_size: '8.0B', quantization_level: 'Q4_K_M', family: 'llama' } }] };
    if (url === '/api/ps') return { models: [{ name: 'llama3.1:8b', size: 6e9, size_vram: 6e9, details: { parameter_size: '8.0B', quantization_level: 'Q4_K_M' } }] };
    if (url === '/api/generate') {
      if (body.options.num_predict === 8) return { eval_count: 8, eval_duration: 2e8, load_duration: 3e9 };
      const tps = [41.9, 42.6, 42.3][n++ % 3];
      assert.ok(!/secret/.test(body.prompt));
      return { eval_count: 256, eval_duration: (256 / tps) * 1e9, prompt_eval_count: 40, prompt_eval_duration: 4e7 };
    }
    return { status: 404, body: { error: 'nope' } };
  });
}

test('parses nvidia-smi output', () => {
  const g = parseNvidiaSmi('NVIDIA GeForce RTX 5060 Laptop GPU, 8151, 576.52\r\n');
  assert.deepEqual(g, [{ name: 'NVIDIA GeForce RTX 5060 Laptop GPU', vramGB: 8, driver: '576.52' }]);
  assert.deepEqual(parseNvidiaSmi(''), []);
});

test('maps Ollama tags to models', () => {
  assert.equal(modelForTag('llama3.1:8b-instruct-q4_K_M', null, MODELS).id, 'l8');
  assert.equal(modelForTag('gpt-oss:20b', null, MODELS).id, 'o20');
  assert.equal(modelForTag('qwen3:latest', { parameter_size: '8.2B' }, MODELS), null);
  assert.equal(modelForTag('qwen3:latest', { parameter_size: '14.8B' }, MODELS).id, 'q14');
  assert.equal(ollamaBase({ OLLAMA_HOST: '0.0.0.0:11434' }), 'http://127.0.0.1:11434');
});

test('forecast --json for a chosen GPU', async () => {
  const r = await run(['--gpu', 'l5060', '--json'], { TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')) });
  const j = JSON.parse(r.stdout);
  assert.equal(j.machine.hardware.id, 'l5060');
  const l8 = j.forecast.find(f => f.id === 'l8');
  assert.equal(l8.state, 'clear');
  assert.ok(Math.abs(l8.tps - 43.76) < 0.1);
});

test('bench measures with Ollama, takes the median, saves locally, does not share', async () => {
  const calls = [], ol = await fakeOllama(calls), home = mkdtempSync(join(tmpdir(), 'tc-'));
  const r = await run(['bench', '--gpu', 'NVIDIA GeForce RTX 5060 Laptop GPU', '--no-share'], { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: home });
  ol.close();
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Measured 42\.3 tok\/s/);
  assert.match(r.stdout, /forecast 4\d\.\d/);
  const saved = readFileSync(join(home, 'runs.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].modelId, 'l8');
  assert.equal(saved[0].bits, 4);
  assert.equal(saved[0].genTps, 42.3);
  assert.equal(saved[0].shared, false);
  assert.equal(calls.filter(u => u === '/api/generate').length, 4); // 1 warm-up + 3 timed
});

test('--share uploads only numbers and hardware, never the prompt', async () => {
  const ol = await fakeOllama([]), got = [];
  const api = await serve((url, body) => { got.push({ url, body }); return { ok: true, id: 'x', stats: { devices: 3, median_tps: 42.1 } }; });
  const home = mkdtempSync(join(tmpdir(), 'tc-'));
  // a real (not simulated) run is needed to share, so pretend nvidia-smi is missing but the API is set
  const r = await run(['bench', '--share'], { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: home, TOKENCAST_API_URL: `http://127.0.0.1:${api.address().port}` });
  ol.close(); api.close();
  assert.equal(r.code, 0, r.stderr);
  assert.equal(got.length, 1);
  assert.equal(got[0].url, '/functions/v1/submit-run');
  const p = got[0].body;
  assert.equal(p.modelTag, 'llama3.1:8b');
  assert.equal(p.genTps, 42.3);
  assert.ok(p.deviceKey && p.deviceKey.length >= 32);
  assert.ok(!JSON.stringify(p).includes('reservoir'), 'prompt text must not be uploaded');
  assert.match(r.stdout, /3 machine\(s\) measured this setup/);
});

test('without an API url, sharing says it is off and keeps the run', async () => {
  const ol = await fakeOllama([]), home = mkdtempSync(join(tmpdir(), 'tc-'));
  const r = await run(['bench', '--share'], { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: home, TOKENCAST_API_URL: '' });
  ol.close();
  assert.match(r.stdout, /Sharing is turned off on this machine/);
  assert.equal(readFileSync(join(home, 'runs.jsonl'), 'utf8').trim().split('\n').length, 1);
});

test('config set and show run without crashing', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const home = mkdtempSync(join(tmpdir(), 'tc-cfg-'));
  const { fileURLToPath } = await import('node:url');
  const bin = fileURLToPath(new URL('../bin/tokencast.js', import.meta.url));
  const env = { ...process.env, TOKENCAST_HOME: home, NO_COLOR: '1' };
  const set = execFileSync(process.execPath, [bin, 'config', 'set', 'api-url', 'https://example.supabase.co'], { env, encoding: 'utf8' });
  assert.match(set, /api-url set to https:\/\/example\.supabase\.co/);
  const show = execFileSync(process.execPath, [bin, 'config'], { env, encoding: 'utf8' });
  assert.match(show, /example\.supabase\.co/);
});

test('sharing goes to the public project by default, and "off" turns it off', async () => {
  const { apiUrl, DEFAULT_API_URL } = await import('../src/share.js');
  assert.match(DEFAULT_API_URL, /^https:\/\/[a-z]{20}\.supabase\.co$/);
  assert.equal(apiUrl({}, {}), DEFAULT_API_URL);
  assert.equal(apiUrl({ apiUrl: 'http://127.0.0.1:54321/' }, {}), 'http://127.0.0.1:54321');
  assert.equal(apiUrl({ apiUrl: 'off' }, {}), '');
  assert.equal(apiUrl({}, { TOKENCAST_API_URL: '' }), '');
});
