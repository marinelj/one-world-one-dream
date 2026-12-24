"""From linear EXR to a finished picture: exposure, bloom, AgX film look, colour, vignette, grain."""
import glob
import importlib.util
import os
import numpy as np
import OpenEXR
import PyOpenColorIO as OCIO
from scipy import ndimage

import story as S

# Blender's own colour rules, read without starting Blender (its threads do not survive a worker process)
_dir = importlib.util.find_spec("bpy").submodule_search_locations[0]
_cfg = OCIO.Config.CreateFromFile(glob.glob(os.path.join(_dir, "*", "datafiles", "colormanagement", "config.ocio"))[0])
_lt = OCIO.LookTransform(src="Linear Rec.709", dst="AgX Base sRGB", looks="AgX - Medium High Contrast")
try:
    _cpu = _cfg.getProcessor(_lt).getDefaultCPUProcessor()
except Exception:
    _cpu = _cfg.getProcessor("Linear Rec.709", "AgX Base sRGB").getDefaultCPUProcessor()

# the eye gets used to the light: stops of exposure over the film
_t = np.linspace(0, S.DUR, 2000)
_EV = np.interp(_t, [0, 4, 9, 13, 17, 27, 30, S.T_CROSS, S.T_CROSS + 1.6, 41], [1.9, 1.6, 1.35, 1.55, 1.75, 1.7, 1.25, .75, .15, .0])
_EV = ndimage.gaussian_filter1d(_EV, 25, mode="nearest")


def exposure(t):
    return 2.0 ** float(np.interp(t, _t, _EV))


def read_exr(path):
    with OpenEXR.File(path) as f:
        ch = f.channels()
        a = ch["RGB"].pixels if "RGB" in ch else np.stack([ch[c].pixels for c in "RGB"], -1)
    return np.asarray(a[..., :3], np.float32)


def _half(a):
    h, w = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
    a = a[:h, :w]
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) * .25


def bloom(a):
    """light spills into the lens and the damp air; made at quarter size"""
    q = _half(_half(np.minimum(a, 24)))
    k = a.shape[1] / 1280
    out = np.zeros_like(q)
    for s, g in ((2.2, .055), (7, .040), (24, .030)):
        out += g * np.stack([ndimage.gaussian_filter(q[..., c], s * k, truncate=3) for c in range(3)], -1)
    zy, zx = a.shape[0] / out.shape[0], a.shape[1] / out.shape[1]
    return np.stack([ndimage.zoom(out[..., c], (zy, zx), order=1) for c in range(3)], -1)


_cache = {}


def grade(a, t, grain=True, frame=0):
    h, w = a.shape[:2]
    a = np.nan_to_num(a, posinf=50) * exposure(t)
    a = a * .90 + bloom(a)
    if (h, w) not in _cache:
        yy, xx = np.mgrid[0:h, 0:w]
        r = np.hypot((xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2) * .8)
        _cache[(h, w)] = (1 - .30 * np.clip(r - .35, 0, 1) ** 1.6)[..., None].astype(np.float32)
    a = (a * _cache[(h, w)]).astype(np.float32)
    a = np.ascontiguousarray(a)
    _cpu.applyRGB(a)
    lum = a @ np.array([.2126, .7152, .0722], np.float32)
    a = lum[..., None] + (a - lum[..., None]) * 1.16
    if grain:
        g = np.random.default_rng(frame).standard_normal((h // 1, w // 1), np.float32)
        g = ndimage.gaussian_filter(g, .6)
        a += (g * .020 * (1 - .55 * lum))[..., None]
    return np.clip(a, 0, 1)


if __name__ == "__main__":                       # python grade.py out.jpg a.exr b.exr ... : one contact sheet
    import sys
    from PIL import Image
    ims = []
    for p in sys.argv[2:]:
        f = int(os.path.basename(p)[1:5])
        ims.append(Image.fromarray((grade(read_exr(p), f / S.FPS, frame=f) * 255 + .5).astype(np.uint8)))
    W, H = ims[0].size
    cols = 1 if len(ims) == 1 else 2 if len(ims) <= 6 else 4
    sheet = Image.new("RGB", (cols * W, -(-len(ims) // cols) * H))
    for i, im in enumerate(ims):
        sheet.paste(im, (i % cols * W, i // cols * H))
    sheet.save(sys.argv[1], quality=92)
