"""
Re-import every T2 .glb in Blender, audit triangles / KB / bounds / materials /
alphaMode / COLOR_0 / compression extensions, and render assets/previews/t2_trees.png
(1800x800) with all 7 models side by side + a 1.8 m tall grey scale box.

Usage:
    blender -b --python scripts/blender/verify_and_preview_t2.py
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
PREVIEW_PATH = os.path.join(REPO_ROOT, "assets", "previews", "t2_trees.png")

ASSETS = [
    ("tree_oak_1",  4000, 1536, (10.0, 14.0)),
    ("tree_oak_2",  4000, 1536, (10.0, 14.0)),
    ("tree_pine_1", 4000, 1536, (15.0, 20.0)),
    ("tree_pine_2", 4000, 1536, (15.0, 20.0)),
    ("tree_birch_1", 4000, 1536, (10.0, 12.0)),
    ("bush_1",      2000,  300, (1.2,  1.8)),
    ("grass_clump",  300,  300, (0.3,  0.5)),
]


def inspect_glb_json(glb_path: str):
    with open(glb_path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF", f"Not a valid GLB: {glb_path}"
    chunk_len, chunk_type = struct.unpack("<I4s", data[12:20])
    assert chunk_type == b"JSON"
    return json.loads(data[20:20 + chunk_len].decode("utf-8"))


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
    scene.cycles.glossy_bounces = 1
    scene.cycles.transparent_max_bounces = 16
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'None'

    # Side-by-side layout X positions (meters) so ALL 7 models + 1.8m scale box fit cleanly
    x_positions = {
        "tree_oak_1":   -21.0,
        "tree_oak_2":    -9.2,
        "tree_pine_1":    1.8,
        "tree_pine_2":   10.6,
        "tree_birch_1":  18.4,
        "bush_1":        24.6,
        "grass_clump":   26.8,
    }
    scale_box_x = 22.2  # 1.8m tall grey box clearly placed between birch and bush/grass

    print("\n================ T2 GLB AUDIT ================")
    all_ok = True
    results = []

    for asset_id, max_tris, max_kb, (min_h, max_h) in ASSETS:
        glb_path = os.path.join(MODELS_DIR, f"{asset_id}.glb")
        kb = os.path.getsize(glb_path) / 1024.0
        j = inspect_glb_json(glb_path)

        exts = j.get("extensionsUsed", [])
        has_bad_ext = any("draco" in e.lower() or "meshopt" in e.lower() for e in exts)

        # Check GLB materials & alphaMode
        mat_summary = []
        for m in j.get("materials", []):
            am = m.get("alphaMode", "OPAQUE")
            ds = m.get("doubleSided", False)
            ac = m.get("alphaCutoff", 0.5 if am == "MASK" else None)
            mat_summary.append(f"{m.get('name')}({am}" + (f"@{ac}" if ac is not None else "") + (",2S" if ds else "") + ")")

        # Check COLOR_0 in GLB mesh primitives
        prims = []
        for mesh_j in j.get("meshes", []):
            prims.extend(mesh_j.get("primitives", []))
        has_color0_glb = bool(prims) and all("COLOR_0" in p.get("attributes", {}) for p in prims)

        # Re-import into Blender
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=glb_path)
        imported = [o for o in bpy.data.objects if o not in before]
        mesh_objs = [o for o in imported if o.type == 'MESH']

        tris = 0
        min_z = 1e9
        max_z = -1e9
        min_x = 1e9
        max_x = -1e9
        r_min, r_max = 1e9, -1e9
        has_color0_bpy = False

        for o in mesh_objs:
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
            mat_w = o.matrix_world
            for v in o.data.vertices:
                wp = mat_w @ v.co
                min_z = min(min_z, wp.z)
                max_z = max(max_z, wp.z)
                min_x = min(min_x, wp.x)
                max_x = max(max_x, wp.x)
            if len(o.data.color_attributes) > 0:
                has_color0_bpy = True
                ca = o.data.color_attributes[0]
                for item in ca.data:
                    r_val = item.color[0]
                    if r_val < r_min:
                        r_min = r_val
                    if r_val > r_max:
                        r_max = r_val

        height = max_z - min_z
        width = max_x - min_x
        has_color0 = has_color0_glb and has_color0_bpy

        flags = []
        if tris > max_tris:
            flags.append(f"OVER_TRIS({tris}>{max_tris})")
        if kb > max_kb:
            flags.append(f"OVER_KB({kb:.1f}>{max_kb})")
        if not has_color0:
            flags.append("NO_COLOR_0")
        elif r_min > 0.02 or r_max < 0.88:
            flags.append(f"BAD_WIND_R({r_min:.2f}..{r_max:.2f})")
        if has_bad_ext:
            flags.append(f"BAD_EXT({exts})")
        if not (min_h - 0.15 <= height <= max_h + 0.15):
            flags.append(f"HEIGHT_OUT_OF_RANGE({height:.2f}m not in {min_h}-{max_h}m)")
        if flags:
            all_ok = False

        status = "OK" if not flags else "WARN: " + ", ".join(flags)
        print(
            f"  {asset_id:13s} | tris={tris:4d}/{max_tris:<4d} | {kb:6.1f}/{max_kb:<4d} KB | "
            f"H={height:5.2f}m W={width:5.2f}m minZ={min_z:+.3f} | "
            f"COLOR_0={'yes' if has_color0 else 'NO'} (R:{r_min:.2f}..{r_max:.2f}) | "
            f"mats=[{', '.join(mat_summary)}] | {status}"
        )
        results.append((asset_id, tris, round(kb), has_color0, height))

        # Disconnect glTF importer's auto-multiplied COLOR_0 from Base Color for preview rendering ONLY
        # (COLOR_0 encodes wind bend R=0..1, not albedo tint — the game shader reads COLOR_0 for wind.)
        for o in mesh_objs:
            for mat in o.data.materials:
                if not mat or not mat.use_nodes:
                    continue
                nt = mat.node_tree
                bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                if not bsdf:
                    continue
                bc_inp = bsdf.inputs['Base Color']
                if bc_inp.is_linked:
                    src_node = bc_inp.links[0].from_node
                    if src_node.type == 'MIX' and src_node.blend_type == 'MULTIPLY':
                        # Bypass vertex-color multiply and connect image texture directly to Base Color
                        tex_sock = None
                        for inp in src_node.inputs:
                            if inp.is_linked and inp.links[0].from_node.type == 'TEX_IMAGE':
                                tex_sock = inp.links[0].from_socket
                                break
                        if tex_sock is not None:
                            nt.links.new(tex_sock, bc_inp)

        # Place root objects at their preview X slot
        roots = [o for o in imported if o.parent is None]
        for r in roots:
            r.location.x += x_positions[asset_id]

    print(f"================ AUDIT COMPLETE (all_ok={all_ok}) ================\n")

    # Add light grey ground plane
    bpy.ops.mesh.primitive_plane_add(size=600.0, location=(2.0, 0.0, 0.0))
    ground = bpy.context.active_object
    ground.name = "PreviewGround"
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gbsdf = gmat.node_tree.nodes['Principled BSDF']
    gbsdf.inputs['Base Color'].default_value = (0.58, 0.59, 0.57, 1.0)
    gbsdf.inputs['Roughness'].default_value = 0.92
    ground.data.materials.append(gmat)

    # Add 1.8 m tall grey human-scale reference box (0.65m x 0.45m x 1.80m, bottom resting at z=0)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(scale_box_x, 0.0, 0.9))
    sbox = bpy.context.active_object
    sbox.name = "ScaleBox_1_8m"
    sbox.scale = (0.65, 0.45, 1.80)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    smat = bpy.data.materials.new("ScaleBoxMat")
    smat.use_nodes = True
    sbsdf = smat.node_tree.nodes['Principled BSDF']
    sbsdf.inputs['Base Color'].default_value = (0.28, 0.29, 0.31, 1.0)
    sbsdf.inputs['Roughness'].default_value = 0.65
    sbox.data.materials.append(smat)

    # Soft daylight sky + warm sun lighting
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    sky = wnt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_disc = False
    sky.sun_elevation = math.radians(36.0)
    sky.sun_rotation = math.radians(-38.0)
    sky.air_density = 1.1
    wbg.inputs['Strength'].default_value = 0.38
    wnt.links.new(sky.outputs['Color'], wbg.inputs['Color'])
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    sun_data = bpy.data.lights.new("DaylightSun", type='SUN')
    sun_data.energy = 3.2
    sun_data.angle = math.radians(2.8)
    sun_data.color = (1.0, 0.96, 0.89)
    sun_obj = bpy.data.objects.new("DaylightSun", sun_data)
    sun_obj.rotation_euler = Euler((math.radians(48), math.radians(12), math.radians(-34)))
    scene.collection.objects.link(sun_obj)

    # Camera framed cleanly across ALL 7 models + 1.8m scale box (X from -28 to +28, Z from 0 to 19.5)
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 40.0
    cam_data.clip_start = 0.5
    cam_data.clip_end = 500.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    cam_pos = Vector((0.6, -69.0, 9.2))
    target = Vector((0.6, 0.0, 8.8))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (target - cam_pos).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)
    scene.render.resolution_x = 1800
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.filepath = PREVIEW_PATH

    bpy.ops.render.render(write_still=True)
    print(f"Saved preview sheet: {PREVIEW_PATH} ({os.path.getsize(PREVIEW_PATH)//1024} KB)")


if __name__ == "__main__":
    main()
