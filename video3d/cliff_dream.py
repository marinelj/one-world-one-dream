"""The cliff dream as a rendered 3D film, built only from Python inside Blender.

Reference: the HappyWan clip of the "cliff-wave" dream (assets/cliff/clip-480.mp4,
prompt in dreamclip/storyboards/cliff-wave.json). Same 5 shots, same 20 s at 24 fps:

  shot 1   0-95    standing at the cliff edge, slow tilt down into the drop
  shot 2   96-155  cracks race through the turf, the edge breaks off, lurch forward
  shot 3   156-275 the long fall along the black wall, slow spin, the sea never closer
  shot 4   276-407 the beach: forty still people, one wave taller than any building
  shot 5   408-431 the crest curls over the view, dark      (432-437: black, made in post)
  shot 6   438-479 bedroom ceiling in grey pre-dawn light, shaking with each breath

Everything (cliff, grass, sea, wave, people, room) is generated here with numpy and
Blender's own nodes and modifiers. No downloaded models, textures or AI images.

Run (one shot per call):
  blender -b -P video3d/cliff_dream.py -- --shot 1 --out render/frames [--res 960] [--samples 16]
        [--frames 0:95] [--step 4]
"""
import sys
import os
import math
import argparse
import numpy as np
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dreamkit as dk  # noqa: E402
from dreamkit import fbm, vnoise, rand1, smoothstep, sstep, FPS  # noqa: E402

SHOTS = {1: (0, 95), 2: (96, 155), 3: (156, 275), 4: (276, 407), 5: (408, 431), 6: (438, 479)}
H = 100.0  # cliff height (m)
EYE = 1.62


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


# ====================================================================== setup
def reset_scene(args, motion_blur=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.device = "CPU"
    cy.samples = args.samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.04
    cy.use_denoising = True
    cy.denoiser = "OPENIMAGEDENOISE"
    cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    cy.max_bounces = 4
    cy.diffuse_bounces = 2
    cy.glossy_bounces = 2
    cy.transmission_bounces = 2
    cy.transparent_max_bounces = 12
    cy.volume_bounces = 0
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.sample_clamp_indirect = 3.0
    cy.blur_glossy = 1.0
    sc.render.use_persistent_data = True
    sc.render.resolution_x = args.res
    sc.render.resolution_y = int(round(args.res * 9 / 16 / 2) * 2)
    sc.render.resolution_percentage = 100
    sc.render.fps = FPS
    sc.render.film_transparent = False
    sc.render.use_motion_blur = motion_blur
    sc.render.motion_blur_shutter = 0.5
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "8"
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Base Contrast"
    sc.view_settings.exposure = 0.0
    sc.render.dither_intensity = 1.0
    return sc


def make_camera(lens=24.0):
    cd = bpy.data.cameras.new("CAM_Dream")
    cd.lens = lens
    cd.sensor_width = 36.0
    cd.sensor_fit = "HORIZONTAL"
    cd.clip_start = 0.05
    cd.clip_end = 20000
    cam = bpy.data.objects.new("CAM_Dream", cd)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    return cam


def make_sky(top, horizon, cloud=0.7, strength=1.0, below=None, cloud_scale=0.9):
    w = bpy.data.worlds.new("SKY")
    w.use_nodes = True
    nt = w.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    n = dk.NT(nt)
    out = n.new("ShaderNodeOutputWorld")
    tc = n.coords()
    s = n.sepxyz(tc.outputs["Generated"])
    z = s.outputs["Z"]
    zz = n.math("ADD", z, 0.12)
    px = n.math("DIVIDE", s.outputs["X"], zz)
    py = n.math("DIVIDE", s.outputs["Y"], zz)
    cv = n.new("ShaderNodeCombineXYZ")
    n.link(px, cv.inputs[0])
    n.link(py, cv.inputs[1])
    cl = n.noise(cv.outputs[0], cloud_scale, 7.0, 0.62, 0.3)
    cl2 = n.noise(cv.outputs[0], cloud_scale * 3.7, 4.0, 0.5)
    c = n.math("MULTIPLY", cl.outputs["Fac"], 0.75)
    c = n.math("ADD", c, n.math("MULTIPLY", cl2.outputs["Fac"], 0.25))
    c = n.maprange(c, 0.36, 0.66, cloud, 1.15)
    up = n.maprange(z, 0.0, 0.5, 0, 1, interp="SMOOTHSTEP")
    col = n.mix(up, horizon, top)
    near_h = n.maprange(z, 0.0, 0.12, 0, 1)
    # cloud darkening fades out toward the horizon (haze)
    cc = n.new("ShaderNodeCombineColor")
    n.link(c, cc.inputs[0])
    n.link(c, cc.inputs[1])
    n.link(c, cc.inputs[2])
    cf = n.mix(near_h, (1, 1, 1), cc.outputs[0])
    col = n.mix(1.0, col, cf, "MULTIPLY")
    if below is not None:
        b = n.maprange(z, -0.02, 0.0, 0, 1)
        col = n.mix(b, below, col)
    bg = n.new("ShaderNodeBackground")
    n.link(col, bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength
    n.link(bg.outputs[0], out.inputs[0])
    bpy.context.scene.world = w
    return w


def make_sun(direction_deg=(35, 200), strength=0.6, color=(0.85, 0.9, 0.95), angle=25):
    ld = bpy.data.lights.new("SUN_Overcast", "SUN")
    ld.energy = strength
    ld.color = color
    ld.angle = math.radians(angle)
    ob = bpy.data.objects.new("SUN_Overcast", ld)
    ob.visible_glossy = False  # overcast: no sun glint on the water
    bpy.context.scene.collection.objects.link(ob)
    elev, az = direction_deg
    ob.rotation_euler = (math.radians(90 - elev), 0, math.radians(az))
    return ob


# ====================================================================== materials
def mat_rock(name="MAT_Basalt", wet_z=6.0, moss=True):
    m, n, out = dk.new_material(name)
    tc = n.coords()
    obj = tc.outputs["Object"]
    big = n.noise(obj, 0.03, 5.0, 0.6)
    mid = n.noise(obj, 0.18, 8.0, 0.66, 0.3)
    fine = n.noise(obj, 2.2, 8.0, 0.7)
    # joints between basalt columns / blocks
    vor = n.new("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
    n.link(n.vmul(obj, (1.0, 1.0, 0.35)), vor.inputs["Vector"])
    vor.inputs["Scale"].default_value = 0.7
    vor.inputs["Randomness"].default_value = 0.9
    joint = n.maprange(vor.outputs["Distance"], 0.0, 0.06, 1, 0)
    base = n.ramp(mid.outputs["Fac"], [(0.25, (0.012, 0.013, 0.014)), (0.5, (0.035, 0.037, 0.039)), (0.68, (0.07, 0.072, 0.072)), (0.8, (0.11, 0.11, 0.105))])
    tint = n.ramp(big.outputs["Fac"], [(0.35, (0.75, 0.78, 0.82)), (0.65, (1.2, 1.12, 1.0))])
    col = n.mix(1.0, base, tint, "MULTIPLY")
    col = n.mix(n.maprange(fine.outputs["Fac"], 0.3, 0.7, 0.0, 0.5), col, (0.015, 0.016, 0.017))
    col = n.mix(n.math("MULTIPLY", joint, 0.85), col, (0.004, 0.004, 0.005))
    # pale lichen / salt streaks
    lich = n.noise(n.vmul(obj, (1.0, 1.0, 0.15)), 0.8, 5.0, 0.6)
    lf = n.maprange(lich.outputs["Fac"], 0.64, 0.74, 0, 0.5)
    col = n.mix(lf, col, (0.12, 0.125, 0.12))
    z = n.sepxyz(obj).outputs["Z"]
    if moss:
        geo = n.new("ShaderNodeNewGeometry")
        nz = n.sepxyz(geo.outputs["Normal"]).outputs["Z"]
        mf = n.maprange(nz, 0.72, 0.9, 0, 1)
        mf = n.math("MULTIPLY", mf, n.maprange(z, wet_z + 4, wet_z + 12, 0, 1))
        mn = n.maprange(fine.outputs["Fac"], 0.35, 0.6, 0.4, 1.0)
        mf = n.math("MULTIPLY", mf, mn)
        col = n.mix(mf, col, (0.025, 0.038, 0.015))
    # wet, darker, glossy near the sea
    wet = n.maprange(z, wet_z + 6, wet_z - 2, 0, 1)
    col = n.mix(n.math("MULTIPLY", wet, 0.55), col, (0.006, 0.007, 0.007))
    rough = n.maprange(wet, 0, 1, 0.85, 0.25)
    ao = n.new("ShaderNodeAmbientOcclusion", samples=4)
    ao.inputs["Distance"].default_value = 4.0
    aof = n.math("POWER", ao.outputs["AO"], 1.6)
    cc = n.new("ShaderNodeCombineColor")
    n.link(aof, cc.inputs[0])
    n.link(aof, cc.inputs[1])
    n.link(aof, cc.inputs[2])
    col = n.mix(1.0, col, cc.outputs[0], "MULTIPLY")
    h = n.math("ADD", n.math("MULTIPLY", fine.outputs["Fac"], 0.5), n.math("MULTIPLY", joint, -0.4))
    nrm = n.bump(h, 0.9, 0.2)
    nrm = n.bump(mid.outputs["Fac"], 0.6, 1.0, nrm)
    p = dk.principled(n, col, rough, 0.4, nrm)
    dk.finish_material(n, out, p.outputs[0])
    return m


def mat_turf(name="MAT_Turf"):
    m, n, out = dk.new_material(name)
    tc = n.coords()
    obj = tc.outputs["Object"]
    a = n.noise(obj, 0.05, 6.0, 0.6)
    b = n.noise(obj, 0.8, 6.0, 0.6)
    c = n.noise(obj, 6.0, 4.0, 0.6)
    col = n.ramp(a.outputs["Fac"], [(0.35, (0.028, 0.045, 0.016)), (0.55, (0.045, 0.06, 0.022)), (0.72, (0.07, 0.068, 0.032))])
    d = n.maprange(b.outputs["Fac"], 0.58, 0.7, 0, 0.8)
    col = n.mix(d, col, (0.035, 0.026, 0.018))  # bare earth patches
    col = n.mix(n.maprange(c.outputs["Fac"], 0.3, 0.7, 0, 0.35), col, (0.09, 0.085, 0.04))
    lip = n.attr("lip").outputs["Fac"]
    col = n.mix(lip, col, n.ramp(c.outputs["Fac"], [(0.3, (0.025, 0.02, 0.016)), (0.7, (0.06, 0.05, 0.04))]))
    nrm = n.bump(c.outputs["Fac"], 0.4, 0.05)
    p = dk.principled(n, col, 0.9, 0.3, nrm)
    dk.finish_material(n, out, p.outputs[0])
    return m


def mat_earth(name="MAT_Earth"):
    m, n, out = dk.new_material(name)
    obj = n.coords().outputs["Object"]
    a = n.noise(obj, 2.0, 8.0, 0.65)
    b = n.noise(n.vmul(obj, (1, 1, 4)), 1.2, 4.0, 0.5)
    col = n.ramp(a.outputs["Fac"], [(0.35, (0.02, 0.016, 0.012)), (0.65, (0.045, 0.035, 0.025))])
    col = n.mix(n.maprange(b.outputs["Fac"], 0.55, 0.65, 0, 0.7), col, (0.03, 0.031, 0.032))
    nrm = n.bump(a.outputs["Fac"], 0.7, 0.08)
    p = dk.principled(n, col, 0.95, 0.2, nrm)
    dk.finish_material(n, out, p.outputs[0])
    return m


def mat_grass(name="MAT_Grass"):
    m, n, out = dk.new_material(name)
    at = n.attr("gcol")
    col = at.outputs["Color"]
    d = n.new("ShaderNodeBsdfDiffuse")
    n.link(col, d.inputs["Color"])
    d.inputs["Roughness"].default_value = 0.5
    t = n.new("ShaderNodeBsdfTranslucent")
    n.link(n.mix(1.0, col, (1.3, 1.5, 0.8), "MULTIPLY"), t.inputs["Color"])
    g = n.new("ShaderNodeBsdfGlossy")
    g.inputs["Roughness"].default_value = 0.45
    g.inputs["Color"].default_value = (0.5, 0.55, 0.5, 1)
    m1 = n.new("ShaderNodeMixShader")
    m1.inputs[0].default_value = 0.3
    n.link(d.outputs[0], m1.inputs[1])
    n.link(t.outputs[0], m1.inputs[2])
    fr = n.new("ShaderNodeLayerWeight")
    fr.inputs["Blend"].default_value = 0.25
    m2 = n.new("ShaderNodeMixShader")
    n.link(n.math("MULTIPLY", fr.outputs["Fresnel"], 0.25), m2.inputs[0])
    n.link(m1.outputs[0], m2.inputs[1])
    n.link(g.outputs[0], m2.inputs[2])
    dk.finish_material(n, out, m2.outputs[0])
    m.use_backface_culling = False
    return m


def mat_water(name="MAT_Sea", base=(0.009, 0.019, 0.018), shore=True, foam_gain=1.6, rough=0.2):
    m, n, out = dk.new_material(name)
    obj = n.coords().outputs["Object"]
    foam = n.attr("foam").outputs["Fac"]
    f = n.maprange(foam, 0.25, 1.0, 0.0, foam_gain)
    tval = n.new("ShaderNodeValue", label="time")
    tval.name = "TIME"
    if shore:
        sh = n.attr("shore").outputs["Fac"]
        sn = n.noise(obj, 0.12, 6.0, 0.62, 0.4, dims="4D", w=tval.outputs[0])
        sn2 = n.noise(obj, 0.6, 4.0, 0.6, 0.0, dims="4D", w=n.math("MULTIPLY", tval.outputs[0], 2.0))
        s = n.maprange(n.math("ADD", n.math("MULTIPLY", sn.outputs["Fac"], 0.7), n.math("MULTIPLY", sn2.outputs["Fac"], 0.3)), 0.3, 0.62, 0, 1)
        s = n.math("MULTIPLY", s, n.math("MULTIPLY", sh, 1.4))
        s = n.math("ADD", s, n.math("MULTIPLY", n.math("POWER", sh, 3.0), 0.9))
        f = n.math("MAXIMUM", f, s)
    # broken foam pattern
    fp = n.noise(obj, 1.4, 6.0, 0.6)
    fpat = n.maprange(fp.outputs["Fac"], 0.25, 0.6, 0.35, 1.0)
    f = n.math("MULTIPLY", f, fpat, clamp=True)
    col = n.mix(f, base, (0.42, 0.45, 0.46))
    r = n.maprange(f, 0, 1, rough, 0.7)
    rip = n.noise(obj, 0.9, 5.0, 0.6, 0.0, dims="4D", w=n.math("MULTIPLY", tval.outputs[0], 0.7))
    nrm = n.bump(rip.outputs["Fac"], 0.12, 0.4)
    p = dk.principled(n, col, r, 0.5, nrm)
    p.inputs["IOR"].default_value = 1.333
    # a little green light inside the water
    p.inputs["Subsurface Weight"].default_value = 0.0
    dk.finish_material(n, out, p.outputs[0])
    return m


def set_time_nodes(t):
    for m in bpy.data.materials:
        if m.node_tree and "TIME" in m.node_tree.nodes:
            m.node_tree.nodes["TIME"].outputs[0].default_value = t


def mat_vcol(name="MAT_People", rough=0.75):
    m, n, out = dk.new_material(name)
    at = n.attr("col")
    obj = n.coords().outputs["Object"]
    fn = n.noise(obj, 40.0, 3.0, 0.5)
    nrm = n.bump(fn.outputs["Fac"], 0.15, 0.01)
    p = dk.principled(n, at.outputs["Color"], rough, 0.4, nrm)
    p.inputs["Sheen Weight"].default_value = 0.3
    dk.finish_material(n, out, p.outputs[0])
    return m


# ====================================================================== the cliff world
def coast_smooth(x):
    x = np.asarray(x, float)
    w = lambda q: 9 * np.sin(q / 53 + 1) + 4 * np.sin(q / 17 + 2) + 6 * fbm(q / 140, 0.5, 3, 41) - 90 * np.exp(-((q + 90) / 50) ** 2)
    return -0.75 * x + 0.45 * (np.sqrt(x * x + 60 * 60) - 60) + w(x) - w(np.zeros(1))[0]


def coast_jag(x):
    """buttresses and gullies: the cliff line in plan view, at 3-35 m scales"""
    x = np.asarray(x, float)
    j = lambda q: 22 * fbm(q / 35, 1.5, 3, 42) + 7 * fbm(q / 9, 2.5, 2, 43) + 1.5 * fbm(q / 2.5, 3.5, 2, 45)
    return j(x) - j(np.zeros(1))[0]


def coast(x):
    return coast_smooth(x) + coast_jag(x)


def coast_frame(x):
    """jagged edge position, and the smooth sea-facing normal (used to push rock and land)"""
    c = coast(x)
    dc = (coast_smooth(x + 0.5) - coast_smooth(x - 0.5)) / 1.0
    L = np.sqrt(1 + dc * dc)
    N = np.stack([-dc / L, 1 / L], -1)  # toward the sea
    return c, N


def ground_z(x, t):
    """height of the cliff top at coast param x, inland distance t"""
    x = np.asarray(x, float)
    t = np.asarray(t, float)
    tc = np.maximum(t, 0)
    z = H + 0.025 * tc + 2.5 * fbm(x / 90, tc / 90, 4, 7) * smoothstep(0, 25, tc)
    z = z + 0.08 * fbm(x / 0.6, t / 0.6, 3, 8) + 0.03 * fbm(x / 0.15, t / 0.15, 2, 9)
    z = z - 0.45 * np.clip(1 - tc / 0.7, 0, 1) ** 2  # rounded turf lip
    z = np.where(t < 0, z + t * 1.6, z)  # overhanging turf droops
    return z


def land_xy(x, t):
    c, N = coast_frame(x)
    X = x - N[..., 0] * t
    Y = c - N[..., 1] * t
    return X, Y


def col_edges(smin, smax, seed):
    rng = np.random.default_rng(seed)
    e = [smin - 5]
    while e[-1] < smax + 5:
        e.append(e[-1] + rng.uniform(1.1, 3.4))
    return np.array(e)


def rock_disp(s, z, seed=0, top=None, edges=None, lean=0.0, base_z=0.0):
    s = np.asarray(s, float)
    z = np.asarray(z, float)
    if edges is None:
        edges = col_edges(s.min(), s.max(), seed)
    ci = np.clip(np.searchsorted(edges, s) - 1, 0, len(edges) - 2)
    w = edges[ci + 1] - edges[ci]
    fr = (s - edges[ci]) / w
    col = rand1(ci, seed) * 0.8 + 0.22 * np.sqrt(np.clip(1 - (2 * fr - 1) ** 2, 0, 1))
    segH = 4 + rand1(ci, seed + 1) * 9
    seg = np.floor((z + rand1(ci, seed + 2) * 20) / segH).astype(np.int64)
    col = col + (rand1(ci * 131 + seg * 7919, seed + 3) - 0.5) * 0.55
    big = 10.0 * fbm(s / 60, z / 45, 4, seed + 4) + 14.0 * fbm(s / 16, z / 160, 3, seed + 14) + 4.0 * fbm(s / 25, z / 20, 3, seed + 5)
    fine = 0.9 * fbm(s / 4.0, z / 4.0, 3, seed + 6) + 0.3 * fbm(s / 1.2, z / 1.2, 2, seed + 15)
    # basalt layers: each band of rock sits a little in or out, with a ledge at its foot
    zz = z + 7 * fbm(s / 220, 0.3, 2, seed + 11)
    band = np.floor(zz / 8.5).astype(np.int64)
    bf = zz / 8.5 - band
    strata = (rand1(band, seed + 12) - 0.5) * 1.4 + 0.4 * smoothstep(0.12, 0.0, bf)
    gully = -5.0 * smoothstep(0.55, 0.85, fbm(s / 40, 0.7, 3, seed + 13)) * smoothstep(0, 30, z)
    d = big + strata + gully + col * (1.0 + 0.5 * fbm(s / 50, z / 50, 2, seed + 8)) + fine
    d = d + lean * (H - z)
    zb = z - base_z
    d = d + np.clip(8 - zb, 0, None) * 0.45 * (0.6 + 0.4 * fbm(s / 9, z / 4, 3, seed + 9))
    if top is not None:
        k = smoothstep(top - 6, top, z)
        d = d * (1 - k) + k * (-0.35 + 0.25 * fbm(s / 4, 0.5, 2, seed + 10))
    return d


def axis(parts):
    out = []
    for a, b, step in parts:
        nseg = max(1, int(round((b - a) / step)))
        out.append(np.linspace(a, b, nseg + 1)[:-1])
    out.append(np.array([parts[-1][1]]))
    return np.concatenate(out)


class CliffWorld:
    def __init__(self, shot, slab=None):
        self.shot = shot
        self.slab = slab
        xs = axis([(-1600, -260, 3.0), (-260, -12, 0.45), (-12, 10, 0.05), (10, 90, 0.45), (90, 700, 3.0)])
        self.xs = xs
        self.mats = dict(rock=mat_rock(), turf=mat_turf(), earth=mat_earth(), grass=mat_grass(),
                         sea=mat_water())
        self.build_face()
        self.build_land()
        self.build_sea()
        self.build_rocks()

    # ---- cliff face (vertical curtain along the coast)
    def build_face(self):
        xs = self.xs
        zs = axis([(-10, 0, 0.8), (0, 12, 0.4), (12, H - 6, 0.6), (H - 6, H - 0.35, 0.25)])
        X, Z = np.meshgrid(xs, zs, indexing="ij")
        c, N = coast_frame(X)
        d = rock_disp(X, Z, 1, top=H - 0.35, edges=col_edges(xs.min(), xs.max(), 1))
        P = np.stack([X + N[..., 0] * d, c + N[..., 1] * d, Z], -1)
        F = dk.grid_faces(len(xs), len(zs))
        F = F[:, ::-1]
        ob = dk.mesh_object("GEO_CliffFace", P, F)
        ob.data.materials.append(self.mats["rock"])
        self.face = ob

    # ---- land on top
    def build_land(self):
        xs = self.xs
        ts = axis([(-0.5, 0, 0.05), (0, 6, 0.05), (6, 30, 0.3), (30, 120, 2.0), (120, 420, 10.0)])
        X, T = np.meshgrid(xs, ts, indexing="ij")
        LX, LY = land_xy(X, T)
        Z = ground_z(X, T)
        P = np.stack([LX, LY, Z], -1)
        F = dk.grid_faces(len(xs), len(ts))[:, ::-1]
        if self.slab is not None:
            cx = (X[:-1, :-1] + X[1:, 1:]) / 2
            ct = (T[:-1, :-1] + T[1:, 1:]) / 2
            inside = self.slab.inside(cx, ct, -0.03).ravel()
            F = F[~inside]
        ob = dk.mesh_object("GEO_CliffTop", P, F)
        dk.add_float_attr(ob, "lip", smoothstep(0.35, -0.3, T) * (0.6 + 0.4 * (fbm(X / 0.7, T / 0.7, 2, 44) > -0.1)))
        ob.data.materials.append(self.mats["turf"])
        self.land = ob

    # ---- sea: our own grid, displaced by Blender's Ocean modifier (keeps our 'shore' attribute)
    def build_sea(self):
        xs = axis([(-2600, -300, 14.0), (-300, 140, 1.0), (140, 1600, 14.0)])
        us = axis([(0, 160, 0.9), (160, 600, 4.0), (600, 4200, 40.0)])
        X, U = np.meshgrid(xs, us, indexing="ij")
        c, N = coast_frame(X)
        Y = c - 14 + U
        # distance to the cliff foot (rough), for the churning white water
        dist = np.maximum(U - 14 - 6, 0) * N[..., 1]
        shore = np.exp(-dist / 9.0)
        P = np.stack([X, Y, np.zeros_like(X)], -1)
        ob = dk.mesh_object("GEO_Sea", P, dk.grid_faces(len(xs), len(us)))
        dk.add_float_attr(ob, "shore", shore)
        ob.data.materials.append(self.mats["sea"])
        md = ob.modifiers.new("Ocean", "OCEAN")
        md.geometry_mode = "DISPLACE"
        md.resolution = 12
        md.spatial_size = 160
        md.wave_scale = 1.6
        md.choppiness = 1.25
        md.wind_velocity = 26
        md.wave_alignment = 0.35
        md.wave_direction = math.radians(-100)
        md.damping = 0.5
        md.depth = 200
        md.random_seed = 3
        md.use_foam = True
        md.foam_layer_name = "foam"
        md.foam_coverage = 0.1
        md.time = 1.0
        self.ocean = md
        self.sea = ob
        # far flat sea to the horizon
        far = dk.mesh_object("GEO_SeaFar", np.array([[-40000, 2500, -0.3], [40000, 2500, -0.3], [40000, 40000, -0.3], [-40000, 40000, -0.3]]), np.array([[0, 1, 2, 3]]))
        far.data.materials.append(self.mats["sea"])

    def build_rocks(self):
        rng = np.random.default_rng(5)
        mb = dk.MeshBuilder()
        for i in range(70):
            x = rng.uniform(-260, 60)
            c, N = coast_frame(np.array([x]))
            out = rng.uniform(4, 30) if i < 55 else rng.uniform(30, 90)
            r = rng.uniform(1.5, 5.5) if i < 55 else rng.uniform(3, 9)
            ctr = np.array([x + N[0, 0] * out, c[0] + N[0, 1] * out, rng.uniform(-0.8, 0.6) * r * 0.5])
            V, F = dk.sphere((0, 0, 0), 1.0, 9, 6)
            dd = 1 + 0.55 * fbm(V[:, 0] * 1.1 + i * 7, V[:, 1] * 1.1 + V[:, 2] * 0.9, 3, 50 + i)
            V = V * dd[:, None] * r * np.array([1.0, rng.uniform(0.7, 1.2), rng.uniform(0.5, 1.0)]) + ctr
            mb.add(V, F, (1, 1, 1, 1))
        ob = mb.build("GEO_SeaRocks")
        ob.data.polygons.foreach_set("use_smooth", np.zeros(len(ob.data.polygons), bool))
        ob.data.materials.append(self.mats["rock"])

    def update(self, t):
        self.ocean.time = 1.0 + t
        set_time_nodes(t)


# ---------------------------------------------------------------------- grass
class Grass:
    """wind-flattened coastal grass as real blades; bent every frame by gusts from the sea"""

    def __init__(self, mat, cx=0.0, ct=1.0, seed=11, rmax=55.0, slab=None):
        rng = np.random.default_rng(seed)
        pts = []
        # density rings around the dreamer (param space x, t)
        rings = [(0, 3.0, 1500), (3.0, 8.0, 300), (8.0, 20.0, 70), (20.0, rmax, 12)]
        for r0, r1, dens in rings:
            area = math.pi * (r1 * r1 - r0 * r0)
            n = int(area * dens)
            r = np.sqrt(rng.uniform(r0 * r0, r1 * r1, n))
            a = rng.uniform(0, 2 * math.pi, n)
            x = cx + r * np.cos(a)
            t = ct + r * np.sin(a)
            keep = t > -0.42
            pts.append(np.stack([x[keep], t[keep], np.full(keep.sum(), r1)], -1))
        P = np.concatenate(pts)
        if slab is not None:
            # the turf is torn along the crack: no blades right on it, short ones near it
            dt = np.abs(P[:, 1] - slab.crack_t(P[:, 0]))
            near = (P[:, 0] > slab.x0 - 0.8) & (P[:, 0] < slab.x1 + 0.8)
            P = P[~(near & (dt < 0.08))]
        x, t, ring = P[:, 0], P[:, 1], P[:, 2]
        n = len(x)
        self.n = n
        X, Y = land_xy(x, t)
        Z = ground_z(x, t) - 0.01
        c, N = coast_frame(x)
        far = np.clip((ring - 3) / 50, 0, 1)
        h = (0.07 + 0.28 * rng.random(n) ** 1.6) * (1 + 1.2 * far)
        tall = rng.random(n) < 0.08
        h = np.where(tall, h * 1.9, h)
        # shorter right at the windy lip
        h = h * (0.55 + 0.45 * smoothstep(-0.2, 1.5, t))
        if slab is not None:
            dt = np.abs(t - slab.crack_t(x))
            near = (x > slab.x0 - 0.8) & (x < slab.x1 + 0.8)
            h = np.where(near, h * (0.3 + 0.7 * smoothstep(0.08, 0.6, dt)), h)
        w = (0.004 + 0.004 * rng.random(n)) * (1 + 5.0 * far)
        self.base = np.stack([X, Y, Z], -1)
        self.h, self.w = h, w
        # wind blows inland (away from the sea) with jitter
        ang = np.arctan2(-N[:, 1], -N[:, 0]) + rng.normal(0, 0.35, n)
        self.D = np.stack([np.cos(ang), np.sin(ang)], -1)
        fa = ang + math.pi / 2 + rng.normal(0, 0.5, n)
        self.W = np.stack([np.cos(fa), np.sin(fa)], -1)
        self.bend0 = 0.55 + 0.45 * rng.random(n)
        self.phase = rng.random(n) * 6.28
        self.x, self.t = x, t
        # colour: green to straw
        g = rng.random(n)
        dry = smoothstep(0.55, 1.0, rng.random(n)) * 0.8
        base = np.stack([0.030 + 0.03 * g, 0.050 + 0.035 * g, 0.016 + 0.012 * g], -1)
        straw = np.array([0.12, 0.10, 0.05])
        colr = base * (1 - dry[:, None]) + straw * dry[:, None]
        # 7 verts per blade: 3 pairs + tip
        self.nv = 7
        cols = np.repeat(colr, self.nv, 0)
        tipl = np.tile(np.array([0.8, 0.8, 1.0, 1.0, 1.25, 1.25, 1.5]), n)[:, None]
        cols = cols * tipl
        rgba = np.concatenate([cols, np.ones((len(cols), 1))], -1)
        b = np.arange(n)[:, None] * 7
        tri = np.array([[0, 1, 3], [0, 3, 2], [2, 3, 5], [2, 5, 4], [4, 5, 6]])
        F = (b[:, None, :] + tri[None]).reshape(-1, 3)
        self.slab = slab
        self.on_slab = slab.inside(x, t, 0.0) if slab is not None else np.zeros(n, bool)
        V = self.verts(0.0)
        self.ob = dk.mesh_object("GEO_Grass", V, F, smooth=True)
        dk.add_color_attr(self.ob, "gcol", rgba)
        self.ob.data.materials.append(mat)

    def gust(self, t):
        X, Y = self.base[:, 0], self.base[:, 1]
        # gust fronts travel inland
        k = X * self.D[:, 0] + Y * self.D[:, 1]
        g = 0.5 + 0.5 * np.sin(k / 3.2 - t * 5.5 + 0.8 * fbm(X / 6, Y / 6, 2, 3))
        g = g * (0.55 + 0.45 * fbm(X / 14 - t * 1.2, Y / 14, 2, 4))
        flutter = 0.12 * np.sin(t * 17 + self.phase)
        return self.bend0 + 0.55 * g + flutter

    def verts(self, t, slab_xf=None):
        n = self.n
        bend = self.gust(t)
        up = np.array([0, 0, 1.0])
        D3 = np.concatenate([self.D, np.zeros((n, 1))], -1)
        W3 = np.concatenate([self.W, np.zeros((n, 1))], -1)
        segs = [0.4, 0.35, 0.25]
        P = [self.base]
        p = self.base.copy()
        for k, f in enumerate(segs):
            th = (bend * (k + 1) / 3.0)[:, None]
            p = p + (np.sin(th) * D3 + np.cos(th) * up) * (self.h * f)[:, None]
            P.append(p)
        wid = [1.0, 0.75, 0.45]
        V = np.empty((n, 7, 3))
        for k in range(3):
            V[:, 2 * k] = P[k] - W3 * (self.w * wid[k])[:, None]
            V[:, 2 * k + 1] = P[k] + W3 * (self.w * wid[k])[:, None]
        V[:, 6] = P[3]
        if slab_xf is not None and self.on_slab.any():
            R, piv, tr = slab_xf
            S = V[self.on_slab]
            V[self.on_slab] = (S - piv) @ R.T + piv + tr
        return V.reshape(-1, 3)

    def update(self, t, slab_xf=None):
        dk.set_verts(self.ob, self.verts(t, slab_xf))


# ---------------------------------------------------------------------- shot 2: the slab that breaks off
class Slab:
    x0, x1 = -3.6, 3.2

    def crack_t(self, x):
        x = np.asarray(x, float)
        return 1.15 + 0.22 * np.sin(x * 1.1 + 0.4) + 0.18 * fbm(x / 0.8, 3.3, 3, 77)

    def inside(self, x, t, pad=0.0):
        return (x > self.x0 - pad) & (x < self.x1 + pad) & (t < self.crack_t(x) + pad)

    def build(self, mats):
        xs = np.linspace(self.x0, self.x1, 137)
        ss = np.linspace(0, 1, 34)
        X, S = np.meshgrid(xs, ss, indexing="ij")
        T = -0.45 + S * (self.crack_t(X) + 0.45 + 0.04)
        LX, LY = land_xy(X, T)
        Z = ground_z(X, T) + 0.004
        top = np.stack([LX, LY, Z], -1)
        depth = 4.0 + 1.5 * fbm(X / 2, T / 2, 2, 90)
        c, N = coast_frame(X)
        bot = np.stack([LX + N[..., 0] * 0.8, LY + N[..., 1] * 0.8, Z - depth], -1)
        nx, ns = len(xs), len(ss)
        V = np.concatenate([top.reshape(-1, 3), bot.reshape(-1, 3)])
        off = nx * ns
        Ft = dk.grid_faces(nx, ns)[:, ::-1]
        Fb = dk.grid_faces(nx, ns) + off
        ring = [(i, 0) for i in range(nx)] + [(nx - 1, j) for j in range(1, ns)] + \
               [(i, ns - 1) for i in range(nx - 2, -1, -1)] + [(0, j) for j in range(ns - 2, 0, -1)]
        idx = [i * ns + j for i, j in ring]
        Fs = []
        for k in range(len(idx)):
            a, b = idx[k], idx[(k + 1) % len(idx)]
            Fs.append([a, b, b + off, a + off])
        F = np.concatenate([Ft, Fb, np.array(Fs)])
        ob = dk.mesh_object("GEO_Slab", V, F)
        ob.data.materials.append(mats["turf"])
        ob.data.materials.append(mats["earth"])
        mi = np.concatenate([np.zeros(len(Ft), np.int32), np.ones(len(Fb) + len(Fs), np.int32)])
        ob.data.polygons.foreach_set("material_index", mi)
        self.V0 = V.copy()
        self.ob = ob
        # pivot: bottom of the front face
        c0, N0 = coast_frame(np.array([0.0]))
        self.pivot = np.array([0.0 + N0[0, 0] * 0.6, c0[0] + N0[0, 1] * 0.6, H - 3.5])
        tx = 1.0
        dc = (coast(np.array([0.05])) - coast(np.array([-0.05])))[0] / 0.1
        tang = np.array([tx, dc, 0]) / math.hypot(tx, dc)
        self.axis = tang
        self.N0 = np.array([N0[0, 0], N0[0, 1], 0.0])
        # the scar left behind: walls along the back crack and both sides
        bx = np.linspace(self.x0, self.x1, 120)
        bt = self.crack_t(bx) + 0.02
        BX, BY = land_xy(bx, bt)
        BZ = ground_z(bx, bt) - 0.02
        lines = [np.stack([BX, BY, BZ], -1)]
        for xe in (self.x0, self.x1):
            tt = np.linspace(-0.45, self.crack_t(np.array([xe]))[0], 20)
            ex, ey = land_xy(np.full_like(tt, xe), tt)
            lines.append(np.stack([ex, ey, ground_z(np.full_like(tt, xe), tt) - 0.02], -1))
        Vs, Fs2, k = [], [], 0
        for L in lines:
            m = len(L)
            lo = L.copy()
            lo[:, 2] -= 5.5
            Vs += [L, lo]
            for i in range(m - 1):
                Fs2.append([k + i, k + i + 1, k + m + i + 1, k + m + i])
            k += 2 * m
        scar = dk.mesh_object("GEO_Scar", np.concatenate(Vs), np.array(Fs2))
        scar.data.materials.append(mats["earth"])
        # crack strips on the turf (dark lines that race across)
        self.build_cracks()
        return ob

    def build_cracks(self):
        rng = np.random.default_rng(21)
        paths = []
        bx = np.linspace(self.x0 - 0.6, self.x1 + 0.6, 160)
        paths.append((np.stack([bx, self.crack_t(bx) + 0.01], -1), 0.0, 0.09))
        # branch cracks toward the edge and toward the dreamer
        for i in range(7):
            x = rng.uniform(self.x0 + 0.4, self.x1 - 0.4)
            t0 = self.crack_t(np.array([x]))[0]
            t1 = rng.uniform(-0.2, 0.5) if i < 5 else t0 + rng.uniform(0.3, 0.7)
            m = 30
            tt = np.linspace(t0, t1, m)
            xx = x + np.cumsum(rng.normal(0, 0.04, m))
            paths.append((np.stack([xx, tt], -1), rng.uniform(0.15, 0.6), rng.uniform(0.012, 0.03)))
        self.cracks = []
        V, F, k = [], [], 0
        for pth, start, wmax in paths:
            m = len(pth)
            X, Y = land_xy(pth[:, 0], pth[:, 1])
            Z = ground_z(pth[:, 0], pth[:, 1]) + 0.02
            C = np.stack([X, Y, Z], -1)
            d = np.gradient(C[:, :2], axis=0)
            d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
            side = np.stack([-d[:, 1], d[:, 0], np.zeros(m)], -1)
            self.cracks.append((C, side, start, wmax, k, m))
            V += [C, C]
            for i in range(m - 1):
                F.append([k + i, k + i + 1, k + m + i + 1, k + m + i])
            k += 2 * m
        self.crack_ob = dk.mesh_object("GEO_Cracks", np.concatenate(V), np.array(F), smooth=False)
        cm, n, out = dk.new_material("MAT_Crack")
        e = n.new("ShaderNodeBsdfDiffuse")
        e.inputs["Color"].default_value = (0.004, 0.003, 0.003, 1)
        dk.finish_material(n, out, e.outputs[0])
        self.crack_ob.data.materials.append(cm)

    def crack_verts(self, s, R=None, tr=None):
        """s = seconds since cracks started"""
        out = []
        for C, side, start, wmax, k, m in self.cracks:
            prog = np.clip((s - start) / 0.55, 0, 1)
            u = np.linspace(0, 1, m)
            grow = smoothstep(prog * 1.1 - 0.1, prog * 1.1, u)
            grow = 1 - grow  # 1 where the crack has arrived
            wd = wmax * grow * (0.6 + 0.4 * np.sin(u * 37) ** 2) * min(1.0, s / 0.3 + 0.2)
            a = C - side * wd[:, None]
            b = C + side * wd[:, None]
            out += [a, b]
        return np.concatenate(out)

    def xf(self, tau):
        """rigid transform of the slab tau seconds after it lets go"""
        if tau <= 0:
            return np.eye(3), self.pivot, np.zeros(3)
        ang = math.radians(min(48 * tau * tau + 6 * tau, 150))
        a = self.axis
        K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
        # tip forward = rotate so the top goes toward the sea
        R = np.eye(3) + math.sin(-ang) * K + (1 - math.cos(-ang)) * K @ K
        if (R @ np.array([0, 0, 1.0]))[:2] @ self.N0[:2] < 0:
            R = np.eye(3) + math.sin(ang) * K + (1 - math.cos(ang)) * K @ K
        drop = 0.5 * 9.81 * max(tau - 0.25, 0) ** 2
        tr = self.N0 * (1.2 * tau) + np.array([0, 0, -drop])
        return R, self.pivot, tr

    def update(self, tau):
        R, piv, tr = self.xf(tau)
        dk.set_verts(self.ob, (self.V0 - piv) @ R.T + piv + tr)
        return (R, piv, tr)


class Debris:
    def __init__(self, slab, mat, seed=33):
        rng = np.random.default_rng(seed)
        mb = dk.MeshBuilder()
        self.parts = []
        k = 0
        for i in range(90):
            x = rng.uniform(slab.x0, slab.x1)
            t = slab.crack_t(np.array([x]))[0] if i < 50 else rng.uniform(-0.4, 0.2)
            X, Y = land_xy(np.array([x]), np.array([t]))
            Z = ground_z(np.array([x]), np.array([t]))
            r = rng.uniform(0.02, 0.09) if i < 75 else rng.uniform(0.12, 0.3)
            V, F = dk.sphere((0, 0, 0), 1.0, 8, 5)
            V = V * (1 + 0.3 * fbm(V[:, 0] * 2 + i, V[:, 1] * 2 + V[:, 2], 2, i))[:, None] * r
            p0 = np.array([X[0], Y[0], Z[0] - rng.uniform(0, 0.4)])
            v0 = np.array([rng.normal(0, 0.8), rng.normal(0, 0.8), rng.uniform(-0.5, 1.5)])
            delay = rng.uniform(0.0, 0.5)
            spin = rng.normal(0, 6, 3)
            mb.add(V, F, (1, 1, 1, 1))
            self.parts.append((k, len(V), V.copy(), p0, v0, delay, spin))
            k += len(V)
        self.ob = mb.build("GEO_Debris")
        self.ob.data.materials.append(mat)
        self.slab = slab

    def update(self, tau):
        V = np.empty((self.ob.data.vertices.__len__(), 3))
        R, piv, tr = self.slab.xf(tau)
        for k, m, V0, p0, v0, delay, spin in self.parts:
            s = tau - delay
            if s <= 0:
                p = (p0 - piv) @ R.T + piv + tr
                V[k:k + m] = V0 + p
            else:
                R2, _, tr2 = self.slab.xf(delay)
                base = (p0 - piv) @ R2.T + piv + tr2
                p = base + v0 * s + np.array([0, 0, -4.9 * s * s])
                a = spin * s
                cx, sx = math.cos(a[0]), math.sin(a[0])
                cz, sz = math.cos(a[2]), math.sin(a[2])
                Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
                Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
                V[k:k + m] = V0 @ (Rz @ Rx).T + p
        dk.set_verts(self.ob, V)


# ====================================================================== shot 3: the endless wall
class FallWorld:
    gapL, gapR = -8.0, 26.0

    def __init__(self):
        self.mats = dict(rock=mat_rock("MAT_BasaltFall", wet_z=-9999, moss=True), sea=mat_water("MAT_SeaFall", shore=False))
        ys = axis([(-60, -15, 3.0), (-15, 70, 0.5), (70, 260, 3.0)])
        zs = axis([(-1500, -620, 6.0), (-620, -260, 1.0), (-260, 60, 0.5)])
        for side, x0, seed in (("L", self.gapL, 61), ("R", self.gapR, 62)):
            Y, Z = np.meshgrid(ys, zs, indexing="ij")
            d = rock_disp(Y, Z + 3000, seed, edges=col_edges(ys.min(), ys.max(), seed), lean=0.0, base_z=-1e9)
            sgn = 1 if side == "L" else -1
            X = x0 + sgn * (d + 0.006 * (Y + 60) ** 1.0 * 0 + 4.0 * np.clip((Y - 40) / 200, 0, 1))
            P = np.stack([X, Y, Z], -1)
            F = dk.grid_faces(len(ys), len(zs))
            if side == "R":
                F = F[:, ::-1]
            ob = dk.mesh_object("GEO_Wall" + side, P, F)
            ob.data.materials.append(self.mats["rock"])
        # sea far below, always the same distance away
        xs = axis([(-1500, -300, 30), (-300, 300, 3.0), (300, 1500, 30)])
        ys2 = axis([(-400, 0, 20), (0, 700, 3.0), (700, 3000, 40)])
        X, Y = np.meshgrid(xs, ys2, indexing="ij")
        sea = dk.mesh_object("GEO_SeaFall", np.stack([X, Y, np.zeros_like(X)], -1), dk.grid_faces(len(xs), len(ys2)))
        sea.data.materials.append(self.mats["sea"])
        md = sea.modifiers.new("Ocean", "OCEAN")
        md.geometry_mode = "DISPLACE"
        md.resolution = 10
        md.spatial_size = 200
        md.wave_scale = 2.5
        md.choppiness = 1.2
        md.wind_velocity = 28
        md.use_foam = True
        md.foam_layer_name = "foam"
        md.foam_coverage = 0.15
        self.ocean = md
        self.sea = sea
        # loose stones falling with us
        rng = np.random.default_rng(71)
        self.stones = []
        for i in range(16):
            V, F = dk.sphere((0, 0, 0), 1.0, 12, 8)
            r = rng.uniform(0.08, 0.5) if i < 13 else rng.uniform(0.6, 1.2)
            V = V * (1 + 0.3 * fbm(V[:, 0] * 1.7 + i, V[:, 1] * 1.7 + V[:, 2], 3, 200 + i))[:, None] * r
            ob = dk.mesh_object("GEO_Stone%02d" % i, V, F)
            ob.data.materials.append(self.mats["rock"])
            p0 = np.array([rng.uniform(-5, 9), rng.uniform(4, 30), rng.uniform(-35, 6)])
            vrel = np.array([rng.normal(0, 0.4), rng.normal(0, 0.6), rng.uniform(-4, 5)])
            spin = rng.normal(0, 1.5, 3)
            self.stones.append((ob, p0, vrel, spin))


# ====================================================================== shot 4/5: the beach and the wave
WAVE_CP = None


def wave_profile(curl, nprof=90):
    """breaking-wave cross-section in units of wave height: (y forward-away, z up); c in [0,1]"""
    cps = np.array([
        [-1.6, -0.02], [-0.6, 0.0], [-0.05, 0.05], [0.3, 0.3], [0.42, 0.62], [0.40 - 0.10 * curl, 0.88],
        [0.25 - 0.28 * curl, 1.0 + 0.02 * curl], [0.02 - 0.55 * curl, 0.97 - 0.05 * curl],
        [-0.12 - 0.70 * curl, 0.86 - 0.22 * curl], [-0.10 - 0.72 * curl, 0.80 - 0.30 * curl],  # lip tip
        [-0.02 - 0.62 * curl, 0.92 - 0.16 * curl], [0.12 - 0.42 * curl, 1.03 - 0.03 * curl],
        [0.35 - 0.15 * curl, 1.08], [0.75, 1.02], [1.4, 0.72], [2.4, 0.3], [3.6, 0.06], [5.0, 0.0]])
    # catmull-rom through the control points, then resample by arc length
    P = np.vstack([cps[0], cps, cps[-1]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for s in np.linspace(0, 1, 24, endpoint=False):
            s2, s3 = s * s, s * s * s
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s2 + (-p0 + 3 * p1 - 3 * p2 + p3) * s3))
    out.append(cps[-1])
    C = np.array(out)
    seg = np.linalg.norm(np.diff(C, axis=0), axis=1)
    L = np.concatenate([[0], np.cumsum(seg)])
    u = np.linspace(0, L[-1], nprof)
    y = np.interp(u, L, C[:, 0])
    z = np.interp(u, L, C[:, 1])
    return np.stack([y, z], -1), u / L[-1]


def sand_z(x, y):
    return -0.022 * (np.asarray(y) - 40) + 0.25 * fbm(np.asarray(x) / 30, np.asarray(y) / 30, 3, 301) + 0.03 * fbm(np.asarray(x) / 2, np.asarray(y) / 2, 2, 302)


class BeachWorld:
    def __init__(self):
        beach_fog = srgb("66787e")
        self.mats = dict(sea=mat_water("MAT_SeaBeach", base=(0.007, 0.016, 0.014), shore=False, foam_gain=1.2),
                         sand=self.mat_sand(), wave=self.mat_wave(beach_fog), people=mat_vcol(),
                         mist=self.mat_mist(beach_fog))
        self.build_sand()
        self.build_sea()
        self.build_wave()
        self.build_people()
        self.build_mist()

    def sand_z(self, x, y):
        return sand_z(x, y)

    def mat_sand(self):
        m, n, out = dk.new_material("MAT_Sand")
        obj = n.coords().outputs["Object"]
        sp = n.sepxyz(obj)
        a = n.noise(obj, 0.08, 5.0, 0.6)
        col = n.ramp(a.outputs["Fac"], [(0.3, (0.15, 0.15, 0.142)), (0.7, (0.21, 0.205, 0.19))])
        wet = n.maprange(sp.outputs["Y"], 30.0, 41.0, 0, 1, interp="SMOOTHSTEP")
        col = n.mix(n.math("MULTIPLY", wet, 0.75), col, (0.03, 0.033, 0.033))
        rough = n.maprange(wet, 0, 1, 0.92, 0.12)
        rip = n.new("ShaderNodeTexWave")
        rip.wave_type = "BANDS"
        n.link(obj, rip.inputs["Vector"])
        rip.inputs["Scale"].default_value = 1.6
        rip.inputs["Distortion"].default_value = 6.0
        rip.inputs["Detail"].default_value = 3.0
        fine = n.noise(obj, 8.0, 3.0, 0.5)
        h = n.math("ADD", n.math("MULTIPLY", rip.outputs["Fac"], 0.5), fine.outputs["Fac"])
        nrm = n.bump(h, n.maprange(wet, 0, 1, 0.35, 0.05), 0.03)
        p = dk.principled(n, col, rough, 0.5, nrm)
        dk.finish_material(n, out, p.outputs[0])
        return m

    def mat_wave(self, fogc):
        m, n, out = dk.new_material("MAT_Wave")
        obj = n.coords().outputs["Object"]
        hf = n.attr("hfrac").outputs["Fac"]
        fw = n.attr("foamw").outputs["Fac"]
        hfog = n.attr("hfog").outputs["Fac"]
        tval = n.new("ShaderNodeValue")
        tval.name = "TIME"
        streak = n.noise(n.vmul(obj, (0.25, 0.25, 0.018)), 1.0, 6.0, 0.62, 0.3, dims="4D", w=n.math("MULTIPLY", tval.outputs[0], 0.3))
        sfac = n.maprange(streak.outputs["Fac"], 0.5, 0.62, 0, 1)
        blot = n.noise(obj, 0.05, 5.0, 0.6, 0.0, dims="4D", w=tval.outputs[0])
        bfac = n.maprange(blot.outputs["Fac"], 0.35, 0.7, 0.2, 1.0)
        foam = n.math("MULTIPLY", n.math("MULTIPLY", sfac, bfac), fw, clamp=True)
        foam = n.math("MAXIMUM", foam, n.math("MULTIPLY", n.maprange(fw, 0.8, 1.0, 0, 1), bfac))
        deep = (0.004, 0.016, 0.012)
        thin = (0.018, 0.07, 0.05)
        col = n.mix(n.maprange(hf, 0.45, 0.85, 0, 1, interp="SMOOTHSTEP"), deep, thin)
        col = n.mix(foam, col, (0.5, 0.54, 0.54))
        rough = n.maprange(foam, 0, 1, 0.08, 0.6)
        rip = n.noise(obj, 0.35, 6.0, 0.6, 0.0, dims="4D", w=n.math("MULTIPLY", tval.outputs[0], 0.5))
        nrm = n.bump(rip.outputs["Fac"], 0.2, 1.0)
        nrm = n.bump(streak.outputs["Fac"], 0.5, 2.0, nrm)  # water sheeting down the face
        p = dk.principled(n, col, rough, 0.7, nrm)
        # light glowing through the thin water near the crest
        em = n.maprange(hf, 0.55, 0.9, 0, 1, interp="SMOOTHSTEP")
        p.inputs["Emission Color"].default_value = (0.012, 0.045, 0.032, 1)
        n.link(n.math("MULTIPLY", em, n.math("SUBTRACT", 1.0, foam)), p.inputs["Emission Strength"])
        dk.finish_material(n, out, p.outputs[0], extra_fog=hfog)
        return m

    def mat_mist(self, fogc):
        m, n, out = dk.new_material("MAT_Mist")
        obj = n.coords().outputs["Object"]
        tval = n.new("ShaderNodeValue")
        tval.name = "TIME"
        a = n.noise(n.vmul(obj, (0.012, 0.012, 0.03)), 1.0, 6.0, 0.6, 0.0, dims="4D", w=n.math("MULTIPLY", tval.outputs[0], 0.15))
        sp = n.sepxyz(n.coords().outputs["Generated"])
        vz = sp.outputs["Z"]
        edge = n.math("MULTIPLY", n.maprange(vz, 0.0, 0.35, 0, 1, interp="SMOOTHSTEP"), n.maprange(vz, 0.65, 1.0, 1, 0, interp="SMOOTHSTEP"))
        al = n.math("MULTIPLY", n.maprange(a.outputs["Fac"], 0.35, 0.7, 0, 0.85), edge)
        al = n.math("MULTIPLY", al, n.attr("mistop").outputs["Fac"])
        em = n.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (fogc[0] * 1.25, fogc[1] * 1.25, fogc[2] * 1.25, 1)
        tr = n.new("ShaderNodeBsdfTransparent")
        mx = n.new("ShaderNodeMixShader")
        n.link(al, mx.inputs[0])
        n.link(tr.outputs[0], mx.inputs[1])
        n.link(em.outputs[0], mx.inputs[2])
        out.inputs  # no fog on the mist itself
        n.link(mx.outputs[0], out.inputs["Surface"])
        m.blend_method = "BLEND"
        return m

    def build_sand(self):
        xs = axis([(-900, -60, 12), (-60, 60, 0.15), (60, 900, 12)])
        ys = axis([(-300, -8, 8), (-8, 48, 0.15), (48, 90, 2)])
        X, Y = np.meshgrid(xs, ys, indexing="ij")
        Z = self.sand_z(X, Y)
        ob = dk.mesh_object("GEO_Sand", np.stack([X, Y, Z], -1), dk.grid_faces(len(xs), len(ys)))
        ob.data.materials.append(self.mats["sand"])

    def build_sea(self):
        xs = axis([(-2500, -120, 20), (-120, 120, 1.0), (120, 2500, 20)])
        ys = axis([(36, 260, 1.0), (260, 900, 6.0), (900, 6000, 60)])
        X, Y = np.meshgrid(xs, ys, indexing="ij")
        ob = dk.mesh_object("GEO_SeaBeach", np.stack([X, Y, np.zeros_like(X)], -1), dk.grid_faces(len(xs), len(ys)))
        ob.data.materials.append(self.mats["sea"])
        md = ob.modifiers.new("Ocean", "OCEAN")
        md.geometry_mode = "DISPLACE"
        md.resolution = 11
        md.spatial_size = 90
        md.wave_scale = 0.7
        md.choppiness = 1.1
        md.wind_velocity = 18
        md.use_foam = True
        md.foam_layer_name = "foam"
        md.foam_coverage = 0.05
        self.ocean = md

    def build_wave(self):
        self.wx = axis([(-2600, -500, 25), (-500, 500, 2.5), (500, 2600, 25)])
        self.nprof = 110
        prof, u = wave_profile(0.3, self.nprof)
        X = np.repeat(self.wx[:, None], self.nprof, 1)
        V = np.zeros((len(self.wx), self.nprof, 3))
        F = dk.grid_faces(len(self.wx), self.nprof)
        ob = dk.mesh_object("GEO_Wave", V, F)
        self.u = u
        dk.add_float_attr(ob, "hfrac", np.zeros(V.shape[:2]))
        dk.add_float_attr(ob, "foamw", np.zeros(V.shape[:2]))
        dk.add_float_attr(ob, "hfog", np.zeros(V.shape[:2]))
        ob.data.materials.append(self.mats["wave"])
        self.wave = ob

    def wave_state(self, f):
        """wave height, distance and curl at global frame f"""
        t = (f - 276) / FPS  # 0 at the start of shot 4
        if t <= 5.5:
            k = t / 5.5
            Hw = 52 + 58 * k ** 1.1
            Y0 = 470 - 290 * k
            curl = 0.05 + 0.25 * k
        else:
            k = min((t - 5.5) / 1.0, 1.2)
            Hw = 110 + 8 * k
            Y0 = 180 - 190 * (k ** 1.1)
            curl = 0.3 + 0.75 * k
        return Hw, Y0, curl

    def update_wave(self, f):
        Hw, Y0, curl = self.wave_state(f)
        t = f / FPS
        nx = len(self.wx)
        x = self.wx
        var = 1 + 0.16 * fbm(x / 240, 0.3, 3, 401) + 0.05 * fbm(x / 45, 0.9, 2, 407) - 0.25 * smoothstep(700, 2600, np.abs(x))
        V = np.zeros((nx, self.nprof, 3))
        hf = np.zeros((nx, self.nprof))
        fw = np.zeros((nx, self.nprof))
        cl = np.clip(curl * (1 + 0.25 * fbm(x / 180, 1.7, 2, 402)), 0, 1.2)
        # profile varies along the wave front: compute a few and blend
        keys = np.linspace(cl.min(), cl.max() + 1e-6, 5)
        profs = [wave_profile(k, self.nprof)[0] for k in keys]
        idx = np.interp(cl, keys, np.arange(5))
        i0 = np.clip(np.floor(idx).astype(int), 0, 3)
        fr = (idx - i0)[:, None]
        PR = np.array(profs)
        prof = PR[i0] * (1 - fr[..., None]) + PR[i0 + 1] * fr[..., None]
        h = Hw * var
        y0 = Y0 + x * x / 9000 + 25 * fbm(x / 300, 2.2, 2, 403)
        V[..., 0] = x[:, None] + 1.5 * fbm(x[:, None] / 7, prof[..., 1] * 6 + t, 2, 404)
        V[..., 1] = y0[:, None] + prof[..., 0] * h[:, None]
        V[..., 2] = prof[..., 1] * h[:, None]
        # wobble of the face
        V[..., 1] += 1.2 * fbm(x[:, None] / 18 + t * 0.2, prof[..., 1] * 4 - t * 0.5, 3, 405) * (prof[..., 1] > 0.05)
        zr = prof[..., 1]
        hf = np.clip(zr, 0, 1.1)
        u = self.u[None, :].repeat(nx, 0)
        # foam: at the trough, on the crest and lip, and down the face
        lip = smoothstep(0.30, 0.42, u) * (1 - smoothstep(0.58, 0.68, u))
        fw = np.clip(0.9 * (zr < 0.06) + 1.0 * smoothstep(0.74, 0.93, zr) + lip * 1.0 + 0.55, 0, 1)
        dk.set_verts(self.wave, V.reshape(-1, 3))
        me = self.wave.data
        me.attributes["hfrac"].data.foreach_set("value", hf.ravel().astype(np.float32))
        me.attributes["foamw"].data.foreach_set("value", fw.ravel().astype(np.float32))
        near = float(np.clip((Y0 - 60) / 250, 0, 1))
        hfog = 0.85 * near * smoothstep(0.82, 1.12, zr) * (0.75 + 0.25 * fbm(x[:, None] / 60, zr * 3, 2, 406))
        me.attributes["hfog"].data.foreach_set("value", hfog.ravel().astype(np.float32))
        me.update()
        # mist sheets ride on the crest
        for k, ob in enumerate(self.mist):
            ob.location = (0, Y0 + 0.2 * Hw + k * 18, Hw * (0.82 + 0.08 * k))
            ob.scale = (1, 1, Hw / 60)
            ob.data.attributes["mistop"].data.foreach_set("value", np.full(4, (0.24 - 0.04 * k) * near, np.float32))
        return Hw, Y0, curl

    def build_mist(self):
        self.mist = []
        for k in range(4):
            V = np.array([[-2600, 0, 0], [2600, 0, 0], [2600, 0, 70], [-2600, 0, 70]], float)
            ob = dk.mesh_object("GEO_Mist%d" % k, V, np.array([[0, 1, 2, 3]]), smooth=False)
            dk.add_float_attr(ob, "mistop", np.full(4, 0.85 - 0.12 * k))
            ob.data.materials.append(self.mats["mist"])
            self.mist.append(ob)

    def build_people(self):
        rng = np.random.default_rng(404)
        coats = ["2b2f36", "3a3f44", "4a4f3c", "5a4636", "5b2f2f", "6b6e70", "8a7f6c", "33402f", "6a5a3a", "273246", "4d4d52", "7d6a5a", "3d3530", "565f66"]
        pants = ["2a3443", "1f2329", "3e4248", "39424f", "2c2a28", "4a4e55"]
        hairs = ["14110f", "2a1f18", "4a3a2a", "6b5a40", "8a8a88", "1c1814", "3a2e24"]
        skin = ["b08a72", "8f6a55", "c49a80", "6e4f3e", "a57f68"]
        mb = dk.MeshBuilder()
        n = 40
        xs = np.linspace(-34, 34, n) + rng.normal(0, 0.35, n)
        for i in range(n):
            child = rng.random() < 0.18
            hgt = rng.uniform(1.05, 1.35) if child else rng.uniform(1.58, 1.9)
            x = xs[i]
            y = 24 + rng.normal(0, 0.6) + 0.004 * x * x
            z0 = self.sand_z(np.array([x]), np.array([y]))[0] - 0.02
            o = np.array([x, y, z0])
            C = lambda h: tuple(c for c in srgb(h)) + (1.0,)
            ccol, pcol, hcol, scol = C(rng.choice(coats)), C(rng.choice(pants)), C(rng.choice(hairs)), C(rng.choice(skin))
            shoe = C("1a1a1a")
            h = hgt
            sw = rng.uniform(0.92, 1.12)
            for sx in (-1, 1):
                V, F = dk.capsule(o + [sx * 0.075 * h * sw, 0, 0.05 * h], o + [sx * 0.07 * h * sw, 0, 0.46 * h], 0.045 * h, 0.06 * h, 10, 3)
                mb.add(V, F, pcol)
                V, F = dk.capsule(o + [sx * 0.075 * h * sw, -0.02 * h, 0.025 * h], o + [sx * 0.075 * h * sw, 0.05 * h, 0.025 * h], 0.03 * h, 0.032 * h, 8, 3)
                mb.add(V, F, shoe)
            coat_len = rng.uniform(0.38, 0.52)
            V, F = dk.capsule(o + [0, 0, coat_len * h], o + [0, 0, 0.79 * h], 0.13 * h * sw, 0.135 * h * sw, 14, 4, sy=0.62)
            mb.add(V, F, ccol)
            for sx in (-1, 1):
                V, F = dk.capsule(o + [sx * 0.17 * h * sw, 0.005 * h, 0.78 * h], o + [sx * 0.19 * h * sw, 0.01 * h, 0.47 * h], 0.042 * h, 0.036 * h, 10, 3)
                mb.add(V, F, ccol)
                V, F = dk.sphere(o + [sx * 0.19 * h * sw, 0.01 * h, 0.44 * h], 0.032 * h, 8, 6)
                mb.add(V, F, scol)
            V, F = dk.capsule(o + [0, 0, 0.8 * h], o + [0, 0, 0.86 * h], 0.04 * h, 0.04 * h, 10, 2)
            mb.add(V, F, scol)
            V, F = dk.sphere(o + [0, 0, 0.925 * h], 0.068 * h, 14, 9, scale=(0.9, 1.0, 1.12))
            mb.add(V, F, scol)
            hair_kind = rng.random()
            V, F = dk.sphere(o + [0, 0.012 * h, 0.94 * h], 0.072 * h, 14, 9, scale=(0.94, 1.0, 1.05 if hair_kind < 0.6 else 1.25))
            V[:, 2] = np.maximum(V[:, 2], o[2] + 0.875 * h)  # hair only down to the nape
            mb.add(V, F, hcol)
        ob = mb.build("GEO_People")
        ob.data.materials.append(self.mats["people"])


# ====================================================================== shot 6: the bedroom
class Bedroom:
    def __init__(self):
        W, D, Hc = 3.6, 4.2, 2.55
        m_wall, n, out = dk.new_material("MAT_Wall")
        obj = n.coords().outputs["Object"]
        a = n.noise(obj, 3.0, 6.0, 0.6)
        nrm = n.bump(a.outputs["Fac"], 0.05, 0.01)
        p = dk.principled(n, (0.42, 0.43, 0.42), 0.9, 0.3, nrm)
        n.link(p.outputs[0], out.inputs["Surface"])
        # room box (normals inward)
        V = np.array([[-W / 2, -D / 2, 0], [W / 2, -D / 2, 0], [W / 2, D / 2, 0], [-W / 2, D / 2, 0],
                      [-W / 2, -D / 2, Hc], [W / 2, -D / 2, Hc], [W / 2, D / 2, Hc], [-W / 2, D / 2, Hc]])
        Fc = np.array([[4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [3, 0, 4, 7]])
        box = dk.mesh_object("GEO_Room", V, Fc, smooth=False)
        box.data.materials.append(m_wall)
        # right wall with a window hole: 4 pieces
        x = W / 2
        wy0, wy1, wz0, wz1 = -0.7, 0.9, 0.9, 2.15
        pieces = [(-D / 2, wy0, 0, Hc), (wy1, D / 2, 0, Hc), (wy0, wy1, 0, wz0), (wy0, wy1, wz1, Hc)]
        Vs, Fs = [], []
        for k, (y0, y1, z0, z1) in enumerate(pieces):
            Vs.append([[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]])
            Fs.append([4 * k + 0, 4 * k + 3, 4 * k + 2, 4 * k + 1])
        rw = dk.mesh_object("GEO_RoomR", np.array(Vs, float), np.array(Fs), smooth=False)
        rw.data.materials.append(m_wall)
        # cornice + ceiling lamp
        mb = dk.MeshBuilder()
        for (a0, a1) in (((-W / 2, -D / 2), (W / 2, -D / 2)), ((-W / 2, D / 2), (W / 2, D / 2)), ((-W / 2, -D / 2), (-W / 2, D / 2))):
            p0 = np.array([a0[0], a0[1], Hc - 0.05])
            p1 = np.array([a1[0], a1[1], Hc - 0.05])
            V, F = dk.capsule(p0, p1, 0.05, 0.05, 6, 2)
            mb.add(V, F, (0.5, 0.5, 0.48, 1))
        V, F = dk.sphere((0.15, 0.25, Hc - 0.06), 0.22, 24, 10, scale=(1, 1, 0.32))
        mb.add(V, F, (0.55, 0.56, 0.55, 1))
        V, F = dk.capsule((0.15, 0.25, Hc - 0.02), (0.15, 0.25, Hc), 0.08, 0.08, 16, 2)
        mb.add(V, F, (0.3, 0.3, 0.3, 1))
        dec = mb.build("GEO_RoomBits")
        dec.data.materials.append(mat_vcol("MAT_RoomBits", 0.5))
        # grey pre-dawn light from the window
        ld = bpy.data.lights.new("WIN", "AREA")
        ld.shape = "RECTANGLE"
        ld.size, ld.size_y = 1.6, 1.25
        ld.energy = 20
        ld.color = (0.55, 0.65, 0.78)
        ob = bpy.data.objects.new("WIN", ld)
        ob.location = (W / 2 + 0.3, 0.1, 1.55)
        ob.rotation_euler = (0, math.radians(90), 0)
        bpy.context.scene.collection.objects.link(ob)
        self.hc = Hc


# ====================================================================== shots
def cam_shot1(f):
    t = (f - 0) / FPS
    k1 = sstep(0.6, 2.9, t)
    k2 = sstep(2.9, 4.0, t)
    k = k1
    x, tt = 0.0, 2.6 - 1.4 * sstep(0.2, 3.0, t)
    X, Y = land_xy(np.array([x]), np.array([tt]))
    z = ground_z(np.array([x]), np.array([tt]))[0] + EYE
    pitch = -9 - 44 * k1 - 16 * k2
    yaw = 18 + 34 * k1 - 16 * k2
    sh = dk.shake(t, 1.0, 0.35, 5)
    breathe = 0.6 * math.sin(t * 2 * math.pi * 0.28)
    lean = 0.35 * k
    c, N = coast_frame(np.array([0.0]))
    loc = (X[0] + N[0, 0] * lean, Y[0] + N[0, 1] * lean, z + sh[2] * 0.02 - 0.12 * k)
    return loc, dk.look_rot(pitch + sh[0] * 1.2 + breathe * 0.5, yaw + sh[1] * 1.2, sh[2] * 1.0)


def cam_shot2(f):
    t = (f - 96) / FPS
    tt0 = 1.75
    X, Y = land_xy(np.array([0.0]), np.array([tt0]))
    z0 = ground_z(np.array([0.0]), np.array([tt0]))[0] + EYE
    c, N = coast_frame(np.array([0.0]))
    brk = 1.05  # the ground lets go
    s = max(t - brk, 0)
    fwd = 2.6 * sstep(0, 0.75, s) + 3.0 * s
    down = 0.9 * sstep(0, 0.4, s) + 0.5 * 9.81 * max(s - 0.35, 0) ** 2
    sh = dk.shake(t * 3, 1.0, 1.0, 9) * (0.15 + 2.6 * sstep(-0.05, 0.1, s) * (1 - 0.6 * sstep(0.4, 1.4, s)))
    pre = 0.2 * dk.shake(t, 1.0, 0.5, 4)
    loc = (X[0] + N[0, 0] * fwd, Y[0] + N[0, 1] * fwd, z0 - down)
    pitch = -52 - 4 * sstep(0.2, 1.0, t) - 30 * sstep(0, 0.55, s) + sh[0] * 3 + pre[0]
    yaw = 12 + sh[1] * 3 + pre[1] + 6 * sstep(0, 1.0, s)
    roll = sh[2] * 4 + 14 * sstep(0.1, 1.2, s)
    return loc, dk.look_rot(pitch, yaw, roll)


def fall_z(t):
    return -(16 * t + 0.5 * 7.0 * t * t)


def cam_shot3(f):
    t = (f - 156) / FPS
    z = fall_z(t)
    sh = dk.shake(t * 4, 1.0, 1.0, 13)
    x = -1.5 + 1.2 * math.sin(t * 0.7)
    y = 2.0 + 1.0 * t
    pitch = -58 + 8 * math.sin(t * 0.9) + sh[0] * 1.8
    yaw = 6 * math.sin(t * 0.5) + sh[1] * 1.5
    roll = -18 + 9.0 * t + sh[2] * 2.5
    return (x, y, z), dk.look_rot(pitch, yaw, roll)


def cam_beach(f, wave_hw=None):
    t = (f - 276) / FPS
    z0 = float(sand_z(np.array([0.0]), np.array([0.0]))[0]) + EYE
    sh = dk.shake(t, 1.0, 0.4, 17)
    if f <= 407:
        k = sstep(0.3, 5.5, t)
        pitch = -6 + 22 * k
    else:
        s = (f - 408) / FPS
        pitch = 16 + 56 * sstep(0, 1.0, s)
    sh2 = dk.shake(t * 3, 1.0, 1.0, 19) * (0.0 if f <= 407 else sstep(0, 0.6, (f - 408) / FPS))
    loc = (0.0, 0.0, z0 + sh[2] * 0.01)
    return loc, dk.look_rot(pitch + sh[0] * 0.8 + sh2[0] * 3, sh[1] * 0.8 + sh2[1] * 3, sh[2] * 0.6 + sh2[2] * 3)


def cam_room(f):
    t = (f - 438) / FPS
    jolt = math.exp(-t * 5.0)
    sh = dk.shake(t * 6, 1.0, 1.0, 23) * jolt * 6
    br = math.sin(t * 2 * math.pi * 1.35)
    hb = math.sin(t * 2 * math.pi * 2.2) ** 8
    loc = (-0.05 + 0.01 * br, -0.15, 0.62 + 0.012 * br + 0.004 * hb)
    pitch = 88 + 0.8 * br + sh[0] + 0.25 * hb
    yaw = -15 + sh[1]
    roll = 8 + sh[2] + 0.4 * br
    return loc, dk.look_rot(pitch, yaw, roll)


# ====================================================================== run
def render_frames(sc, frames, out, per_frame):
    os.makedirs(out, exist_ok=True)
    for f in frames:
        sc.frame_set(f)
        per_frame(f)
        sc.render.filepath = os.path.join(out, "f_%04d.png" % f)
        bpy.ops.render.render(write_still=True)
        print("FRAME", f, flush=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", type=int, required=True)
    ap.add_argument("--out", default="render/frames")
    ap.add_argument("--res", type=int, default=960)
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--frames", default=None)
    ap.add_argument("--step", type=int, default=1)
    ap.add_argument("--blend", default=None, help="also save the .blend here")
    ap.add_argument("--cam", default=None, help="debug view: x,y,z,pitch,yaw,roll")
    ap.add_argument("--ids", action="store_true", help="debug: flat colour per object")
    args = ap.parse_args(argv)
    a, b = SHOTS[args.shot]
    if args.frames:
        a2, b2 = [int(v) for v in args.frames.split(":")]
        a, b = max(a, a2), min(b, b2)
    frames = list(range(a, b + 1, args.step))
    shot = args.shot

    if shot in (1, 2):
        sc = reset_scene(args, motion_blur=(shot == 2))
        dk.FOG = dk.Fog(srgb("8494a0"), dist=2200.0, maxf=0.96)
        make_sky(srgb("55656c"), srgb("8a9ba1"), cloud=0.72, strength=1.0)
        make_sun((22, 150), 2.2, angle=12)
        slab = Slab() if shot == 2 else None
        world = CliffWorld(shot, slab)
        cam = make_camera(24)
        if slab is not None:
            slab.build(world.mats)
            debris = Debris(slab, world.mats["rock"])
        grass = Grass(world.mats["grass"], 0.0, 1.8 if shot == 1 else 1.6, slab=slab)
        camfn = cam_shot1 if shot == 1 else cam_shot2
        dk.key_camera(cam, range(SHOTS[shot][0] - 1, SHOTS[shot][1] + 2), camfn)

        def pf(f):
            t = f / FPS
            world.update(t)
            xf = None
            if slab is not None:
                s = (f - 96) / FPS
                tau = s - 1.0
                xf = slab.update(tau)
                dk.set_verts(slab.crack_ob, slab.crack_verts(max(s - 0.15, 0)))
                debris.update(tau)
            grass.update(t, xf)

    elif shot == 3:
        # the fall is all motion blur: 3/4 resolution and fewer samples cost nothing visible and halve the time
        args.res = min(args.res, 720)
        args.samples = min(args.samples, 8)
        sc = reset_scene(args, motion_blur=True)
        dk.FOG = dk.Fog(srgb("6d7d82"), dist=1100.0, maxf=0.95)
        make_sky(srgb("55666c"), srgb("7f9095"), cloud=0.7, strength=1.5)
        make_sun((62, 200), 2.5, angle=15)
        sc.view_settings.exposure = 1.2
        sc.render.motion_blur_shutter = 0.3
        world = FallWorld()
        cam = make_camera(24)
        fr = range(SHOTS[3][0] - 1, SHOTS[3][1] + 2)
        dk.key_camera(cam, fr, cam_shot3)
        dk.key_object(world.sea, fr, lambda f: ((0, 0, fall_z((f - 156) / FPS) - 520), (0, 0, 0)))
        for ob, p0, vrel, spin in world.stones:
            def sfn(f, p0=p0, vrel=vrel, spin=spin):
                t = (f - 156) / FPS
                cl, _ = cam_shot3(f)
                p = np.array(cl) + p0 + vrel * t
                return tuple(p), tuple(spin * t)
            dk.key_object(ob, fr, sfn)

        def pf(f):
            t = f / FPS
            world.ocean.time = 1.0 + t
            set_time_nodes(t)

    elif shot in (4, 5):
        sc = reset_scene(args, motion_blur=False)
        dk.FOG = dk.Fog(srgb("66787e"), dist=2400.0, maxf=0.85)
        sc.view_settings.exposure = 0.5
        make_sky(srgb("2e3d44"), srgb("5b6c73"), cloud=0.6, strength=1.0)
        sun = make_sun((30, 200), 0.5)
        world = BeachWorld()
        cam = make_camera(24)
        dk.key_camera(cam, range(SHOTS[shot][0] - 1, SHOTS[shot][1] + 2), cam_beach)
        wbg = bpy.context.scene.world.node_tree.nodes["Background"]

        def pf(f):
            t = f / FPS
            Hw, Y0, curl = world.update_wave(f)
            world.ocean.time = 1.0 + t
            set_time_nodes(t)
            # the wave blots out the sky: less light as it grows and comes close
            dark = min(1.0, (Hw / 110) * (260 / max(Y0, 60)) ** 0.5)
            wbg.inputs["Strength"].default_value = 1.0 - 0.45 * dark
            sun.data.energy = 0.5 * (1 - 0.7 * dark)

    elif shot == 6:
        sc = reset_scene(args, motion_blur=False)
        dk.FOG = None
        w = bpy.data.worlds.new("NIGHT")
        w.use_nodes = True
        w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.01, 0.012, 0.014, 1)
        w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.2
        sc.world = w
        Bedroom()
        cam = make_camera(20)
        dk.key_camera(cam, range(SHOTS[6][0] - 1, SHOTS[6][1] + 2), cam_room)
        sc.view_settings.exposure = -0.4

        def pf(f):
            pass
    else:
        raise SystemExit("unknown shot")

    if args.cam:
        v = [float(q) for q in args.cam.split(",")]
        cam = sc.camera
        cam.animation_data_clear()
        cam.location = v[:3]
        cam.rotation_euler = dk.look_rot(v[3], v[4], v[5])
        cam.data.clip_end = 50000
    if args.ids:
        pal = [(1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (1, 0, 1), (0, 1, 1), (1, .5, 0), (.5, 0, 1), (1, 1, 1)]
        k = 0
        for ob in sc.objects:
            if ob.type == "MESH":
                m = bpy.data.materials.new("ID_" + ob.name)
                m.diffuse_color = (*pal[k % len(pal)], 1)
                m.use_nodes = True
                m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*pal[k % len(pal)], 1)
                print("ID", ob.name, pal[k % len(pal)])
                for i in range(len(ob.material_slots)):
                    ob.material_slots[i].material = m
                k += 1
    if args.blend:
        pf(frames[0])
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.blend))
    render_frames(sc, frames, args.out, pf)


if __name__ == "__main__":
    main()
