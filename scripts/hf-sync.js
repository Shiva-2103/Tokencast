#!/usr/bin/env node
// Refresh model facts from Hugging Face: parameter count and the numbers that decide
// conversation memory (layers, KV heads, head size). Updates packages/core/data/models.json.
//
//   node scripts/hf-sync.js              update models.json
//   node scripts/hf-sync.js --dry-run    show what would change
//   node scripts/hf-sync.js --discover   list popular text models we don't track yet
//   HF_TOKEN=hf_xxx node scripts/hf-sync.js   needed for gated models (Llama, Gemma)
//
// Options for tests: --fixtures <dir> (read saved responses), --file <models.json>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kvKBPerToken } from '../packages/core/src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = n => args.includes(n);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const FILE = opt('--file') || join(here, '../packages/core/data/models.json');
const FIX = opt('--fixtures');
const HF = 'https://huggingface.co';
const headers = process.env.HF_TOKEN ? { Authorization: `Bearer ${process.env.HF_TOKEN}` } : {};
const safe = id => id.replace(/[^\w.-]+/g, '__');

async function getJSON(url, fixtureName) {
  if (FIX) {
    const p = join(FIX, fixtureName);
    if (!existsSync(p)) throw Object.assign(new Error('no fixture ' + fixtureName), { status: 404 });
    return JSON.parse(readFileSync(p, 'utf8'));
  }
  const res = await fetch(url, { headers });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} for ${url}`), { status: res.status });
  return res.json();
}

/** Facts we keep about a model, from the Hub API record and its config.json. */
export function factsFrom(api, config) {
  const c = config.text_config || config;
  const total = api?.safetensors?.total;
  const heads = c.num_attention_heads;
  return {
    totalB: total ? Math.round(total / 1e8) / 10 : null,
    layers: c.num_hidden_layers ?? null,
    kvHeads: c.num_key_value_heads ?? heads ?? null,
    headDim: c.head_dim ?? (c.hidden_size && heads ? c.hidden_size / heads : null),
    experts: c.num_local_experts ?? c.num_experts ?? null,
    expertsPerToken: c.num_experts_per_tok ?? c.experts_per_token ?? null,
    kvKBPerToken: kvKBPerToken(config)
  };
}

async function discover(tracked) {
  const url = `${HF}/api/models?pipeline_tag=text-generation&sort=downloads&direction=-1&limit=60`;
  const list = await getJSON(url, 'discover.json');
  const known = new Set(tracked.map(m => m.hf));
  console.log('Popular text-generation models not tracked yet:\n');
  for (const m of list.filter(m => !known.has(m.id)).slice(0, 25))
    console.log(`  ${String(m.downloads ?? '').padStart(10)}  ${m.id}`);
  console.log('\nAdd one to models.json with id, name, hf, use and ollama tags; activeB too if it is a mixture of experts.');
}

async function main() {
  const doc = JSON.parse(readFileSync(FILE, 'utf8'));
  if (flag('--discover')) return discover(doc.models);
  let changed = 0, failed = 0;
  for (const m of doc.models) {
    if (!m.hf) continue;
    try {
      const api = await getJSON(`${HF}/api/models/${m.hf}`, `${safe(m.hf)}.api.json`);
      const config = await getJSON(`${HF}/${m.hf}/resolve/main/config.json`, `${safe(m.hf)}.config.json`);
      const f = factsFrom(api, config);
      const diff = [];
      for (const k of ['totalB', 'kvKBPerToken', 'layers', 'kvHeads', 'headDim', 'experts', 'expertsPerToken']) {
        if (f[k] == null || f[k] === m[k]) continue;
        diff.push(`${k} ${m[k] ?? '-'} -> ${f[k]}`);
        m[k] = f[k];
      }
      const moe = f.experts && f.expertsPerToken;
      if (!moe) m.activeB = m.totalB;
      else if (!m.activeB || m.activeB >= m.totalB) console.warn(`  ! ${m.name}: mixture of experts, set activeB by hand`);
      m.lastSynced = new Date().toISOString().slice(0, 10);
      if (diff.length) changed++;
      console.log(`  ${diff.length ? '~' : '='} ${m.name}${diff.length ? ': ' + diff.join(', ') : ''}`);
    } catch (e) {
      failed++;
      const why = e.status === 401 || e.status === 403 ? 'gated: accept its licence on huggingface.co and set HF_TOKEN' : e.message;
      console.warn(`  x ${m.name}: ${why} (kept old values)`);
    }
  }
  if (flag('--dry-run')) return console.log(`\nDry run: ${changed} model(s) would change.`);
  writeFileSync(FILE, JSON.stringify(doc, null, 2) + '\n');
  console.log(`\nUpdated ${FILE}: ${changed} changed, ${failed} failed.`);
  if (failed && !FIX) process.exitCode = failed === doc.models.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exit(1); });
