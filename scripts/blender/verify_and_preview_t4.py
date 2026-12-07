"""
Re-import all 12 T4 .glb models in Blender, verify tris / KB / bounds / node names /
material names (`Window`, `Bulb`, `Mirror`, node `Leaf`), and render:
  - assets/previews/t4_props.jpg       (2000 x 1000, daylight, all 12 props + 1.8m scale box)
  - assets/previews/t4_props_night.jpg (1200 x 600, dim blue moonlight showcasing glowing Window & Bulb)

Usage:
    blender -b --python scripts/blender/verify_and_preview_t4.py
"""

import bpy
import json
import math
import os
import struct
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
MODELS_DIR = os.path.join(REPO_ROOT, "assets", "models")
PREV_DAY = os.path.join(REPO_ROOT, "assets", "previews", "t4_props.jpg")
PREV_NIGHT = os.path.join(REPO_ROOT, "assets", "previews", "t4_props_night.jpg")

# (id, max_tris, max_kb, required_mats, required_nodes)
ASSETS = [
    ("house_1",     5000, 800, ["Window"], []),
    ("house_2",     5000, 800, ["Window"], []),
    ("street_lamp", 2000, 300, ["Bulb"],   []),
    ("church_pew",  2000, 300, [],         []),
    ("church_arch", 3000, 400, [],         []),
    ("school_desk", 2000, 300, [],         []),
    ("bed",         2000, 300, [],         []),
    ("door",        2000, 300, [],         ["Leaf"]),
    ("car_1",       4000, 500, [],         []),
    ("bench",       2000, 300, [],         []),
    ("mirror",      1000, 200, ["Mirror"], []),
    ("bathtub",     2000, 300, [],         []),
]


def inspect_glb_json(glb_path: str):
    with open(glb_path, "rb") as f:
        data = f.read()
    magic, _, _ = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF"
    clen, ctype = struct.unpack("<I4s", data[12:20])
    assert ctype == b"JSON"
    return json.loads(data[20:20 + clen].decode("utf-8"))


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 6
    scene.cycles.samples = 32
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'None'

    # Clean 2-row studio showcase layout so BOTH massive architecture AND small interior props read crystal clear!
    # Back row (Y = +4.5): house_1, house_2, church_arch, street_lamp
    # Front row (Y = -7.5): car_1 (angled 3/4!), church_pew, bench, door (Leaf slightly ajar in preview? keep closed or slight!),
    #                       ScaleBox_1.8m, bed (angled 3/4), school_desk (angled), bathtub, mirror
    placements = {
        "house_1":     (-11.2,  5.5, 0.0,  math.radians(8)),
        "house_2":     (  0.0,  5.5, 0.0,  math.radians(-6)),
        "church_arch": ( 10.4,  5.5, 0.0,  math.radians(-10)),
        "street_lamp": ( -5.5, -1.6, 0.0,  0.0),

        "car_1":       (-10.0, -6.2, 0.0,  math.radians(28)),
        "church_pew":  ( -5.0, -6.8, 0.0,  math.radians(10)),
        "bench":       ( -1.3, -6.8, 0.0,  math.radians(8)),
        "door":        (  1.2, -6.8, 0.0,  math.radians(6)),
        # ScaleBox at (2.8, -6.8)
        "bed":         (  4.7, -6.4, 0.0,  math.radians(-20)),
        "school_desk": (  7.0, -6.8, 0.0,  math.radians(-28)),
        "bathtub":     (  9.2, -6.7, 0.0,  math.radians(-18)),
        "mirror":      ( 11.1, -6.8, 0.0,  math.radians(-14)),
    }

    print("\n================ T4 GLB AUDIT ================")
    all_ok = True
    imported_roots = {}

    for asset_id, max_tris, max_kb, req_mats, req_nodes in ASSETS:
        glb_path = os.path.join(MODELS_DIR, f"{asset_id}.glb")
        kb = os.path.getsize(glb_path) / 1024.0
        j = inspect_glb_json(glb_path)

        exts = j.get("extensionsUsed", [])
        has_bad_ext = any("draco" in e.lower() or "meshopt" in e.lower() for e in exts)

        glb_nodes = [n.get("name", "") for n in j.get("nodes", [])]
        glb_mats = [m.get("name", "") for m in j.get("materials", [])]

        # Verify Mirror metallic/roughness & Window/Bulb emissive in GLB JSON
        mat_checks_ok = True
        for m in j.get("materials", []):
            mn = m.get("name", "")
            if mn == "Mirror":
                pbr = m.get("pbrMetallicRoughness", {})
                # glTF 2.0 spec default metallicFactor is 1.0 (omitted when equal to 1.0)
                if abs(pbr.get("metallicFactor", 1.0) - 1.0) > 0.01 or abs(pbr.get("roughnessFactor", 1.0) - 0.05) > 0.01:
                    mat_checks_ok = False
            if mn in ("Window", "Bulb"):
                ef = m.get("emissiveFactor", [0, 0, 0])
                if max(ef) < 0.5:
                    mat_checks_ok = False

        # Re-import into Blender
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=glb_path)
        imported = [o for o in bpy.data.objects if o not in before]
        mesh_objs = [o for o in imported if o.type == 'MESH']

        tris = 0
        min_z, max_z = 1e9, -1e9
        min_x, max_x = 1e9, -1e9
        min_y, max_y = 1e9, -1e9
        for o in mesh_objs:
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
            mw = o.matrix_world
            for v in o.data.vertices:
                wp = mw @ v.co
                min_z = min(min_z, wp.z); max_z = max(max_z, wp.z)
                min_x = min(min_x, wp.x); max_x = max(max_x, wp.x)
                min_y = min(min_y, wp.y); max_y = max(max_y, wp.y)

        # Extra check for door `Leaf` hinge pivot
        leaf_note = ""
        if asset_id == "door":
            leaf_obj = next((o for o in imported if o.name == "Leaf"), None)
            if leaf_obj is not None:
                # Verify Leaf local X spans ~0.0..0.85 (hinge at local X=0!)
                lx = [v.co.x for v in leaf_obj.data.vertices]
                leaf_note = f" LeafLocalX=({min(lx):.3f}..{max(lx):.3f})"
            else:
                leaf_note = " MISSING_LEAF"

        missing_mats = [rm for rm in req_mats if rm not in glb_mats]
        missing_nodes = [rn for rn in req_nodes if rn not in glb_nodes]

        flags = []
        if tris > max_tris:
            flags.append(f"OVER_TRIS({tris}>{max_tris})")
        if kb > max_kb:
            flags.append(f"OVER_KB({kb:.1f}>{max_kb})")
        if has_bad_ext:
            flags.append(f"BAD_EXT({exts})")
        if missing_mats:
            flags.append(f"MISSING_MATS({missing_mats})")
        if missing_nodes:
            flags.append(f"MISSING_NODES({missing_nodes})")
        if not mat_checks_ok:
            flags.append("BAD_MAT_PROPS")
        if abs(min_z) > 0.03:
            flags.append(f"MINZ({min_z:+.3f})")
        if flags:
            all_ok = False

        status = "OK" if not flags else "WARN: " + ", ".join(flags)
        print(
            f"  {asset_id:12s} | tris={tris:4d}/{max_tris:<4d} | {kb:5.1f}/{max_kb:<3d} KB | "
            f"dim=({max_x-min_x:4.2f}x{max_y-min_y:4.2f}x{max_z-min_z:4.2f}m) minZ={min_z:+.3f} | "
            f"nodes={glb_nodes} | mats={glb_mats}{leaf_note} | {status}"
        )

        # Place imported root objects into studio layout
        px, py, pz, yaw = placements[asset_id]
        roots = [o for o in imported if o.parent is None]
        for r in roots:
            r.location.x += px
            r.location.y += py
            r.location.z += pz
            r.rotation_euler.z += yaw
        imported_roots[asset_id] = imported

    print(f"================ AUDIT COMPLETE (all_ok={all_ok}) ================\n")

    # Light grey studio ground plane
    bpy.ops.mesh.primitive_plane_add(size=400.0, location=(0.0, 0.0, 0.0))
    ground = bpy.context.active_object
    ground.name = "PreviewGround"
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gbsdf = gmat.node_tree.nodes['Principled BSDF']
    gbsdf.inputs['Base Color'].default_value = (0.56, 0.57, 0.55, 1.0)
    gbsdf.inputs['Roughness'].default_value = 0.90
    ground.data.materials.append(gmat)

    # 1.8 m tall grey human-scale reference box in front row right next to door & bed
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(2.85, -6.8, 0.90))
    sbox = bpy.context.active_object
    sbox.name = "ScaleBox_1_8m"
    sbox.scale = (0.55, 0.38, 1.80)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smat = bpy.data.materials.new("ScaleBoxMat")
    smat.use_nodes = True
    sbsdf = smat.node_tree.nodes['Principled BSDF']
    sbsdf.inputs['Base Color'].default_value = (0.32, 0.33, 0.35, 1.0)
    sbsdf.inputs['Roughness'].default_value = 0.65
    sbox.data.materials.append(smat)

    # ---- RENDER 1: DAYLIGHT PREVIEW (2000 x 1000 JPG, q=85) ----
    world = bpy.data.worlds.new("DayWorld")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    sky = wnt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_disc = False
    sky.sun_elevation = math.radians(38.0)
    sky.sun_rotation = math.radians(-35.0)
    sky.air_density = 1.1
    wbg.inputs['Strength'].default_value = 0.36
    wnt.links.new(sky.outputs['Color'], wbg.inputs['Color'])
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    sun_data = bpy.data.lights.new("DaySun", type='SUN')
    sun_data.energy = 3.0
    sun_data.angle = math.radians(2.5)
    sun_data.color = (1.0, 0.96, 0.90)
    sun_obj = bpy.data.objects.new("DaySun", sun_data)
    sun_obj.rotation_euler = Euler((math.radians(46), math.radians(14), math.radians(-32)))
    scene.collection.objects.link(sun_obj)

    cam_data = bpy.data.cameras.new("DayCam")
    cam_data.lens = 38.0
    cam_data.clip_start = 0.2
    cam_data.clip_end = 500.0
    cam_obj = bpy.data.objects.new("DayCam", cam_data)
    # Elevated 3/4 wide view framing all 12 props + 1.8m scale box with generous margins
    cam_pos = Vector((0.3, -34.2, 8.0))
    target = Vector((0.3, -0.5, 3.3))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (target - cam_pos).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    os.makedirs(os.path.dirname(PREV_DAY), exist_ok=True)
    scene.render.resolution_x = 2000
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 85
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.filepath = PREV_DAY
    bpy.ops.render.render(write_still=True)
    print(f"Saved daylight preview: {PREV_DAY} ({os.path.getsize(PREV_DAY)//1024} KB)")

    # ---- RENDER 2: NIGHT PREVIEW (1200 x 600 JPG, q=85) showing glowing Window & Bulb ----
    # Switch to dim blue moonlit sky + faint cool moon directional light
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    wbg.inputs['Color'].default_value = (0.035, 0.065, 0.145, 1.0)
    wbg.inputs['Strength'].default_value = 0.24
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    sun_data.energy = 0.28
    sun_data.color = (0.48, 0.64, 1.0)
    sun_obj.rotation_euler = Euler((math.radians(52), math.radians(-18), math.radians(28)))

    # Frame closer on house_1, street_lamp, house_2, car_1, bench so glowing Windows & Bulb shine dramatically!
    cam_data.lens = 36.0
    cam_pos_n = Vector((-5.5, -21.0, 4.2))
    target_n = Vector((-5.2, 2.5, 3.4))
    cam_obj.location = cam_pos_n
    cam_obj.rotation_euler = (target_n - cam_pos_n).to_track_quat('-Z', 'Y').to_euler()

    scene.cycles.samples = 48
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 600
    scene.render.filepath = PREV_NIGHT
    bpy.ops.render.render(write_still=True)
    print(f"Saved night preview: {PREV_NIGHT} ({os.path.getsize(PREV_NIGHT)//1024} KB)")


if __name__ == "__main__":
    main()
