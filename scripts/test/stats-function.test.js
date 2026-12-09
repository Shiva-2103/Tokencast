import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../../site/functions/api/stats.js';

test('/api/stats asks Supabase once, then serves the cached copy', async () => {
  const store = new Map();
  globalThis.caches = { default: {
    match: async req => store.get(req.url)?.clone(),
    put: async (req, res) => { store.set(req.url, res); }
  } };
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.match(String(url), /\/rest\/v1\/setup_stats\?select=/);
    assert.ok(init.headers.apikey.startsWith('sb_publishable_'));
    return new Response(String(url).includes('reported_stats') ? '[]' : '[{"hardware_id":"d4090"}]', { status: 200 });
  };
  const pending = [];
  const ctx = { request: new Request('https://tokencast.pages.dev/api/stats?x=1'), waitUntil: p => pending.push(p) };
  const a = await onRequestGet(ctx); await Promise.all(pending);
  const b = await onRequestGet(ctx);
  assert.equal(calls, 2);  // setup_stats + reported_stats, once
  assert.equal(a.headers.get('cache-control'), 'public, max-age=300');
  assert.deepEqual(await b.json(), { setups: [{ hardware_id: 'd4090' }], reported: [] });
});

test('/api/stats says so when Supabase is down, without caching the error', async () => {
  globalThis.caches = { default: { match: async () => undefined, put: async () => assert.fail('cached an error') } };
  globalThis.fetch = async () => new Response('nope', { status: 503 });
  const r = await onRequestGet({ request: new Request('https://tokencast.pages.dev/api/stats'), waitUntil: () => {} });
  assert.equal(r.status, 502);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
