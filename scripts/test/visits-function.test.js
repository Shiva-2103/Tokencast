import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../../site/functions/api/visits.js';

const env = { CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'acc', CF_SITE_TAG: 'siteTag~in=site' };   // pasted from the dashboard address
const memCache = () => { const store = new Map(); return { default: {
  match: async req => store.get(req.url)?.clone(), put: async (req, res) => { store.set(req.url, res); } } }; };

test('/api/visits asks Cloudflare once an hour and returns the 30-day visits', async () => {
  globalThis.caches = memCache();
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(url, 'https://api.cloudflare.com/client/v4/graphql');
    assert.equal(init.headers.authorization, 'Bearer t');
    const b = JSON.parse(init.body);
    assert.equal(b.variables.account, 'acc'); assert.equal(b.variables.site, 'site');
    return new Response(JSON.stringify({ data: { viewer: { accounts: [{ rumPageloadEventsAdaptiveGroups: [{ count: 2100, sum: { visits: 1240 } }] }] } }, errors: null }));
  };
  const pending = [], ctx = { request: new Request('https://tokencast.fyi/api/visits'), env, waitUntil: p => pending.push(p) };
  const a = await onRequestGet(ctx); await Promise.all(pending);
  const b = await onRequestGet(ctx);
  assert.equal(calls, 1);
  assert.equal(a.headers.get('cache-control'), 'public, max-age=3600');
  assert.deepEqual(await b.json(), { visits: 1240, pageViews: 2100, days: 30 });
});

test('/api/visits stays quiet when not set up or when Cloudflare fails', async () => {
  globalThis.caches = { default: { match: async () => undefined, put: async () => assert.fail('cached an error') } };
  globalThis.fetch = async () => assert.fail('should not call Cloudflare without settings');
  let r = await onRequestGet({ request: new Request('https://tokencast.fyi/api/visits'), env: {}, waitUntil: () => {} });
  assert.deepEqual(await r.json(), { visits: null });
  globalThis.fetch = async () => new Response(JSON.stringify({ data: null, errors: [{ message: 'not authorized' }] }), { status: 200 });
  const log = console.error; console.error = () => {};
  r = await onRequestGet({ request: new Request('https://tokencast.fyi/api/visits'), env, waitUntil: () => {} });
  console.error = log;
  assert.deepEqual(await r.json(), { visits: null });
});
