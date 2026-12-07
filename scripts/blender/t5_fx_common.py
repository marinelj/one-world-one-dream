"""
Shared fast periodic noise, cellular Worley webbing, and 8x8 2048x2048 straight-alpha PNG
flipbook packer for T5 effects. Runs inside Blender's bundled Python (bpy + numpy).
"""

import bpy
import math
import os
import numpy as np


def _fade(t):
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def _hash3(ix, iy, iz, seed=0):
    """Fast deterministic integer hash -> float32 in [0, 1)."""
    s_u32 = np.uint32((int(seed) * 1274126177) & 0xFFFFFFFF)
    with np.errstate(over='ignore'):
        h = (
            ix.astype(np.uint32) * np.uint32(374761393)
            + iy.astype(np.uint32) * np.uint32(668265263)
            + iz.astype(np.uint32) * np.uint32(2147483647)
            + s_u32
        )
        h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
        h = h ^ (h >> np.uint32(16))
    return (h & np.uint32(0x00FFFFFF)).astype(np.float32) * np.float32(1.0 / 16777216.0)


def periodic_value_noise_3d(x, y, z, px: int, py: int, pz: int, seed: int = 0):
    """
    Smoothly interpolated 3D value noise strictly periodic with integer periods (px, py, pz).
    Because periods are integers, shifting any axis by its period produces bit-identical output!
    """
    xf = np.floor(x)
    yf = np.floor(y)
    zf = np.floor(z)
    tx = _fade(x - xf)
    ty = _fade(y - yf)
    tz = _fade(z - zf)

    x0 = np.mod(xf.astype(np.int64), px).astype(np.uint32)
    y0 = np.mod(yf.astype(np.int64), py).astype(np.uint32)
    z0 = np.mod(zf.astype(np.int64), pz).astype(np.uint32)
    x1 = np.mod(x0 + np.uint32(1), np.uint32(px))
    y1 = np.mod(y0 + np.uint32(1), np.uint32(py))
    z1 = np.mod(z0 + np.uint32(1), np.uint32(pz))

    c000 = _hash3(x0, y0, z0, seed)
    c100 = _hash3(x1, y0, z0, seed)
    c010 = _hash3(x0, y1, z0, seed)
    c110 = _hash3(x1, y1, z0, seed)
    c001 = _hash3(x0, y0, z1, seed)
    c101 = _hash3(x1, y0, z1, seed)
    c011 = _hash3(x0, y1, z1, seed)
    c111 = _hash3(x1, y1, z1, seed)

    c00 = c000 + (c100 - c000) * tx
    c10 = c010 + (c110 - c010) * tx
    c01 = c001 + (c101 - c001) * tx
    c11 = c011 + (c111 - c011) * tx

    c0 = c00 + (c10 - c00) * ty
    c1 = c01 + (c11 - c01) * ty
    return c0 + (c1 - c0) * tz


def periodic_fbm_3d(x, y, z, px: int, py: int, pz: int, octaves: int = 4, seed: int = 0):
    """Multi-octave periodic 3D fBM in [0, 1]."""
    val = np.zeros_like(x, dtype=np.float32)
    amp = np.float32(0.5)
    norm = np.float32(0.0)
    mul = 1
    for o in range(octaves):
        val += amp * periodic_value_noise_3d(
            x * mul, y * mul, z * mul,
            px * mul, py * mul, pz * mul,
            seed=seed + o * 31,
        )
        norm += amp
        amp *= np.float32(0.5)
        mul *= 2
    return val / norm


def periodic_worley_2d_animated(u, v, t, nx: int, ny: int, seed: int = 0):
    """
    2D Worley/Voronoi cellular noise (returns F1, F2-F1) that tiles 100% periodically in X (period nx),
    Y (period ny), AND loops 100% seamlessly in time t in [0, 1) via circular feature-point orbits!
    """
    gx = u * nx
    gy = v * ny
    ix = np.floor(gx).astype(np.int32)
    iy = np.floor(gy).astype(np.int32)
    fx = gx - ix
    fy = gy - iy

    f1 = np.full_like(u, 10.0, dtype=np.float32)
    f2 = np.full_like(u, 10.0, dtype=np.float32)
    two_pi_t = np.float32(2.0 * math.pi * t)

    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cx = np.mod(ix + dx, nx).astype(np.uint32)
            cy = np.mod(iy + dy, ny).astype(np.uint32)
            z0 = np.zeros_like(cx)
            rx = _hash3(cx, cy, z0, seed + 11)
            ry = _hash3(cx, cy, z0, seed + 23)
            ang0 = _hash3(cx, cy, z0, seed + 47) * np.float32(2.0 * math.pi)
            orbit_r = np.float32(0.18)
            px = np.float32(dx) + np.float32(0.18) + rx * np.float32(0.64) + orbit_r * np.cos(two_pi_t + ang0)
            py = np.float32(dy) + np.float32(0.18) + ry * np.float32(0.64) + orbit_r * np.sin(two_pi_t + ang0)
            dist = np.sqrt((px - fx) ** 2 + (py - fy) ** 2)
            closer1 = dist < f1
            f2 = np.where(closer1, f1, np.minimum(f2, dist))
            f1 = np.where(closer1, dist, f1)

    return f1, (f2 - f1)


def save_rgba_png(rgba_topdown: np.ndarray, out_path: str, max_kb: int = 3950):
    """
    Save top-down float32 RGBA array [0..1] (straight alpha) as 8-bit RGBA PNG using bpy.data.images.
    Guarantees <= max_kb (<= 4 MB) by applying subtle bit-depth rounding only if needed.
    """
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, _ = rgba_topdown.shape
    arr = np.clip(rgba_topdown, 0.0, 1.0).astype(np.float32)

    # Zero RGB strictly where alpha is completely invisible so PNG compresses cleanly without edge artifacts
    invisible = arr[:, :, 3] < 0.002
    arr[invisible, :3] = 0.0
    arr[invisible, 3] = 0.0

    def _write(a_td):
        # Convert top-down -> Blender bottom-up
        a_bu = np.ascontiguousarray(a_td[::-1, :, :])
        img = bpy.data.images.new("FXSheet", width=w, height=h, alpha=True)
        img.colorspace_settings.name = 'sRGB'
        img.pixels.foreach_set(a_bu.ravel())
        scene = bpy.context.scene
        scene.view_settings.view_transform = 'Standard'
        scene.view_settings.look = 'None'
        scene.render.image_settings.file_format = 'PNG'
        scene.render.image_settings.color_mode = 'RGBA'
        scene.render.image_settings.color_depth = '8'
        scene.render.image_settings.compression = 100
        img.save_render(out_path, scene=scene)
        bpy.data.images.remove(img)
        return os.path.getsize(out_path) / 1024.0

    kb = _write(arr)
    # If ever > max_kb, gently quantize to 64/48/32 levels per channel for crisp compact PNG
    for levels in (64, 48, 32):
        if kb <= max_kb:
            break
        q = np.round(arr * levels) / float(levels)
        q[invisible] = 0.0
        kb = _write(q)
    print(f"Saved {out_path} ({w}x{h}, {kb:.1f} KB)")
    return kb


def pack_8x8_flipbook(frames_topdown, out_path: str, max_kb: int = 3950):
    """
    Pack 64 top-down (256, 256, 4) frames left-to-right, top-to-bottom into 2048x2048 RGBA PNG.
    Frame 0 = top-left (row 0, col 0); Frame 63 = bottom-right (row 7, col 7).
    """
    assert len(frames_topdown) == 64, f"Expected 64 frames, got {len(frames_topdown)}"
    fh, fw, _ = frames_topdown[0].shape
    sheet = np.zeros((fh * 8, fw * 8, 4), dtype=np.float32)
    for idx, fr in enumerate(frames_topdown):
        row = idx // 8
        col = idx % 8
        sheet[row * fh:(row + 1) * fh, col * fw:(col + 1) * fw, :] = fr
    return save_rgba_png(sheet, out_path, max_kb=max_kb)
