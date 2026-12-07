// Checks one uploaded run and turns it into a database row. Pure: no Deno or network,
// so Node tests can import it too.

export const DAILY_LIMIT = 20;
const ENGINES = ['ollama', 'llama.cpp', 'lmstudio'];

type Row = Record<string, unknown>;
type Result = { ok: true; row: Row } | { ok: false; error: string };

const str = (v: unknown, max = 120): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
const id = (v: unknown): string | null =>
  typeof v === 'string' && /^[a-z0-9]{2,16}$/.test(v) ? v : null;

export function validateRun(b: unknown): Result {
  if (!b || typeof b !== 'object') return { ok: false, error: 'body must be a JSON object' };
  const r = b as Row;
  const deviceKey = str(r.deviceKey, 64);
  if (!deviceKey || deviceKey.length < 32) return { ok: false, error: 'deviceKey missing' };
  const engine = str(r.engine, 20);
  if (!engine || !ENGINES.includes(engine)) return { ok: false, error: 'unknown engine' };
  const gpuName = str(r.gpuName);
  if (!gpuName) return { ok: false, error: 'gpuName missing' };
  const modelTag = str(r.modelTag);
  if (!modelTag) return { ok: false, error: 'modelTag missing' };
  const genTps = num(r.genTps, 0.01, 4999);
  if (genTps == null) return { ok: false, error: 'genTps out of range' };

  const runs = Array.isArray(r.runs) ? r.runs.slice(0, 10).map(x => {
    const o = (x || {}) as Row;
    return { genTps: num(o.genTps, 0, 5000), promptTps: num(o.promptTps, 0, 1e6), tokens: num(o.tokens, 0, 1e5) };
  }) : [];
  const estimate = num(r.estimateTps, 0, 5000);
  // far off the forecast: keep it, but hold it out of the summary until someone looks
  const outlier = estimate ? genTps > estimate * 3 || genTps < estimate / 4 : false;

  return {
    ok: true,
    row: {
      cli_version: str(r.cliVersion, 20),
      os: str(r.os, 80),
      gpu_name: gpuName,
      hardware_id: id(r.hardwareId),
      vram_gb: num(r.vramGB, 0, 2048),
      ram_gb: num(r.ramGB, 0, 8192),
      driver: str(r.driver, 40),
      engine,
      engine_version: str(r.engineVersion, 40),
      model_id: id(r.modelId),
      model_tag: modelTag,
      bits: num(r.bits, 2, 32),
      quant: str(r.quant, 30),
      ctx: num(r.ctx, 128, 2_000_000),
      gen_tps: Math.round(genTps * 100) / 100,
      prompt_tps: num(r.promptTps, 0, 1e6),
      runs,
      vram_share: num(r.vramShare, 0, 1),
      estimate_tps: estimate,
      status: outlier ? 'outlier' : 'ok'
    }
  };
}
