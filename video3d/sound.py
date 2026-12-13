"""Soundtrack for the cliff dream film, synthesized from noise and sine waves (numpy + scipy).

Follows the dream script: wind and sea all the way through, getting louder until the wake-up;
a crack, falling rock and a gasp at the break; a roaring, unchanging wind in the fall; a deep
roar of water on the beach and nothing from the people; a crash cut into silence, then a fast
heartbeat and heavy breathing. No music.

  python3 video3d/sound.py out.wav
"""
import sys
import numpy as np
from scipy import signal

SR = 48000
DUR = 20.0
N = int(SR * DUR)
rng = np.random.default_rng(7)
t = np.arange(N) / SR


def bp(x, lo, hi, order=2):
    sos = signal.butter(order, [lo, hi], "bandpass", fs=SR, output="sos")
    return signal.sosfilt(sos, x)


def lp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, "lowpass", fs=SR, output="sos"), x)


def hp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, "highpass", fs=SR, output="sos"), x)


def noise(n=N):
    return rng.standard_normal(n)


def env(points):
    """piecewise-linear envelope from (time, value) pairs"""
    p = np.array(points, float)
    return np.interp(t, p[:, 0], p[:, 1])


def slow_rand(rate, seed):
    r = np.random.default_rng(seed)
    k = int(DUR * rate) + 3
    v = r.random(k)
    x = np.linspace(0, k - 1, N)
    return np.interp(x * (DUR * rate) / (k - 1), np.arange(k), v)


def win(a, b, fade=0.05):
    return np.clip((t - a) / fade, 0, 1) * np.clip((b - t) / fade, 0, 1)


def place(dst, src, at):
    i = int(at * SR)
    m = min(len(src), N - i)
    if m > 0:
        dst[i:i + m] += src[:m]


L = np.zeros(N)
R = np.zeros(N)

# ---- wind (0-17 s): gusting on the cliff, a constant roar in the fall, lower on the beach
for ch, seed in ((L, 1), (R, 2)):
    g = slow_rand(1.3, seed) ** 1.5
    w = bp(noise(), 180, 1400) * (0.35 + 0.9 * g)
    whistle = bp(noise(), 700, 900, 4) * (0.15 + 0.6 * slow_rand(0.8, seed + 5))
    cliff = (w + whistle) * win(0, 6.5)
    fall = bp(noise(), 90, 3200) * 1.35 * (1 + 0.08 * np.sin(2 * np.pi * 11 * t)) * win(6.5, 11.5, 0.02)
    beach = bp(noise(), 150, 1000) * (0.25 + 0.4 * slow_rand(0.7, seed + 9)) * win(11.5, 17.0, 0.02)
    ch += (cliff * env([(0, 1.6), (6.5, 2.2)]) + fall + beach * 1.6) * 0.5

# ---- surf booming far below (cliff shots)
surf = np.zeros(N)
for k, at in enumerate([0.3, 2.1, 3.7, 5.6]):
    n = int(SR * 2.2)
    e = np.minimum(np.arange(n) / (0.25 * SR), 1) * np.exp(-np.arange(n) / (0.7 * SR))
    place(surf, lp(noise(n), 160, 4) * e * 1.6 + bp(noise(n), 300, 2500) * e * 0.25, at)
surf *= win(0, 6.5) * 2.5
L += surf
R += surf * 0.9

# ---- the crack, the gasp, the rumble of falling rock (shot 2: 4.0-6.5 s)
crack_t = 4.15
n = int(SR * 0.6)
e = np.exp(-np.arange(n) / (0.05 * SR))
crk = hp(noise(n), 900) * e * 3.0
imp = np.zeros(n)
for i in rng.integers(0, int(0.35 * SR), 40):
    imp[i] += rng.uniform(-1, 1) * 2.5
crk += hp(imp, 1500)
place(L, crk, crack_t)
place(R, crk * 0.8, crack_t + 0.004)
n = int(SR * 2.4)
rumble = lp(noise(n), 220, 4) * np.minimum(np.arange(n) / (0.2 * SR), 1) * np.exp(-np.arange(n) / (1.2 * SR)) * 2.2
for i in rng.integers(0, n - 4000, 60):
    rumble[i:i + 4000] += lp(noise(4000), 600) * np.exp(-np.arange(4000) / 600) * rng.uniform(0.3, 1.5)
place(L, rumble, 5.05)
place(R, rumble, 5.07)
n = int(SR * 0.45)
ge = np.sin(np.linspace(0, np.pi, n)) ** 2 * np.linspace(0.6, 1.0, n)
gasp = bp(noise(n), 900, 3200) * ge * 0.9 + bp(noise(n), 400, 900) * ge * 0.4
place(L, gasp, 5.1)
place(R, gasp, 5.1)

# ---- the deep roar of water on the beach (11.5-17 s): louder and lower
k = np.clip((t - 11.5) / 5.5, 0, 1)
cut = 380 - 260 * k
roar = np.zeros(N)
nz = noise()
# time-varying low-pass in blocks
blk = 2400
for i in range(int(11.3 * SR), N, blk):
    c = float(np.interp(i / SR, t, cut))
    roar[i:i + blk] = lp(nz[i - 4800:i + blk], max(c, 60), 2)[4800:4800 + blk] if i > 4800 else 0
sub = np.sin(2 * np.pi * (34 + 6 * np.sin(2 * np.pi * 0.2 * t)) * t) * (0.3 + 0.7 * slow_rand(1.5, 31))
roar = (roar * 3.2 + sub * 0.5) * (0.15 + 1.3 * k ** 1.5) * (t > 11.5) * (t < 18.0)
L += roar
R += roar

# ---- the crest curls over: a crash, cut into silence at 18.0 s
crash_e = np.clip((t - 17.2) / 0.6, 0, 1) ** 2 * (t < 18.0)
crash = (bp(noise(), 60, 6000) * 2.0 + lp(noise(), 120) * 3.0) * crash_e
L += crash
R += crash

# ---- awake (18.25-20 s): fast heartbeat and heavy breathing
hb = np.zeros(N)
beat = 60 / 112
for b in np.arange(18.3, 20.0, beat):
    for off, amp in ((0.0, 1.0), (0.16, 0.65)):
        n = int(SR * 0.18)
        tt = np.arange(n) / SR
        thump = np.sin(2 * np.pi * (62 - 80 * tt) * tt) * np.exp(-tt / 0.045) * amp
        place(hb, thump * 1.4, b + off)
hb = lp(hb, 140)
br = np.zeros(N)
for b in np.arange(18.35, 20.0, 0.74):
    n = int(SR * 0.7)
    tt = np.arange(n) / SR
    e_in = np.sin(np.clip(tt / 0.3, 0, 1) * np.pi) * (tt < 0.3)
    e_out = np.sin(np.clip((tt - 0.32) / 0.38, 0, 1) * np.pi) * (tt >= 0.32)
    x = bp(noise(n), 500, 2600) * e_in * 0.35 + bp(noise(n), 250, 1600) * e_out * 0.5
    place(br, x, b)
L += hb + br
R += hb + br * 0.95

# ---- master
mix = np.stack([L, R], 1)
# loud parts stay loud, quiet parts stay audible: normalise to the 99.9th percentile, soft-limit the rest
mix = mix / np.percentile(np.abs(mix), 99.9)
mix = np.tanh(mix * 1.1) * 0.9
mix[int(18.0 * SR):int(18.25 * SR)] = 0  # the silence
fade = np.clip((DUR - t) / 0.15, 0, 1)[:, None]
mix *= fade
from scipy.io import wavfile  # noqa: E402

wavfile.write(sys.argv[1] if len(sys.argv) > 1 else "cliff_dream.wav", SR, (mix * 32767).astype(np.int16))
print("wrote", DUR, "s")
