// A tiny Ollama client. Ollama already measures speed for us: every reply carries
// eval_count (tokens written) and eval_duration (nanoseconds), so tok/s = count / seconds.
import { median, bitsFromQuant } from '../core/index.js';

export function ollamaBase(env = process.env) {
  let h = env.OLLAMA_HOST || '127.0.0.1:11434';
  if (!/^https?:\/\//.test(h)) h = 'http://' + h;
  return h.replace(/\/+$/, '').replace('://0.0.0.0', '://127.0.0.1');
}

export function ollamaClient(base = ollamaBase()) {
  async function call(path, body, ms) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(ms)
    });
    if (!res.ok) throw new Error(`Ollama ${path}: HTTP ${res.status} ${await res.text().catch(() => '')}`.trim());
    return res.json();
  }
  return {
    base,
    async version() { try { return (await call('/api/version', null, 2500)).version || 'unknown'; } catch { return null; } },
    async models() { return (await call('/api/tags', null, 5000)).models || []; },
    async running() { try { return (await call('/api/ps', null, 5000)).models || []; } catch { return []; } },
    generate: (model, prompt, options, ms = 600000) =>
      call('/api/generate', { model, prompt, stream: false, keep_alive: '5m', options }, ms),
    // free the card and the RAM before the next model loads
    async unload(model) { try { await call('/api/generate', { model, keep_alive: 0 }, 15000); } catch { /* already gone */ } }
  };
}

// The same question for everyone, so results are comparable. Never the user's own prompts.
export const BENCH_PROMPT = 'Explain how a city delivers clean water from a reservoir to a kitchen tap. ' +
  'Cover collection, treatment, storage, pumping and pipes, in plain language, in about 250 words.';

/** Find our model entry for an Ollama tag such as "llama3.1:8b-instruct-q4_K_M" or "qwen3:latest". */
export function modelForTag(tag, details, models) {
  const t = String(tag).toLowerCase().replace(/:latest$/, '');
  const tryMatch = name => {
    for (const m of models) for (const o of m.ollama || []) {
      if (name === o || name.startsWith(o + '-') || name.startsWith(o + '_')) return m;
    }
    return null;
  };
  let hit = tryMatch(t);
  if (!hit && details && details.parameter_size) {
    // "qwen3:latest" + "14.8B" -> the qwen3 model whose size is closest, within 15%
    const size = parseFloat(details.parameter_size), base = t.split(':')[0];
    const same = models.filter(m => (m.ollama || []).some(o => o.split(':')[0] === base));
    const best = same.sort((a, b) => Math.abs(a.totalB - size) - Math.abs(b.totalB - size))[0];
    if (best && Math.abs(best.totalB - size) / best.totalB <= 0.15) hit = best;
  }
  return hit;
}

/**
 * Measure one model: one warm-up to load it, then `runs` timed answers. The middle one counts.
 * `afterLoad` runs once the model is in memory and may throw to stop safely.
 * @returns {{ genTps, promptTps, runs, loadS, vramShare, quant, bits, paramSize }}
 */
export async function benchModel(client, tag, { runs = 3, maxTokens = 256, ctx = 4096, onRun, afterLoad } = {}) {
  const options = { num_predict: maxTokens, temperature: 0, seed: 42, num_ctx: ctx };
  const warm = await client.generate(tag, 'Say hello.', { ...options, num_predict: 8 });
  const loadS = (warm.load_duration || 0) / 1e9;
  const ps = (await client.running()).find(m => m.name === tag || m.model === tag);
  const vramShare = ps && ps.size ? Math.min(1, (ps.size_vram || 0) / ps.size) : null;
  if (afterLoad) await afterLoad({ vramShare });           // may throw to stop before the timed runs
  const results = [];
  for (let i = 1; i <= runs; i++) {
    // a different ending each time, so the engine can't reuse the last prompt
    const r = await client.generate(tag, `${BENCH_PROMPT} (Answer ${i}.)`, options);
    const gen = r.eval_count && r.eval_duration ? r.eval_count / (r.eval_duration / 1e9) : NaN;
    const pre = r.prompt_eval_count && r.prompt_eval_duration ? r.prompt_eval_count / (r.prompt_eval_duration / 1e9) : NaN;
    const one = { genTps: gen, promptTps: pre, tokens: r.eval_count || 0 };
    results.push(one);
    if (onRun) onRun(i, one);
  }
  const d = ps && ps.details ? ps.details : {};
  return {
    genTps: median(results.map(r => r.genTps)),
    promptTps: median(results.map(r => r.promptTps)),
    runs: results, loadS, vramShare,
    quant: d.quantization_level || null,
    bits: d.quantization_level ? bitsFromQuant(d.quantization_level) : null,
    paramSize: d.parameter_size || null
  };
}
