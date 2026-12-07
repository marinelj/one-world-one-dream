"""
Build all 7 T2 models (trees, bush, grass) in Blender headless and export to assets/models/*.glb.

Usage:
    blender -b --python scripts/blender/build_t2_assets.py
    blender -b --python scripts/blender/build_t2_assets.py -- --only tree_oak_1 tree_oak_2
"""

import bpy
import math
import os
import random
import sys
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_MODELS_DIR = os.path.join(REPO_ROOT, "assets", "models")

if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from t2_tree_gen import (
    PlantBuilder,
    clear_scene,
    create_bark_material,
    create_leaf_material,
    export_glb,
)


def make_curved_branch(
    start: Vector,
    direction: Vector,
    length: float,
    r_start: float,
    r_end: float,
    segs: int,
    rng: random.Random,
    droop: float = 0.0,
    upturn_tip: float = 0.0,
    gnarl: float = 0.14,
):
    """Generate organic curved branch centerline points and smoothly tapering radii."""
    pts = [start.copy()]
    rads = [r_start]
    d = direction.normalized()
    step = length / segs
    cur = start.copy()
    for i in range(1, segs + 1):
        t = i / segs
        # Organic crooked jitter
        jitter = Vector((
            rng.uniform(-gnarl, gnarl),
            rng.uniform(-gnarl, gnarl),
            rng.uniform(-gnarl * 0.6, gnarl * 0.6),
        ))
        # Gravity droop along mid-branch + optional phototropic upturn near tip
        z_curve = -droop * math.sin(t * math.pi) + upturn_tip * (t ** 2.2)
        d = (d + jitter + Vector((0.0, 0.0, z_curve))).normalized()
        cur = cur + d * step
        pts.append(cur.copy())
        r = r_start * ((1.0 - t) ** 0.85) + r_end * (t ** 0.85)
        rads.append(max(0.008, r))
    return pts, rads


def spawn_foliage_dome(
    pb: PlantBuilder,
    tip: Vector,
    branch_dir: Vector,
    crown_center: Vector,
    n_cards: int,
    spread_r: float,
    card_len_range,
    card_wid_range,
    rng: random.Random,
    flatten_z: float = 0.72,
    arch: float = 0.14,
    cup: float = 0.10,
    phase_base: float = 0.0,
):
    """Spawn a volumetric 3D cluster of arched leaf-sprig cards around a twig/branch tip."""
    cluster_c = tip + branch_dir.normalized() * (spread_r * 0.35)
    for i in range(n_cards):
        # Fibonacci-like sphere distribution with jitter for even volumetric coverage
        phi = math.acos(1.0 - 2.0 * ((i + 0.5) / n_cards)) + rng.uniform(-0.22, 0.22)
        theta = i * 2.39996 + rng.uniform(-0.4, 0.4)
        dir_v = Vector((
            math.sin(phi) * math.cos(theta),
            math.sin(phi) * math.sin(theta),
            math.cos(phi) * flatten_z,
        ))
        if dir_v.length < 1e-4:
            dir_v = Vector((1, 0, 0.3))
        dir_v.normalize()

        # Bias slightly away from interior so crown looks full & layered
        out_bias = (cluster_c - crown_center)
        if out_bias.length > 0.1:
            out_bias.normalize()
        fwd = (dir_v * 0.78 + out_bias * 0.22 + Vector((0, 0, rng.uniform(-0.18, 0.28)))).normalized()

        # Origin sits slightly inside cluster so cards interlock organically without floating
        offset_r = spread_r * rng.uniform(0.15, 0.75)
        origin = cluster_c + dir_v * offset_r - fwd * (card_len_range[0] * 0.22)

        # Vary roll around forward axis so cards present rich faces from eye level AND above
        roll = rng.uniform(-1.1, 1.1)
        up_base = Vector((0, 0, 1)) if abs(fwd.z) < 0.85 else Vector((1, 0, 0))
        side_v = fwd.cross(up_base).normalized()
        up_hint = (up_base * math.cos(roll) + side_v * math.sin(roll)).normalized()

        c_len = rng.uniform(*card_len_range)
        c_wid = rng.uniform(*card_wid_range)
        quad = rng.randrange(4)
        phase = (phase_base + rng.uniform(-0.12, 0.12)) % 1.0

        pb.add_leaf_card(
            origin=origin,
            forward=fwd,
            up_hint=up_hint,
            length=c_len,
            width=c_wid,
            quadrant=quad,
            cluster_center=cluster_c,
            crown_center=crown_center,
            arch=arch,
            cup=cup,
            flip_u=(rng.random() < 0.5),
            phase=phase,
        )


# ============================================================================
# 1 & 2. OAK TREES (10 to 14 m tall, broad round crown, two distinct shapes)
# ============================================================================

def build_oak(variant: int):
    clear_scene()
    if variant == 1:
        name = "tree_oak_1"
        rng = random.Random(1001)
        target_h = 12.2
        crown_r = 5.4
        trunk_h = 3.25
        r_base = 0.44
        r_fork = 0.31
        lean_vec = Vector((0.18, -0.10, 0.0))
        bough_specs = [
            # (azimuth_deg, elev_deg, length, r_scale, droop, upturn)
            (15,  36, 4.7, 0.62, 0.08, 0.16),
            (88,  42, 4.5, 0.58, 0.06, 0.14),
            (152, 32, 5.1, 0.64, 0.10, 0.18),
            (225, 44, 4.4, 0.56, 0.07, 0.15),
            (295, 38, 4.8, 0.60, 0.08, 0.15),
            (45,  72, 5.3, 0.64, 0.03, 0.06),  # strong central ascending leader
        ]
        crown_center = Vector((0.2, 0.0, 7.6))
    else:
        name = "tree_oak_2"
        rng = random.Random(2002)
        target_h = 10.9
        crown_r = 6.2
        trunk_h = 2.35
        r_base = 0.48
        r_fork = 0.34
        lean_vec = Vector((0.55, 0.18, 0.0))  # charismatic windswept meadow lean
        bough_specs = [
            # Dramatic low sweeping bough + twin-leader broad umbrella crown
            (-10, 20, 5.8, 0.66, 0.12, 0.22),  # iconic low sweeping lateral limb
            (62,  34, 5.0, 0.60, 0.09, 0.16),
            (132, 38, 4.8, 0.58, 0.08, 0.14),
            (205, 28, 5.4, 0.62, 0.11, 0.20),
            (278, 36, 4.9, 0.58, 0.09, 0.16),
            (110, 66, 4.9, 0.60, 0.05, 0.08),  # twin leader A
            (260, 62, 4.6, 0.56, 0.06, 0.10),  # twin leader B
        ]
        crown_center = Vector((0.45, 0.15, 6.7))

    bark_mat = create_bark_material(f"Bark_{name}", "oak", roughness=0.90)
    leaf_mat = create_leaf_material(f"Leaves_{name}", "oak", roughness=0.54, alpha_cutoff=0.48)
    pb = PlantBuilder(name, bark_mat, leaf_mat, approx_height=target_h, approx_radius=crown_r)

    # Trunk with fluted root flare
    trunk_pts = []
    trunk_rads = []
    t_segs = 6
    for i in range(t_segs + 1):
        t = i / t_segs
        wobble = Vector((
            math.sin(t * math.pi * 1.3) * 0.14,
            math.cos(t * math.pi * 1.1) * 0.10 - 0.10,
            0.0,
        )) * t
        pt = Vector((0, 0, t * trunk_h)) + lean_vec * (t ** 1.3) + wobble
        rad = r_base * (1.0 - t) + r_fork * t
        trunk_pts.append(pt)
        trunk_rads.append(rad)
    pb.add_branch_tube(
        trunk_pts, trunk_rads, sides_start=8, root_flare=0.52, flare_lobes=5,
        uv_v_scale=1.5, uv_u_scale=1.3, phase=0.0, cap_tip=False,
    )

    fork_top = trunk_pts[-1]
    foliage_tips = []

    for bi, (az_deg, el_deg, b_len, r_sc, droop, upturn) in enumerate(bough_specs):
        az = math.radians(az_deg + rng.uniform(-10, 10))
        el = math.radians(el_deg + rng.uniform(-4, 4))
        b_dir = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
        # Slight vertical stagger around the fork
        start_pt = trunk_pts[-2].lerp(fork_top, rng.uniform(0.55, 1.0))
        r0 = r_fork * r_sc
        r1 = r0 * 0.32
        b_pts, b_rads = make_curved_branch(
            start_pt, b_dir, b_len, r0, r1, segs=5, rng=rng,
            droop=droop, upturn_tip=upturn, gnarl=0.18,
        )
        b_phase = (bi * 0.17) % 1.0
        pb.add_branch_tube(b_pts, b_rads, sides_start=6, uv_v_scale=1.3, uv_u_scale=1.0, phase=b_phase)

        # Tip of primary bough gets foliage
        foliage_tips.append((b_pts[-1], (b_pts[-1] - b_pts[-2]).normalized(), 1.12, b_phase))

        # 3 secondary limbs per primary bough
        for si in range(3):
            attach_idx = 2 + (si % 3) if (2 + (si % 3)) < len(b_pts) - 1 else len(b_pts) - 2
            s_start = b_pts[attach_idx]
            parent_d = (b_pts[attach_idx + 1] - b_pts[attach_idx]).normalized()
            side_sign = -1 if si == 0 else (1 if si == 1 else rng.choice([-1, 1]))
            rot_z = Matrix.Rotation(math.radians(side_sign * rng.uniform(34, 58)), 3, 'Z')
            s_dir = (rot_z @ parent_d + Vector((0, 0, rng.uniform(0.10, 0.36)))).normalized()
            s_len = b_len * rng.uniform(0.42, 0.56)
            sr0 = b_rads[attach_idx] * 0.72
            sr1 = sr0 * 0.28
            s_pts, s_rads = make_curved_branch(
                s_start, s_dir, s_len, sr0, sr1, segs=4, rng=rng,
                droop=0.05, upturn_tip=0.14, gnarl=0.20,
            )
            pb.add_branch_tube(s_pts, s_rads, sides_start=4, uv_v_scale=1.1, uv_u_scale=0.8, phase=b_phase)
            foliage_tips.append((s_pts[-1], (s_pts[-1] - s_pts[-2]).normalized(), 1.0, b_phase))

            # 1-2 fine tertiary twigs off secondary limbs
            n_twigs = 2 if si < 2 else 1
            for ti in range(n_twigs):
                t_idx = 1 + ti
                t_start = s_pts[min(t_idx, len(s_pts) - 2)]
                sp_d = (s_pts[min(t_idx + 1, len(s_pts) - 1)] - t_start).normalized()
                tz = Matrix.Rotation(math.radians(rng.choice([-1, 1]) * rng.uniform(28, 55)), 3, 'Z')
                t_dir = (tz @ sp_d + Vector((0, 0, rng.uniform(0.12, 0.42)))).normalized()
                t_len = s_len * rng.uniform(0.45, 0.62)
                t_pts, t_rads = make_curved_branch(
                    t_start, t_dir, t_len, s_rads[min(t_idx, len(s_rads) - 1)] * 0.65, 0.015,
                    segs=2, rng=rng, droop=0.02, upturn_tip=0.08, gnarl=0.16,
                )
                pb.add_branch_tube(t_pts, t_rads, sides_start=3, uv_v_scale=1.0, uv_u_scale=0.6, phase=b_phase)
                foliage_tips.append((t_pts[-1], (t_pts[-1] - t_pts[-2]).normalized(), 0.88, b_phase))

    # Populate dense, natural oak foliage clusters on all outer branch tips (target ~460 cards = ~1840 tris)
    cards_per_tip = max(7, int(465 / max(1, len(foliage_tips))))
    for tip_pt, tip_dir, scale_f, phase_b in foliage_tips:
        n_c = max(6, int(round(cards_per_tip * scale_f)))
        spawn_foliage_dome(
            pb,
            tip=tip_pt,
            branch_dir=tip_dir,
            crown_center=crown_center,
            n_cards=n_c,
            spread_r=1.35 * scale_f,
            card_len_range=(1.45 * scale_f, 2.05 * scale_f),
            card_wid_range=(1.35 * scale_f, 1.90 * scale_f),
            rng=rng,
            flatten_z=0.72,
            arch=0.15,
            cup=0.11,
            phase_base=phase_b,
        )

    obj = pb.finalize_object()
    out_path = os.path.join(OUT_MODELS_DIR, f"{name}.glb")
    export_glb(obj, out_path)


# ============================================================================
# 3 & 4. PINE TREES (15 to 20 m tall, cone crown, needle clusters, 2 shapes)
# ============================================================================

def build_pine(variant: int):
    clear_scene()
    if variant == 1:
        # Classic tall straight forest conifer / spruce-pine (~18.4 m tall)
        name = "tree_pine_1"
        rng = random.Random(3001)
        height = 18.2
        r_base = 0.34
        bare_h = 3.2
        n_whorls = 12
        max_b_len = 3.25
        lean = Vector((0.10, -0.06, 0.0))
        crown_center = Vector((0.0, 0.0, 10.5))
    else:
        # Older, wind-sculpted crooked mountain/Scots pine (~16.2 m tall, broader open tiers)
        name = "tree_pine_2"
        rng = random.Random(4002)
        height = 16.0
        r_base = 0.38
        bare_h = 4.6
        n_whorls = 9
        max_b_len = 3.75
        lean = Vector((-0.65, 0.25, 0.0))
        crown_center = Vector((-0.35, 0.15, 10.2))

    bark_mat = create_bark_material(f"Bark_{name}", "pine", roughness=0.90)
    leaf_mat = create_leaf_material(f"Needles_{name}", "pine", roughness=0.56, alpha_cutoff=0.45)
    pb = PlantBuilder(name, bark_mat, leaf_mat, approx_height=height, approx_radius=max_b_len + 0.8)

    # Trunk from z=0 to near height
    trunk_segs = 12
    trunk_pts = []
    trunk_rads = []
    for i in range(trunk_segs + 1):
        t = i / trunk_segs
        z = t * (height - 0.35)
        if variant == 1:
            sway_x = math.sin(t * math.pi * 1.4) * 0.12 + lean.x * t
            sway_y = math.cos(t * math.pi * 1.2) * 0.08 - 0.08 + lean.y * t
        else:
            # Sinuous S-curve wind-sculpted pine trunk
            sway_x = math.sin(t * math.pi * 1.8) * 0.38 + lean.x * (t ** 1.2)
            sway_y = math.sin(t * math.pi * 1.3 + 0.8) * 0.24 + lean.y * (t ** 1.1)
        trunk_pts.append(Vector((sway_x, sway_y, z)))
        rad = r_base * ((1.0 - t) ** 0.88) + 0.025
        trunk_rads.append(rad)

    pb.add_branch_tube(
        trunk_pts, trunk_rads, sides_start=7, root_flare=0.42, flare_lobes=5,
        uv_v_scale=1.6, uv_u_scale=1.2, phase=0.0, cap_tip=True,
    )

    def sample_trunk(z_val):
        frac = max(0.0, min(1.0, z_val / (height - 0.35)))
        f_idx = frac * trunk_segs
        i0 = min(trunk_segs - 1, int(f_idx))
        a = f_idx - i0
        return trunk_pts[i0].lerp(trunk_pts[i0 + 1], a), trunk_rads[i0] * (1 - a) + trunk_rads[i0 + 1] * a

    # Short gnarled dead stub branches on bare lower trunk for photoreal forest detail
    n_stubs = 5 if variant == 1 else 6
    for si in range(n_stubs):
        sz = bare_h * rng.uniform(0.38, 0.94)
        st_pt, st_r = sample_trunk(sz)
        az = rng.uniform(0, 2 * math.pi)
        s_dir = Vector((math.cos(az), math.sin(az), rng.uniform(-0.35, -0.05))).normalized()
        s_pts, s_rads = make_curved_branch(
            st_pt, s_dir, rng.uniform(0.45, 0.95), st_r * 0.24, 0.015, segs=2, rng=rng, droop=0.1, gnarl=0.18
        )
        pb.add_branch_tube(s_pts, s_rads, sides_start=3, uv_v_scale=0.8, uv_u_scale=0.5, phase=0.05)

    # Whorls of conifer boughs tapering into a natural cone
    live_span = (height - 0.9) - bare_h
    total_cards_budget = 490 if variant == 1 else 540
    bough_list = []

    for wi in range(n_whorls):
        w_t = wi / max(1, n_whorls - 1)  # 0 at bottom whorl, 1 near top spire
        base_z = bare_h + w_t * live_span

        # Natural cone profile: widest near bottom-lower-third, tapering smoothly to top spire
        if variant == 1:
            cone_f = ((1.0 - w_t) ** 0.92) * (0.88 + 0.16 * math.sin(w_t * math.pi))
            n_boughs = 5 if w_t < 0.62 else (4 if w_t < 0.88 else 3)
        else:
            # Slightly broader, irregular, flatter-topped Scots/mountain pine cone
            cone_f = ((1.0 - 0.82 * w_t) ** 0.78) * rng.uniform(0.84, 1.12)
            n_boughs = 4 if w_t < 0.75 else 3

        az_offset = wi * 0.88 + rng.uniform(-0.2, 0.2)
        for bi in range(n_boughs):
            az = az_offset + (2.0 * math.pi * bi / n_boughs) + rng.uniform(-0.24, 0.24)
            bz = base_z + rng.uniform(-0.22, 0.22)
            st_pt, st_r = sample_trunk(bz)

            b_len = max(0.55, max_b_len * cone_f * rng.uniform(0.85, 1.12))
            # Lower boughs swoop downward slightly then curve up at tips; upper boughs angle upward
            el = math.radians(-16.0 + 36.0 * w_t + rng.uniform(-5, 5))
            b_dir = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
            r0 = max(0.025, min(st_r * 0.48, 0.085 * cone_f + 0.02))
            r1 = max(0.010, r0 * 0.24)
            segs = 4 if b_len > 1.8 else 3
            b_pts, b_rads = make_curved_branch(
                st_pt, b_dir, b_len, r0, r1, segs=segs, rng=rng,
                droop=0.14 * (1.0 - w_t * 0.75), upturn_tip=0.16, gnarl=0.09 if variant == 1 else 0.15,
            )
            phase = ((wi * 0.11 + bi * 0.23) % 1.0)
            pb.add_branch_tube(b_pts, b_rads, sides_start=4 if b_len > 1.5 else 3, uv_v_scale=1.0, uv_u_scale=0.6, phase=phase)
            bough_list.append((b_pts, b_len, w_t, phase))

    # Distribute needle-spray fronds proportionally to bough length
    sum_len = sum(b[1] for b in bough_list)
    for b_pts, b_len, w_t, phase in bough_list:
        n_fronds = max(5, int(round((total_cards_budget - 16) * (b_len / sum_len))))
        cluster_c = b_pts[len(b_pts) // 2]
        for fi in range(n_fronds):
            u = 0.24 + 0.76 * (fi / max(1, n_fronds - 1))
            # Sample point & tangent along bough
            f_idx = u * (len(b_pts) - 1)
            i0 = min(len(b_pts) - 2, int(f_idx))
            a = f_idx - i0
            pos = b_pts[i0].lerp(b_pts[i0 + 1], a)
            tang = (b_pts[i0 + 1] - b_pts[i0]).normalized()

            # Fan left/right/forward along the bough + alternate pitch so bough is thick from every angle!
            side_ang = rng.uniform(-0.85, 0.85) if fi < n_fronds - 1 else rng.uniform(-0.2, 0.2)
            rz = Matrix.Rotation(side_ang, 3, 'Z')
            fwd = (rz @ tang + Vector((0, 0, rng.uniform(-0.14, 0.26)))).normalized()

            # Alternate flatter fronds and tilted cross-fronds so side-view never looks paper-thin
            roll = rng.uniform(-0.42, 0.42) if (fi % 2 == 0) else rng.choice([-1, 1]) * rng.uniform(0.65, 1.05)
            up_base = Vector((0, 0, 1))
            side_v = fwd.cross(up_base)
            if side_v.length < 1e-4:
                side_v = Vector((1, 0, 0))
            side_v.normalize()
            up_hint = (up_base * math.cos(roll) + side_v * math.sin(roll)).normalized()

            size_scale = (0.72 + 0.45 * (1.0 - w_t * 0.55)) * (0.85 + 0.30 * (1.0 - abs(u - 0.65)))
            c_len = rng.uniform(0.95, 1.45) * size_scale
            c_wid = rng.uniform(0.85, 1.25) * size_scale

            pb.add_leaf_card(
                origin=pos - fwd * (c_len * 0.15) + Vector((0, 0, rng.uniform(-0.08, 0.10))),
                forward=fwd,
                up_hint=up_hint,
                length=c_len,
                width=c_wid,
                quadrant=rng.randrange(4),
                cluster_center=cluster_c,
                crown_center=crown_center,
                arch=0.11,
                cup=0.09,
                flip_u=(rng.random() < 0.5),
                phase=phase,
            )

    # Crown spire tuft at the very top of the pine
    top_pt = trunk_pts[-1]
    for si in range(14):
        az = (2.0 * math.pi * si / 14.0) + rng.uniform(-0.15, 0.15)
        t_frac = si / 14.0
        el = math.radians(32.0 + 48.0 * t_frac)
        fwd = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el))).normalized()
        orig = top_pt - Vector((0, 0, (1.0 - t_frac) * 1.1))
        pb.add_leaf_card(
            origin=orig,
            forward=fwd,
            up_hint=Vector((math.cos(az), math.sin(az), 0.3)).normalized(),
            length=rng.uniform(0.65, 1.05),
            width=rng.uniform(0.55, 0.85),
            quadrant=rng.randrange(4),
            cluster_center=top_pt - Vector((0, 0, 0.5)),
            crown_center=crown_center,
            arch=0.08,
            cup=0.08,
            flip_u=(rng.random() < 0.5),
            phase=0.85,
        )

    obj = pb.finalize_object()
    out_path = os.path.join(OUT_MODELS_DIR, f"{name}.glb")
    export_glb(obj, out_path)


# ============================================================================
# 5. SILVER BIRCH (10 to 12 m tall, white bark with dark marks, light airy crown)
# ============================================================================

def build_birch():
    clear_scene()
    name = "tree_birch_1"
    rng = random.Random(5001)
    height = 11.3
    crown_r = 3.1
    crown_center = Vector((0.25, 0.0, 6.8))

    bark_mat = create_bark_material(f"Bark_{name}", "birch", roughness=0.78)
    leaf_mat = create_leaf_material(f"Leaves_{name}", "birch", roughness=0.46, alpha_cutoff=0.48)
    pb = PlantBuilder(name, bark_mat, leaf_mat, approx_height=height, approx_radius=crown_r)

    # Graceful slender sinuous white trunk tapering cleanly from r=0.21m to 0.025m
    trunk_segs = 11
    trunk_pts = []
    trunk_rads = []
    for i in range(trunk_segs + 1):
        t = i / trunk_segs
        z = t * (height - 0.5)
        sx = math.sin(t * math.pi * 1.35) * 0.32 + 0.25 * (t ** 1.5)
        sy = math.sin(t * math.pi * 0.9 + 0.5) * 0.16 - 0.08 * t
        trunk_pts.append(Vector((sx, sy, z)))
        rad = 0.21 * ((1.0 - t) ** 0.86) + 0.022
        trunk_rads.append(rad)

    pb.add_branch_tube(
        trunk_pts, trunk_rads, sides_start=7, root_flare=0.36, flare_lobes=4,
        uv_v_scale=1.4, uv_u_scale=0.85, phase=0.0, cap_tip=True,
    )

    def sample_trunk(frac):
        f_idx = max(0.0, min(1.0, frac)) * trunk_segs
        i0 = min(trunk_segs - 1, int(f_idx))
        a = f_idx - i0
        return trunk_pts[i0].lerp(trunk_pts[i0 + 1], a), trunk_rads[i0] * (1 - a) + trunk_rads[i0 + 1] * a

    # Graceful secondary upper codominant fork starting around 54% height
    f_start, f_rad = sample_trunk(0.54)
    f_pts, f_rads = make_curved_branch(
        f_start, Vector((-0.34, 0.22, 0.91)).normalized(), 4.5, f_rad * 0.65, 0.018,
        segs=5, rng=rng, droop=0.02, upturn_tip=0.06, gnarl=0.10,
    )
    pb.add_branch_tube(f_pts, f_rads, sides_start=5, uv_v_scale=1.2, uv_u_scale=0.6, phase=0.3)

    twig_tips = [(trunk_pts[-1], Vector((0, 0, 1)), 0.75, 0.7), (f_pts[-1], Vector((-0.2, 0.1, 1)).normalized(), 0.78, 0.4)]

    # 18 slender ascending-then-arching branches along upper 75% of trunk
    n_branches = 18
    for bi in range(n_branches):
        t_h = 0.25 + 0.70 * (bi / (n_branches - 1))
        st_pt, st_r = sample_trunk(t_h)
        az = bi * 2.39996 + rng.uniform(-0.25, 0.25)
        # Birch branches ascend steeply (~38-55 deg) then arch outward & droop gently at tips!
        el = math.radians(36.0 + 18.0 * t_h + rng.uniform(-6, 6))
        b_dir = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
        # Narrow oval-delicate birch silhouette (widest around mid-crown t_h ~ 0.45)
        profile = math.sin(max(0.05, min(0.98, (t_h - 0.15) / 0.85)) * math.pi) ** 0.72
        b_len = max(0.85, 2.75 * profile * rng.uniform(0.85, 1.15))
        r0 = max(0.018, min(st_r * 0.45, 0.055 * profile + 0.014))
        b_pts, b_rads = make_curved_branch(
            st_pt, b_dir, b_len, r0, 0.010, segs=4, rng=rng,
            droop=0.22, upturn_tip=-0.10, gnarl=0.11,
        )
        b_phase = (bi * 0.13) % 1.0
        pb.add_branch_tube(b_pts, b_rads, sides_start=4 if b_len > 1.7 else 3, uv_v_scale=1.0, uv_u_scale=0.5, phase=b_phase)
        twig_tips.append((b_pts[-1], (b_pts[-1] - b_pts[-2]).normalized(), 0.90, b_phase))

        # 1-2 delicate pendulous side twigs per main branch
        n_sub = 2 if b_len > 1.65 else 1
        for si in range(n_sub):
            idx = 1 + si
            s_start = b_pts[min(idx, len(b_pts) - 2)]
            parent_d = (b_pts[min(idx + 1, len(b_pts) - 1)] - s_start).normalized()
            rot_z = Matrix.Rotation(math.radians((-1 if si == 0 else 1) * rng.uniform(30, 55)), 3, 'Z')
            s_dir = (rot_z @ parent_d + Vector((0, 0, -0.18))).normalized()
            s_pts, s_rads = make_curved_branch(
                s_start, s_dir, b_len * rng.uniform(0.42, 0.56), b_rads[min(idx, len(b_rads) - 1)] * 0.65,
                0.008, segs=2, rng=rng, droop=0.25, upturn_tip=-0.08, gnarl=0.10,
            )
            pb.add_branch_tube(s_pts, s_rads, sides_start=3, uv_v_scale=0.8, uv_u_scale=0.4, phase=b_phase)
            twig_tips.append((s_pts[-1], (s_pts[-1] - s_pts[-2]).normalized(), 0.80, b_phase))

    # Also add 4 delicate branches along the secondary upper leader
    for si in range(4):
        idx = 1 + si
        st_pt = f_pts[min(idx, len(f_pts) - 1)]
        az = si * 2.2 + 1.1
        b_dir = Vector((math.cos(az) * 0.72, math.sin(az) * 0.72, 0.68)).normalized()
        b_pts, b_rads = make_curved_branch(
            st_pt, b_dir, rng.uniform(1.1, 1.8), 0.028, 0.009, segs=3, rng=rng, droop=0.20, upturn_tip=-0.08, gnarl=0.10
        )
        pb.add_branch_tube(b_pts, b_rads, sides_start=3, uv_v_scale=0.9, uv_u_scale=0.45, phase=0.5)
        twig_tips.append((b_pts[-1], (b_pts[-1] - b_pts[-2]).normalized(), 0.82, 0.5))

    # Airy, light, graceful birch foliage (~450 cards = ~1800 tris, smaller & airier than oak)
    cards_per_tip = max(7, int(455 / max(1, len(twig_tips))))
    for tip_pt, tip_dir, scale_f, phase_b in twig_tips:
        n_c = max(6, int(round(cards_per_tip * scale_f)))
        # Birch foliage hangs slightly more gracefully downward/outward
        spawn_foliage_dome(
            pb,
            tip=tip_pt - Vector((0, 0, 0.12)),
            branch_dir=(tip_dir + Vector((0, 0, -0.25))).normalized(),
            crown_center=crown_center,
            n_cards=n_c,
            spread_r=0.92 * scale_f,
            card_len_range=(1.05 * scale_f, 1.55 * scale_f),
            card_wid_range=(0.85 * scale_f, 1.25 * scale_f),
            rng=rng,
            flatten_z=0.92,
            arch=0.12,
            cup=0.08,
            phase_base=phase_b,
        )

    obj = pb.finalize_object()
    out_path = os.path.join(OUT_MODELS_DIR, f"{name}.glb")
    export_glb(obj, out_path)


# ============================================================================
# 6. BUSH (1.2 to 1.8 m tall, dense natural multi-stem shrub, ≤ 2000 tris, ≤ 300 KB)
# ============================================================================

def build_bush():
    clear_scene()
    name = "bush_1"
    rng = random.Random(6001)
    target_h = 1.55
    target_r = 1.05
    crown_center = Vector((0.0, 0.0, 0.72))

    bark_mat = create_bark_material(f"Bark_{name}", "bush", roughness=0.90)
    leaf_mat = create_leaf_material(f"Leaves_{name}", "bush", roughness=0.50, alpha_cutoff=0.48)
    pb = PlantBuilder(name, bark_mat, leaf_mat, approx_height=target_h, approx_radius=target_r)

    # 9 crooked woody multi-stems emerging from a root crown at z=0
    n_stems = 9
    twig_tips = []
    for si in range(n_stems):
        az = (2.0 * math.pi * si / n_stems) + rng.uniform(-0.28, 0.28)
        is_inner = (si % 3 == 0)
        el = math.radians(rng.uniform(54, 76) if is_inner else rng.uniform(28, 52))
        st_origin = Vector((math.cos(az) * rng.uniform(0.03, 0.12), math.sin(az) * rng.uniform(0.03, 0.12), 0.0))
        s_dir = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
        s_len = rng.uniform(1.05, 1.32) if is_inner else rng.uniform(0.88, 1.18)
        s_pts, s_rads = make_curved_branch(
            st_origin, s_dir, s_len, rng.uniform(0.026, 0.036), 0.009, segs=3, rng=rng,
            droop=0.14, upturn_tip=0.05, gnarl=0.18,
        )
        s_pts[0].z = 0.0
        phase = (si * 0.19) % 1.0
        pb.add_branch_tube(s_pts, s_rads, sides_start=4, uv_v_scale=0.6, uv_u_scale=0.35, phase=phase)
        twig_tips.append((s_pts[-1], (s_pts[-1] - s_pts[-2]).normalized(), 1.0, phase))
        twig_tips.append((s_pts[2], (s_pts[2] - s_pts[1]).normalized(), 0.88, phase))

        # 2 woody side twigs per stem
        for ti in range(2):
            t_start = s_pts[1 + ti]
            parent_d = (s_pts[2 + ti] - t_start).normalized()
            rot_z = Matrix.Rotation(math.radians((-1 if ti == 0 else 1) * rng.uniform(35, 65)), 3, 'Z')
            t_dir = (rot_z @ parent_d + Vector((0, 0, rng.uniform(-0.10, 0.25)))).normalized()
            t_pts, t_rads = make_curved_branch(
                t_start, t_dir, rng.uniform(0.38, 0.58), 0.015, 0.006, segs=2, rng=rng, droop=0.12, gnarl=0.18
            )
            pb.add_branch_tube(t_pts, t_rads, sides_start=3, uv_v_scale=0.5, uv_u_scale=0.3, phase=phase)
            twig_tips.append((t_pts[-1], (t_pts[-1] - t_pts[-2]).normalized(), 0.90, phase))

    # Dense, natural overlapping shrub leaf clusters (~340 cards = ~1360 tris; wood ~420 -> total ~1780 ≤ 2000!)
    cards_per_tip = max(7, int(335 / max(1, len(twig_tips))))
    for tip_pt, tip_dir, scale_f, phase_b in twig_tips:
        n_c = max(6, int(round(cards_per_tip * scale_f)))
        spawn_foliage_dome(
            pb,
            tip=tip_pt,
            branch_dir=tip_dir,
            crown_center=crown_center,
            n_cards=n_c,
            spread_r=0.36 * scale_f,
            card_len_range=(0.44 * scale_f, 0.62 * scale_f),
            card_wid_range=(0.38 * scale_f, 0.56 * scale_f),
            rng=rng,
            flatten_z=0.78,
            arch=0.14,
            cup=0.10,
            phase_base=phase_b,
        )

    obj = pb.finalize_object()
    out_path = os.path.join(OUT_MODELS_DIR, f"{name}.glb")
    export_glb(obj, out_path)


# ============================================================================
# 7. GRASS CLUMP (0.3 to 0.5 m tall, ~12-20 crossed arching blade cards, ≤ 300 tris, ≤ 300 KB)
# ============================================================================

def build_grass_clump():
    clear_scene()
    name = "grass_clump"
    rng = random.Random(7001)

    leaf_mat = create_leaf_material(f"Grass_{name}", "grass", roughness=0.54, alpha_cutoff=0.45)
    pb = PlantBuilder(name, bark_mat=None, leaf_mat=leaf_mat, approx_height=0.45, approx_radius=0.32)

    # 18 gracefully arching, radially crossed meadow grass cards (each 4 segs = 8 tris -> 144 tris ≤ 300!)
    # Inner upright tuft (6 cards) + middle splay (6 cards) + outer arching ring (6 cards)
    rings = [
        (6, (0.00, 0.05), (0.38, 0.46), (0.14, 0.19), (0.04, 0.12), (0.14, 0.24)),
        (6, (0.05, 0.11), (0.34, 0.43), (0.16, 0.21), (0.14, 0.26), (0.22, 0.34)),
        (6, (0.09, 0.16), (0.28, 0.38), (0.15, 0.21), (0.24, 0.38), (0.28, 0.42)),
    ]
    idx = 0
    for count, r_rng, h_rng, w_rng, tilt_rng, droop_rng in rings:
        az0 = rng.uniform(0, 2 * math.pi)
        for k in range(count):
            az = az0 + (2.0 * math.pi * k / count) + rng.uniform(-0.28, 0.28)
            dist = rng.uniform(*r_rng)
            orig = Vector((math.cos(az) * dist, math.sin(az) * dist, 0.0))
            # Slightly offset card yaw from pure radial so cards cross organically from all angles
            yaw = az + rng.uniform(-0.45, 0.45)
            pb.add_grass_card(
                origin=orig,
                yaw=yaw,
                tilt_out=rng.uniform(*tilt_rng),
                height=rng.uniform(*h_rng),
                width=rng.uniform(*w_rng),
                strip_idx=idx % 4,
                segs=4,
                droop=rng.uniform(*droop_rng),
                flip_u=(rng.random() < 0.5),
                phase=(idx * 0.13) % 1.0,
                mat_idx=0,
            )
            idx += 1

    obj = pb.finalize_object()
    out_path = os.path.join(OUT_MODELS_DIR, f"{name}.glb")
    export_glb(obj, out_path)


BUILDERS = {
    "tree_oak_1": lambda: build_oak(1),
    "tree_oak_2": lambda: build_oak(2),
    "tree_pine_1": lambda: build_pine(1),
    "tree_pine_2": lambda: build_pine(2),
    "tree_birch_1": build_birch,
    "bush_1": build_bush,
    "grass_clump": build_grass_clump,
}


def main():
    argv = sys.argv
    selected = list(BUILDERS.keys())
    if "--" in argv:
        extra = argv[argv.index("--") + 1:]
        if "--only" in extra:
            idx = extra.index("--only")
            selected = [a for a in extra[idx + 1:] if not a.startswith("--")]

    for asset_id in selected:
        if asset_id not in BUILDERS:
            print(f"Unknown asset id: {asset_id}")
            continue
        print(f"--- Building {asset_id} ---")
        BUILDERS[asset_id]()


if __name__ == "__main__":
    main()
