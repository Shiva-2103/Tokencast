# Sound for the 12-second Tokencast launch video: a soft music bed plus effects timed to the picture.
# Everything is synthesised here (no samples), 48 kHz stereo, written to sound.wav.
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR, DUR = 48000, 25.5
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


hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def pad(freqs, t0, t1, gain):
    n = at(t1) - at(t0); t = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) + .5 * np.sin(2 * np.pi * f * 1.003 * t) for f in freqs)
    fade = np.minimum(1, np.minimum(t / .5, (t[-1] - t) / .5 + .0001))
    put(lp(s, 1800) * fade * (1 + .15 * np.sin(2 * np.pi * .5 * t)), t0, gain)
for notes, a, b in [((45, 52, 57, 60, 64), 0, 3.7),          # Am  the question
                    ((41, 48, 57, 60, 65), 3.5, 7.15),        # F   the forecast
                    ((38, 50, 57, 62, 65), 7.0, 10.6),        # Dm  "a guess"
                    ((48, 55, 60, 64, 67), 10.4, 15.1),       # C   one command
                    ((43, 50, 59, 62, 67), 14.9, 18.7),       # G   measured, the card
                    ((41, 53, 57, 60, 64), 18.5, 22.2),       # Fmaj7 community
                    ((48, 55, 62, 64, 67, 72), 22.0, 25.5)]:  # Cadd9 add yours
    pad([hz(m) for m in notes], a, b, .02)
for t in np.arange(3.5, 22.0, .5): put(lp(tone(hz(33), .45, .18), 400), t, .08)   # soft pulse under the product part

def tick(t, g=.2): put(bp(noise(.03), 2500 + rng.uniform(-400, 400), 7000) * env(int(SR * .03), .0005, .006), t, g, rng.uniform(-.3, .3))
def pop(t, f, g=.1, pan=0): put(tone(f, .18, .06, .002, ((1, 1), (2, .25))), t, g, pan)
def whoosh(t0, dur, gain, lo=300, hi=3000):
    n = int(SR * dur); x = noise(dur); tt = np.arange(n) / SR
    put(bp(x, lo, hi) * np.sin(np.pi * tt / dur) ** 2, t0, gain)
def buzz(t, g=.09):
    for k in range(2):
        n = int(SR * .12); tt = np.arange(n) / SR
        put(lp(np.sign(np.sin(2 * np.pi * 110 * tt)), 900) * env(n, .003, .07), t + k * .16, g)
def chime(t, root, g=.15):
    for f, w in [(hz(root), .5), (hz(root + 4), .35), (hz(root + 7), .3), (hz(root + 12), .15)]:
        put(tone(f, 1.6, .55, .002, ((1, 1), (2.76, .2))), t, w * g)

# S1 question, spec sheet, "???"
for i, ch in enumerate('Buying a laptop for AI?'):
    if ch != ' ': tick(.2 + .95 * i / 23)
whoosh(1.15, .6, .07); buzz(1.9, .08)
# S2 forecast: card rises, memory dots, three machines
whoosh(3.45, .6, .08)
for i in range(30): put(tone(hz(72 + (i % 8) * 2), .1, .04, .001), 4.0 + i * .02, .025, -.6 + 1.2 * i / 29)
for t, root in [(5.0, 79), (6.0, 81)]: whoosh(t - .2, .4, .05, 500, 4000); chime(t + .05, root, .07)
whoosh(6.6, .4, .05, 500, 4000)
# S3 "a guess" then "true"
buzz(7.15, .06)
n = int(SR * 1.2); tt = np.arange(n) / SR; f = 400 + 500 * tt
put(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * tt / 1.2) ** 2, 8.4, .025)
whoosh(9.65, .6, .07)
# S4 terminal
whoosh(10.25, .55, .07, 400, 3500)
for i in range(19): tick(10.65 + .65 * i / 19, .18)
for t in [11.5, 11.68, 11.84, 12.0, 12.16]: put(tone(hz(84), .05, .02, .001), t, .04)
for k in range(4): pop(12.05 + k * .1, hz(76 + k * 2), .05, -.5)            # privacy chips
for t, m in [(12.55, 72), (12.8, 74), (13.05, 76)]: put(tone(hz(m), .2, .08, .002, ((1, 1), (2, .2))), t, .09)
put(tone(hz(84), .35, .15, .002, ((1, 1), (3, .15))), 13.15, .10)
tick(13.7, .25)
pop(14.0, hz(79), .09); pop(14.1, hz(84), .09)
tick(14.3, .15); whoosh(14.8, .5, .06)
# S5 measured + the card
chime(15.95, 84, .17)
whoosh(16.1, .6, .07, 300, 3000); pop(16.95, hz(81), .07, .3); pop(17.05, hz(86), .07, .5)
# S6 community: one pop per dot
whoosh(18.45, .55, .06)
for i in range(26): put(tone(hz(76 + (i % 5) * 2 + (5 if i in (6, 7) else 0)), .12, .05, .001), 18.9 + i * .045, .045 if i not in (6, 7) else .08, -.5 + i / 26)
for i in range(3): whoosh(19.15 + i * .2, .3, .025, 800, 5000)
pop(20.0, hz(83), .07)
# S7 add yours
whoosh(21.8, .8, .08, 200, 2500)
for f, g in [(hz(60), .5), (hz(64), .4), (hz(67), .35), (hz(74), .25)]:
    put(tone(f, 2.6, 1.0, .004, ((1, 1), (2, .15))), 22.5, g * .12)
pop(22.9, hz(84), .09); tick(23.3, .1); tick(23.55, .1)

mix = np.stack([L, R], 1)
fade = np.ones(N); fl = at(1.0); fade[-fl:] = np.linspace(1, 0, fl)
mix *= fade[:, None]
mix /= np.max(np.abs(mix)) / .89
wavfile.write('csound.wav', SR, (mix * 32767).astype(np.int16))
print('ok')
