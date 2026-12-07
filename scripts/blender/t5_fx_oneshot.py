"""
Generate the 2 one-shot T5 flipbooks (8x8, 2048x2048 RGBA straight alpha):
  - assets/fx/rain_splash_8x8.png    (3D Cycles water crown splash + Worthington jet + ripples; frame 64 empty)
  - assets/fx/blood_splatter_8x8.png (visceral realistic glossy wet dark-red burst, streaks, spatter & gravity drips)

Usage:
    blender -b --python scripts/blender/t5_fx_oneshot.py
"""

import bpy
import bmesh
import math
import os
import random
import sys
import numpy as np
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
FX_DIR = os.path.join(REPO_ROOT, "assets", "fx")

if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from t5_fx_common import pack_8x8_flipbook, periodic_fbm_3d

RES = 256


# ============================================================================
# 1. RAIN_SPLASH (Real 3D Blender Cycles water crown splash + jet + rings)
# ============================================================================

def _add_water_sphere(bm, center, radius, segs=8):
    res = bmesh.ops.create_icosphere(bm, subdivisions=2 if segs >= 8 else 1, radius=radius)
    for v in res['verts']:
        v.co += Vector(center)
    for f in bm.faces:
        f.smooth = True


def _build_rain_splash_mesh(mesh, t: float, droplets_spec):
    """
    Build 3D puddle raindrop impact geometry at normalized time t in [0..1):
      - t 0.00..0.09: falling drop streak impacts center
      - t 0.06..0.44: fluted scalloped crown splash erupts & pinches off orbiting droplets
      - t 0.28..0.76: central Worthington rebound jet rises & pinches off 2 droplets
      - t 0.08..0.97: 3 concentric circular surface ripple rings expand & fade
    """
    bm = bmesh.new()

    # 1. Incoming raindrop streak (t in 0..0.11)
    if t < 0.11:
        u = t / 0.11
        z_drop = (1.0 - u) * 0.85
        # Elongated teardrop
        n_ring = 10
        segs_z = 6
        rings = []
        for iz in range(segs_z + 1):
            s = iz / segs_z
            zz = z_drop + s * 0.18
            rr = 0.024 * math.sin(s * math.pi) ** 0.7 * (1.0 - 0.5 * s)
            if rr < 0.002:
                rings.append([bm.verts.new((0, 0, zz))])
            else:
                rings.append([
                    bm.verts.new((rr * math.cos(2 * math.pi * k / n_ring), rr * math.sin(2 * math.pi * k / n_ring), zz))
                    for k in range(n_ring)
                ])
        for ri in range(len(rings) - 1):
            r0, r1 = rings[ri], rings[ri + 1]
            if len(r0) == 1 and len(r1) > 1:
                for k in range(n_ring):
                    bm.faces.new((r0[0], r1[(k + 1) % n_ring], r1[k])).smooth = True
            elif len(r0) > 1 and len(r1) == 1:
                for k in range(n_ring):
                    bm.faces.new((r0[k], r0[(k + 1) % n_ring], r1[0])).smooth = True
            elif len(r0) > 1 and len(r1) > 1:
                for k in range(n_ring):
                    kn = (k + 1) % n_ring
                    bm.faces.new((r0[k], r0[kn], r1[kn], r1[k])).smooth = True

    # 2. Fluted liquid crown splash (t in 0.05..0.46)
    if 0.05 <= t <= 0.46:
        u = (t - 0.05) / 0.41  # 0..1
        h_env = math.sin(u * math.pi) ** 0.75
        r_base = 0.06 + 0.24 * (u ** 0.65)
        r_top = r_base + 0.12 * (u ** 0.55) * (0.4 + 0.6 * h_env)
        h_crown = 0.28 * h_env
        n_th = 44
        n_h = 6
        thick = 0.012 * (1.0 - 0.45 * u)

        # Build double-walled thin scalloped water crown sheet
        outer_rings, inner_rings = [], []
        for ih in range(n_h + 1):
            vh = ih / n_h
            ro_ring, ri_ring = [], []
            for it in range(n_th):
                th = 2.0 * math.pi * it / n_th
                # 11 organic uneven crown prongs around rim
                prong = (
                    0.55 + 0.30 * math.sin(th * 11.0 + 0.4)
                    + 0.15 * math.cos(th * 7.0 - 1.1)
                )
                z_local = vh * h_crown * (0.52 + 0.62 * (vh ** 1.4) * prong)
                r_mid = r_base + (r_top - r_base) * (vh ** 1.25) + 0.018 * vh * prong
                t_local = thick * (1.0 - 0.55 * vh)
                ro_ring.append(bm.verts.new(((r_mid + t_local) * math.cos(th), (r_mid + t_local) * math.sin(th), z_local)))
                ri_ring.append(bm.verts.new(((r_mid - t_local) * math.cos(th), (r_mid - t_local) * math.sin(th), z_local)))
            outer_rings.append(ro_ring)
            inner_rings.append(ri_ring)

        for ih in range(n_h):
            for it in range(n_th):
                itn = (it + 1) % n_th
                bm.faces.new((outer_rings[ih][it], outer_rings[ih][itn], outer_rings[ih + 1][itn], outer_rings[ih + 1][it])).smooth = True
                bm.faces.new((inner_rings[ih][itn], inner_rings[ih][it], inner_rings[ih + 1][it], inner_rings[ih + 1][itn])).smooth = True
        # Rounded top lip connecting outer & inner crown walls
        for it in range(n_th):
            itn = (it + 1) % n_th
            bm.faces.new((outer_rings[-1][it], outer_rings[-1][itn], inner_rings[-1][itn], inner_rings[-1][it])).smooth = True

    # 3. Ballistic flying micro-droplets pinched off crown rim
    g = 3.2
    for (t0, az, r0, z0, vr, vz, rad) in droplets_spec:
        if t < t0:
            continue
        dt = t - t0
        z_cur = z0 + vz * dt - 0.5 * g * dt * dt
        if z_cur < 0.005:
            continue
        r_cur = r0 + vr * dt
        if r_cur > 0.88:
            continue
        _add_water_sphere(bm, (r_cur * math.cos(az), r_cur * math.sin(az), z_cur), rad, segs=6)

    # 4. Central Worthington rebound jet (t in 0.26..0.74)
    if 0.26 <= t <= 0.74:
        u = (t - 0.26) / 0.48
        h_jet = 0.36 * (math.sin(u * math.pi) ** 0.85)
        if h_jet > 0.02:
            n_th = 16
            n_z = 9
            rings = []
            for iz in range(n_z + 1):
                s = iz / n_z
                zz = s * h_jet
                # Wide concave base tapering to slender neck + bulbous rounded tip!
                r_j = 0.058 * ((1.0 - s) ** 1.8) + 0.016 + 0.015 * math.exp(-((s - 0.90) / 0.12) ** 2)
                if iz == n_z:
                    rings.append([bm.verts.new((0, 0, zz + 0.010))])
                else:
                    rings.append([
                        bm.verts.new((r_j * math.cos(2 * math.pi * k / n_th), r_j * math.sin(2 * math.pi * k / n_th), zz))
                        for k in range(n_th)
                    ])
            for ri in range(len(rings) - 1):
                r0, r1 = rings[ri], rings[ri + 1]
                if len(r1) == 1:
                    for k in range(n_th):
                        bm.faces.new((r0[k], r0[(k + 1) % n_th], r1[0])).smooth = True
                else:
                    for k in range(n_th):
                        kn = (k + 1) % n_th
                        bm.faces.new((r0[k], r0[kn], r1[kn], r1[k])).smooth = True

        # Rebound jet pinched-off top droplet arcing gently above jet
        if 0.40 <= t <= 0.82:
            dt = t - 0.40
            z_d = 0.34 + 0.72 * dt - 0.5 * 3.5 * dt * dt
            if z_d > 0.015:
                _add_water_sphere(bm, (0.008, -0.006, z_d), 0.024, segs=8)

    # 5. Expanding concentric circular water ripple rings (3 waves fading out by frame 63)
    ring_specs = [
        (0.06, 0.96, 0.12, 0.88, 0.024),
        (0.24, 0.98, 0.08, 0.72, 0.019),
        (0.46, 0.98, 0.05, 0.52, 0.014),
    ]
    for (t_start, t_end, r_start, r_end, h_max) in ring_specs:
        if t_start <= t <= t_end:
            u = (t - t_start) / (t_end - t_start)
            r_center = r_start + (r_end - r_start) * (u ** 0.82)
            # Smooth birth & fade to zero thickness/height before frame 64
            amp = math.sin(u * math.pi) ** 0.7 * (1.0 - u) ** 0.65
            h_r = h_max * amp
            w_r = (0.045 + 0.035 * u) * (0.4 + 0.6 * amp)
            if h_r < 0.0012:
                continue
            n_th = 40
            # Toroidal half-wave crest cross-section resting on z=0
            prof = [
                (r_center - w_r, 0.0),
                (r_center - w_r * 0.42, h_r * 0.72),
                (r_center, h_r),
                (r_center + w_r * 0.42, h_r * 0.72),
                (r_center + w_r, 0.0),
            ]
            p_rings = []
            for rp, zp in prof:
                rp_c = max(0.005, rp)
                p_rings.append([
                    bm.verts.new((rp_c * math.cos(2 * math.pi * k / n_th), rp_c * math.sin(2 * math.pi * k / n_th), zp))
                    for k in range(n_th)
                ])
            for ri in range(len(p_rings) - 1):
                r0, r1 = p_rings[ri], p_rings[ri + 1]
                for k in range(n_th):
                    kn = (k + 1) % n_th
                    bm.faces.new((r0[k], r0[kn], r1[kn], r1[k])).smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()


def generate_rain_splash():
    print("--- Generating rain_splash_8x8.png (63 3D Cycles water frames + frame 64 empty) ---")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 6
    scene.cycles.samples = 16
    scene.cycles.max_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.use_denoising = False
    scene.render.resolution_x = RES
    scene.render.resolution_y = RES
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'

    # Studio environment reflecting bright crisp sky highlights onto glistening water surfaces
    world = bpy.data.worlds.new("SplashWorld")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    wbg.inputs['Color'].default_value = (0.76, 0.84, 0.92, 1.0)
    wbg.inputs['Strength'].default_value = 1.15
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    # Crisp directional highlight sun + soft rim key for liquid sparkle
    sun1 = bpy.data.lights.new("SplashKey", type='SUN')
    sun1.energy = 4.2; sun1.angle = math.radians(4.0); sun1.color = (1.0, 0.99, 0.96)
    o_s1 = bpy.data.objects.new("SplashKey", sun1)
    o_s1.rotation_euler = Euler((math.radians(38), math.radians(-18), math.radians(-35)))
    scene.collection.objects.link(o_s1)

    sun2 = bpy.data.lights.new("SplashRim", type='SUN')
    sun2.energy = 2.4; sun2.angle = math.radians(10.0); sun2.color = (0.85, 0.93, 1.0)
    o_s2 = bpy.data.objects.new("SplashRim", sun2)
    o_s2.rotation_euler = Euler((math.radians(52), math.radians(24), math.radians(140)))
    scene.collection.objects.link(o_s2)

    # Water shader: translucent glistening pale water with strong Fresnel bright white specular rims
    mat = bpy.data.materials.new("RainSplashWater")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new('ShaderNodeOutputMaterial')
    mix_sh = nt.nodes.new('ShaderNodeMixShader')
    transp = nt.nodes.new('ShaderNodeBsdfTransparent')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (0.84, 0.91, 0.96, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.06
    bsdf.inputs['IOR'].default_value = 1.333
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.85
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = 1.0
        bsdf.inputs['Coat Roughness'].default_value = 0.03

    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.42
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.38, 0.38, 0.38, 1.0)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (0.94, 0.94, 0.94, 1.0)
    nt.links.new(lw.outputs['Facing'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], mix_sh.inputs['Fac'])
    nt.links.new(transp.outputs['BSDF'], mix_sh.inputs[1])
    nt.links.new(bsdf.outputs['BSDF'], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs['Shader'], out_n.inputs['Surface'])

    # Long-lens slightly elevated 3/4 view looking cleanly at the splash puddle center
    cam = bpy.data.cameras.new("SplashCam")
    cam.type = 'ORTHO'
    cam.ortho_scale = 1.95
    cam_obj = bpy.data.objects.new("SplashCam", cam)
    cam_pos = Vector((0.0, -3.2, 2.25))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.14)) - cam_pos).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    mesh = bpy.data.meshes.new("SplashMesh")
    mesh.materials.append(mat)
    splash_obj = bpy.data.objects.new("SplashObj", mesh)
    scene.collection.objects.link(splash_obj)

    # Deterministic ballistic micro-droplets pinched from the 11 crown prongs
    rng = random.Random(901)
    droplets_spec = []
    for k in range(16):
        az = (2.0 * math.pi * k / 16.0) + rng.uniform(-0.18, 0.18)
        t0 = rng.uniform(0.14, 0.24)
        r0 = rng.uniform(0.18, 0.28)
        z0 = rng.uniform(0.16, 0.26)
        vr = rng.uniform(0.65, 1.35)
        vz = rng.uniform(0.55, 1.15)
        rad = rng.uniform(0.012, 0.022)
        droplets_spec.append((t0, az, r0, z0, vr, vz, rad))

    tmp_frame = "/tmp/ow_t5_splash_frame.png"
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    scene.render.filepath = tmp_frame

    frames = []
    for fi in range(64):
        if fi == 63:
            # Frame 64 MUST be completely empty!
            frames.append(np.zeros((RES, RES, 4), dtype=np.float32))
            continue

        t = fi / 63.0
        _build_rain_splash_mesh(mesh, t, droplets_spec)
        # Smooth tail opacity fadeout over frames 52..62 so disappearance into empty frame 64 is silky smooth
        tail_fade = 1.0 if fi < 52 else max(0.0, 1.0 - (fi - 51) / 12.0)

        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp_frame)
        arr = np.empty(RES * RES * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        bpy.data.images.remove(img)
        # Convert Blender bottom-up -> top-down
        fr = arr.reshape((RES, RES, 4))[::-1, :, :].copy()
        fr[:, :, 3] *= np.float32(tail_fade)
        frames.append(fr)

    if os.path.exists(tmp_frame):
        os.remove(tmp_frame)
    return pack_8x8_flipbook(frames, os.path.join(FX_DIR, "rain_splash_8x8.png"))


# ============================================================================
# 2. BLOOD_SPLATTER (Visceral, glossy wet dark-red horror burst -> settled wet splatter)
# ============================================================================

def generate_blood_splatter():
    """
    Truly gory, realistic horror blood splatter (NOT cartoon):
      - Frames 1-10: Violent directional burst with dark crimson mist, radial arterial streaks & flying droplets
      - Frames 11-28: Heavy irregular organic blots splat & lock onto the surface with sharp radial spines & satellite spatter
      - Frames 29-64: Thick pooled blood slowly oozes & drips downward under gravity with bulbous teardrop tips,
        settling into a glistening wet dark-oxblood splatter on frame 64!
      - Real 2.5D thickness height-field -> surface normals -> wet glossy specular highlights + deep venous color absorption!
    """
    print("--- Generating blood_splatter_8x8.png (64 frames, viscous wet horror splatter) ---")
    u = np.linspace(-1.0, 1.0, RES, dtype=np.float32)
    v = np.linspace(-1.0, 1.0, RES, dtype=np.float32)  # -1 = top of frame, +1 = bottom (gravity = +v!)
    xx, yy = np.meshgrid(u, v)

    # Impact origin slightly upper-left-of-center so gravity drips have generous downward space!
    ox, oy = np.float32(-0.06), np.float32(-0.16)
    dx0 = xx - ox
    dy0 = yy - oy
    rr0 = np.sqrt(dx0 * dx0 + dy0 * dy0)
    ang0 = np.arctan2(dy0, dx0)

    # Precompute static organic fluid roughness noise (for ragged splashed edges & pooled variation)
    z0 = np.full_like(xx, np.float32(1.5))
    n_rough = periodic_fbm_3d((xx + 1.0) * 3.5, (yy + 1.0) * 3.5, z0, 8, 8, 4, octaves=4, seed=911)
    n_fine = periodic_fbm_3d((xx + 1.0) * 9.0, (yy + 1.0) * 9.0, z0, 16, 16, 4, octaves=3, seed=923)

    # Edge safety margin so splatter stays cleanly inside frame bounds
    edge_m = (
        np.clip((0.96 - np.abs(xx)) / 0.08, 0.0, 1.0)
        * np.clip((0.96 - np.abs(yy)) / 0.08, 0.0, 1.0)
    ).astype(np.float32)

    rng = random.Random(666)

    # 1. Heavy primary impact globs (first 4 hit immediately on frame 1 so impact bursts on F1!)
    main_blobs = []
    for k in range(22):
        a = rng.uniform(0, 2 * math.pi)
        dist = rng.uniform(0.0, 0.36) ** 1.1
        bx = float(ox) + math.cos(a) * dist * rng.uniform(0.8, 1.3)
        by = float(oy) + math.sin(a) * dist * rng.uniform(0.8, 1.2)
        br = rng.uniform(0.065, 0.195) * (1.0 - 0.30 * (dist / 0.36))
        t_hit = 0.0 if k < 4 else rng.uniform(0.01, 0.14)
        lobes = rng.randint(4, 9)
        lobe_ph = rng.uniform(0, 6.28)
        thick = rng.uniform(0.65, 1.30)
        main_blobs.append((bx, by, br, t_hit, lobes, lobe_ph, thick))

    # 2. Organic asymmetric directional arterial streaks (22 varied cast-off tails, not uniform spokes!)
    streaks = []
    for k in range(22):
        # Cluster somewhat asymmetrically (upper-right & lower-left violence) for realistic impact angle!
        base_a = rng.choice([-0.5, 0.9, 2.3, -2.0]) + rng.uniform(-0.85, 0.85)
        r_start = rng.uniform(0.04, 0.18)
        r_end = rng.uniform(0.28, 0.84)
        end_x = float(ox) + math.cos(base_a) * r_end
        end_y = float(oy) + math.sin(base_a) * r_end
        if abs(end_x) > 0.88 or abs(end_y) > 0.88:
            r_end *= 0.70
        w_base = rng.uniform(0.010, 0.042)
        t_start = 0.0 if k < 5 else rng.uniform(0.01, 0.10)
        t_land = t_start + rng.uniform(0.08, 0.22)
        thick = rng.uniform(0.45, 0.98)
        streaks.append((base_a, r_start, r_end, w_base, t_start, t_land, thick))

    # 3. Satellite spatter droplets (110 crisp radial tear-shaped spatter dots scattered outward)
    satellites = []
    for k in range(110):
        a = rng.uniform(0, 2 * math.pi)
        dist = rng.uniform(0.16, 0.86)
        sx = float(ox) + math.cos(a) * dist
        sy = float(oy) + math.sin(a) * dist
        if abs(sx) > 0.90 or abs(sy) > 0.90:
            continue
        rad = rng.uniform(0.008, 0.032) * (1.0 - 0.35 * dist)
        elong = rng.uniform(1.3, 3.0)  # elongated along radial flight direction!
        t_land = rng.uniform(0.06, 0.28)
        thick = rng.uniform(0.45, 0.95)
        satellites.append((sx, sy, a, rad, elong, t_land, thick))

    # 4. Gravity drips slowly oozing downward (+Y) from the thickest pools over frames 20..64!
    drips = []
    for k in range(15):
        # Pick source near lower half of one of the main blobs
        bx, by, br, _, _, _, _ = main_blobs[k % len(main_blobs)]
        dx_s = bx + rng.uniform(-br * 0.55, br * 0.55)
        dy_s = by + rng.uniform(0.0, br * 0.45)
        drip_len = rng.uniform(0.22, min(0.72, 0.88 - dy_s))
        if drip_len < 0.10:
            continue
        w_trail = rng.uniform(0.010, 0.022)
        r_head = w_trail * rng.uniform(1.35, 1.85)
        t_begin = rng.uniform(0.22, 0.46)
        wobble_f = rng.uniform(6.0, 14.0)
        wobble_a = rng.uniform(0.004, 0.014)
        drips.append((dx_s, dy_s, drip_len, w_trail, r_head, t_begin, wobble_f, wobble_a))

    # Light directions for gleaming wet blood specular & subsurface rim
    # Main upper-left wet highlight light + subtle cool fill
    l1 = np.array([-0.48, -0.58, 0.66], dtype=np.float32)
    l1 /= np.linalg.norm(l1)
    h1 = l1 + np.array([0.0, 0.0, 1.0], dtype=np.float32)
    h1 /= np.linalg.norm(h1)

    l2 = np.array([0.55, -0.30, 0.78], dtype=np.float32)
    l2 /= np.linalg.norm(l2)
    h2 = l2 + np.array([0.0, 0.0, 1.0], dtype=np.float32)
    h2 /= np.linalg.norm(h2)

    frames = []
    for fi in range(64):
        t = fi / 63.0  # 0.0 at frame 1 -> 1.0 at frame 64

        # Thickness height-field H(x, y) in [0 .. ~1.5]
        H = np.zeros((RES, RES), dtype=np.float32)

        # Phase A: Violent airborne burst mist & flying arterial spray (starts immediately on F1!)
        if t < 0.42:
            mist_env = max(0.38, math.sin(min(1.0, (t + 0.04) / 0.16) * math.pi * 0.5)) * max(0.0, 1.0 - max(0.0, t - 0.10) / 0.32)
            r_wave = 0.06 + 0.72 * ((t + 0.02) / 0.44) ** 0.55
            radial_ray = np.clip(np.sin(ang0 * 11.0 + n_rough * 4.5) * 0.5 + 0.5, 0.0, 1.0)
            mist = np.exp(-((rr0 - r_wave * 0.42) / (0.14 + 0.35 * t)) ** 2) * radial_ray * n_fine
            H = np.maximum(H, mist * np.float32(0.55 * mist_env))

        # Phase B: Primary heavy organic impact blots (rapidly splat open, then stay permanently!)
        for (bx, by, br, t_hit, lobes, lph, thick) in main_blobs:
            if t < t_hit:
                continue
            grow = min(1.0, ((t - t_hit + 0.025) / 0.13) ** 0.55)
            dx = xx - np.float32(bx)
            dy = yy - np.float32(by)
            d = np.sqrt(dx * dx + dy * dy)
            ang = np.arctan2(dy, dx)
            # Scalloped organic splash silhouette perturbed by fluid roughness noise
            r_eff = np.float32(br * grow) * (
                np.float32(0.84)
                + np.float32(0.18) * np.sin(ang * lobes + lph)
                + np.float32(0.28) * (n_rough - np.float32(0.5))
            )
            # Rounded meniscus dome (steep wet edges, thick flat-ish pool interior)
            val = np.clip(1.0 - (d / np.maximum(r_eff, np.float32(1e-4))) ** 2, 0.0, 1.0)
            blob_h = np.power(val, np.float32(0.48)) * np.float32(thick * (0.65 + 0.35 * grow))
            H = np.maximum(H, blob_h)

        # Phase C: Directional radial velocity streaks / arterial cast-off spines
        for (a, r_s, r_e, wb, t_s, t_l, thick) in streaks:
            if t < t_s:
                continue
            prog = min(1.0, (t - t_s + 0.015) / max(0.02, t_l - t_s))
            r_cur = r_s + (r_e - r_s) * (prog ** 0.65)
            ca, sa = np.float32(math.cos(a)), np.float32(math.sin(a))
            # Project onto ray (along, perp)
            along = dx0 * ca + dy0 * sa
            perp = -dx0 * sa + dy0 * ca
            # Tapered spline from r_s to r_cur with bulbous splash tip!
            in_span = (along >= r_s) & (along <= r_cur)
            if not np.any(in_span):
                continue
            u_s = np.clip((along - r_s) / max(0.01, r_e - r_s), 0.0, 1.0)
            # Narrow neck widening slightly into a teardrop head at the tip
            w_local = np.float32(wb) * (
                np.float32(0.95) * (1.0 - 0.68 * u_s)
                + np.float32(0.65) * np.exp(-((along - r_cur) / 0.032) ** 2)
            )
            w_local *= np.float32(0.85) + np.float32(0.32) * n_fine
            # Pinch-off breaks along thin streak neck for hyper-real stringy blood filaments
            pinch = np.clip(1.0 - 0.45 * np.maximum(0.0, np.sin(u_s * 18.0 + a * 5.0)) * u_s, 0.25, 1.0)
            s_val = np.clip(1.0 - (perp / np.maximum(w_local * pinch, np.float32(0.002))) ** 2, 0.0, 1.0)
            s_val = np.where(in_span, np.power(s_val, np.float32(0.52)), np.float32(0.0))
            H = np.maximum(H, s_val * np.float32(thick))

        # Phase D: Elongated radial satellite droplets flying out and locking onto surface
        for (sx, sy, a, rad, elong, t_l, thick) in satellites:
            if t < t_l * 0.45:
                continue
            flight = min(1.0, (t - t_l * 0.45) / max(0.02, t_l * 0.55))
            # Fly radially from impact center out to final splat spot (sx, sy)
            cx = float(ox) + (sx - float(ox)) * (flight ** 0.75)
            cy = float(oy) + (sy - float(oy)) * (flight ** 0.75)
            ca, sa = np.float32(math.cos(a)), np.float32(math.sin(a))
            dlx = xx - np.float32(cx)
            dly = yy - np.float32(cy)
            p_a = dlx * ca + dly * sa
            p_p = -dlx * sa + dly * ca
            # More stretched while mid-air, slightly plumper once splatted
            el_cur = np.float32(elong * (1.35 - 0.35 * flight))
            r_cur = np.float32(rad * (0.72 + 0.28 * flight))
            dist2 = (p_a / (r_cur * el_cur)) ** 2 + (p_p / r_cur) ** 2
            d_val = np.clip(1.0 - dist2, 0.0, 1.0)
            H = np.maximum(H, np.power(d_val, np.float32(0.5)) * np.float32(thick))

        # Phase E: Slow viscous gravity drips oozing downward (+Y) after impact & settling on frame 64
        for (dx_s, dy_s, d_len, w_tr, r_hd, t_b, wf, wa) in drips:
            if t < t_b:
                continue
            # Smooth easing: accelerates slightly then slows as viscosity stops the drip by frame 64
            u_d = min(1.0, (t - t_b) / max(0.05, 0.96 - t_b))
            ease = 1.0 - (1.0 - u_d) ** 1.65
            y_head = dy_s + d_len * ease

            # Meandering narrow wet vertical track from dy_s down to y_head
            in_y = (yy >= dy_s) & (yy <= y_head)
            if np.any(in_y):
                rel_y = yy - np.float32(dy_s)
                cx_drip = np.float32(dx_s) + np.float32(wa) * np.sin(rel_y * np.float32(wf))
                # Track narrows slightly in middle, swells smoothly into bulbous teardrop drip head
                w_cur = np.float32(w_tr) * (np.float32(0.75) + np.float32(0.35) * np.clip(1.0 - rel_y / max(0.05, d_len), 0.0, 1.0))
                tr_val = np.clip(1.0 - ((xx - cx_drip) / w_cur) ** 2, 0.0, 1.0)
                tr_val = np.where(in_y, np.power(tr_val, np.float32(0.52)) * np.float32(0.68), np.float32(0.0))
                H = np.maximum(H, tr_val)

            # Bulbous glistening teardrop head at (cx_head, y_head)
            cx_hd = dx_s + wa * math.sin((y_head - dy_s) * wf)
            hd_d2 = ((xx - np.float32(cx_hd)) / np.float32(r_hd)) ** 2 + ((yy - np.float32(y_head)) / np.float32(r_hd * 1.38)) ** 2
            hd_val = np.power(np.clip(1.0 - hd_d2, 0.0, 1.0), np.float32(0.45)) * np.float32(1.12)
            H = np.maximum(H, hd_val)

        H *= edge_m
        # Crisp liquid surface-tension alpha edge (viscous blood forms sharp glossy beads, NOT blurry airbrush!)
        alpha = np.clip((H - np.float32(0.035)) / np.float32(0.11), 0.0, 1.0)
        # Subtle organic surface micro-ripples inside thick pools
        H_surf = H + (n_fine - np.float32(0.5)) * np.float32(0.06) * np.clip(H * 2.0, 0.0, 1.0)

        # Compute 3D wet liquid meniscus normals via Sobel/central finite differences of H_surf!
        gy, gx = np.gradient(H_surf)
        slope_scale = np.float32(28.0)
        nx = -gx * slope_scale
        ny = -gy * slope_scale
        nz = np.ones_like(nx)
        n_len = np.sqrt(nx * nx + ny * ny + nz * nz)
        nx /= n_len; ny /= n_len; nz /= n_len

        # Beer-Lambert deep blood color absorption:
        # Thin edges -> glowing translucent arterial crimson (0.48, 0.024, 0.016)
        # Thick pooled centers -> dark coagulating venous oxblood (0.095, 0.004, 0.005)
        thick_f = np.clip(H / np.float32(0.85), 0.0, 1.0)
        base_r = np.float32(0.48) * np.exp(-thick_f * np.float32(1.62)) + np.float32(0.035)
        base_g = np.float32(0.026) * np.exp(-thick_f * np.float32(2.2)) + np.float32(0.002)
        base_b = np.float32(0.018) * np.exp(-thick_f * np.float32(2.0)) + np.float32(0.003)

        # Diffuse wet shading
        ndotl1 = np.clip(nx * l1[0] + ny * l1[1] + nz * l1[2], 0.0, 1.0)
        ndotl2 = np.clip(nx * l2[0] + ny * l2[1] + nz * l2[2], 0.0, 1.0)
        diff = np.float32(0.32) + np.float32(0.68) * ndotl1 + np.float32(0.22) * ndotl2

        # Razor-sharp glossy wet specular highlights (fresh blood has IOR ~1.37, very glossy!)
        ndoth1 = np.clip(nx * h1[0] + ny * h1[1] + nz * h1[2], 0.0, 1.0)
        ndoth2 = np.clip(nx * h2[0] + ny * h2[1] + nz * h2[2], 0.0, 1.0)
        spec_sharp = (ndoth1 ** np.float32(42.0)) * np.float32(1.05) + (ndoth2 ** np.float32(36.0)) * np.float32(0.45)
        spec_broad = (ndoth1 ** np.float32(10.0)) * np.float32(0.18)
        # Slight Fresnel boost on curved wet droplet rims
        fres = np.power(np.clip(1.0 - nz, 0.0, 1.0), np.float32(2.5)) * np.float32(0.24)

        out = np.zeros((RES, RES, 4), dtype=np.float32)
        out[:, :, 0] = np.clip(base_r * diff + spec_sharp * np.float32(0.95) + spec_broad * np.float32(0.65) + fres * np.float32(0.42), 0.0, 1.0)
        out[:, :, 1] = np.clip(base_g * diff + spec_sharp * np.float32(0.82) + spec_broad * np.float32(0.18) + fres * np.float32(0.10), 0.0, 1.0)
        out[:, :, 2] = np.clip(base_b * diff + spec_sharp * np.float32(0.80) + spec_broad * np.float32(0.16) + fres * np.float32(0.10), 0.0, 1.0)
        out[:, :, 3] = alpha
        frames.append(out)

    return pack_8x8_flipbook(frames, os.path.join(FX_DIR, "blood_splatter_8x8.png"))


def main():
    generate_rain_splash()
    generate_blood_splatter()


if __name__ == "__main__":
    main()
