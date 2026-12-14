"""
Deliverable A: Paint a 2048x1024 equirectangular hand-painted fantasy Earth texture
from Natural Earth 110m land polygons (public domain).

Output: assets/textures/painted-earth-2k.jpg (2048x1024, north up, lon -180 at left).

Usage:
    ~/.local/bin/blender -b --python assets/concepts/painted/make_earth_texture.py
"""

import bpy
import json
import math
import os
import urllib.request
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
OUT_PATH = os.path.join(REPO_ROOT, "assets", "textures", "painted-earth-2k.jpg")
GEOJSON_CACHE = "/tmp/ow_painted/ne_110m_land.geojson"
GEOJSON_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson"

W, H = 2048, 1024


def hex_srgb(h: str):
    h = h.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32) / 255.0


def ensure_geojson():
    os.makedirs(os.path.dirname(GEOJSON_CACHE), exist_ok=True)
    if not os.path.exists(GEOJSON_CACHE) or os.path.getsize(GEOJSON_CACHE) < 1000:
        urllib.request.urlretrieve(GEOJSON_URL, GEOJSON_CACHE)
    with open(GEOJSON_CACHE, "r", encoding="utf-8") as f:
        return json.load(f)


def rasterize_ring_even_odd(mask_xor: np.ndarray, ring_lonlat, w: int, h: int):
    """Exact scanline polygon fill (even-odd XOR) for one GeoJSON coordinate ring."""
    n = len(ring_lonlat)
    if n < 3:
        return
    pts = np.asarray(ring_lonlat, dtype=np.float64)
    xs = (pts[:, 0] + 180.0) * (w / 360.0)
    ys = (90.0 - pts[:, 1]) * (h / 180.0)

    y_min = max(0, int(math.floor(ys.min())))
    y_max = min(h - 1, int(math.ceil(ys.max())))
    if y_min > y_max:
        return

    x0 = xs[:-1]
    y0 = ys[:-1]
    x1 = xs[1:]
    y1 = ys[1:]
    # Close ring if not already closed
    if xs[0] != xs[-1] or ys[0] != ys[-1]:
        x0 = np.append(x0, xs[-1]); y0 = np.append(y0, ys[-1])
        x1 = np.append(x1, xs[0]);  y1 = np.append(y1, ys[0])

    # Ignore horizontal edges
    dy = y1 - y0
    valid = np.abs(dy) > 1e-12
    x0, y0, x1, y1, dy = x0[valid], y0[valid], x1[valid], y1[valid], dy[valid]
    if len(dy) == 0:
        return
    inv_dy = (x1 - x0) / dy
    ymin_e = np.minimum(y0, y1)
    ymax_e = np.maximum(y0, y1)

    for row in range(y_min, y_max + 1):
        yc = row + 0.5
        hit = (ymin_e <= yc) & (yc < ymax_e)
        if not np.any(hit):
            continue
        x_int = x0[hit] + (yc - y0[hit]) * inv_dy[hit]
        x_int.sort()
        for k in range(0, len(x_int) - 1, 2):
            c0 = max(0, int(math.ceil(x_int[k] - 0.5)))
            c1 = min(w, int(math.floor(x_int[k + 1] - 0.5)) + 1)
            if c0 < c1:
                mask_xor[row, c0:c1] ^= True


def build_land_mask(geojson_data) -> np.ndarray:
    mask = np.zeros((H, W), dtype=bool)
    for feat in geojson_data["features"]:
        geom = feat["geometry"]
        gtype = geom["type"]
        coords = geom["coordinates"]
        if gtype == "Polygon":
            polys = [coords]
        elif gtype == "MultiPolygon":
            polys = coords
        else:
            continue
        for poly in polys:
            # Fill outer ring & XOR holes cleanly
            for ring in poly:
                rasterize_ring_even_odd(mask, ring, W, H)
    return mask.astype(np.float32)


def box_blur_wrap_x(img: np.ndarray, radius: int, passes: int = 3) -> np.ndarray:
    """Fast separable Gaussian-approx blur wrapping horizontally (longitude seamless!)."""
    out = img.astype(np.float32).copy()
    k = 2 * radius + 1
    for _ in range(passes):
        # Horizontal wrap-around blur
        pad_x = np.concatenate([out[:, -radius:], out, out[:, :radius]], axis=1)
        cs_x = np.cumsum(np.pad(pad_x, ((0, 0), (1, 0)), mode='constant'), axis=1)
        out = (cs_x[:, k:] - cs_x[:, :-k]) / float(k)
        # Vertical edge-clamped blur
        pad_y = np.pad(out, ((radius, radius), (0, 0)), mode='edge')
        cs_y = np.cumsum(np.pad(pad_y, ((1, 0), (0, 0)), mode='constant'), axis=0)
        out = (cs_y[k:, :] - cs_y[:-k, :]) / float(k)
    return out


def periodic_noise_2d(u: np.ndarray, v: np.ndarray, px: int, py: int, seed: int = 0) -> np.ndarray:
    """Smooth value noise strictly periodic in X (longitude) and smooth in Y."""
    x = u * px
    y = v * py
    xf = np.floor(x)
    yf = np.floor(y)
    tx = x - xf
    ty = y - yf
    tx = tx * tx * (3.0 - 2.0 * tx)
    ty = ty * ty * (3.0 - 2.0 * ty)

    x0 = np.mod(xf.astype(np.int64), px).astype(np.uint32)
    x1 = np.mod(x0 + np.uint32(1), np.uint32(px))
    y0 = np.clip(yf.astype(np.int64), 0, py + 4).astype(np.uint32)
    y1 = y0 + np.uint32(1)

    def h2(ix, iy):
        s_u32 = np.uint32((seed * 1274126177) & 0xFFFFFFFF)
        with np.errstate(over='ignore'):
            h = ix * np.uint32(374761393) + iy * np.uint32(668265263) + s_u32
            h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
            h = h ^ (h >> np.uint32(16))
        return (h & np.uint32(0x00FFFFFF)).astype(np.float32) * np.float32(1.0 / 16777216.0)

    c00 = h2(x0, y0)
    c10 = h2(x1, y0)
    c01 = h2(x0, y1)
    c11 = h2(x1, y1)
    return (c00 + (c10 - c00) * tx) * (1.0 - ty) + (c01 + (c11 - c01) * tx) * ty


def fbm_2d(u, v, px, py, octaves=4, seed=0):
    acc = np.zeros_like(u, dtype=np.float32)
    amp = np.float32(0.5)
    norm = np.float32(0.0)
    mul = 1
    for o in range(octaves):
        acc += amp * periodic_noise_2d(u, v, px * mul, py * mul, seed=seed + o * 37)
        norm += amp
        amp *= np.float32(0.5)
        mul *= 2
    return acc / norm


def lerp_col(a, b, t):
    return a[None, None, :] * (1.0 - t[:, :, None]) + b[None, None, :] * t[:, :, None]


def main():
    print("Loading Natural Earth 110m land polygons...")
    geo = ensure_geojson()
    land_raw = build_land_mask(geo)

    # Anti-aliased soft painted coastline mask (slight hand-painted brush irregularity along shore)
    u = np.linspace(0.0, 1.0, W, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, H, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)
    lat = (0.5 - vv) * np.float32(180.0)     # +90 north at top, -90 south at bottom
    lon = (uu - 0.5) * np.float32(360.0)     # -180 at left, +180 at right
    abs_lat = np.abs(lat)

    # Multi-scale painterly brushstroke noise (stretched horizontally like gouache/watercolor strokes!)
    n_broad = fbm_2d(uu, vv, 10, 5, octaves=4, seed=11)
    n_biome = fbm_2d(uu, vv, 18, 9, octaves=4, seed=29)
    # Stretched diagonal/horizontal brush strokes for hand-painted texture feel
    u_rot = np.mod(uu + vv * np.float32(0.18), np.float32(1.0))
    n_brush_h = fbm_2d(u_rot, vv, 48, 96, octaves=3, seed=71)
    n_brush_fine = fbm_2d(uu, vv, 160, 80, octaves=2, seed=107)
    n_paper = periodic_noise_2d(uu, vv, 512, 256, seed=211)

    # Soften land silhouette slightly + add gentle brush wobble
    land_aa = box_blur_wrap_x(land_raw, radius=2, passes=2)
    land_mask = np.clip((land_aa - 0.38 + (n_brush_h - 0.5) * 0.14) * 3.8, 0.0, 1.0)

    # Coastal shallows & open-ocean depth glow
    coast_wide = box_blur_wrap_x(land_raw, radius=32, passes=3)
    coast_near = box_blur_wrap_x(land_raw, radius=9, passes=3)
    coast_foam = np.clip(coast_near * (1.0 - land_mask) * 3.4, 0.0, 1.0)

    # Exact palette colors (sRGB)
    c_ocean = hex_srgb("#3E8FA3")
    c_ocean_deep = hex_srgb("#2F6F8F")
    c_ocean_coast = hex_srgb("#6FB3BF")
    c_ocean_foam = hex_srgb("#D6EEF0")
    c_meadow = hex_srgb("#8DBF6A")
    c_forest = hex_srgb("#3E6B48")
    c_sand = hex_srgb("#E8D5AE")
    c_sand_warm = hex_srgb("#DFC391")
    c_snow = hex_srgb("#EDF5F8")
    c_snow_shade = hex_srgb("#C9E2EE")
    c_ink = hex_srgb("#3B2F2A")

    # --- 1. PAINTED OCEAN ---
    # Deep ocean basins far from shore -> base #3E8FA3 -> luminous coastal shallows #6FB3BF
    deep_f = np.clip(1.0 - coast_wide * 2.8, 0.0, 1.0) * (0.45 + 0.55 * n_broad)
    ocean_col = lerp_col(c_ocean, c_ocean_deep, deep_f * np.float32(0.75))

    shallow_f = np.clip((coast_wide * 1.35 + coast_near * 0.85) * (0.80 + 0.35 * n_brush_h), 0.0, 1.0)
    ocean_col = lerp_col(ocean_col, c_ocean_coast, np.power(shallow_f, np.float32(0.75)))

    # Soft painted watercolor current strokes across ocean
    wave_stroke = (n_brush_h - np.float32(0.5)) * np.float32(0.11) + (n_brush_fine - np.float32(0.5)) * np.float32(0.05)
    ocean_col = np.clip(ocean_col + wave_stroke[:, :, None] * np.array([0.7, 0.95, 1.0], dtype=np.float32), 0.0, 1.0)

    # Delicate pale coastal ripple right beside the shoreline
    shore_ring = np.exp(-((coast_near - np.float32(0.32)) / np.float32(0.13)) ** 2) * (1.0 - land_mask) * np.float32(0.42)
    ocean_col = lerp_col(ocean_col, c_ocean_foam, shore_ring)

    # --- 2. PAINTED LAND ---
    # Start with sunlit meadow #8DBF6A + subtle warm gouache mottling
    land_col = lerp_col(c_meadow, c_meadow * np.float32(1.09), np.clip((n_broad - 0.35) * 1.5, 0.0, 1.0))

    # Rich Forest (#3E6B48) patches: equatorial rainforests + temperate/boreal forest belts
    equat_band = np.exp(-(abs_lat / np.float32(13.0)) ** 2)
    temp_band = np.exp(-((abs_lat - np.float32(52.0)) / np.float32(15.0)) ** 2)
    forest_prob = np.clip(equat_band * 0.85 + temp_band * 0.78 + 0.18, 0.0, 1.0)
    forest_f = np.clip((n_biome * 0.72 + n_broad * 0.28 + forest_prob * 0.55 - 0.72) * 3.0, 0.0, 1.0)
    # Soft brushy edge breakup on forest patches
    forest_f = np.clip(forest_f + (n_brush_h - 0.5) * 0.26 * (forest_f * (1.0 - forest_f) * 4.0), 0.0, 1.0)
    land_col = lerp_col(land_col, c_forest, forest_f * np.float32(0.92))

    # Warm Sand (#E8D5AE) in dry desert belts (~15-30 deg latitude) with organic painted edge wobble
    lat_wob = lat + (n_broad - np.float32(0.5)) * np.float32(18.0) + (n_biome - np.float32(0.5)) * np.float32(10.0)
    dry_belt_n = np.exp(-((lat_wob - np.float32(23.5)) / np.float32(9.5)) ** 2)
    dry_belt_s = np.exp(-((lat_wob + np.float32(23.5)) / np.float32(8.5)) ** 2)
    sahara_boost = np.exp(-(((lon - np.float32(22.0)) / np.float32(46.0)) ** 2)) * np.exp(-(((lat_wob - np.float32(23.5)) / np.float32(11.5)) ** 2))
    aus_boost = np.exp(-(((lon - np.float32(134.0)) / np.float32(20.0)) ** 2)) * np.exp(-(((lat_wob + np.float32(24.0)) / np.float32(9.5)) ** 2))
    dry_env = np.clip(dry_belt_n * 0.65 + dry_belt_s * 0.58 + sahara_boost * 0.72 + aus_boost * 0.65, 0.0, 1.0)
    sand_f = np.clip((dry_env * 0.95 + (n_biome - 0.48) * 0.50 - 0.34) * 2.9, 0.0, 1.0)
    sand_col = lerp_col(c_sand, c_sand_warm, n_biome)
    land_col = lerp_col(land_col, sand_col, sand_f * np.float32(0.94))

    # Subtle coastal inland shading & hand-painted brush strokes on land
    land_stroke = (n_brush_h - np.float32(0.5)) * np.float32(0.11) + (n_brush_fine - np.float32(0.5)) * np.float32(0.055)
    land_col = np.clip(land_col + land_stroke[:, :, None] * np.array([1.0, 0.96, 0.85], dtype=np.float32), 0.0, 1.0)

    # --- 3. POLAR SNOW & ICE (white-blue snow at poles, hand-painted wavy transition) ---
    polar_edge = np.float32(68.0) + (n_broad - np.float32(0.5)) * np.float32(11.0) + (n_brush_h - np.float32(0.5)) * np.float32(4.0)
    # South pole Antarctica is snowy further north (~63 deg)
    south_edge = np.float32(63.0) + (n_broad - np.float32(0.5)) * np.float32(7.0)
    snow_n = np.clip((lat - polar_edge) / np.float32(7.5), 0.0, 1.0)
    snow_s = np.clip((-lat - south_edge) / np.float32(6.5), 0.0, 1.0)
    snow_land = np.clip(np.maximum(snow_n, snow_s), 0.0, 1.0)
    # Polar sea-ice cap far above 79N / 76S
    snow_sea = np.clip(np.maximum((lat - 80.5) / 4.5, (-lat - 75.5) / 5.0), 0.0, 1.0)

    snow_col = lerp_col(c_snow_shade, c_snow, np.clip(0.35 + 0.65 * n_brush_h, 0.0, 1.0))
    land_col = lerp_col(land_col, snow_col, snow_land)
    ocean_col = lerp_col(ocean_col, snow_col, snow_sea * np.float32(0.85))

    # --- 4. COMPOSITE LAND + OCEAN + SUBTLE ILLUSTRATED SHORELINE INK EDGE ---
    final_rgb = ocean_col * (1.0 - land_mask[:, :, None]) + land_col * land_mask[:, :, None]

    # Delicate storybook ink-tinted shoreline accent where land meets ocean
    coast_edge = np.clip(land_mask * (1.0 - land_mask) * 4.0, 0.0, 1.0)
    final_rgb = lerp_col(final_rgb, c_ink, coast_edge * np.float32(0.28))

    # Subtle watercolor paper grain across entire map (painterly-style tenet #2)
    paper_delta = (n_paper - np.float32(0.5)) * np.float32(0.032)
    final_rgb = np.clip(final_rgb + paper_delta[:, :, None], 0.0, 1.0)

    # Save 2048x1024 JPEG via Blender image writer (top-down -> Blender bottom-up so North is UP!)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rgba_out = np.ones((H, W, 4), dtype=np.float32)
    rgba_out[:, :, :3] = final_rgb[::-1, :, :]

    img = bpy.data.images.new("PaintedEarth2K", width=W, height=H, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.ascontiguousarray(rgba_out).ravel())

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    bpy.context.scene.render.image_settings.quality = 90
    img.filepath_raw = OUT_PATH
    img.file_format = 'JPEG'
    img.save()
    bpy.data.images.remove(img)
    print(f"Saved {OUT_PATH} ({W}x{H}, {os.path.getsize(OUT_PATH)//1024} KB)")


if __name__ == "__main__":
    main()
