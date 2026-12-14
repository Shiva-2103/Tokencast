# Sound for the 12-second Tokencast launch video: a soft music bed plus effects timed to the picture.
# Everything is synthesised here (no samples), 48 kHz stereo, written to sound.wav.
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR, DUR = 48000, 12.0
N = int(SR * DUR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)

def at(t): return int(t * SR)
def env(n, a=.005, d=.2):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)
def put(sig, t, gain=1., pan=0.):
    i = at(t); j = min(N, i + len(sig)); s = sig[:j - i] * gain
    L[i:j] += s * np.sqrt((1 - pan) / 2) * 1.414; R[i:j] += s * np.sqrt((1 + pan) / 2) * 1.414
def tone(f, dur, d=.2, a=.004, harm=((1, 1),)):
    n = int(SR * dur); t = np.arange(n) / SR
    return sum(g * np.sin(2 * np.pi * f * k * t) for k, g in harm) * env(n, a, d)
def noise(dur): return rng.standard_normal(int(SR * dur))
def bp(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)
def lp(x, hi, order=2): return sosfilt(butter(order, hi, 'low', fs=SR, output='sos'), x)

# --- music bed: warm pad, night chords then a brighter resolve for the end card ---------------
def pad(freqs, t0, t1, gain):
    n = at(t1) - at(t0); t = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) + .5 * np.sin(2 * np.pi * f * 1.003 * t) for f in freqs)
    fade = np.minimum(1, np.minimum(t / .6, (t[-1] - t) / .6 + .0001))
    s = lp(s, 1800) * fade * (1 + .15 * np.sin(2 * np.pi * .5 * t))
    put(s, t0, gain)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
chords = [((45, 52, 57, 60, 64), 0, 4.2),        # A minor: the question, the confusion
          ((41, 48, 57, 60, 65), 3.9, 6.8),      # F: the card, the spill
          ((48, 55, 60, 64, 67), 6.5, 9.3),      # C: clear skies
          ((43, 50, 59, 62, 67, 71), 9.0, 12.0)] # G add: the end card, held
for notes, a, b in chords: pad([hz(m) for m in notes], a, b, .022)
# a soft low pulse under the forecast (heartbeat of the count-up)
for k, t in enumerate(np.arange(4.0, 9.0, .5)):
    put(lp(tone(hz(33 if t < 6.5 else 36), .45, .18), 400), t, .10)

# --- 0.15–1.45 s: the question types itself: one key tick per letter -------------------------
Q = 'Will Llama 8B run on a ₹1 lakh laptop?'
for i, ch in enumerate(Q):
    t = .15 + 1.3 * i / len(Q)
    if ch == ' ': continue
    click = bp(noise(.03), 2500 + rng.uniform(-400, 400), 7000) * env(int(SR * .03), .0005, .006)
    put(click, t, .22, pan=rng.uniform(-.3, .3))

# --- 2.1–2.6 s: spec chips pop in --------------------------------------------------------------
for i, (f, pan) in enumerate([(660, -.5), (740, .5), (590, -.6), (830, .6), (700, 0)]):
    put(tone(f, .18, .06, .002, ((1, 1), (2, .25))), 2.1 + i * .12, .10, pan)
# --- 2.45–2.9 s: the dots stall: a quiet power-down -------------------------------------------
n = int(SR * .55); t = np.arange(n) / SR; f = 520 * np.exp(-t * 2.6)
put(np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, .02, .3), 2.45, .07)
# --- 3.0 s: "tok/s = ??": two low buzzes ------------------------------------------------------
for k in range(2):
    n = int(SR * .12); t = np.arange(n) / SR
    put(lp(np.sign(np.sin(2 * np.pi * 110 * t)), 900) * env(n, .003, .07), 3.0 + k * .16, .10)

# --- 4.0 s: whoosh as the card rises -----------------------------------------------------------
def whoosh(t0, dur, gain, lo=300, hi=3000):
    n = int(SR * dur); x = noise(dur); tt = np.arange(n) / SR
    shape = np.sin(np.pi * tt / dur) ** 2
    put(bp(x, lo, hi) * shape, t0, gain)
whoosh(3.9, .7, .09)
# --- 4.3–5.0 s: dots pour into the memory bar: rising plinks -----------------------------------
for i in range(30):
    t = 4.3 + i * .022 + .5
    put(tone(hz(72 + (i % 8) * 2), .12, .05, .001), t - .45, .035, pan=-.6 + 1.2 * i / 29)
# --- 5.0 s: four red dots drop: dull thuds -----------------------------------------------------
for k in range(4): put(lp(tone(hz(40 - k), .25, .09), 600), 5.02 + k * .05, .16, pan=.5)
# --- 6.6 s: the cloud leaves -------------------------------------------------------------------
whoosh(6.55, .55, .07, 500, 4000)
# --- 6.9 s: the sun: a bright chime ------------------------------------------------------------
for f, g in [(hz(84), .5), (hz(88), .35), (hz(91), .3), (hz(96), .15)]:
    put(tone(f, 1.6, .55, .002, ((1, 1), (2.76, .2))), 6.9, g * .16)
# --- 7.0–8.0 s: the count-up to 51.5: a rising shimmer -----------------------------------------
n = int(SR * 1.0); t = np.arange(n) / SR; f = 700 + 900 * t
put(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t) ** 2 * .5 * (1 + np.sin(2 * np.pi * 18 * t)) / 2, 7.0, .03)

# --- 9.0 s: to the day sky; 9.4 logo; 10.0 the address pops ------------------------------------
whoosh(8.9, .8, .08, 200, 2500)
for f, g in [(hz(67), .5), (hz(71), .4), (hz(74), .35), (hz(79), .25)]:
    put(tone(f, 2.2, .9, .004, ((1, 1), (2, .15))), 9.4, g * .12)
put(tone(hz(86), .3, .09, .001, ((1, 1), (2, .3))), 10.05, .10)

# --- mix ----------------------------------------------------------------------------------------
mix = np.stack([L, R], 1)
fade = np.ones(N); fl = at(.8); fade[-fl:] = np.linspace(1, 0, fl)   # gentle tail
mix *= fade[:, None]
mix /= np.max(np.abs(mix)) / .89
wavfile.write('sound.wav', SR, (mix * 32767).astype(np.int16))
print('ok', mix.shape)
