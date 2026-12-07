"""
Generate procedural tileable bark textures (albedo + normal) and 3D-modeled
top-down orthographic leaf/needle/grass atlases for T2 (trees and plants).

Run headless:
    blender -b --python scripts/blender/t2_textures.py

Outputs are written to /tmp/ow_t2_textures/ (kept outside git; embedded into GLBs).
"""

import bpy
import bmesh
import math
import os
import random
import numpy as np
from mathutils import Vector, Euler, Matrix

OUT_DIR = "/tmp/ow_t2_textures"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 6  # Be gentle with host CPU/memory
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'


def dilate_alpha_edges(rgba: np.ndarray, iterations: int = 4) -> np.ndarray:
    """Bleed RGB of opaque pixels 4px into transparent border, flatten remaining transparent pixels for compact PNG."""
    out = rgba.copy()
    rgb = out[:, :, :3].copy()
    alpha = out[:, :, 3]
    mask = alpha > 0.08
    avg_col = rgb[mask].mean(axis=0) if np.any(mask) else np.array([0.1, 0.2, 0.05], dtype=np.float32)
    for _ in range(iterations):
        acc_rgb = np.zeros_like(rgb)
        acc_cnt = np.zeros(alpha.shape, dtype=np.float32)
        for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]:
            shifted_m = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            shifted_c = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            if dy == -1:
                shifted_m[-1, :] = False
            elif dy == 1:
                shifted_m[0, :] = False
            if dx == -1:
                shifted_m[:, -1] = False
            elif dx == 1:
                shifted_m[:, 0] = False
            acc_rgb += shifted_c * shifted_m[:, :, None]
            acc_cnt += shifted_m.astype(np.float32)
        fill = (~mask) & (acc_cnt > 0)
        if not np.any(fill):
            break
        rgb[fill] = acc_rgb[fill] / acc_cnt[fill, None]
        mask = mask | fill
    rgb[~mask] = avg_col
    out[:, :, :3] = rgb
    return out


def postprocess_atlas_png(filepath: str, size: int):
    """Apply alpha edge dilation and save compact PNG."""
    img = bpy.data.images.load(filepath)
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    rgba = arr.reshape((h, w, 4))
    rgba = dilate_alpha_edges(rgba, iterations=4)
    img.pixels.foreach_set(rgba.ravel())
    scene = bpy.context.scene
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    scene.render.image_settings.compression = 100
    img.save_render(filepath, scene=scene)
    bpy.data.images.remove(img)


# ============================================================================
# 1. PROCEDURAL TILEABLE BARK TEXTURES (Baked on a 2D torus-mapped / 4D-noise plane)
# ============================================================================

def build_seamless_4d_coords(nt, scale_x=4.0, scale_y=4.0, loc=(0, 0)):
    """
    Create seamless 2D-tiling 4D coordinates from UV (u, v) by mapping:
      X = cos(2*pi*u) * r_x, Y = sin(2*pi*u) * r_x
      Z = cos(2*pi*v) * r_y, W = sin(2*pi*v) * r_y
    Wait: Blender's 4D Noise/Voronoi takes Vector(X,Y,Z) + W!
    So mapping (u,v) onto a 4D torus gives 100% mathematically seamless tiling!
    """
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['UV'], sep.inputs['Vector'])

    two_pi = 2.0 * math.pi

    # u * 2pi -> cos, sin
    mu = nt.nodes.new('ShaderNodeMath')
    mu.operation = 'MULTIPLY'
    mu.inputs[1].default_value = two_pi
    nt.links.new(sep.outputs['X'], mu.inputs[0])

    cu = nt.nodes.new('ShaderNodeMath')
    cu.operation = 'COSINE'
    nt.links.new(mu.outputs['Value'], cu.inputs[0])
    su = nt.nodes.new('ShaderNodeMath')
    su.operation = 'SINE'
    nt.links.new(mu.outputs['Value'], su.inputs[0])

    # Scale cos/sin by scale_x / (2*pi)
    rx = scale_x / two_pi
    cu_s = nt.nodes.new('ShaderNodeMath')
    cu_s.operation = 'MULTIPLY'
    cu_s.inputs[1].default_value = rx
    nt.links.new(cu.outputs['Value'], cu_s.inputs[0])

    su_s = nt.nodes.new('ShaderNodeMath')
    su_s.operation = 'MULTIPLY'
    su_s.inputs[1].default_value = rx
    nt.links.new(su.outputs['Value'], su_s.inputs[0])

    # v * 2pi -> cos, sin
    mv = nt.nodes.new('ShaderNodeMath')
    mv.operation = 'MULTIPLY'
    mv.inputs[1].default_value = two_pi
    nt.links.new(sep.outputs['Y'], mv.inputs[0])

    cv = nt.nodes.new('ShaderNodeMath')
    cv.operation = 'COSINE'
    nt.links.new(mv.outputs['Value'], cv.inputs[0])
    sv = nt.nodes.new('ShaderNodeMath')
    sv.operation = 'SINE'
    nt.links.new(mv.outputs['Value'], sv.inputs[0])

    ry = scale_y / two_pi
    cv_s = nt.nodes.new('ShaderNodeMath')
    cv_s.operation = 'MULTIPLY'
    cv_s.inputs[1].default_value = ry
    nt.links.new(cv.outputs['Value'], cv_s.inputs[0])

    sv_s = nt.nodes.new('ShaderNodeMath')
    sv_s.operation = 'MULTIPLY'
    sv_s.inputs[1].default_value = ry
    nt.links.new(sv.outputs['Value'], sv_s.inputs[0])

    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(cu_s.outputs['Value'], comb.inputs['X'])
    nt.links.new(su_s.outputs['Value'], comb.inputs['Y'])
    nt.links.new(cv_s.outputs['Value'], comb.inputs['Z'])

    # CombineXYZ output = Vector(X,Y,Z), sv_s output = W
    return comb.outputs['Vector'], sv_s.outputs['Value']


def make_bark_material(species: str):
    """Build procedural seamless bark shader outputting realistic albedo + bump height."""
    mat = bpy.data.materials.new(f"BarkBake_{species}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    if species == 'oak':
        # Rugged, deeply furrowed vertical fibrous grey-brown oak bark
        vec_furrow, w_furrow = build_seamless_4d_coords(nt, scale_x=28.0, scale_y=4.5)
        vec_fine, w_fine = build_seamless_4d_coords(nt, scale_x=65.0, scale_y=14.0)
        vec_moss, w_moss = build_seamless_4d_coords(nt, scale_x=7.0, scale_y=6.0)

        # Heavy multi-octave warp so ridges look like real torn bark, not Voronoi polygons
        n_warp = nt.nodes.new('ShaderNodeTexNoise')
        n_warp.noise_dimensions = '4D'
        n_warp.inputs['Scale'].default_value = 1.9
        n_warp.inputs['Detail'].default_value = 12.0
        n_warp.inputs['Roughness'].default_value = 0.78
        nt.links.new(vec_furrow, n_warp.inputs['Vector'])
        nt.links.new(w_furrow, n_warp.inputs['W'])

        mix_v = nt.nodes.new('ShaderNodeMix')
        mix_v.data_type = 'VECTOR'
        mix_v.inputs['Factor'].default_value = 0.42
        nt.links.new(vec_furrow, mix_v.inputs['A'])
        nt.links.new(n_warp.outputs['Color'], mix_v.inputs['B'])

        vor = nt.nodes.new('ShaderNodeTexVoronoi')
        vor.voronoi_dimensions = '4D'
        vor.feature = 'DISTANCE_TO_EDGE'
        vor.inputs['Scale'].default_value = 1.4
        vor.inputs['Randomness'].default_value = 0.92
        nt.links.new(mix_v.outputs['Result'], vor.inputs['Vector'])
        nt.links.new(w_furrow, vor.inputs['W'])

        n_detail = nt.nodes.new('ShaderNodeTexNoise')
        n_detail.noise_dimensions = '4D'
        n_detail.inputs['Scale'].default_value = 1.8
        n_detail.inputs['Detail'].default_value = 15.0
        n_detail.inputs['Roughness'].default_value = 0.82
        nt.links.new(vec_fine, n_detail.inputs['Vector'])
        nt.links.new(w_fine, n_detail.inputs['W'])

        # Vertical fibrous grain
        ramp_crack = nt.nodes.new('ShaderNodeValToRGB')
        ramp_crack.color_ramp.elements[0].position = 0.01
        ramp_crack.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        ramp_crack.color_ramp.elements[1].position = 0.22
        ramp_crack.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(vor.outputs['Distance'], ramp_crack.inputs['Fac'])

        mix_h = nt.nodes.new('ShaderNodeMix')
        mix_h.data_type = 'FLOAT'
        mix_h.inputs['Factor'].default_value = 0.58
        nt.links.new(ramp_crack.outputs['Color'], mix_h.inputs['A'])
        nt.links.new(n_detail.outputs['Fac'], mix_h.inputs['B'])

        col_ramp = nt.nodes.new('ShaderNodeValToRGB')
        cr = col_ramp.color_ramp
        cr.elements[0].position = 0.14
        cr.elements[0].color = (0.032, 0.026, 0.020, 1.0)
        e1 = cr.elements.new(0.48)
        e1.color = (0.105, 0.088, 0.072, 1.0)
        cr.elements[2].position = 0.86
        cr.elements[2].color = (0.20, 0.175, 0.148, 1.0)
        nt.links.new(mix_h.outputs['Result'], col_ramp.inputs['Fac'])

        # Subtle olive-grey lichen/moss patches
        n_moss = nt.nodes.new('ShaderNodeTexNoise')
        n_moss.noise_dimensions = '4D'
        n_moss.inputs['Scale'].default_value = 1.8
        n_moss.inputs['Detail'].default_value = 8.0
        nt.links.new(vec_moss, n_moss.inputs['Vector'])
        nt.links.new(w_moss, n_moss.inputs['W'])

        moss_ramp = nt.nodes.new('ShaderNodeValToRGB')
        moss_ramp.color_ramp.elements[0].position = 0.62
        moss_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        moss_ramp.color_ramp.elements[1].position = 0.78
        moss_ramp.color_ramp.elements[1].color = (0.30, 0.30, 0.30, 1.0)
        nt.links.new(n_moss.outputs['Fac'], moss_ramp.inputs['Fac'])

        mix_col = nt.nodes.new('ShaderNodeMix')
        mix_col.data_type = 'RGBA'
        mix_col.inputs['B'].default_value = (0.13, 0.16, 0.095, 1.0)
        nt.links.new(moss_ramp.outputs['Color'], mix_col.inputs['Factor'])
        nt.links.new(col_ramp.outputs['Color'], mix_col.inputs['A'])

        albedo_sock = mix_col.outputs['Result']
        height_sock = mix_h.outputs['Result']
        bump_dist = 0.14

    elif species == 'pine':
        # Flaky, deeply cracked reddish-brown & charcoal plated pine bark
        vec_plate, w_plate = build_seamless_4d_coords(nt, scale_x=20.0, scale_y=7.5)
        vec_fine, w_fine = build_seamless_4d_coords(nt, scale_x=58.0, scale_y=18.0)

        n_warp = nt.nodes.new('ShaderNodeTexNoise')
        n_warp.noise_dimensions = '4D'
        n_warp.inputs['Scale'].default_value = 1.8
        n_warp.inputs['Detail'].default_value = 11.0
        n_warp.inputs['Roughness'].default_value = 0.76
        nt.links.new(vec_plate, n_warp.inputs['Vector'])
        nt.links.new(w_plate, n_warp.inputs['W'])

        mix_v = nt.nodes.new('ShaderNodeMix')
        mix_v.data_type = 'VECTOR'
        mix_v.inputs['Factor'].default_value = 0.38
        nt.links.new(vec_plate, mix_v.inputs['A'])
        nt.links.new(n_warp.outputs['Color'], mix_v.inputs['B'])

        vor_edge = nt.nodes.new('ShaderNodeTexVoronoi')
        vor_edge.voronoi_dimensions = '4D'
        vor_edge.feature = 'DISTANCE_TO_EDGE'
        vor_edge.inputs['Scale'].default_value = 1.4
        nt.links.new(mix_v.outputs['Result'], vor_edge.inputs['Vector'])
        nt.links.new(w_plate, vor_edge.inputs['W'])

        vor_col = nt.nodes.new('ShaderNodeTexVoronoi')
        vor_col.voronoi_dimensions = '4D'
        vor_col.feature = 'F1'
        vor_col.inputs['Scale'].default_value = 1.4
        nt.links.new(mix_v.outputs['Result'], vor_col.inputs['Vector'])
        nt.links.new(w_plate, vor_col.inputs['W'])

        n_grain = nt.nodes.new('ShaderNodeTexNoise')
        n_grain.noise_dimensions = '4D'
        n_grain.inputs['Scale'].default_value = 2.0
        n_grain.inputs['Detail'].default_value = 15.0
        n_grain.inputs['Roughness'].default_value = 0.80
        nt.links.new(vec_fine, n_grain.inputs['Vector'])
        nt.links.new(w_fine, n_grain.inputs['W'])

        ramp_plate = nt.nodes.new('ShaderNodeValToRGB')
        ramp_plate.color_ramp.elements[0].position = 0.02
        ramp_plate.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        ramp_plate.color_ramp.elements[1].position = 0.15
        ramp_plate.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(vor_edge.outputs['Distance'], ramp_plate.inputs['Fac'])

        mix_h = nt.nodes.new('ShaderNodeMix')
        mix_h.data_type = 'FLOAT'
        mix_h.inputs['Factor'].default_value = 0.56
        nt.links.new(ramp_plate.outputs['Color'], mix_h.inputs['A'])
        nt.links.new(n_grain.outputs['Fac'], mix_h.inputs['B'])

        col_ramp = nt.nodes.new('ShaderNodeValToRGB')
        cr = col_ramp.color_ramp
        cr.elements[0].position = 0.14
        cr.elements[0].color = (0.032, 0.020, 0.014, 1.0)
        e1 = cr.elements.new(0.48)
        e1.color = (0.125, 0.072, 0.045, 1.0)
        cr.elements[2].position = 0.86
        cr.elements[2].color = (0.225, 0.132, 0.082, 1.0)
        nt.links.new(mix_h.outputs['Result'], col_ramp.inputs['Fac'])

        sep_vc = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(vor_col.outputs['Color'], sep_vc.inputs['Color'])

        mix_col = nt.nodes.new('ShaderNodeMix')
        mix_col.data_type = 'RGBA'
        mix_col.inputs['B'].default_value = (0.12, 0.105, 0.095, 1.0)
        math_f = nt.nodes.new('ShaderNodeMath')
        math_f.operation = 'MULTIPLY'
        math_f.inputs[1].default_value = 0.45
        nt.links.new(sep_vc.outputs['Red'], math_f.inputs[0])
        nt.links.new(math_f.outputs['Value'], mix_col.inputs['Factor'])
        nt.links.new(col_ramp.outputs['Color'], mix_col.inputs['A'])

        albedo_sock = mix_col.outputs['Result']
        height_sock = mix_h.outputs['Result']
        bump_dist = 0.13

    elif species == 'birch':
        # Silver birch: chalky warm-white papery bark with crisp horizontal dark lenticels & diamond scars
        vec_lent, w_lent = build_seamless_4d_coords(nt, scale_x=4.5, scale_y=48.0)
        vec_scar, w_scar = build_seamless_4d_coords(nt, scale_x=6.0, scale_y=6.5)
        vec_paper, w_paper = build_seamless_4d_coords(nt, scale_x=10.0, scale_y=28.0)

        n_lent = nt.nodes.new('ShaderNodeTexNoise')
        n_lent.noise_dimensions = '4D'
        n_lent.inputs['Scale'].default_value = 1.65
        n_lent.inputs['Detail'].default_value = 7.0
        n_lent.inputs['Roughness'].default_value = 0.58
        nt.links.new(vec_lent, n_lent.inputs['Vector'])
        nt.links.new(w_lent, n_lent.inputs['W'])

        ramp_lent = nt.nodes.new('ShaderNodeValToRGB')
        ramp_lent.color_ramp.elements[0].position = 0.58
        ramp_lent.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        ramp_lent.color_ramp.elements[1].position = 0.67
        ramp_lent.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(n_lent.outputs['Fac'], ramp_lent.inputs['Fac'])

        n_scar = nt.nodes.new('ShaderNodeTexNoise')
        n_scar.noise_dimensions = '4D'
        n_scar.inputs['Scale'].default_value = 1.5
        n_scar.inputs['Detail'].default_value = 9.0
        n_scar.inputs['Roughness'].default_value = 0.74
        nt.links.new(vec_scar, n_scar.inputs['Vector'])
        nt.links.new(w_scar, n_scar.inputs['W'])

        ramp_scar = nt.nodes.new('ShaderNodeValToRGB')
        ramp_scar.color_ramp.elements[0].position = 0.63
        ramp_scar.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        ramp_scar.color_ramp.elements[1].position = 0.72
        ramp_scar.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(n_scar.outputs['Fac'], ramp_scar.inputs['Fac'])

        dark_mask = nt.nodes.new('ShaderNodeMath')
        dark_mask.operation = 'MAXIMUM'
        nt.links.new(ramp_lent.outputs['Color'], dark_mask.inputs[0])
        nt.links.new(ramp_scar.outputs['Color'], dark_mask.inputs[1])

        n_paper = nt.nodes.new('ShaderNodeTexNoise')
        n_paper.noise_dimensions = '4D'
        n_paper.inputs['Scale'].default_value = 1.6
        n_paper.inputs['Detail'].default_value = 8.0
        n_paper.inputs['Roughness'].default_value = 0.62
        nt.links.new(vec_paper, n_paper.inputs['Vector'])
        nt.links.new(w_paper, n_paper.inputs['W'])

        white_ramp = nt.nodes.new('ShaderNodeValToRGB')
        white_ramp.color_ramp.elements[0].position = 0.22
        white_ramp.color_ramp.elements[0].color = (0.56, 0.53, 0.48, 1.0)
        white_ramp.color_ramp.elements[1].position = 0.76
        white_ramp.color_ramp.elements[1].color = (0.86, 0.84, 0.80, 1.0)
        nt.links.new(n_paper.outputs['Fac'], white_ramp.inputs['Fac'])

        mix_col = nt.nodes.new('ShaderNodeMix')
        mix_col.data_type = 'RGBA'
        mix_col.inputs['B'].default_value = (0.032, 0.026, 0.022, 1.0)
        nt.links.new(dark_mask.outputs['Value'], mix_col.inputs['Factor'])
        nt.links.new(white_ramp.outputs['Color'], mix_col.inputs['A'])

        inv_dark = nt.nodes.new('ShaderNodeMath')
        inv_dark.operation = 'SUBTRACT'
        inv_dark.inputs[0].default_value = 1.0
        nt.links.new(dark_mask.outputs['Value'], inv_dark.inputs[1])

        mix_h = nt.nodes.new('ShaderNodeMix')
        mix_h.data_type = 'FLOAT'
        mix_h.inputs['Factor'].default_value = 0.22
        nt.links.new(inv_dark.outputs['Value'], mix_h.inputs['A'])
        nt.links.new(n_paper.outputs['Fac'], mix_h.inputs['B'])

        albedo_sock = mix_col.outputs['Result']
        height_sock = mix_h.outputs['Result']
        bump_dist = 0.07

    else:  # bush woody stems
        vec_wood, w_wood = build_seamless_4d_coords(nt, scale_x=14.0, scale_y=4.0)
        n_wood = nt.nodes.new('ShaderNodeTexNoise')
        n_wood.noise_dimensions = '4D'
        n_wood.inputs['Scale'].default_value = 2.0
        n_wood.inputs['Detail'].default_value = 8.0
        n_wood.inputs['Roughness'].default_value = 0.68
        nt.links.new(vec_wood, n_wood.inputs['Vector'])
        nt.links.new(w_wood, n_wood.inputs['W'])

        col_ramp = nt.nodes.new('ShaderNodeValToRGB')
        col_ramp.color_ramp.elements[0].position = 0.2
        col_ramp.color_ramp.elements[0].color = (0.045, 0.032, 0.022, 1.0)
        col_ramp.color_ramp.elements[1].position = 0.8
        col_ramp.color_ramp.elements[1].color = (0.14, 0.105, 0.075, 1.0)
        nt.links.new(n_wood.outputs['Fac'], col_ramp.inputs['Fac'])

        albedo_sock = col_ramp.outputs['Color']
        height_sock = n_wood.outputs['Fac']
        bump_dist = 0.08

    nt.links.new(albedo_sock, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.88

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.85
    bump.inputs['Distance'].default_value = bump_dist
    nt.links.new(height_sock, bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    return mat


def bake_bark(species: str, size: int = 1024, bake_normal: bool = True):
    clear_scene()
    scene = bpy.context.scene
    scene.cycles.samples = 4

    bpy.ops.mesh.primitive_plane_add(size=2.0, location=(0, 0, 0))
    plane = bpy.context.active_object
    mat = make_bark_material(species)
    plane.data.materials.append(mat)
    nt = mat.node_tree

    # 1. Bake Albedo (DIFFUSE color only)
    img_alb = bpy.data.images.new(f"bark_{species}_albedo", size, size, alpha=False)
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = img_alb
    nt.nodes.active = tex_node

    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    scene.render.bake.margin = 0
    bpy.ops.object.bake(type='DIFFUSE')

    alb_path = os.path.join(OUT_DIR, f"bark_{species}_albedo.jpg")
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 82
    scene.render.image_settings.color_mode = 'RGB'
    img_alb.save_render(alb_path, scene=scene)
    print(f"Baked {alb_path} ({os.path.getsize(alb_path)//1024} KB)")

    # 2. Bake Tangent-Space OpenGL (+Y) Normal map
    if bake_normal:
        norm_size = size if size <= 512 else 512  # 512 normal keeps GLB crisp & well under 1.5MB
        img_nrm = bpy.data.images.new(f"bark_{species}_normal", norm_size, norm_size, alpha=False)
        img_nrm.colorspace_settings.name = 'Non-Color'
        tex_node.image = img_nrm
        nt.nodes.active = tex_node

        scene.render.bake.normal_space = 'TANGENT'
        scene.render.bake.normal_r = 'POS_X'
        scene.render.bake.normal_g = 'POS_Y'
        scene.render.bake.normal_b = 'POS_Z'
        bpy.ops.object.bake(type='NORMAL')

        nrm_path = os.path.join(OUT_DIR, f"bark_{species}_normal.jpg")
        scene.render.image_settings.file_format = 'JPEG'
        scene.render.image_settings.quality = 82
        img_nrm.save_render(nrm_path, scene=scene)
        print(f"Baked {nrm_path} ({os.path.getsize(nrm_path)//1024} KB)")


# ============================================================================
# 2. 3D-MODELED TOP-DOWN ORTHOGRAPHIC LEAF / NEEDLE / GRASS ATLASES
# ============================================================================

def setup_atlas_studio(res: int = 1024, ortho_scale: float = 2.0):
    clear_scene()
    scene = bpy.context.scene
    scene.cycles.samples = 16
    scene.cycles.max_bounces = 3
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 1
    scene.cycles.transparent_max_bounces = 8
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True

    # Soft, even daylight lighting (no harsh cast shadows baked onto leaf cards)
    world = bpy.data.worlds.new("AtlasWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.78, 0.82, 0.86, 1.0)
    bg.inputs['Strength'].default_value = 0.72

    # Gentle top-angled soft sun for natural leaf curvature & vein relief
    sun_data = bpy.data.lights.new("SunKey", type='SUN')
    sun_data.energy = 1.65
    sun_data.angle = math.radians(18.0)  # very soft penumbra
    sun_data.color = (1.0, 0.98, 0.93)
    sun_obj = bpy.data.objects.new("SunKey", sun_data)
    sun_obj.rotation_euler = Euler((math.radians(22), math.radians(-16), math.radians(25)))
    scene.collection.objects.link(sun_obj)

    # Orthographic top-down camera covering [-ortho_scale/2, +ortho_scale/2]
    cam_data = bpy.data.cameras.new("OrthoCam")
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.05
    cam_data.clip_end = 20.0
    cam_obj = bpy.data.objects.new("OrthoCam", cam_data)
    cam_obj.location = (0.0, 0.0, 5.0)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj


def make_leaf_shader(name, base_rgb, tip_rgb, vein_rgb, roughness=0.48):
    """Realistic organic leaf shader with midrib/vein gradient, micro-noise, and slight sheen."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = roughness
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.35

    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['UV'], sep.inputs['Vector'])

    # Micro blotch noise
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 10.0
    noise.inputs['Detail'].default_value = 5.0
    nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])

    # Blend base_rgb -> tip_rgb along V (length of leaf)
    mix_len = nt.nodes.new('ShaderNodeMix')
    mix_len.data_type = 'RGBA'
    mix_len.inputs['A'].default_value = (*base_rgb, 1.0)
    mix_len.inputs['B'].default_value = (*tip_rgb, 1.0)
    nt.links.new(sep.outputs['Y'], mix_len.inputs['Factor'])

    # Subtle vein highlight near center U=0.5 (distance from 0.5)
    sub = nt.nodes.new('ShaderNodeMath')
    sub.operation = 'SUBTRACT'
    sub.inputs[1].default_value = 0.5
    nt.links.new(sep.outputs['X'], sub.inputs[0])
    ab = nt.nodes.new('ShaderNodeMath')
    ab.operation = 'ABSOLUTE'
    nt.links.new(sub.outputs['Value'], ab.inputs[0])
    vramp = nt.nodes.new('ShaderNodeValToRGB')
    vramp.color_ramp.elements[0].position = 0.0
    vramp.color_ramp.elements[0].color = (0.55, 0.55, 0.55, 1.0)
    vramp.color_ramp.elements[1].position = 0.08
    vramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(ab.outputs['Value'], vramp.inputs['Fac'])

    mix_vein = nt.nodes.new('ShaderNodeMix')
    mix_vein.data_type = 'RGBA'
    mix_vein.inputs['B'].default_value = (*vein_rgb, 1.0)
    nt.links.new(vramp.outputs['Color'], mix_vein.inputs['Factor'])
    nt.links.new(mix_len.outputs['Result'], mix_vein.inputs['A'])

    # Subtle noise modulation for organic realism
    mix_n = nt.nodes.new('ShaderNodeMix')
    mix_n.data_type = 'RGBA'
    mix_n.blend_type = 'MULTIPLY'
    mix_n.inputs['Factor'].default_value = 0.25
    nt.links.new(mix_vein.outputs['Result'], mix_n.inputs['A'])
    nramp = nt.nodes.new('ShaderNodeValToRGB')
    nramp.color_ramp.elements[0].position = 0.2
    nramp.color_ramp.elements[0].color = (0.72, 0.72, 0.68, 1.0)
    nramp.color_ramp.elements[1].position = 0.8
    nramp.color_ramp.elements[1].color = (1.15, 1.15, 1.08, 1.0)
    nt.links.new(noise.outputs['Fac'], nramp.inputs['Fac'])
    nt.links.new(nramp.outputs['Color'], mix_n.inputs['B'])

    nt.links.new(mix_n.outputs['Result'], bsdf.inputs['Base Color'])

    # Subtle vein bump
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.18
    bump.inputs['Distance'].default_value = 0.004
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_twig_shader(name, rgb=(0.14, 0.10, 0.06)):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.82
    return mat


def add_tube_bm(bm, points, radii, sides=6):
    rings = []
    for i, (pt, r) in enumerate(zip(points, radii)):
        if i < len(points) - 1:
            t = (points[i + 1] - pt).normalized()
        else:
            t = (pt - points[i - 1]).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(up).normalized()
        v = t.cross(u).normalized()
        ring = []
        for s in range(sides):
            ang = 2.0 * math.pi * s / sides
            p = pt + (u * math.cos(ang) + v * math.sin(ang)) * r
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))


def create_leaf_mesh_object(name, profile_fn, length, width, segs_y, mat, loc, rot, cup=0.08, arch=0.06):
    """Build a 3D contoured leaf (with UV, midrib crease, and gentle arch) from width profile(t)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    rows = []
    for iy in range(segs_y + 1):
        t = iy / segs_y
        half_w = profile_fn(t) * width * 0.5
        y = t * length
        z_arch = math.sin(t * math.pi) * arch * length - (t * t) * 0.04 * length
        # 3 vertices across: left edge, midrib center, right edge
        v_l = bm.verts.new((-half_w, y, z_arch + cup * half_w))
        v_c = bm.verts.new((0.0, y, z_arch))
        v_r = bm.verts.new((half_w, y, z_arch + cup * half_w))
        rows.append((v_l, v_c, v_r, t))

    for iy in range(segs_y):
        l0, c0, r0, t0 = rows[iy]
        l1, c1, r1, t1 = rows[iy + 1]
        for quad, uvs in [
            ((l0, c0, c1, l1), [(0.0, t0), (0.5, t0), (0.5, t1), (0.0, t1)]),
            ((c0, r0, r1, c1), [(0.5, t0), (1.0, t0), (1.0, t1), (0.5, t1)]),
        ]:
            try:
                f = bm.faces.new(quad)
                f.smooth = True
                for loop, uv in zip(f.loops, uvs):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    return obj


def oak_leaf_profile(t):
    """Distinctive lobed English/white oak leaf silhouette."""
    if t <= 0.06:
        return 0.06  # petiole stem
    s = (t - 0.06) / 0.94
    base_env = math.sin(s * math.pi) ** 0.72 * (0.65 + 0.55 * s)
    # 4.5 rounded lobes along each side
    lobes = 0.74 + 0.34 * math.sin(s * math.pi * 8.5 - 0.7)
    if s > 0.90:
        lobes = max(0.0, (1.0 - s) / 0.10)
    return max(0.03, base_env * lobes)


def birch_leaf_profile(t):
    """Delicate triangular-ovate serrated silver birch leaf."""
    if t <= 0.08:
        return 0.05
    s = (t - 0.08) / 0.92
    # Broad near base (s~0.28), tapering to pointed tip
    env = (s ** 0.45) * ((1.0 - s) ** 1.15) * 2.55
    serration = 0.93 + 0.07 * math.sin(s * math.pi * 18.0)
    return max(0.01, env * serration)


def bush_leaf_profile(t):
    """Rich elliptical broadleaf shrub leaf."""
    if t <= 0.06:
        return 0.06
    s = (t - 0.06) / 0.94
    env = math.sin(s * math.pi) ** 0.68
    return max(0.02, env)


def build_oak_atlas(out_path: str, res: int = 1024):
    """Render 2x2 grid of 4 distinct lush lobed-oak leaf twig clusters."""
    setup_atlas_studio(res=res, ortho_scale=2.0)
    rng = random.Random(101)
    twig_mat = make_twig_shader("OakTwig", (0.14, 0.10, 0.065))

    # 4 subtle oak foliage palettes (sunlit, rich mid, deep forest, warm olive)
    palettes = [
        ((0.08, 0.19, 0.04), (0.17, 0.32, 0.065), (0.24, 0.34, 0.10)),
        ((0.055, 0.15, 0.03), (0.12, 0.25, 0.05), (0.19, 0.28, 0.08)),
        ((0.04, 0.12, 0.025), (0.095, 0.21, 0.042), (0.15, 0.24, 0.065)),
        ((0.10, 0.18, 0.038), (0.21, 0.29, 0.06), (0.27, 0.33, 0.09)),
    ]
    leaf_mats = [make_leaf_shader(f"OakLeaf_{i}", *p, roughness=0.45) for i, p in enumerate(palettes)]

    centers = [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)]
    for qi, (cx, cy) in enumerate(centers):
        # Build branching woody twig in this quadrant (fits inside ~0.88 x 0.88)
        bm = bmesh.new()
        stem_pts = [
            Vector((cx, cy - 0.40, 0.0)),
            Vector((cx + rng.uniform(-0.04, 0.04), cy - 0.15, 0.02)),
            Vector((cx + rng.uniform(-0.05, 0.05), cy + 0.12, 0.03)),
            Vector((cx + rng.uniform(-0.04, 0.04), cy + 0.30, 0.02)),
        ]
        add_tube_bm(bm, stem_pts, [0.014, 0.011, 0.008, 0.004], sides=6)

        sub_tips = [stem_pts[-1]]
        for side in (-1, 1):
            for idx_s in (1, 2):
                p0 = stem_pts[idx_s]
                ang = math.radians(side * rng.uniform(35, 62))
                L = rng.uniform(0.22, 0.31)
                p1 = p0 + Vector((math.sin(ang) * L * 0.5, math.cos(ang) * L * 0.5, 0.015))
                p2 = p0 + Vector((math.sin(ang) * L, math.cos(ang) * L, 0.02))
                add_tube_bm(bm, [p0, p1, p2], [0.008, 0.006, 0.003], sides=5)
                sub_tips.append(p1)
                sub_tips.append(p2)

        tmesh = bpy.data.meshes.new(f"OakTwig_{qi}")
        bm.to_mesh(tmesh)
        bm.free()
        tmesh.materials.append(twig_mat)
        tobj = bpy.data.objects.new(f"OakTwig_{qi}", tmesh)
        bpy.context.collection.objects.link(tobj)

        # Populate ~18-22 lobed oak leaves radiating naturally along twigs & sub-tips
        leaf_anchors = [
            (stem_pts[1], 0.0),
            (stem_pts[2], 0.0),
            (stem_pts[3], 0.0),
        ]
        for pt in sub_tips:
            leaf_anchors.append((pt, rng.uniform(-0.5, 0.5)))

        for li, (anchor, _) in enumerate(leaf_anchors):
            n_fan = 3 if li >= 3 else 2
            for fi in range(n_fan):
                dir_from_center = (anchor - Vector((cx, cy - 0.18, 0.0)))
                base_ang = math.atan2(-dir_from_center.x, dir_from_center.y)
                ang = base_ang + rng.uniform(-0.95, 0.95) + (fi - (n_fan - 1) / 2.0) * 0.68
                l_len = rng.uniform(0.19, 0.29)
                l_wid = l_len * rng.uniform(0.56, 0.72)
                # Keep leaf inside quadrant bounds safely
                tip_x = anchor.x - math.sin(ang) * l_len
                tip_y = anchor.y + math.cos(ang) * l_len
                if abs(tip_x - cx) > 0.45 or abs(tip_y - cy) > 0.45:
                    l_len *= 0.72
                    l_wid *= 0.75
                z_off = rng.uniform(0.015, 0.09)
                mat = leaf_mats[(qi + rng.choice([0, 0, 1, 3])) % len(leaf_mats)]
                rot = Euler((rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), ang))
                create_leaf_mesh_object(
                    f"OakL_{qi}_{li}_{fi}",
                    oak_leaf_profile,
                    l_len, l_wid, 32,
                    mat,
                    Vector((anchor.x, anchor.y, z_off)),
                    rot,
                    cup=rng.uniform(0.06, 0.16),
                    arch=rng.uniform(0.04, 0.10),
                )

    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    postprocess_atlas_png(out_path, res)
    print(f"Rendered {out_path} ({os.path.getsize(out_path)//1024} KB)")


def build_birch_atlas(out_path: str, res: int = 1024):
    """Render 2x2 grid of 4 delicate silver-birch twig sprays with oval/diamond leaves."""
    setup_atlas_studio(res=res, ortho_scale=2.0)
    rng = random.Random(202)
    twig_mat = make_twig_shader("BirchTwig", (0.11, 0.08, 0.06))

    palettes = [
        ((0.11, 0.25, 0.05), (0.24, 0.41, 0.08), (0.30, 0.44, 0.12)),
        ((0.08, 0.21, 0.04), (0.19, 0.35, 0.065), (0.25, 0.38, 0.10)),
        ((0.14, 0.27, 0.055), (0.29, 0.45, 0.09), (0.34, 0.48, 0.14)),
        ((0.095, 0.22, 0.045), (0.22, 0.36, 0.07), (0.28, 0.40, 0.11)),
    ]
    leaf_mats = [make_leaf_shader(f"BirchLeaf_{i}", *p, roughness=0.40) for i, p in enumerate(palettes)]

    centers = [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)]
    for qi, (cx, cy) in enumerate(centers):
        bm = bmesh.new()
        # Slender curved drooping main twig + 4 side twiglets
        main_pts = [
            Vector((cx, cy - 0.42, 0.0)),
            Vector((cx + rng.uniform(-0.06, 0.06), cy - 0.14, 0.015)),
            Vector((cx + rng.uniform(-0.07, 0.07), cy + 0.14, 0.02)),
            Vector((cx + rng.uniform(-0.06, 0.06), cy + 0.38, 0.01)),
        ]
        add_tube_bm(bm, main_pts, [0.008, 0.006, 0.0045, 0.0025], sides=5)

        twig_paths = [main_pts]
        for side in (-1, 1):
            for idx_s in (1, 2):
                p0 = main_pts[idx_s]
                ang = math.radians(side * rng.uniform(32, 65))
                L = rng.uniform(0.24, 0.34)
                p1 = p0 + Vector((math.sin(ang) * L * 0.5, math.cos(ang) * L * 0.5, 0.01))
                p2 = p0 + Vector((math.sin(ang) * L, math.cos(ang) * L, 0.015))
                add_tube_bm(bm, [p0, p1, p2], [0.005, 0.0038, 0.002], sides=5)
                twig_paths.append([p0, p1, p2])

        tmesh = bpy.data.meshes.new(f"BirchTwig_{qi}")
        bm.to_mesh(tmesh)
        bm.free()
        tmesh.materials.append(twig_mat)
        tobj = bpy.data.objects.new(f"BirchTwig_{qi}", tmesh)
        bpy.context.collection.objects.link(tobj)

        # Place ~34 airy birch leaves alternating along every slender twig
        idx_leaf = 0
        for path in twig_paths:
            for seg in range(len(path) - 1):
                p0, p1 = path[seg], path[seg + 1]
                tangent = (p1 - p0).normalized()
                t_ang = math.atan2(-tangent.x, tangent.y)
                n_along = 3 if path is main_pts else 3
                for k in range(n_along):
                    u = (k + 0.45) / n_along
                    pos = p0.lerp(p1, u)
                    for side in (-1, 1):
                        if rng.random() < 0.18:
                            continue
                        ang = t_ang + side * rng.uniform(0.55, 1.25)
                        l_len = rng.uniform(0.11, 0.17)
                        l_wid = l_len * rng.uniform(0.68, 0.85)
                        tip_x = pos.x - math.sin(ang) * l_len
                        tip_y = pos.y + math.cos(ang) * l_len
                        if abs(tip_x - cx) > 0.46 or abs(tip_y - cy) > 0.46:
                            continue
                        mat = leaf_mats[(qi + rng.randrange(len(leaf_mats))) % len(leaf_mats)]
                        rot = Euler((rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), ang))
                        create_leaf_mesh_object(
                            f"BirchL_{qi}_{idx_leaf}",
                            birch_leaf_profile,
                            l_len, l_wid, 12,
                            mat,
                            Vector((pos.x, pos.y, rng.uniform(0.01, 0.07))),
                            rot,
                            cup=rng.uniform(0.05, 0.14),
                            arch=rng.uniform(0.04, 0.08),
                        )
                        idx_leaf += 1

    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    postprocess_atlas_png(out_path, res)
    print(f"Rendered {out_path} ({os.path.getsize(out_path)//1024} KB)")


def build_pine_atlas(out_path: str, res: int = 1024):
    """Render 2x2 grid of 4 realistic branching conifer needle sprays."""
    setup_atlas_studio(res=res, ortho_scale=2.0)
    rng = random.Random(303)
    twig_mat = make_twig_shader("PineTwig", (0.16, 0.095, 0.055))

    # Rich evergreen needle shaders (dark spruce-pine base, slightly brighter blue-green tips)
    palettes = [
        ((0.025, 0.085, 0.032), (0.065, 0.165, 0.055), (0.08, 0.18, 0.06)),
        ((0.020, 0.070, 0.028), (0.055, 0.140, 0.050), (0.07, 0.15, 0.055)),
        ((0.035, 0.105, 0.035), (0.090, 0.200, 0.060), (0.11, 0.22, 0.07)),
    ]
    needle_mats = [make_leaf_shader(f"PineNeedle_{i}", *p, roughness=0.52) for i, p in enumerate(palettes)]

    centers = [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)]
    for qi, (cx, cy) in enumerate(centers):
        bm_twig = bmesh.new()
        bm_needles = [bmesh.new() for _ in needle_mats]
        uv_layers = [b.loops.layers.uv.new("UVMap") for b in bm_needles]

        # Main woody conifer shoot + 2 pairs of lateral sub-shoots
        main_pts = [
            Vector((cx, cy - 0.42, 0.0)),
            Vector((cx + rng.uniform(-0.03, 0.03), cy - 0.12, 0.015)),
            Vector((cx + rng.uniform(-0.03, 0.03), cy + 0.14, 0.02)),
            Vector((cx + rng.uniform(-0.02, 0.02), cy + 0.36, 0.015)),
        ]
        add_tube_bm(bm_twig, main_pts, [0.018, 0.014, 0.010, 0.006], sides=6)

        shoots = [main_pts]
        for idx_s, frac_l in [(1, 0.32), (2, 0.26)]:
            for side in (-1, 1):
                p0 = main_pts[idx_s]
                ang = math.radians(side * rng.uniform(36, 56))
                L = frac_l * rng.uniform(0.9, 1.1)
                p1 = p0 + Vector((math.sin(ang) * L * 0.5, math.cos(ang) * L * 0.5, 0.01))
                p2 = p0 + Vector((math.sin(ang) * L, math.cos(ang) * L, 0.015))
                add_tube_bm(bm_twig, [p0, p1, p2], [0.011, 0.008, 0.005], sides=5)
                shoots.append([p0, p1, p2])

        # Populate hundreds of tapered 3D pine needles fanning along every shoot
        for s_idx, path in enumerate(shoots):
            for seg in range(len(path) - 1):
                p0, p1 = path[seg], path[seg + 1]
                t_vec = (p1 - p0).normalized()
                seg_len = (p1 - p0).length
                n_steps = max(14, int(seg_len * 115))
                for k in range(n_steps):
                    u = (k + rng.uniform(0.0, 0.9)) / n_steps
                    base = p0.lerp(p1, u)
                    for side in (-1, 1):
                        # Fan needles forward at 30-70 deg from shoot + slight vertical splay
                        base_ang = math.atan2(t_vec.y, t_vec.x)
                        spread = side * rng.uniform(0.42, 1.15)
                        n_dir = Vector((
                            math.cos(base_ang + spread),
                            math.sin(base_ang + spread),
                            rng.uniform(-0.18, 0.32),
                        )).normalized()
                        n_len = rng.uniform(0.085, 0.145)
                        tip = base + n_dir * n_len
                        if abs(tip.x - cx) > 0.46 or abs(tip.y - cy) > 0.46:
                            tip = base + n_dir * (n_len * 0.65)
                        n_wid = rng.uniform(0.0055, 0.0085)
                        perp = n_dir.cross(Vector((0, 0, 1)))
                        if perp.length < 1e-4:
                            perp = Vector((1, 0, 0))
                        perp.normalize()
                        mid = base.lerp(tip, 0.55) + Vector((0, 0, 0.008))

                        mi = 2 if (seg == len(path) - 2 and u > 0.65 and rng.random() < 0.7) else rng.choice([0, 0, 1])
                        bm_n = bm_needles[mi]
                        uvl = uv_layers[mi]
                        v0 = bm_n.verts.new(base - perp * n_wid)
                        v1 = bm_n.verts.new(base + perp * n_wid)
                        v2 = bm_n.verts.new(mid + perp * (n_wid * 0.75))
                        v3 = bm_n.verts.new(mid - perp * (n_wid * 0.75))
                        v4 = bm_n.verts.new(tip)
                        f1 = bm_n.faces.new((v0, v1, v2, v3))
                        f2 = bm_n.faces.new((v3, v2, v4))
                        for lp, uv in zip(f1.loops, [(0, 0), (1, 0), (1, 0.55), (0, 0.55)]):
                            lp[uvl].uv = uv
                        for lp, uv in zip(f2.loops, [(0, 0.55), (1, 0.55), (0.5, 1.0)]):
                            lp[uvl].uv = uv

        tmesh = bpy.data.meshes.new(f"PineTwig_{qi}")
        bm_twig.to_mesh(tmesh)
        bm_twig.free()
        tmesh.materials.append(twig_mat)
        bpy.context.collection.objects.link(bpy.data.objects.new(f"PineTwig_{qi}", tmesh))

        for mi, bm_n in enumerate(bm_needles):
            nmesh = bpy.data.meshes.new(f"PineNeedles_{qi}_{mi}")
            bm_n.to_mesh(nmesh)
            bm_n.free()
            nmesh.materials.append(needle_mats[mi])
            bpy.context.collection.objects.link(bpy.data.objects.new(f"PineNeedles_{qi}_{mi}", nmesh))

    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    postprocess_atlas_png(out_path, res)
    print(f"Rendered {out_path} ({os.path.getsize(out_path)//1024} KB)")


def build_bush_atlas(out_path: str, res: int = 512):
    """Render 2x2 grid of dense woodland broadleaf shrub clusters (512² to keep bush ≤ 300KB)."""
    setup_atlas_studio(res=res, ortho_scale=2.0)
    rng = random.Random(404)
    twig_mat = make_twig_shader("BushTwig", (0.12, 0.085, 0.055))

    palettes = [
        ((0.045, 0.135, 0.032), (0.11, 0.24, 0.05), (0.17, 0.27, 0.07)),
        ((0.035, 0.110, 0.025), (0.085, 0.19, 0.04), (0.14, 0.22, 0.06)),
        ((0.075, 0.170, 0.038), (0.16, 0.29, 0.06), (0.22, 0.33, 0.09)),
    ]
    leaf_mats = [make_leaf_shader(f"BushLeaf_{i}", *p, roughness=0.42) for i, p in enumerate(palettes)]

    centers = [(-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5)]
    for qi, (cx, cy) in enumerate(centers):
        bm = bmesh.new()
        stem = [
            Vector((cx, cy - 0.38, 0.0)),
            Vector((cx + rng.uniform(-0.04, 0.04), cy - 0.10, 0.015)),
            Vector((cx + rng.uniform(-0.04, 0.04), cy + 0.16, 0.02)),
            Vector((cx + rng.uniform(-0.03, 0.03), cy + 0.34, 0.015)),
        ]
        add_tube_bm(bm, stem, [0.012, 0.009, 0.007, 0.004], sides=5)
        paths = [stem]
        for side in (-1, 1):
            for idx_s in (1, 2):
                p0 = stem[idx_s]
                ang = math.radians(side * rng.uniform(38, 68))
                L = rng.uniform(0.22, 0.30)
                p1 = p0 + Vector((math.sin(ang) * L * 0.5, math.cos(ang) * L * 0.5, 0.01))
                p2 = p0 + Vector((math.sin(ang) * L, math.cos(ang) * L, 0.015))
                add_tube_bm(bm, [p0, p1, p2], [0.007, 0.005, 0.003], sides=5)
                paths.append([p0, p1, p2])

        tmesh = bpy.data.meshes.new(f"BushTwig_{qi}")
        bm.to_mesh(tmesh)
        bm.free()
        tmesh.materials.append(twig_mat)
        bpy.context.collection.objects.link(bpy.data.objects.new(f"BushTwig_{qi}", tmesh))

        li = 0
        for path in paths:
            for seg in range(len(path) - 1):
                p0, p1 = path[seg], path[seg + 1]
                t_vec = (p1 - p0).normalized()
                t_ang = math.atan2(-t_vec.x, t_vec.y)
                for k in range(3):
                    pos = p0.lerp(p1, (k + 0.4) / 3.0)
                    for side in (-1, 1):
                        ang = t_ang + side * rng.uniform(0.45, 1.3)
                        l_len = rng.uniform(0.13, 0.21)
                        l_wid = l_len * rng.uniform(0.55, 0.72)
                        tip_x = pos.x - math.sin(ang) * l_len
                        tip_y = pos.y + math.cos(ang) * l_len
                        if abs(tip_x - cx) > 0.46 or abs(tip_y - cy) > 0.46:
                            l_len *= 0.68
                            l_wid *= 0.72
                        mat = leaf_mats[(qi + rng.randrange(len(leaf_mats))) % len(leaf_mats)]
                        rot = Euler((rng.uniform(-0.24, 0.24), rng.uniform(-0.24, 0.24), ang))
                        create_leaf_mesh_object(
                            f"BushL_{qi}_{li}",
                            bush_leaf_profile,
                            l_len, l_wid, 10,
                            mat,
                            Vector((pos.x, pos.y, rng.uniform(0.01, 0.08))),
                            rot,
                            cup=rng.uniform(0.08, 0.18),
                            arch=rng.uniform(0.04, 0.09),
                        )
                        li += 1

    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    postprocess_atlas_png(out_path, res)
    print(f"Rendered {out_path} ({os.path.getsize(out_path)//1024} KB)")


def build_grass_atlas(out_path: str, res: int = 512):
    """
    Render 4 vertical side-by-side meadow grass blade tufts (each 0.25 wide x 1.0 tall in UV)
    so crossed grass cards show lush tapered grass blades with dark bases & sunlit tips.
    """
    setup_atlas_studio(res=res, ortho_scale=2.0)
    rng = random.Random(505)

    palettes = [
        ((0.045, 0.11, 0.025), (0.16, 0.30, 0.055), (0.20, 0.33, 0.07)),
        ((0.035, 0.095, 0.022), (0.12, 0.25, 0.048), (0.16, 0.27, 0.06)),
        ((0.065, 0.13, 0.030), (0.22, 0.34, 0.065), (0.26, 0.36, 0.08)),
        ((0.10, 0.12, 0.04), (0.30, 0.27, 0.10), (0.34, 0.30, 0.12)),  # occasional dry meadow blade
    ]
    blade_mats = [make_leaf_shader(f"GrassBlade_{i}", *p, roughness=0.46) for i, p in enumerate(palettes)]

    # 4 vertical strips across X in [-1, 1], Y in [-1, 1] (bottom = -1, top = +1)
    strip_centers = [-0.75, -0.25, 0.25, 0.75]
    for si, sx in enumerate(strip_centers):
        n_blades = 7
        for bi in range(n_blades):
            bx = sx + rng.uniform(-0.15, 0.15)
            h = rng.uniform(1.15, 1.85)
            w = rng.uniform(0.038, 0.062)
            lean = rng.uniform(-0.16, 0.16)
            # Keep tip inside strip
            if abs((bx + lean) - sx) > 0.21:
                lean = -lean * 0.5

            bm = bmesh.new()
            uv_layer = bm.loops.layers.uv.new("UVMap")
            segs = 10
            rows = []
            for iy in range(segs + 1):
                t = iy / segs
                cur_x = bx + lean * (t ** 1.7)
                cur_y = -0.99 + t * h
                half_w = w * 0.5 * ((1.0 - t) ** 0.78)
                z_cur = bi * 0.015 + math.sin(t * math.pi) * 0.008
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

            mesh = bpy.data.meshes.new(f"GrassB_{si}_{bi}")
            bm.to_mesh(mesh)
            bm.free()
            mi = 3 if rng.random() < 0.14 else rng.randrange(3)
            mesh.materials.append(blade_mats[mi])
            bpy.context.collection.objects.link(bpy.data.objects.new(f"GrassB_{si}_{bi}", mesh))

    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    postprocess_atlas_png(out_path, res)
    print(f"Rendered {out_path} ({os.path.getsize(out_path)//1024} KB)")


def main():
    print("=== Generating T2 Bark Textures ===")
    bake_bark("oak", size=1024, bake_normal=True)
    bake_bark("pine", size=1024, bake_normal=True)
    bake_bark("birch", size=1024, bake_normal=True)
    bake_bark("bush", size=256, bake_normal=False)

    print("=== Rendering T2 3D Leaf / Needle / Grass Atlases ===")
    build_oak_atlas(os.path.join(OUT_DIR, "leaf_oak_atlas.png"), res=1024)
    build_pine_atlas(os.path.join(OUT_DIR, "leaf_pine_atlas.png"), res=1024)
    build_birch_atlas(os.path.join(OUT_DIR, "leaf_birch_atlas.png"), res=1024)
    build_bush_atlas(os.path.join(OUT_DIR, "leaf_bush_atlas.png"), res=384)
    build_grass_atlas(os.path.join(OUT_DIR, "leaf_grass_atlas.png"), res=512)
    print("=== All T2 textures generated successfully ===")


if __name__ == "__main__":
    main()
