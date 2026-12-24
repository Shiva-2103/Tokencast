// Safety checks before a model is loaded, and plain-language hints when an engine fails.
//
// Why: a model bigger than the graphics card spills into system RAM. If RAM runs out too,
// Windows grows its page file on the system drive (macOS and Linux swap), which can fill
// the disk in a minute and crash the machine. We check first and stop before that happens.
import { statfsSync } from 'node:fs';
import { freemem, totalmem, homedir, platform } from 'node:os';
import { join } from 'node:path';

const GB = 2 ** 30;

/** Free space in GB on the drive holding `path`, or null if the system won't say. */
export function freeDiskGB(path) {
  try { const s = statfsSync(path); return (s.bavail * s.bsize) / GB; } catch { return null; }
}

/** The drive Windows puts its page file on (C:\ by default); "/" elsewhere. */
export function systemDrive(env = process.env, os = platform()) {
  return os === 'win32' ? `${env.SystemDrive || 'C:'}\\` : '/';
}

/** Where Ollama keeps its models. */
export function ollamaModelsDir(env = process.env) {
  return env.OLLAMA_MODELS || join(homedir(), '.ollama', 'models');
}

/**
 * Live memory and disk numbers. TOKENCAST_FREE_RAM_GB / TOKENCAST_FREE_DISK_GB override
 * the measured values; the tests use them, and they let anyone rehearse a tight machine.
 */
export function readResources(env = process.env) {
  const n = v => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  const drive = systemDrive(env);
  return {
    ramGB: totalmem() / GB,
    freeRamGB: n(env.TOKENCAST_FREE_RAM_GB) ?? freemem() / GB,
    drive,
    freeDiskGB: n(env.TOKENCAST_FREE_DISK_GB) ?? freeDiskGB(drive)
  };
}

/**
 * Graphics memory in use right now, from nvidia-smi's free memory and Ollama's loaded models.
 * Ollama unloads idle models when a new one needs room, so their memory counts as reclaimable;
 * memory held by other apps (games, browsers, another engine) does not.
 * @param {object} gpu        a detect() GPU: { vramGB, freeVramGB? }
 * @param {object[]} running  Ollama /api/ps models
 * @param {string} [except]   the model about to be measured (its own copy doesn't count)
 * @returns {{ freeVramGB: number, reclaimableGB: number, residents: {name:string, gb:number}[] } | null}
 */
export function liveVram(gpu, running = [], except = null) {
  if (!gpu || gpu.freeVramGB == null) return null;
  const residents = (running || [])
    .filter(m => m.name !== except && m.model !== except && m.size_vram > 0)
    .map(m => ({ name: m.name || m.model, gb: m.size_vram / 1e9 }));
  return { freeVramGB: gpu.freeVramGB, reclaimableGB: residents.reduce((t, r) => t + r.gb, 0), residents };
}

/**
 * Will this model load safely?
 * @param {object} p
 * @param {number} p.needGB       memory the model needs: weights + conversation cache + engine
 * @param {number|null} p.vramGB  graphics memory (null when there is no NVIDIA GPU)
 * @param {number} p.freeRamGB    system RAM free right now
 * @param {number|null} p.freeDiskGB free space on the system drive
 * @param {object|null} [p.live]  liveVram(): free and reclaimable graphics memory right now
 * @returns {{ level: 'ok'|'warn'|'stop', spillGB: number, fitsIdle: boolean, fitsNow: boolean|null, lines: string[] }}
 *   fitsIdle: fits on the card with nothing else loaded. fitsNow: fits in what is free this
 *   moment, after Ollama unloads its idle models (null when we can't see free memory).
 */
export function fitCheck({ needGB, vramGB, freeRamGB, freeDiskGB, live = null }) {
  const lines = [];
  const card = vramGB ? vramGB * 0.94 : 0;               // the driver and screen keep a little
  const fitsIdle = needGB <= card;
  let room = card, fitsNow = null;
  if (live && vramGB) {
    // nvidia-smi's free memory already leaves out the screen; keep a small margin
    const free = live.freeVramGB * 0.97, reclaim = live.reclaimableGB;
    room = Math.min(card, free + reclaim);
    fitsNow = needGB <= room;
    const held = Math.max(0, card - free - reclaim);
    if (fitsIdle && !fitsNow) {
      lines.push(`Fits on an idle card, but not right now: only ${gb(live.freeVramGB)} of graphics memory is free${reclaim > 0.05 ? ` (plus ${gb(reclaim)} Ollama can unload)` : ''}. Other apps hold about ${gb(held)}.`);
      lines.push('Close them (games, browsers, other AI apps) or lower the context limit (--ctx), then check again.');
    } else if (fitsNow && needGB > free) {
      lines.push(`Fits once Ollama unloads ${live.residents.map(r => r.name).join(', ')} (${gb(reclaim)}): only ${gb(live.freeVramGB)} is free right now. Ollama does that by itself when the model loads.`);
    }
  }
  const spillGB = Math.max(0, needGB - room);
  const RAM_SPARE = 2;                                     // keep this much RAM for the system
  const DISK_SPARE = 10;
  if (spillGB <= 0) return { level: 'ok', spillGB: 0, fitsIdle, fitsNow, lines };

  const short = spillGB + RAM_SPARE - freeRamGB;
  if (short > 0) {
    lines.push(card
      ? `Needs about ${gb(needGB)}. The graphics card has room for about ${gb(room)}${room < card ? ' right now' : ''}, so about ${gb(spillGB)} has to go into RAM, but only ${gb(freeRamGB)} of RAM is free.`
      : `Needs about ${gb(needGB)} of RAM (no NVIDIA graphics card found), but only ${gb(freeRamGB)} is free.`);
    lines.push(platform() === 'win32'
      ? `Windows would push the rest into its page file on ${systemDriveLabel()}${freeDiskGB != null ? ` (${gb(freeDiskGB)} free)` : ''}, which can fill the disk and crash the computer.`
      : 'The system would start swapping to disk, which is very slow and can freeze the computer.');
    lines.push('Close other apps or pick a smaller model. To try anyway: --force');
    return { level: 'stop', spillGB, fitsIdle, fitsNow, lines };
  }
  if (freeDiskGB != null && freeDiskGB < DISK_SPARE) {
    lines.push(`About ${gb(spillGB)} of it runs from RAM, and the system drive has only ${gb(freeDiskGB)} free.`);
    lines.push(`If RAM fills up, the system has nowhere to put the overflow. Free up at least ${DISK_SPARE} GB first, or use --force.`);
    return { level: 'stop', spillGB, fitsIdle, fitsNow, lines };
  }
  lines.push(`Cloudy: about ${gb(spillGB)} of ${gb(needGB)} runs from RAM${fitsIdle ? ' because the card is busy' : ''}, so expect it to be slow.`);
  return { level: 'warn', spillGB, fitsIdle, fitsNow, lines };
}

function systemDriveLabel() { return (process.env.SystemDrive || 'C:'); }
const gb = n => `${n >= 10 ? Math.round(n) : Math.round(n * 10) / 10} GB`;

/** Memory a model needs when we have no forecast for it: the file plus a little. */
export function needFromFileGB(fileBytes, ctx = 4096) {
  return fileBytes / GB * 1.05 + 0.5 + ctx / 4096 * 0.5;
}

/**
 * Turn an engine error into one sentence a person can act on.
 * Returns { reason, hint, crash } where crash=true means the engine itself died.
 */
export function explainEngineError(message) {
  const m = String(message || '');
  const crash = /CUDA error|cuda|0xc0000409|0xc0000005|llama-server process has terminated|runner process has terminated|process has terminated|exit status|segmentation fault|core dumped/i.test(m);
  if (/out of memory|cudaMalloc failed|insufficient memory|requires more system memory|not enough memory|failed to allocate/i.test(m))
    return { crash: true, reason: 'ran out of memory while loading the model',
      hint: 'Close other apps, try a smaller model, or check the forecast first: tokencast fit <model>' };
  if (crash)
    return { crash: true, reason: "the engine crashed while starting the GPU",
      hint: 'Quit Ollama (tray icon → Quit), open it again and retry. If it happens again, restart the computer, then update Ollama and the NVIDIA driver.' };
  if (/not found|pull the model|no such model/i.test(m))
    return { crash: false, reason: 'the model is not installed', hint: 'Pull it first, e.g. ollama pull llama3.1:8b' };
  if (/ECONNREFUSED|fetch failed|ECONNRESET|socket hang up|network/i.test(m))
    return { crash: true, reason: 'the engine stopped answering', hint: 'Check that Ollama (or llama-server) is still running, then retry.' };
  if (/timeout|timed out|aborted/i.test(m))
    return { crash: false, reason: 'it took too long to answer', hint: 'The model may be too big for this machine. Try a smaller one.' };
  return { crash: false, reason: m.replace(/\s+/g, ' ').slice(0, 160) || 'unknown error', hint: '' };
}
