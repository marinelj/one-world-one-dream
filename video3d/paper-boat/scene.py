"""The paper boat dream: builds the whole world in Blender from code and renders it as one unbroken shot.

  python scene.py --tex <folder> --out <folder> [--frames 0:984] [--step 1] [--res 1280] [--samples 32] [--blend f.blend]

Needs `pip install bpy` (Blender 5.3 as a Python module). Frames are written as linear half-float EXR; finish.py turns
them into the film. Two worlds are built 1000 m apart: the night (house and sea) and the morning. The doorway is a Ray
Portal, so the morning is really seen, reflected and felt as light through the open door.
"""
import argparse
import math
import os
import random
import sys
import time
import numpy as np
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import story as S

ap = argparse.ArgumentParser()
ap.add_argument("--tex", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--frames", default=f"0:{S.FRAMES}")
ap.add_argument("--list", default="")
ap.add_argument("--step", type=int, default=1)
ap.add_argument("--res", type=int, default=1280)
ap.add_argument("--samples", type=int, default=32)
ap.add_argument("--seed", type=int, default=0)
ap.add_argument("--bounces", type=int, default=2)
ap.add_argument("--threads", type=int, default=0)
ap.add_argument("--blend", default="")
A = ap.parse_args()

bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
rnd = random.Random(5)
FPS = S.FPS
SHIFT = S.B_SHIFT


# =========================================================================================== small tools
class Nodes:
    """short way to write shader nodes: n('ShaderNodeMath', op='ADD', i={0: a, 1: b})"""

    def __init__(self, tree):
        self.t = tree
        tree.nodes.clear()

    def __call__(self, kind, i=None, out=0, **props):
        nd = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(nd, k, v)
        for k, v in (i or {}).items():
            sock = nd.inputs[k]
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, sock)
            else:
                sock.default_value = v
        nd_out = nd.outputs
        return nd_out[out] if out is not None else nd

    def m(self, op, a, b=0.0, c=0.0, clamp=False):
        return self("ShaderNodeMath", {0: a, 1: b, 2: c}, operation=op, use_clamp=clamp)

    def mix(self, f, a, b):
        return self("ShaderNodeMix", {0: f, 6: a, 7: b}, out=2, data_type="RGBA")

    def shade(self, f, a, b):
        return self("ShaderNodeMixShader", {0: f, 1: a, 2: b})

    def smooth(self, x, a, b, lo=0.0, hi=1.0):
        return self("ShaderNodeMapRange", {0: x, 1: a, 2: b, 3: lo, 4: hi}, interpolation_type="SMOOTHSTEP")

    def surface(self, s):
        self("ShaderNodeOutputMaterial", {0: s}, out=None)


def material(name):
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    mt.cycles.emission_sampling = "NONE"
    return mt, Nodes(mt.node_tree)


def pbr(name, col, rough=0.5, metal=0.0, bump=0.0, bump_scale=60.0, vary=0.0, sheen=0.0, coat=0.0):
    mt, n = material(name)
    c = (*col, 1)
    i = {"Roughness": rough, "Metallic": metal, "Sheen Weight": sheen, "Coat Weight": coat}
    if bump or vary:
        co = n("ShaderNodeTexCoord", out=3)
        nz = n("ShaderNodeTexNoise", {"Vector": co, "Scale": bump_scale, "Detail": 4.0})
        if vary:
            c = n.mix(n.smooth(nz, .3, .7), (*[x * (1 - vary) for x in col], 1), (*[min(x * (1 + vary), 1) for x in col], 1))
        if bump:
            i["Normal"] = n("ShaderNodeBump", {"Strength": bump, "Distance": 0.004, "Height": nz})
    i["Base Color"] = c
    n.surface(n("ShaderNodeBsdfPrincipled", i))
    return mt


def image(path):
    im = bpy.data.images.load(path, check_existing=True)
    return im


def float_image(name, npy):
    a = np.load(npy).astype(np.float32)[::-1]
    h, w = a.shape[:2]
    if a.shape[2] == 3:
        a = np.concatenate([a, np.ones((h, w, 1), np.float32)], -1)
    im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    im.colorspace_settings.name = "Linear Rec.709"
    im.alpha_mode = "CHANNEL_PACKED"
    im.pixels.foreach_set(np.ascontiguousarray(a).ravel())
    im.update()
    return im


def obj(name, verts, faces, mat=None, smooth=False, uv=None, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    if uv is not None:
        l = me.uv_layers.new()
        l.data.foreach_set("uv", np.asarray(uv, np.float32).ravel())
    me.polygons.foreach_set("use_smooth", np.full(len(me.polygons), smooth, bool))
    me.update()
    ob = bpy.data.objects.new(name, me)
    SC.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    ob.location, ob.rotation_euler, ob.parent = loc, rot, parent
    return ob


def empty(name, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    SC.collection.objects.link(e)
    e.location, e.rotation_euler, e.parent = loc, rot, parent
    return e


BOXF = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def box(name, c, size, mat, bevel=0.0, seg=2, parent=None, rot=(0, 0, 0)):
    x, y, z = [s / 2 for s in size]
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    ob = obj(name, v, BOXF, mat, parent=parent, loc=c, rot=rot)
    if bevel:
        b = ob.modifiers.new("b", "BEVEL")
        b.width, b.segments, b.limit_method = min(bevel, min(size) * .49), seg, "NONE"
        if seg > 2:
            ob.data.polygons.foreach_set("use_smooth", np.ones(6, bool))
    return ob


def lathe(name, prof, mat, n=28, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True, twist=None):
    """turns a profile [(radius, height), ...] around z"""
    V, F = [], []
    for k, (r, z) in enumerate(prof):
        for j in range(n):
            a = 2 * math.pi * j / n
            V.append((r * math.cos(a), r * math.sin(a), z))
    for k in range(len(prof) - 1):
        for j in range(n):
            a, b = k * n + j, k * n + (j + 1) % n
            F.append((a, b, b + n, a + n))
    ob = obj(name, V, F, mat, smooth, parent=parent, loc=loc, rot=rot)
    if smooth:
        md = ob.modifiers.new("e", "EDGE_SPLIT")
        md.split_angle = math.radians(38)
    return ob


def tube(name, pts, r, mat, parent=None, loc=(0, 0, 0)):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = "3D", r, 3, 10
    sp = cu.splines.new("NURBS" if len(pts) > 2 else "POLY")
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*q, 1)
    if len(pts) > 2:
        sp.use_endpoint_u, sp.order_u = True, 3
    ob = bpy.data.objects.new(name, cu)
    SC.collection.objects.link(ob)
    cu.materials.append(mat)
    ob.parent, ob.location = parent, loc
    return ob


def cushion(name, c, size, mat, puff=.35, parent=None, rot=(0, 0, 0)):
    ob = box(name, c, size, mat, parent=parent, rot=rot)
    b = ob.modifiers.new("b", "BEVEL")
    b.width, b.segments, b.limit_method = min(size) * puff, 4, "NONE"
    s = ob.modifiers.new("s", "SUBSURF")
    s.levels = s.render_levels = 1
    ob.data.polygons.foreach_set("use_smooth", np.ones(6, bool))
    return ob


def fr(t):
    return t * FPS


def key(ob, path, t, v, index=-1):
    if index >= 0:
        getattr(ob, path)[index] = v
    else:
        setattr(ob, path, v)
    ob.keyframe_insert(path, index=index, frame=fr(t))


def fcurves(ob):
    ad = ob.animation_data
    if not ad or not ad.action:
        return []
    out = []
    for la in ad.action.layers:
        for st in la.strips:
            for cb in st.channelbags:
                out += list(cb.fcurves)
    return out


def bake(ob, path, frames, vals):
    """one linear key per frame, set in one go"""
    vals = np.asarray(vals, np.float32)
    if vals.ndim == 1:
        vals = vals[:, None]
    for i in range(vals.shape[1]):
        ob.keyframe_insert(path, index=i if vals.shape[1] > 1 else -1, frame=0)
        fc = [f for f in fcurves(ob) if f.data_path == path and f.array_index == i][0]
        fc.keyframe_points.clear()
        fc.keyframe_points.add(len(frames))
        co = np.stack([np.asarray(frames, np.float32), vals[:, i]], -1)
        fc.keyframe_points.foreach_set("co", co.ravel())
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"
        fc.update()


ALL = np.arange(-1, S.FRAMES + 2)
TT = ALL / FPS

# =========================================================================================== shared materials
WARM = (1.0, .56, .24)
brass = pbr("brass", (.62, .40, .17), .28, 1.0, .10, 30)
dark_wood = pbr("dark wood", (.085, .042, .022), .38, 0, .25, 9, .35, coat=.25)
cream = pbr("cream paint", (.62, .58, .47), .42)
old_blue = pbr("old blue paint", (.31, .44, .48), .40)
plaster = pbr("plaster", (.55, .53, .48), .9)
glass_dark = pbr("picture glass", (.02, .02, .02), .05)
red_paint = pbr("red paint", (.21, .040, .034), .42, 0, .20, 55, .07, coat=.1)
velvet = pbr("velvet", (.33, .105, .040), .85, 0, .3, 160, .15, sheen=.8)
wool = pbr("wool", (.60, .52, .40), .95, 0, .8, 220, .2, sheen=.5)
porcelain = pbr("porcelain", (.75, .75, .78), .12)


def wall_material():
    mt, n = material("wallpaper")
    uv = n("ShaderNodeUVMap")
    tx = n("ShaderNodeTexImage", {0: uv}, image=image(f"{A.tex}/wallpaper.jpg"))
    tx = n("ShaderNodeBrightContrast", {0: tx, 1: .045, 2: .10})
    co = n("ShaderNodeTexCoord", out=3)
    z = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeNewGeometry", out=0)}, out=2)
    nz = n("ShaderNodeTexNoise", {"Vector": co, "Scale": 2.6, "Detail": 5.0})
    damp = n.smooth(n.m("ADD", z, n.m("MULTIPLY", nz, -.5)), .95, .62)                     # the paper is darker where it drinks water
    col = n.mix(n.m("MULTIPLY", damp, .45), tx, (.035, .05, .045, 1))
    n.surface(n("ShaderNodeBsdfPrincipled", {"Base Color": col, "Roughness": .72, "Sheen Weight": .15}))
    return mt


wallpaper = wall_material()


def shade_material(name, col=(1.0, .74, .42), power=5.0):
    """lamp shade: cloth that glows when object colour R is 1"""
    mt, n = material(name)
    lit = n("ShaderNodeSeparateColor", {0: n("ShaderNodeObjectInfo", out=1)})
    co = n("ShaderNodeTexCoord", out=3)
    z = n("ShaderNodeSeparateXYZ", {0: co}, out=2)
    weave = n("ShaderNodeTexNoise", {"Vector": co, "Scale": 260.0, "Detail": 2.0})
    hot = n.smooth(z, 0.30, -0.02, .30, 1.0)
    e = n.m("MULTIPLY", n.m("MULTIPLY", lit, power), n.m("MULTIPLY", hot, n.m("ADD", .75, n.m("MULTIPLY", weave, .5))))
    lw = n("ShaderNodeLayerWeight", {0: .35}, out=1)
    e = n.m("MULTIPLY", e, n.m("SUBTRACT", 1.15, n.m("MULTIPLY", lw, .55)))
    em = n("ShaderNodeEmission", {"Color": (*WARM[:1], .60, .26, 1), "Strength": e})
    df = n("ShaderNodeBsdfDiffuse", {"Color": (*[c * .62 for c in col], 1)})
    n.surface(n("ShaderNodeAddShader", {0: df, 1: em}))
    return mt


shade = shade_material("lamp shade")

LAMP_OBJ = []


def lamp_light(i, loc, energy, parent=None, radius=.035, objs=(), color=WARM, glow=None):
    """a bulb which goes on at the lamp's second, with the small flicker of an old lamp"""
    L = bpy.data.lights.new(f"bulb {i}", "POINT")
    L.color, L.shadow_soft_size, L.use_shadow = color, radius, True
    ob = bpy.data.objects.new(L.name, L)
    SC.collection.objects.link(ob)
    ob.location, ob.parent = loc, parent
    ob.visible_camera = ob.visible_glossy = False
    t = S.lamp_time(i)
    steps = [(0, 0), (t, 0), (t + .09, .65), (t + .16, .25), (t + .50, 1.12), (t + 1.1, 1.0)]
    vals = np.interp(TT, [s[0] for s in steps], [s[1] for s in steps])
    vals *= 1 + .02 * np.sin(TT * 21 + i) * np.sin(TT * 6.3 + 2 * i)
    bake(L, "energy", ALL, vals * energy)
    if glow:                                                       # what the cloth of the shade lets through, all around the lamp
        G = bpy.data.lights.new(f"glow {i}", "POINT")
        G.color, G.shadow_soft_size = (1.0, .60, .28), .13
        go = bpy.data.objects.new(G.name, G)
        SC.collection.objects.link(go)
        go.location, go.parent = glow[:3], parent
        go.visible_camera = go.visible_glossy = False
        bake(G, "energy", ALL, vals * glow[3])
    for o in objs:
        bake(o, "color", ALL, np.stack([vals, vals * 0, vals * 0, vals * 0 + 1], -1))
    return ob


# =========================================================================================== water
def ripple_height(n, pos, boat_ob, amount=1.0, t_val=None):
    """slow swell, small ripples, rings and a wake around the boat"""
    a = n("ShaderNodeTexNoise", {"Vector": pos, "W": t_val, "Scale": .55, "Detail": 2.0}, noise_dimensions="4D")
    b = n("ShaderNodeTexNoise", {"Vector": pos, "W": n.m("MULTIPLY", t_val, 1.7), "Scale": 3.1, "Detail": 2.5}, noise_dimensions="4D")
    h = n.m("ADD", n.m("MULTIPLY", a, .040 * amount), n.m("MULTIPLY", b, .0075 * amount))
    tc = n("ShaderNodeTexCoord", out=3, object=boat_ob)
    sp = n("ShaderNodeSeparateXYZ", {0: tc}, out=None)
    x, y = sp.outputs[0], sp.outputs[1]
    r = n.m("SQRT", n.m("ADD", n.m("MULTIPLY", x, x), n.m("MULTIPLY", y, y)))
    ring = n.m("MULTIPLY", n.m("SINE", n.m("SUBTRACT", n.m("MULTIPLY", r, 34.0), n.m("MULTIPLY", t_val, 26.0))),
               n.m("EXPONENT", n.m("MULTIPLY", r, -3.0)))
    back = n.m("MAXIMUM", n.m("MULTIPLY", y, -1.0), 0.0)
    arm = n.m("SUBTRACT", n.m("ABSOLUTE", x), n.m("ADD", n.m("MULTIPLY", back, .30), .05))
    wake = n.m("MULTIPLY", n.m("SINE", n.m("ADD", n.m("MULTIPLY", arm, 46.0), n.m("MULTIPLY", back, 9.0))),
               n.m("EXPONENT", n.m("ADD", n.m("MULTIPLY", n.m("MULTIPLY", arm, arm), -90.0), n.m("MULTIPLY", back, -.75))))
    wake = n.m("MULTIPLY", wake, n.smooth(back, 0.0, .25))
    return n.m("ADD", h, n.m("ADD", n.m("MULTIPLY", ring, .0016), n.m("MULTIPLY", wake, .0030)))


def water(name, boat_ob, hall):
    mt, n = material(name)
    pos = n("ShaderNodeNewGeometry", out=0)
    tv = n("ShaderNodeValue")
    fc = tv.node.outputs[0].driver_add("default_value")
    fc.driver.expression = f"frame/{FPS}*0.22"
    dist = n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord", out=3, object=EYE if hall else EYE_B)}, out=1, operation="LENGTH")
    bump_s = n("ShaderNodeMapRange", {0: dist, 1: 2.0, 2: 60.0, 3: .85, 4: .10}, interpolation_type="SMOOTHERSTEP")
    nor = n("ShaderNodeBump", {"Strength": bump_s, "Distance": 1.0, "Height": ripple_height(n, pos, boat_ob, 1.0 if hall else 1.25, tv)})
    deep = (.0016, .0050, .0095, 1) if hall else (.05, .075, .11, 1)
    base = deep
    if hall:
        y = n("ShaderNodeSeparateXYZ", {0: pos}, out=1)
        mp = n("ShaderNodeMapping", {0: pos, "Scale": (1 / .96, 1 / 1.92, 1)})
        bend = n("ShaderNodeVectorMath", {0: mp, 1: n("ShaderNodeVectorMath", {0: nor, "Scale": .05}, operation="SCALE")}, operation="ADD")
        bd = n("ShaderNodeTexImage", {0: bend}, image=image(f"{A.tex}/boards.jpg"))
        wet = n.mix(.35, n.mix(1.0, bd, bd), (.010, .022, .022, 1))
        base = n.mix(n.smooth(y, S.HALL_END - 1.5, S.HALL_END + 5.0), wet, deep)            # the floor sinks away into deep sea
    df = n("ShaderNodeBsdfDiffuse", {"Color": base})
    fres = n("ShaderNodeFresnel", {"IOR": 1.36, "Normal": nor})
    gl = n("ShaderNodeBsdfAnisotropic", {"Color": (.93, .96, 1, 1), "Roughness": .035, "Normal": nor})
    n.surface(n.shade(n.m("ADD", n.m("MULTIPLY", fres, .96), .03), df, gl))
    return mt


# =========================================================================================== the boat
def paper(name, core=0.0):
    """school paper with blue lines; light shines through it"""
    mt, n = material(name)
    co = n("ShaderNodeTexCoord", out=3)
    s = n("ShaderNodeSeparateXYZ", {0: co}, out=None)
    k = n.m("PINGPONG", n.m("ADD", n.m("MULTIPLY", s.outputs[2], 1.0), n.m("MULTIPLY", s.outputs[1], .35)), .0085)
    line = n.smooth(k, .0009, .0004)
    fib = n("ShaderNodeTexNoise", {"Vector": co, "Scale": 90.0, "Detail": 5.0})
    crease = n("ShaderNodeTexNoise", {"Vector": co, "Scale": 14.0, "Detail": 3.0})
    c = n.mix(n.m("MULTIPLY", line, .55), (.86, .82, .73, 1), (.22, .33, .55, 1))
    c = n.mix(n.m("MULTIPLY", n.smooth(fib, .35, .75), .22), c, (.60, .52, .42, 1))
    nor = n("ShaderNodeBump", {"Strength": .5, "Distance": .003, "Height": n.m("ADD", crease, n.m("MULTIPLY", fib, .15))})
    d = n("ShaderNodeBsdfDiffuse", {"Color": c, "Normal": nor})
    tr = n("ShaderNodeBsdfTranslucent", {"Color": n.mix(.35, c, (1, .62, .30, 1)), "Normal": nor})
    sh = n.shade(.45, d, tr)
    if core:
        z = s.outputs[2]
        r = n("ShaderNodeVectorMath", {0: co, 1: (0, 0, .07)}, out=1, operation="DISTANCE")
        g = n.m("MULTIPLY", n.m("EXPONENT", n.m("MULTIPLY", r, -9.0)), core)
        sh = n("ShaderNodeAddShader", {0: sh, 1: n("ShaderNodeEmission", {"Color": (1, .50, .17, 1), "Strength": g})})
    n.surface(sh)
    return mt


def boat_mesh(L=.46):
    """the classic folded boat: two leaning sides, two sharp ends, one peak in the middle"""
    k = L / 1.1
    bow, rim, keel, bot, peak = (.55, 0, .30), (0, .215, .235), (.31, 0, .0), (0, .12, .0), (0, 0, .47)
    P = {}
    V = []

    def v(p, tag=None):
        V.append((p[1] * k, p[0] * k, p[2] * k))              # the bow points to +y
        return len(V) - 1
    F = []
    for sg in (1, -1):
        for e in (1, -1):
            b, r, q, o = v((e * bow[0], 0, bow[2])), v((0, sg * rim[1], rim[2])), v((e * keel[0], 0, 0)), v((0, sg * bot[1], 0))
            m = v((e * .28, sg * .155, .262))
            F += [(b, m, q), (m, r, o, q)]
    # bottom
    F.append((v((keel[0], 0, 0)), v((0, bot[1], 0)), v((-keel[0], 0, 0)), v((0, -bot[1], 0))))
    # the peak: a tent of two sheets, open at the bottom
    for sg in (1, -1):
        F.append((v((.30, sg * .012, .08)), v((0, sg * .010, peak[2])), v((-.30, sg * .012, .08))))
        F.append((v((.27, sg * .10, .19)), v((0, sg * .015, .40)), v((-.27, sg * .10, .19)), v((0, sg * .17, .10))))
    return V, F


paper_hero = paper("boat paper", core=.95)
flame, _n = material("flame")
_n.surface(_n("ShaderNodeEmission", {"Color": (1, .62, .25, 1), "Strength": 26.0}))


def make_boat(name, shift):
    e = empty(name)
    V, F = boat_mesh()
    ob = obj(name + " paper", V, F, paper_hero, parent=e)
    so = ob.modifiers.new("s", "SOLIDIFY")
    so.thickness = .0012
    for y in (.052, ):
        lathe(name + " candle", [(0, 0), (.013, 0), (.013, .022), (0, .022)], cream, 14, e, (0, y, .012))
        lathe(name + " flame", [(0, 0), (.0045, .005), (.0058, .012), (.003, .024), (0, .034)], flame, 10, e, (0, y, .037))
    L = bpy.data.lights.new(name + " light", "POINT")
    L.color, L.shadow_soft_size = (1, .52, .20), .022
    lo = bpy.data.objects.new(L.name, L)
    SC.collection.objects.link(lo)
    lo.parent, lo.location = e, (0, .045, .105)
    lo.visible_camera = lo.visible_glossy = False
    # a second, soft light above the boat: the glow on walls and water that the thin paper lets through
    L2 = bpy.data.lights.new(name + " glow", "POINT")
    L2.color, L2.shadow_soft_size = (1, .55, .23), .10
    l2 = bpy.data.objects.new(L2.name, L2)
    SC.collection.objects.link(l2)
    l2.parent, l2.location = e, (0, 0, .30)
    l2.visible_camera = l2.visible_glossy = False
    fl = 1 + .07 * np.sin(TT * 17) * np.sin(TT * 5.1 + 1) + .05 * np.sin(TT * 9.7 + 2)
    dim = np.interp(TT, [0, S.T_CROSS - 1, S.T_CROSS + 2, 60], [1, 1, .55, .55])
    bake(L, "energy", ALL, .80 * fl * dim)
    bake(L2, "energy", ALL, 3.6 * fl * dim)
    B = np.array([S.boat(t) for t in TT])
    bake(e, "location", ALL, B[:, :3] + np.array([0, shift, 0]))
    bake(e, "rotation_euler", ALL, np.radians(np.stack([B[:, 4], B[:, 5], B[:, 3]], -1)))
    return e


C = np.array([S.camera(t) for t in TT])
# where the dreamer's eyes are in each world (a distance measured by the camera itself would be wrong through the portal)
EYE, EYE_B = empty("eye"), empty("eye in the morning")
bake(EYE, "location", ALL, C[:, :3])
bake(EYE_B, "location", ALL, C[:, :3] + np.array([0, SHIFT, 0]))
boatA = make_boat("boat", 0.0)
boatB = make_boat("boat in the morning", SHIFT)

# =========================================================================================== world 1: the house
waterA = water("night water", boatA, True)
obj("night sea", [(-1500, -60, 0), (1500, -60, 0), (1500, 1500, 0), (-1500, 1500, 0)], [(0, 1, 2, 3)], waterA)

HW, HH = 1.0, 2.75          # half width and height of the hall
WAINS = .86


def wall(name, x, y0, y1, side, top=HH, parent=None):
    """one piece of wall with paper, panelled base, rail and skirting; side -1 = left, +1 = right (faces the hall)"""
    T = .09
    e = parent or empty(name)
    s = side
    X = 0 if parent else x
    L = y1 - y0
    f = [(X, y0, WAINS), (X, y1, WAINS), (X, y1, top), (X, y0, top)]
    uv = [(y0 / .85, 0), (y1 / .85, 0), (y1 / .85, (top - WAINS) / .85), (y0 / .85, (top - WAINS) / .85)]
    if s > 0:
        f, uv = f[::-1], uv[::-1]
    obj(name + " paper", f, [(0, 1, 2, 3)], wallpaper, uv=uv, parent=e)
    box(name + " core", (X + s * (T / 2 + .002), (y0 + y1) / 2, top / 2 - .1), (T, L, top + .2), plaster, parent=e)
    box(name + " base", (X - s * .006, (y0 + y1) / 2, WAINS / 2 - .06), (.03, L, WAINS + .12), old_blue, .002, 1, e)
    box(name + " rail", (X - s * .022, (y0 + y1) / 2, WAINS + .012), (.06, L + .004, .045), old_blue, .014, 3, e)
    if top == HH:
        box(name + " crown", (X - s * .045, (y0 + y1) / 2, top - .05), (.10, L + .002, .10), old_blue, .035, 4, e)
    k = max(1, round(L / .62))
    for j in range(k):                                                                       # raised panels
        c = y0 + (j + .5) * L / k
        w = L / k - .13
        for (dy, dz, sy, sz) in ((0, .235, w, .022), (0, -.235, w, .022), (-w / 2, 0, .022, .49), (w / 2, 0, .022, .49)):
            box(name + " panel", (X - s * .026, c + dy, .47 + dz), (.018, sy, sz), old_blue, .006, 2, e)
    return e


wall("wall left", -HW, -3.0, S.HALL_END, -1)
wall("wall right", HW, -3.0, S.HALL_END, 1)
box("ceiling", (0, (S.HALL_END - 3) / 2, HH + .05), (2 * HW + .2, S.HALL_END + 3, .1), plaster)
obj("wall behind", [(-HW, -3, 0), (HW, -3, 0), (HW, -3, HH), (-HW, -3, HH)], [(0, 3, 2, 1)], plaster)

# the house comes apart: single pieces of wall that drift away from each other
PIECES = [(-1, 9.22, 10.55, -1.03, 1.0, 0.0), (1, 9.40, 10.75, 1.05, -1.4, .0), (1, 11.35, 12.65, 1.18, 3.0, -.8),
          (-1, 11.45, 12.7, -1.26, -3.5, .9), (-1, 13.9, 15.0, -1.75, -9, 1.5), (1, 14.3, 15.5, 1.62, 8, -1.6)]
for k, (sd, y0, y1, x, yaw, lean) in enumerate(PIECES):
    c = (y0 + y1) / 2
    e = empty(f"piece {k}", (x, c, 0))
    wall(f"piece {k}", 0, y0 - c, y1 - c, sd, HH, parent=e)
    ph = k * 1.7
    bake(e, "rotation_euler", ALL, np.radians(np.stack([lean * .4 + .35 * np.sin(TT * .7 + ph), lean + .5 * np.sin(TT * .55 + ph),
                                                       -yaw + .5 * np.sin(TT * .4 + ph)], -1)))
    bake(e, "location", ALL, np.stack([x + 0 * TT, c + 0 * TT, -.02 + .018 * np.sin(TT * .8 + ph)], -1))


def picture(i, x, y, side, z=1.62, w=.34, parent=None, tilt=0.0):
    h = w * 1.2
    e = empty(f"picture {i}", (x, y, z), (tilt, 0, 0), parent)
    mt, n = material(f"photo {i}")
    tx = n("ShaderNodeTexImage", {0: n("ShaderNodeUVMap")}, image=image(f"{A.tex}/photo{i % 6}.jpg"))
    n.surface(n("ShaderNodeBsdfPrincipled", {"Base Color": tx, "Roughness": .6, "Coat Weight": .5, "Coat Roughness": .06}))
    s = side
    v = [(-s * .012, -w / 2, -h / 2), (-s * .012, w / 2, -h / 2), (-s * .012, w / 2, h / 2), (-s * .012, -w / 2, h / 2)]
    uv = [(0, 0), (1, 0), (1, 1), (0, 1)] if s < 0 else [(1, 0), (0, 0), (0, 1), (1, 1)]
    q = (0, 1, 2, 3)
    if s < 0:                                                                                # left wall: reads left to right towards +y
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    obj(f"photo {i}", v, [q], mt, uv=uv, parent=e)
    b = .032
    for (dy, dz, sy, sz) in ((0, h / 2, w + 2 * b, b), (0, -h / 2, w + 2 * b, b), (-w / 2 - b / 2, 0, b, h), (w / 2 + b / 2, 0, b, h)):
        box("frame", (-s * .016, dy, dz), (.032, sy, sz), brass if i % 2 else dark_wood, .008, 2, e)


for i, (sd, y, z, w, tl) in enumerate([(1, 1.75, 1.50, .34, .02), (-1, 3.35, 1.52, .36, -.02), (1, 5.2, 1.48, .32, .035), (-1, 4.55, 1.50, .30, .0),
                                       (1, 6.55, 1.52, .36, -.03), (-1, 7.35, 1.50, .34, .05)]):
    picture(i, sd * HW, y, sd, z, w, tilt=tl)


def inner_door(y, side):
    """a closed door of the house"""
    e = empty("room door", (side * HW, y, 0))
    s = side
    box("door", (-s * .012, 0, 1.0), (.04, .80, 2.05), cream, .003, 1, e)
    for dz, hh in ((.45, .62), (1.38, .92)):
        for dy in (-.19, .19):
            box("door panel", (-s * .036, dy, dz), (.012, .27, hh), cream, .006, 2, e)
    for dy in (-.45, .45):
        box("casing", (-s * .025, dy, 1.03), (.065, .10, 2.12), cream, .010, 2, e)
    box("casing", (-s * .028, 0, 2.11), (.07, 1.04, .12), cream, .010, 2, e)
    lathe("knob", [(0, 0), (.012, 0), (.012, .03), (.028, .042), (.030, .056), (.018, .068), (0, .07)], brass, 18, e,
          (-s * .035, .31, .98), (0, -s * math.pi / 2, 0))


inner_door(.75, -1)
inner_door(6.0 + 2.25, -1)
inner_door(2.85, 1)


def sconce(i, x, y, side):
    s = side
    parent = None
    e = empty(f"sconce {i}", (s * HW if abs(x) < 1 else x, y, 1.62))
    d = -s
    lathe("plate", [(0, 0), (.055, 0), (.055, .008), (.035, .018), (0, .02)], brass, 20, e, (0, 0, -.10), (0, d * math.pi / 2, 0))
    tube("arm", [(d * .01, 0, -.10), (d * .08, 0, -.16), (d * .15, 0, -.13), (d * .15, 0, -.03)], .007, brass, e)
    lathe("cup", [(0, -.035), (.018, -.03), (.024, -.012), (.010, 0), (.010, .03)], brass, 16, e, (d * .15, 0, 0))
    sh = lathe("shade", [(.098, 0), (.094, .02), (.062, .15), (.060, .155)], shade, 32, e, (d * .15, 0, .0))
    lamp_light(i, (d * .15, 0, .075), 6.5, e, .028, (sh,), glow=(d * .42, 0, .04, 6.0))
    return e


def floor_lamp(i, x, y, h=1.62):
    e = empty(f"floor lamp {i}", (x, y, 0), (math.radians(rnd.uniform(-1.6, 1.6)), math.radians(rnd.uniform(-1.6, 1.6)), 0))
    lathe("foot", [(0, -.1), (.15, -.1), (.15, .012), (.14, .022), (.04, .04), (.016, .06), (.012, .10), (.012, .55), (.022, .565), (.022, .59),
                   (.011, .61), (.011, h - .1), (.02, h - .09), (.02, h - .02), (0, h)], brass, 24, e)
    sh = lathe("shade", [(.215, 0), (.212, .012), (.135, .275), (.133, .28)], shade, 40, e, (0, 0, h - .06))
    lamp_light(i, (0, 0, h + .06), 15.0, e, .05, (sh,), glow=(0, -.34, h + .02, 9.0))
    return e


def armchair(x, y, yaw):
    e = empty("armchair", (x, y, 0), (0, 0, math.radians(yaw)))
    cushion("seat base", (0, 0, .20), (.66, .66, .24), velvet, .16, e)
    cushion("seat", (0, -.03, .39), (.54, .60, .17), velvet, .40, e)
    cushion("back", (0, .30, .66), (.66, .19, .78), velvet, .42, e, (math.radians(-9), 0, 0))
    for s in (-1, 1):
        cushion("arm", (s * .36, -.03, .40), (.16, .66, .40), velvet, .42, e)
        lathe("leg", [(0, -.1), (.02, -.1), (.028, .09), (0, .09)], dark_wood, 12, e, (s * .28, -.28, 0))
    cushion("blanket", (.355, -.06, .59), (.21, .40, .035), wool, .40, e, (0, math.radians(3), 0))
    cushion("blanket fall", (.462, -.06, .42), (.035, .39, .34), wool, .40, e)
    cushion("pillow", (-.03, .15, .60), (.36, .13, .34), wool, .46, e, (math.radians(-18), math.radians(8), 0))


def clock(i, x, y, yaw):
    e = empty("clock", (x, y, 0), (0, math.radians(1.5), math.radians(yaw)))
    box("clock base", (0, 0, .22), (.50, .28, .62), dark_wood, .012, 2, e)
    for s in (-1, 1):
        box("clock side", (s * .165, 0, .98), (.05, .22, .95), dark_wood, .006, 2, e)
    box("clock back", (0, .09, .98), (.36, .03, .95), dark_wood, 0, 1, e)
    box("clock head", (0, 0, 1.72), (.48, .28, .54), dark_wood, .012, 2, e)
    box("clock crown", (0, 0, 2.02), (.56, .33, .06), dark_wood, .02, 3, e)
    lathe("clock hood", [(.0, -.14), (.22, -.14), (.22, .14), (0, .14)], dark_wood, 40, e, (0, 0, 2.03), (math.pi / 2, 0, 0))
    mt, n = material("clock face")
    lit = n("ShaderNodeSeparateColor", {0: n("ShaderNodeObjectInfo", out=1)})
    co = n("ShaderNodeTexCoord", out=3)
    sp = n("ShaderNodeSeparateXYZ", {0: co}, out=None)
    r = n.m("SQRT", n.m("ADD", n.m("MULTIPLY", sp.outputs[0], sp.outputs[0]), n.m("MULTIPLY", sp.outputs[1], sp.outputs[1])))
    ang = n.m("ARCTAN2", sp.outputs[0], sp.outputs[1])
    tick = n.m("ABSOLUTE", n.m("SUBTRACT", n.m("FRACT", n.m("ADD", n.m("MULTIPLY", ang, 12 / (2 * math.pi)), .5)), .5))
    mark = n.m("MULTIPLY", n.smooth(tick, .085, .06), n.m("MULTIPLY", n.smooth(r, .128, .131), n.smooth(r, .172, .169)))
    rim = n.m("MULTIPLY", n.smooth(r, .178, .180), n.smooth(r, .186, .184))
    ink = n.m("MAXIMUM", mark, rim)
    col = n.mix(ink, (.86, .78, .60, 1), (.03, .02, .02, 1))
    em = n("ShaderNodeEmission", {"Color": n.mix(ink, (1, .72, .38, 1), (.02, .01, .01, 1)), "Strength": n.m("MULTIPLY", lit, 1.7)})
    n.surface(n("ShaderNodeAddShader", {0: n("ShaderNodeBsdfDiffuse", {"Color": col}), 1: em}))
    face = lathe("clock face", [(0, .001), (.20, .0)], mt, 48, e, (0, -.1425, 1.74), (math.pi / 2, 0, 0), smooth=False)
    lathe("clock ring", [(.198, 0), (.215, 0), (.215, .014), (.198, .014)], brass, 48, e, (0, -.142, 1.74), (math.pi / 2, 0, 0))
    black = pbr("ink", (.01, .01, .012), .4)
    hub = empty("clock hub", (0, -.153, 1.74), (math.pi / 2, 0, 0), e)
    for nm, ln, wd, a0, sp_ in (("hour", .095, .014, 118, .55), ("minute", .148, .009, 20, 6.6)):       # the hands run backwards
        hd = empty(nm, (0, 0, .001), (0, 0, 0), hub)
        box(nm + " hand", (0, ln / 2 - .012, 0), (wd, ln, .003), black, 0, 1, hd)
        bake(hd, "rotation_euler", ALL, np.stack([TT * 0, TT * 0, np.radians(-a0 + sp_ * TT)], -1))
    pend = empty("pendulum", (0, -.03, 1.40), (0, 0, 0), e)
    tube("rod", [(0, 0, 0), (0, 0, -.62)], .005, brass, pend)
    lathe("bob", [(0, -.01), (.07, -.008), (.075, 0), (.07, .008), (0, .01)], brass, 32, pend, (0, 0, -.66), (math.pi / 2, 0, 0))
    bake(pend, "rotation_euler", ALL, np.stack([TT * 0, np.radians(6.5) * np.cos(math.pi * (TT - S.lamp_time(i))), TT * 0], -1))
    lamp_light(i, (0, -.40, 1.74), 3.2, e, .12, (face,))
    lamp2 = bpy.data.objects["bulb %d" % i].copy()
    SC.collection.objects.link(lamp2)
    lamp2.location = (0, -.01, 1.36)


def table(i, x, y):
    e = empty("tea table", (x, y, 0), (0, 0, .35))
    lathe("table top", [(0, .70), (.44, .70), (.455, .712), (.455, .722), (.44, .735), (0, .735)], dark_wood, 48, e)
    lathe("table leg", [(0, -.1), (.17, -.1), (.17, .02), (.05, .07), (.035, .16), (.055, .30), (.030, .46), (.045, .62), (.09, .70)], dark_wood, 24, e)
    cloth = lathe("doily", [(0, .737), (.25, .737), (.255, .7365)], wool, 40, e)
    for a, rr in ((.6, .22), (3.4, .25)):                                                    # two cups: one for her, one for me
        cx, cy = rr * math.cos(a), rr * math.sin(a)
        lathe("saucer", [(0, .741), (.045, .741), (.07, .752), (.068, .754), (.044, .745), (0, .745)], porcelain, 28, e, (cx, cy, 0))
        lathe("cup", [(0, .748), (.024, .748), (.040, .775), (.044, .806), (.041, .806), (.036, .776), (0, .756)], porcelain, 28, e, (cx, cy, 0))
    lathe("tea pot", [(0, .74), (.05, .74), (.085, .78), (.088, .815), (.062, .858), (.030, .868), (.012, .874), (.014, .888), (0, .895)], porcelain, 32, e, (-.02, .02, 0))
    tube("spout", [(.07, .02, .79), (.115, .02, .80), (.125, .02, .845), (.145, .02, .862)], .011, porcelain, e)
    for a in (2.6, 5.75):
        c = empty("chair", (.72 * math.cos(a), .72 * math.sin(a), 0), (0, 0, a + math.pi / 2), e)
        box("chair seat", (0, 0, .45), (.42, .40, .035), dark_wood, .012, 3, c)
        for sx in (-1, 1):
            tube("leg", [(sx * .18, .16, -.1), (sx * .17, .15, .45)], .016, dark_wood, c)
            tube("post", [(sx * .18, -.17, -.1), (sx * .18, -.18, .45), (sx * .185, -.25, .98)], .016, dark_wood, c)
        for z in (.62, .78, .94):
            box("slat", (0, -.20 - (z - .45) * .10, z), (.36, .016, .055), dark_wood, .006, 2, c)
    # the lamp hangs from the sky
    tube("cord", [(0, 0, 1.86), (0, 0, 60)], .0045, pbr("cord", (.02, .02, .02), .6), e)
    sh = lathe("pendant", [(.24, 0), (.236, .012), (.12, .15), (.035, .20), (.030, .23)], shade, 40, e, (0, 0, 1.62))
    lamp_light(i, (0, 0, 1.68), 15.0, e, .05, (sh,), glow=(0, -.36, 1.62, 6.0))


for i, (nm, kind, x, y) in enumerate(S.LAMPS):
    if kind == "sconce":
        sconce(i, x, y, 1 if x > 0 else -1)
    elif kind == "floor":
        floor_lamp(i, x, y, 1.62 + rnd.uniform(-.10, .10))
    elif kind == "clock":
        clock(i, x, y, -24)
    elif kind == "pendant":
        table(i, x, y)
armchair(1.62, 18.7, -38)


# =========================================================================================== the door that stands alone
DW, DH = .98, 2.12


def door_frame(shift, name):
    e = empty(name, (0, S.DOOR_Y + shift, 0))
    for s in (-1, 1):
        box("jamb", (s * (DW / 2 + .055), .0, DH / 2 - .05), (.11, .17, DH + .1), cream, .008, 2, e)
    box("head", (0, .0, DH + .055), (DW + .24, .19, .11), cream, .010, 2, e)
    box("cornice", (0, -.01, DH + .135), (DW + .34, .25, .05), cream, .016, 3, e)
    return e


fA = door_frame(0, "door frame")
hinge = empty("hinge", (-DW / 2 + .004, -.045, 0), (0, 0, 0), fA)
g = .007
box("leaf", (DW / 2 - .004, 0, DH / 2 - .02), (DW - 2 * g, .042, DH - .05), red_paint, .003, 2, hinge)
for sy in (-1, 1):
    for (px, pz, pw, ph) in ((.27, .42, .30, .62), (.71, .42, .30, .62), (.27, 1.20, .30, .72), (.71, 1.20, .30, .72), (.27, 1.83, .30, .32), (.71, 1.83, .30, .32)):
        box("panel", (px, sy * .023, pz), (pw, .012, ph), red_paint, .005, 2, hinge)
        for (dx, dz, sx, sz) in ((0, ph / 2, pw + .05, .02), (0, -ph / 2, pw + .05, .02), (-pw / 2 - .012, 0, .02, ph), (pw / 2 + .012, 0, .02, ph)):
            box("bead", (px + dx, sy * .026, pz + dz), (sx, .016, sz), red_paint, .007, 2, hinge)
    lathe("knob", [(0, 0), (.026, 0), (.026, .006), (.012, .012), (.012, .032), (.030, .045), (.032, .060), (.018, .073), (0, .075)], brass, 22, hinge,
          (DW - .10, sy * .021, 1.0), (math.pi / 2 if sy < 0 else -math.pi / 2, 0, 0))
bake(hinge, "rotation_euler", ALL, np.stack([TT * 0, TT * 0, [-math.radians(S.door_angle(t)) for t in TT]], -1))

mt, n = material("portal")
pos = n("ShaderNodeNewGeometry", out=0)
to = n("ShaderNodeVectorMath", {0: pos, 1: (0, SHIFT, 0)}, operation="ADD")
n.surface(n("ShaderNodeBsdfRayPortal", {"Position": to}))
obj("portal", [(-DW / 2, S.DOOR_Y, -.02), (DW / 2, S.DOOR_Y, -.02), (DW / 2, S.DOOR_Y, DH), (-DW / 2, S.DOOR_Y, DH)], [(0, 1, 2, 3)], mt)

# the morning falls out of the door onto the night water
L = bpy.data.lights.new("morning light", "AREA")
L.shape, L.size, L.size_y, L.color, L.spread = "RECTANGLE", DW * .94, DH * .95, (1.0, .66, .40), math.radians(150)
lo = bpy.data.objects.new("morning light", L)
SC.collection.objects.link(lo)
lo.location, lo.rotation_euler = (0, S.DOOR_Y - .012, DH / 2), (math.radians(90) + math.pi, math.pi, 0)
lo.rotation_euler = (-math.radians(90), 0, 0)
lo.visible_camera = lo.visible_glossy = False
bake(L, "energy", ALL, [.8 + 48 * min(1, S.door_angle(t) / 80) if t < S.T_CROSS + .3 else 0 for t in TT])

# =========================================================================================== the night sky and the moon
w = bpy.data.worlds.new("night")
SC.world = w
w.use_nodes = True
w.cycles.sampling_method = "NONE"
n = Nodes(w.node_tree)
d = n("ShaderNodeTexCoord", out=0)
mp = n("ShaderNodeMapping", {0: d, "Rotation": (0, 0, math.radians(90))}, vector_type="POINT")
night = float_image("night sky", f"{A.tex}/night.npy")


def equirect(n, vec, im):
    """own projection, so that the middle of the picture is +y"""
    s = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeVectorMath", {0: vec}, operation="NORMALIZE")}, out=None)
    u = n.m("ADD", n.m("DIVIDE", n.m("ARCTAN2", s.outputs[0], s.outputs[1]), 2 * math.pi), .5)
    v = n.m("ADD", n.m("DIVIDE", n.m("ARCSINE", s.outputs[2]), math.pi), .5)
    return n("ShaderNodeTexImage", {0: n("ShaderNodeCombineXYZ", {0: u, 1: v})}, image=im, interpolation="Linear")


n("ShaderNodeOutputWorld", {0: n("ShaderNodeBackground", {"Color": equirect(n, d, night), "Strength": 1.0})}, out=None)

R = 1400.0
rad = R * math.tan(math.radians(8.6))
mt, n = material("moon")
mt.cycles.emission_sampling = "NONE"
tx = n("ShaderNodeTexImage", {0: n("ShaderNodeUVMap")}, out=None, image=float_image("moon", f"{A.tex}/moon.npy"))
em = n("ShaderNodeEmission", {"Color": n("ShaderNodeVectorMath", {0: tx.outputs[0], 1: (.84, .95, 1.10)}, operation="MULTIPLY"), "Strength": .40})
n.surface(n.shade(tx.outputs[1], n("ShaderNodeBsdfTransparent"), em))
k = rad / .96
cz = R * math.tan(math.radians(7.4))
obj("moon", [(-k, R, cz - k), (k, R, cz - k), (k, R, cz + k), (-k, R, cz + k)], [(0, 1, 2, 3)], mt, uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
ml = bpy.data.lights.new("moonlight", "SUN")
ml.energy, ml.color, ml.angle = .42, (.55, .74, 1.0), math.radians(9)
mo = bpy.data.objects.new("moonlight", ml)
SC.collection.objects.link(mo)
mo.rotation_euler = (math.radians(-(90 - 9.0)), 0, 0)
mo.visible_glossy = False
ff = bpy.data.lights.new("night fill", "SUN")                       # starlight from behind us: gives the furniture a front
ff.energy, ff.color, ff.angle = .045, (.45, .62, 1.0), math.radians(60)
fs = bpy.data.objects.new("night fill", ff)
SC.collection.objects.link(fs)
fs.rotation_euler = (math.radians(62), 0, math.radians(18))
fs.visible_glossy = False
# a little blue air inside the hall, so that the unlit walls can be read
fl = bpy.data.lights.new("hall air", "AREA")
fl.shape, fl.size, fl.size_y, fl.energy, fl.color = "RECTANGLE", 1.7, 2.2, 2.3, (.42, .62, 1.0)
fo = bpy.data.objects.new("hall air", fl)
SC.collection.objects.link(fo)
fo.location, fo.rotation_euler = (0, -2.9, 1.4), (math.radians(90), 0, 0)
fo.visible_glossy = fo.visible_camera = False

# letters and pressed flowers that float in the hall
letter = pbr("letter", (.70, .64, .52), .8, 0, .4, 40, .1)
for k in range(9):
    y = 1.6 + k * 1.05 + rnd.uniform(-.3, .3)
    x = (-1) ** k * rnd.uniform(.42, .80)
    a = rnd.uniform(0, 6.3)
    lw, lh = .105, .15
    v = []
    for iy in range(6):
        for ix in range(5):
            px, py = (ix / 4 - .5) * lw, (iy / 5 - .5) * lh
            v.append((px * math.cos(a) - py * math.sin(a), px * math.sin(a) + py * math.cos(a), .003 + .006 * (abs(ix - 2) / 2) ** 2 * (iy / 5)))
    f = [(q * 5 + p, q * 5 + p + 1, q * 5 + p + 6, q * 5 + p + 5) for q in range(5) for p in range(4)]
    o = obj(f"letter {k}", v, f, letter, True, loc=(x, y, 0))
    bake(o, "location", ALL, np.stack([x + .02 * np.sin(TT * .3 + k), y + .05 * np.sin(TT * .21 + k * 2) + .012 * TT, .002 + .003 * np.sin(TT * 1.1 + k)], -1))

# =========================================================================================== world 2: the morning
Y0 = S.DOOR_Y + SHIFT
waterB = water("morning water", boatB, False)
DR = 420.0
NS = 96
obj("morning sea", [(0, Y0, 0)] + [(DR * math.cos(2 * math.pi * j / NS), Y0 + DR * math.sin(2 * math.pi * j / NS), 0) for j in range(NS)],
    [(0, j + 1, (j + 1) % NS + 1) for j in range(NS)], waterB)
mt, n = material("morning sky")
dv = n("ShaderNodeVectorMath", {0: n("ShaderNodeNewGeometry", out=0), 1: (0, Y0, 0)}, operation="SUBTRACT")
DAWN = float_image("dawn sky", f"{A.tex}/dawn.npy")
n.surface(n("ShaderNodeEmission", {"Color": equirect(n, dv, DAWN), "Strength": 1.0}))
V, F = [], []
for k in range(33):
    a = -.08 + (math.pi / 2 + .08) * k / 32
    for j in range(NS):
        V.append((DR * math.cos(a) * math.cos(2 * math.pi * j / NS), Y0 + DR * math.cos(a) * math.sin(2 * math.pi * j / NS), DR * math.sin(a)))
for k in range(32):
    for j in range(NS):
        F.append((k * NS + j, k * NS + (j + 1) % NS, (k + 1) * NS + (j + 1) % NS, (k + 1) * NS + j))
obj("morning dome", V, F, mt, True)
sl = bpy.data.lights.new("low sun", "SUN")
sl.energy, sl.color, sl.angle = 1.1, (1, .62, .34), math.radians(4)
so = bpy.data.objects.new("low sun", sl)
SC.collection.objects.link(so)
so.rotation_euler = (math.radians(-86), 0, math.radians(-9))
bl = bpy.data.lights.new("morning fill", "SUN")                     # the pale sky behind us
bl.energy, bl.color, bl.angle = 1.25, (.80, .78, 1.0), math.radians(70)
bf = bpy.data.objects.new("morning fill", bl)
SC.collection.objects.link(bf)
bf.rotation_euler = (math.radians(58), 0, math.radians(20))
bf.visible_glossy = False
# the sun may only shine in the morning world: light linking
night_objs = [o for o in SC.objects if o.location.y > -200 and o.type in ("MESH", "CURVE") and o.parent is None]


def haze(n, sh, far=150.0):
    """things far away melt into the morning air"""
    dd = n("ShaderNodeVectorMath", {0: n("ShaderNodeTexCoord", out=3, object=EYE_B)}, out=1, operation="LENGTH")
    f = n.m("SUBTRACT", 1.0, n.m("EXPONENT", n.m("DIVIDE", dd, -far)))
    air = n("ShaderNodeEmission", {"Color": (.98, .60, .42, 1), "Strength": .80})
    return n.shade(f, sh, air)


# other people's boats: hundreds, each with a light
pm, n = material("other boats")
oi = n("ShaderNodeObjectInfo", out=None)
rv = oi.outputs[5]
tone = n("ShaderNodeValToRGB", {0: rv})
cr = tone.node.color_ramp
cr.elements[0].color, cr.elements[1].color = (.88, .82, .70, 1), (.62, .74, .86, 1)
for p, c in ((.3, (.90, .62, .52, 1)), (.55, (.92, .86, .60, 1)), (.78, (.70, .84, .70, 1))):
    el = cr.elements.new(p)
    el.color = c
co = n("ShaderNodeTexCoord", out=3)
r = n("ShaderNodeVectorMath", {0: co, 1: (0, 0, .07)}, out=1, operation="DISTANCE")
gl = n.m("MULTIPLY", n.m("EXPONENT", n.m("MULTIPLY", r, -8.0)), 6.0)
sh = n("ShaderNodeAddShader", {0: n.shade(.45, n("ShaderNodeBsdfDiffuse", {0: tone}), n("ShaderNodeBsdfTranslucent", {0: tone})),
                               1: n("ShaderNodeEmission", {"Color": (1, .52, .20, 1), "Strength": gl})})
n.surface(haze(n, sh, 190))
V, F = boat_mesh()
bm = bpy.data.meshes.new("other boat")
bm.from_pydata(V, [], F)
bm.materials.append(pm)
fm = bpy.data.materials.new("far flame")
fm.use_nodes = True
fm.cycles.emission_sampling = "NONE"
n = Nodes(fm.node_tree)
n.surface(n("ShaderNodeEmission", {"Color": (1, .58, .24, 1), "Strength": 30.0}))
flm = bpy.data.meshes.new("far flame")
flm.from_pydata([(0, 0, -.05), (.020, 0, 0), (0, .020, 0), (-.020, 0, 0), (0, -.020, 0), (0, 0, .055)], [],
                [(0, 2, 1), (0, 3, 2), (0, 4, 3), (0, 1, 4), (5, 1, 2), (5, 2, 3), (5, 3, 4), (5, 4, 1)])
flm.materials.append(fm)

# other people's doors: each one opens on its own night
nm, n = material("other nights")
inc = n("ShaderNodeVectorMath", {0: n("ShaderNodeNewGeometry", out=4), "Scale": -1.0}, operation="SCALE")
rv = n("ShaderNodeObjectInfo", out=5)
tilt = n("ShaderNodeVectorMath", {0: inc, 1: n("ShaderNodeCombineXYZ", {0: n.m("MULTIPLY", rv, .8), 2: n.m("ADD", .62, n.m("MULTIPLY", rv, .5))})}, operation="ADD")
nt = equirect(n, tilt, night)
spark = n("ShaderNodeVectorMath", {0: nt, 1: nt, 2: (0, 0, 0)}, operation="MULTIPLY_ADD")          # brighter stars, darker night
nt = n("ShaderNodeVectorMath", {0: spark, 1: (4, 4, 4), 2: n("ShaderNodeVectorMath", {0: nt, 1: (.62, .80, 1.15)}, operation="MULTIPLY")}, operation="MULTIPLY_ADD")
nt = n("ShaderNodeVectorMath", {0: nt, 1: (.9, .9, .9)}, operation="MINIMUM")
n.surface(haze(n, n("ShaderNodeEmission", {"Color": nt, "Strength": .75}), 700))
PAINTS = [(.62, .07, .05), (.05, .34, .42), (.12, .40, .20), (.80, .48, .08), (.70, .28, .30), (.36, .14, .36)]
pmats = []
for k, c in enumerate(PAINTS):
    m2, n = material(f"door paint {k}")
    n.surface(haze(n, n("ShaderNodeAddShader", {0: n("ShaderNodeBsdfDiffuse", {0: (*c, 1)}), 1: n("ShaderNodeEmission", {"Color": (*c, 1), "Strength": .16})}), 210))
    pmats.append(m2)
m3, n = material("far frame")
n.surface(haze(n, n("ShaderNodeAddShader", {0: n("ShaderNodeBsdfDiffuse", {0: (.80, .76, .68, 1)}), 1: n("ShaderNodeEmission", {"Color": (1, .82, .66, 1), "Strength": .16})}), 170))


def far_door(x, y, yaw, k, h=1.0, panels=False):
    e = empty("other door", (x, y, 0), (0, 0, yaw))
    e.scale = (h, h, h)
    W, H = .98, 2.12
    for s in (-1, 1):
        box("j", (s * (W / 2 + .07), 0, H / 2 - .05), (.14, .16, H + .1), m3, parent=e)
    box("h", (0, 0, H + .08), (W + .40, .20, .16), m3, parent=e)
    obj("night", [(-W / 2, .02, 0), (W / 2, .02, 0), (W / 2, .02, H), (-W / 2, .02, H)], [(0, 1, 2, 3)], nm, parent=e)
    hg = empty("hg", (-W / 2 - .05, -.12, 0), (0, 0, math.radians(-rnd.uniform(128, 168))), e)
    box("l", (W / 2 - .05, 0, H / 2 - .06), (W - .14, .04, H - .20), pmats[k % 6], parent=hg)
    if panels:
        for px in (.25, .63):
            for pz, ph in ((.42, .62), (1.17, .70), (1.74, .28)):
                for q in (-1, 1):
                    box("p", (px, q * .026, pz), (.27, .016, ph), pmats[k % 6], .012, 2, hg)
        lathe("k", [(0, -.09), (.03, -.08), (.034, -.06), (.012, -.04), (.012, .04), (.034, .06), (.03, .08), (0, .09)], brass, 14, hg, (W - .10, 0, 1.0), (math.pi / 2, 0, 0))


placed = []


def free(x, y, r):
    return all((x - a) ** 2 + (y - b) ** 2 > (r + c) ** 2 for a, b, c in placed)


NEAR_DOORS = [(-4.4, 16, .42), (5.6, 19.5, -.42), (-11.5, 21, .55), (12.5, 25, -.5), (-3.4, 30, .12), (19, 31, -.7), (-20, 33, .7), (6.6, 38, -.18)]
for k, (x, y, a) in enumerate(NEAR_DOORS):
    far_door(x, Y0 + y, a, k + 1, panels=True)
    placed.append((x, y, 1.2))
nd = 0
while nd < 64:
    y = 40 + 170 * rnd.random() ** 1.25
    x = rnd.uniform(-1, 1) * (14 + y * .62)
    if free(x, y, 2.6):
        far_door(x, Y0 + y, -math.atan2(x, y) + rnd.uniform(-.5, .5), nd, 1.0)
        placed.append((x, y, 1.6))
        nd += 1
nb = 0
BL = []
while nb < 620:
    u = rnd.random()
    y = 4.5 + 205 * u ** 1.55
    x = rnd.uniform(-1, 1) * (4 + y * .62)
    own = abs(x) < .95 and y < 17                                                            # keep the hero boat's way free
    if own or not free(x, y, .34):
        continue
    placed.append((x, y, .30))
    ob = bpy.data.objects.new("other boat", bm)
    f2 = bpy.data.objects.new("other flame", flm)
    for o in (ob, f2):
        SC.collection.objects.link(o)
    f2.parent, f2.location = ob, (0, .05, .11)
    s = rnd.uniform(.9, 1.25) * (1 + y / 260)                                                # the far ones a touch bigger so that they still read
    ob.scale = (s, s, s)
    yaw = rnd.gauss(0, .55)
    ph, sp_ = rnd.uniform(0, 6.3), rnd.uniform(.10, .24)
    n_k = np.arange(-1, S.FRAMES + 26, 12)
    tk = n_k / FPS
    x_, y_ = x - math.sin(yaw) * sp_ * (tk - 36), y + math.cos(yaw) * sp_ * (tk - 36)
    bake(ob, "location", n_k, np.stack([x_, Y0 + y_, -.01 + .012 * np.sin(tk * 2.3 + ph)], -1))
    bake(ob, "rotation_euler", n_k, np.stack([.04 * np.sin(tk * 1.9 + ph), .07 * np.sin(tk * 1.5 + ph * 2), yaw + .05 * np.sin(tk * .7 + ph)], -1))
    nb += 1

# keep each sun in its own world
cA, cB = bpy.data.collections.new("lit by moon"), bpy.data.collections.new("lit by sun")
bpy.context.view_layer.update()
for o in SC.objects:
    if o.type in ("MESH", "CURVE"):
        (cB if o.matrix_world.translation.y < -300 or o.name.startswith("morning") else cA).objects.link(o)
mo.light_linking.receiver_collection = cA
so.light_linking.receiver_collection = cB
mo.light_linking.blocker_collection = cA
so.light_linking.blocker_collection = cB
bf.light_linking.receiver_collection = bf.light_linking.blocker_collection = cB
fs.light_linking.receiver_collection = fs.light_linking.blocker_collection = cA

# nothing is worked out that nobody can see: each thing exists only while it is in the picture, a mirror or the light
hidden = {}
bpy.context.view_layer.update()
Tcam = [float(np.interp(y, C[:, 1], TT)) for y in range(0, 33)]
for o in SC.objects:
    if o.type not in ("MESH", "CURVE", "LIGHT") or o.name.startswith(("night sea", "moon", "portal", "morning light")):
        continue
    y = o.matrix_world.translation.y
    if o.parent == boatA:
        win = (0, float(np.interp(S.DOOR_Y + .6, S.boat_y(TT), TT)))
    elif o.name.startswith("morning") or y < -300 or o in (so, bf):
        keep = o.name.startswith(("morning sea", "morning dome", "morning light"))
        win = (0 if keep else S.DOOR_OPEN[0] - .1, 99)
    elif o.type == "LIGHT" and o.name in ("moonlight", "night fill"):
        win = (0, S.T_CROSS + .1)
    elif o.name in ("hall air", "wall behind"):
        win = (0, float(np.interp(9.5, C[:, 1], TT)))
    else:
        reach = max((o.dimensions.y / 2 if o.type != "LIGHT" else 0), 0) + 2.6
        if o.name in ("ceiling",) or "wall left" in o.name or "wall right" in o.name:
            reach = S.HALL_END + 2.0 - y
        win = (0, min(float(np.interp(y + reach, C[:, 1], TT)), S.T_CROSS + .1))
    hidden[o.name] = win
seen = {k: None for k in hidden}


def show(t):
    for k, (a, b) in hidden.items():
        v = not (a <= t <= b)
        if seen[k] != v:
            SC.objects[k].hide_render = seen[k] = v


# =========================================================================================== camera
cam = bpy.data.cameras.new("dreamer")
co_ = bpy.data.objects.new("dreamer", cam)
SC.collection.objects.link(co_)
SC.camera = co_
cam.sensor_width, cam.clip_start, cam.clip_end = 36, .01, 4000
loc = C[:, :3].copy()
loc[C[:, 1] >= S.DOOR_Y, 1] += SHIFT
bake(co_, "location", ALL, loc)
co_.rotation_mode = "XYZ"
bake(co_, "rotation_euler", ALL, np.stack([np.radians(90 + C[:, 3]), np.radians(C[:, 5]), np.radians(C[:, 4])], -1))
bake(cam, "lens", ALL, C[:, 6])
cam.dof.use_dof = False

# =========================================================================================== render settings
r = SC.render
r.engine = "CYCLES"
r.resolution_x, r.resolution_y = A.res, A.res * 9 // 16
r.fps = FPS
r.use_persistent_data = True
r.image_settings.file_format = "OPEN_EXR"
r.image_settings.color_depth = "16"
r.image_settings.exr_codec = "DWAA"
r.image_settings.color_mode = "RGB"
if A.threads:
    r.threads_mode, r.threads = "FIXED", A.threads
c = SC.cycles
c.device = "CPU"
c.samples = A.samples
c.use_adaptive_sampling, c.adaptive_threshold, c.adaptive_min_samples = True, .035, 12
c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
c.denoising_input_passes, c.denoising_prefilter, c.denoising_quality = "RGB_ALBEDO_NORMAL", "FAST", "BALANCED"
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 4, A.bounces, 2, 2, 6
c.sample_clamp_direct, c.sample_clamp_indirect = 0, 2.5
c.caustics_reflective = c.caustics_refractive = False
c.use_light_tree = True
c.seed = A.seed
c.use_animated_seed = False          # the little noise that is left stays still instead of boiling
SC.view_settings.view_transform = "AgX"

if A.blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A.blend))
os.makedirs(A.out, exist_ok=True)
if A.list:
    todo = [int(x) for x in A.list.split(",")]
else:
    a, b = [int(x) for x in A.frames.split(":")]
    todo = range(a, b, A.step)
for f in todo:
    path = os.path.join(A.out, f"f{f:04d}.exr")
    if os.path.exists(path):
        continue
    t0 = time.time()
    show(f / FPS)
    SC.frame_set(f)
    r.filepath = path + ".part.exr"
    bpy.ops.render.render(write_still=True)
    os.replace(path + ".part.exr", path)
    print(f"FRAME {f} {time.time() - t0:.1f}s", flush=True)
