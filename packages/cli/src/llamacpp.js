// A tiny llama.cpp client for `llama-server`. Like Ollama, it times itself: every
// /completion reply carries timings.predicted_per_second (tokens written per second).
import { statSync } from 'node:fs';
import { median, bitsFromQuant } from '../core/index.js';
import { benchPrompt, filler, sizeFiller } from './fill.js';

export function llamaBase(env = process.env, url = null) {
  let h = url || env.LLAMA_SERVER_URL || '127.0.0.1:8080';
  if (!/^https?:\/\//.test(h)) h = 'http://' + h;
  return h.replace(/\/+$/, '').replace('://0.0.0.0', '://127.0.0.1');
}

/** "Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf" -> "Q4_K_M" */
export function quantFromFile(file) {
  const m = String(file).match(/(?:^|[-_.])(I?Q\d(?:_[A-Z0-9]+)*|MXFP4|BF16|F16|F32)(?=[-_.]|$)/i);
  return m ? m[1].toUpperCase() : null;
}

export function llamaClient(base = llamaBase()) {
  async function call(path, body, ms) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(ms)
    });
    if (!res.ok) throw new Error(`llama-server ${path}: HTTP ${res.status} ${await res.text().catch(() => '')}`.trim());
    return res.json();
  }
  return {
    base,
    async props() { try { return await call('/props', null, 3000); } catch { return null; } },
    complete: (prompt, nPredict, ms = 600000) =>
      call('/completion', { prompt, n_predict: nPredict, temperature: 0, seed: 42, cache_prompt: false }, ms)
  };
}

/** What llama-server has loaded: one model per server. */
export function loadedModel(props) {
  const path = props && (props.model_path || props.default_generation_settings?.model);
  if (!path) return null;
  const file = String(path).split(/[\\/]/).pop();
  let sizeBytes = null;
  try { sizeBytes = statSync(path).size; } catch { /* server on another machine */ }
  const nCtx = Number(props.default_generation_settings?.n_ctx || props.n_ctx) || null;   // per slot
  return { tag: file, path, quant: quantFromFile(file), sizeBytes, nCtx };
}

/** Same shape as the Ollama benchModel result, so the CLI treats both alike. `ctx` is the server's window. */
export async function benchLlama(client, { runs = 3, maxTokens = 256, ctx = 4096, fill = 0, onRun } = {}) {
  await client.complete('Say hello.', 8);                    // warm-up
  const count = async p => (await client.complete(p, 1)).timings?.prompt_n || null;
  const { chars } = fill > 0 ? await sizeFiller(Math.round(fill * ctx), count) : { chars: 0 };
  const results = [];
  for (let i = 1; i <= runs; i++) {
    const r = await client.complete(benchPrompt(`Answer ${i}`, chars ? filler(chars, `run ${i}`) : ''), maxTokens);
    const t = r.timings || {};
    const one = { genTps: Number(t.predicted_per_second), promptTps: Number(t.prompt_per_second), tokens: t.predicted_n || 0, promptTokens: t.prompt_n || null };
    results.push(one);
    if (onRun) onRun(i, one);
  }
  return {
    genTps: median(results.map(r => r.genTps)),
    promptTps: median(results.map(r => r.promptTps)),
    promptTokens: median(results.map(r => r.promptTokens)) || null,
    runs: results, vramShare: null, quant: null, bits: null
  };
}

export { bitsFromQuant };
