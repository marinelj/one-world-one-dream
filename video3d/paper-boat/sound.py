"""The soundtrack, made from numbers only (numpy + scipy): water, house, clock, door, and a lullaby.

Every lamp plays one note of the lullaby in the moment it lights up. The tune stops on an open note in front of the door
and only comes home when we go through it. Behind the door, many small music boxes play the same tune.

  python3 sound.py out.wav
"""
import math
import sys
import numpy as np
from scipy import signal
from scipy.io import wavfile

import story as S

SR = 48000
N = int(S.DUR * SR)
t = np.arange(N) / SR
rng = np.random.default_rng(3)


def filt(x, kind, f, order=2):
    return signal.sosfilt(signal.butter(order, f, kind, fs=SR, output="sos"), x)


def env(*pts):
    p = np.array(pts, float)
    return np.interp(t, p[:, 0], p[:, 1])


def smooth_rand(rate, seed):
    r = np.random.default_rng(seed)
    k = int(S.DUR * rate) + 4
    v = signal.resample(np.repeat(r.random(k), 8), 0 + 8 * k * 4)
    return np.interp(np.linspace(0, len(v) - 1, N), np.arange(len(v)), np.clip(v, 0, 1))


def hz(note):
    names = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
    return 440 * 2 ** ((names[note[:-1]] + 12 * (int(note[-1]) + 1) - 69) / 12)


def music_box(f, dur=3.4, soft=0.0, seed=0):
    r = np.random.default_rng(seed)
    x = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(x)
    for ratio, amp, dec in ((1, 1, 1.25), (2.003, .34, .75), (3.01, .13 * (1 - soft), .40), (5.43, .07 * (1 - soft), .16), (8.2, .03 * (1 - soft), .07)):
        if f * ratio < 15000:
            out += amp * np.exp(-x / dec) * np.sin(2 * np.pi * f * ratio * x + r.random() * .4)
    tick = filt(r.standard_normal(len(x)), "bandpass", [2500, 7000]) * np.exp(-x / .004) * .10 * (1 - soft)
    a = np.clip(x / (.002 + .03 * soft), 0, 1)
    return (out * a + tick) * np.clip((dur - x) / .3, 0, 1)


class Bus:
    def __init__(self):
        self.a = np.zeros((N, 2))

    def add(self, x, at, gain=1.0, pan=0.0):
        """pan -1 left .. +1 right"""
        i = int(at * SR)
        x = x[max(0, -i):]
        i = max(i, 0)
        m = min(len(x), N - i)
        if m <= 0:
            return
        th = (pan + 1) * math.pi / 4
        self.a[i:i + m, 0] += x[:m] * gain * math.cos(th) * 1.2
        self.a[i:i + m, 1] += x[:m] * gain * math.sin(th) * 1.2

    def bed(self, l, r=None, gain=1.0):
        self.a[:, 0] += l * gain
        self.a[:, 1] += (l if r is None else r) * gain


def reverb(x, seconds, bright, seed, pre=.012):
    r = np.random.default_rng(seed)
    n = int(seconds * 1.4 * SR)
    k = np.arange(n) / SR
    out = np.zeros_like(x)
    for c in range(2):
        ir = r.standard_normal(n) * np.exp(-k * 6.9 / seconds)
        ir = filt(ir, "lowpass", bright) * .75 + filt(ir, "lowpass", bright / 3) * .6
        ir = np.concatenate([np.zeros(int(pre * SR)), ir * np.clip(k / .01, 0, 1)])
        ir /= np.sqrt((ir ** 2).sum())
        out[:, c] = signal.fftconvolve(x[:, c], ir)[:N]
    return out


# ------------------------------------------------------------------ the lullaby: one note for each lamp
TUNE = ["A4", "D5", "F#5", "E5", "D5", "B4", "G5", "F#5", "D5", "E5", "C#5", "E5", "A5", "C#6"]
UNDER = ["D4", "A4", "D4", "A4", "F#4", "D4", "B4", "D5", "G4", "A4", "E4", "A4", "E5", "A5"]
music, fx, bed = Bus(), Bus(), Bus()
for i, note in enumerate(TUNE):
    at = S.lamp_time(i)
    dx = S.LAMPS[i][2] - float(S.cam_x(at))
    dy = max(S.LAMPS[i][3] - float(S.cam_y(at)), .8)
    pan = float(np.clip(1.2 * dx / math.hypot(dx, dy), -.7, .7))
    music.add(music_box(hz(note), 4.0, 0, i), at, .30, pan)
    music.add(music_box(hz(UNDER[i]), 3.2, .5, 50 + i), at + .42, .11, -pan * .6)
    click = filt(rng.standard_normal(2400), "bandpass", [900, 4200]) * np.exp(-np.arange(2400) / SR / .006)
    fx.add(click, at - .02, .16, pan)                                                    # the switch of an old lamp

# home: we go through the door
X = S.T_CROSS
for k, (note, dt, g) in enumerate((("D6", 0, .30), ("A5", .05, .20), ("F#5", .10, .18), ("D5", .15, .18), ("D4", .0, .20))):
    music.add(music_box(hz(note), 5, .2, 80 + k), X - .15 + dt, g, (k - 2) * .2)
mel = ["A4", "D5", "F#5", "E5", "D5", "B4", "G5", "F#5", "D5", "E5", "D5"]
for k, m in enumerate(mel):                                                              # the whole tune once, calm, with an end this time
    music.add(music_box(hz(m[:-1] + str(int(m[-1]) + 1)), 3.5, .25, 100 + k), X + 1.0 + k * .56, .15, .3 * math.sin(k))
r2 = np.random.default_rng(8)
for k in range(110):                                                                     # and all the other boats, near and far
    at = X + .9 + 6.8 * r2.random() ** .8
    m = ["D5", "F#5", "A5", "B5", "D6", "E6", "F#6", "A6"][r2.integers(0, 8)]
    far = r2.random()
    music.add(music_box(hz(m), 2.2, .35 + .5 * far, 300 + k), at, (.050 - .036 * far) * min(1, (at - X) / 2), r2.uniform(-.95, .95))

# ------------------------------------------------------------------ the air under the tune
CH = [(0, 9.0, ("D3", "A3", "D4", "E4")), (9.0, 14.6, ("B2", "F#3", "D4", "E4")), (14.6, 20.6, ("G2", "D3", "B3", "F#4")),
      (20.6, 26.2, ("A2", "E3", "B3", "D4")), (26.2, X - .1, ("A2", "E3", "A3", "D4", "G4")), (X - .1, S.DUR + 2, ("D2", "D3", "A3", "D4", "F#4", "A4", "E5"))]
pad = np.zeros((N, 2))
for a, b, notes in CH:
    e = np.clip((t - a + 1.3) / 2.6, 0, 1) * np.clip((b + 1.3 - t) / 2.6, 0, 1)
    e = e * e * (3 - 2 * e)
    on = e > 0
    for k, nt in enumerate(notes):
        f = hz(nt)
        for c in range(2):
            v = np.zeros(on.sum())
            tt = t[on]
            for d, det in enumerate((-.0022, .0004, .0026)):
                ph = 2 * np.pi * f * (1 + det * (1 if c else -1)) * tt + k + d * 2 + c
                vib = .10 * np.sin(2 * np.pi * (.13 + .03 * k) * tt + d)
                v += np.sin(ph + vib) + .32 * np.sin(2 * ph) + .11 * np.sin(3 * ph) + .05 * np.sin(4 * ph + 1)
            pad[on, c] += v * e[on] * (.8 / (1 + .25 * k)) * (1 + .18 * np.sin(2 * np.pi * .11 * tt + k * 1.7 + c))
lvl = env((0, 0), (2.5, .45), (9, .55), (13, .95), (18, .85), (24, .95), (27, 1.3), (30, 2.0), (X, 2.5), (X + 3, 2.3), (39, 1.9), (41, .9))
pad *= lvl[:, None] * .021


def voices(f, seed):
    """an 'ah' far away: a buzzing tone through three mouth shapes"""
    r = np.random.default_rng(seed)
    v = .012 * np.sin(2 * np.pi * r.uniform(4.6, 5.4) * t + r.random() * 6) + .004 * smooth_rand(3, seed)
    ph = 2 * np.pi * np.cumsum(f * (1 + v * .5 + r.uniform(-.003, .003))) / SR
    s = signal.sawtooth(ph) * .5 + rng.standard_normal(N) * .02
    return sum(g * filt(s, "bandpass", [c * .88, c * 1.12], 1) for c, g in ((740, 1), (1180, .55), (2750, .16)))


e = env((0, 0), (27, 0), (31, .35), (X + .6, 1), (38, 1), (40.6, .25), (41, .15))
for k, nt in enumerate(("D4", "A4", "D5", "F#5", "A3")):
    v = voices(hz(nt), 700 + k) * e * .034
    pad += np.stack([v * (.6 + .15 * k), v * (1.2 - .15 * k)], -1)

# ------------------------------------------------------------------ water, wading, house, clock
n1, n2 = rng.standard_normal(N), rng.standard_normal(N)
lap = [filt(n, "bandpass", [180, 900]) * (.25 + 1.0 * smooth_rand(1.1, 20 + k) ** 3) for k, n in enumerate((n1, n2))]
bed.bed(lap[0] * env((0, .4), (3, .8), (12, .8), (16, .55), (30, .5), (X, .7), (41, .6)), lap[1] * env((0, .4), (3, .8), (12, .8), (16, .55), (30, .5), (X, .7), (41, .6)), .030)
air = [filt(filt(n, "lowpass", 420), "highpass", 70) for n in (n2[::-1], n1[::-1])]
wind = env((0, .15), (9, .2), (13, .9), (18, .7), (27, .6), (30, 1.4), (X, 1.5), (36, 1.0), (41, .8)) * (.6 + .6 * smooth_rand(.5, 31))
bed.bed(air[0] * wind, air[1] * wind, .036)
bed.bed(filt(n1, "lowpass", 110) * env((0, 1), (8, 1), (13, .2), (41, .1)), None, .05)     # the closed air of the house
for k in range(260):                                                                       # drops: the hall answers them
    at = rng.uniform(.4, 13)
    if rng.random() < .10:
        f0 = rng.uniform(700, 1700)
        x = np.arange(int(.09 * SR)) / SR
        fx.add(np.sin(2 * np.pi * (f0 * x + 2600 * x * x)) * np.exp(-x / .018), at, rng.uniform(.02, .06), rng.uniform(-.8, .8))
step, k = 3.6, 0
while step < S.T_CROSS + 1.2:                                                               # we walk through ankle-deep water
    L = int(.75 * SR)
    x = np.arange(L) / SR
    b = filt(np.random.default_rng(900 + k).standard_normal(L), "bandpass", [260, 1500]) * np.exp(-((x - .16) / .11) ** 2)
    b += .5 * filt(np.random.default_rng(950 + k).standard_normal(L), "bandpass", [900, 3800]) * np.exp(-((x - .33) / .12) ** 2)
    fx.add(b, step, .050 * (.75 + .5 * rng.random()), .22 * (-1) ** k)
    step += 1.19 + rng.uniform(-.06, .06)
    k += 1
ci = [i for i, l in enumerate(S.LAMPS) if l[1] == "clock"][0]
t0 = S.lamp_time(ci)
for k in range(-14, 22):                                                                    # in step with its pendulum
    at = t0 + .5 + k
    if 0 < at < S.T_CROSS - .5:
        dx, dy = S.LAMPS[ci][2] - float(S.cam_x(at)), S.LAMPS[ci][3] - float(S.cam_y(at))
        g = .19 / (1 + (math.hypot(dx, dy) / 2.6) ** 2)
        x = np.arange(int(.12 * SR)) / SR
        f0 = 2150 if k % 2 else 1720
        c = (np.sin(2 * np.pi * f0 * x) * np.exp(-x / .006) + .7 * np.sin(2 * np.pi * 410 * x) * np.exp(-x / .016)
             + filt(rng.standard_normal(len(x)), "bandpass", [1500, 6000]) * np.exp(-x / .003))
        fx.add(c, at, g, float(np.clip(1.3 * dx / math.hypot(dx, dy), -.85, .85)))

# ------------------------------------------------------------------ the door: latch, hinge, and the morning behind it
a, b = S.DOOR_OPEN
x = np.arange(int(.2 * SR)) / SR
for dt, g, f0 in ((-.05, .17, 620), (.10, .12, 880)):
    fx.add((np.sin(2 * np.pi * f0 * x) * np.exp(-x / .012) + filt(rng.standard_normal(len(x)), "bandpass", [800, 5000]) * np.exp(-x / .006)), a + dt, g, -.05)
L = int((b - a - .2) * SR)
x = np.arange(L) / SR
u = x / x[-1]
rate = 34 + 70 * np.sin(np.pi * u) ** 1.2 + 9 * np.sin(2 * np.pi * 1.3 * x)                 # stick and slip of a dry hinge
ph = np.cumsum(rate) / SR
pulse = (np.diff(np.floor(ph), prepend=0) > 0) * (.6 + .4 * rng.random(L))
cre = sum(g * filt(pulse, "bandpass", [f * .965, f * 1.035], 1) for f, g in ((430, 1), (790, .9), (1330, .6), (2240, .25)))
fx.add(cre / np.abs(cre).max() * np.sin(np.pi * u) ** .7, a + .15, .045, -.12)
sw = env((0, 0), (a, 0), (b, .8), (X - .1, 1), (X + 1.6, 0), (41, 0)) ** 2                  # light has a sound, too
shim = sum(np.sin(2 * np.pi * hz(q) * 2 * t + i) * (.6 + .4 * np.sin(2 * np.pi * (3.1 + i) * t)) for i, q in enumerate(("A5", "D6", "E6", "A6")))
bed.bed(shim * sw * .010 + filt(n1, "highpass", 5200) * sw * .011, shim * sw * .010 + filt(n2, "highpass", 5200) * sw * .011)

# ------------------------------------------------------------------ rooms: a narrow hall, then the open
inside = env((0, 1), (8.5, 1), (13.5, 0), (41, 0))[:, None]
src = music.a + fx.a * .55
hall = reverb(src * inside, 1.5, 3800, 1)
sea = reverb(src * (1 - inside), 4.2, 5200, 2, .03)
G = {"music": .52, "fx": 2.6, "bed": 6.0, "pad": 1.9, "hall": .19, "sea": .21}                 # the mixing desk
pad = pad + reverb(pad, 3.0, 2600, 5) * .35
stems = {"music": music.a, "fx": fx.a, "bed": bed.a, "pad": pad, "hall": hall, "sea": sea}
mix = sum(G[k] * v for k, v in stems.items())
if len(sys.argv) > 2:
    for k, v in stems.items():
        print(f"{k:6}", [round(float(20 * np.log10(np.sqrt(((G[k] * v[i * SR:(i + 4) * SR]) ** 2).mean()) + 1e-9))) for i in range(0, 41, 4)])
mix = np.stack([filt(mix[:, c], "highpass", 32) for c in range(2)], -1)
fade = np.clip(t / .8, 0, 1) * np.clip((S.DUR - t) / 1.5, 0, 1) ** 1.2
mix *= fade[:, None]
g = .92 / np.quantile(np.abs(mix), .9999)
mix = np.tanh(mix * g * .95) * .89
wavfile.write(sys.argv[1], SR, (mix * 32767).astype(np.int16))
rms = lambda q: 20 * np.log10(np.sqrt((q ** 2).mean()) + 1e-9)
print("peak", round(float(np.abs(mix).max()), 3), "rms dB per 4 s:", [round(float(rms(mix[i * SR:(i + 4) * SR])), 1) for i in range(0, 41, 4)])
