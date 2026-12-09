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
  modelTags: (id) => model(id)?.ollama ?? null,
  estimate: (h, m, bits, ctx, engine) => {
    const H = hw(h), M = model(m);
    if (!H || !M) return null;
    const r = estimate(H, M, { bits, ctx, engine, calibration: CALIBRATION });
    return r.state === 'clear' ? r.tps : null;  // spilled or storm: no fair yardstick
  }
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: 'body too large' }, 413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return json({ error: 'invalid JSON' }, 400); }
  const v = validateRun(body, checks);
  if (!v.ok) return json({ error: v.error }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false }
  });
  const salt = Deno.env.get('DEVICE_SALT') ?? '';
  const deviceHash = await sha256(String((body as Record<string, unknown>).deviceKey) + salt);
  // The IP is never stored, only a salted hash used for limits and for Verified.
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';
  const ipHash = await sha256('ip:' + ip + salt);

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [byDevice, byNetwork] = await Promise.all([
    db.from('runs').select('id', { count: 'exact', head: true }).eq('device_hash', deviceHash).gte('created_at', since),
    db.from('runs').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', since)
  ]);
  if ((byDevice.count ?? 0) >= DAILY_LIMIT || (byNetwork.count ?? 0) >= NETWORK_DAILY_LIMIT)
    return json({ error: 'daily limit reached, try again tomorrow' }, 429);

  const { data, error } = await db.from('runs').insert({ ...v.row, device_hash: deviceHash, ip_hash: ipHash }).select('id').single();
  if (error) { console.error(error); return json({ error: 'could not save the run' }, 500); }

  let stats = null;
  const r = v.row;
  if (r.hardware_id && r.model_id && r.bits != null) {
    const s = await db.from('setup_stats').select('devices, median_tps, verified')
      .eq('hardware_id', r.hardware_id).eq('model_id', r.model_id).eq('engine', r.engine)
      .eq('bits', r.bits as number).maybeSingle();
    stats = s.data;
  }
  return json({ ok: true, id: data.id, held: r.status === 'outlier', stats });
});
