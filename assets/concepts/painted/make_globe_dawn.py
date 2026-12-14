"""
Deliverable B: Build and render the painted fantasy dawn globe concept.
Outputs:
  - assets/previews/painted/globe-dawn.png (1600x1000, Eevee, 48 samples)
  - assets/concepts/painted/globe_dawn.blend

Usage:
    ~/.local/bin/blender -b --python assets/concepts/painted/make_globe_dawn.py
"""

import bpy
import bmesh
import math
import os
import random
import sys
from mathutils import Vector, Euler, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", ".."))
EARTH_TEX = os.path.join(REPO_ROOT, "assets", "textures", "painted-earth-2k.jpg")
OUT_PNG = os.path.join(REPO_ROOT, "assets", "previews", "painted", "globe-dawn.png")
OUT_BLEND = os.path.join(REPO_ROOT, "assets", "concepts", "painted", "globe_dawn.blend")


def hex_lin(h: str):
    """Convert sRGB hex string to Blender scene-linear RGBA tuple."""
    h = h.lstrip("#")
    vals = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (vals[0], vals[1], vals[2], 1.0)


def latlon_to_xyz(lat_deg: float, lon_deg: float, radius: float = 1.0, rot_mat: Matrix = None) -> Vector:
    """
    Match Blender's standard UV-sphere equirectangular mapping:
    For primitive_uv_sphere_add:
      u = 0.0 -> -180 deg, u = 0.5 -> 0 deg (prime meridian at -Y? Wait: let's match exact UV!)
    We build our own clean equirectangular UV sphere so lat/lon -> (x, y, z) is 100% exact!
    Convention:
      +Z = North Pole (lat = +90)
      -Y = Prime Meridian (lon = 0, facing camera!)
      +X = +90E, -X = -90W
      +Y = ±180
    """
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    # lon=0 -> (0, -1, 0), lon=+90E -> (+1, 0, 0), lon=-90W -> (-1, 0, 0)
    x = radius * math.cos(lat) * math.sin(lon)
    y = -radius * math.cos(lat) * math.cos(lon)
    z = radius * math.sin(lat)
    v = Vector((x, y, z))
    if rot_mat is not None:
        v = rot_mat @ v
    return v


def create_exact_uv_sphere(name: str, radius: float, segs_u: int = 72, segs_v: int = 36):
    """Create a smooth UV sphere whose UV strictly matches latlon_to_xyz (u=0 -> -180, u=1 -> +180, v=1 -> +90N)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    rings = []
    for iv in range(segs_v + 1):
        v_uv = 1.0 - (iv / segs_v)  # 1.0 at North Pole -> 0.0 at South Pole
        lat = (v_uv - 0.5) * math.pi
        ring = []
        for iu in range(segs_u + 1):
            u_uv = iu / segs_u
            lon = (u_uv - 0.5) * 2.0 * math.pi  # -pi -> +pi
            x = radius * math.cos(lat) * math.sin(lon)
            y = -radius * math.cos(lat) * math.cos(lon)
            z = radius * math.sin(lat)
            ring.append((bm.verts.new((x, y, z)), u_uv, v_uv))
        rings.append(ring)

    for iv in range(segs_v):
        for iu in range(segs_u):
            v00, u00, w00 = rings[iv][iu]
            v10, u10, w10 = rings[iv][iu + 1]
            v11, u11, w11 = rings[iv + 1][iu + 1]
            v01, u01, w01 = rings[iv + 1][iu]
            try:
                f = bm.faces.new((v00, v01, v11, v10))
                f.smooth = True
                for lp, uv in zip(f.loops, [(u00, w00), (u01, w01), (u11, w11), (u10, w10)]):
                    lp[uv_layer].uv = uv
            except ValueError:
                pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def make_earth_toon_material():
    """
    Painterly 3-soft-step toon Earth shader in Eevee:
    Diffuse -> ShaderToRGB -> 3-step soft ColorRamp -> tinting between cool deep-ocean shadow,
    true painted Earth midtone, and warm sunlit sunrise lift, plus subtle sky rim!
    """
    mat = bpy.data.materials.new("PaintedEarthToon")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    tc = nt.nodes.new('ShaderNodeTexCoord')

    img = bpy.data.images.load(EARTH_TEX, check_existing=True)
    img.colorspace_settings.name = 'sRGB'
    img.pack()
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tc.outputs['UV'], tex.inputs['Vector'])

    # White diffuse receiver -> ShaderToRGB to get clean light/shadow factor
    diff = nt.nodes.new('ShaderNodeBsdfDiffuse')
    diff.inputs['Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    s2rgb = nt.nodes.new('ShaderNodeShaderToRGB')
    nt.links.new(diff.outputs['BSDF'], s2rgb.inputs['Shader'])

    bw = nt.nodes.new('ShaderNodeRGBToBW')
    nt.links.new(s2rgb.outputs['Color'], bw.inputs['Color'])

    # Subtle painterly terminator breakup via soft noise
    n_term = nt.nodes.new('ShaderNodeTexNoise')
    n_term.inputs['Scale'].default_value = 9.0
    n_term.inputs['Detail'].default_value = 4.0
    nt.links.new(tc.outputs['Object'], n_term.inputs['Vector'])

    mix_lum = nt.nodes.new('ShaderNodeMix')
    mix_lum.data_type = 'FLOAT'
    mix_lum.inputs['Factor'].default_value = 0.06
    nt.links.new(bw.outputs['Val'], mix_lum.inputs['A'])
    nt.links.new(n_term.outputs['Fac'], mix_lum.inputs['B'])

    # 3-step SOFT painterly value ramp (cool shadow -> midtone -> warm sunrise lit)
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'LINEAR'
    cr = ramp.color_ramp
    # Stop 0: Shadow band (cool deep blue-tinted twilight shadow, NEVER muddy black!)
    cr.elements[0].position = 0.06
    cr.elements[0].color = (0.44, 0.56, 0.72, 1.0)
    # Soft transition into midtone band
    e1 = cr.elements.new(0.14)
    e1.color = (0.80, 0.85, 0.88, 1.0)
    e2 = cr.elements.new(0.42)
    e2.color = (0.86, 0.89, 0.90, 1.0)
    # Soft transition into warm sunlit highlight band
    e3 = cr.elements.new(0.54)
    e3.color = (1.07, 1.02, 0.91, 1.0)
    cr.elements[-1].position = 0.90
    cr.elements[-1].color = (1.13, 1.07, 0.94, 1.0)
    nt.links.new(mix_lum.outputs['Result'], ramp.inputs['Fac'])

    # Multiply painted Earth albedo by the 3-step painterly light tint
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mul.inputs['A'])
    nt.links.new(ramp.outputs['Color'], mul.inputs['B'])

    # Subtle pale-blue atmospheric scatter on globe edge via LayerWeight
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.34
    rim_ramp = nt.nodes.new('ShaderNodeValToRGB')
    rim_ramp.color_ramp.elements[0].position = 0.42
    rim_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    rim_ramp.color_ramp.elements[1].position = 0.92
    rim_ramp.color_ramp.elements[1].color = (0.58, 0.58, 0.58, 1.0)
    nt.links.new(lw.outputs['Facing'], rim_ramp.inputs['Fac'])

    mix_rim = nt.nodes.new('ShaderNodeMix')
    mix_rim.data_type = 'RGBA'
    mix_rim.inputs['B'].default_value = hex_lin("#CFE9F1")
    nt.links.new(rim_ramp.outputs['Color'], mix_rim.inputs['Factor'])
    nt.links.new(mul.outputs['Result'], mix_rim.inputs['A'])

    # Output via Emission so the 3-step toon colors render with crisp illustrated fidelity!
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Strength'].default_value = 1.0
    nt.links.new(mix_rim.outputs['Result'], em.inputs['Color'])
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return mat


def make_cloud_shell_material():
    """Thin white hand-painted swirling cloud shell over the globe."""
    mat = bpy.data.materials.new("PaintedCloudsShell")
    mat.use_nodes = True
    mat.surface_render_method = 'BLENDED'
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    mix_sh = nt.nodes.new('ShaderNodeMixShader')
    transp = nt.nodes.new('ShaderNodeBsdfTransparent')
    em = nt.nodes.new('ShaderNodeEmission')

    tc = nt.nodes.new('ShaderNodeTexCoord')
    # Stretch slightly along trade-wind bands
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1.2, 1.2, 2.6)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])

    n_swirl = nt.nodes.new('ShaderNodeTexNoise')
    n_swirl.inputs['Scale'].default_value = 2.4
    n_swirl.inputs['Detail'].default_value = 6.0
    n_swirl.inputs['Roughness'].default_value = 0.58
    n_swirl.inputs['Distortion'].default_value = 1.6
    nt.links.new(mp.outputs['Vector'], n_swirl.inputs['Vector'])

    # Painterly cloud mask: soft wispy patches leaving ~72% of Earth cleanly visible!
    c_ramp = nt.nodes.new('ShaderNodeValToRGB')
    c_ramp.color_ramp.elements[0].position = 0.56
    c_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    c_ramp.color_ramp.elements[1].position = 0.74
    c_ramp.color_ramp.elements[1].color = (0.76, 0.76, 0.76, 1.0)
    nt.links.new(n_swirl.outputs['Fac'], c_ramp.inputs['Fac'])

    # Lit warm cream on sun side -> cool haze-blue on shadow side via ShaderToRGB
    diff = nt.nodes.new('ShaderNodeBsdfDiffuse')
    s2rgb = nt.nodes.new('ShaderNodeShaderToRGB')
    nt.links.new(diff.outputs['BSDF'], s2rgb.inputs['Shader'])
    bw = nt.nodes.new('ShaderNodeRGBToBW')
    nt.links.new(s2rgb.outputs['Color'], bw.inputs['Color'])

    col_ramp = nt.nodes.new('ShaderNodeValToRGB')
    col_ramp.color_ramp.elements[0].position = 0.12
    col_ramp.color_ramp.elements[0].color = hex_lin("#B7D7E8")
    col_ramp.color_ramp.elements[1].position = 0.45
    col_ramp.color_ramp.elements[1].color = hex_lin("#FFF9EE")
    nt.links.new(bw.outputs['Val'], col_ramp.inputs['Fac'])

    nt.links.new(col_ramp.outputs['Color'], em.inputs['Color'])
    em.inputs['Strength'].default_value = 1.05

    nt.links.new(c_ramp.outputs['Color'], mix_sh.inputs['Fac'])
    nt.links.new(transp.outputs['BSDF'], mix_sh.inputs[1])
    nt.links.new(em.outputs['Emission'], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs['Shader'], out.inputs['Surface'])
    return mat


def make_atmosphere_halo_material():
    """Soft pale-blue luminous rim atmosphere shell around the globe."""
    mat = bpy.data.materials.new("AtmosphereHalo")
    mat.use_nodes = True
    mat.surface_render_method = 'BLENDED'
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    mix_sh = nt.nodes.new('ShaderNodeMixShader')
    transp = nt.nodes.new('ShaderNodeBsdfTransparent')
    em = nt.nodes.new('ShaderNodeEmission')

    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.30
    # Thin soft outer rim glow fading smoothly to 0 at both center AND outer edge (no hard bubble line)
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'B_SPLINE'
    cr = ramp.color_ramp
    cr.elements[0].position = 0.28
    cr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    e1 = cr.elements.new(0.68)
    e1.color = (0.48, 0.48, 0.48, 1.0)
    cr.elements[-1].position = 0.98
    cr.elements[-1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(lw.outputs['Facing'], ramp.inputs['Fac'])

    em.inputs['Color'].default_value = hex_lin("#A9D8E8")
    em.inputs['Strength'].default_value = 1.85

    nt.links.new(ramp.outputs['Color'], mix_sh.inputs['Fac'])
    nt.links.new(transp.outputs['BSDF'], mix_sh.inputs[1])
    nt.links.new(em.outputs['Emission'], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs['Shader'], out.inputs['Surface'])
    return mat


def make_sky_cloud_material():
    """Soft storybook painted background cloud material (warm sunrise cream + soft sky shadow)."""
    mat = bpy.data.materials.new("PaintedSkyCloud")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    diff = nt.nodes.new('ShaderNodeBsdfDiffuse')
    s2rgb = nt.nodes.new('ShaderNodeShaderToRGB')
    nt.links.new(diff.outputs['BSDF'], s2rgb.inputs['Shader'])
    bw = nt.nodes.new('ShaderNodeRGBToBW')
    nt.links.new(s2rgb.outputs['Color'], bw.inputs['Color'])

    # Soft 2-step cloud shading: warm sunrise ivory top -> pale pastel sky-blue underside
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.18
    ramp.color_ramp.elements[0].color = hex_lin("#D8EBF2")
    e_m = ramp.color_ramp.elements.new(0.45)
    e_m.color = hex_lin("#FBF1DF")
    ramp.color_ramp.elements[-1].position = 0.72
    ramp.color_ramp.elements[-1].color = (1.0, 0.97, 0.91, 1.0)
    nt.links.new(bw.outputs['Val'], ramp.inputs['Fac'])

    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Strength'].default_value = 1.02
    nt.links.new(ramp.outputs['Color'], em.inputs['Color'])
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return mat


def add_painted_sky_cloud(name, center, scale_xyz, mat, seed=0):
    """Build a soft, rounded, Miyazaki-style clustered puff cloud with smooth flat base."""
    rng = random.Random(seed)
    bm = bmesh.new()
    # 7 overlapping smooth puffy spheres forming a classic picturesque cumulus cloud
    puffs = [
        ( 0.00,  0.00,  0.18, 0.62),
        (-0.52,  0.04,  0.06, 0.48),
        ( 0.56, -0.03,  0.08, 0.50),
        (-0.96,  0.06, -0.06, 0.34),
        ( 1.02,  0.02, -0.05, 0.36),
        (-0.24, -0.08,  0.34, 0.42),
        ( 0.30, -0.06,  0.30, 0.44),
    ]
    for px, py, pz, pr in puffs:
        res = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=pr)
        for v in res['verts']:
            # Softly flatten cloud underside like real cumulus
            co = v.co.copy()
            if co.z < -0.15 * pr:
                co.z = -0.15 * pr + (co.z + 0.15 * pr) * 0.35
            co.x = (co.x + px + rng.uniform(-0.04, 0.04)) * scale_xyz[0]
            co.y = (co.y + py) * scale_xyz[1]
            co.z = (co.z + pz + rng.uniform(-0.02, 0.02)) * scale_xyz[2]
            v.co = co
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = center
    bpy.context.collection.objects.link(obj)
    return obj


def add_golden_arc(name, p0: Vector, p1: Vector, arc_height: float, radius: float, mat):
    """Build a thin graceful glowing golden great-circle arc linking two dream lights."""
    bm = bmesh.new()
    n_pts = 36
    segs = 8
    pts = []
    for i in range(n_pts + 1):
        t = i / n_pts
        # Spherical lerp on unit sphere + smooth parabolic elevation
        v = p0.lerp(p1, t).normalized()
        elev = 1.006 + arc_height * math.sin(t * math.pi)
        pts.append(v * elev)

    rings = []
    t_prev = (pts[1] - pts[0]).normalized()
    ref = Vector((0, 0, 1)) if abs(t_prev.z) < 0.9 else Vector((1, 0, 0))
    u = t_prev.cross(ref).normalized()
    v_ax = t_prev.cross(u).normalized()

    for i, pt in enumerate(pts):
        if i > 0:
            tc = (pt - pts[i - 1]).normalized()
            ax = t_prev.cross(tc)
            if ax.length > 1e-5:
                q = Matrix.Rotation(t_prev.angle(tc), 3, ax.normalized())
                u = (q @ u).normalized()
                v_ax = tc.cross(u).normalized()
            t_prev = tc
        # Taper gently at ends
        s_t = i / n_pts
        r_cur = radius * (0.65 + 0.35 * math.sin(s_t * math.pi))
        ring = [bm.verts.new(pt + (u * math.cos(2 * math.pi * k / segs) + v_ax * math.sin(2 * math.pi * k / segs)) * r_cur) for k in range(segs)]
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = True

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh); bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 48
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'

    # --- 1. DAWN SKY GRADIENT BACKGROUND (#CFE9F1 top -> #F7DDB0 bottom) ---
    world = bpy.data.worlds.new("DawnSkyWorld")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    tc_w = wnt.nodes.new('ShaderNodeTexCoord')
    sep_w = wnt.nodes.new('ShaderNodeSeparateXYZ')
    # Window Y runs 0 (bottom of frame) -> 1 (top of frame)!
    wnt.links.new(tc_w.outputs['Window'], sep_w.inputs['Vector'])

    sky_ramp = wnt.nodes.new('ShaderNodeValToRGB')
    sky_ramp.color_ramp.elements[0].position = 0.05
    sky_ramp.color_ramp.elements[0].color = hex_lin("#F7DDB0")  # warm sunrise bottom
    e_mid = sky_ramp.color_ramp.elements.new(0.42)
    e_mid.color = hex_lin("#E4EAE6")
    e_hi = sky_ramp.color_ramp.elements.new(0.70)
    e_hi.color = hex_lin("#CFE9F1")  # soft dawn haze
    sky_ramp.color_ramp.elements[-1].position = 1.0
    sky_ramp.color_ramp.elements[-1].color = hex_lin("#B7DFEC")
    wnt.links.new(sep_w.outputs['Y'], sky_ramp.inputs['Fac'])
    wnt.links.new(sky_ramp.outputs['Color'], wbg.inputs['Color'])
    wbg.inputs['Strength'].default_value = 1.0

    # Keep world lighting subtle so 3-step directional sun toon shading reads crisply!
    wbg_light = wnt.nodes.new('ShaderNodeBackground')
    wbg_light.inputs['Color'].default_value = hex_lin("#CFE9F1")
    wbg_light.inputs['Strength'].default_value = 0.06
    wlp = wnt.nodes.new('ShaderNodeLightPath')
    wmix = wnt.nodes.new('ShaderNodeMixShader')
    wnt.links.new(wlp.outputs['Is Camera Ray'], wmix.inputs['Fac'])
    wnt.links.new(wbg_light.outputs['Background'], wmix.inputs[1])
    wnt.links.new(wbg.outputs['Background'], wmix.inputs[2])
    wnt.links.new(wmix.outputs['Shader'], wout.inputs['Surface'])

    # --- 2. GLOBE GROUP (whole globe slightly RIGHT of centre, generous hero space on left!) ---
    globe_center = Vector((0.55, 0.0, -0.02))
    # Tilt +20 deg so Northern Hemisphere (Europe, Africa, Americas, Mediterranean) faces viewer cleanly!
    globe_rot = Euler((math.radians(22.0), math.radians(-8.0), math.radians(18.0)), 'XYZ')
    rot_mat = globe_rot.to_matrix().to_4x4()

    earth = create_exact_uv_sphere("PaintedEarth", radius=1.0, segs_u=84, segs_v=42)
    earth.location = globe_center
    earth.rotation_euler = globe_rot
    earth.data.materials.append(make_earth_toon_material())

    clouds = create_exact_uv_sphere("CloudShell", radius=1.018, segs_u=64, segs_v=32)
    clouds.location = globe_center
    clouds.rotation_euler = globe_rot
    clouds.data.materials.append(make_cloud_shell_material())
    clouds.visible_shadow = False

    atmo = create_exact_uv_sphere("AtmosphereRim", radius=1.055, segs_u=64, segs_v=32)
    atmo.location = globe_center
    atmo.rotation_euler = globe_rot
    atmo.data.materials.append(make_atmosphere_halo_material())
    atmo.visible_shadow = False

    # --- 3. 40 WARM GLOWING DREAM LIGHTS (#F2C14E, bloom) ON REAL LAND LOCATIONS ---
    # Curated 40 real world land coordinates concentrated across the visible hemisphere + globe
    dream_cities = [
        # Europe (12)
        (51.5, -0.1), (48.9, 2.3), (40.4, -3.7), (41.9, 12.5), (52.5, 13.4), (59.3, 18.1),
        (55.7, 37.6), (38.7, -9.1), (47.4, 8.5), (50.1, 14.4), (37.9, 23.7), (41.0, 28.9),
        # Africa (10)
        (33.6, -7.6), (30.0, 31.2), (14.7, -17.4), (6.5, 3.4), (9.0, 38.7), (-1.3, 36.8),
        (-26.2, 28.0), (-33.9, 18.4), (36.8, 10.2), (-4.3, 15.3),
        # Americas (12)
        (40.7, -74.0), (43.7, -79.4), (25.8, -80.2), (19.4, -99.1), (4.7, -74.1), (-12.0, -77.0),
        (-23.5, -46.6), (-34.6, -58.4), (-3.1, -60.0), (45.5, -73.6), (37.8, -122.4), (-15.8, -47.9),
        # Middle East / Asia / Greenland (6)
        (25.2, 55.3), (28.6, 77.2), (35.7, 51.4), (64.1, -21.9), (64.2, -51.7), (19.1, 72.8),
    ]
    assert len(dream_cities) == 40

    mat_dot = bpy.data.materials.new("DreamLightGlow")
    mat_dot.use_nodes = True
    nt_d = mat_dot.node_tree
    nt_d.nodes.clear()
    em_d = nt_d.nodes.new('ShaderNodeEmission')
    em_d.inputs['Color'].default_value = hex_lin("#F2C14E")
    em_d.inputs['Strength'].default_value = 5.5
    nt_d.links.new(em_d.outputs['Emission'], nt_d.nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])

    bm_dots = bmesh.new()
    rng = random.Random(42)
    city_world_pts = []
    for (lat, lon) in dream_cities:
        p_local = latlon_to_xyz(lat, lon, radius=1.007)
        p_world = globe_center + (rot_mat @ p_local)
        city_world_pts.append(p_world)
        r_dot = rng.uniform(0.014, 0.022)
        res = bmesh.ops.create_icosphere(bm_dots, subdivisions=2, radius=r_dot)
        for v in res['verts']:
            v.co += p_world
    for f in bm_dots.faces:
        f.smooth = True
    m_dots = bpy.data.meshes.new("DreamLights")
    bm_dots.to_mesh(m_dots); bm_dots.free()
    m_dots.materials.append(mat_dot)
    o_dots = bpy.data.objects.new("DreamLights", m_dots)
    o_dots.visible_shadow = False
    bpy.context.collection.objects.link(o_dots)

    # --- 4. 5 THIN GOLDEN ARCS LINKING DREAM LIGHTS ---
    mat_arc = bpy.data.materials.new("DreamArcGold")
    mat_arc.use_nodes = True
    nt_a = mat_arc.node_tree
    nt_a.nodes.clear()
    em_a = nt_a.nodes.new('ShaderNodeEmission')
    em_a.inputs['Color'].default_value = hex_lin("#F2C14E")
    em_a.inputs['Strength'].default_value = 2.6
    nt_a.links.new(em_a.outputs['Emission'], nt_a.nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])

    # 5 poetic long-distance dream connections across the visible hemisphere
    arc_pairs = [
        (0, 22, 0.24),  # London <-> New York
        (2, 28, 0.28),  # Madrid <-> Sao Paulo
        (1, 13, 0.16),  # Paris <-> Cairo
        (14, 29, 0.22), # Dakar <-> Buenos Aires
        (5, 17, 0.26),  # Stockholm <-> Nairobi
    ]
    for ai, (idx0, idx1, h_arc) in enumerate(arc_pairs):
        p0_u = (city_world_pts[idx0] - globe_center).normalized()
        p1_u = (city_world_pts[idx1] - globe_center).normalized()
        o_arc = add_golden_arc(f"DreamArc_{ai + 1}", p0_u, p1_u, arc_height=h_arc, radius=0.0040, mat=mat_arc)
        o_arc.location = globe_center
        o_arc.visible_shadow = False

    # --- 5. 4 SOFT PAINTED STORYBOOK BACKGROUND CLOUDS ---
    mat_skycloud = make_sky_cloud_material()
    cloud_specs = [
        ("SkyCloud_LowerLeft",  Vector((-2.95, 3.6, -1.18)), (1.20, 0.45, 0.62), 11),
        ("SkyCloud_UpperLeft",  Vector((-2.35, 4.4,  1.28)), (0.90, 0.35, 0.48), 22),
        ("SkyCloud_LowerRight", Vector(( 2.85, 3.8, -1.35)), (0.98, 0.38, 0.52), 33),
        ("SkyCloud_MidLeft",    Vector((-1.35, 4.8, -0.42)), (0.78, 0.32, 0.42), 44),
    ]
    for cname, cpos, csc, cseed in cloud_specs:
        c_obj = add_painted_sky_cloud(cname, cpos, csc, mat_skycloud, seed=cseed)
        c_obj.visible_shadow = False

    # --- 6. LIGHTING: Warm dawn sun from upper-left creating rich 3-step painterly dawn crescent ---
    sun = bpy.data.lights.new("DawnSun", type='SUN')
    sun.energy = 1.45
    sun.color = (1.0, 0.93, 0.80)
    sun.angle = math.radians(6.0)
    o_sun = bpy.data.objects.new("DawnSun", sun)
    o_sun.rotation_euler = Euler((math.radians(56), math.radians(8), math.radians(-50)))
    scene.collection.objects.link(o_sun)

    # --- 7. CAMERA (1600x1000, whole globe + rim + arcs cleanly framed slightly right of centre) ---
    cam = bpy.data.cameras.new("DawnCam")
    cam.lens = 50.0
    cam_obj = bpy.data.objects.new("DawnCam", cam)
    cam_obj.location = Vector((0.0, -5.85, 0.0))
    cam_obj.rotation_euler = Euler((math.radians(90.0), 0.0, 0.0))
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # --- 8. COMPOSITOR: Soft warm bloom on Dream Lights & golden arcs ---
    ng = bpy.data.node_groups.new("GlobeDawnComp", "CompositorNodeTree")
    scene.compositing_node_group = ng
    ng.interface.new_socket("Image", in_out='OUTPUT', socket_type='NodeSocketColor')
    rl = ng.nodes.new('CompositorNodeRLayers')
    gl = ng.nodes.new('CompositorNodeGlare')
    gl.inputs['Type'].default_value = 'Bloom'
    gl.inputs['Quality'].default_value = 'High'
    gl.inputs['Threshold'].default_value = 1.15
    gl.inputs['Strength'].default_value = 0.65
    gl.inputs['Size'].default_value = 0.72
    go = ng.nodes.new('NodeGroupOutput')
    ng.links.new(rl.outputs['Image'], gl.inputs['Image'])
    ng.links.new(gl.outputs['Image'], go.inputs['Image'])

    # Save lightweight .blend
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, compress=True)

    # Render 1600x1000 PNG
    os.makedirs(os.path.dirname(OUT_PNG), exist_ok=True)
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.filepath = OUT_PNG
    bpy.ops.render.render(write_still=True)
    print(f"Saved {OUT_PNG} ({os.path.getsize(OUT_PNG)//1024} KB) and {OUT_BLEND} ({os.path.getsize(OUT_BLEND)//1024} KB)")


if __name__ == "__main__":
    main()
