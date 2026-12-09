// Opt-in upload to the Tokencast results API (a Supabase Edge Function).
// Sends numbers, hardware and engine versions only. Never prompts, answers or files.

// The public Tokencast project. Uploads go to its submit-run function, which checks
// every field; the address is not a secret.
export const DEFAULT_API_URL = 'https://xhnagpzgycdiveuyyqrj.supabase.co';

// TOKENCAST_API_URL (even empty) wins, then `config set api-url`, then the default.
// The value "off" turns sharing off.
export function apiUrl(cfg, env = process.env) {
  const v = 'TOKENCAST_API_URL' in env ? env.TOKENCAST_API_URL : (cfg.apiUrl ?? DEFAULT_API_URL);
  return v === 'off' ? '' : String(v || '').replace(/\/+$/, '');
}

/** The exact payload we upload. Kept in one place so it is easy to audit. */
export function payload(run, cfg) {
  return {
    deviceKey: cfg.deviceKey,
    cliVersion: run.cliVersion,
    os: run.os,
    gpuName: run.gpuName,
    hardwareId: run.hardwareId,
    vramGB: run.vramGB,
    ramGB: run.ramGB,
    driver: run.driver,
    engine: run.engine,
    engineVersion: run.engineVersion,
    modelId: run.modelId,
    modelTag: run.modelTag,
    bits: run.bits,
    quant: run.quant,
    ctx: run.ctx,
    genTps: run.genTps,
    promptTps: run.promptTps,
    runs: run.runs.map(r => ({ genTps: r.genTps, promptTps: r.promptTps, tokens: r.tokens })),
    vramShare: run.vramShare,
    estimateTps: run.estimateTps
  };
}

export async function shareRun(run, cfg) {
  const url = apiUrl(cfg);
  if (!url) return { ok: false, reason: 'not-configured' };
  try {
    const res = await fetch(`${url}/functions/v1/submit-run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload(run, cfg)),
      signal: AbortSignal.timeout(15000)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, reason: body.error || `HTTP ${res.status}` };
    return { ok: true, ...body };
  } catch (e) {
    return { ok: false, reason: e.name === 'TimeoutError' ? 'timed out' : e.message };
  }
}
