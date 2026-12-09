import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { titleMatcher, summarise, queryFor, run, trustworthy } from '../price-sync.js';

const HW = JSON.parse(readFileSync(new URL('../../packages/core/data/hardware.json', import.meta.url), 'utf8')).hardware;
const hw = id => HW.find(h => h.id === id);
const fx = name => { const j = JSON.parse(readFileSync(new URL(`./fixtures/prices/${name}.json`, import.meta.url), 'utf8')); return j.organic_results || j.shopping_results; };

test('an RTX 5070 laptop search ignores Ti laptops, desktop cards and accessories', () => {
  const ok = titleMatcher(hw('l5070'));
  assert.equal(ok('Lenovo LOQ 15 RTX 5070 8GB Gaming Laptop'), true);
  assert.equal(ok('Acer Predator Helios Neo 16 RTX 5070 Ti Laptop'), false);
  assert.equal(ok('MSI GeForce RTX 5070 Ventus 2X 12G Graphics Card'), false);
  const s = summarise(hw('l5070'), fx('l5070.flipkart'));
  // kept: the three real RTX 5070 laptops; dropped: the ₹1,499 sleeve and the ₹4.1L stray listing
  assert.deepEqual(s, { low: 129990, typical: 134990, listings: 3 });
});

test('a 16GB desktop card search drops the 8GB version and whole PCs', () => {
  const s = summarise(hw('d4060ti'), fx('d4060ti.amazon'));
  assert.deepEqual(s, { low: 44990, typical: 46990, listings: 3 });
});

test('too few matching listings keeps the old price', () => {
  assert.equal(summarise(hw('l5070'), fx('l5070.flipkart').slice(3)), null);
});

test('laptops and cards are searched on Flipkart and Amazon India, workstations on Google Shopping', async () => {
  const { enginesFor } = await import('../price-sync.js');
  assert.deepEqual(enginesFor(hw('l5060')), ['flipkart', 'amazon']);
  assert.deepEqual(enginesFor(hw('d5090')), ['flipkart', 'amazon']);
  assert.deepEqual(enginesFor(hw('spark')), ['google_shopping']);
});

test('a card listing must say it is a card; whole PCs do not count', () => {
  const ok = titleMatcher(hw('d5070'));
  assert.equal(ok('ZOTAC Gaming GeForce RTX 5070 Twin Edge OC 12GB GDDR7 Graphics Card for Gaming PC'), true);
  assert.equal(ok('Gaming PC Ryzen 7 RTX 5070 32GB RAM 1TB Desktop'), false);
});

test('queries read like what a buyer types', () => {
  assert.equal(queryFor(hw('l5060')), 'RTX 5060 laptop');
  assert.equal(queryFor(hw('d5060ti')), 'RTX 5060 Ti 16GB graphics card');
  assert.equal(queryFor(hw('spark')), 'NVIDIA DGX Spark');
});

test('a dry run over saved responses updates only machines with enough listings', async () => {
  const out = await run(['l5070', 'd4060ti', 'l5060', 'spark', '--dry-run', '--fresh', '--fixtures', fileURLToPath(new URL('./fixtures/prices', import.meta.url))], {});
  assert.ok(out.prices.l5070 && out.prices.d4060ti);
  assert.equal(out.prices.l5060, undefined);
  // DGX Spark: four Indian shops; bundles of two, the ubuy import and the converted price are left out
  assert.deepEqual([out.prices.spark.low, out.prices.spark.typical, out.prices.spark.listings], [690000, 748900, 4]);
  assert.equal(out.prices.l5070.stores, 'Flipkart + Amazon.in');
});

test('trademark signs in shop titles still match', () => {
  const ok = titleMatcher(hw('d4090'));
  assert.equal(ok('ASUS ROG Strix GeForce RTX\u2122 4090 OC 24GB GDDR6X Graphics Card'), true);
  assert.equal(ok('MSI GeForce RTX\u00ae4090 SUPRIM X 24G'), true);
});

test('imports, converted prices and second-hand stock are left out', () => {
  assert.equal(trustworthy({ title: 'RTX 5060 laptop', extracted_price: 153813.55, source: 'Ubuy India' }), false);
  assert.equal(trustworthy({ title: 'RTX 5060 laptop', extracted_price: 154000, source: 'desertcart.in' }), false);
  assert.equal(trustworthy({ title: 'Renewed RTX 5060 laptop', extracted_price: 89990, source: 'Amazon.in' }), false);
  assert.equal(trustworthy({ title: 'RTX 5060 laptop', extracted_price: 109990, source: 'Amazon.in' }), true);
  assert.equal(trustworthy({ title: 'RTX 5060 laptop', extracted_price: 109990, source: 'Flipkart' }), true);
});

test('the China-only RTX 4090 D and memory-modded cards do not count as an RTX 4090', () => {
  const ok = titleMatcher(hw('d4090'));
  assert.equal(ok('NVIDIA RTX 4090 D 48GB AI GPU, Memory-Upgraded GDDR6X Graphics Card'), false);
  assert.equal(ok('MSI GeForce RTX 4090 Gaming X Trio 24G Graphic Card'), true);
});
