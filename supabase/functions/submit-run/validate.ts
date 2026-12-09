// Checks one uploaded run and turns it into a database row. Pure: no Deno or network,
// so Node tests can import it too.
//
// Nothing the client says about itself is trusted for the public numbers: the server
// works out the hardware from the GPU name, checks the model tag, and computes its own
// forecast to spot results that are far off.

export const DAILY_LIMIT = 20;          // per machine (device key)
export const NETWORK_DAILY_LIMIT = 40;  // per network (hashed IP), so new device keys don't help
export const MAX_BODY_BYTES = 16_000;
const ENGINES = ['ollama', 'llama.cpp', 'lmstudio'];

type Row = Record<string, unknown>;
type Result = { ok: true; row: Row } | { ok: false; error: string };
export type Checks = {
  matchHardware?: (gpuName: string) => string | null;
  hardwareName?: (hardwareId: string) => string | null;   // known machine → its display name
  modelExists?: (modelId: string) => boolean;
  modelTags?: (modelId: string) => string[] | null;
  estimate?: (hardwareId: string, modelId: string, bits: number, ctx: number, engine: string) => number | null;
};

const str = (v: unknown, max = 120): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
const id = (v: unknown): string | null =>
  typeof v === 'string' && /^[a-z0-9]{2,16}$/.test(v) ? v : null;
const base = (tag: string) => tag.toLowerCase().split(':')[0];

export function validateRun(b: unknown, checks: Checks = {}): Result {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { ok: false, error: 'body must be a JSON object' };
  const r = b as Row;
  const deviceKey = str(r.deviceKey, 64);
  if (!deviceKey || deviceKey.length < 32) return { ok: false, error: 'deviceKey missing' };
  const engine = str(r.engine, 20);
  if (!engine || !ENGINES.includes(engine)) return { ok: false, error: 'unknown engine' };
  const genTps = num(r.genTps, 0.01, 4999);
  if (genTps == null) return { ok: false, error: 'genTps out of range' };
  const source = r.source === 'paste' ? 'paste' : 'cli';

  let gpuName: string | null, modelTag: string | null, hardwareId: string | null, modelId: string | null;
  if (source === 'paste') {
    // Website form: the person picks a machine and a model from our lists.
    hardwareId = id(r.hardwareId);
    const name = hardwareId && checks.hardwareName ? checks.hardwareName(hardwareId) : null;
    if (!hardwareId || (checks.hardwareName && !name)) return { ok: false, error: 'pick a machine from the list' };
    modelId = id(r.modelId);
    if (!modelId || (checks.modelExists && !checks.modelExists(modelId))) return { ok: false, error: 'pick a model from the list' };
    gpuName = name ?? hardwareId;
    modelTag = str(r.modelTag) ?? (checks.modelTags?.(modelId)?.[0] ?? modelId);
    if (num(r.bits, 2, 32) == null) return { ok: false, error: 'pick a precision' };
  } else {
    gpuName = str(r.gpuName);
    if (!gpuName) return { ok: false, error: 'gpuName missing' };
    modelTag = str(r.modelTag);
    if (!modelTag) return { ok: false, error: 'modelTag missing' };
    // Hardware: the server's own match from the GPU name wins over what the client sent.
    hardwareId = checks.matchHardware ? checks.matchHardware(gpuName) : id(r.hardwareId);
    // Model: keep the client's pick only if the tag belongs to that model's family.
    modelId = id(r.modelId);
    if (modelId && checks.modelTags) {
      const tags = checks.modelTags(modelId);
      if (!tags || !tags.some(t => base(t) === base(modelTag!))) modelId = null;
    }
  }

  const bits = num(r.bits, 2, 32);
  const ctx = num(r.ctx, 128, 2_000_000);
  const runs = Array.isArray(r.runs) ? r.runs.slice(0, 10).map(x => {
    const o = (x || {}) as Row;
    return { genTps: num(o.genTps, 0, 5000), promptTps: num(o.promptTps, 0, 1e6), tokens: num(o.tokens, 0, 1e5) };
  }) : [];

  // Our forecast, not the client's, decides what counts as far off.
  const estimate = checks.estimate
    ? (hardwareId && modelId ? checks.estimate(hardwareId, modelId, bits ?? 4, ctx ?? 4096, engine) : null)
    : num(r.estimateTps, 0, 5000);
  // far off the forecast: keep it, but hold it out of the summary until someone looks
  const outlier = estimate ? genTps > estimate * 3 || genTps < estimate / 4 : false;

  return {
    ok: true,
    row: {
      cli_version: str(r.cliVersion, 20),
      os: str(r.os, 80),
      gpu_name: gpuName,
      hardware_id: hardwareId,
      vram_gb: num(r.vramGB, 0, 2048),
      ram_gb: num(r.ramGB, 0, 8192),
      driver: str(r.driver, 40),
      engine,
      engine_version: str(r.engineVersion, 40),
      model_id: modelId,
      model_tag: modelTag,
      bits,
      quant: str(r.quant, 30),
      ctx,
      gen_tps: Math.round(genTps * 100) / 100,
      prompt_tps: num(r.promptTps, 0, 1e6),
      runs,
      vram_share: num(r.vramShare, 0, 1),
      estimate_tps: estimate == null ? null : Math.round(estimate * 100) / 100,
      status: outlier ? 'outlier' : 'ok',
      source
    }
  };
}
