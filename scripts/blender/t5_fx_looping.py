"""
Generate the 3 seamlessly looping T5 flipbooks (8x8, 2048x2048 RGBA straight alpha):
  - assets/fx/fire_8x8.png       (roaring campfire flames: white-hot base, sharp licking orange tips, dark top smoke, loopable)
  - assets/fx/smoke_8x8.png      (billowy self-shadowed rising grey smoke puffs, slow, loopable)
  - assets/fx/water_foam_8x8.png (top-down white sea-foam lace & bubbles on dark water, loopable, tileable left-right)

Usage:
    blender -b --python scripts/blender/t5_fx_looping.py
"""

import bpy
import math
import os
import sys
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
FX_DIR = os.path.join(REPO_ROOT, "assets", "fx")

if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from t5_fx_common import (
    pack_8x8_flipbook,
    periodic_fbm_3d,
    periodic_value_noise_3d,
    periodic_worley_2d_animated,
)

RES = 256


def generate_fire():
    """
    High-detail 3D volumetric raymarched campfire flames with crisp licking turbulent tongues,
    blazing white-yellow hot core, vivid fiery orange-red outer tips, rising ember sparks,
    and thin dark smoke tendrils curling off the very top edge. 100% seamless 64-frame loop.
    """
    print("--- Generating fire_8x8.png (64 frames, turbulent 3D volumetric campfire) ---")
    u = np.linspace(-1.0, 1.0, RES, dtype=np.float32)
    v_up = np.linspace(1.0, 0.0, RES, dtype=np.float32)
    xx, yy = np.meshgrid(u, v_up)

    n_z = 16
    z_slices = np.linspace(-0.68, 0.68, n_z, dtype=np.float32)
    dz = np.float32(1.36 / n_z)

    # 5 overlapping campfire flame jets for organic wide roaring campfire base (not a single candle)
    jets = [
        ( 0.00,  0.00, 0.42, 0.78, 0.0),
        (-0.26,  0.08, 0.28, 0.62, 1.4),
        ( 0.25, -0.06, 0.29, 0.65, 2.8),
        (-0.12, -0.14, 0.26, 0.70, 4.1),
        ( 0.13,  0.14, 0.25, 0.68, 5.2),
    ]

    # Periodic rising glowing ember sparks (x0, y0, z0, amp_x, phase, rad)
    rng = np.random.RandomState(4242)
    n_sparks = 18
    sp_x0 = rng.uniform(-0.34, 0.34, n_sparks).astype(np.float32)
    sp_y0 = rng.uniform(0.0, 1.0, n_sparks).astype(np.float32)
    sp_ax = rng.uniform(0.05, 0.15, n_sparks).astype(np.float32)
    sp_ph = rng.uniform(0.0, 6.28, n_sparks).astype(np.float32)
    sp_r = rng.uniform(0.009, 0.017, n_sparks).astype(np.float32)

    # Smooth organic bottom & frame border safety fade (rounded base, zero flat cut!)
    edge_x = np.clip((0.96 - np.abs(xx)) / 0.14, 0.0, 1.0)
    edge_top = np.clip((0.97 - yy) / 0.12, 0.0, 1.0)
    # Curved bowl bottom so campfire base rounds naturally instead of a flat bar
    bowl_bot = np.clip((yy - (0.04 + 0.10 * (xx ** 2))) / 0.10, 0.0, 1.0)
    edge_mask = (edge_x * edge_top * bowl_bot).astype(np.float32)

    frames = []
    for fi in range(64):
        t = fi / 64.0
        two_pi_t = np.float32(2.0 * math.pi * t)

        acc_rgb = np.zeros((RES, RES, 3), dtype=np.float32)
        acc_a = np.zeros((RES, RES), dtype=np.float32)

        # Strictly periodic integer upward scroll periods!
        scroll_a = np.float32(6.0 * t)   # matches py=6
        scroll_b = np.float32(12.0 * t)  # matches py=12

        for z_val in z_slices:
            zz = np.full_like(xx, z_val)

            # Strong 2-stage curl-like domain warp -> sharp dramatic flame twists & dancing tongues!
            wx1 = periodic_fbm_3d(xx * 2.5 + 3.0, yy * 3.0 - scroll_a, zz * 2.5 + 3.0, 8, 6, 8, octaves=2, seed=111) - 0.5
            wz1 = periodic_fbm_3d(xx * 2.5 + 7.0, yy * 3.0 - scroll_a, zz * 2.5 + 1.0, 8, 6, 8, octaves=2, seed=137) - 0.5
            wy1 = periodic_value_noise_3d(xx * 3.0 + 1.2, yy * 6.0 - scroll_b, zz * 3.0 + 4.4, 8, 12, 8, seed=173) - 0.5

            w_amp = np.float32(0.58) * (yy ** np.float32(0.85))
            px = xx + wx1 * w_amp
            pz = zz + wz1 * w_amp
            py_w = yy + wy1 * np.float32(0.14) * yy

            # High-contrast 4-octave periodic flame turbulence + sharp ridged licks
            n_fbm = periodic_fbm_3d(px * 3.6 + 5.0, py_w * 3.0 - scroll_a, pz * 3.6 + 5.0, 12, 6, 12, octaves=4, seed=211)
            n_fast = periodic_fbm_3d(px * 6.5 + 2.0, py_w * 6.0 - scroll_b, pz * 6.5 + 2.0, 16, 12, 16, octaves=2, seed=263)
            # Ridge term carves sharp wispy tongues & detached flame licks
            ridge = np.float32(1.0) - np.abs(n_fast * np.float32(2.0) - np.float32(1.0))
            turb = n_fbm * np.float32(0.68) + (ridge ** np.float32(1.5)) * np.float32(0.32)

            # Combine the 5 dancing campfire jets
            env = np.zeros_like(xx)
            for (jx, jz, r0, h0, ph) in jets:
                h_dyn = np.float32(h0 * (0.92 + 0.12 * math.sin(float(two_pi_t) * 2.0 + ph)))
                y_rel = np.clip((yy - 0.04) / h_dyn, 0.0, 1.4)
                r_cur = np.float32(r0) * np.power(np.clip(1.0 - y_rel * 0.92, 0.02, 1.0), np.float32(0.78))
                # Round bottom pinch
                r_cur *= np.clip((yy - 0.02) / 0.14, 0.45, 1.0)
                d_r = np.sqrt((px - np.float32(jx)) ** 2 + (pz - np.float32(jz)) ** 2)
                pl = np.clip(1.0 - d_r / np.maximum(r_cur, np.float32(0.03)), 0.0, 1.0)
                pl *= np.clip(1.0 - np.maximum(0.0, y_rel - 0.48) / 0.56, 0.0, 1.0)
                env = np.maximum(env, pl)

            # Carve deeply into envelope so individual flickering tongues separate crisply!
            carved = env * np.float32(1.48) - (np.float32(1.0) - turb) * np.float32(1.05) * (np.float32(0.35) + np.float32(0.85) * yy)
            flame_dens = np.clip((carved - np.float32(0.06)) * np.float32(3.6), 0.0, 1.0) * edge_mask

            # Temperature: blazing white-hot core near base & inner tongues -> vivid orange outer tips
            temp = np.clip(carved * (np.float32(1.38) - np.float32(0.95) * (yy ** np.float32(0.85))), 0.0, 1.0)

            # Crisp blackbody campfire palette:
            # 0.00..0.34: deep fiery red-orange (0.92, 0.15, 0.01)
            # 0.34..0.68: vibrant golden-orange (1.00, 0.58, 0.05)
            # 0.68..1.00: blazing white-yellow hot core (1.00, 0.99, 0.88)
            s1 = np.clip(temp / 0.35, 0.0, 1.0)
            s2 = np.clip((temp - 0.30) / 0.36, 0.0, 1.0)
            s3 = np.clip((temp - 0.62) / 0.34, 0.0, 1.0)

            r_col = np.clip(0.88 + 0.12 * s1, 0.0, 1.0)
            g_col = np.clip(0.11 * s1 + 0.54 * (s2 ** 1.05) + 0.35 * (s3 ** 0.85), 0.0, 1.0)
            b_col = np.clip(0.01 * s1 + 0.05 * (s2 ** 1.4) + 0.86 * (s3 ** 1.25), 0.0, 1.0)

            # Thin dark charcoal smoke wisps curling off the very top tips (yy in 0.60..0.96)
            sm_y = np.clip((yy - 0.56) / 0.16, 0.0, 1.0) * np.clip((0.96 - yy) / 0.14, 0.0, 1.0)
            sm_r = np.clip(1.0 - np.sqrt(px * px + pz * pz) / (0.30 + 0.32 * yy), 0.0, 1.0)
            sm_d = np.clip((n_fbm - 0.44) * 2.8, 0.0, 1.0) * sm_y * sm_r * edge_mask
            sm_d *= np.clip(1.0 - flame_dens * 1.8, 0.0, 1.0) * np.float32(0.55)

            step_af = np.float32(1.0) - np.exp(-flame_dens * np.float32(5.2) * dz)
            step_as = np.float32(1.0) - np.exp(-sm_d * np.float32(2.8) * dz)
            step_a = np.clip(step_af + step_as * (1.0 - step_af), 0.0, 1.0)

            trans = np.float32(1.0) - acc_a
            sm_col = np.float32(0.13)
            acc_rgb[:, :, 0] += trans * (r_col * step_af + (sm_col + np.float32(0.08) * np.clip(1.0 - (yy - 0.58) * 3.0, 0.0, 1.0)) * step_as * (1.0 - step_af))
            acc_rgb[:, :, 1] += trans * (g_col * step_af + sm_col * step_as * (1.0 - step_af))
            acc_rgb[:, :, 2] += trans * (b_col * step_af + sm_col * step_as * (1.0 - step_af))
            acc_a += trans * step_a

        # Add tiny glowing periodic rising campfire ember sparks
        for si in range(n_sparks):
            life = (sp_y0[si] + t) % 1.0
            sy = 0.20 + life * 0.72
            sx = sp_x0[si] + sp_ax[si] * math.sin(2.0 * math.pi * life + sp_ph[si])
            fade_s = math.sin(life * math.pi) ** 0.7
            if fade_s < 0.15:
                continue
            d2 = (xx - np.float32(sx)) ** 2 + ((yy - np.float32(sy)) * np.float32(0.65)) ** 2
            sp_a = np.exp(-d2 / np.float32(sp_r[si] ** 2)) * np.float32(fade_s * 0.92)
            trans = np.float32(1.0) - acc_a
            acc_rgb[:, :, 0] += trans * np.float32(1.0) * sp_a
            acc_rgb[:, :, 1] += trans * np.float32(0.76) * sp_a
            acc_rgb[:, :, 2] += trans * np.float32(0.22) * sp_a
            acc_a = np.clip(acc_a + trans * sp_a, 0.0, 1.0)

        out = np.zeros((RES, RES, 4), dtype=np.float32)
        safe_a = np.maximum(acc_a, np.float32(1e-4))
        out[:, :, 0] = np.clip(acc_rgb[:, :, 0] / safe_a, 0.0, 1.0)
        out[:, :, 1] = np.clip(acc_rgb[:, :, 1] / safe_a, 0.0, 1.0)
        out[:, :, 2] = np.clip(acc_rgb[:, :, 2] / safe_a, 0.0, 1.0)
        out[:, :, 3] = np.clip(acc_a, 0.0, 1.0)
        frames.append(out)

    return pack_8x8_flipbook(frames, os.path.join(FX_DIR, "fire_8x8.png"))


def generate_smoke():
    """
    Billowy, cauliflower-like rising grey smoke puffs with deep curling eddies,
    crisp volumetric directional self-shadowing (sunlit silver-grey crests, deep cool undersides),
    slow calm rise, 100% seamless 64-frame loop.
    """
    print("--- Generating smoke_8x8.png (64 frames, billowy 3D rising smoke puffs) ---")
    u = np.linspace(-1.0, 1.0, RES, dtype=np.float32)
    v_up = np.linspace(1.0, 0.0, RES, dtype=np.float32)
    xx, yy = np.meshgrid(u, v_up)

    n_z = 16
    z_slices = np.linspace(-0.78, 0.78, n_z, dtype=np.float32)
    dz = np.float32(1.56 / n_z)

    edge_x = np.clip((0.95 - np.abs(xx)) / 0.16, 0.0, 1.0)
    edge_top = np.clip((0.96 - yy) / 0.16, 0.0, 1.0)
    edge_bot = np.clip((yy - 0.04) / 0.12, 0.0, 1.0)
    edge_mask = (edge_x * edge_top * edge_bot).astype(np.float32)

    # 9 distinct rising billowing smoke puffs circulating seamlessly along Y!
    # Each puff: (phase_y in [0..1), x_drift_amp, x_phase, z_off, base_r, max_r)
    rng = np.random.RandomState(5505)
    puffs = []
    for k in range(9):
        puffs.append((
            k / 9.0,
            rng.uniform(-0.24, 0.24),
            rng.uniform(0.0, 6.28),
            rng.uniform(-0.22, 0.22),
            rng.uniform(0.20, 0.28),
            rng.uniform(0.42, 0.56),
        ))

    # Upper-left sunlight direction for dramatic cloud-billow shading
    lx, ly, lz = np.float32(-0.56), np.float32(0.68), np.float32(-0.48)

    def eval_smoke_density(px, py, pz, t_val, scroll_y):
        # Accumulate smooth metaball-like billowy puff lobes rising from y=0.10 to y=0.92
        env = np.zeros_like(px)
        for (ph0, x_amp, x_ph, z0, r_b, r_m) in puffs:
            life = (ph0 + t_val) % 1.0  # 0 (birth at bottom) -> 1 (dissipates at top)
            cy = np.float32(0.08 + life * 0.84)
            cx = np.float32(x_amp * math.sin(life * math.pi * 1.4 + x_ph) * (0.3 + 0.7 * life))
            cz = np.float32(z0 * (0.4 + 0.6 * life))
            rad = np.float32(r_b + (r_m - r_b) * (life ** 0.72))
            # Fade in gently at birth, fade out smoothly near top dissipation
            life_fade = np.float32((math.sin(life * math.pi) ** 0.55) * (1.0 - 0.45 * (life ** 2.0)))
            d = np.sqrt((px - cx) ** 2 + ((py - cy) * np.float32(1.08)) ** 2 + (pz - cz) ** 2)
            lobe = np.clip(1.0 - (d / rad) ** 2, 0.0, 1.0) * life_fade
            env = np.maximum(env, lobe)

        # Deep 4-octave periodic cauliflower cloud turbulence (integer py=4, scrolled by 4*t!)
        n_billow = periodic_fbm_3d(
            px * 3.0 + 4.0, py * 4.0 - scroll_y, pz * 3.0 + 4.0,
            px=12, py=4, pz=12, octaves=4, seed=577,
        )
        # Billowy cumulus ridge inversion -> crisp rounded cloud puffs with dark clefts!
        billow = np.float32(1.0) - np.abs(n_billow * np.float32(2.0) - np.float32(1.0))
        cloud = n_billow * np.float32(0.55) + billow * np.float32(0.45)

        # Strongly erode smooth sphere edges with billow noise so EVERY puff looks authentically smoky!
        d_out = np.clip((env * np.float32(1.45) - (np.float32(1.0) - cloud) * np.float32(0.92)) * np.float32(2.4), 0.0, 1.0)
        return d_out

    frames = []
    for fi in range(64):
        t = fi / 64.0
        scroll_y = np.float32(4.0 * t)  # 1 exact period of py=4 -> bit-exact seamless loop!

        acc_rgb = np.zeros((RES, RES, 3), dtype=np.float32)
        acc_a = np.zeros((RES, RES), dtype=np.float32)

        for z_val in z_slices:
            zz = np.full_like(xx, z_val)
            dens = eval_smoke_density(xx, yy, zz, t, scroll_y) * edge_mask

            # 3-step shadow march toward sun for crisp silver-lit tops & deep grey crevices!
            occ = np.zeros_like(dens)
            for s_dist in (0.10, 0.22, 0.38):
                occ += eval_smoke_density(
                    xx + lx * s_dist,
                    np.clip(yy + ly * s_dist, 0.0, 1.0),
                    zz + lz * s_dist,
                    t,
                    scroll_y,
                )
            lit = np.exp(-occ * np.float32(1.45))
            # High-contrast natural grey smoke shading
            shade_r = np.float32(0.24) + np.float32(0.66) * lit
            shade_g = np.float32(0.25) + np.float32(0.66) * lit
            shade_b = np.float32(0.28) + np.float32(0.64) * lit

            step_a = np.float32(1.0) - np.exp(-dens * np.float32(3.4) * dz)
            trans = np.float32(1.0) - acc_a
            acc_rgb[:, :, 0] += trans * shade_r * step_a
            acc_rgb[:, :, 1] += trans * shade_g * step_a
            acc_rgb[:, :, 2] += trans * shade_b * step_a
            acc_a += trans * step_a

        out = np.zeros((RES, RES, 4), dtype=np.float32)
        safe_a = np.maximum(acc_a, np.float32(1e-4))
        out[:, :, 0] = np.clip(acc_rgb[:, :, 0] / safe_a, 0.0, 1.0)
        out[:, :, 1] = np.clip(acc_rgb[:, :, 1] / safe_a, 0.0, 1.0)
        out[:, :, 2] = np.clip(acc_rgb[:, :, 2] / safe_a, 0.0, 1.0)
        out[:, :, 3] = np.clip(acc_a * np.float32(0.86), 0.0, 1.0)
        frames.append(out)

    return pack_8x8_flipbook(frames, os.path.join(FX_DIR, "smoke_8x8.png"))


def generate_water_foam():
    """
    Top-down white sea foam lace & drifting micro-bubbles:
      - 100% tileable LEFT-RIGHT (strictly periodic in u in [0, 1))
      - 100% seamlessly loopable over 64 frames (t = i / 64.0)
    """
    print("--- Generating water_foam_8x8.png (64 frames, tileable X, loopable) ---")
    u = np.linspace(0.0, 1.0, RES, endpoint=False, dtype=np.float32)
    v = np.linspace(0.0, 1.0, RES, dtype=np.float32)
    uu, vv = np.meshgrid(u, v)

    y_env = np.maximum(np.float32(0.0), np.sin(vv * np.float32(math.pi))) ** np.float32(0.65)

    rng = np.random.RandomState(808)
    n_bub = 115
    bub_x = rng.uniform(0.0, 1.0, n_bub).astype(np.float32)
    bub_y = rng.uniform(0.14, 0.86, n_bub).astype(np.float32)
    bub_r = rng.uniform(0.006, 0.022, n_bub).astype(np.float32)
    bub_ph = rng.uniform(0.0, 1.0, n_bub).astype(np.float32)

    frames = []
    for fi in range(64):
        t = fi / 64.0
        u_drift = np.mod(uu - np.float32(t), np.float32(1.0))

        z_t = np.full_like(uu, np.float32(math.cos(2.0 * math.pi * t) * 0.45 + 2.0))
        w_t = np.full_like(uu, np.float32(math.sin(2.0 * math.pi * t) * 0.45 + 2.0))
        warp_x = (periodic_value_noise_3d(u_drift * 4.0, vv * 4.0, z_t, 4, 4, 4, seed=611) - 0.5) * np.float32(0.08)
        warp_y = (periodic_value_noise_3d(u_drift * 4.0, vv * 4.0, w_t, 4, 4, 4, seed=622) - 0.5) * np.float32(0.08)
        uw = np.mod(u_drift + warp_x, np.float32(1.0))
        vw = np.clip(vv + warp_y, 0.0, 1.0)

        _, edge_a = periodic_worley_2d_animated(uw, vw, t, nx=7, ny=7, seed=701)
        _, edge_b = periodic_worley_2d_animated(uw, vw, t, nx=15, ny=15, seed=709)

        patch = periodic_fbm_3d(uw * 4.0, vw * 4.0, z_t, px=4, py=4, pz=4, octaves=3, seed=733)
        ribbon_c = np.float32(0.50) + np.float32(0.10) * np.sin(np.float32(2.0 * math.pi) * uw + np.float32(2.0 * math.pi * t))
        ribbon = np.exp(-((vv - ribbon_c) / np.float32(0.32)) ** 2)

        lace_large = np.clip(1.0 - edge_a / np.float32(0.15), 0.0, 1.0) ** np.float32(1.7)
        lace_fine = np.clip(1.0 - edge_b / np.float32(0.19), 0.0, 1.0) ** np.float32(1.5)

        froth = np.clip((patch * ribbon - np.float32(0.28)) * np.float32(3.2), 0.0, 1.0)
        foam_web = np.clip((lace_large * np.float32(0.78) + lace_fine * np.float32(0.58)) * (patch * 1.45) * ribbon, 0.0, 1.0)
        foam = np.clip(np.maximum(froth * np.float32(0.95), foam_web), 0.0, 1.0) * y_env

        bub_layer = np.zeros_like(uu)
        for bi in range(n_bub):
            life = (t + bub_ph[bi]) % 1.0
            scale_l = math.sin(life * math.pi) ** 0.5
            if scale_l < 0.15:
                continue
            bx = (bub_x[bi] + t) % 1.0
            by = bub_y[bi] + 0.025 * math.sin(2.0 * math.pi * (t + bub_ph[bi]))
            dx = np.abs(uu - bx)
            dx = np.minimum(dx, np.float32(1.0) - dx)
            dy = vv - by
            d = np.sqrt(dx * dx + dy * dy)
            r_cur = bub_r[bi] * np.float32(scale_l)
            rim = np.exp(-((d - r_cur * 0.85) / (r_cur * 0.24)) ** 2) * np.float32(0.95)
            fill = np.clip(1.0 - d / np.maximum(r_cur, 1e-4), 0.0, 1.0) * np.float32(0.30)
            bub_layer = np.maximum(bub_layer, (rim + fill) * np.float32(scale_l))

        total_foam = np.clip(np.maximum(foam, bub_layer * y_env * np.float32(0.92)), 0.0, 1.0)

        # Subtle dark-water contrast tint directly under dense foam web while keeping open water clean transparent
        water_tint = np.clip(patch * ribbon * y_env * np.float32(0.35), 0.0, 1.0)
        alpha = np.clip(np.maximum(total_foam, water_tint * np.float32(0.45)), 0.0, 1.0)

        w_mix = np.clip(total_foam / np.maximum(alpha, np.float32(1e-4)), 0.0, 1.0)
        out = np.zeros((RES, RES, 4), dtype=np.float32)
        out[:, :, 0] = np.clip(0.10 + 0.88 * (w_mix ** 0.72), 0.0, 1.0)
        out[:, :, 1] = np.clip(0.18 + 0.81 * (w_mix ** 0.72), 0.0, 1.0)
        out[:, :, 2] = np.clip(0.24 + 0.76 * (w_mix ** 0.72), 0.0, 1.0)
        out[:, :, 3] = alpha
        frames.append(out)

    return pack_8x8_flipbook(frames, os.path.join(FX_DIR, "water_foam_8x8.png"))


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    generate_fire()
    generate_smoke()
    generate_water_foam()


if __name__ == "__main__":
    main()
