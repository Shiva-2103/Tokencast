// Cloudflare Pages Function: GET /api/stats
// Visitors read the measured-runs summary from here instead of from Supabase directly.
// Cloudflare keeps a copy for 5 minutes, so a traffic spike costs Supabase one query
// every 5 minutes instead of one per visitor.
const SUPABASE_URL = 'https://xhnagpzgycdiveuyyqrj.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_3kqs_Q7SEGhC083oXe3UWw_NJFd1iYs';
const COLS = 'hardware_id,model_id,bits,engine,median_tps,runs,devices,agreeing_devices,verified,last_run_at';
const TTL = 300;

export async function onRequestGet({ request, waitUntil }) {
  const cache = caches.default;
  const key = new Request(new URL('/api/stats', request.url).toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;

  let upstream;
  try {
    upstream = await fetch(`${SUPABASE_URL}/rest/v1/setup_stats?select=${COLS}`, {
      headers: { apikey: PUBLISHABLE_KEY, Accept: 'application/json' }
    });
  } catch (e) { upstream = null; }
  if (!upstream || !upstream.ok) {
    return new Response('{"error":"stats unavailable"}', { status: 502, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  const res = new Response(await upstream.text(), {
    headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${TTL}` }
  });
  waitUntil(cache.put(key, res.clone()));
  return res;
}
