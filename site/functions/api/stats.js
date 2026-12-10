// Cloudflare Pages Function: GET /api/stats
// Visitors read the summaries from here instead of from Supabase directly.
// Cloudflare keeps a copy for 5 minutes, so a traffic spike costs Supabase two queries
// every 5 minutes instead of two per visitor.
//   { setups: [...setup_stats], reported: [...reported_stats] }
const SUPABASE_URL = 'https://xhnagpzgycdiveuyyqrj.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_3kqs_Q7SEGhC083oXe3UWw_NJFd1iYs';
const SETUP_COLS = 'hardware_id,model_id,bits,engine,median_tps,runs,devices,agreeing_devices,verified,last_run_at,min_tps,max_tps,min_vram_share,cloud';
const SETUP_COLS_OLD = 'hardware_id,model_id,bits,engine,median_tps,runs,devices,agreeing_devices,verified,last_run_at';  // before the cloud migration
const REPORTED_COLS = 'hardware_id,model_id,bits,median_tps,runs,devices,last_run_at';
const TTL = 300;

const get = (view, cols) => fetch(`${SUPABASE_URL}/rest/v1/${view}?select=${cols}`, {
  headers: { apikey: PUBLISHABLE_KEY, Accept: 'application/json' }
}).then(r => { if (!r.ok) throw new Error(`${view} ${r.status}`); return r.json(); });

export async function onRequestGet({ request, waitUntil }) {
  const cache = caches.default;
  const key = new Request(new URL('/api/stats', request.url).toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;

  let setups, reported;
  try {
    [setups, reported] = await Promise.all([
      get('setup_stats', SETUP_COLS).catch(() => get('setup_stats', SETUP_COLS_OLD)),
      get('reported_stats', REPORTED_COLS).catch(() => [])  // older databases have no reported view yet
    ]);
  } catch (e) {
    return new Response('{"error":"stats unavailable"}', { status: 502, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  const res = new Response(JSON.stringify({ setups, reported }), {
    headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${TTL}` }
  });
  waitUntil(cache.put(key, res.clone()));
  return res;
}
