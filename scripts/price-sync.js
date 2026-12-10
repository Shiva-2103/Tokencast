#!/usr/bin/env node
// Refreshes packages/core/data/prices.json with live Indian prices, through SerpApi
// (free plan: 250 searches a month). Laptops and graphics cards are searched on Flipkart
// and Amazon India, where Indian buyers actually shop; workstations on Google Shopping.
// One full run uses about 42 searches.
//
//   SERPAPI_KEY=... node scripts/price-sync.js            # all machines
//   SERPAPI_KEY=... node scripts/price-sync.js l5060 d5090 # just these
//   node scripts/price-sync.js --dry-run                  # print, don't write
//   node scripts/price-sync.js --fixtures dir             # replay saved responses (tests, or prices-raw: no searches)
//   node scripts/price-sync.js --save-raw dir             # also keep each response, to check the filters
//   node scripts/price-sync.js --fresh                    # forget old prices first
//
// For each machine it searches once, keeps only listings that really are that GPU
// (an "RTX 5070" search must not count "RTX 5070 Ti" laptops), drops stray prices,
// and stores the lowest and the typical (median) price. A machine with fewer than 3
// good listings keeps its previous numbers.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = new URL('../', import.meta.url);
const HW_FILE = fileURLToPath(new URL('packages/core/data/hardware.json', root));
const OUT_FILE = fileURLToPath(new URL('packages/core/data/prices.json', root));
const MIN_LISTINGS = 3;

// Where each kind of machine is searched.
export function enginesFor(h) {
  return h.category === 'workstation' ? ['google_shopping'] : ['flipkart', 'amazon'];
}
const STORE = { flipkart: 'Flipkart', amazon: 'Amazon.in', google_shopping: 'Google Shopping' };

export function queryFor(h) {
  if (h.category === 'laptop') return `${h.match.toUpperCase()} laptop`;
  if (h.category === 'desktop') return `${h.name} graphics card`;
  return `NVIDIA ${h.name}`;
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function titleMatcher(h) {
  const words = h.match.split(/\s+/).filter(Boolean);
  const plain = !/\b(ti|super)\b/i.test(h.match);
  // "rtx 5070" must not be followed by "ti", "super", more digits, or "D" (the China-only 4090 D)
  const gpu = new RegExp(`\\b${words.map(esc).join('\\s*')}${plain ? '(?!\\s*(?:ti|super|d)\\b)(?!\\d)' : '(?!\\s*d\\b)\\b'}`, 'i');
  const mem = (h.name.match(/(\d+)\s*GB/i) || [])[1];
  const otherMem = mem ? new RegExp(`\\b(?!${mem}\\b)\\d{1,2}\\s*GB\\b[^,|]{0,12}\\b(?:gddr|vram|graphics)`, 'i') : null;
  const notLaptop = /\b(laptop|notebook)\b/i;
  const notCard = /\b(desktop|graphics card|video card|cabinet|tower|mini ?pc|all[- ]in[- ]one|gpu card)\b/i;
  const isCard = /\b(graphics card|video card|gddr\d)/i;
  const isSystem = /\b(desktop|gaming pc|tower|cabinet|prebuilt|computer|ryzen|intel core|core i\d|\d+\s*gb ram|ssd)\b/i;
  return title => {
    const t = clean(title);
    if (!gpu.test(t)) return false;
    if (h.category === 'laptop') return !notCard.test(t);
    if (h.category === 'desktop') {
      // laptops never count; a whole PC counts only if the listing is really the card ("Graphics Card for Gaming PC")
      if (notLaptop.test(t) || (isSystem.test(t) && !isCard.test(t))) return false;
      if (mem && otherMem && otherMem.test(t) && !new RegExp(`\\b${mem}\\s*GB`, 'i').test(t)) return false;
      return true;
    }
    return !notLaptop.test(t);
  };
}

// Shop titles often read "GeForce RTX™ 4090" or "RTX®5070": drop the marks before matching.
export const clean = t => String(t || '').replace(/[\u2122\u00ae\u00a9]/g, ' ').replace(/\s+/g, ' ').trim();

// Listings that don't reflect buying new in India: imports priced in dollars and converted,
// global marketplaces, wholesale quotes, second-hand and refurbished stock.
const FOREIGN = /ubuy|desertcart|ebay|aliexpress|alibaba|amazon\.com(?!\.)|walmart|newegg|best ?buy|b&h|etsy|indiamart|tradeindia|backmarket/i;
const NOT_NEW = /\b(refurbished|renewed|pre-?owned|used|open box|second hand)\b/i;
// two machines sold together ("2× DGX Spark", "2 Pack"); not card names like "Ventus 2X" or "ASUS Dual"
const BUNDLE = /\b2\s*[x\u00d7]\s*(dgx|nvidia|units?)\b|\b(2[- ]?pack|bundle|dual cluster|cluster kit|combo)\b/i;
export function trustworthy(r) {
  const p = r.extracted_price;
  if (!Number.isFinite(p) || p < 1000) return false;
  if (!Number.isInteger(p)) return false;                 // paise = a converted foreign price
  if (FOREIGN.test(String(r.source || '')) || FOREIGN.test(String(r.link || r.product_link || ''))) return false;
  if (NOT_NEW.test(clean(r.title)) || BUNDLE.test(clean(r.title))) return false;
  return true;
}

const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function summarise(h, results) {
  const ok = titleMatcher(h);
  const prices = (results || []).filter(r => ok(r.title) && trustworthy(r)).map(r => r.extracted_price);
  if (prices.length < MIN_LISTINGS) return null;
  const m = median(prices);
  const kept = prices.filter(p => p >= m * 0.4 && p <= m * 2.5).sort((a, b) => a - b);   // stray accessories, bundles, typos
  if (kept.length < MIN_LISTINGS) return null;
  // "from" = the cheapest genuine listing (absurd prices are already gone above)
  const low = kept[0];
  return { low, typical: Math.round(median(kept)), listings: kept.length };
}

const PARAMS = {
  flipkart: q => ({ engine: 'flipkart', q }),
  amazon: q => ({ engine: 'amazon', k: q, amazon_domain: 'amazon.in' }),
  google_shopping: q => ({ engine: 'google_shopping', q, gl: 'in', hl: 'en', location: 'India' })
};

// One engine's results as [{ title, extracted_price, source }]
async function search(engine, q, key, fixtures, id) {
  let res;
  if (fixtures) {
    const f = join(fixtures, `${id}.${engine}.json`);
    res = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
  } else {
    const url = new URL('https://serpapi.com/search.json');
    for (const [k, v] of Object.entries({ ...PARAMS[engine](q), api_key: key })) url.searchParams.set(k, v);
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`SerpApi ${engine} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    res = await r.json();
  }
  if (Array.isArray(res.results)) return res.results;   // a file saved with --save-raw
  const list = engine === 'google_shopping' ? res.shopping_results : res.organic_results;
  return (list || []).map(r => ({ title: r.title, extracted_price: r.extracted_price, source: engine === 'google_shopping' ? r.source : STORE[engine] }));
}

export async function run(argv = process.argv.slice(2), env = process.env) {
  const flag = f => argv.includes(f);
  const valueOf = f => argv.includes(f) ? argv[argv.indexOf(f) + 1] : null;
  const fixtures = valueOf('--fixtures'), saveRaw = valueOf('--save-raw');
  const ids = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--fixtures' && argv[i - 1] !== '--save-raw');
  if (saveRaw) mkdirSync(saveRaw, { recursive: true });
  const key = env.SERPAPI_KEY;
  if (!key && !fixtures) { console.error('Set SERPAPI_KEY (free at serpapi.com) or pass --fixtures.'); process.exitCode = 1; return null; }

  const hw = JSON.parse(readFileSync(HW_FILE, 'utf8')).hardware.filter(h => ids.length ? ids.includes(h.id)
    : h.category !== 'cloud' && h.listed !== false);  // free cloud GPUs have no price; unlisted machines aren't shown
  const out = existsSync(OUT_FILE) ? JSON.parse(readFileSync(OUT_FILE, 'utf8')) : {};
  out.source = 'Flipkart and Amazon India (laptops, cards), Google Shopping India (workstations), via SerpApi';
  out.currency = 'INR';
  out.prices = flag('--fresh') ? {} : (out.prices || {});
  const today = new Date().toISOString().slice(0, 10);
  let changed = 0;
  for (const h of hw) {
    const q = queryFor(h), engines = enginesFor(h);
    try {
      const all = [];
      for (const engine of engines) {
        const got = await search(engine, q, key, fixtures, h.id);
        if (saveRaw) writeFileSync(join(saveRaw, `${h.id}.${engine}.json`), JSON.stringify({ query: q, results: got }, null, 1));
        all.push(...got);
      }
      const s = summarise(h, all);
      const where = engines.map(e => STORE[e]).join(' + ');
      if (!s) { console.log(`  ${h.id.padEnd(8)} kept old · too few matching listings for "${q}" on ${where}`); continue; }
      out.prices[h.id] = { ...s, query: q, stores: where, checked: today };
      changed++;
      console.log(`  ${h.id.padEnd(8)} from ₹${s.low.toLocaleString('en-IN')} · typical ₹${s.typical.toLocaleString('en-IN')} · ${s.listings} listings (${where})`);
    } catch (e) {
      console.log(`  ${h.id.padEnd(8)} kept old · ${e.message}`);
    }
  }
  if (changed) out.updated = today;
  if (!flag('--dry-run') && (changed || flag('--fresh'))) writeFileSync(OUT_FILE, JSON.stringify(out, null, 2) + '\n');
  console.log(`${changed} of ${hw.length} machines updated${flag('--dry-run') ? ' (dry run, nothing written)' : ''}.`);
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) run();
