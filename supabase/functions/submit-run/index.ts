// POST /functions/v1/submit-run — the only way runs get into the database.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { validateRun, DAILY_LIMIT, NETWORK_DAILY_LIMIT, MAX_BODY_BYTES, type Checks } from './validate.ts';
import { estimate, matchHardware, HARDWARE, MODELS, CALIBRATION } from '../_shared/forecast.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

async function sha256(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('');
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const hw = (id: string) => (HARDWARE as any[]).find(h => h.id === id);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const model = (id: string) => (MODELS as any[]).find(m => m.id === id);
const checks: Checks = {
  matchHardware: (name) => matchHardware(name, HARDWARE)?.id ?? null,
  hardwareName: (id) => hw(id)?.name ?? null,
  modelExists: (id) => !!model(id),
  modelTags: (id) => model(id)?.ollama ?? null,
  estimate: (h, m, bits, ctx, engine) => {
    const H = hw(h), M = model(m);
    if (!H || !M) return null;
    const r = estimate(H, M, { bits, ctx, engine, calibration: CALIBRATION });
    return r.state === 'clear' ? r.tps : null;  // spilled or storm: no fair yardstick
  }
};

// New projects get sb_secret_ keys in SUPABASE_SECRET_KEYS (JSON, by name); older ones
// get the legacy service_role JWT. Use whichever this project has.
function secretKey(): string {
  try {
    const all = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    if (typeof all.default === 'string' && all.default) return all.default;
  } catch { /* not set or not JSON */ }
  return Deno.env.get('SUPABASE_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

// Website submissions pass a Cloudflare Turnstile check when TURNSTILE_SECRET is set.
async function humanCheck(body: unknown, req: Request): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET');
  if (!secret) return true;
  const token = String((body as Record<string, unknown>).turnstileToken ?? '');
  if (!token) return false;
  const form = new FormData();
  form.append('secret', secret); form.append('response', token);
  const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  if (ip) form.append('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    return !!(await r.json()).success;
  } catch { return false; }
}

// For logs only: which kind of key is in use, never the key itself.
const keyKind = (k: string) => k.startsWith('sb_secret_') ? 'secret key' : k.startsWith('eyJ') ? 'legacy service_role JWT' : 'unknown';

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: 'body too large' }, 413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return json({ error: 'invalid JSON' }, 400); }
  const v = validateRun(body, checks);
  if (!v.ok) return json({ error: v.error }, 400);
  // The website no longer takes pasted numbers; only the CLI can share, unless ALLOW_PASTE=1.
  if (v.row.source === 'paste' && Deno.env.get('ALLOW_PASTE') !== '1') return json({ error: 'share runs with npx tokencast bench' }, 403);
  if (v.row.source === 'paste' && !(await humanCheck(body, req))) return json({ error: 'please complete the check and try again' }, 403);

  const key = secretKey();
  if (!key) { console.error('no secret key in the function environment'); return json({ error: 'server not configured' }, 500); }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } });
  const salt = Deno.env.get('DEVICE_SALT') ?? '';
  const deviceHash = await sha256(String((body as Record<string, unknown>).deviceKey) + salt);
  // The IP is never stored, only a salted hash used for limits and for Verified.
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';
  const ipHash = await sha256('ip:' + ip + salt);

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [byDevice, byNetwork] = await Promise.all([
    db.from('runs').select('id', { count: 'exact' }).eq('device_hash', deviceHash).gte('created_at', since).limit(1),
    db.from('runs').select('id', { count: 'exact' }).eq('ip_hash', ipHash).gte('created_at', since).limit(1)
  ]);
  if (byDevice.error || byNetwork.error) {
    console.error('limit check failed', { key: keyKind(key), status: byDevice.status, error: byDevice.error ?? byNetwork.error });
    return json({ error: 'could not check limits' }, 500);  // fail closed: no limit check, no write
  }
  if ((byDevice.count ?? 0) >= DAILY_LIMIT || (byNetwork.count ?? 0) >= NETWORK_DAILY_LIMIT)
    return json({ error: 'daily limit reached, try again tomorrow' }, 429);

  const { data, error } = await db.from('runs').insert({ ...v.row, device_hash: deviceHash, ip_hash: ipHash }).select('id').single();
  if (error) { console.error('insert failed', { key: keyKind(key), error }); return json({ error: 'could not save the run' }, 500); }

  let stats = null;
  const r = v.row;
  if (r.hardware_id && r.model_id && r.bits != null) {
    const s = r.source === 'paste'
      ? await db.from('reported_stats').select('devices, median_tps')
          .eq('hardware_id', r.hardware_id).eq('model_id', r.model_id).eq('bits', r.bits as number).maybeSingle()
      : await db.from('setup_stats').select('devices, median_tps, verified')
          .eq('hardware_id', r.hardware_id).eq('model_id', r.model_id).eq('engine', r.engine)
          .eq('bits', r.bits as number).maybeSingle();
    stats = s.data;
  }
  return json({ ok: true, id: data.id, held: r.status === 'outlier', stats });
});
