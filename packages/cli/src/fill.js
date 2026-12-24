// Fill the conversation before timing, so a "16K" test really reads a 16K-sized cache.
//
// Why: each new token reads the model's weights plus the conversation so far. A short
// question in a 16K window measures an empty cache and reports the same speed as 4K.
// On an RTX 5090 + Llama 3.2 3B, filling half of 16K cut speed by 23% (Dec 2026 field test).
// The forecast assumes a half-full conversation, so the bench fills to 50% by default.

// The same question for everyone, so results are comparable. Never the user's own prompts.
export const BENCH_PROMPT = 'Explain how a city delivers clean water from a reservoir to a kitchen tap. ' +
  'Cover collection, treatment, storage, pumping and pipes, in plain language, in about 250 words.';

export const DEFAULT_FILL = 0.5;
export const MAX_FILL = 0.9;            // leave room for the 256-token answer

/** --fill value: a share 0–0.9, or a percent ("50%", "50"). Bad input -> null. */
export function parseFill(v) {
  if (v == null || v === '') return null;
  const s = String(v).trim().replace(/%$/, '');
  let n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n > 1) n = n / 100;
  return n <= MAX_FILL ? n : null;
}

// A tiny seeded random generator, so every machine gets the same filler for the same seed.
function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6D2B79F5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SUBJECTS = ['The pump station', 'A district engineer', 'The night crew', 'Each valve', 'The old reservoir', 'A field survey', 'The city council', 'One inspector', 'The treatment plant', 'A storage tank'];
const VERBS = ['logged', 'checked', 'measured', 'replaced', 'recorded', 'adjusted', 'reported', 'tested', 'cleaned', 'mapped'];
const OBJECTS = ['the pressure on the north main', 'a slow leak near the market', 'chlorine levels at dawn', 'the flow meters on ward seven', 'sediment in the second filter', 'the backup generator', 'valve positions along the ring road', 'turbidity after the rain', 'the overflow channel', 'pipe joints under the bridge'];
const TAILS = ['before the morning peak.', 'and filed a short note.', 'without stopping supply.', 'for the weekly report.', 'twice, to be sure.', 'after a resident called.', 'as part of the monsoon plan.', 'with a borrowed gauge.', 'and found nothing unusual.', 'then moved to the next site.'];

/** Plain background notes of about `chars` characters. Same seed, same text. */
export function filler(chars, seed = 'tokencast') {
  if (!(chars > 0)) return '';
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)];
  const parts = [];
  let n = 0, day = 1;
  while (n < chars) {
    const s = `Day ${day++}: ${pick(SUBJECTS)} ${pick(VERBS)} ${pick(OBJECTS)} ${pick(TAILS)}`;
    parts.push(s); n += s.length + 1;
  }
  return parts.join(' ').slice(0, chars);
}

/**
 * The timed prompt. The tag goes first, so each run starts differently and the engine
 * can't reuse the cache of the run before.
 */
export function benchPrompt(tag, notes) {
  return notes
    ? `[${tag}] Background notes from a water utility log:\n${notes}\n\nNow the task. ${BENCH_PROMPT}`
    : `[${tag}] ${BENCH_PROMPT}`;
}

/**
 * How many filler characters make a prompt of about `target` tokens.
 * `count(prompt)` asks the engine to read a prompt and returns how many tokens it read
 * (or null when the engine doesn't say). Two readings give this model's tokens per character.
 * @returns {{ chars: number, measured: boolean }}
 */
export async function sizeFiller(target, count) {
  if (!(target > 0)) return { chars: 0, measured: false };
  const c0 = await count(benchPrompt('size 0', ''));
  const guess = Math.max(0, Math.round((target - (c0 || 60)) * 4));     // ~4 characters a token
  if (!(c0 > 0) || !guess) return { chars: guess, measured: false };
  const c1 = await count(benchPrompt('size 1', filler(guess, 'size')));
  const perChar = c1 > c0 ? (c1 - c0) / guess : NaN;
  if (!(perChar > 0)) return { chars: guess, measured: false };
  return { chars: Math.max(0, Math.round((target - c0) / perChar)), measured: true };
}
