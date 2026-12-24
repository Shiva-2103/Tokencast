// Tokencast core: the forecast formula, shared by the website and the CLI.
// Pure JavaScript with no imports, so the same file runs in Node and in the browser
// (scripts/build-site.js wraps it for the site).
//
// The idea: to write each token, the machine reads the model's active weights from
// memory once. Speed ~ usable memory bandwidth / bytes read per token.

export const DEFAULTS = {
  bandwidthEfficiency: 0.7, // share of the spec-sheet bandwidth real engines reach
  overheadMs: 0.5,          // fixed per-token cost (kernel launches, sampling) on a local RTX card
  moeOverheadMs: 2.75,      // extra per-token cost of expert routing in MoE models
  engineMemoryGB: 1.2,      // engine buffers, CUDA context
  ramBandwidthGBs: 60,      // system RAM road, used for the part that spills over
  moeEfficiency: 1,         // share of the GPU road MoE models keep (expert routing costs some cards speed)
  spillLimitGB: 32,         // how much may spill into system RAM before we call it a storm
  prefillEfficiency: 0.25,  // share of FP16 TFLOPS reached while reading the prompt
  promptTokens: 2000        // prompt size for the first-token estimate
};

export const WEATHER = {
  clear: { title: 'Clear skies', line: 'Fits in memory. Full speed.' },
  cloud: { title: 'Cloudy', line: 'Spills into system RAM. Slow.' },
  storm: { title: 'Storm', line: "Won't load on this machine." }
};

/** Bytes each parameter takes at a given precision, including quantization scales. */
export function bytesPerParam(model, bits) {
  if (bits <= 4) return model.native4bit ? 0.53 : 0.6;
  if (bits <= 8) return bits <= 5 ? 0.72 : bits <= 6 ? 0.85 : 1.06;
  return 2;
}

/** Precision in bits from an engine's quantization label, e.g. "Q4_K_M" -> 4, "F16" -> 16, "MXFP4" -> 4. */
export function bitsFromQuant(label) {
  const s = String(label || '').toUpperCase();
  if (/MXFP4|FP4|NF4|Q4|IQ4|INT4/.test(s)) return 4;
  if (/Q5/.test(s)) return 5;
  if (/Q6/.test(s)) return 6;
  if (/Q8|FP8|INT8/.test(s)) return 8;
  if (/F16|BF16|FP16/.test(s)) return 16;
  if (/F32/.test(s)) return 32;
  if (/Q3|IQ3/.test(s)) return 4;
  return 4;
}

/**
 * Precision named in a model file or tag, or null when the name doesn't say.
 * "Qwen3-32B-Q6_K.gguf" -> 6, "qwen3:32b-q8_0" -> 8, "qwen3:32b" -> null.
 * Unlike bitsFromQuant, it never guesses 4, so a caller can tell "4-bit" from "not stated".
 */
export function bitsFromName(name) {
  const s = String(name || '').toUpperCase();
  const tok = '(?:^|[^A-Z0-9])';           // the quant label starts a word: "-Q6_K", ":Q8_0", " FP16"
  const m = s.match(new RegExp(tok + '(MXFP4|NVFP4|FP4|NF4|I?Q[2-8](?:_[A-Z0-9]+)*|INT[48]|FP8|BF16|FP16|F16|F32)(?=$|[^A-Z0-9]|_)'));
  if (m) return /^I?Q[23]/.test(m[1]) ? Number(m[1].replace(/^I?Q/, '')[0]) : bitsFromQuant(m[1]);
  const w = s.match(/(?:^|[^A-Z0-9])(\d{1,2})-?BIT\b/);
  return w ? Number(w[1]) : null;
}

/** KV cache per token, in KB, from a Hugging Face config.json: K and V, every layer, 2 bytes each. */
export function kvKBPerToken(config) {
  const c = config.text_config || config;
  const layers = c.num_hidden_layers;
  const heads = c.num_attention_heads;
  const kvHeads = c.num_key_value_heads || heads;
  const headDim = c.head_dim || (c.hidden_size && heads ? c.hidden_size / heads : 0);
  if (!layers || !kvHeads || !headDim) return null;
  return Math.round((2 * layers * kvHeads * headDim * 2) / 1000);
}

/**
 * The tuning knobs for one machine. Later layers win:
 *   DEFAULTS < calibration.default < calibration.classes[hw.category] < calibration.hardware[hw.id]
 * Classes are the GPU groups in hardware.json (laptop, desktop, workstation, cloud), so a card
 * nobody has measured yet borrows the timing of measured cards like it.
 */
export function calibrationFor(hw, calibration) {
  const c = calibration || {};
  return Object.assign({}, DEFAULTS, c.default,
    c.classes && hw && c.classes[hw.category],
    c.hardware && hw && c.hardware[hw.id]);
}

/** Fixed time per token in ms: kernel launches and sampling, plus expert routing for MoE models. */
export function overheadMsFor(model, cal) {
  return cal.overheadMs + (model.activeB < model.totalB ? cal.moeOverheadMs : 0);
}

/**
 * The forecast.
 * @param {object} hw    hardware entry (memoryGB, bandwidthGBs, fp16Tflops, usableShare)
 * @param {object} model model entry (totalB, activeB, kvKBPerToken, native4bit)
 * @param {object} [o]   { bits=4, ctx=8192, engine, calibration, spillLimitGB }
 */
export function estimate(hw, model, o = {}) {
  const bits = o.bits || 4, ctx = o.ctx || 8192;
  const cal = calibrationFor(hw, o.calibration);
  const engineFactor = (o.calibration && o.engine && o.calibration.engines && o.calibration.engines[o.engine]) || 1;
  const spillLimit = o.spillLimitGB != null ? o.spillLimitGB : cal.spillLimitGB;

  const bpp = bytesPerParam(model, bits);
  const weightsGB = model.totalB * bpp;
  const kvGB = (model.kvKBPerToken * ctx) / 1e6;
  const needGB = weightsGB + kvGB + cal.engineMemoryGB;
  const usableGB = hw.memoryGB * (hw.usableShare || 0.94);
  // each token reads the active weights plus, on average, half of the conversation cache
  const perTokenGB = model.activeB * bpp + kvGB / 2;
  // MoE models jump between experts every token; on some cards that wastes part of the road
  const road = cal.bandwidthEfficiency * hw.bandwidthGBs * (model.activeB < model.totalB ? cal.moeEfficiency : 1);

  const overheadS = overheadMsFor(model, cal) / 1000;

  let state = 'clear', spillShare = 0;
  let seconds = perTokenGB / road + overheadS;
  if (needGB > usableGB) {
    if (needGB <= usableGB + spillLimit) {
      state = 'cloud';
      spillShare = (needGB - usableGB) / needGB;
      seconds = (perTokenGB * (1 - spillShare)) / road +
        (perTokenGB * spillShare) / (cal.bandwidthEfficiency * cal.ramBandwidthGBs) +
        overheadS;
    } else state = 'storm';
  }
  const tps = state === 'storm' ? 0 : (1 / seconds) * engineFactor;
  const ttftS = (2 * model.activeB * 1e9 * cal.promptTokens) / (hw.fp16Tflops * 1e12 * cal.prefillEfficiency);
  return { bits, ctx, bytesPerParam: bpp, weightsGB, kvGB, needGB, usableGB, perTokenGB, spillShare, state, tps, ttftS };
}

/** Every model on one machine, fastest first, storms last. */
export function forecastAll(hw, models, o = {}) {
  return models.map(m => ({ model: m, ...estimate(hw, m, o) }))
    .sort((a, b) => (a.state === 'storm') - (b.state === 'storm') || b.tps - a.tps);
}

/** Normalise a GPU name the way nvidia-smi prints it, e.g. "NVIDIA GeForce RTX 5060 Laptop GPU". */
export function normalizeGpuName(name) {
  const s = String(name || '').toLowerCase();
  const laptop = /laptop|mobile|max-q/.test(s);
  const core = s.replace(/nvidia|geforce|laptop|mobile|max-q|gpu|blackwell|workstation edition|server edition|\(r\)|\(tm\)/g, ' ')
    .replace(/\b\d+\s?gb\b/g, ' ').replace(/\s+/g, ' ').trim();
  return { core, laptop };
}

/** Find the hardware entry for a GPU name. Longest exact match wins; "rtx 5070" never matches "rtx 5070 ti". */
export function matchHardware(gpuName, hardware) {
  const { core, laptop } = normalizeGpuName(gpuName);
  let best = null;
  for (const h of hardware) {
    const keys = [h.match, ...(h.aliases || [])];
    for (const k of keys) {
      const hit = core === k || (core.startsWith(k + ' ') && !/^(ti|super)\b/.test(core.slice(k.length + 1)));
      if (!hit) continue;
      if (!h.unifiedMemory && !!h.laptop !== laptop) continue;
      if (!best || k.length > best.len) best = { h, len: k.length };
    }
  }
  return best ? best.h : null;
}

/**
 * Find our model entry for a GGUF file name, as llama.cpp and LM Studio report it,
 * e.g. "Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf" -> Llama 3.1 8B.
 * Every word of the model's name must appear in the file name; the longest name wins,
 * so "Qwen3 30B-A3B" beats "Qwen3 14B" only when 30b and a3b are both there.
 */
export function modelForFile(file, models) {
  const words = s => String(s || '').toLowerCase().replace(/\.gguf$/, '').split(/[^a-z0-9]+/).filter(Boolean);
  // "3.1" in a name is two words, "3" and "1"; "gpt-oss-20b" is three
  const have = new Set(words(String(file).split(/[\\/]/).pop()));
  let best = null;
  for (const m of models) {
    const need = words(m.name);
    if (need.length && need.every(w => have.has(w)) && (!best || need.length > best.n)) best = { m, n: need.length };
  }
  return best ? best.m : null;
}

/** Middle value of a list; ignores a single odd run. */
export function median(xs) {
  const s = xs.filter(x => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Short number for people: 214, 43.8, 8.64. */
export function fmt(n) {
  return n >= 100 ? String(Math.round(n)) : n >= 10 ? n.toFixed(1) : n.toFixed(2);
}
