#!/usr/bin/env python3
"""
Deliverable C: "The Wayfarer" — Original Stylized Dream Courier Character Sheet (1800x900).
Three views (Front, Three-Quarter, Back) on parchment (#F4E9D0) with 2-3 step painterly
toon shading and dark brown ink outline (#3B2F2A, Solidify inverted hull).

Hard rules strictly respected:
- Original cozy dream courier silhouette
- Teal-blue tunic (#2F6F8F) — NO green tunic
- Rounded cozy hooded sand scarf-cloak (#D9C7A3) covering mouth & nose — NO pointed cap
- Ears hidden under rounded hood — NO pointed/elf ears
- Zero triangle emblems, zero sword/shield, zero blue glowing tech runes
- Brown leather belt, boots, and satchel (#8A5A3B) stuffed with rolled parchment letters
- Small brass lantern (#D9A441) glowing warm gold (#F2C14E) in one hand
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO = "/Users/lijia/Projects/one-world-one-dream"
OUT_PNG = os.path.join(REPO, "assets/previews/painted/wayfarer-sheet.png")
OUT_BLEND = os.path.join(REPO, "assets/concepts/painted/wayfarer.blend")


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h, a=1.0):
    h = h.lstrip("#")
    r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), a)


def mix_hex(h1, h2, t):
    c1, c2 = hex_lin(h1), hex_lin(h2)
    return tuple(c1[i] * (1.0 - t) + c2[i] * t for i in range(4))


# ---------------------------------------------------------------------------
# MATERIALS: 2-3 step painterly toon + dark ink outline (#3B2F2A)
# ---------------------------------------------------------------------------

def make_ink_outline_material():
    mat = bpy.data.materials.new("InkOutline")
    mat.use_nodes = True
    mat.use_backface_culling = True
    mat.use_backface_culling_shadow = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = hex_lin("#3B2F2A")
    em.inputs["Strength"].default_value = 1.0

    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Shadow Ray"], mix.inputs["Fac"])
    nt.links.new(em.outputs["Emission"], mix.inputs[1])
    nt.links.new(trans.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def make_toon_material(
    name,
    base_hex,
    shadow_hex,
    hi_hex=None,
    brush_scale=18.0,
    brush_amt=0.05,
    rim_hex="#F7DDB0",
    rim_amt=0.14,
    metallic_spec=False,
):
    """
    2-3 step soft painterly toon material in Blender 5.2 Eevee.
    Uses Diffuse -> ShaderToRGB -> soft stepped ColorRamp + subtle brush texture + warm rim.
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    # White diffuse receiver -> light intensity
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])

    bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(s2r.outputs["Color"], bw.inputs["Color"])

    # Subtle painterly noise on terminator & pigment
    n_tex = nt.nodes.new("ShaderNodeTexNoise")
    n_tex.inputs["Scale"].default_value = brush_scale
    n_tex.inputs["Detail"].default_value = 5.0
    n_tex.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], n_tex.inputs["Vector"])

    # Slightly perturb terminator for hand-painted softness
    mix_l = nt.nodes.new("ShaderNodeMix")
    mix_l.data_type = "FLOAT"
    mix_l.inputs["Factor"].default_value = 0.045
    nt.links.new(bw.outputs["Val"], mix_l.inputs["A"])
    nt.links.new(n_tex.outputs["Fac"], mix_l.inputs["B"])

    # 3-step soft painterly ramp
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "LINEAR"
    cr = ramp.color_ramp
    c_sh = hex_lin(shadow_hex)
    c_mid = hex_lin(base_hex)
    c_hi = hex_lin(hi_hex) if hi_hex else tuple(min(1.0, c_mid[i] * 1.18 + 0.03) if i < 3 else 1.0 for i in range(4))

    cr.elements[0].position = 0.16
    cr.elements[0].color = c_sh
    e1 = cr.elements.new(0.24)
    e1.color = c_mid
    e2 = cr.elements.new(0.62 if not metallic_spec else 0.56)
    e2.color = c_mid
    e3 = cr.elements.new(0.71 if not metallic_spec else 0.63)
    e3.color = c_hi
    cr.elements[-1].position = 0.96
    cr.elements[-1].color = c_hi
    nt.links.new(mix_l.outputs["Result"], ramp.inputs["Fac"])

    # Subtle gouache brush variation on albedo
    brush_ramp = nt.nodes.new("ShaderNodeValToRGB")
    brush_ramp.color_ramp.elements[0].position = 0.25
    brush_ramp.color_ramp.elements[0].color = (1.0 - brush_amt, 1.0 - brush_amt, 1.0 - brush_amt, 1.0)
    brush_ramp.color_ramp.elements[1].position = 0.78
    brush_ramp.color_ramp.elements[1].color = (1.0 + brush_amt * 0.7, 1.0 + brush_amt * 0.65, 1.0 + brush_amt * 0.5, 1.0)
    nt.links.new(n_tex.outputs["Fac"], brush_ramp.inputs["Fac"])

    mul_b = nt.nodes.new("ShaderNodeMix")
    mul_b.data_type = "RGBA"
    mul_b.blend_type = "MULTIPLY"
    mul_b.inputs["Factor"].default_value = 1.0
    nt.links.new(ramp.outputs["Color"], mul_b.inputs["A"])
    nt.links.new(brush_ramp.outputs["Color"], mul_b.inputs["B"])

    # Soft sunrise rim light (Fresnel / LayerWeight)
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.26
    rim_r = nt.nodes.new("ShaderNodeValToRGB")
    rim_r.color_ramp.elements[0].position = 0.56
    rim_r.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    rim_r.color_ramp.elements[1].position = 0.88
    rim_r.color_ramp.elements[1].color = (rim_amt, rim_amt, rim_amt, 1.0)
    nt.links.new(lw.outputs["Facing"], rim_r.inputs["Fac"])

    # Gate rim so it mainly kisses the sunlit side
    rim_gate = nt.nodes.new("ShaderNodeMath")
    rim_gate.operation = "MULTIPLY"
    nt.links.new(rim_r.outputs["Color"], rim_gate.inputs[0])
    nt.links.new(bw.outputs["Val"], rim_gate.inputs[1])

    mix_rim = nt.nodes.new("ShaderNodeMix")
    mix_rim.data_type = "RGBA"
    nt.links.new(rim_gate.outputs["Value"], mix_rim.inputs["Factor"])
    nt.links.new(mul_b.outputs["Result"], mix_rim.inputs["A"])
    mix_rim.inputs["B"].default_value = hex_lin(rim_hex)

    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(mix_rim.outputs["Result"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_flat_material(name, hex_col, strength=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = hex_lin(hex_col)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_lantern_glow_material():
    """Warm lantern glass core (#F2C14E) with soft golden center-to-amber edge gradient."""
    mat = bpy.data.materials.new("LanternGlow")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.42
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = hex_lin("#FFF4C2")
    e1 = ramp.color_ramp.elements.new(0.55)
    e1.color = hex_lin("#F2C14E")
    ramp.color_ramp.elements[-1].position = 1.0
    ramp.color_ramp.elements[-1].color = hex_lin("#E09A2E")
    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])

    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 3.6
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_shadow_disc_material():
    """Soft parchment-tinted oval contact shadow under each figure."""
    mat = bpy.data.materials.new("GroundContactShadow")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "QUADRATIC_SPHERE"
    nt.links.new(tc.outputs["Object"], grad.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.05
    ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (0.45, 0.45, 0.45, 1.0)
    nt.links.new(grad.outputs["Fac"], ramp.inputs["Fac"])

    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = hex_lin("#8A7058")
    em.inputs["Strength"].default_value = 1.0
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(ramp.outputs["Color"], mix.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix.inputs[1])
    nt.links.new(em.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


# ---------------------------------------------------------------------------
# GEOMETRY HELPERS (smooth organic bmesh sculptures)
# ---------------------------------------------------------------------------

def finish_mesh(name, bm, mat, ink_mat, outline_thickness=0.0085, collection=None, smooth=True, subdiv=0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if smooth:
        for f in bm.faces:
            f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    if ink_mat is not None and outline_thickness > 0:
        mesh.materials.append(ink_mat)
    obj = bpy.data.objects.new(name, mesh)
    if collection is not None:
        collection.objects.link(obj)
    else:
        bpy.context.collection.objects.link(obj)
    if subdiv > 0:
        mod_sub = obj.modifiers.new("Subsurf", "SUBSURF")
        mod_sub.levels = subdiv
        mod_sub.render_levels = subdiv
    if ink_mat is not None and outline_thickness > 0:
        mod = obj.modifiers.new("InkOutline", "SOLIDIFY")
        mod.thickness = -outline_thickness
        mod.offset = 1.0
        mod.use_flip_normals = True
        mod.material_offset = 1
        mod.use_rim = False
    return obj


def make_lathe(bm, profile, segs=28, close_bot=True, close_top=True, deform_fn=None):
    """
    profile: list of (z, rx, ry, cx, cy)
    Creates a smooth closed or open lofted shape with optional custom vertex deformation.
    """
    rings = []
    for (z, rx, ry, cx, cy) in profile:
        ring = []
        for k in range(segs):
            ang = 2.0 * math.pi * k / segs
            x = cx + rx * math.cos(ang)
            y = cy + ry * math.sin(ang)
            zz = z
            if deform_fn is not None:
                x, y, zz = deform_fn(x, y, zz, ang)
            ring.append(bm.verts.new((x, y, zz)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    if close_bot and len(rings) > 0:
        z0, _, _, cx0, cy0 = profile[0]
        vc = bm.verts.new((cx0, cy0, z0))
        r0 = rings[0]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((vc, r0[kn], r0[k]))

    if close_top and len(rings) > 0:
        zt, _, _, cxt, cyt = profile[-1]
        vc = bm.verts.new((cxt, cyt, zt))
        rt = rings[-1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((vc, rt[k], rt[kn]))
    return rings


def make_tube(bm, pts, radii, segs=16, cap_start=True, cap_end=True, rx_scale=1.0, ry_scale=1.0):
    """Smooth generalized cylinder along 3D polyline pts with per-point radii."""
    rings = []
    n = len(pts)
    prev_u = None
    for i, p in enumerate(pts):
        p = Vector(p)
        if i == 0:
            t = (Vector(pts[1]) - p).normalized()
        elif i == n - 1:
            t = (p - Vector(pts[i - 1])).normalized()
        else:
            t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        if prev_u is None:
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            u = t.cross(ref).normalized()
        else:
            u = (prev_u - t * prev_u.dot(t))
            u = u.normalized() if u.length > 1e-5 else t.cross(Vector((0, 0, 1))).normalized()
        v = t.cross(u).normalized()
        prev_u = u
        r = radii[i]
        ring = []
        for k in range(segs):
            ang = 2.0 * math.pi * k / segs
            pos = p + u * (math.cos(ang) * r * rx_scale) + v * (math.sin(ang) * r * ry_scale)
            ring.append(bm.verts.new(pos))
        rings.append(ring)

    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    if cap_start:
        vc = bm.verts.new(Vector(pts[0]))
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((vc, rings[0][kn], rings[0][k]))
    if cap_end:
        vc = bm.verts.new(Vector(pts[-1]))
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((vc, rings[-1][k], rings[-1][kn]))
    return rings


def make_ribbon(bm, center_pts, widths, thicknesses, normal_hint=Vector((0, 1, 0))):
    """Thick softly rounded cloth ribbon / strap / scarf tail."""
    rings = []
    n = len(center_pts)
    for i, p in enumerate(center_pts):
        p = Vector(p)
        if i == 0:
            t = (Vector(center_pts[1]) - p).normalized()
        elif i == n - 1:
            t = (p - Vector(center_pts[i - 1])).normalized()
        else:
            t = (Vector(center_pts[i + 1]) - Vector(center_pts[i - 1])).normalized()
        nh = normal_hint[i] if isinstance(normal_hint, list) else normal_hint
        side = t.cross(nh)
        if side.length < 1e-5:
            side = t.cross(Vector((1, 0, 0)))
        side.normalize()
        nrm = side.cross(t).normalized()
        w = widths[i] * 0.5
        th = thicknesses[i] * 0.5
        # 8-point rounded cross-section
        pts_cs = [
            (-w, 0.0),
            (-w * 0.72, th),
            (0.0, th * 1.15),
            (w * 0.72, th),
            (w, 0.0),
            (w * 0.72, -th),
            (0.0, -th * 1.15),
            (-w * 0.72, -th),
        ]
        ring = [bm.verts.new(p + side * sx + nrm * sy) for (sx, sy) in pts_cs]
        rings.append(ring)

    segs = 8
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    # Cap ends
    vc0 = bm.verts.new(Vector(center_pts[0]))
    for k in range(segs):
        kn = (k + 1) % segs
        bm.faces.new((vc0, rings[0][kn], rings[0][k]))
    vc1 = bm.verts.new(Vector(center_pts[-1]))
    for k in range(segs):
        kn = (k + 1) % segs
        bm.faces.new((vc1, rings[-1][k], rings[-1][kn]))


# ---------------------------------------------------------------------------
# BUILD THE WAYFARER CHARACTER (origin at bottom center, facing -Y, height ~1.62m)
# ---------------------------------------------------------------------------

def build_wayfarer(mats, col):
    """
    Constructs one complete Wayfarer character under a root Empty at (0,0,0).
    Character faces -Y (toward camera in Front view).
    Left side of character = +X (viewer's right), Right side = -X (viewer's left).
    Total height: ~1.62m, head height ~0.40m (~1/4 of height!).
    """
    root = bpy.data.objects.new("Wayfarer_Root", None)
    col.objects.link(root)
    objs = []

    def add(o):
        o.parent = root
        objs.append(o)
        return o

    ink = mats["ink"]

    # ---- 1. HEAD & FRIENDLY FACE (z = 1.16 .. 1.54, height ~0.38-0.40m, ~1/4 height) ----
    bm = bmesh.new()
    # Soft stylized rounded anime/storybook head (plump cheeks, gentle chin)
    head_prof = [
        (1.15, 0.045, 0.042, 0.0, 0.00),
        (1.19, 0.115, 0.110, 0.0, -0.008),
        (1.25, 0.165, 0.158, 0.0, -0.012),
        (1.33, 0.178, 0.172, 0.0, -0.006),
        (1.42, 0.172, 0.172, 0.0, 0.002),
        (1.49, 0.145, 0.150, 0.0, 0.008),
        (1.54, 0.088, 0.095, 0.0, 0.010),
        (1.56, 0.020, 0.022, 0.0, 0.010),
    ]
    make_lathe(bm, head_prof, segs=32)
    add(finish_mesh("Head", bm, mats["skin"], ink, outline_thickness=0.007, collection=col))

    # Soft sculpted hair cap + gently sweeping organic bangs peeking naturally under the hood!
    bm = bmesh.new()
    # Full hair dome covering scalp/temples beneath hood (raised slightly at brow so soft tapered bangs define hairline!)
    hair_cap_prof = [
        (1.425, 0.176, 0.173, 0.0, 0.002),
        (1.460, 0.179, 0.177, 0.0, 0.002),
        (1.500, 0.158, 0.162, 0.0, 0.005),
        (1.548, 0.105, 0.112, 0.0, 0.008),
        (1.572, 0.025, 0.028, 0.0, 0.008),
    ]
    make_lathe(bm, hair_cap_prof, segs=28)
    # Soft curved tapered bangs sweeping gently across the forehead (asymmetric cozy anime parting!)
    bang_specs = [
        # (start_x, mid_x, tip_x, tip_z, w_top, w_tip)
        (-0.135, -0.145, -0.142, 1.328, 0.068, 0.018),
        (-0.088, -0.102, -0.110, 1.368, 0.072, 0.016),
        (-0.032, -0.048, -0.062, 1.382, 0.078, 0.016),
        ( 0.022,  0.004, -0.014, 1.388, 0.082, 0.016),
        ( 0.078,  0.088,  0.098, 1.374, 0.074, 0.016),
        ( 0.128,  0.142,  0.140, 1.328, 0.068, 0.018),
    ]
    for sx_b, mx_b, tx_b, tz_b, wt, wtip in bang_specs:
        pts = [
            Vector((sx_b, -0.095, 1.505)),
            Vector((mx_b, -0.162, 1.445)),
            Vector((tx_b, -0.178, tz_b)),
        ]
        make_ribbon(bm, pts, [wt, wt * 0.78, wtip], [0.026, 0.020, 0.008], normal_hint=Vector((0, -1, 0.28)))
    add(finish_mesh("HairBangs", bm, mats["hair"], ink, outline_thickness=0.0045, collection=col))

    # Big warm expressive dark eyes peeking above the scarf + anime catchlights + gentle brows
    bm_eye = bmesh.new()
    bm_iris_glow = bmesh.new()
    bm_hi = bmesh.new()
    bm_brow = bmesh.new()
    for sx in (-1.0, 1.0):
        ex = sx * 0.064
        ey = -0.164
        ez = 1.344
        # Slightly oval warm dark eye
        res = bmesh.ops.create_uvsphere(bm_eye, u_segments=20, v_segments=12, radius=1.0)
        for v in res["verts"]:
            v.co = Vector((v.co.x * 0.026, v.co.y * 0.014, v.co.z * 0.033))
            rot = Matrix.Rotation(sx * math.radians(-16), 3, "Z")
            v.co = rot @ v.co + Vector((ex, ey, ez))
        # Warm honey-brown lower iris glow crescent (gives life and warmth!)
        res_ig = bmesh.ops.create_uvsphere(bm_iris_glow, u_segments=14, v_segments=8, radius=1.0)
        for v in res_ig["verts"]:
            v.co = Vector((v.co.x * 0.016, v.co.y * 0.006, v.co.z * 0.012))
            rot = Matrix.Rotation(sx * math.radians(-16), 3, "Z")
            v.co = rot @ v.co + Vector((ex, ey - 0.010, ez - 0.013))
        # Large crisp white sparkle catchlight (upper-left of each iris)
        res2 = bmesh.ops.create_uvsphere(bm_hi, u_segments=12, v_segments=8, radius=0.009)
        for v in res2["verts"]:
            v.co = Vector((v.co.x * 0.95, v.co.y * 0.55, v.co.z * 1.05)) + Vector((ex - 0.008, ey - 0.012, ez + 0.012))
        # Secondary tiny catchlight
        res3 = bmesh.ops.create_uvsphere(bm_hi, u_segments=10, v_segments=6, radius=0.0042)
        for v in res3["verts"]:
            v.co = Vector((v.co.x, v.co.y * 0.5, v.co.z)) + Vector((ex + 0.009, ey - 0.012, ez - 0.010))
        # Gentle friendly eyebrow
        b_pts = [
            Vector((sx * 0.038, -0.171, 1.396)),
            Vector((sx * 0.066, -0.166, 1.403)),
            Vector((sx * 0.095, -0.152, 1.394)),
        ]
        make_tube(bm_brow, b_pts, [0.0042, 0.0052, 0.0036], segs=8)

    add(finish_mesh("Eyes", bm_eye, mats["eye"], None, 0.0, collection=col))
    add(finish_mesh("EyeIrisWarmth", bm_iris_glow, mats["eye_warm"], None, 0.0, collection=col))
    add(finish_mesh("EyeCatchlights", bm_hi, mats["eye_hi"], None, 0.0, collection=col))
    add(finish_mesh("Eyebrows", bm_brow, mats["ink_solid"], None, 0.0, collection=col))

    # Subtle warm rosy cheek blushes peeking right above the scarf edge
    bm_blush = bmesh.new()
    for sx in (-1.0, 1.0):
        res = bmesh.ops.create_uvsphere(bm_blush, u_segments=14, v_segments=8, radius=1.0)
        for v in res["verts"]:
            v.co = Vector((v.co.x * 0.022, v.co.y * 0.006, v.co.z * 0.012))
            rot = Matrix.Rotation(sx * math.radians(-26), 3, "Z")
            v.co = rot @ v.co + Vector((sx * 0.095, -0.145, 1.312))
    add(finish_mesh("CheekBlush", bm_blush, mats["blush"], None, 0.0, collection=col))

    # ---- 2. ROUNDED COZY HOODED SCARF-CLOAK (#D9C7A3, NO pointed cap!) ----
    # 2a. Thick cozy scarf wrap covering MOUTH AND NOSE (z = 1.08 .. 1.315)
    bm = bmesh.new()
    def scarf_deform(x, y, z, ang):
        # Lift front center slightly over the nose bridge so mouth & nose are snugly covered!
        front = max(0.0, -math.sin(ang))  # -Y is sin(ang) = -1
        nose_lift = 0.026 * (front ** 1.6) * max(0.0, (z - 1.15) / 0.15)
        # Soft horizontal fabric folds
        fold = 0.009 * math.sin((z - 1.10) * 58.0 + math.cos(ang) * 1.4)
        scale = 1.0 + fold / max(0.12, math.hypot(x, y))
        return x * scale, y * scale, z + nose_lift

    scarf_prof = [
        (1.06, 0.215, 0.185, 0.0, 0.010),
        (1.10, 0.235, 0.205, 0.0, 0.005),
        (1.16, 0.228, 0.205, 0.0, -0.004),
        (1.22, 0.214, 0.200, 0.0, -0.012),
        (1.27, 0.200, 0.194, 0.0, -0.016),
        (1.30, 0.186, 0.185, 0.0, -0.014),
        (1.305, 0.160, 0.160, 0.0, -0.006),
    ]
    make_lathe(bm, scarf_prof, segs=36, close_bot=True, close_top=True, deform_fn=scarf_deform)
    add(finish_mesh("ScarfWrap", bm, mats["cloak"], ink, outline_thickness=0.009, collection=col))

    # 2b. Soft rounded cozy HOOD (strictly smooth closed dome around back/top/sides, NEVER pointed, ZERO back gap!)
    bm = bmesh.new()
    u_segs = 36  # full 360-deg loop around the face opening axis (+Y -> -Y)!
    v_segs = 18  # from back-of-head crown pole (alpha=0) to front cozy face rim (alpha=114 deg)
    hood_outer = []
    hood_inner = []
    cx_h, cy_h, cz_h = 0.0, 0.018, 1.368
    alpha_max = math.radians(114.0)
    for iv in range(v_segs + 1):
        fv = iv / v_segs
        alpha = max(0.015, fv * alpha_max)
        sa, ca = math.sin(alpha), math.cos(alpha)
        row_o = []
        row_i = []
        for iu in range(u_segs):
            beta = 2.0 * math.pi * iu / u_segs  # 0 = top (+Z), pi/2 = +X, pi = bottom (-Z), 3pi/2 = -X
            sx_b, cz_b = math.sin(beta), math.cos(beta)
            # Soft cloth drape & natural shoulder fullness at bottom-back
            ripple = 0.005 * math.sin(beta * 4.0) * math.sin(fv * math.pi)
            drape_back = 0.025 * max(0.0, -cz_b) * (1.0 - fv * 0.4)
            rad_x = 0.228 + 0.016 * math.sin(alpha) + ripple
            rad_z = 0.232 + 0.014 * math.sin(alpha)
            rad_y = 0.242 + drape_back
            # Soft rounded hood overhang at top brow, smoothly tucked into scarf collar at chin/neck
            lip_flare = 0.014 * (fv ** 2) * max(0.0, cz_b)
            ox = cx_h + (rad_x + lip_flare) * sa * sx_b
            oy = cy_h + rad_y * ca - 0.018 * (fv ** 1.6)
            oz = cz_h + (rad_z + lip_flare) * sa * cz_b
            # Smoothly tuck bottom underside into the scarf collar (z ~ 1.15)
            if oz < 1.16:
                oz = 1.16 + (oz - 1.16) * 0.28

            dir_v = Vector((ox - cx_h, oy - cy_h, oz - cz_h))
            dlen = max(1e-4, dir_v.length)
            inn = Vector((ox, oy, oz)) - dir_v * (0.024 / dlen)

            row_o.append(bm.verts.new((ox, oy, oz)))
            row_i.append(bm.verts.new(inn))
        hood_outer.append(row_o)
        hood_inner.append(row_i)

    # Outer & inner closed ring faces
    for iv in range(v_segs):
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            bm.faces.new((hood_outer[iv][iu], hood_outer[iv + 1][iu], hood_outer[iv + 1][iun], hood_outer[iv][iun]))
            bm.faces.new((hood_inner[iv][iu], hood_inner[iv][iun], hood_inner[iv + 1][iun], hood_inner[iv + 1][iu]))
    # Cap back pole (iv = 0)
    vc_o = bm.verts.new((cx_h, cy_h + 0.242, cz_h))
    vc_i = bm.verts.new((cx_h, cy_h + 0.218, cz_h))
    for iu in range(u_segs):
        iun = (iu + 1) % u_segs
        bm.faces.new((vc_o, hood_outer[0][iu], hood_outer[0][iun]))
        bm.faces.new((vc_i, hood_inner[0][iun], hood_inner[0][iu]))
    # Stitch front hood rim cleanly (iv = v_segs)
    for iu in range(u_segs):
        iun = (iu + 1) % u_segs
        bm.faces.new((hood_outer[v_segs][iu], hood_inner[v_segs][iu], hood_inner[v_segs][iun], hood_outer[v_segs][iun]))

    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0015)
    add(finish_mesh("Hood", bm, mats["cloak"], ink, outline_thickness=0.0095, collection=col))

    # 2c. Long flowing draped cloak hanging cleanly from under the scarf collar down the back (z = 1.11 -> 0.28)
    # Stays neatly behind the satchel & arms so satchel + rolled letters + teal tunic all shine!
    bm = bmesh.new()
    cu_segs = 32
    cv_segs = 18
    cloak_o = []
    cloak_i = []
    for iv in range(cv_segs + 1):
        fv = iv / cv_segs  # 0 = tucked neatly inside scarf collar (z=1.11), 1 = bottom hem (z=0.28)
        z = 1.11 - fv * 0.83
        rx = 0.205 + 0.145 * (fv ** 0.85)
        ry_back = 0.185 + 0.135 * (fv ** 0.90)
        # Clean angular wrap around the back (+Y): tucked nicely behind shoulders and satchel!
        half_ang = math.radians(96.0 - 8.0 * (fv ** 0.7))
        row_o = []
        row_i = []
        for iu in range(cu_segs + 1):
            fu = iu / cu_segs
            beta = (fu - 0.5) * 2.0 * half_ang  # 0 = straight back (+Y)
            fold = (0.018 * math.sin(beta * 4.8) + 0.010 * math.cos(beta * 7.2 + 0.6)) * (fv ** 1.15)
            hem_dip = -0.042 * math.cos(beta * 0.9) * (fv ** 2)
            x = (rx + fold) * math.sin(beta)
            y = 0.032 + (ry_back + fold) * math.cos(beta)
            zz = z + hem_dip
            n_out = Vector((math.sin(beta), math.cos(beta), 0.0)).normalized()
            th = 0.020
            row_o.append(bm.verts.new((x, y, zz)))
            row_i.append(bm.verts.new((x - n_out.x * th, y - n_out.y * th, zz)))
        cloak_o.append(row_o)
        cloak_i.append(row_i)

    for iv in range(cv_segs):
        for iu in range(cu_segs):
            bm.faces.new((cloak_o[iv][iu], cloak_o[iv][iu + 1], cloak_o[iv + 1][iu + 1], cloak_o[iv + 1][iu]))
            bm.faces.new((cloak_i[iv][iu], cloak_i[iv + 1][iu], cloak_i[iv + 1][iu + 1], cloak_i[iv][iu + 1]))
    for iu in range(cu_segs):
        bm.faces.new((cloak_o[0][iu], cloak_i[0][iu], cloak_i[0][iu + 1], cloak_o[0][iu + 1]))
        bm.faces.new((cloak_o[cv_segs][iu], cloak_o[cv_segs][iu + 1], cloak_i[cv_segs][iu + 1], cloak_i[cv_segs][iu]))
    for iv in range(cv_segs):
        bm.faces.new((cloak_o[iv][0], cloak_o[iv + 1][0], cloak_i[iv + 1][0], cloak_i[iv][0]))
        bm.faces.new((cloak_o[iv][cu_segs], cloak_i[iv][cu_segs], cloak_i[iv + 1][cu_segs], cloak_o[iv + 1][cu_segs]))

    add(finish_mesh("Cloak", bm, mats["cloak"], ink, outline_thickness=0.009, collection=col))

    # 2d. Trailing scarf tail draped casually over the right-front shoulder (clears right wrist cleanly!)
    bm = bmesh.new()
    tail_front = [
        Vector((-0.098, -0.155, 1.12)),
        Vector((-0.115, -0.190, 0.99)),
        Vector((-0.122, -0.205, 0.85)),
        Vector((-0.128, -0.195, 0.70)),
        Vector((-0.136, -0.182, 0.58)),
    ]
    make_ribbon(bm, tail_front, [0.090, 0.094, 0.098, 0.104, 0.108], [0.022, 0.020, 0.018, 0.016, 0.014], normal_hint=Vector((-0.2, -1.0, 0.0)))
    add(finish_mesh("ScarfTailFront", bm, mats["cloak"], ink, outline_thickness=0.0075, collection=col))

    # Subtle crimson decorative woven band near the scarf tail tip (cozy folk detail, zero triangles!)
    bm = bmesh.new()
    band_pts = [
        Vector((-0.131, -0.191, 0.650)),
        Vector((-0.134, -0.185, 0.610)),
    ]
    make_ribbon(bm, band_pts, [0.106, 0.108], [0.020, 0.019], normal_hint=Vector((-0.2, -1.0, 0.0)))
    add(finish_mesh("ScarfAccentStripe", bm, mats["crimson"], None, 0.0, collection=col))

    # ---- 3. TEAL-BLUE TUNIC (#2F6F8F — NEVER green!) ----
    bm = bmesh.new()
    def tunic_deform(x, y, z, ang):
        # Soft gentle skirt pleats below waist (z < 0.72)
        if z < 0.72:
            t = (0.72 - z) / 0.34
            pleat = 0.012 * math.sin(ang * 6.0) * (t ** 1.3)
            r = max(1e-4, math.hypot(x, y))
            return x * (1.0 + pleat / r), y * (1.0 + pleat / r), z
        return x, y, z

    tunic_prof = [
        (0.39, 0.250, 0.195, 0.0, 0.005),  # flared cozy hem
        (0.47, 0.232, 0.180, 0.0, 0.004),
        (0.58, 0.200, 0.155, 0.0, 0.002),
        (0.70, 0.168, 0.132, 0.0, 0.000),  # waist under belt
        (0.78, 0.165, 0.130, 0.0, 0.000),
        (0.92, 0.185, 0.145, 0.0, 0.000),  # chest
        (1.06, 0.192, 0.142, 0.0, 0.002),  # shoulders
        (1.14, 0.125, 0.110, 0.0, 0.002),
    ]
    make_lathe(bm, tunic_prof, segs=32, close_bot=True, close_top=True, deform_fn=tunic_deform)
    add(finish_mesh("TealTunic", bm, mats["tunic"], ink, outline_thickness=0.009, collection=col))

    # Tunic hem subtle sand/cream trim ring at z = 0.39..0.415
    bm = bmesh.new()
    hem_prof = [
        (0.386, 0.255, 0.200, 0.0, 0.005),
        (0.415, 0.248, 0.194, 0.0, 0.005),
    ]
    make_lathe(bm, hem_prof, segs=32, close_bot=True, close_top=True, deform_fn=tunic_deform)
    add(finish_mesh("TunicTrim", bm, mats["parchment_cloth"], ink, outline_thickness=0.006, collection=col))

    # ---- 4. ARMS, SLEEVES, HANDS (Left hand holds brass lantern cleanly to the side!) ----
    # Character's LEFT arm (+X, viewer's right in front view): elbow bent gently outward holding brass lantern
    left_arm_pts = [
        Vector((0.185, 0.005, 1.03)),
        Vector((0.265, -0.025, 0.89)),
        Vector((0.325, -0.095, 0.79)),
        Vector((0.365, -0.165, 0.825)),  # wrist raised slightly to carry lantern naturally!
    ]
    bm = bmesh.new()
    make_tube(bm, left_arm_pts, [0.068, 0.062, 0.058, 0.052], segs=18)
    add(finish_mesh("SleeveLeft", bm, mats["tunic"], ink, outline_thickness=0.0075, collection=col))

    # Left wrist cuff (leather)
    bm = bmesh.new()
    make_tube(bm, [Vector((0.345, -0.132, 0.808)), Vector((0.372, -0.175, 0.830))], [0.056, 0.054], segs=16)
    add(finish_mesh("CuffLeft", bm, mats["leather"], ink, outline_thickness=0.006, collection=col))

    # Left stylized cozy hand (mitten-like rounded hand gripping lantern ring)
    hand_l_pos = Vector((0.392, -0.202, 0.840))
    bm = bmesh.new()
    res = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.045)
    for v in res["verts"]:
        v.co = Vector((v.co.x * 1.05, v.co.y * 1.15, v.co.z * 0.92)) + hand_l_pos
    # Cute thumb wrapping over handle
    res_t = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=8, radius=0.020)
    for v in res_t["verts"]:
        v.co = Vector((v.co.x * 0.9, v.co.y * 1.2, v.co.z * 0.9)) + hand_l_pos + Vector((-0.025, -0.015, 0.018))
    add(finish_mesh("HandLeft", bm, mats["skin"], ink, outline_thickness=0.006, collection=col))

    # Character's RIGHT arm (-X, viewer's left in front view): tucked comfortably forward with hand resting on satchel strap!
    right_arm_pts = [
        Vector((-0.185, 0.000, 1.02)),
        Vector((-0.240, -0.045, 0.87)),
        Vector((-0.235, -0.115, 0.77)),
        Vector((-0.175, -0.155, 0.78)),
    ]
    bm = bmesh.new()
    make_tube(bm, right_arm_pts, [0.066, 0.060, 0.056, 0.050], segs=18)
    add(finish_mesh("SleeveRight", bm, mats["tunic"], ink, outline_thickness=0.0075, collection=col))

    # Right wrist cuff (leather)
    bm = bmesh.new()
    make_tube(bm, [Vector((-0.205, -0.138, 0.774)), Vector((-0.168, -0.160, 0.782))], [0.053, 0.051], segs=16)
    add(finish_mesh("CuffRight", bm, mats["leather"], ink, outline_thickness=0.006, collection=col))

    # Right stylized hand resting cozily on cross-body satchel strap
    hand_r_pos = Vector((-0.135, -0.172, 0.785))
    bm = bmesh.new()
    res = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.042)
    for v in res["verts"]:
        v.co = Vector((v.co.x * 1.15, v.co.y * 0.95, v.co.z * 0.95)) + hand_r_pos
    add(finish_mesh("HandRight", bm, mats["skin"], ink, outline_thickness=0.006, collection=col))

    # ---- 5. LEGS & STURDY CUFFED BROWN LEATHER BOOTS (#8A5A3B) ----
    for side, sx in (("Left", 1.0), ("Right", -1.0)):
        lx = sx * 0.095
        # Snug trousers peeking under tunic hem (z = 0.28 .. 0.44)
        bm = bmesh.new()
        leg_prof = [
            (0.26, 0.055, 0.055, lx, 0.005),
            (0.45, 0.068, 0.068, lx, 0.005),
        ]
        make_lathe(bm, leg_prof, segs=18)
        add(finish_mesh(f"Leg_{side}", bm, mats["trousers"], ink, outline_thickness=0.0065, collection=col))

        # Sturdy rounded leather boot shaft + folded top cuff + rounded toe + thick sole
        bm = bmesh.new()
        boot_prof = [
            (0.032, 0.066, 0.072, lx, 0.000),
            (0.085, 0.064, 0.068, lx, 0.004),
            (0.180, 0.066, 0.068, lx, 0.006),
            (0.265, 0.074, 0.074, lx, 0.006),
            (0.295, 0.078, 0.078, lx, 0.006),
        ]
        make_lathe(bm, boot_prof, segs=20)
        # Rounded friendly toe box facing -Y (slightly outward)
        res_toe = bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=10, radius=1.0)
        for v in res_toe["verts"]:
            vx = v.co.x * 0.066
            vy = v.co.y * 0.095
            vz = v.co.z * 0.052
            if vz < -0.020:
                vz = -0.020
            rot = Matrix.Rotation(sx * math.radians(-8), 3, "Z")
            v.co = rot @ Vector((vx, vy, vz)) + Vector((lx + sx * 0.008, -0.052, 0.052))
        add(finish_mesh(f"Boot_{side}", bm, mats["leather"], ink, outline_thickness=0.0075, collection=col))

        # Folded cozy boot cuff collar
        bm = bmesh.new()
        cuff_prof = [
            (0.242, 0.083, 0.084, lx, 0.006),
            (0.275, 0.087, 0.088, lx, 0.006),
            (0.305, 0.082, 0.083, lx, 0.006),
        ]
        make_lathe(bm, cuff_prof, segs=20)
        add(finish_mesh(f"BootCuff_{side}", bm, mats["leather_dark"], ink, outline_thickness=0.0065, collection=col))

        # Thick dark boot sole resting cleanly on z = 0.0
        bm = bmesh.new()
        sole_prof = [
            (0.000, 0.072, 0.118, lx + sx * 0.005, -0.030),
            (0.032, 0.070, 0.115, lx + sx * 0.005, -0.028),
        ]
        make_lathe(bm, sole_prof, segs=20)
        add(finish_mesh(f"BootSole_{side}", bm, mats["sole"], ink, outline_thickness=0.006, collection=col))

    # ---- 6. WIDE LEATHER BELT (#8A5A3B) + SIMPLE ROUNDED-SQUARE BRASS BUCKLE (#D9A441) ----
    bm = bmesh.new()
    belt_prof = [
        (0.700, 0.179, 0.144, 0.0, 0.000),
        (0.735, 0.181, 0.146, 0.0, 0.000),
        (0.785, 0.178, 0.144, 0.0, 0.000),
    ]
    make_lathe(bm, belt_prof, segs=32)
    add(finish_mesh("Belt", bm, mats["leather"], ink, outline_thickness=0.007, collection=col))

    # Simple rounded-square brass buckle at front center (zero triangles!)
    bm = bmesh.new()
    b_pts = [
        Vector((-0.036, -0.150, 0.778)),
        Vector(( 0.036, -0.150, 0.778)),
        Vector(( 0.036, -0.150, 0.706)),
        Vector((-0.036, -0.150, 0.706)),
        Vector((-0.036, -0.150, 0.778)),
    ]
    make_tube(bm, b_pts, [0.011] * 5, segs=10)
    # Center pin
    make_tube(bm, [Vector((-0.032, -0.153, 0.742)), Vector((0.014, -0.155, 0.742))], [0.006, 0.005], segs=8)
    add(finish_mesh("BeltBuckle", bm, mats["brass"], ink, outline_thickness=0.0045, collection=col))

    # ---- 7. CROSS-BODY LEATHER COURIER SATCHEL (#8A5A3B) STUFFED WITH ROLLED LETTERS ----
    # Cross-body strap from left shoulder (+X) down across teal chest to right hip (-X)
    bm = bmesh.new()
    strap_front = [
        Vector(( 0.135, -0.105, 1.07)),
        Vector(( 0.070, -0.148, 0.96)),
        Vector((-0.025, -0.156, 0.84)),
        Vector((-0.125, -0.142, 0.73)),
        Vector((-0.210, -0.075, 0.65)),
    ]
    make_ribbon(bm, strap_front, [0.038] * 5, [0.014] * 5, normal_hint=Vector((0.2, -1.0, 0.1)))
    # Back continuation of strap from right hip around back to left shoulder
    strap_back = [
        Vector((-0.210,  0.045, 0.65)),
        Vector((-0.120,  0.148, 0.75)),
        Vector(( 0.000,  0.165, 0.88)),
        Vector(( 0.115,  0.140, 1.02)),
        Vector(( 0.135,  0.060, 1.09)),
    ]
    make_ribbon(bm, strap_back, [0.038] * 5, [0.014] * 5, normal_hint=Vector((-0.1, 1.0, 0.1)))
    add(finish_mesh("SatchelStrap", bm, mats["leather_dark"], ink, outline_thickness=0.0055, collection=col))

    # Plump cozy leather satchel hanging clearly OUTSIDE on the right hip (-X), proudly visible in Front, 3/4 AND Back!
    sat_center = Vector((-0.275, -0.010, 0.555))
    sat_rot = Euler((math.radians(4), math.radians(14), math.radians(22)), "XYZ").to_matrix().to_4x4()
    sat_xform = Matrix.Translation(sat_center) @ sat_rot

    bm = bmesh.new()
    # Rounded plump bag body
    res = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.16, segments=3, affect="EDGES")
    for v in bm.verts:
        v.co = Vector((v.co.x * 0.125, v.co.y * 0.255, v.co.z * 0.205))
        v.co.x *= 1.0 + 0.16 * (1.0 - (v.co.z / 0.105) ** 2)
        v.co = sat_xform @ v.co
    add(finish_mesh("SatchelBody", bm, mats["leather"], ink, outline_thickness=0.0075, collection=col))

    # Satchel curved fold-over flap (partially open & lifted by the overflowing rolled letters!)
    bm = bmesh.new()
    flap_pts = [
        Vector(( 0.032, 0.0, 0.098)),
        Vector((-0.025, 0.0, 0.132)),
        Vector((-0.080, 0.0, 0.094)),
        Vector((-0.086, 0.0, 0.006)),
    ]
    flap_pts_w = [sat_xform @ p for p in flap_pts]
    nrm_w = (sat_rot.to_3x3() @ Vector((-1, 0, 0.2))).normalized()
    make_ribbon(bm, flap_pts_w, [0.245, 0.250, 0.245, 0.220], [0.020, 0.020, 0.018, 0.015], normal_hint=nrm_w)
    add(finish_mesh("SatchelFlap", bm, mats["leather_dark"], ink, outline_thickness=0.0065, collection=col))

    # Small round brass satchel clasp button (no triangles!)
    bm = bmesh.new()
    res = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.020)
    clasp_pos = sat_xform @ Vector((-0.092, 0.0, 0.018))
    for v in res["verts"]:
        v.co = Vector((v.co.x * 0.6, v.co.y, v.co.z)) + clasp_pos
    add(finish_mesh("SatchelClasp", bm, mats["brass"], ink, outline_thickness=0.0035, collection=col))

    # 6 ROLLED PARCHMENT LETTERS (#F4E9D0) overflowing happily out of the satchel, tied with crimson ribbons!
    bm_scrolls = bmesh.new()
    bm_ribbons = bmesh.new()
    scroll_specs = [
        # (local_base, local_dir, length, radius)
        (Vector((-0.008, -0.082, 0.068)), Vector((-0.34, -0.40, 1.0)), 0.175, 0.025),
        (Vector(( 0.006, -0.034, 0.072)), Vector((-0.22, -0.14, 1.0)), 0.190, 0.026),
        (Vector((-0.012,  0.018, 0.070)), Vector((-0.38,  0.14, 1.0)), 0.172, 0.024),
        (Vector(( 0.008,  0.072, 0.066)), Vector((-0.24,  0.38, 1.0)), 0.182, 0.025),
        (Vector((-0.026, -0.056, 0.060)), Vector((-0.55, -0.26, 0.90)), 0.155, 0.022),
        (Vector((-0.024,  0.052, 0.062)), Vector((-0.52,  0.28, 0.90)), 0.160, 0.023),
    ]
    for base_l, dir_l, slen, srad in scroll_specs:
        d = dir_l.normalized()
        p0 = sat_xform @ base_l
        p1 = sat_xform @ (base_l + d * slen)
        make_tube(bm_scrolls, [p0, p1], [srad, srad * 1.05], segs=12)
        rmid = sat_xform @ (base_l + d * (slen * 0.66))
        r0 = sat_xform @ (base_l + d * (slen * 0.58))
        r1 = sat_xform @ (base_l + d * (slen * 0.74))
        make_tube(bm_ribbons, [r0, r1], [srad * 1.18, srad * 1.18], segs=12)
        res_s = bmesh.ops.create_uvsphere(bm_ribbons, u_segments=10, v_segments=6, radius=0.011)
        seal_off = (sat_rot.to_3x3() @ Vector((-srad * 1.15, 0.0, 0.0)))
        for v in res_s["verts"]:
            v.co += rmid + seal_off

    add(finish_mesh("RolledLetters", bm_scrolls, mats["parchment_scroll"], ink, outline_thickness=0.0045, collection=col))
    add(finish_mesh("LetterRibbons", bm_ribbons, mats["crimson"], ink, outline_thickness=0.0025, collection=col))

    # ---- 8. SMALL BRASS LANTERN (#D9A441) GLOWING WARM GOLD (#F2C14E) HELD IN LEFT HAND ----
    # Lantern hangs cleanly directly beneath the left hand (hand_l_pos = (0.392, -0.202, 0.840))
    lx_c, ly_c, lz_top = 0.415, -0.215, 0.770

    # Brass handle loop up into left hand + rounded dome cap + base dish + 4 thin protective cage ribs
    bm_brass = bmesh.new()
    # Curved carry handle arch connecting top ring to left hand
    h_pts = []
    for k in range(13):
        t = k / 12.0
        ang = math.pi * t
        hx = lx_c + 0.042 * math.cos(ang)
        hy = ly_c + 0.005 * math.sin(ang)
        hz = lz_top + 0.025 + 0.068 * math.sin(ang)
        h_pts.append(Vector((hx, hy, hz)))
    make_tube(bm_brass, h_pts, [0.0065] * len(h_pts), segs=10)

    # Top hanging finial ring
    fin_prof = [
        (lz_top + 0.020, 0.015, 0.015, lx_c, ly_c),
        (lz_top + 0.036, 0.018, 0.018, lx_c, ly_c),
        (lz_top + 0.045, 0.008, 0.008, lx_c, ly_c),
    ]
    make_lathe(bm_brass, fin_prof, segs=16)

    # Cozy rounded brass lantern roof dome (soft onion/bell dome, NOT a sharp triangle!)
    cap_prof = [
        (lz_top - 0.012, 0.088, 0.088, lx_c, ly_c),
        (lz_top - 0.002, 0.092, 0.092, lx_c, ly_c),
        (lz_top + 0.012, 0.062, 0.062, lx_c, ly_c),
        (lz_top + 0.026, 0.034, 0.034, lx_c, ly_c),
    ]
    make_lathe(bm_brass, cap_prof, segs=20)

    # Bottom rounded brass dish base
    base_z = lz_top - 0.165
    base_prof = [
        (base_z - 0.018, 0.048, 0.048, lx_c, ly_c),
        (base_z - 0.008, 0.074, 0.074, lx_c, ly_c),
        (base_z + 0.008, 0.084, 0.084, lx_c, ly_c),
        (base_z + 0.016, 0.068, 0.068, lx_c, ly_c),
    ]
    make_lathe(bm_brass, base_prof, segs=20)

    # 4 delicate curved brass cage ribs framing the glowing glass bulb
    for k in range(4):
        ang = math.radians(45 + 90 * k)
        ca, sa = math.cos(ang), math.sin(ang)
        rib_pts = [
            Vector((lx_c + 0.072 * ca, ly_c + 0.072 * sa, lz_top - 0.008)),
            Vector((lx_c + 0.082 * ca, ly_c + 0.082 * sa, lz_top - 0.058)),
            Vector((lx_c + 0.080 * ca, ly_c + 0.080 * sa, lz_top - 0.115)),
            Vector((lx_c + 0.070 * ca, ly_c + 0.070 * sa, base_z + 0.010)),
        ]
        make_tube(bm_brass, rib_pts, [0.0055] * 4, segs=8)

    add(finish_mesh("BrassLanternFrame", bm_brass, mats["brass"], ink, outline_thickness=0.004, collection=col))

    # Glowing warm glass bulb (#F2C14E with bloom!) inside the brass cage
    bm_glow = bmesh.new()
    glow_prof = [
        (base_z + 0.014, 0.056, 0.056, lx_c, ly_c),
        (base_z + 0.055, 0.068, 0.068, lx_c, ly_c),
        (base_z + 0.112, 0.068, 0.068, lx_c, ly_c),
        (lz_top - 0.010, 0.054, 0.054, lx_c, ly_c),
    ]
    make_lathe(bm_glow, glow_prof, segs=20)
    o_glow = finish_mesh("LanternGlassGlow", bm_glow, mats["lantern_glow"], None, 0.0, collection=col)
    o_glow.visible_shadow = False
    add(o_glow)

    return root, objs


def add_contact_shadow(name, x_pos, mat, col):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.42)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (x_pos, 0.0, 0.002)
    obj.scale = (1.05, 0.72, 1.0)
    obj.visible_shadow = False
    col.objects.link(obj)
    return obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 48
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"

    # --- 1. PARCHMENT BACKGROUND (#F4E9D0) with subtle storybook paper grain ---
    world = bpy.data.worlds.new("ParchmentWorld")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new("ShaderNodeOutputWorld")

    tc_w = wnt.nodes.new("ShaderNodeTexCoord")
    # Subtle warm vignette + paper fiber grain on #F4E9D0
    n_paper = wnt.nodes.new("ShaderNodeTexNoise")
    n_paper.inputs["Scale"].default_value = 95.0
    n_paper.inputs["Detail"].default_value = 6.0
    nt_links = wnt.links
    nt_links.new(tc_w.outputs["Window"], n_paper.inputs["Vector"])

    # Soft radial paper edge warming
    sep_w = wnt.nodes.new("ShaderNodeSeparateXYZ")
    nt_links.new(tc_w.outputs["Window"], sep_w.inputs["Vector"])
    # Subtle horizontal paper tone variation
    mix_p = wnt.nodes.new("ShaderNodeMix")
    mix_p.data_type = "RGBA"
    mix_p.inputs["Factor"].default_value = 0.035
    mix_p.inputs["A"].default_value = hex_lin("#F4E9D0")
    mix_p.inputs["B"].default_value = hex_lin("#DFCFAF")
    nt_links.new(n_paper.outputs["Fac"], mix_p.inputs["Factor"])
    # Keep paper grain very gentle (~2.5%)
    mr = wnt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 0.0
    mr.inputs["From Max"].default_value = 1.0
    mr.inputs["To Min"].default_value = 0.0
    mr.inputs["To Max"].default_value = 0.14
    nt_links.new(n_paper.outputs["Fac"], mr.inputs["Value"])
    nt_links.new(mr.outputs["Result"], mix_p.inputs["Factor"])

    wbg_cam = wnt.nodes.new("ShaderNodeBackground")
    nt_links.new(mix_p.outputs["Result"], wbg_cam.inputs["Color"])
    wbg_cam.inputs["Strength"].default_value = 1.0

    # Keep world lighting gentle so our directional toon steps stay crisp & clean!
    wbg_env = wnt.nodes.new("ShaderNodeBackground")
    wbg_env.inputs["Color"].default_value = hex_lin("#CFE9F1")
    wbg_env.inputs["Strength"].default_value = 0.10

    wlp = wnt.nodes.new("ShaderNodeLightPath")
    wmix = wnt.nodes.new("ShaderNodeMixShader")
    nt_links.new(wlp.outputs["Is Camera Ray"], wmix.inputs["Fac"])
    nt_links.new(wbg_env.outputs["Background"], wmix.inputs[1])
    nt_links.new(wbg_cam.outputs["Background"], wmix.inputs[2])
    nt_links.new(wmix.outputs["Shader"], wout.inputs["Surface"])

    # --- 2. MATERIALS (Palette exact hexes) ---
    mats = {
        "ink": make_ink_outline_material(),
        "ink_solid": make_flat_material("InkSolid", "#3B2F2A", 1.0),
        "cloak": make_toon_material(
            "SandCloak", base_hex="#D9C7A3", shadow_hex="#A79172", hi_hex="#EAE0C8",
            brush_scale=16.0, brush_amt=0.055, rim_hex="#FFF3D4", rim_amt=0.14
        ),
        "tunic": make_toon_material(
            "TealTunic", base_hex="#2F6F8F", shadow_hex="#1E4B66", hi_hex="#468CAE",
            brush_scale=20.0, brush_amt=0.05, rim_hex="#CFE9F1", rim_amt=0.16
        ),
        "leather": make_toon_material(
            "Leather", base_hex="#8A5A3B", shadow_hex="#5A3724", hi_hex="#A8734F",
            brush_scale=24.0, brush_amt=0.06, rim_hex="#F7DDB0", rim_amt=0.14
        ),
        "leather_dark": make_toon_material(
            "LeatherDark", base_hex="#6D442B", shadow_hex="#472B1C", hi_hex="#8A5A3B",
            brush_scale=24.0, brush_amt=0.05, rim_hex="#F7DDB0", rim_amt=0.12
        ),
        "sole": make_toon_material(
            "BootSole", base_hex="#47332A", shadow_hex="#2E201A", hi_hex="#5C4438",
            brush_scale=20.0, brush_amt=0.04, rim_hex="#D9C7A3", rim_amt=0.06
        ),
        "trousers": make_toon_material(
            "Trousers", base_hex="#4B5A68", shadow_hex="#313C47", hi_hex="#627382",
            brush_scale=22.0, brush_amt=0.04, rim_hex="#CFE9F1", rim_amt=0.10
        ),
        "brass": make_toon_material(
            "BrassGold", base_hex="#D9A441", shadow_hex="#996B24", hi_hex="#F7D57E",
            brush_scale=28.0, brush_amt=0.04, rim_hex="#FFF6D2", rim_amt=0.28, metallic_spec=True
        ),
        "lantern_glow": make_lantern_glow_material(),
        "skin": make_toon_material(
            "Skin", base_hex="#F1C7A5", shadow_hex="#CF9B78", hi_hex="#FCE0C6",
            brush_scale=20.0, brush_amt=0.025, rim_hex="#FFF3DD", rim_amt=0.10
        ),
        "hair": make_toon_material(
            "Hair", base_hex="#5A3D31", shadow_hex="#3B2720", hi_hex="#7A5645",
            brush_scale=22.0, brush_amt=0.04, rim_hex="#F7DDB0", rim_amt=0.12
        ),
        "eye": make_flat_material("EyeDark", "#2A1E1A", 1.0),
        "eye_warm": make_flat_material("EyeWarmth", "#6E4730", 1.0),
        "eye_hi": make_flat_material("EyeHighlight", "#FFFDF8", 1.15),
        "blush": make_flat_material("CheekBlush", "#E59684", 1.0),
        "parchment_cloth": make_toon_material(
            "TunicTrim", base_hex="#E8D5AE", shadow_hex="#BDA882", hi_hex="#F6ECD2",
            brush_scale=18.0, brush_amt=0.04, rim_hex="#FFF5D8", rim_amt=0.10
        ),
        "parchment_scroll": make_toon_material(
            "RolledScroll", base_hex="#F4E9D0", shadow_hex="#CBB996", hi_hex="#FFF8E8",
            brush_scale=25.0, brush_amt=0.03, rim_hex="#FFFDF5", rim_amt=0.10
        ),
        "crimson": make_toon_material(
            "CrimsonSeal", base_hex="#B23A48", shadow_hex="#7A222E", hi_hex="#D05360",
            brush_scale=24.0, brush_amt=0.03, rim_hex="#F7DDB0", rim_amt=0.12
        ),
        "shadow_disc": make_shadow_disc_material(),
    }

    # --- 3. PLACE THREE VIEWS SIDE-BY-SIDE (Front, Three-Quarter, Back) ---
    # Front (left), Three-Quarter (center, +38 deg turns satchel + rolled letters AND face + lantern toward camera!), Back (right)
    views = [
        ("Wayfarer_Front", -1.24, math.radians(0.0)),
        ("Wayfarer_ThreeQuarter", 0.00, math.radians(38.0)),
        ("Wayfarer_Back", 1.24, math.radians(180.0)),
    ]

    for vname, xpos, zrot in views:
        col = bpy.data.collections.new(vname)
        scene.collection.children.link(col)
        root, _ = build_wayfarer(mats, col)
        root.name = vname + "_Root"
        root.location = (xpos, 0.0, 0.0)
        root.rotation_euler = (0.0, 0.0, zrot)
        add_contact_shadow(vname + "_Shadow", xpos, mats["shadow_disc"], col)

        # Warm local lantern point light kissing nearby tunic/cloak/hand with golden lantern light!
        pl = bpy.data.lights.new(vname + "_LanternLight", type="POINT")
        pl.energy = 2.6
        pl.color = hex_lin("#F2C14E")[:3]
        pl.shadow_soft_size = 0.08
        pl_obj = bpy.data.objects.new(vname + "_LanternLight", pl)
        pl_obj.parent = root
        pl_obj.location = (0.415, -0.215, 0.68)
        col.objects.link(pl_obj)

    # --- 4. LIGHTING: Warm cozy upper-left sunrise key sun + gentle cool shadow fill ---
    sun = bpy.data.lights.new("CozyKeySun", type="SUN")
    sun.energy = 1.65
    sun.color = (1.0, 0.94, 0.84)
    sun.angle = math.radians(8.0)
    o_sun = bpy.data.objects.new("CozyKeySun", sun)
    o_sun.rotation_euler = Euler((math.radians(48), math.radians(6), math.radians(-34)))
    scene.collection.objects.link(o_sun)

    # Subtle fill sun from lower-right so dark shadow band stays warm & readable
    fill = bpy.data.lights.new("SoftSkyFill", type="SUN")
    fill.energy = 0.22
    fill.color = (0.76, 0.88, 1.0)
    o_fill = bpy.data.objects.new("SoftSkyFill", fill)
    o_fill.rotation_euler = Euler((math.radians(65), math.radians(0), math.radians(140)))
    scene.collection.objects.link(o_fill)

    # --- 5. ORTHOGRAPHIC CAMERA (1800x900, 2:1 aspect, crisp uniform scale across all 3 views!) ---
    cam = bpy.data.cameras.new("SheetCam")
    cam.type = "ORTHO"
    cam.ortho_scale = 3.92
    o_cam = bpy.data.objects.new("SheetCam", cam)
    o_cam.location = (0.0, -4.5, 1.02)
    o_cam.rotation_euler = Euler((math.radians(87.2), 0.0, 0.0))
    scene.collection.objects.link(o_cam)
    scene.camera = o_cam

    # --- 6. COMPOSITOR: Subtle warm lantern bloom ---
    ng = bpy.data.node_groups.new("WayfarerComp", "CompositorNodeTree")
    scene.compositing_node_group = ng
    ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    rl = ng.nodes.new("CompositorNodeRLayers")
    gl = ng.nodes.new("CompositorNodeGlare")
    gl.inputs["Type"].default_value = "Bloom"
    gl.inputs["Quality"].default_value = "High"
    gl.inputs["Threshold"].default_value = 1.15
    gl.inputs["Strength"].default_value = 0.55
    gl.inputs["Size"].default_value = 0.55
    out_c = ng.nodes.new("NodeGroupOutput")
    ng.links.new(rl.outputs["Image"], gl.inputs["Image"])
    ng.links.new(gl.outputs["Image"], out_c.inputs["Image"])

    # --- 7. SAVE .BLEND & RENDER 1800x900 PNG ---
    os.makedirs(os.path.dirname(OUT_PNG), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)

    scene.render.resolution_x = 1800
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.compression = 45
    scene.render.filepath = OUT_PNG

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, compress=True)
    bpy.ops.render.render(write_still=True)

    sz_png = os.path.getsize(OUT_PNG) // 1024
    sz_bl = os.path.getsize(OUT_BLEND) // 1024
    print(f"Saved {OUT_PNG} ({sz_png} KB) and {OUT_BLEND} ({sz_bl} KB)")


if __name__ == "__main__":
    main()
