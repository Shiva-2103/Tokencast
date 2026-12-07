// POST /functions/v1/submit-run — the only way runs get into the database.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { validateRun, DAILY_LIMIT } from './validate.ts';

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

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: 'invalid JSON' }, 400); }
  const v = validateRun(body);
  if (!v.ok) return json({ error: v.error }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false }
  });
  const deviceHash = await sha256(String((body as Record<string, unknown>).deviceKey) + (Deno.env.get('DEVICE_SALT') ?? ''));

  // at most DAILY_LIMIT runs per machine per day
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db.from('runs').select('id', { count: 'exact', head: true })
    .eq('device_hash', deviceHash).gte('created_at', since);
  if ((count ?? 0) >= DAILY_LIMIT) return json({ error: 'daily limit reached, try again tomorrow' }, 429);

  const { data, error } = await db.from('runs').insert({ ...v.row, device_hash: deviceHash }).select('id').single();
  if (error) { console.error(error); return json({ error: 'could not save the run' }, 500); }

  let stats = null;
  const r = v.row;
  if (r.hardware_id && r.model_id) {
    const s = await db.from('setup_stats').select('devices, median_tps, verified')
      .eq('hardware_id', r.hardware_id).eq('model_id', r.model_id).eq('engine', r.engine)
      .eq('bits', r.bits as number).maybeSingle();
    stats = s.data;
  }
  return json({ ok: true, id: data.id, held: r.status === 'outlier', stats });
});
