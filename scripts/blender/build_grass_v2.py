"""
Part A: Build grass_clump v2 — wider (~1.2 m across), much denser (56 crossed arching
alpha cards spread uniformly across the full disc with no bare centre, plus taller seed stalks),
fresh green to slightly dry yellow tips, COLOR_0.r wind (0 root -> 1 tip), MASK alpha, double sided,
<= 600 tris, <= 300 KB.

Usage:
    blender -b --python scripts/blender/build_grass_v2.py
"""

import bpy
import bmesh
import json
import math
import os
import random
import struct
import sys
import numpy as np
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_GLB = os.path.join(REPO_ROOT, "assets", "models", "grass_clump.glb")
TEX_DIR = "/tmp/ow_t2_textures"
ATLAS_PATH = os.path.join(TEX_DIR, "leaf_grass_v2_atlas.png")
CHECK_IMG = "/tmp/grass_v2_check.png"

os.makedirs(TEX_DIR, exist_ok=True)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from t2_textures import setup_atlas_studio, make_leaf_shader, postprocess_atlas_png
from t2_tree_gen import PlantBuilder, export_glb


def render_grass_v2_atlas(out_path: str, res: int = 512):
    """
    Render 4 rich vertical meadow grass strips (with 11-13 tapered arched blades per strip,
    fresh green bases/mids transitioning to subtle sunlit dry yellow tips, plus feathery
    seed stalks in strips 1 and 3).
    """
    setup_atlas_studio(res=res, ortho_scale=2.0)
    rng = random.Random(7702)

    # Rich, natural meadow palettes: deep root -> vibrant green -> warm slightly dry yellow-green tips
    palettes = [
        ((0.032, 0.095, 0.018), (0.145, 0.285, 0.048), (0.28, 0.34, 0.085)),  # lush fresh green -> warm tip
        ((0.026, 0.080, 0.016), (0.115, 0.240, 0.042), (0.22, 0.29, 0.070)),  # deep meadow green
        ((0.048, 0.115, 0.022), (0.205, 0.330, 0.058), (0.36, 0.35, 0.105)),  # sunlit fresh-yellow tip
        ((0.085, 0.105, 0.032), (0.285, 0.265, 0.092), (0.42, 0.36, 0.140)),  # dry golden straw blade
    ]
    blade_mats = [make_leaf_shader(f"GrassV2_{i}", *p, roughness=0.46) for i, p in enumerate(palettes)]
    seed_mat = make_leaf_shader(
        "GrassSeedHead",
        (0.24, 0.25, 0.09),
        (0.46, 0.40, 0.16),
        (0.52, 0.46, 0.20),
        roughness=0.58,
    )

    strip_centers = [-0.75, -0.25, 0.25, 0.75]
    for si, sx in enumerate(strip_centers):
        has_seeds = (si in (1, 3))
        n_blades = 12
        for bi in range(n_blades):
            bx = sx + rng.uniform(-0.175, 0.175)
            h = rng.uniform(0.95, 1.58) if has_seeds else rng.uniform(1.05, 1.82)
            w = rng.uniform(0.030, 0.052)
            lean = rng.uniform(-0.18, 0.18)
            if abs((bx + lean) - sx) > 0.225:
                lean = -lean * 0.55

            bm = bmesh.new()
            uv_layer = bm.loops.layers.uv.new("UVMap")
            segs = 10
            rows = []
            for iy in range(segs + 1):
                t = iy / segs
                cur_x = bx + lean * (t ** 1.65)
                cur_y = -0.99 + t * h
                # Slight mid-blade fullness tapering to razor-sharp tip
                half_w = w * 0.5 * ((1.0 - t) ** 0.72) * (0.92 + 0.18 * math.sin(t * math.pi))
                z_cur = bi * 0.012 + math.sin(t * math.pi) * 0.005
                vl = bm.verts.new((cur_x - half_w, cur_y, z_cur))
                vr = bm.verts.new((cur_x + half_w, cur_y, z_cur))
                rows.append((vl, vr, t))
            for iy in range(segs):
                l0, r0, t0 = rows[iy]
                l1, r1, t1 = rows[iy + 1]
                f = bm.faces.new((l0, r0, r1, l1))
                f.smooth = True
                for lp, uv in zip(f.loops, [(0, t0), (1, t0), (1, t1), (0, t1)]):
                    lp[uv_layer].uv = uv

            mesh = bpy.data.meshes.new(f"GrassV2B_{si}_{bi}")
            bm.to_mesh(mesh)
            bm.free()
            # Vary green to dry yellow (~15% golden dry blades, rest rich varied greens)
            mi = 3 if rng.random() < 0.15 else rng.choice([0, 0, 1, 2])
            mesh.materials.append(blade_mats[mi])
            bpy.context.collection.objects.link(bpy.data.objects.new(f"GrassV2B_{si}_{bi}", mesh))

        # Add 2 taller slender seed stalks with realistic foxtail/panicle seed heads in strips 1 & 3
        if has_seeds:
            for ki in range(2):
                bx = sx + (-0.065 if ki == 0 else 0.075) + rng.uniform(-0.02, 0.02)
                stalk_h = rng.uniform(1.74, 1.92)
                lean = rng.uniform(-0.09, 0.09)
                bm_st = bmesh.new()
                uv_st = bm_st.loops.layers.uv.new("UVMap")
                segs = 10
                rows = []
                for iy in range(segs + 1):
                    t = iy / segs
                    cx = bx + lean * (t ** 1.8)
                    cy = -0.99 + t * stalk_h
                    hw = 0.0085 * (1.0 - 0.35 * t)
                    zc = (n_blades + ki) * 0.012 + 0.02
                    rows.append((bm_st.verts.new((cx - hw, cy, zc)), bm_st.verts.new((cx + hw, cy, zc)), t))
                for iy in range(segs):
                    l0, r0, t0 = rows[iy]
                    l1, r1, t1 = rows[iy + 1]
                    f = bm_st.faces.new((l0, r0, r1, l1))
                    for lp, uv in zip(f.loops, [(0, t0), (1, t0), (1, t1), (0, t1)]):
                        lp[uv_st].uv = uv
                m_st = bpy.data.meshes.new(f"SeedStalk_{si}_{ki}")
                bm_st.to_mesh(m_st); bm_st.free()
                m_st.materials.append(blade_mats[2])
                bpy.context.collection.objects.link(bpy.data.objects.new(f"SeedStalk_{si}_{ki}", m_st))

                # Panicle / spikelet seed plume along top 22% of stalk
                bm_hd = bmesh.new()
                uv_hd = bm_hd.loops.layers.uv.new("UVMap")
                for sp in range(11):
                    u = sp / 10.0
                    t_s = 0.76 + 0.24 * u
                    cx = bx + lean * (t_s ** 1.8)
                    cy = -0.99 + t_s * stalk_h
                    env = math.sin(u * math.pi) ** 0.65 * 0.75 + 0.25
                    for side in (-1, 1):
                        ang = side * rng.uniform(0.32, 0.62)
                        s_len = rng.uniform(0.042, 0.068) * env
                        s_wid = 0.011 * env
                        dx = math.sin(ang) * s_len
                        dy = math.cos(ang) * s_len
                        px = -math.cos(ang) * s_wid
                        py = math.sin(ang) * s_wid
                        zc = (n_blades + ki) * 0.012 + 0.028 + sp * 0.001
                        v0 = bm_hd.verts.new((cx, cy, zc))
                        v1 = bm_hd.verts.new((cx + dx * 0.55 + px, cy + dy * 0.55 + py, zc))
                        v2 = bm_hd.verts.new((cx + dx, cy + dy, zc))
                        v3 = bm_hd.verts.new((cx + dx * 0.55 - px, cy + dy * 0.55 - py, zc))
                        f = bm_hd.faces.new((v0, v1, v2, v3))
                        for lp, uv in zip(f.loops, [(0.5, 0), (1, 0.5), (0.5, 1), (0, 0.5)]):
                            lp[uv_hd].uv = uv
                m_hd = bpy.data.meshes.new(f"SeedHead_{si}_{ki}")
                bm_hd.to_mesh(m_hd); bm_hd.free()
                m_hd.materials.append(seed_mat)
                bpy.context.collection.objects.link(bpy.data.objects.new(f"SeedHead_{si}_{ki}", m_hd))

    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    postprocess_atlas_png(out_path, res)
    print(f"Rendered grass v2 atlas: {out_path} ({os.path.getsize(out_path)//1024} KB)")


def build_grass_v2():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Create MASK double-sided leaf material pointing to grass v2 atlas
    mat = bpy.data.materials.new("Grass_grass_clump")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 0.54
    img = bpy.data.images.load(ATLAS_PATH, check_existing=True)
    img.colorspace_settings.name = 'sRGB'
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    math_node = nt.nodes.new('ShaderNodeMath')
    math_node.operation = 'GREATER_THAN'
    math_node.inputs[1].default_value = 0.44
    nt.links.new(tex.outputs['Alpha'], math_node.inputs[0])
    nt.links.new(math_node.outputs['Value'], bsdf.inputs['Alpha'])

    rng = random.Random(7703)
    pb = PlantBuilder("grass_clump", bark_mat=None, leaf_mat=mat, approx_height=0.50, approx_radius=0.60)

    # 56 crossed arching grass cards spread uniformly across the full 1.2 m disc (golden-angle Fibonacci disc!)
    # Zero bare center! 56 cards x 4 segs (8 tris) = 448 tris (<= 600 tris budget!)
    n_cards = 56
    disc_r = 0.46  # origins up to r=0.46m + outward arch (~0.14m) => full diameter ~1.20m!
    golden_angle = 2.39996323

    for i in range(n_cards):
        frac = (i + 0.30) / n_cards
        r = disc_r * math.sqrt(frac)
        az = i * golden_angle + rng.uniform(-0.22, 0.22)
        ox = math.cos(az) * r
        oy = math.sin(az) * r

        # Mix of crossing angles so cards intersect richly from EVERY direction (no parallel flat look)
        if i % 3 == 0:
            yaw = az + rng.uniform(-0.35, 0.35)
        elif i % 3 == 1:
            yaw = az + math.pi * 0.48 + rng.uniform(-0.35, 0.35)
        else:
            yaw = rng.uniform(0.0, 2.0 * math.pi)

        # ~14 cards (~25%) are taller delicate seed-stalk strips (strips 1 & 3), ~42 are dense meadow blade strips
        is_seed = (i % 4 == 1)
        if is_seed:
            strip_idx = 1 if (i % 8 == 1) else 3
            h = rng.uniform(0.42, 0.50) * (1.0 - 0.12 * (r / disc_r))
            w = rng.uniform(0.22, 0.28)
            tilt = rng.uniform(0.06, 0.22)
            droop = rng.uniform(0.18, 0.34)
        else:
            strip_idx = 0 if (i % 2 == 0) else 2
            # Slightly taller near center, gently arching lower at outer rim for lush natural mound
            h = rng.uniform(0.34, 0.44) * (1.04 - 0.14 * (r / disc_r))
            w = rng.uniform(0.24, 0.32)
            tilt = rng.uniform(0.08, 0.32)
            droop = rng.uniform(0.18, 0.42)

        pb.add_grass_card(
            origin=Vector((ox, oy, 0.0)),
            yaw=yaw,
            tilt_out=tilt,
            height=h,
            width=w,
            strip_idx=strip_idx,
            segs=4,
            droop=droop,
            flip_u=(rng.random() < 0.5),
            phase=(i * 0.11) % 1.0,
            mat_idx=0,
        )

    obj = pb.finalize_object()
    export_glb(obj, OUT_GLB)


def verify_and_preview_grass():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with open(OUT_GLB, "rb") as f:
        data = f.read()
    clen = struct.unpack("<I", data[12:16])[0]
    j = json.loads(data[20:20 + clen])
    kb = os.path.getsize(OUT_GLB) / 1024.0
    prim = j["meshes"][0]["primitives"][0]
    mat_j = j["materials"][0]

    bpy.ops.import_scene.gltf(filepath=OUT_GLB)
    o = next(x for x in bpy.data.objects if x.type == 'MESH')
    o.data.calc_loop_triangles()
    tris = len(o.data.loop_triangles)
    xs = [v.co.x for v in o.data.vertices]
    ys = [v.co.y for v in o.data.vertices]
    zs = [v.co.z for v in o.data.vertices]
    rvals = [d.color[0] for d in o.data.color_attributes[0].data]
    print(
        f"GRASS V2 AUDIT: tris={tris}/600 | kb={kb:.1f}/300 | "
        f"W={max(xs)-min(xs):.2f}m D={max(ys)-min(ys):.2f}m H={max(zs)-min(zs):.2f}m minZ={min(zs):+.3f} | "
        f"COLOR_0={'COLOR_0' in prim['attributes']} (R:{min(rvals):.2f}..{max(rvals):.2f}) | "
        f"alphaMode={mat_j.get('alphaMode')} doubleSided={mat_j.get('doubleSided')}"
    )

    # Disconnect glTF vertex-color multiply for true-color visual check render
    for mat in o.data.materials:
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        bc = bsdf.inputs['Base Color']
        if bc.is_linked and bc.links[0].from_node.type == 'MIX':
            src = bc.links[0].from_node
            for inp in src.inputs:
                if inp.is_linked and inp.links[0].from_node.type == 'TEX_IMAGE':
                    nt.links.new(inp.links[0].from_socket, bc)
                    break

    # Quick studio check render to /tmp/grass_v2_check.png
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 6
    scene.cycles.samples = 24
    scene.cycles.transparent_max_bounces = 16
    scene.view_settings.view_transform = 'AgX'

    bpy.ops.mesh.primitive_plane_add(size=10.0, location=(0, 0, 0))
    g = bpy.context.active_object
    gm = bpy.data.materials.new("G"); gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.28, 0.24, 0.18, 1.0)
    g.data.materials.append(gm)

    world = bpy.data.worlds.new("W"); scene.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.72, 0.78, 0.85, 1.0)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.65
    sun = bpy.data.lights.new("S", type='SUN'); sun.energy = 2.8; sun.angle = math.radians(3)
    so = bpy.data.objects.new("S", sun); so.rotation_euler = Euler((math.radians(42), 0, math.radians(-30)))
    scene.collection.objects.link(so)

    cam = bpy.data.cameras.new("C"); cam.lens = 42.0
    co = bpy.data.objects.new("C", cam)
    co.location = Vector((0.0, -2.0, 0.95))
    co.rotation_euler = (Vector((0, 0, 0.18)) - co.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(co); scene.camera = co

    scene.render.resolution_x = 800; scene.render.resolution_y = 500
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = CHECK_IMG
    bpy.ops.render.render(write_still=True)


def main():
    render_grass_v2_atlas(ATLAS_PATH, res=512)
    build_grass_v2()
    verify_and_preview_grass()


if __name__ == "__main__":
    main()
