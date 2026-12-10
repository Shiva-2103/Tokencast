#!/usr/bin/env node
// tokencast: forecast and measure local AI model speed on your machine.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { estimate, forecastAll, fmt, WEATHER, bitsFromQuant } from '../core/index.js';
import { detect } from '../src/detect.js';
import { ollamaClient, benchModel, modelForTag } from '../src/ollama.js';
import { loadConfig, saveConfig, appendRun, readRuns, home } from '../src/store.js';
import { shareRun, apiUrl } from '../src/share.js';

const json = f => JSON.parse(readFileSync(new URL(`../core/data/${f}`, import.meta.url), 'utf8'));
const HW = json('hardware.json').hardware;
const MODELS = json('models.json').models;
const CAL = json('calibration.json');
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

// ---------- arguments ----------
const argv = process.argv.slice(2);
const has = f => argv.includes(f);
const val = f => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
const valued = new Set(['--gpu', '--bits', '--ctx', '--runs']);
const positional = argv.filter((a, i) => !a.startsWith('--') && !valued.has(argv[i - 1]));
const cmd = positional[0] || 'forecast';
const rest = positional.slice(1);
const asJson = has('--json');
const bits = Number(val('--bits')) || 4;
const ctx = Number(val('--ctx')) || 8192;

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
  ${c.white('npx tokencast bench')}           measure the Ollama models you have installed
  ${c.white('npx tokencast bench <tag>')}     measure one, e.g. llama3.1:8b
  ${c.white('npx tokencast history')}         your saved runs
  ${c.white('npx tokencast config')}          show settings; ${c.dim('config set api-url <url>')}

Options
  --gpu "<name or id>"   forecast another GPU, e.g. --gpu "RTX 5090" (plan a purchase)
  --bits 4|8|16          precision for the forecast (default 4)
  --ctx <tokens>         conversation length (default 8192)
  --runs <n>             timed runs per model (default 3)
  --all                  bench models even if they look too big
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
  const m = await detect(HW, val('--gpu'));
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

async function bench() {
  const cfg = loadConfig();
  const m = await detect(HW, val('--gpu'));
  const ol = ollamaClient(), olv = await ol.version();
  if (!asJson) printMachine(m);
  if (!olv) {
    out(`\n${c.red('Ollama is not running.')} Install it from ollama.com, start it, then pull a model: ${c.white('ollama pull llama3.1:8b')}`);
    process.exitCode = 1; return;
  }
  out(`  ${pad('Engine', 7)} Ollama ${olv}`);
  const installed = await ol.models();
  let targets = rest.length ? rest : installed.map(t => t.name);
  if (!targets.length) { out(`\nNo models installed. Try: ${c.white('ollama pull llama3.1:8b')}`); return; }

  const results = [];
  for (const tag of targets) {
    const t = installed.find(x => x.name === tag || x.name === tag + ':latest');
    if (!t) { out(`\n${c.red('x')} ${tag}: not installed in Ollama`); continue; }
    const model = modelForTag(t.name, t.details, MODELS);
    const tBits = t.details?.quantization_level ? bitsFromQuant(t.details.quantization_level) : bits;
    const est = m.hardware && model ? estimate(m.hardware, model, { bits: tBits, ctx: 4096, engine: 'ollama', calibration: CAL, spillLimitGB: spillLimit(m) }) : null;
    if (est && est.state === 'storm' && !has('--all') && !rest.length) {
      out(`\n${c.dim(`skip ${t.name}: forecast says it won't fit (use --all to try anyway)`)}`); continue;
    }
    out(`\n${c.white(t.name)} ${c.dim(`via Ollama · ${t.details?.quantization_level || '?'} · loading, then ${Number(val('--runs')) || 3} runs`)}`);
    let r;
    try {
      r = await benchModel(ol, t.name, { runs: Number(val('--runs')) || 3, onRun: (i, x) => out(`  run ${i}  ${lpad(fmt(x.genTps), 7)} tok/s`) });
    } catch (e) { out(`  ${c.red('failed:')} ${e.message}`); continue; }
    const off = est && est.tps ? (r.genTps - est.tps) / est.tps : null;
    let line = `  ${c.green(`Measured ${fmt(r.genTps)} tok/s`)}`;
    if (off == null) line += c.dim(' · no forecast for this model yet');
    else {
      const tone = Math.abs(off) <= 0.15 ? c.green : c.gold;
      line += ` · forecast ${fmt(est.tps)} · ` + tone(`${Math.round(Math.abs(off) * 100)}% ${off >= 0 ? 'faster' : 'slower'}`);
    }
    out(line);
    if (r.vramShare != null && r.vramShare < 0.98) out(`  ${c.gray(`cloudy: only ${Math.round(r.vramShare * 100)}% of it is on the GPU`)}`);
    const run = {
      at: new Date().toISOString(), cliVersion: VERSION, os: m.os,
      gpuName: m.gpus[0]?.name || null, hardwareId: m.hardware?.id || null, vramGB: m.gpus[0]?.vramGB ?? null, ramGB: m.ramGB, driver: m.gpus[0]?.driver || null,
      engine: 'ollama', engineVersion: olv, modelId: model?.id || null, modelTag: t.name, bits: r.bits ?? tBits, quant: r.quant || t.details?.quantization_level || null,
      ctx: 4096, genTps: +r.genTps.toFixed(2), promptTps: Number.isFinite(r.promptTps) ? +r.promptTps.toFixed(1) : null,
      runs: r.runs.map(x => ({ genTps: +x.genTps.toFixed(2), promptTps: Number.isFinite(x.promptTps) ? +x.promptTps.toFixed(1) : null, tokens: x.tokens })),
      vramShare: r.vramShare, estimateTps: est ? +est.tps.toFixed(2) : null, simulated: m.simulated, shared: false
    };
    results.push(run);
  }
  if (!results.length) return;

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
  if (asJson) console.log(JSON.stringify(results, null, 2));
  else out(c.dim(`\nSaved to ${home()}/runs.jsonl`));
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

const commands = { forecast, bench, history, config };
if (has('--help') || has('-h') || cmd === 'help') help();
else if (has('--version') || has('-v')) console.log(VERSION);
else if (!commands[cmd]) { console.error(`Unknown command "${cmd}". Try: npx tokencast --help`); process.exitCode = 1; }
else Promise.resolve().then(() => commands[cmd]()).catch(e => { console.error(c.red('Error: ') + e.message); process.exitCode = 1; });
