// Local storage in ~/.tokencast: a random device key, settings, and every run (shared or not).
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export const home = () => process.env.TOKENCAST_HOME || join(homedir(), '.tokencast');
const cfgPath = () => join(home(), 'config.json');
const runsPath = () => join(home(), 'runs.jsonl');

export function loadConfig() {
  mkdirSync(home(), { recursive: true });
  let cfg = {};
  try { cfg = JSON.parse(readFileSync(cfgPath(), 'utf8')); } catch {}
  if (!cfg.deviceKey) {
    // random, never derived from the machine; it only groups runs from the same computer
    cfg.deviceKey = randomUUID();
    cfg.createdAt = new Date().toISOString();
    saveConfig(cfg);
  }
  return cfg;
}

export function saveConfig(cfg) {
  mkdirSync(home(), { recursive: true });
  writeFileSync(cfgPath(), JSON.stringify(cfg, null, 2) + '\n');
}

export function appendRun(run) {
  mkdirSync(home(), { recursive: true });
  appendFileSync(runsPath(), JSON.stringify(run) + '\n');
}

export function readRuns() {
  if (!existsSync(runsPath())) return [];
  return readFileSync(runsPath(), 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
