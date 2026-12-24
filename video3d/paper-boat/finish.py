"""Turns the rendered frames and the soundtrack into the film.

  python finish.py <frames folder> <sound.wav> <film.mp4> [--font serif.ttf] [--frames 0:984]

For each frame: film look (grade.py), a calm-down of the last render noise (a small average with the two frames before and
after, only where nothing moves), Full HD, a little film grain, the title, and the fade to black.
"""
import argparse
import os
import subprocess
from multiprocessing import get_context
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

import grade
import story as S

ap = argparse.ArgumentParser()
ap.add_argument("frames")
ap.add_argument("sound")
ap.add_argument("film")
ap.add_argument("--font", default="")
ap.add_argument("--range", default=f"0:{S.FRAMES}")
ap.add_argument("--workers", type=int, default=4)
W, H = 1920, 1080
TITLE, LINE = "The Lamps She Left On", "one world, one dream"
T_IN, T_OUT = 37.3, 40.0


@lru_cache(maxsize=6)
def look(path, f):
    return grade.grade(grade.read_exr(path), f / S.FPS, grain=False).astype(np.float32)


@lru_cache(maxsize=1)
def title(font):
    """white letters with a soft shadow, drawn once"""
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    f1, f2 = ImageFont.truetype(font, 92), ImageFont.truetype(font, 50)
    d.text((W / 2, H * .170), TITLE, font=f1, fill=255, anchor="mm")
    x = W / 2 - sum(d.textlength(c, font=f2) + 7 for c in LINE) / 2
    for c in LINE:
        d.text((x, H * .258), c, font=f2, fill=255, anchor="lm")
        x += d.textlength(c, font=f2) + 7
    sh = np.asarray(m.filter(ImageFilter.GaussianBlur(14)), np.float32)[..., None] / 255
    return np.asarray(m, np.float32)[..., None] / 255, np.clip(sh * 1.9, 0, 1)


def one(job):
    f, folder, font = job
    p = lambda k: os.path.join(folder, f"f{k:04d}.exr")
    a = look(p(f), f)
    acc, wsum = a.copy(), np.ones(a.shape[:2] + (1,), np.float32)
    for k in (-2, -1, 1, 2):
        if 0 <= f + k < S.FRAMES and os.path.exists(p(f + k)):
            b = look(p(f + k), f + k)
            d = ndimage.uniform_filter(np.abs(a - b).max(-1), 5)
            w = np.clip(1 - d / .022, 0, 1)[..., None]
            acc += b * w
            wsum += w
    a = acc / wsum
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).resize((W, H), Image.LANCZOS)
    im = im.filter(ImageFilter.UnsharpMask(1.4, 45, 2))
    a = np.asarray(im, np.float32) / 255
    t = f / S.FPS
    if t > T_IN and font:
        u = min((t - T_IN) / 1.3, 1)
        u = u * u * (3 - 2 * u)
        m, sh = title(font)
        a = a * (1 - .38 * u * sh)
        a = a * (1 - .95 * u * m) + np.array([1, .97, .90], np.float32) * .95 * u * m
    lum = a.mean(-1, keepdims=True)
    g = np.random.default_rng(f).standard_normal((H, W), np.float32)
    a = a + (ndimage.gaussian_filter(g, .9) * .022)[..., None] * (1 - .6 * lum)
    k = min(t / .9, 1) * min(max((S.DUR - 1 / S.FPS - t) / 1.0, 0), 1)
    return (np.clip(a * k, 0, 1) * 255 + .5).astype(np.uint8).tobytes()


if __name__ == "__main__":
    A = ap.parse_args()
    a, b = [int(x) for x in A.range.split(":")]
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(S.FPS), "-i", "-",
           "-ss", str(a / S.FPS), "-t", str((b - a) / S.FPS), "-i", A.sound, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
           "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-vf", "scale=out_color_matrix=bt709",
           "-c:a", "aac", "-b:a", "224k", "-movflags", "+faststart", "-shortest", A.film]
    ff = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    with ProcessPoolExecutor(A.workers, mp_context=get_context("spawn")) as ex:
        for raw in ex.map(one, [(f, A.frames, A.font) for f in range(a, b)], chunksize=12):
            ff.stdin.write(raw)
    ff.stdin.close()
    raise SystemExit(ff.wait())
