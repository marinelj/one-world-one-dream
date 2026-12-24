"""The film's one source of truth: timing, the boat's way, the camera's way, the lamps.

scene.py (picture), sound.py (sound) and finish.py (exposure, title) all read this file, so a lamp that lights up at
second 12.4 also plays its note at second 12.4.

Axes: x right, y forward (down the hall), z up. Water is z = 0. Metres and seconds.
"""
import math
import numpy as np
from scipy.interpolate import PchipInterpolator

FPS = 24
DUR = 41.0
FRAMES = int(DUR * FPS)

HALL_END = 9.0          # the house is whole up to here
DOOR_Y = 32.0           # the door that stands alone
B_SHIFT = -1000.0       # the morning world is built 1000 m "behind" the night; the doorway is a ray portal to it


def curve(*pts):
    p = np.array(pts, float)
    return PchipInterpolator(p[:, 0], p[:, 1], extrapolate=True)


# ---- the boat: it leads, we follow
boat_y = curve((0, -1.1), (1.0, 0.1), (2.5, 1.62), (5, 3.7), (9, 8.0), (12, 12.0), (16, 17.3), (20, 22.0), (24, 26.2),
               (27, 28.9), (29.5, 30.8), (31, 32.2), (33, 35.0), (36, 39.0), (41, 46.2))
boat_x = curve((0, 0.48), (1.2, 0.40), (3, 0.16), (5, -0.12), (7.5, 0.14), (10, -0.05), (13, -0.30), (16.5, 0.35),
               (20, -0.35), (23.5, 0.32), (27, 0.0), (30, 0.0), (33, 0.0), (36, 0.35), (41, -0.1))

# a paper boat never points straight ahead: it turns, and shows us its side
boat_turn = curve((0, 80), (2.2, 62), (4.5, 18), (7, -30), (9.5, 24), (12, -20), (16, 36), (19, -32), (22.5, 34), (26, -12), (29, 4),
                  (31, 0), (33, 6), (36, -34), (41, 28))

# ---- the camera: the dreamer's eyes, low over the water; one unbroken move
cam_y = curve((0, -0.10), (2.5, 0.05), (5, 1.05), (9, 4.9), (12, 8.4), (16, 13.0), (20, 17.4), (24, 21.7), (27, 24.6),
              (29.5, 27.0), (31.5, 29.6), (33.2, 32.0), (35, 34.0), (37.5, 35.9), (41, 37.0))
cam_x = curve((0, 0.0), (5, 0.04), (9, -0.03), (13, 0.05), (17, -0.12), (21, 0.12), (25, -0.02), (29, 0.0), (41, 0.0))
cam_z = curve((0, 0.70), (4, 0.66), (9, 0.72), (12, 0.80), (16, 1.10), (20, 1.12), (25, 1.02), (29, 0.98), (33.2, 1.12),
              (35, 1.65), (37.5, 3.7), (41, 6.0))
# degrees; negative looks down
cam_pitch = curve((0, -7.5), (2.5, -5.5), (5.5, -0.8), (9, 1.0), (13, 3.0), (17, 2.4), (22, 1.0), (27, 0.2), (31, 0.0), (33.5, -1.0),
                  (36, -4.5), (38.5, -9.0), (41, -10.5))
cam_yaw = curve((0, 1.2), (4, 0.0), (9, 0.4), (14, 0.0), (18, -3.2), (21.0, 3.0), (24, -1.8), (27, 0), (41, 0))
cam_lens = curve((0, 22), (9, 21.5), (14, 21.5), (20, 24), (28, 29), (33, 24), (41, 22))

# ---- the lamps: name, kind, x, y. Each one lights when the boat comes near, and is one note of the lullaby.
LAMPS = [
    ("s1", "sconce", -0.95, 1.9), ("s2", "sconce", 0.95, 3.9), ("s3", "sconce", -0.95, 5.9), ("s4", "sconce", 0.95, 7.9),
    ("s5", "sconce", -1.02, 10.05), ("s6", "sconce", 1.16, 12.0),
    ("f1", "floor", -1.75, 16.4), ("f2", "floor", 2.35, 19.0), ("c1", "clock", -2.15, 21.4), ("p1", "pendant", 2.05, 24.2),
    ("f3", "floor", -1.55, 26.8), ("f4", "floor", 1.55, 26.8), ("f5", "floor", -1.25, 29.7), ("f6", "floor", 1.25, 29.7),
]
_tt = np.linspace(0, DUR, 8000)
_by = boat_y(_tt)


def time_at(y):
    return float(np.interp(y, _by, _tt))


def lamp_time(i):
    """second at which lamp i lights; the two lamps of a pair follow each other"""
    name, kind, x, y = LAMPS[i]
    lead = 0.35 if kind in ("sconce",) else 0.9
    t = time_at(y - lead)
    if name in ("f4", "f6"):
        t += 0.45
    return t


DOOR_OPEN = (26.9, 30.4)        # the door swings between these seconds


def door_angle(t):
    a, b = DOOR_OPEN
    u = min(max((t - a) / (b - a), 0), 1)
    return 112.0 * (u * u * u * (u * (u * 6 - 15) + 10))


T_CROSS = float(np.interp(DOOR_Y, cam_y(_tt), _tt))     # we go through the door


def camera(t):
    """x, y, z, pitch, yaw, roll, lens with the small unrest of a person who walks through water"""
    w = 0.55 + 0.45 * min(max((t - 3) / 3, 0), 1)
    sway = 0.018 * w * math.sin(2 * math.pi * 0.42 * t) + 0.01 * math.sin(2 * math.pi * 0.17 * t + 1)
    bob = 0.010 * w * math.sin(2 * math.pi * 0.84 * t + 0.6) + 0.006 * math.sin(2 * math.pi * 0.31 * t)
    roll = 0.35 * w * math.sin(2 * math.pi * 0.42 * t + 0.5)
    dp = 0.18 * math.sin(2 * math.pi * 0.23 * t + 2)
    dy = 0.25 * math.sin(2 * math.pi * 0.19 * t + 4)
    return (float(cam_x(t)) + sway, float(cam_y(t)), float(cam_z(t)) + bob, float(cam_pitch(t)) + dp,
            float(cam_yaw(t)) + dy, roll, float(cam_lens(t)))


def boat(t):
    """x, y, z, yaw, pitch, roll (degrees)"""
    e = 0.05
    vx = (float(boat_x(t + e)) - float(boat_x(t - e))) / (2 * e)
    vy = max((float(boat_y(t + e)) - float(boat_y(t - e))) / (2 * e), 0.15)
    yaw = -math.degrees(math.atan2(vx, vy)) * .5 + float(boat_turn(t))
    z = -0.012 + 0.008 * math.sin(2 * math.pi * 0.55 * t)
    return (float(boat_x(t)), float(boat_y(t)), z, yaw, 2.2 * math.sin(2 * math.pi * 0.48 * t + 1),
            4.0 * math.sin(2 * math.pi * 0.37 * t))


if __name__ == "__main__":
    for i, l in enumerate(LAMPS):
        print(l[0], l[1], round(lamp_time(i), 2))
    print("door", DOOR_OPEN, "through", round(T_CROSS, 2), "frames", FRAMES)
