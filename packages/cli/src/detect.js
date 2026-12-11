// Find out what machine we are on: GPU name and memory (nvidia-smi), system RAM, OS.
import { execFile } from 'node:child_process';
import { totalmem, platform, release, arch } from 'node:os';
import { matchHardware } from '../core/index.js';

const run = (cmd, args) => new Promise(resolve =>
  execFile(cmd, args, { timeout: 6000, windowsHide: true }, (err, out) => resolve(err ? null : String(out))));

/** "NVIDIA GeForce RTX 5060 Laptop GPU, 8151, 576.52" per line -> [{ name, vramGB, driver }] */
export function parseNvidiaSmi(text) {
  return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const [name, mib, driver] = l.split(',').map(s => s.trim());
    return { name, vramGB: Math.round((Number(mib) / 1024) * 10) / 10, driver: driver || null };
  }).filter(g => g.name && Number.isFinite(g.vramGB));
}

/** Identical cards as one machine: two "Tesla T4" -> one "2x Tesla T4" with both memories. */
export function combineGpus(gpus) {
  if (gpus.length < 2 || !gpus.every(g => g.name === gpus[0].name)) return gpus;
  const g0 = gpus[0];
  return [{ name: `${gpus.length}x ${g0.name}`, vramGB: Math.round(gpus.reduce((t, g) => t + g.vramGB, 0) * 10) / 10, driver: g0.driver }];
}

/**
 * @param {object[]} hardware  entries from hardware.json
 * @param {string}   [gpuOverride]  a GPU name or hardware id, for testing or for planning a purchase
 */
export async function detect(hardware, gpuOverride, { allGpus = false } = {}) {
  const info = {
    os: `${platform()} ${release()} ${arch()}`,
    ramGB: Math.round(totalmem() / 2 ** 30),
    gpus: [], hardware: null, note: null, simulated: false
  };
  if (gpuOverride) {
    const byId = hardware.find(h => h.id === gpuOverride);
    const h = byId || matchHardware(gpuOverride, hardware);
    info.simulated = true;
    info.gpus = [{ name: h ? h.name : gpuOverride, vramGB: h ? h.memoryGB : null, driver: null }];
    info.hardware = h;
    if (!h) info.note = `"${gpuOverride}" is not in the Tokencast hardware table.`;
    return info;
  }
  if (platform() === 'darwin') {
    const chip = (await run('sysctl', ['-n', 'machdep.cpu.brand_string'])) || 'Mac';
    info.gpus = [{ name: chip.trim(), vramGB: info.ramGB, driver: null }];
    info.note = 'Apple Silicon Macs are coming in a later version. You can still run "tokencast bench".';
    return info;
  }
  const out = await run('nvidia-smi', ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits']);
  info.gpus = parseNvidiaSmi(out);
  if (!info.gpus.length) {
    info.note = 'No NVIDIA GPU found (nvidia-smi did not answer). Forecasts need one for now.';
    return info;
  }
  // Several identical cards and --gpus all: one machine, e.g. Kaggle's "2x Tesla T4".
  // Otherwise forecast for the biggest card, which is what an engine uses by default.
  if (allGpus) info.gpus = combineGpus(info.gpus);
  const main = [...info.gpus].sort((a, b) => b.vramGB - a.vramGB)[0];
  info.hardware = matchHardware(main.name, hardware);
  if (!info.hardware) info.note = `${main.name} is not in the Tokencast hardware table yet. Benchmarks still work.`;
  return info;
}
