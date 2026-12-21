#!/usr/bin/env node
// tokencast: forecast and measure local AI model speed on your machine.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { estimate, forecastAll, fmt, WEATHER, bitsFromQuant, bitsFromName, modelForFile } from '../core/index.js';
import { detect } from '../src/detect.js';
import { ollamaClient, benchModel, modelForTag } from '../src/ollama.js';
import { llamaBase, llamaClient, loadedModel, benchLlama } from '../src/llamacpp.js';
import { readResources, fitCheck, liveVram, needFromFileGB, explainEngineError, freeDiskGB, ollamaModelsDir } from '../src/guard.js';
import { DEFAULT_FILL, parseFill } from '../src/fill.js';
import { loadConfig, saveConfig, appendRun, readRuns, home } from '../src/store.js';
import { shareRun, apiUrl } from '../src/share.js';

const json = f => JSON.parse(readFileSync(new URL(`../core/data/${f}`, import.meta.url), 'utf8'));
const HW = json('hardware.json').hardware;
const MODELS = json('models.json').models;
const CAL = json('calibration.json');
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const SITE = 'https://tokencast.fyi';

// ---------- arguments ----------
const argv = process.argv.slice(2);
const has = f => argv.includes(f);
const val = f => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
const valued = new Set(['--gpu', '--gpus', '--bits', '--ctx', '--runs', '--engine', '--url', '--fill']);
const positional = argv.filter((a, i) => !a.startsWith('--') && !valued.has(argv[i - 1]));
const cmd = positional[0] || 'forecast';
const rest = positional.slice(1);
const asJson = has('--json');
const BITS = [4, 5, 6, 8, 16];          // precisions the forecast knows how to size
const bitsArg = val('--bits') == null ? null : Number(val('--bits'));
const bits = bitsArg || 4;
const ctx = Number(val('--ctx')) || 8192;
const k = n => n >= 1024 ? `${Math.round(n / 1024)}K` : String(n);

// ---------- output ----------
const useColor = process.stdout.isTTY && !process.env.NO_COLOR && !asJson;
const paint = code => s => useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s);
const c = { bold: paint(1), dim: paint(2), gold: paint(33), red: paint(31), green: paint(32), gray: paint(90), white: paint(97) };
const out = (...a) => { if (!asJson) console.log(...a); };
const wx = s => s === 'clear' ? c.gold('clear ') : s === 'cloud' ? c.gray('cloudy') : c.red('storm ');
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

function help() {
  console.log(`${c.bold('tokencast')} ${VERSION}: how fast will AI models run on this machine?

  ${c.white('npx tokencast')}                 forecast every model for your GPU (no download)
  ${c.white('npx tokencast fit <model>')}     will it fit? check memory and disk before you download
  ${c.white('npx tokencast bench')}           measure the Ollama models you have installed
  ${c.white('npx tokencast bench <tag>')}     measure one, e.g. llama3.1:8b
  ${c.white('npx tokencast history')}         your saved runs
  ${c.white('npx tokencast config')}          show settings; ${c.dim('config set api-url <url>')}

Options
  --gpu "<name or id>"   forecast another GPU, e.g. --gpu "RTX 5090" (plan a purchase)
  --bits 4|5|6|8|16      precision for the forecast (default 4; fit reads Q6, Q8… from the name)
  --ctx <tokens>         conversation length (forecast default 8192, bench 4096)
  --fill <share>         bench: how full the conversation is while timing (default 0.5;
                         0 times a short question only)
  --runs <n>             timed runs per model (default 3)
  --gpus all             several identical cards count as one machine (e.g. 2x Tesla T4)
  --engine <name>        bench engine: ollama (default) or llama.cpp
  --url <address>        where llama-server listens (default 127.0.0.1:8080)
  --force                load a model even when memory looks too tight
  --all                  bench models even if the forecast says they won't load
  --share / --no-share   upload results without asking / never ask
  --json                 machine-readable output

Results are always saved in ${home()}. Nothing is uploaded unless you say yes.`);
}

function printMachine(m) {
  out(c.dim(m.simulated ? 'Planning for this machine…' : 'Checking your machine…'));
  for (const g of m.gpus) out(`  ${pad('GPU', 7)} ${g.name}${g.vramGB ? ` · ${g.vramGB} GB` : ''}`);
  if (m.hardware) out(`  ${pad('Road', 7)} ${m.hardware.bandwidthGBs.toLocaleString('en-US')} GB/s ${c.dim('(hardware table)')}`);
  if (!m.simulated) out(`  ${pad('RAM', 7)} ${m.ramGB} GB`);
  if (m.note) out(`  ${c.gold('!')} ${m.note}`);
}

const spillLimit = m => m.simulated ? undefined : Math.max(0, m.ramGB - 6);

// ---------- commands ----------
async function forecast() {
  if (bitsArg != null && !BITS.includes(bitsArg)) { console.error(`--bits takes ${BITS.join(', ')}`); process.exitCode = 1; return; }
  const m = await detect(HW, val('--gpu'), { allGpus: val('--gpus') === 'all' });
  const ol = ollamaClient(), olv = m.simulated ? null : await ol.version();
  const installed = olv ? await ol.models().catch(() => []) : [];
  if (!asJson) {
    printMachine(m);
    if (!m.simulated) out(`  ${pad('Engine', 7)} ${olv ? `Ollama ${olv} · ${installed.length} model${installed.length === 1 ? '' : 's'} installed` : c.dim('Ollama not found')}`);
  }
  if (!m.hardware) {
    if (asJson) console.log(JSON.stringify({ machine: m, forecast: null }, null, 2));
    return;
  }
  const rows = forecastAll(m.hardware, MODELS, { bits, ctx, calibration: CAL, spillLimitGB: spillLimit(m) });
  if (asJson) {
    console.log(JSON.stringify({ machine: m, bits, ctx, forecast: rows.map(r => ({ id: r.model.id, name: r.model.name, state: r.state, tps: +r.tps.toFixed(2), needGB: +r.needGB.toFixed(2), usableGB: +r.usableGB.toFixed(2) })) }, null, 2));
    return;
  }
  out(`\n${c.dim(`Your forecast · ${bits}-bit · ${(ctx / 1024).toFixed(0)}K conversation`)}`);
  const have = new Set(installed.map(t => modelForTag(t.name, t.details, MODELS)?.id).filter(Boolean));
  for (const r of rows) {
    const speed = r.state === 'storm' ? c.red("won't load") : `${lpad(fmt(r.tps), 6)} tok/s`;
    const mark = have.has(r.model.id) ? c.green(' ● installed') : '';
    out(`  ${wx(r.state)}  ${pad(r.model.name, 18)}${speed}${r.state === 'cloud' ? c.dim('  spills into RAM') : ''}${mark}`);
  }
  out(c.dim(`\n${WEATHER.clear.title}: fits. Cloudy: spills over, slow. Storm: won't load. Estimates, not measurements.`));
  out(olv ? c.dim(`Measure what you have: npx tokencast bench`) : c.dim(`Install Ollama (ollama.com) to measure real speed with: npx tokencast bench`));
}

async function ask(q) {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question(q)).trim().toLowerCase();
  rl.close();
  return a === 'y' || a === 'yes';
}

// One engine interface for the bench: Ollama (many models) or llama-server (one loaded model).
async function openEngine(name) {
  if (name === 'llama.cpp') {
    const cl = llamaClient(llamaBase(process.env, val('--url'))), props = await cl.props();
    if (!props) return { error: `llama-server is not answering at ${cl.base}. Start it with your model, e.g. ${c.white('llama-server -m model.gguf -ngl 99')}, or pass --url.` };
    const lm = loadedModel(props);
    return {
      name: 'llama.cpp', label: 'llama.cpp', version: String(props.build_info || 'unknown').slice(0, 40),
      list: async () => lm ? [{ name: lm.tag, size: lm.sizeBytes, details: { quantization_level: lm.quant } }] : [],
      ctx: lm?.nCtx || null,
      modelFor: t => modelForFile(t.name, MODELS),
      preloaded: true,
      bench: (t, o) => benchLlama(cl, o),
      unload: async () => {}
    };
  }
  const ol = ollamaClient(), v = await ol.version();
  if (!v) return { error: `${c.red('Ollama is not running.')} Install it from ollama.com, start it, then pull a model: ${c.white('ollama pull llama3.1:8b')}` };
  return {
    name: 'ollama', label: 'Ollama', version: v,
    list: () => ol.models(),
    running: () => ol.running(),
    capabilities: t => ol.capabilities(t.name),
    modelFor: t => modelForTag(t.name, t.details, MODELS),
    preloaded: false,
    bench: (t, o) => benchModel(ol, t.name, o),
    unload: t => ol.unload(t.name)
  };
}

async function bench() {
  const cfg = loadConfig();
  const m = await detect(HW, val('--gpu'), { allGpus: val('--gpus') === 'all' });
  const engineName = /^llama/i.test(val('--engine') || '') ? 'llama.cpp' : 'ollama';
  const runsN = Number(val('--runs')) || 3;
  const fill = val('--fill') == null ? DEFAULT_FILL : parseFill(val('--fill'));
  // In JSON mode every model gets an entry: a run, or { status: 'skipped' | 'failed', reason }.
  const results = [], misses = [];
  const miss = (modelTag, status, reason, requested) => { misses.push({ modelTag, status, reason, requested }); };
  const finish = () => {
    // Fail loudly: a scheduled bench must not count "nothing measured" as a success.
    if (!results.length || misses.some(x => x.requested)) process.exitCode = 1;
    if (asJson) console.log(JSON.stringify([...results.map(r => ({ status: 'ok', ...r })), ...misses.map(({ requested, ...x }) => x)], null, 2));
  };
  if (fill == null) { console.error(`--fill takes a share from 0 to 0.9, e.g. --fill 0.5 or --fill 50%`); process.exitCode = 1; return; }
  if (!asJson) printMachine(m);
  const eng = await openEngine(engineName);
  if (eng.error) { out(`\n${eng.error}`); miss(null, 'failed', eng.error.replace(/\x1b\[\d+m/g, ''), true); return finish(); }
  out(`  ${pad('Engine', 7)} ${eng.label} ${eng.version}`);
  // llama-server sets its own window when it starts; Ollama takes ours
  const benchCtx = eng.ctx || Number(val('--ctx')) || 4096;
  if (eng.ctx && val('--ctx') && Number(val('--ctx')) !== eng.ctx) out(c.dim(`  llama-server was started with a ${k(eng.ctx)} window (-c), so the bench uses that, not --ctx.`));
  const installed = await eng.list();
  // smallest first, so the safest models run before the big ones
  let targets = rest.length && !eng.preloaded ? rest : [...installed].sort((a, b) => (a.size || 0) - (b.size || 0)).map(t => t.name);
  const requested = rest.length > 0 && !eng.preloaded;
  if (!targets.length) { out(`\nNo models installed. Try: ${c.white('ollama pull llama3.1:8b')}`); miss(null, 'failed', 'no models installed', true); return finish(); }

  let crashes = 0;
  for (const [ti, tag] of targets.entries()) {
    const t = installed.find(x => x.name === tag || x.name === tag + ':latest');
    if (!t) { out(`\n${c.red('x')} ${tag}: not installed in ${eng.label}`); miss(tag, 'failed', `not installed in ${eng.label}`, true); continue; }
    // Embedding models can't write text, so there is no speed to measure.
    const caps = eng.capabilities ? await eng.capabilities(t) : null;
    if (caps && !caps.includes('completion')) {
      const why = `${caps.includes('embedding') ? 'an embedding model' : `can only do ${caps.join(', ') || 'nothing we test'}`}: it doesn't write text, so there is no speed to measure`;
      out(`\n${requested ? c.red('x') : c.dim('skip')} ${requested ? t.name : c.dim(t.name)}${c.dim(`: ${why}`)}`);
      miss(t.name, requested ? 'failed' : 'skipped', why, requested); continue;
    }
    const model = eng.modelFor(t);
    const tBits = t.details?.quantization_level ? bitsFromQuant(t.details.quantization_level) : bits;
    const est = m.hardware && model ? estimate(m.hardware, model, { bits: tBits, ctx: benchCtx, engine: eng.name, calibration: CAL, spillLimitGB: spillLimit(m) }) : null;
    if (est && est.state === 'storm' && !has('--all') && !rest.length) {
      out(`\n${c.dim(`skip ${t.name}: forecast says it won't fit (use --all to try anyway)`)}`);
      miss(t.name, 'skipped', "the forecast says it won't fit (--all tries anyway)", false); continue;
    }
    // Memory check before loading: the crash we never want is RAM spilling onto a full disk.
    if (!eng.preloaded && !m.simulated) {
      const res = readResources();
      const needGB = est ? est.needGB : t.size ? needFromFileGB(t.size, benchCtx) : null;
      const live = liveVram(m.gpus[0], eng.running ? await eng.running() : [], t.name);
      const fit = needGB ? fitCheck({ needGB, vramGB: m.gpus[0]?.vramGB ?? null, freeRamGB: res.freeRamGB, freeDiskGB: res.freeDiskGB, live }) : { level: 'ok', lines: [] };
      if (fit.level === 'stop' && !has('--force')) {
        out(`\n${c.white(t.name)} ${c.gold('not loaded: not enough memory')}`);
        for (const l of fit.lines) out(`  ${l}`);
        const go = !has('--share') && !asJson && await ask('  Load it anyway? (y/N) ');
        if (!go) { miss(t.name, 'skipped', 'not loaded: not enough memory (--force loads it anyway)', requested); continue; }
      } else if (fit.lines.length) fit.lines.forEach(l => out(`\n${c.dim(l)}`));
    }
    const depth = fill > 0 ? `${k(benchCtx)} conversation, ${Math.round(fill * 100)}% full` : `${k(benchCtx)} window, short question`;
    out(`\n${c.white(t.name)} ${c.dim(`via ${eng.label} · ${t.details?.quantization_level || '?'} · ${depth} · loading, then ${runsN} runs`)}`);
    let r;
    try {
      r = await eng.bench(t, {
        runs: runsN, ctx: benchCtx, fill,
        onRun: (i, x) => out(`  run ${i}  ${lpad(fmt(x.genTps), 7)} tok/s`),
        afterLoad: () => {
          if (m.simulated || has('--force')) return;
          const free = readResources().freeRamGB;
          if (free < 1) throw new Error(`RAM is almost full after loading (${free.toFixed(1)} GB free), so the bench stopped to keep the computer safe`);
        }
      });
    } catch (e) {
      const why = /RAM is almost full/.test(e.message) ? { reason: e.message, hint: 'Close other apps or pick a smaller model.', crash: false } : explainEngineError(e.message);
      out(`  ${c.red('failed:')} ${why.reason}`);
      if (why.hint) out(`  ${c.dim(why.hint)}`);
      miss(t.name, 'failed', why.reason, true);
      await eng.unload(t);
      if (why.crash && ++crashes >= 2) {
        out(`\n${c.gold('Stopping: the engine failed twice in a row. Fix that first, then run the bench again.')}`);
        for (const left of targets.slice(ti + 1)) miss(left, 'skipped', 'not tried: the engine failed twice in a row', requested);
        break;
      }
      continue;
    }
    crashes = 0;
    await eng.unload(t);
    const off = est && est.tps ? (r.genTps - est.tps) / est.tps : null;
    let line = `  ${c.green(`Measured ${fmt(r.genTps)} tok/s`)}`;
    if (off == null) line += c.dim(' · no forecast for this model yet');
    else {
      const tone = Math.abs(off) <= 0.15 ? c.green : c.gold;
      line += ` · forecast ${fmt(est.tps)} · ` + tone(`${Math.round(Math.abs(off) * 100)}% ${off >= 0 ? 'faster' : 'slower'}`);
    }
    out(line);
    if (r.promptTokens && fill > 0) {
      const want = Math.round(fill * benchCtx), got = r.promptTokens;
      const near = Math.abs(got - want) / want <= 0.1;
      out(`  ${(near ? c.dim : c.gold)(`conversation: ${got.toLocaleString('en-US')} of ${benchCtx.toLocaleString('en-US')} tokens filled (${Math.round(got / benchCtx * 100)}%, aimed for ${Math.round(fill * 100)}%)`)}`);
    } else if (fill === 0 && est) out(c.dim(`  short question only (--fill 0): the forecast assumes a half-full conversation, so expect this to be faster`));
    if (r.vramShare != null && r.vramShare < 0.98) out(`  ${c.gray(`cloudy: only ${Math.round(r.vramShare * 100)}% of it is on the GPU`)}`);
    const quant = r.quant || t.details?.quantization_level || null;
    const run = {
      at: new Date().toISOString(), cliVersion: VERSION, os: m.os,
      gpuName: m.gpus[0]?.name || null, hardwareId: m.hardware?.id || null, vramGB: m.gpus[0]?.vramGB ?? null, ramGB: m.ramGB, driver: m.gpus[0]?.driver || null,
      engine: eng.name, engineVersion: eng.version, modelId: model?.id || null, modelTag: t.name, bits: r.bits ?? (quant ? bitsFromQuant(quant) : tBits), quant,
      ctx: benchCtx, fill, promptTokens: r.promptTokens ?? null, loadS: Number.isFinite(r.loadS) ? +r.loadS.toFixed(2) : null,
      genTps: +r.genTps.toFixed(2), promptTps: Number.isFinite(r.promptTps) ? +r.promptTps.toFixed(1) : null,
      runs: r.runs.map(x => ({ genTps: +x.genTps.toFixed(2), promptTps: Number.isFinite(x.promptTps) ? +x.promptTps.toFixed(1) : null, tokens: x.tokens, promptTokens: x.promptTokens ?? null })),
      vramShare: r.vramShare, estimateTps: est ? +est.tps.toFixed(2) : null, simulated: m.simulated, shared: false
    };
    results.push(run);
  }
  if (!results.length) return finish();

  const shareable = results.filter(r => !r.simulated);
  let doShare = false;
  if (has('--share')) doShare = true;
  else if (!has('--no-share') && !asJson && shareable.length) {
    out(c.dim(`\nSharing sends only these numbers, your GPU, driver and engine version. Never prompts or files.\nShared numbers are published on tokencast as open data (CC BY 4.0).`));
    doShare = await ask(`Share ${shareable.length === 1 ? 'this result' : `these ${shareable.length} results`} with Tokencast? (y/N) `);
  }
  if (doShare) {
    for (const r of shareable) {
      const s = await shareRun(r, cfg);
      r.shared = s.ok;
      if (s.ok) {
        out(c.green(`  shared ${r.modelTag}`) + (s.stats ? c.dim(` · ${s.stats.devices} machine(s) measured this setup, median ${fmt(s.stats.median_tps)} tok/s`) : ''));
        if (!s.held && r.hardwareId && r.modelId && [4, 8, 16].includes(r.bits)) {
          // a picture card of this run, ready to post: "My RTX 5060 Laptop ran Llama 3.1 8B at 51.5 tok/s"
          const q = new URLSearchParams({ hw: r.hardwareId, md: r.modelId, q: r.bits, me: r.genTps, ...(r.estimateTps ? { fc: r.estimateTps } : {}) });
          out(`  ${c.dim('Post your card:')} ${SITE}/?${q}#mine`);
        }
        if (s.held) out(c.gold('  It\'s far from the forecast, so it\'s held for a quick look before it shows on the site.'));
        else if (m.hardware?.category === 'cloud') out(c.dim('  Cloud GPUs stay at Measured: every session is a new machine, so one person could look like three.'));
        else if (s.stats && !s.stats.verified) { const left = Math.max(1, 3 - (s.stats.devices || 0)); out(c.dim(`  ${left} more machine${left === 1 ? '' : 's'} on other networks will make it Verified. Ask a friend with the same GPU!`)); }
        else if (s.stats && s.stats.verified) out(c.dim('  This setup is Verified: 3+ machines agree.'));
      }
      else if (s.reason === 'not-configured') { out(c.dim('  Sharing is turned off on this machine (config set api-url default turns it back on). Your results are saved locally.')); break; }
      else out(c.gold(`  could not share ${r.modelTag}: ${s.reason}`));
    }
  }
  for (const r of results) appendRun(r);
  out(c.dim(`\nSaved to ${home()}/runs.jsonl`));
  finish();
}

// Will a model fit, before downloading it? Uses the forecast's memory sum and the live machine.
async function fit() {
  const q = rest.join(' ').trim();
  if (!q) { out(`Which model? e.g. ${c.white('tokencast fit gpt-oss:20b')} or ${c.white('tokencast fit "Qwen3 14B"')}`); process.exitCode = 1; return; }
  const lc = q.toLowerCase();
  const model = MODELS.find(x => x.id === lc || x.name.toLowerCase() === lc) || modelForTag(q, null, MODELS) || modelForFile(q, MODELS);
  const m = await detect(HW, val('--gpu'), { allGpus: val('--gpus') === 'all' });
  if (!asJson) printMachine(m);
  if (!model) { out(`\n${c.gold('!')} "${q}" is not in the Tokencast model list yet. Known models: ${MODELS.map(x => x.name).join(', ')}`); process.exitCode = 1; return; }
  if (!m.hardware) { out(`\nNo forecast without a known GPU.`); return; }
  // Precision: the file or tag name wins ("Qwen3-32B-Q6_K.gguf", "qwen3:32b-q8_0"), then --bits, then 4.
  // Never assume 4-bit over a name that says otherwise.
  const named = bitsFromName(q);
  if (named && bitsArg && named !== bitsArg) {
    out(`\n${c.red('x')} "${q}" is a ${named}-bit file, but --bits ${bitsArg} was given. Drop --bits or pick the file that matches.`);
    process.exitCode = 1; return;
  }
  const qb = named || bits;
  if (!BITS.includes(qb)) {
    out(`\n${c.red('x')} ${qb}-bit files aren't supported yet. Tokencast sizes ${BITS.join(', ')}-bit files.`);
    process.exitCode = 1; return;
  }
  const fctx = Number(val('--ctx')) || 4096;
  const est = estimate(m.hardware, model, { bits: qb, ctx: fctx, calibration: CAL, spillLimitGB: spillLimit(m) });
  const res = m.simulated ? null : readResources();
  // What the card has free right now, and what Ollama could unload to make room
  const ol = ollamaClient();
  const live = m.simulated ? null : liveVram(m.gpus[0], await ol.running());
  const check = () => fitCheck({ needGB: est.needGB, vramGB: m.gpus[0]?.vramGB ?? null, freeRamGB: res.freeRamGB, freeDiskGB: res.freeDiskGB, live });
  const card = (m.gpus[0]?.vramGB ?? m.hardware.memoryGB) * 0.94;
  const dl = est.weightsGB * 1.1;                          // files carry some layers at higher precision
  const modelsDir = ollamaModelsDir();
  const dirFree = m.simulated ? null : (freeDiskGB(modelsDir) ?? freeDiskGB(home()));
  const g = n => `${n >= 10 ? Math.round(n) : n.toFixed(1)} GB`;
  if (asJson) {
    const fc = res ? check() : null;
    const r1 = n => n == null ? null : +n.toFixed(1);
    console.log(JSON.stringify({
      model: model.id, bits: qb, bitsFrom: named ? 'name' : bitsArg ? '--bits' : 'default', ctx: fctx,
      downloadGB: r1(dl), needGB: r1(est.needGB), state: est.state, tps: +est.tps.toFixed(2),
      freeRamGB: res && r1(res.freeRamGB), freeDiskGB: r1(dirFree),
      freeVramGB: live ? r1(live.freeVramGB) : null, reclaimableVramGB: live ? r1(live.reclaimableGB) : null,
      fitsIdle: fc ? fc.fitsIdle : null, fitsNow: fc ? fc.fitsNow : null,
      verdict: fc ? fc.level : null, notes: fc ? fc.lines : []
    }, null, 2));
    return;
  }
  out(`\n${c.white(model.name)} ${c.dim(`· ${qb}-bit${named ? ' (from the name)' : ''} · ${Math.round(fctx / 1024)}K conversation`)}`);
  out(`  ${pad('Download', 9)} about ${g(dl)}${dirFree != null ? c.dim(`  (${g(dirFree)} free where Ollama keeps models)`) : ''}`);
  const spill = Math.max(0, est.needGB - card);
  out(`  ${pad('Memory', 9)} needs about ${g(est.needGB)}: ${spill > 0 ? `${g(card)} on the card, ${g(spill)} in RAM` : 'all of it on the card'}${res ? c.dim(`  (${g(res.freeRamGB)} RAM free now${live ? `, ${g(live.freeVramGB)} free on the card` : ''})`) : ''}`);
  out(`  ${pad('Forecast', 9)} ${est.state === 'storm' ? c.red("won't load") : `${wx(est.state).trim()} · ${fmt(est.tps)} tok/s`}`);
  let verdict, lines = [];
  if (est.state === 'storm') verdict = c.red("Don't download it: it won't load on this machine.");
  else if (dirFree != null && dl + 5 > dirFree) verdict = c.red(`Not enough disk: the download needs about ${g(dl)} and there is ${g(dirFree)} free.`);
  else if (res) {
    const fc = check();
    lines = fc.lines;
    verdict = fc.level === 'ok' ? c.green('Fits on the card. Go ahead.')
      : fc.fitsIdle && fc.fitsNow === false ? c.gold('Fits on an idle card, but not right now.') + (fc.level === 'stop' ? ' ' + c.red("Don't run it now.") : '')
      : fc.level === 'warn' ? c.gold('Runs, slowly: part of it lives in RAM.') : c.red("Don't run it now.");
  } else verdict = spill > 0 ? c.gold('Part of it would run from RAM on that machine.') : c.green('Fits on that card.');
  out(`  ${pad('Verdict', 9)} ${verdict}`);
  for (const l of lines.filter(l => !/^Cloudy:/.test(l))) out(`  ${' '.repeat(9)} ${c.dim(l)}`);
}

function history() {
  const runs = readRuns();
  if (asJson) return console.log(JSON.stringify(runs, null, 2));
  if (!runs.length) return out('No runs yet. Try: npx tokencast bench');
  for (const r of runs.slice(-30)) out(`  ${r.at.slice(0, 16).replace('T', ' ')}  ${pad(r.modelTag, 22)} ${lpad(fmt(r.genTps), 7)} tok/s  ${c.dim(r.gpuName || '')}${r.shared ? c.green(' shared') : ''}`);
}

function config() {
  const cfg = loadConfig();
  if (rest[0] === 'set' && rest[1] === 'api-url') {
    if (!rest[2] || rest[2] === 'default') delete cfg.apiUrl; else cfg.apiUrl = rest[2];
    saveConfig(cfg);
    return out(`api-url set to ${apiUrl(cfg) || '(off: sharing disabled)'}`);
  }
  out(`  folder   ${home()}\n  api-url  ${apiUrl(cfg) || c.dim('(off: sharing disabled)')}\n  device   ${cfg.deviceKey.slice(0, 8)}… ${c.dim('(random, groups your runs)')}`);
}

const commands = { forecast, bench, fit, history, config };
if (has('--help') || has('-h') || cmd === 'help') help();
else if (has('--version') || has('-v')) console.log(VERSION);
else if (!commands[cmd]) { console.error(`Unknown command "${cmd}". Try: npx tokencast --help`); process.exitCode = 1; }
else Promise.resolve().then(() => commands[cmd]()).catch(e => { console.error(c.red('Error: ') + e.message); process.exitCode = 1; });
