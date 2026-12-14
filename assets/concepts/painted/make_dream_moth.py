#!/usr/bin/env python3
"""
Deliverable D: "Dream Moth" — Original Cozy Companion Creature Render (800x800).
Round fluffy cream moth with soft lantern-glow wings (pale gold to peach),
big dark shiny eyes, feathery antennae, tiny tucked feet, painterly toon shading
with dark brown ink outline (#3B2F2A) on parchment (#F4E9D0) background.
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO = "/Users/lijia/Projects/one-world-one-dream"
OUT_PNG = os.path.join(REPO, "assets/previews/painted/dream-moth.png")
OUT_BLEND = os.path.join(REPO, "assets/concepts/painted/dream_moth.blend")


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h, a=1.0):
    h = h.lstrip("#")
    r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), a)


# ---------------------------------------------------------------------------
# MATERIALS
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


def make_toon_material(name, base_hex, shadow_hex, hi_hex, brush_scale=14.0, brush_amt=0.045, rim_hex="#FFF2C8", rim_amt=0.18):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])
    bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(s2r.outputs["Color"], bw.inputs["Color"])

    n_tex = nt.nodes.new("ShaderNodeTexNoise")
    n_tex.inputs["Scale"].default_value = brush_scale
    n_tex.inputs["Detail"].default_value = 5.0
    n_tex.inputs["Roughness"].default_value = 0.6
    nt.links.new(tc.outputs["Object"], n_tex.inputs["Vector"])

    mix_l = nt.nodes.new("ShaderNodeMix")
    mix_l.data_type = "FLOAT"
    mix_l.inputs["Factor"].default_value = 0.05
    nt.links.new(bw.outputs["Val"], mix_l.inputs["A"])
    nt.links.new(n_tex.outputs["Fac"], mix_l.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.elements[0].position = 0.16
    cr.elements[0].color = hex_lin(shadow_hex)
    e1 = cr.elements.new(0.26)
    e1.color = hex_lin(base_hex)
    e2 = cr.elements.new(0.60)
    e2.color = hex_lin(base_hex)
    e3 = cr.elements.new(0.72)
    e3.color = hex_lin(hi_hex)
    cr.elements[-1].position = 0.95
    cr.elements[-1].color = hex_lin(hi_hex)
    nt.links.new(mix_l.outputs["Result"], ramp.inputs["Fac"])

    brush_r = nt.nodes.new("ShaderNodeValToRGB")
    brush_r.color_ramp.elements[0].position = 0.25
    brush_r.color_ramp.elements[0].color = (1.0 - brush_amt, 1.0 - brush_amt, 1.0 - brush_amt, 1.0)
    brush_r.color_ramp.elements[1].position = 0.78
    brush_r.color_ramp.elements[1].color = (1.0 + brush_amt * 0.6, 1.0 + brush_amt * 0.55, 1.0 + brush_amt * 0.45, 1.0)
    nt.links.new(n_tex.outputs["Fac"], brush_r.inputs["Fac"])

    mul_b = nt.nodes.new("ShaderNodeMix")
    mul_b.data_type = "RGBA"
    mul_b.blend_type = "MULTIPLY"
    mul_b.inputs["Factor"].default_value = 1.0
    nt.links.new(ramp.outputs["Color"], mul_b.inputs["A"])
    nt.links.new(brush_r.outputs["Color"], mul_b.inputs["B"])

    # Warm golden rim glow from the lantern wings
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.30
    rim_r = nt.nodes.new("ShaderNodeValToRGB")
    rim_r.color_ramp.elements[0].position = 0.52
    rim_r.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    rim_r.color_ramp.elements[1].position = 0.88
    rim_r.color_ramp.elements[1].color = (rim_amt, rim_amt, rim_amt, 1.0)
    nt.links.new(lw.outputs["Facing"], rim_r.inputs["Fac"])

    mix_rim = nt.nodes.new("ShaderNodeMix")
    mix_rim.data_type = "RGBA"
    nt.links.new(rim_r.outputs["Color"], mix_rim.inputs["Factor"])
    nt.links.new(mul_b.outputs["Result"], mix_rim.inputs["A"])
    mix_rim.inputs["B"].default_value = hex_lin(rim_hex)

    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(mix_rim.outputs["Result"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_lantern_wing_material():
    """
    Soft lantern-glow painted wings: luminous pale gold (#FFF1B8 / #F2C14E) near body
    melting into warm sunlit peach (#F7C297 -> #E89A78) at outer margins, with soft
    2-step toon response, painted brush grain, and gentle golden inner-wing luminescence!
    Uses UV coordinates (u = 0 at wing root -> 1 at wing tip, v = 0 bottom -> 1 top).
    """
    mat = bpy.data.materials.new("LanternGlowWings")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["UV"], sep.inputs["Vector"])

    # Painterly noise to make the gold-to-peach blend look softly hand-brushed!
    n_brush = nt.nodes.new("ShaderNodeTexNoise")
    n_brush.inputs["Scale"].default_value = 9.0
    n_brush.inputs["Detail"].default_value = 5.0
    n_brush.inputs["Roughness"].default_value = 0.62
    nt.links.new(tc.outputs["UV"], n_brush.inputs["Vector"])

    # Perturb radial U coordinate slightly with brush noise
    mix_u = nt.nodes.new("ShaderNodeMix")
    mix_u.data_type = "FLOAT"
    mix_u.inputs["Factor"].default_value = 0.12
    nt.links.new(sep.outputs["X"], mix_u.inputs["A"])
    nt.links.new(n_brush.outputs["Fac"], mix_u.inputs["B"])

    # Wing color ramp: pale lantern gold -> rich lantern gold -> warm peach -> rosy peach edge
    col_ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = col_ramp.color_ramp
    cr.elements[0].position = 0.04
    cr.elements[0].color = hex_lin("#FFF5C8")  # warm ivory lantern core
    e1 = cr.elements.new(0.32)
    e1.color = hex_lin("#F6CC63")             # luminous pale gold (#F2C14E lifted)
    e2 = cr.elements.new(0.66)
    e2.color = hex_lin("#F5B689")             # soft warm peach
    cr.elements[-1].position = 0.96
    cr.elements[-1].color = hex_lin("#E48F72")  # warm coral-peach outer rim
    nt.links.new(mix_u.outputs["Result"], col_ramp.inputs["Fac"])

    # Soft 2-step toon shading so wing curvature still feels painterly and 3D
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    nt.links.new(diff.outputs["BSDF"], s2r.inputs["Shader"])
    bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(s2r.outputs["Color"], bw.inputs["Color"])

    shade_r = nt.nodes.new("ShaderNodeValToRGB")
    shade_r.color_ramp.elements[0].position = 0.14
    shade_r.color_ramp.elements[0].color = (0.86, 0.80, 0.78, 1.0)
    shade_r.color_ramp.elements[1].position = 0.34
    shade_r.color_ramp.elements[1].color = (1.04, 1.02, 0.98, 1.0)
    nt.links.new(bw.outputs["Val"], shade_r.inputs["Fac"])

    mul_s = nt.nodes.new("ShaderNodeMix")
    mul_s.data_type = "RGBA"
    mul_s.blend_type = "MULTIPLY"
    mul_s.inputs["Factor"].default_value = 1.0
    nt.links.new(col_ramp.outputs["Color"], mul_s.inputs["A"])
    nt.links.new(shade_r.outputs["Color"], mul_s.inputs["B"])

    # Soft inner-wing lantern emission strength (stronger near pale gold root, gentle peach edge)
    glow_r = nt.nodes.new("ShaderNodeValToRGB")
    glow_r.color_ramp.elements[0].position = 0.05
    glow_r.color_ramp.elements[0].color = (1.58, 1.58, 1.58, 1.0)  # triggers subtle golden bloom!
    e_g = glow_r.color_ramp.elements.new(0.45)
    e_g.color = (1.22, 1.22, 1.22, 1.0)
    glow_r.color_ramp.elements[-1].position = 0.92
    glow_r.color_ramp.elements[-1].color = (1.02, 1.02, 1.02, 1.0)
    nt.links.new(sep.outputs["X"], glow_r.inputs["Fac"])

    bw_g = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(glow_r.outputs["Color"], bw_g.inputs["Color"])

    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(mul_s.outputs["Result"], em.inputs["Color"])
    nt.links.new(bw_g.outputs["Val"], em.inputs["Strength"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_flat_emissive(name, hex_col, strength=1.0):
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


def make_shiny_eye_material():
    """Big dark shiny eyes (#1F1614) with glossy sky-blue/gold Fresnel sheen + warm lower reflection."""
    mat = bpy.data.materials.new("ShinyMothEye")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")

    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.35

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = hex_lin("#1C1311")
    e1 = ramp.color_ramp.elements.new(0.65)
    e1.color = hex_lin("#2D201C")
    ramp.color_ramp.elements[-1].position = 0.95
    ramp.color_ramp.elements[-1].color = hex_lin("#7E6B5D")  # glossy rim reflection!
    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])

    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_shadow_disc_material():
    mat = bpy.data.materials.new("HoverShadow")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    # Grid size=0.45 has Object coords in [-0.45..+0.45]; scale by 2.4 so sphere fades completely to 0 before edges!
    mp.inputs["Scale"].default_value = (2.4, 2.4, 2.4)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "QUADRATIC_SPHERE"
    nt.links.new(mp.outputs["Vector"], grad.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.02
    ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp.color_ramp.elements[1].position = 0.90
    ramp.color_ramp.elements[1].color = (0.26, 0.26, 0.26, 1.0)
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
# GEOMETRY HELPERS
# ---------------------------------------------------------------------------

def finish_mesh(name, bm, mat, ink_mat, outline_thickness=0.011, parent=None, smooth=True):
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
    bpy.context.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    if ink_mat is not None and outline_thickness > 0:
        mod = obj.modifiers.new("InkOutline", "SOLIDIFY")
        mod.thickness = -outline_thickness
        mod.offset = 1.0
        mod.use_flip_normals = True
        mod.material_offset = 1
        mod.use_rim = False
    return obj


def make_tube(bm, pts, radii, segs=14, cap_start=True, cap_end=True):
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
            u = prev_u - t * prev_u.dot(t)
            u = u.normalized() if u.length > 1e-5 else t.cross(Vector((0, 0, 1))).normalized()
        v = t.cross(u).normalized()
        prev_u = u
        r = radii[i]
        ring = [bm.verts.new(p + u * (math.cos(2 * math.pi * k / segs) * r) + v * (math.sin(2 * math.pi * k / segs) * r)) for k in range(segs)]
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


def build_wing_mesh(name, side_sign, is_forewing, mat_wing, mat_ink, parent):
    """
    Sculpts a smooth, softly curved, softly scalloped 3D moth wing with UV mapping
    (u = 0 at root -> 1 at outer margin, v = 0 bottom -> 1 top) and gentle thickness
    so Solidify ink outline hugs the scalloped silhouette cleanly!
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Parameterize a closed smooth pillowy wing via radial rings (nr) x angular outline (nt)
    nr = 10
    nt = 56

    def wing_outline(theta):
        """
        Returns (u_x, v_z) in local wing space (+X = outward span, +Z = upward)
        theta in [0, 2*pi): 0 = outer tip, pi/2 = leading top edge, pi = root, 3pi/2 = trailing bottom edge
        """
        if is_forewing:
            # Broad, plush, storybook rounded silk-moth forewing sweeping gracefully up & outward
            # Center shifted outward to (+0.32, +0.16)
            ct, st = math.cos(theta), math.sin(theta)
            # Soft rounded teardrop/leaf silhouette
            rx = 0.44 + 0.06 * math.cos(theta - 0.35)
            rz = 0.28 + 0.05 * math.sin(theta + 0.4)
            # Gentle scalloped outer edge ripples on the outer arc (ct > 0)
            scallop = 0.016 * math.sin(theta * 5.0) * max(0.0, ct) ** 1.4
            x = 0.44 + (rx + scallop) * ct
            z = 0.14 + (rz + scallop * 0.7) * st + 0.11 * max(0.0, ct) ** 1.3
            # Taper neatly into wing root near x ~ 0.04
            if x < 0.04:
                x = 0.04
            return x, z
        else:
            # Cozy smaller rounded hindwing tucked below forewing with soft gentle swallowtail lobe!
            ct, st = math.cos(theta), math.sin(theta)
            rx = 0.30
            rz = 0.22
            # Soft cozy rounded tail lobe near lower-outer edge (theta ~ -0.95 rad)
            tail = 0.075 * math.exp(-((theta - (2 * math.pi - 0.95)) ** 2) / 0.22)
            tail += 0.075 * math.exp(-((theta + 0.95) ** 2) / 0.22)
            scallop = 0.012 * math.sin(theta * 4.0) * max(0.0, ct)
            x = 0.30 + (rx + scallop + tail * 0.5) * ct
            z = -0.15 + (rz + scallop * 0.6 + tail) * st - 0.04 * max(0.0, ct)
            if x < 0.03:
                x = 0.03
            return x, z

    # Wing center root point
    root_x = 0.05
    root_z = 0.06 if is_forewing else -0.10

    def eval_wing_pt(fr, theta, side_top):
        """fr in [0..1] from center to rim; side_top = +1 (front) or -1 (back)."""
        ox, oz = wing_outline(theta)
        cx = 0.36 if is_forewing else 0.25
        cz = 0.14 if is_forewing else -0.15
        px = cx + (ox - cx) * fr
        pz = cz + (oz - cz) * fr
        # Normalized radial distance from body root for UV & gentle curved arch!
        dist_root = min(1.0, max(0.0, (px - 0.04) / (0.86 if is_forewing else 0.60)))
        # Graceful butterfly-like backward sweep & slight gentle arch
        sweep_y = 0.06 + (0.24 if is_forewing else 0.28) * (dist_root ** 1.35)
        if not is_forewing:
            sweep_y += 0.055  # hindwing sits gently behind forewing!
        # Gentle vertical camber arch
        camber = 0.04 * math.sin(dist_root * math.pi)
        # Soft pillowy thickness tapering smoothly to rounded edge
        thick = 0.018 * math.sqrt(max(0.0, 1.0 - (fr ** 2))) + 0.005
        py = sweep_y - side_top * thick

        # Mirror X for left/right side
        wx = side_sign * px
        wy = py
        wz = pz + camber
        u = dist_root
        v = min(1.0, max(0.0, (pz + 0.45) / 0.95))
        return Vector((wx, wy, wz)), (u, v)

    # Build top (front-facing -Y) and bottom (back-facing +Y) surfaces, joined cleanly along rim (fr=1)!
    front_rings = []
    back_rings = []
    front_uvs = []
    back_uvs = []

    for ir in range(1, nr + 1):
        fr = ir / nr
        rf, rb = [], []
        uf, ub = [], []
        for it in range(nt):
            theta = 2.0 * math.pi * it / nt
            pf, uvf = eval_wing_pt(fr, theta, +1.0)
            pb, uvb = eval_wing_pt(fr, theta, -1.0)
            rf.append(bm.verts.new(pf))
            rb.append(bm.verts.new(pb))
            uf.append(uvf)
            ub.append(uvb)
        front_rings.append(rf)
        back_rings.append(rb)
        front_uvs.append(uf)
        back_uvs.append(ub)

    # Center vertices
    pf0, uvf0 = eval_wing_pt(0.0, 0.0, +1.0)
    pb0, uvb0 = eval_wing_pt(0.0, 0.0, -1.0)
    vc_f = bm.verts.new(pf0)
    vc_b = bm.verts.new(pb0)

    def add_face_uv(verts, uvs):
        f = bm.faces.new(verts)
        for lp, uv in zip(f.loops, uvs):
            lp[uv_layer].uv = uv

    # Center fans
    for it in range(nt):
        itn = (it + 1) % nt
        add_face_uv((vc_f, front_rings[0][it], front_rings[0][itn]), (uvf0, front_uvs[0][it], front_uvs[0][itn]))
        add_face_uv((vc_b, back_rings[0][itn], back_rings[0][it]), (uvb0, back_uvs[0][itn], back_uvs[0][it]))

    # Concentric quads
    for ir in range(nr - 1):
        for it in range(nt):
            itn = (it + 1) % nt
            add_face_uv(
                (front_rings[ir][it], front_rings[ir + 1][it], front_rings[ir + 1][itn], front_rings[ir][itn]),
                (front_uvs[ir][it], front_uvs[ir + 1][it], front_uvs[ir + 1][itn], front_uvs[ir][itn]),
            )
            add_face_uv(
                (back_rings[ir][it], back_rings[ir][itn], back_rings[ir + 1][itn], back_rings[ir + 1][it]),
                (back_uvs[ir][it], back_uvs[ir][itn], back_uvs[ir + 1][itn], back_uvs[ir + 1][it]),
            )

    # Stitch outer rim (ir = nr - 1)
    for it in range(nt):
        itn = (it + 1) % nt
        add_face_uv(
            (front_rings[-1][it], back_rings[-1][it], back_rings[-1][itn], front_rings[-1][itn]),
            (front_uvs[-1][it], back_uvs[-1][it], back_uvs[-1][itn], front_uvs[-1][itn]),
        )

    return finish_mesh(name, bm, mat_wing, mat_ink, outline_thickness=0.011, parent=parent)


# ---------------------------------------------------------------------------
# BUILD THE DREAM MOTH
# ---------------------------------------------------------------------------

def build_dream_moth(mats):
    root = bpy.data.objects.new("DreamMoth_Root", None)
    bpy.context.collection.objects.link(root)
    ink = mats["ink"]

    # ---- 1. PLUMP ROUND FLUFFY BODY & COZY HEAD ----
    # Plump fluffy cream thorax + rounded abdomen (soft fuzzy pear/bean shape!)
    bm = bmesh.new()
    res = bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1.0)
    for v in res["verts"]:
        # Plump round cozy body centered slightly below origin
        x = v.co.x * 0.225
        y = v.co.y * 0.220 + 0.04
        z = v.co.z * 0.255 - 0.08
        # Slight cozy pear fullness toward bottom belly
        if v.co.z < 0:
            belly = 1.0 + 0.14 * (-v.co.z)
            x *= belly
            y *= belly
        v.co = Vector((x, y, z))
    finish_mesh("MothBody", bm, mats["fluff_body"], ink, outline_thickness=0.013, parent=root)

    # Soft flush golden-honey tummy stripes (hug the plump belly gently without sticking out!)
    for idx, (sz, rx, ry) in enumerate([(-0.18, 0.218, 0.214), (-0.25, 0.188, 0.185)]):
        bm = bmesh.new()
        res = bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=12, radius=1.0)
        for v in res["verts"]:
            v.co = Vector((v.co.x * rx, v.co.y * ry + 0.036, v.co.z * 0.026 + sz))
        finish_mesh(f"BellyStripe_{idx+1}", bm, mats["fluff_gold"], None, 0.0, parent=root)

    # Round adorable fuzzy head nestled into the fluffy collar ruff
    bm = bmesh.new()
    res = bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1.0)
    for v in res["verts"]:
        v.co = Vector((v.co.x * 0.195, v.co.y * 0.175 - 0.065, v.co.z * 0.172 + 0.145))
    finish_mesh("MothHead", bm, mats["fluff_cream"], ink, outline_thickness=0.012, parent=root)

    # ---- 2. FLUFFY SCULPTED NECK COLLAR RUFF & FOREHEAD TUFT (extra cozy cloud-like fur!) ----
    bm = bmesh.new()
    # Ring of 10 overlapping plump rounded fluff puffs around neck/shoulders like a silk moth!
    n_puffs = 10
    for k in range(n_puffs):
        ang = 2.0 * math.pi * k / n_puffs
        px = math.sin(ang) * 0.195
        py = -math.cos(ang) * 0.175 - 0.005
        pz = 0.040 + 0.024 * math.cos(ang * 2.0)
        rad = 0.088 + (0.014 if k % 2 == 0 else -0.004)
        res = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=rad)
        for v in res["verts"]:
            v.co = Vector((v.co.x * 1.08, v.co.y * 1.05, v.co.z * 0.92)) + Vector((px, py, pz))
    # Cute central chest fluff puff right under the chin!
    res_c = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.098)
    for v in res_c["verts"]:
        v.co = Vector((v.co.x * 1.25, v.co.y * 0.95, v.co.z * 0.88)) + Vector((0.0, -0.175, 0.025))
    # Tiny adorable head-crown fluff tuft between the antennae!
    for tx, tz, tr in [(-0.028, 0.312, 0.044), (0.022, 0.318, 0.048), (0.0, 0.335, 0.036)]:
        res_t = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=tr)
        for v in res_t["verts"]:
            v.co += Vector((tx, -0.065, tz))
    finish_mesh("FluffCollarRuff", bm, mats["fluff_cream"], ink, outline_thickness=0.011, parent=root)

    # ---- 3. BIG DARK SHINY EYES + SPARKLE CATCHLIGHTS + ROSY CHEEKS ----
    bm_eye = bmesh.new()
    bm_hi = bmesh.new()
    bm_gold_ref = bmesh.new()
    bm_blush = bmesh.new()
    for sx in (-1.0, 1.0):
        ex = sx * 0.092
        ey = -0.206
        ez = 0.156
        # Big round adorable glossy dark eye!
        res = bmesh.ops.create_uvsphere(bm_eye, u_segments=24, v_segments=14, radius=1.0)
        for v in res["verts"]:
            v.co = Vector((v.co.x * 0.060, v.co.y * 0.042, v.co.z * 0.066))
            rot = Matrix.Rotation(sx * math.radians(-22), 3, "Z")
            v.co = rot @ v.co + Vector((ex, ey, ez))
        # Big crisp white anime sparkle catchlight (upper-left)
        res_h1 = bmesh.ops.create_uvsphere(bm_hi, u_segments=14, v_segments=10, radius=0.019)
        for v in res_h1["verts"]:
            v.co = Vector((v.co.x * 1.0, v.co.y * 0.6, v.co.z * 1.1)) + Vector((ex - 0.016, ey - 0.034, ez + 0.022))
        # Secondary tiny white twinkle dot
        res_h2 = bmesh.ops.create_uvsphere(bm_hi, u_segments=10, v_segments=8, radius=0.0085)
        for v in res_h2["verts"]:
            v.co = Vector((v.co.x, v.co.y * 0.6, v.co.z)) + Vector((ex + 0.018, ey - 0.034, ez - 0.018))
        # Soft warm golden lantern crescent reflection in lower eye!
        res_g = bmesh.ops.create_uvsphere(bm_gold_ref, u_segments=14, v_segments=8, radius=1.0)
        for v in res_g["verts"]:
            v.co = Vector((v.co.x * 0.028, v.co.y * 0.012, v.co.z * 0.014))
            rot = Matrix.Rotation(sx * math.radians(-22), 3, "Z")
            v.co = rot @ v.co + Vector((ex, ey - 0.036, ez - 0.028))
        # Cute rosy peach blush spot right below each eye
        res_bl = bmesh.ops.create_uvsphere(bm_blush, u_segments=14, v_segments=8, radius=1.0)
        for v in res_bl["verts"]:
            v.co = Vector((v.co.x * 0.030, v.co.y * 0.012, v.co.z * 0.016))
            rot = Matrix.Rotation(sx * math.radians(-30), 3, "Z")
            v.co = rot @ v.co + Vector((sx * 0.132, -0.175, 0.105))

    finish_mesh("MothEyes", bm_eye, mats["eye"], ink, outline_thickness=0.005, parent=root)
    finish_mesh("EyeCatchlights", bm_hi, mats["eye_hi"], None, 0.0, parent=root)
    finish_mesh("EyeGoldReflection", bm_gold_ref, mats["eye_gold"], None, 0.0, parent=root)
    finish_mesh("CheekBlush", bm_blush, mats["blush"], None, 0.0, parent=root)

    # ---- 4. CUTE FEATHERY CURVED ANTENNAE (silkmoth leaf-plumes!) ----
    bm_ant = bmesh.new()
    for sx in (-1.0, 1.0):
        # Main graceful curved stem
        stem = [
            Vector((sx * 0.068, -0.105, 0.285)),
            Vector((sx * 0.115, -0.125, 0.395)),
            Vector((sx * 0.195, -0.115, 0.475)),
            Vector((sx * 0.285, -0.090, 0.500)),
            Vector((sx * 0.340, -0.075, 0.475)),
        ]
        make_tube(bm_ant, stem, [0.015, 0.013, 0.011, 0.009, 0.006], segs=10)
        # Soft feathery frond plumes fanning along outer curve of each antenna!
        for fi in range(7):
            t = 0.20 + fi * 0.11
            idx_f = t * (len(stem) - 1)
            i0 = min(len(stem) - 2, int(idx_f))
            frac = idx_f - i0
            base_p = stem[i0].lerp(stem[i0 + 1], frac)
            tang = (stem[i0 + 1] - stem[i0]).normalized()
            # Outward & upward plume barbs
            plume_len = 0.058 * math.sin((fi + 1) / 8.0 * math.pi) + 0.018
            for side_b in (-1.0, 1.0):
                bdir = Vector((sx * 0.35 + side_b * 0.25, -0.25, 0.85 if side_b > 0 else -0.35)).normalized()
                # Keep barbs nicely perpendicular to stem
                bdir = (bdir - tang * bdir.dot(tang)).normalized()
                p_tip = base_p + bdir * plume_len
                make_tube(bm_ant, [base_p, (base_p + p_tip) * 0.5, p_tip], [0.009, 0.011, 0.004], segs=8)
    finish_mesh("Antennae", bm_ant, mats["antennae"], ink, outline_thickness=0.007, parent=root)

    # ---- 5. TINY TUCKED ROUNDED FEET (4 adorable little paws tucked under the fluffy tummy!) ----
    bm_feet = bmesh.new()
    foot_specs = [
        # Upper front pair (tucked cutely near chest)
        (-1.0, Vector((-0.095, -0.155, -0.095)), Vector((-0.075, -0.220, -0.145))),
        ( 1.0, Vector(( 0.095, -0.155, -0.095)), Vector(( 0.075, -0.220, -0.145))),
        # Lower pair (tucked softly beneath belly)
        (-1.0, Vector((-0.115, -0.125, -0.215)), Vector((-0.085, -0.195, -0.275))),
        ( 1.0, Vector(( 0.115, -0.125, -0.215)), Vector(( 0.085, -0.195, -0.275))),
    ]
    for sx, p0, p1 in foot_specs:
        pmid = (p0 + p1) * 0.5 + Vector((sx * 0.015, -0.025, 0.005))
        make_tube(bm_feet, [p0, pmid, p1], [0.026, 0.022, 0.024], segs=10)
    finish_mesh("TinyFeet", bm_feet, mats["feet"], ink, outline_thickness=0.0065, parent=root)

    # ---- 6. FOUR SOFT LANTERN-GLOW WINGS (pale gold to peach!) + GLOWING WING SPOTS ----
    build_wing_mesh("Forewing_Left",  +1.0, True,  mats["wings"], ink, root)
    build_wing_mesh("Forewing_Right", -1.0, True,  mats["wings"], ink, root)
    build_wing_mesh("Hindwing_Left",  +1.0, False, mats["wings"], ink, root)
    build_wing_mesh("Hindwing_Right", -1.0, False, mats["wings"], ink, root)

    # Soft glowing painted lantern-spots / moon-dots on the front of the wings!
    bm_spots = bmesh.new()
    spot_specs = [
        # (x, y, z, rx, rz) — mirrored left & right
        (0.56, 0.125, 0.255, 0.056, 0.044),   # main warm glowing forewing moon-spot
        (0.42, 0.095, 0.315, 0.026, 0.024),   # small upper accent dot
        (0.68, 0.165, 0.145, 0.024, 0.022),   # outer small dot
        (0.38, 0.175, -0.195, 0.036, 0.032),  # cozy hindwing glowing spot
    ]
    for sx in (-1.0, 1.0):
        for (x, y, z, rx, rz) in spot_specs:
            res = bmesh.ops.create_uvsphere(bm_spots, u_segments=16, v_segments=10, radius=1.0)
            for v in res["verts"]:
                v.co = Vector((v.co.x * rx, v.co.y * 0.010, v.co.z * rz))
                rot = Matrix.Rotation(sx * math.radians(16), 3, "Z")
                v.co = rot @ v.co + Vector((sx * x, y, z))
    o_spots = finish_mesh("WingGlowSpots", bm_spots, mats["wing_spot"], None, 0.0, parent=root)
    o_spots.visible_shadow = False

    # ---- 7. FLOATING GOLDEN DREAM-DUST MOTES AROUND THE MOTH (tiny luminous sparkles!) ----
    bm_motes = bmesh.new()
    mote_positions = [
        (-0.78, -0.05,  0.48, 0.018),
        ( 0.82,  0.02,  0.42, 0.022),
        (-0.68, -0.10, -0.34, 0.015),
        ( 0.72, -0.06, -0.32, 0.017),
        (-0.34, -0.18,  0.54, 0.013),
        ( 0.44, -0.12, -0.45, 0.014),
        ( 0.05, -0.16,  0.56, 0.012),
    ]
    for mx, my, mz, mr in mote_positions:
        res = bmesh.ops.create_icosphere(bm_motes, subdivisions=2, radius=mr)
        for v in res["verts"]:
            v.co += Vector((mx, my, mz))
    o_motes = finish_mesh("DreamDustMotes", bm_motes, mats["dust_mote"], None, 0.0, parent=root)
    o_motes.visible_shadow = False

    # Charming slightly hovering tilt & gentle 3/4 charm turn
    root.location = (0.0, 0.0, 0.06)
    root.rotation_euler = Euler((math.radians(8.0), math.radians(-5.0), math.radians(14.0)), "XYZ")
    return root


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 48
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"

    # --- 1. PARCHMENT BACKGROUND (#F4E9D0) with subtle warm paper grain ---
    world = bpy.data.worlds.new("ParchmentMothWorld")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new("ShaderNodeOutputWorld")

    tc_w = wnt.nodes.new("ShaderNodeTexCoord")
    n_p = wnt.nodes.new("ShaderNodeTexNoise")
    n_p.inputs["Scale"].default_value = 75.0
    n_p.inputs["Detail"].default_value = 5.0
    wnt.links.new(tc_w.outputs["Window"], n_p.inputs["Vector"])

    mr = wnt.nodes.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value = 0.0
    mr.inputs["To Max"].default_value = 0.14
    wnt.links.new(n_p.outputs["Fac"], mr.inputs["Value"])

    mix_p = wnt.nodes.new("ShaderNodeMix")
    mix_p.data_type = "RGBA"
    mix_p.inputs["A"].default_value = hex_lin("#F4E9D0")
    mix_p.inputs["B"].default_value = hex_lin("#E0D0B0")
    wnt.links.new(mr.outputs["Result"], mix_p.inputs["Factor"])

    wbg_cam = wnt.nodes.new("ShaderNodeBackground")
    wnt.links.new(mix_p.outputs["Result"], wbg_cam.inputs["Color"])
    wbg_cam.inputs["Strength"].default_value = 1.0

    wbg_env = wnt.nodes.new("ShaderNodeBackground")
    wbg_env.inputs["Color"].default_value = hex_lin("#F7DDB0")
    wbg_env.inputs["Strength"].default_value = 0.12

    wlp = wnt.nodes.new("ShaderNodeLightPath")
    wmix = wnt.nodes.new("ShaderNodeMixShader")
    wnt.links.new(wlp.outputs["Is Camera Ray"], wmix.inputs["Fac"])
    wnt.links.new(wbg_env.outputs["Background"], wmix.inputs[1])
    wnt.links.new(wbg_cam.outputs["Background"], wmix.inputs[2])
    wnt.links.new(wmix.outputs["Shader"], wout.inputs["Surface"])

    # --- 2. MATERIALS ---
    mats = {
        "ink": make_ink_outline_material(),
        "fluff_cream": make_toon_material(
            "FluffCream", base_hex="#FBF3DF", shadow_hex="#D9C39F", hi_hex="#FFFDF5",
            brush_scale=16.0, brush_amt=0.035, rim_hex="#FFF2C2", rim_amt=0.22
        ),
        "fluff_body": make_toon_material(
            "FluffBody", base_hex="#F2DFBE", shadow_hex="#C9AD86", hi_hex="#FBF0D6",
            brush_scale=16.0, brush_amt=0.04, rim_hex="#FFF0BC", rim_amt=0.20
        ),
        "fluff_gold": make_toon_material(
            "FluffGoldBand", base_hex="#E5B975", shadow_hex="#BD8E52", hi_hex="#F5D395",
            brush_scale=18.0, brush_amt=0.03, rim_hex="#FFF3C8", rim_amt=0.14
        ),
        "antennae": make_toon_material(
            "AntennaeGoldBrown", base_hex="#C88D55", shadow_hex="#8D5D35", hi_hex="#E6B277",
            brush_scale=20.0, brush_amt=0.04, rim_hex="#F7DDB0", rim_amt=0.18
        ),
        "feet": make_toon_material(
            "TinyFeetLeather", base_hex="#8A5A3B", shadow_hex="#5A3724", hi_hex="#AA7552",
            brush_scale=22.0, brush_amt=0.04, rim_hex="#F7DDB0", rim_amt=0.12
        ),
        "eye": make_shiny_eye_material(),
        "eye_hi": make_flat_emissive("EyeSparkle", "#FFFFFF", 1.35),
        "eye_gold": make_flat_emissive("EyeGoldRef", "#F2C14E", 1.15),
        "blush": make_flat_emissive("BlushPeach", "#EE9B86", 1.0),
        "wings": make_lantern_wing_material(),
        "wing_spot": make_flat_emissive("WingGlowSpot", "#FFF8D4", 2.35),
        "dust_mote": make_flat_emissive("DreamDustMote", "#F2C14E", 3.4),
        "shadow_disc": make_shadow_disc_material(),
    }

    # --- 3. BUILD MOTH + SOFT HOVERING SHADOW DISC ---
    build_dream_moth(mats)

    bm_sh = bmesh.new()
    bmesh.ops.create_grid(bm_sh, x_segments=1, y_segments=1, size=0.45)
    m_sh = bpy.data.meshes.new("HoverShadow")
    bm_sh.to_mesh(m_sh); bm_sh.free()
    m_sh.materials.append(mats["shadow_disc"])
    o_sh = bpy.data.objects.new("HoverShadow", m_sh)
    o_sh.location = (0.0, 0.08, -0.58)
    o_sh.scale = (1.15, 0.65, 1.0)
    o_sh.visible_shadow = False
    scene.collection.objects.link(o_sh)

    # --- 4. LIGHTING ---
    sun = bpy.data.lights.new("WarmKeySun", type="SUN")
    sun.energy = 1.60
    sun.color = (1.0, 0.94, 0.84)
    sun.angle = math.radians(10.0)
    o_sun = bpy.data.objects.new("WarmKeySun", sun)
    o_sun.rotation_euler = Euler((math.radians(46), math.radians(8), math.radians(-30)))
    scene.collection.objects.link(o_sun)

    fill = bpy.data.lights.new("SoftFill", type="SUN")
    fill.energy = 0.28
    fill.color = (0.98, 0.90, 0.80)
    o_fill = bpy.data.objects.new("SoftFill", fill)
    o_fill.rotation_euler = Euler((math.radians(65), math.radians(0), math.radians(145)))
    scene.collection.objects.link(o_fill)

    # --- 5. CAMERA (800x800 square, cozy slightly elevated angle showing full wingspan + soft oval shadow!) ---
    cam = bpy.data.cameras.new("MothCam")
    cam.lens = 72.0
    o_cam = bpy.data.objects.new("MothCam", cam)
    o_cam.location = (0.0, -4.35, 0.38)
    direction = Vector((0.0, 0.0, 0.04)) - o_cam.location
    o_cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o_cam)
    scene.camera = o_cam

    # --- 6. COMPOSITOR: Soft lantern-glow bloom on wings & dream motes ---
    ng = bpy.data.node_groups.new("MothComp", "CompositorNodeTree")
    scene.compositing_node_group = ng
    ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    rl = ng.nodes.new("CompositorNodeRLayers")
    gl = ng.nodes.new("CompositorNodeGlare")
    gl.inputs["Type"].default_value = "Bloom"
    gl.inputs["Quality"].default_value = "High"
    gl.inputs["Threshold"].default_value = 1.12
    gl.inputs["Strength"].default_value = 0.45
    gl.inputs["Size"].default_value = 0.58
    out_c = ng.nodes.new("NodeGroupOutput")
    ng.links.new(rl.outputs["Image"], gl.inputs["Image"])
    ng.links.new(gl.outputs["Image"], out_c.inputs["Image"])

    # --- 7. SAVE .BLEND & RENDER 800x800 PNG ---
    os.makedirs(os.path.dirname(OUT_PNG), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)

    scene.render.resolution_x = 800
    scene.render.resolution_y = 800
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
