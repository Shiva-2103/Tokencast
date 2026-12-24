import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
  execFile('node', [bin, ...args], { env: { ...process.env, NO_COLOR: '1', TOKENCAST_FREE_RAM_GB: '32', TOKENCAST_FREE_DISK_GB: '200', ...env } }, (err, stdout, stderr) => res({ code: err ? err.code : 0, stdout, stderr })));

// A pretend Ollama with one installed model, writing 256 tokens at about 42 tok/s
function fakeOllama(calls) {
  let n = 0;
  return serve((url, body) => {
    calls.push(url === '/api/generate' && body && body.keep_alive === 0 ? '/api/generate:unload' : url);
    if (url === '/api/generate' && body && body.keep_alive === 0) return { done: true };
    if (url === '/api/version') return { version: '0.13.0' };
    if (url === '/api/tags') return { models: [{ name: 'llama3.1:8b', size: 4.9e9, details: { parameter_size: '8.0B', quantization_level: 'Q4_K_M', family: 'llama' } }] };
    if (url === '/api/ps') return { models: [{ name: 'llama3.1:8b', size: 6e9, size_vram: 6e9, details: { parameter_size: '8.0B', quantization_level: 'Q4_K_M' } }] };
    if (url === '/api/generate') {
      if (body.options.num_predict === 8) return { eval_count: 8, eval_duration: 2e8, load_duration: 3e9 };
      // a pretend tokenizer: one token per 4 characters, plus a few for the chat template
      const promptTokens = Math.ceil(body.prompt.length / 4) + 12;
      if (body.options.num_predict === 1) return { eval_count: 1, eval_duration: 1e7, prompt_eval_count: promptTokens, prompt_eval_duration: 1e8 };
      calls.push({ prompt: body.prompt, ctx: body.options.num_ctx });
      const tps = [41.9, 42.6, 42.3][n++ % 3];
      assert.ok(!/secret/.test(body.prompt));
      return { eval_count: 256, eval_duration: (256 / tps) * 1e9, prompt_eval_count: promptTokens, prompt_eval_duration: 4e7 };
    }
    return { status: 404, body: { error: 'nope' } };
  });
}

test('parses nvidia-smi output', () => {
  const g = parseNvidiaSmi('NVIDIA GeForce RTX 5060 Laptop GPU, 8151, 576.52\r\n');
  assert.deepEqual(g, [{ name: 'NVIDIA GeForce RTX 5060 Laptop GPU', vramGB: 8, driver: '576.52' }]);
  // with free memory: 21,617 MiB free is 22.7 GB, the unit the forecast's memory sums use
  assert.deepEqual(parseNvidiaSmi('NVIDIA GeForce RTX 5090, 32607, 21617, 621.24'),
    [{ name: 'NVIDIA GeForce RTX 5090', vramGB: 31.8, driver: '621.24', freeVramGB: 22.7 }]);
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
  assert.ok(Math.abs(l8.tps - 49.4) < 0.5, l8.tps);
});

test('bench measures with Ollama, takes the median, saves locally, does not share', async () => {
  const calls = [], ol = await fakeOllama(calls), home = mkdtempSync(join(tmpdir(), 'tc-'));
  const r = await run(['bench', '--gpu', 'NVIDIA GeForce RTX 5060 Laptop GPU', '--no-share'], { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: home });
  ol.close();
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Measured 42\.3 tok\/s/);
  assert.match(r.stdout, /forecast 5\d\.\d/);
  const saved = readFileSync(join(home, 'runs.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].modelId, 'l8');
  assert.equal(saved[0].bits, 4);
  assert.equal(saved[0].genTps, 42.3);
  assert.equal(saved[0].shared, false);
  assert.equal(calls.filter(u => u === '/api/generate').length, 6); // 1 warm-up + 2 to size the prompt + 3 timed
  assert.equal(calls.filter(u => u === '/api/generate:unload').length, 1); // freed before the next model
  // the 4K conversation is really half full while timing, and every run starts differently
  const timed = calls.filter(x => x && x.prompt);
  assert.equal(timed.length, 3);
  assert.equal(new Set(timed.map(x => x.prompt.slice(0, 20))).size, 3);
  assert.equal(saved[0].ctx, 4096);
  assert.equal(saved[0].fill, 0.5);
  assert.ok(Math.abs(saved[0].promptTokens - 2048) / 2048 < 0.05, `prompt ${saved[0].promptTokens} tokens`);
  assert.match(r.stdout, /conversation: 2,0\d\d of 4,096 tokens filled \(5\d%, aimed for 50%\)/);
});

test('bench --fill 0 times the short question only', async () => {
  const calls = [], ol = await fakeOllama(calls), home = mkdtempSync(join(tmpdir(), 'tc-'));
  const r = await run(['bench', '--gpu', 'l5060', '--no-share', '--fill', '0'], { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: home });
  ol.close();
  assert.equal(r.code, 0, r.stderr);
  assert.equal(calls.filter(u => u === '/api/generate').length, 4); // 1 warm-up + 3 timed
  assert.ok(calls.filter(x => x && x.prompt).every(x => x.prompt.length < 400));
  assert.match(r.stdout, /short question only/);
  const bad = await run(['bench', '--gpu', 'l5060', '--no-share', '--fill', '2'], { TOKENCAST_HOME: home });
  assert.equal(bad.code, 1);
});

test('bench --ctx 16384 fills half of 16K, not the same short prompt as 4K', async () => {
  const calls = [], ol = await fakeOllama(calls), home = mkdtempSync(join(tmpdir(), 'tc-'));
  await run(['bench', '--gpu', 'l5060', '--no-share', '--ctx', '16384'], { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: home });
  ol.close();
  const saved = JSON.parse(readFileSync(join(home, 'runs.jsonl'), 'utf8').trim());
  assert.equal(saved.ctx, 16384);
  assert.ok(Math.abs(saved.promptTokens - 8192) / 8192 < 0.05, `prompt ${saved.promptTokens} tokens`);
  assert.ok(calls.filter(x => x && x.prompt).every(x => x.ctx === 16384));
});

test('an embedding model fails loudly: valid JSON with a reason, and a nonzero exit', async () => {
  const ol = await serve((url, body) => {
    if (url === '/api/version') return { version: '0.40.21' };
    if (url === '/api/tags') return { models: [{ name: 'nomic-embed-text:latest', size: 2.7e8, details: { parameter_size: '137M', quantization_level: 'F16' } }] };
    if (url === '/api/show') return { capabilities: ['embedding'] };
    if (url === '/api/ps') return { models: [] };
    if (url === '/api/generate') return { status: 400, body: { error: '"nomic-embed-text" does not support generate' } };
    return { status: 404, body: {} };
  });
  const env = { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')) };
  const asked = await run(['bench', 'nomic-embed-text:latest', '--no-share', '--json'], env);
  const all = await run(['bench', '--no-share', '--json'], env);
  ol.close();
  assert.equal(asked.code, 1);
  const j = JSON.parse(asked.stdout);
  assert.equal(j.length, 1);
  assert.equal(j[0].status, 'failed');
  assert.match(j[0].reason, /embedding model/);
  // not asked for by name: skipped, but nothing measured is still a failure
  assert.equal(all.code, 1);
  assert.equal(JSON.parse(all.stdout)[0].status, 'skipped');
});

test('bench --json reports a missing engine as JSON with a nonzero exit', async () => {
  const r = await run(['bench', '--no-share', '--json'], { OLLAMA_HOST: '127.0.0.1:9', TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')) });
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j[0].status, 'failed');
  assert.match(j[0].reason, /Ollama is not running/);
});

test('after sharing, prints a link to a picture card of the run', { skip: process.platform === 'win32' && 'uses a shell-script nvidia-smi; runs on Linux CI' }, async () => {
  // a pretend nvidia-smi that reports an RTX 5060 Laptop GPU, so the run matches known hardware
  const bin2 = mkdtempSync(join(tmpdir(), 'tc-bin-'));
  writeFileSync(join(bin2, 'nvidia-smi'), '#!/bin/sh\necho "NVIDIA GeForce RTX 5060 Laptop GPU, 8151, 581.57"\n', { mode: 0o755 });
  const ol = await fakeOllama([]);
  const api = await serve(() => ({ ok: true, id: 'x', stats: { devices: 1, median_tps: 42.3 } }));
  const home = mkdtempSync(join(tmpdir(), 'tc-'));
  const r = await run(['bench', '--share'], { PATH: `${bin2}:${process.env.PATH}`, OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: home, TOKENCAST_API_URL: `http://127.0.0.1:${api.address().port}` });
  ol.close(); api.close();
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Post your card: https:\/\/tokencast\.fyi\/\?hw=l5060&md=l8&q=4&me=42\.3&fc=[\d.]+#mine/);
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

// ---------- v0.2: safety checks, error hints, fit, llama.cpp ----------
import { fitCheck, explainEngineError, needFromFileGB } from '../src/guard.js';
import { quantFromFile, loadedModel } from '../src/llamacpp.js';

test('fitCheck: fits, cloudy, and the case that crashed a laptop', () => {
  assert.equal(fitCheck({ needGB: 6, vramGB: 8, freeRamGB: 8, freeDiskGB: 50 }).level, 'ok');
  const cloudy = fitCheck({ needGB: 10.2, vramGB: 8, freeRamGB: 9, freeDiskGB: 50 });
  assert.equal(cloudy.level, 'warn');
  assert.match(cloudy.lines[0], /runs from RAM/);
  // gpt-oss:20b on an 8 GB laptop with 16 GB RAM and Windows using half of it
  const crash = fitCheck({ needGB: 14.5, vramGB: 8, freeRamGB: 6, freeDiskGB: 1 });
  assert.equal(crash.level, 'stop');
  assert.match(crash.lines.join(' '), /only 6\.0? ?GB of RAM is free|only 6 GB of RAM is free/);
  // enough RAM but a nearly full system drive: still stop
  assert.equal(fitCheck({ needGB: 12, vramGB: 8, freeRamGB: 12, freeDiskGB: 3 }).level, 'stop');
  assert.ok(needFromFileGB(13e9) > 12);
});

test('engine errors become one sentence a person can act on', () => {
  const cuda = explainEngineError('Ollama /api/generate: HTTP 500 {"error":"llama-server process has terminated: exit status 0xc0000409: ... CUDA error: shared object initialization failed"}');
  assert.equal(cuda.crash, true);
  assert.match(cuda.hint, /Quit Ollama/);
  assert.match(explainEngineError('cudaMalloc failed: out of memory').reason, /ran out of memory/);
  assert.match(explainEngineError('model "x" not found, try pulling it first').hint, /ollama pull/);
  assert.match(explainEngineError('fetch failed').reason, /stopped answering/);
});

test('bench refuses a model that would overflow RAM, unless --force', async () => {
  // A 40 GB model this list doesn't know: too big for any test machine's card, real GPU or not.
  const calls = [];
  const ol = await serve((url, body) => {
    calls.push(url);
    if (url === '/api/version') return { version: '0.13.0' };
    if (url === '/api/tags') return { models: [{ name: 'mystery:70b', size: 40e9, details: { parameter_size: '70B', quantization_level: 'Q4_K_M' } }] };
    if (url === '/api/ps') return { models: [] };
    if (url === '/api/generate' && body.keep_alive === 0) return { done: true };
    if (url === '/api/generate') return { eval_count: 256, eval_duration: 256 / 3 * 1e9, prompt_eval_count: 30, prompt_eval_duration: 1e8 };
    return { status: 404, body: {} };
  });
  try {
    const env = { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')), TOKENCAST_FREE_RAM_GB: '2', TOKENCAST_FREE_DISK_GB: '1' };
    const r = await run(['bench', 'mystery:70b', '--no-share'], env);
    assert.match(r.stdout, /not loaded: not enough memory/);
    assert.equal(calls.filter(u => u === '/api/generate').length, 0, 'nothing was loaded');
    const f = await run(['bench', 'mystery:70b', '--no-share', '--force'], env);
    assert.match(f.stdout, /Measured 3\.00? tok\/s/);
  } finally { ol.close(); }
});

test('a GPU crash prints a hint, and two crashes stop the bench', async () => {
  const calls = [];
  const ol = await serve((url, body) => {
    calls.push(url);
    if (url === '/api/version') return { version: '0.40.21' };
    if (url === '/api/tags') return { models: [
      { name: 'llama3.2:3b', size: 2e9, details: { parameter_size: '3.2B', quantization_level: 'Q4_K_M' } },
      { name: 'llama3.1:8b', size: 4.9e9, details: { parameter_size: '8.0B', quantization_level: 'Q4_K_M' } },
      { name: 'gemma3:12b', size: 8.1e9, details: { parameter_size: '12.2B', quantization_level: 'Q4_K_M' } }] };
    if (url === '/api/generate' && body.keep_alive === 0) return { done: true };
    if (url === '/api/generate') return { status: 500, body: { error: 'llama-server process has terminated: exit status 0xc0000409: CUDA error: shared object initialization failed' } };
    return { status: 404, body: {} };
  });
  const r = await run(['bench', '--no-share'], { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')) });
  ol.close();
  assert.match(r.stdout, /failed: the engine crashed while starting the GPU/);
  assert.match(r.stdout, /Quit Ollama/);
  assert.match(r.stdout, /Stopping: the engine failed twice/);
  assert.ok(!/gemma3:12b via/.test(r.stdout), 'the third model is not tried');
  assert.ok(r.stdout.indexOf('llama3.2:3b via') < r.stdout.indexOf('llama3.1:8b via'), 'smallest first');
});

test('fit reads Q6/Q8 from the name and never silently assumes 4-bit', async () => {
  const env = { TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')) };
  const q6 = JSON.parse((await run(['fit', 'Qwen3-32B-Q6_K.gguf', '--gpu', 'd5090', '--ctx', '16384', '--json'], env)).stdout);
  const q4 = JSON.parse((await run(['fit', 'Qwen3-32B-Q4_K_M.gguf', '--gpu', 'd5090', '--ctx', '16384', '--json'], env)).stdout);
  assert.equal(q6.model, 'q32');
  assert.equal(q6.bits, 6);
  assert.equal(q6.bitsFrom, 'name');
  assert.ok(q6.needGB > q4.needGB + 5);
  assert.equal(JSON.parse((await run(['fit', 'qwen3:32b-q8_0', '--gpu', 'd5090', '--json'], env)).stdout).bits, 8);
  const clash = await run(['fit', 'Qwen3-32B-Q6_K.gguf', '--bits', '4', '--gpu', 'd5090'], env);
  assert.equal(clash.code, 1);
  assert.match(clash.stdout, /6-bit file, but --bits 4/);
  const q3 = await run(['fit', 'Qwen3-32B-Q3_K_M.gguf', '--gpu', 'd5090'], env);
  assert.equal(q3.code, 1);
  assert.match(q3.stdout, /3-bit files aren't supported yet/);
});

test('fitCheck: fits on an idle card is not the same as fits now', () => {
  // RTX 5090 with another model resident: 21,617 MiB (22.7 GB) free, 27.3 GB needed
  const busy = fitCheck({ needGB: 27.3, vramGB: 31.8, freeRamGB: 40, freeDiskGB: 500, live: { freeVramGB: 22.7, reclaimableGB: 0, residents: [] } });
  assert.equal(busy.fitsIdle, true);
  assert.equal(busy.fitsNow, false);
  assert.notEqual(busy.level, 'ok');
  assert.match(busy.lines[0], /Fits on an idle card, but not right now: only 23 GB/);
  // the same card, but the memory is held by a model Ollama will unload by itself
  const ollamaHeld = fitCheck({ needGB: 27.3, vramGB: 31.8, freeRamGB: 40, freeDiskGB: 500, live: { freeVramGB: 22.7, reclaimableGB: 9.5, residents: [{ name: 'qwen3-vl:8b', gb: 9.5 }] } });
  assert.equal(ollamaHeld.fitsNow, true);
  assert.equal(ollamaHeld.level, 'ok');
  assert.match(ollamaHeld.lines[0], /once Ollama unloads qwen3-vl:8b/);
  // no live numbers (planning another machine): the idle answer only
  assert.equal(fitCheck({ needGB: 27.3, vramGB: 31.8, freeRamGB: 40, freeDiskGB: 500 }).fitsNow, null);
});

test('fit uses free graphics memory, not just the total', { skip: process.platform === 'win32' && 'uses a shell-script nvidia-smi; runs on Linux CI' }, async () => {
  const bin2 = mkdtempSync(join(tmpdir(), 'tc-bin-'));
  writeFileSync(join(bin2, 'nvidia-smi'), '#!/bin/sh\necho "NVIDIA GeForce RTX 5090, 32607, 21617, 621.24"\n', { mode: 0o755 });
  const r = await run(['fit', 'qwen3:32b', '--ctx', '24576', '--json'], { PATH: `${bin2}:${process.env.PATH}`, OLLAMA_HOST: '127.0.0.1:9', TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')), TOKENCAST_FREE_RAM_GB: '40' });
  const j = JSON.parse(r.stdout);
  assert.equal(j.freeVramGB, 22.7);
  assert.equal(j.fitsIdle, true);
  assert.equal(j.fitsNow, false);
  assert.notEqual(j.verdict, 'ok');
});

test('fit says whether a model will fit before downloading', async () => {
  const r = await run(['fit', 'gpt-oss:20b', '--gpu', 'l5060', '--json'], { TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')) });
  const j = JSON.parse(r.stdout);
  assert.equal(j.model, 'o20');
  assert.ok(j.downloadGB > 10 && j.needGB > 12);
  assert.equal(j.state, 'cloud');
  const t = await run(['fit', 'Llama 3.1 8B', '--gpu', 'l5060'], { TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')) });
  assert.match(t.stdout, /Fits on that card/);
  const u = await run(['fit', 'some-unknown-model'], { TOKENCAST_HOME: mkdtempSync(join(tmpdir(), 'tc-')) });
  assert.match(u.stdout, /not in the Tokencast model list/);
});

test('llama.cpp: reads the loaded GGUF, times /completion, saves engine llama.cpp', async () => {
  assert.equal(quantFromFile('Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf'), 'Q4_K_M');
  assert.equal(quantFromFile('gpt-oss-20b-mxfp4.gguf'), 'MXFP4');
  assert.equal(loadedModel({ model_path: '/m/Qwen3-14B-Q8_0.gguf' }).quant, 'Q8_0');
  let n = 0;
  const ls = await serve((url, body) => {
    if (url === '/props') return { model_path: '/models/Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf', build_info: 'b6000-abc', default_generation_settings: { n_ctx: 8192 } };
    if (url === '/completion') {
      if (body.n_predict === 8) return { content: 'hi', timings: { predicted_n: 8, predicted_per_second: 30 } };
      if (body.n_predict === 1) return { content: 'x', timings: { predicted_n: 1, prompt_n: Math.ceil(body.prompt.length / 4) } };
      assert.equal(body.cache_prompt, false);
      return { content: 'x', timings: { predicted_n: 256, predicted_per_second: [50, 52, 51][n++ % 3], prompt_per_second: 900, prompt_n: Math.ceil(body.prompt.length / 4) } };
    }
    return { status: 404, body: {} };
  });
  const home = mkdtempSync(join(tmpdir(), 'tc-'));
  const r = await run(['bench', '--engine', 'llama.cpp', '--url', `127.0.0.1:${ls.address().port}`, '--gpu', 'l5060', '--no-share'], { TOKENCAST_HOME: home });
  ls.close();
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Engine  llama\.cpp b6000-abc/);
  assert.match(r.stdout, /Measured 51\.0 tok\/s/);
  const saved = JSON.parse(readFileSync(join(home, 'runs.jsonl'), 'utf8').trim());
  assert.equal(saved.engine, 'llama.cpp');
  assert.equal(saved.modelId, 'l8');
  assert.equal(saved.quant, 'Q4_K_M');
  assert.equal(saved.bits, 4);
  assert.equal(saved.ctx, 8192);                          // llama-server's own window
  assert.ok(Math.abs(saved.promptTokens - 4096) / 4096 < 0.05, `prompt ${saved.promptTokens}`);
});

test('bench --ctx is recorded with the run', async () => {
  const ol = await fakeOllama([]), home = mkdtempSync(join(tmpdir(), 'tc-'));
  await run(['bench', '--gpu', 'l5060', '--no-share', '--ctx', '8192'], { OLLAMA_HOST: `127.0.0.1:${ol.address().port}`, TOKENCAST_HOME: home });
  ol.close();
  const saved = JSON.parse(readFileSync(join(home, 'runs.jsonl'), 'utf8').trim());
  assert.equal(saved.ctx, 8192);
});

test('--gpus all: two identical cards are one machine', async () => {
  const { combineGpus } = await import('../src/detect.js');
  const two = combineGpus([{ name: 'Tesla T4', vramGB: 15, driver: '580' }, { name: 'Tesla T4', vramGB: 15, driver: '580' }]);
  assert.deepEqual(two, [{ name: '2x Tesla T4', vramGB: 30, driver: '580' }]);
  const mixed = [{ name: 'RTX 4090', vramGB: 24 }, { name: 'RTX 3060', vramGB: 12 }];
  assert.equal(combineGpus(mixed), mixed);
});
