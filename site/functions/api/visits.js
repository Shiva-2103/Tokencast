// Cloudflare Pages Function: GET /api/visits
// The visitor count shown on the site, read from Cloudflare Web Analytics (no cookies,
// no personal data) and cached for an hour, so the analytics API is asked at most
// once an hour however many people visit.
//   { visits: 1234, pageViews: 2345, days: 30 }   or   { visits: null } when not set up
//
// Settings (Cloudflare → Workers & Pages → tokencast → Settings → Variables and secrets):
//   CF_API_TOKEN   secret: an API token with only "Account Analytics: Read"
//   CF_ACCOUNT_ID  your Cloudflare account ID
//   CF_SITE_TAG    the Web Analytics site tag for tokencast.fyi
const TTL = 3600, DAYS = 30;

const QUERY = `query Visits($account: String!, $site: String!, $since: Time!, $until: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    rumPageloadEventsAdaptiveGroups(limit: 1, filter: { siteTag: $site, datetime_geq: $since, datetime_lt: $until }) {
      count sum { visits }
    }
  } }
}`;

const reply = (body, ttl) => new Response(JSON.stringify(body), {
  headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` }
});

export async function onRequestGet({ request, env, waitUntil }) {
  const cache = caches.default;
  const key = new Request(new URL('/api/visits', request.url).toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  if (!env.CF_API_TOKEN || !env.CF_ACCOUNT_ID || !env.CF_SITE_TAG) return reply({ visits: null }, 300);
  // accept the value pasted straight from the dashboard address ("siteTag~in=abc…") as well
  const site = String(env.CF_SITE_TAG).replace(/^.*siteTag~in=/, '').trim();

  const until = new Date(), since = new Date(until.getTime() - DAYS * 864e5);
  let res;
  try {
    const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.CF_API_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { account: env.CF_ACCOUNT_ID, site, since: since.toISOString(), until: until.toISOString() } })
    });
    const j = await r.json();
    if (!r.ok || (j.errors && j.errors.length)) throw new Error('analytics ' + r.status);
    const g = (j.data.viewer.accounts[0] || {}).rumPageloadEventsAdaptiveGroups || [];
    const row = g[0] || { count: 0, sum: { visits: 0 } };
    // keep a zero only briefly: it usually means the site tag is wrong or data hasn't arrived yet
    res = reply({ visits: row.sum.visits, pageViews: row.count, days: DAYS }, row.sum.visits ? TTL : 300);
  } catch (e) {
    console.error('visits', e.message);
    return reply({ visits: null }, 300);
  }
  waitUntil(cache.put(key, res.clone()));
  return res;
}
