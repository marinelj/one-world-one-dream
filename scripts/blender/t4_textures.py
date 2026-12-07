"""
Bake worn, lived-in procedural PBR textures for T4 (places and props) in Blender headless.
Outputs are written to /tmp/ow_t4_textures/ (kept outside git; embedded into GLBs).

Usage:
    blender -b --python scripts/blender/t4_textures.py
"""

import bpy
import math
import os

OUT_DIR = "/tmp/ow_t4_textures"
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 6
    scene.cycles.samples = 4
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'


def build_seamless_4d(nt, scale_x=4.0, scale_y=4.0):
    """Map UV onto a 4D torus for 100% seamless procedural noise."""
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['UV'], sep.inputs['Vector'])
    two_pi = 2.0 * math.pi

    def cs(sock, sc):
        m = nt.nodes.new('ShaderNodeMath')
        m.operation = 'MULTIPLY'
        m.inputs[1].default_value = two_pi
        nt.links.new(sock, m.inputs[0])
        c = nt.nodes.new('ShaderNodeMath'); c.operation = 'COSINE'
        s = nt.nodes.new('ShaderNodeMath'); s.operation = 'SINE'
        nt.links.new(m.outputs['Value'], c.inputs[0])
        nt.links.new(m.outputs['Value'], s.inputs[0])
        r = sc / two_pi
        cs_ = nt.nodes.new('ShaderNodeMath'); cs_.operation = 'MULTIPLY'; cs_.inputs[1].default_value = r
        ss_ = nt.nodes.new('ShaderNodeMath'); ss_.operation = 'MULTIPLY'; ss_.inputs[1].default_value = r
        nt.links.new(c.outputs['Value'], cs_.inputs[0])
        nt.links.new(s.outputs['Value'], ss_.inputs[0])
        return cs_.outputs['Value'], ss_.outputs['Value']

    cx, sx = cs(sep.outputs['X'], scale_x)
    cy, sy = cs(sep.outputs['Y'], scale_y)
    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(cx, comb.inputs['X'])
    nt.links.new(sx, comb.inputs['Y'])
    nt.links.new(cy, comb.inputs['Z'])
    return comb.outputs['Vector'], sy


def make_material(kind: str):
    mat = bpy.data.materials.new(f"T4Bake_{kind}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    uv = tc.outputs['UV']

    if kind == 'siding_cream':
        # Painted warm sage-cream horizontal clapboard siding with subtle weathering & plank lap shadows
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(uv, sep.inputs['Vector'])

        # 10 horizontal clapboard courses
        mul_y = nt.nodes.new('ShaderNodeMath'); mul_y.operation = 'MULTIPLY'; mul_y.inputs[1].default_value = 10.0
        nt.links.new(sep.outputs['Y'], mul_y.inputs[0])
        frac_y = nt.nodes.new('ShaderNodeMath'); frac_y.operation = 'FRACT'
        nt.links.new(mul_y.outputs['Value'], frac_y.inputs[0])

        # Plank lap groove at bottom of each board
        lap_ramp = nt.nodes.new('ShaderNodeValToRGB')
        lap_ramp.color_ramp.elements[0].position = 0.0
        lap_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        e_mid = lap_ramp.color_ramp.elements.new(0.11)
        e_mid.color = (0.78, 0.78, 0.78, 1.0)
        lap_ramp.color_ramp.elements[2].position = 1.0
        lap_ramp.color_ramp.elements[2].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(frac_y.outputs['Value'], lap_ramp.inputs['Fac'])

        # Fine horizontal wood grain + weathering grime
        v_g, w_g = build_seamless_4d(nt, 4.0, 28.0)
        n_grain = nt.nodes.new('ShaderNodeTexNoise')
        n_grain.noise_dimensions = '4D'
        n_grain.inputs['Scale'].default_value = 2.0
        n_grain.inputs['Detail'].default_value = 10.0
        n_grain.inputs['Roughness'].default_value = 0.7
        nt.links.new(v_g, n_grain.inputs['Vector']); nt.links.new(w_g, n_grain.inputs['W'])

        v_d, w_d = build_seamless_4d(nt, 5.0, 5.0)
        n_dirt = nt.nodes.new('ShaderNodeTexNoise')
        n_dirt.noise_dimensions = '4D'
        n_dirt.inputs['Scale'].default_value = 1.6
        n_dirt.inputs['Detail'].default_value = 8.0
        nt.links.new(v_d, n_dirt.inputs['Vector']); nt.links.new(w_d, n_dirt.inputs['W'])

        # Base paint color: soft weathered cream-sage with darker lap crease
        col_r = nt.nodes.new('ShaderNodeValToRGB')
        col_r.color_ramp.elements[0].position = 0.02
        col_r.color_ramp.elements[0].color = (0.18, 0.19, 0.16, 1.0)
        e1 = col_r.color_ramp.elements.new(0.16)
        e1.color = (0.50, 0.52, 0.45, 1.0)
        col_r.color_ramp.elements[2].position = 0.95
        col_r.color_ramp.elements[2].color = (0.64, 0.65, 0.57, 1.0)
        nt.links.new(lap_ramp.outputs['Color'], col_r.inputs['Fac'])

        # Mix subtle weathering grime
        mix_d = nt.nodes.new('ShaderNodeMix'); mix_d.data_type = 'RGBA'
        mix_d.inputs['B'].default_value = (0.36, 0.35, 0.29, 1.0)
        dramp = nt.nodes.new('ShaderNodeValToRGB')
        dramp.color_ramp.elements[0].position = 0.45; dramp.color_ramp.elements[0].color = (0, 0, 0, 1)
        dramp.color_ramp.elements[1].position = 0.80; dramp.color_ramp.elements[1].color = (0.42, 0.42, 0.42, 1)
        nt.links.new(n_dirt.outputs['Fac'], dramp.inputs['Fac'])
        nt.links.new(dramp.outputs['Color'], mix_d.inputs['Factor'])
        nt.links.new(col_r.outputs['Color'], mix_d.inputs['A'])

        mix_h = nt.nodes.new('ShaderNodeMix'); mix_h.data_type = 'FLOAT'; mix_h.inputs['Factor'].default_value = 0.14
        nt.links.new(lap_ramp.outputs['Color'], mix_h.inputs['A'])
        nt.links.new(n_grain.outputs['Fac'], mix_h.inputs['B'])

        albedo_sock, height_sock, bump_d = mix_d.outputs['Result'], mix_h.outputs['Result'], 0.08

    elif kind == 'brick_aged':
        # Weathered suburban dusty-terracotta brick with pale grey mortar and soot/moss aging
        brick = nt.nodes.new('ShaderNodeTexBrick')
        brick.offset = 0.5
        brick.inputs['Scale'].default_value = 4.0
        brick.inputs['Mortar Size'].default_value = 0.024
        brick.inputs['Mortar Smooth'].default_value = 0.15
        brick.inputs['Bias'].default_value = 0.0
        brick.inputs['Brick Width'].default_value = 0.50
        brick.inputs['Row Height'].default_value = 0.20
        brick.inputs['Color1'].default_value = (0.28, 0.11, 0.075, 1.0)
        brick.inputs['Color2'].default_value = (0.16, 0.072, 0.052, 1.0)
        brick.inputs['Mortar'].default_value = (0.42, 0.40, 0.36, 1.0)
        nt.links.new(uv, brick.inputs['Vector'])

        v_n, w_n = build_seamless_4d(nt, 14.0, 14.0)
        n_grit = nt.nodes.new('ShaderNodeTexNoise')
        n_grit.noise_dimensions = '4D'
        n_grit.inputs['Scale'].default_value = 2.0
        n_grit.inputs['Detail'].default_value = 12.0
        n_grit.inputs['Roughness'].default_value = 0.78
        nt.links.new(v_n, n_grit.inputs['Vector']); nt.links.new(w_n, n_grit.inputs['W'])

        mix_c = nt.nodes.new('ShaderNodeMix'); mix_c.data_type = 'RGBA'; mix_c.blend_type = 'MULTIPLY'
        mix_c.inputs['Factor'].default_value = 0.35
        nr = nt.nodes.new('ShaderNodeValToRGB')
        nr.color_ramp.elements[0].position = 0.2; nr.color_ramp.elements[0].color = (0.58, 0.55, 0.52, 1)
        nr.color_ramp.elements[1].position = 0.8; nr.color_ramp.elements[1].color = (1.15, 1.12, 1.08, 1)
        nt.links.new(n_grit.outputs['Fac'], nr.inputs['Fac'])
        nt.links.new(brick.outputs['Color'], mix_c.inputs['A'])
        nt.links.new(nr.outputs['Color'], mix_c.inputs['B'])

        mix_h = nt.nodes.new('ShaderNodeMix'); mix_h.data_type = 'FLOAT'; mix_h.inputs['Factor'].default_value = 0.25
        nt.links.new(brick.outputs['Fac'], mix_h.inputs['A'])
        nt.links.new(n_grit.outputs['Fac'], mix_h.inputs['B'])

        albedo_sock, height_sock, bump_d = mix_c.outputs['Result'], mix_h.outputs['Result'], 0.08

    elif kind == 'roof_shingles':
        # Aged charcoal-slate roof shingles with subtle lichen & course shadow lines
        brick = nt.nodes.new('ShaderNodeTexBrick')
        brick.offset = 0.5
        brick.inputs['Scale'].default_value = 5.0
        brick.inputs['Mortar Size'].default_value = 0.022
        brick.inputs['Mortar Smooth'].default_value = 0.12
        brick.inputs['Brick Width'].default_value = 0.40
        brick.inputs['Row Height'].default_value = 0.28
        brick.inputs['Color1'].default_value = (0.095, 0.10, 0.11, 1.0)
        brick.inputs['Color2'].default_value = (0.055, 0.058, 0.065, 1.0)
        brick.inputs['Mortar'].default_value = (0.02, 0.02, 0.024, 1.0)
        nt.links.new(uv, brick.inputs['Vector'])

        v_n, w_n = build_seamless_4d(nt, 18.0, 18.0)
        n_g = nt.nodes.new('ShaderNodeTexNoise')
        n_g.noise_dimensions = '4D'
        n_g.inputs['Scale'].default_value = 2.0
        n_g.inputs['Detail'].default_value = 12.0
        n_g.inputs['Roughness'].default_value = 0.8
        nt.links.new(v_n, n_g.inputs['Vector']); nt.links.new(w_n, n_g.inputs['W'])

        v_m, w_m = build_seamless_4d(nt, 5.0, 5.0)
        n_m = nt.nodes.new('ShaderNodeTexNoise')
        n_m.noise_dimensions = '4D'
        n_m.inputs['Scale'].default_value = 1.6
        n_m.inputs['Detail'].default_value = 7.0
        nt.links.new(v_m, n_m.inputs['Vector']); nt.links.new(w_m, n_m.inputs['W'])

        mix_c = nt.nodes.new('ShaderNodeMix'); mix_c.data_type = 'RGBA'
        mix_c.inputs['B'].default_value = (0.11, 0.125, 0.09, 1.0)
        mr = nt.nodes.new('ShaderNodeValToRGB')
        mr.color_ramp.elements[0].position = 0.56; mr.color_ramp.elements[0].color = (0, 0, 0, 1)
        mr.color_ramp.elements[1].position = 0.78; mr.color_ramp.elements[1].color = (0.40, 0.40, 0.40, 1)
        nt.links.new(n_m.outputs['Fac'], mr.inputs['Fac'])
        nt.links.new(mr.outputs['Color'], mix_c.inputs['Factor'])
        nt.links.new(brick.outputs['Color'], mix_c.inputs['A'])

        mix_h = nt.nodes.new('ShaderNodeMix'); mix_h.data_type = 'FLOAT'; mix_h.inputs['Factor'].default_value = 0.28
        nt.links.new(brick.outputs['Fac'], mix_h.inputs['A'])
        nt.links.new(n_g.outputs['Fac'], mix_h.inputs['B'])

        albedo_sock, height_sock, bump_d = mix_c.outputs['Result'], mix_h.outputs['Result'], 0.07

    elif kind == 'limestone_gothic':
        # Pale warm ashlar limestone blocks with fine mortar, weathered pores & age staining
        brick = nt.nodes.new('ShaderNodeTexBrick')
        brick.offset = 0.5
        brick.inputs['Scale'].default_value = 2.0
        brick.inputs['Mortar Size'].default_value = 0.015
        brick.inputs['Mortar Smooth'].default_value = 0.22
        brick.inputs['Brick Width'].default_value = 0.50
        brick.inputs['Row Height'].default_value = 0.25
        brick.inputs['Color1'].default_value = (0.58, 0.55, 0.47, 1.0)
        brick.inputs['Color2'].default_value = (0.48, 0.45, 0.39, 1.0)
        brick.inputs['Mortar'].default_value = (0.28, 0.26, 0.22, 1.0)
        nt.links.new(uv, brick.inputs['Vector'])

        v_p, w_p = build_seamless_4d(nt, 16.0, 16.0)
        n_pore = nt.nodes.new('ShaderNodeTexNoise')
        n_pore.noise_dimensions = '4D'
        n_pore.inputs['Scale'].default_value = 2.0
        n_pore.inputs['Detail'].default_value = 14.0
        n_pore.inputs['Roughness'].default_value = 0.78
        nt.links.new(v_p, n_pore.inputs['Vector']); nt.links.new(w_p, n_pore.inputs['W'])

        v_s, w_s = build_seamless_4d(nt, 4.0, 3.0)
        n_stain = nt.nodes.new('ShaderNodeTexNoise')
        n_stain.noise_dimensions = '4D'
        n_stain.inputs['Scale'].default_value = 1.5
        n_stain.inputs['Detail'].default_value = 8.0
        nt.links.new(v_s, n_stain.inputs['Vector']); nt.links.new(w_s, n_stain.inputs['W'])

        mix_s = nt.nodes.new('ShaderNodeMix'); mix_s.data_type = 'RGBA'
        mix_s.inputs['B'].default_value = (0.28, 0.27, 0.23, 1.0)
        sr = nt.nodes.new('ShaderNodeValToRGB')
        sr.color_ramp.elements[0].position = 0.50; sr.color_ramp.elements[0].color = (0, 0, 0, 1)
        sr.color_ramp.elements[1].position = 0.80; sr.color_ramp.elements[1].color = (0.45, 0.45, 0.45, 1)
        nt.links.new(n_stain.outputs['Fac'], sr.inputs['Fac'])
        nt.links.new(sr.outputs['Color'], mix_s.inputs['Factor'])
        nt.links.new(brick.outputs['Color'], mix_s.inputs['A'])

        mix_c = nt.nodes.new('ShaderNodeMix'); mix_c.data_type = 'RGBA'; mix_c.blend_type = 'MULTIPLY'
        mix_c.inputs['Factor'].default_value = 0.26
        pr = nt.nodes.new('ShaderNodeValToRGB')
        pr.color_ramp.elements[0].position = 0.2; pr.color_ramp.elements[0].color = (0.72, 0.70, 0.66, 1)
        pr.color_ramp.elements[1].position = 0.8; pr.color_ramp.elements[1].color = (1.12, 1.10, 1.06, 1)
        nt.links.new(n_pore.outputs['Fac'], pr.inputs['Fac'])
        nt.links.new(mix_s.outputs['Result'], mix_c.inputs['A'])
        nt.links.new(pr.outputs['Color'], mix_c.inputs['B'])

        mix_h = nt.nodes.new('ShaderNodeMix'); mix_h.data_type = 'FLOAT'; mix_h.inputs['Factor'].default_value = 0.35
        nt.links.new(brick.outputs['Fac'], mix_h.inputs['A'])
        nt.links.new(n_pore.outputs['Fac'], mix_h.inputs['B'])

        albedo_sock, height_sock, bump_d = mix_c.outputs['Result'], mix_h.outputs['Result'], 0.08

    elif kind in ('wood_oak_worn', 'wood_slat_bench'):
        # Rich directional timber grain with growth rings, knots, and lived-in patina
        v_g, w_g = build_seamless_4d(nt, 3.2, 22.0)
        v_f, w_f = build_seamless_4d(nt, 8.0, 56.0)
        n_ring = nt.nodes.new('ShaderNodeTexNoise')
        n_ring.noise_dimensions = '4D'
        n_ring.inputs['Scale'].default_value = 1.8
        n_ring.inputs['Detail'].default_value = 10.0
        n_ring.inputs['Roughness'].default_value = 0.65
        n_ring.inputs['Distortion'].default_value = 1.4
        nt.links.new(v_g, n_ring.inputs['Vector']); nt.links.new(w_g, n_ring.inputs['W'])

        n_fib = nt.nodes.new('ShaderNodeTexNoise')
        n_fib.noise_dimensions = '4D'
        n_fib.inputs['Scale'].default_value = 2.0
        n_fib.inputs['Detail'].default_value = 12.0
        n_fib.inputs['Roughness'].default_value = 0.75
        nt.links.new(v_f, n_fib.inputs['Vector']); nt.links.new(w_f, n_fib.inputs['W'])

        mix_h = nt.nodes.new('ShaderNodeMix'); mix_h.data_type = 'FLOAT'; mix_h.inputs['Factor'].default_value = 0.32
        nt.links.new(n_ring.outputs['Fac'], mix_h.inputs['A'])
        nt.links.new(n_fib.outputs['Fac'], mix_h.inputs['B'])

        cr = nt.nodes.new('ShaderNodeValToRGB')
        if kind == 'wood_oak_worn':
            cr.color_ramp.elements[0].position = 0.20; cr.color_ramp.elements[0].color = (0.065, 0.036, 0.018, 1)
            e1 = cr.color_ramp.elements.new(0.55); e1.color = (0.175, 0.102, 0.052, 1)
            cr.color_ramp.elements[2].position = 0.86; cr.color_ramp.elements[2].color = (0.28, 0.175, 0.095, 1)
        else:
            # Slightly weathered silver-warm honey park bench slats
            cr.color_ramp.elements[0].position = 0.20; cr.color_ramp.elements[0].color = (0.11, 0.068, 0.036, 1)
            e1 = cr.color_ramp.elements.new(0.55); e1.color = (0.26, 0.17, 0.095, 1)
            cr.color_ramp.elements[2].position = 0.86; cr.color_ramp.elements[2].color = (0.38, 0.27, 0.165, 1)
        nt.links.new(mix_h.outputs['Result'], cr.inputs['Fac'])

        albedo_sock, height_sock, bump_d = cr.outputs['Color'], mix_h.outputs['Result'], 0.04

    elif kind == 'metal_cast_worn':
        # Dark cast iron / painted metal with subtle rust flecks and dust
        v_r, w_r = build_seamless_4d(nt, 10.0, 10.0)
        n_r = nt.nodes.new('ShaderNodeTexNoise')
        n_r.noise_dimensions = '4D'
        n_r.inputs['Scale'].default_value = 2.0
        n_r.inputs['Detail'].default_value = 12.0
        n_r.inputs['Roughness'].default_value = 0.78
        nt.links.new(v_r, n_r.inputs['Vector']); nt.links.new(w_r, n_r.inputs['W'])

        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].position = 0.25; cr.color_ramp.elements[0].color = (0.035, 0.040, 0.044, 1)
        e1 = cr.color_ramp.elements.new(0.65); e1.color = (0.075, 0.082, 0.085, 1)
        cr.color_ramp.elements[2].position = 0.78; cr.color_ramp.elements[2].color = (0.16, 0.075, 0.035, 1)  # rust spots
        nt.links.new(n_r.outputs['Fac'], cr.inputs['Fac'])

        albedo_sock, height_sock, bump_d = cr.outputs['Color'], n_r.outputs['Fac'], 0.03

    elif kind == 'fabric_blanket':
        # Woven muted blue-slate cotton blanket with subtle thread texture & soft mottled fading
        v_w, w_w = build_seamless_4d(nt, 48.0, 48.0)
        v_m, w_m = build_seamless_4d(nt, 6.0, 6.0)
        n_w = nt.nodes.new('ShaderNodeTexNoise')
        n_w.noise_dimensions = '4D'; n_w.inputs['Scale'].default_value = 2.0; n_w.inputs['Detail'].default_value = 10.0
        nt.links.new(v_w, n_w.inputs['Vector']); nt.links.new(w_w, n_w.inputs['W'])
        n_m = nt.nodes.new('ShaderNodeTexNoise')
        n_m.noise_dimensions = '4D'; n_m.inputs['Scale'].default_value = 1.6; n_m.inputs['Detail'].default_value = 6.0
        nt.links.new(v_m, n_m.inputs['Vector']); nt.links.new(w_m, n_m.inputs['W'])

        mix_f = nt.nodes.new('ShaderNodeMix'); mix_f.data_type = 'FLOAT'; mix_f.inputs['Factor'].default_value = 0.45
        nt.links.new(n_m.outputs['Fac'], mix_f.inputs['A'])
        nt.links.new(n_w.outputs['Fac'], mix_f.inputs['B'])

        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].position = 0.25; cr.color_ramp.elements[0].color = (0.11, 0.16, 0.22, 1)
        cr.color_ramp.elements[1].position = 0.78; cr.color_ramp.elements[1].color = (0.24, 0.31, 0.39, 1)
        nt.links.new(mix_f.outputs['Result'], cr.inputs['Fac'])
        albedo_sock, height_sock, bump_d = cr.outputs['Color'], n_w.outputs['Fac'], 0.02

    else:  # enamel_worn
        # Slightly aged warm-white porcelain enamel with subtle water-mineral patina
        v_e, w_e = build_seamless_4d(nt, 7.0, 7.0)
        n_e = nt.nodes.new('ShaderNodeTexNoise')
        n_e.noise_dimensions = '4D'; n_e.inputs['Scale'].default_value = 1.8; n_e.inputs['Detail'].default_value = 8.0
        nt.links.new(v_e, n_e.inputs['Vector']); nt.links.new(w_e, n_e.inputs['W'])

        cr = nt.nodes.new('ShaderNodeValToRGB')
        cr.color_ramp.elements[0].position = 0.25; cr.color_ramp.elements[0].color = (0.68, 0.67, 0.63, 1)
        cr.color_ramp.elements[1].position = 0.75; cr.color_ramp.elements[1].color = (0.86, 0.85, 0.82, 1)
        nt.links.new(n_e.outputs['Fac'], cr.inputs['Fac'])
        albedo_sock, height_sock, bump_d = cr.outputs['Color'], n_e.outputs['Fac'], 0.01

    nt.links.new(albedo_sock, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.8
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.85
    bump.inputs['Distance'].default_value = bump_d
    nt.links.new(height_sock, bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def bake_texture(kind: str, size: int = 512, bake_normal: bool = False, normal_size: int = 512):
    clear_scene()
    scene = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=2.0, location=(0, 0, 0))
    plane = bpy.context.active_object
    mat = make_material(kind)
    plane.data.materials.append(mat)
    nt = mat.node_tree

    img_alb = bpy.data.images.new(f"{kind}_albedo", size, size, alpha=False)
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = img_alb
    nt.nodes.active = tex_node

    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    scene.render.bake.margin = 0
    bpy.ops.object.bake(type='DIFFUSE')

    alb_path = os.path.join(OUT_DIR, f"{kind}_albedo.jpg")
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 82
    scene.render.image_settings.color_mode = 'RGB'
    img_alb.save_render(alb_path, scene=scene)
    print(f"Baked {alb_path} ({os.path.getsize(alb_path)//1024} KB)")

    if bake_normal:
        img_nrm = bpy.data.images.new(f"{kind}_normal", normal_size, normal_size, alpha=False)
        img_nrm.colorspace_settings.name = 'Non-Color'
        tex_node.image = img_nrm
        nt.nodes.active = tex_node
        scene.render.bake.normal_space = 'TANGENT'
        scene.render.bake.normal_r = 'POS_X'
        scene.render.bake.normal_g = 'POS_Y'
        scene.render.bake.normal_b = 'POS_Z'
        bpy.ops.object.bake(type='NORMAL')
        nrm_path = os.path.join(OUT_DIR, f"{kind}_normal.jpg")
        img_nrm.save_render(nrm_path, scene=scene)
        print(f"Baked {nrm_path} ({os.path.getsize(nrm_path)//1024} KB)")


def main():
    print("=== Baking T4 Procedural PBR Textures ===")
    bake_texture("siding_cream", size=1024, bake_normal=True, normal_size=512)
    bake_texture("brick_aged", size=1024, bake_normal=True, normal_size=512)
    bake_texture("roof_shingles", size=1024, bake_normal=True, normal_size=512)
    bake_texture("limestone_gothic", size=1024, bake_normal=True, normal_size=512)
    bake_texture("wood_oak_worn", size=512, bake_normal=True, normal_size=256)
    bake_texture("wood_slat_bench", size=512, bake_normal=False)
    bake_texture("metal_cast_worn", size=512, bake_normal=False)
    bake_texture("fabric_blanket", size=512, bake_normal=False)
    bake_texture("enamel_worn", size=512, bake_normal=False)
    print("=== T4 textures complete ===")


if __name__ == "__main__":
    main()
