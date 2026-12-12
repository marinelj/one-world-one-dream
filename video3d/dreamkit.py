"""dreamkit: small helpers for building the cliff dream in Blender from Python.

numpy noise, numpy -> mesh, node-tree helpers, materials with distance fog,
camera keys. Imported by cliff_dream.py (runs inside Blender's Python).
"""
import math
import numpy as np
import bpy

FPS = 24


# ------------------------------------------------------------------ noise
def _hash(ix, iy, seed=0):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 2246822519) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return (h & 0xFFFFFF).astype(np.float64) / float(0xFFFFFF)


def vnoise(x, y, seed=0):
    """value noise in [-1, 1]"""
    x = np.asarray(x, np.float64)
    y = np.asarray(y, np.float64)
    ix = np.floor(x)
    iy = np.floor(y)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * (3 - 2 * fx)
    uy = fy * fy * (3 - 2 * fy)
    ix = ix.astype(np.int64)
    iy = iy.astype(np.int64)
    a = _hash(ix, iy, seed)
    b = _hash(ix + 1, iy, seed)
    c = _hash(ix, iy + 1, seed)
    d = _hash(ix + 1, iy + 1, seed)
    v = a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
    return v * 2 - 1


def fbm(x, y, octaves=4, seed=0, lac=2.03, gain=0.5):
    x = np.asarray(x, np.float64)
    y = np.asarray(y, np.float64)
    v = np.zeros(np.broadcast(x, y).shape)
    amp, norm = 1.0, 0.0
    for i in range(octaves):
        v = v + amp * vnoise(x, y, seed + i * 31)
        norm += amp
        x = x * lac + 17.13
        y = y * lac + 9.71
        amp *= gain
    return v / norm


def rand1(i, seed=0):
    i = np.asarray(i, np.int64)
    return _hash(i, np.zeros_like(i) + 7, seed)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def sstep(e0, e1, x):
    t = min(max((x - e0) / (e1 - e0), 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ meshes
def grid_faces(nu, nv):
    i = np.arange(nu - 1)[:, None]
    j = np.arange(nv - 1)[None, :]
    a = i * nv + j
    f = np.stack([a, a + nv, a + nv + 1, a + 1], -1).reshape(-1, 4)
    return f


def mesh_object(name, verts, faces, smooth=True, coll=None):
    verts = np.ascontiguousarray(verts, np.float32).reshape(-1, 3)
    faces = np.asarray(faces)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", verts.ravel())
    if faces.ndim == 2:
        nside = faces.shape[1]
        flat = faces.ravel().astype(np.int32)
        starts = np.arange(0, len(flat), nside, dtype=np.int32)
    else:  # list of mixed polygons
        flat = np.concatenate([np.asarray(f, np.int32) for f in faces])
        lens = np.array([len(f) for f in faces], np.int32)
        starts = np.concatenate([[0], np.cumsum(lens)[:-1]]).astype(np.int32)
    me.loops.add(len(flat))
    me.loops.foreach_set("vertex_index", flat)
    me.polygons.add(len(starts))
    me.polygons.foreach_set("loop_start", starts)
    me.update(calc_edges=True)
    me.validate(clean_customdata=False)
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def set_verts(ob, verts):
    me = ob.data
    me.vertices.foreach_set("co", np.ascontiguousarray(verts, np.float32).ravel())
    me.update()


def add_float_attr(ob, name, values, domain="POINT"):
    a = ob.data.attributes.new(name, "FLOAT", domain)
    a.data.foreach_set("value", np.asarray(values, np.float32).ravel())


def add_color_attr(ob, name, rgba):
    a = ob.data.color_attributes.new(name, "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.asarray(rgba, np.float32).ravel())


def capsule(p0, p1, r0, r1, nseg=12, nring=6, sy=1.0):
    """tapered capsule from p0 (radius r0) to p1 (radius r1); sy squashes depth"""
    p0 = np.array(p0, float)
    p1 = np.array(p1, float)
    ax = p1 - p0
    L = np.linalg.norm(ax)
    w = ax / L
    up = np.array([1.0, 0, 0]) if abs(w[0]) < 0.9 else np.array([0, 1.0, 0])
    u = np.cross(w, up)
    u /= np.linalg.norm(u)
    v = np.cross(w, u)
    rows = []
    # bottom cap, body, top cap
    for k in range(nring + 1):
        a = -math.pi / 2 + (math.pi / 2) * k / nring
        rows.append((p0 + w * (r0 * math.sin(a)), r0 * math.cos(a)))
    for k in range(1, nring + 1):
        a = (math.pi / 2) * k / nring
        rows.append((p1 + w * (r1 * math.sin(a)), r1 * math.cos(a)))
    th = np.linspace(0, 2 * math.pi, nseg, endpoint=False)
    V = []
    for c, r in rows:
        for t in th:
            d = u * math.cos(t) + v * math.sin(t)
            d = d * np.array([1.0, sy, 1.0]) if sy != 1.0 else d
            V.append(c + d * r)
    V = np.array(V)
    nr = len(rows)
    F = []
    for i in range(nr - 1):
        for j in range(nseg):
            a = i * nseg + j
            b = i * nseg + (j + 1) % nseg
            F.append([a, b, b + nseg, a + nseg])
    return V, np.array(F)


def sphere(c, r, nseg=14, nring=8, scale=(1, 1, 1)):
    V = []
    for i in range(nring + 1):
        ph = -math.pi / 2 + math.pi * i / nring
        for j in range(nseg):
            th = 2 * math.pi * j / nseg
            V.append([math.cos(ph) * math.cos(th) * r * scale[0], math.cos(ph) * math.sin(th) * r * scale[1], math.sin(ph) * r * scale[2]])
    V = np.array(V) + np.array(c)
    F = []
    for i in range(nring):
        for j in range(nseg):
            a = i * nseg + j
            b = i * nseg + (j + 1) % nseg
            F.append([a, b, b + nseg, a + nseg])
    return V, np.array(F)


class MeshBuilder:
    """collects parts (verts, quad faces, rgba) and makes one object"""

    def __init__(self):
        self.V, self.F, self.C = [], [], []
        self.n = 0

    def add(self, V, F, rgba):
        self.V.append(V)
        self.F.append(F + self.n)
        self.C.append(np.tile(np.array(rgba, float), (len(V), 1)))
        self.n += len(V)

    def build(self, name, coll=None):
        ob = mesh_object(name, np.concatenate(self.V), np.concatenate(self.F), True, coll)
        add_color_attr(ob, "col", np.concatenate(self.C))
        return ob


# ------------------------------------------------------------------ nodes
class NT:
    """tiny node-tree builder: n = NT(mat.node_tree); n.new('ShaderNodeMath', operation='MULTIPLY')"""

    def __init__(self, tree):
        self.t = tree
        self.x = 0

    def new(self, kind, **props):
        node = self.t.nodes.new(kind)
        node.location = (self.x, 0)
        self.x += 40
        for k, v in props.items():
            if k.startswith("in_"):
                key = k[3:].replace("_", " ")
                node.inputs[key].default_value = v
            else:
                setattr(node, k, v)
        return node

    def link(self, a, b):
        self.t.links.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        m = self.new("ShaderNodeMath", operation=op, use_clamp=clamp)
        self._in(m.inputs[0], a)
        if b is not None:
            self._in(m.inputs[1], b)
        return m.outputs[0]

    def _in(self, sock, v):
        if isinstance(v, (int, float)):
            sock.default_value = v
        elif isinstance(v, (tuple, list)):
            if len(v) == 3 and hasattr(sock.default_value, "__len__") and len(sock.default_value) == 4:
                v = (*v, 1.0)
            sock.default_value = v
        else:
            self.link(v, sock)

    def mix(self, fac, a, b, blend="MIX"):
        m = self.new("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        self._in(m.inputs[0], fac)
        self._in(m.inputs[6], a if not (isinstance(a, tuple) and len(a) == 3) else (*a, 1))
        self._in(m.inputs[7], b if not (isinstance(b, tuple) and len(b) == 3) else (*b, 1))
        return m.outputs[2]

    def maprange(self, v, a0, a1, b0=0.0, b1=1.0, clamp=True, interp="LINEAR"):
        m = self.new("ShaderNodeMapRange", clamp=clamp, interpolation_type=interp)
        self._in(m.inputs[0], v)
        m.inputs[1].default_value = a0
        m.inputs[2].default_value = a1
        m.inputs[3].default_value = b0
        m.inputs[4].default_value = b1
        return m.outputs[0]

    def noise(self, vec, scale, detail=4.0, rough=0.55, dist=0.0, dims="3D", w=None):
        n = self.new("ShaderNodeTexNoise", noise_dimensions=dims)
        if vec is not None:
            self.link(vec, n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        n.inputs["Distortion"].default_value = dist
        if w is not None and "W" in n.inputs:
            self._in(n.inputs["W"], w)
        return n

    def coords(self):
        return self.new("ShaderNodeTexCoord")

    def vmul(self, vec, s):
        m = self.new("ShaderNodeVectorMath", operation="MULTIPLY")
        self.link(vec, m.inputs[0])
        m.inputs[1].default_value = s
        return m.outputs[0]

    def sepxyz(self, vec):
        s = self.new("ShaderNodeSeparateXYZ")
        self.link(vec, s.inputs[0])
        return s

    def attr(self, name):
        return self.new("ShaderNodeAttribute", attribute_name=name)

    def ramp(self, fac, stops):
        r = self.new("ShaderNodeValToRGB")
        self._in(r.inputs[0], fac)
        els = r.color_ramp.elements
        while len(els) > len(stops):
            els.remove(els[-1])
        while len(els) < len(stops):
            els.new(0.5)
        for e, (pos, col) in zip(els, stops):
            e.position = pos
            e.color = (*col, 1) if len(col) == 3 else col
        return r.outputs[0]

    def bump(self, height, strength=0.3, distance=0.1, normal=None):
        b = self.new("ShaderNodeBump")
        self._in(b.inputs["Strength"], strength)
        self._in(b.inputs["Distance"], distance)
        self._in(b.inputs["Height"], height)
        if normal is not None:
            self.link(normal, b.inputs["Normal"])
        return b.outputs[0]


class Fog:
    """camera-distance fog baked into every surface shader (no volumes: fast and noise-free)."""

    def __init__(self, color=(0.25, 0.29, 0.31), dist=900.0, maxf=0.97, height=None):
        self.color = color
        self.dist = dist
        self.maxf = maxf
        self.height = height  # (z0, z1) extra fog with height, or None


FOG = Fog()


def new_material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    return m, NT(nt), out


def finish_material(n, out, shader, fog=True, extra_fog=None):
    """connect shader -> fog mix -> output"""
    if fog and FOG is not None:
        cam = n.new("ShaderNodeCameraData")
        f = n.math("MULTIPLY", cam.outputs["View Distance"], -1.0 / FOG.dist)
        f = n.math("EXPONENT", f)
        f = n.math("SUBTRACT", 1.0, f)
        f = n.math("MULTIPLY", f, FOG.maxf)
        if extra_fog is not None:
            f = n.math("MAXIMUM", f, extra_fog)
        em = n.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*FOG.color, 1)
        em.inputs["Strength"].default_value = 1.0
        # only camera rays see the fog; light bounces see the plain surface
        lp = n.new("ShaderNodeLightPath")
        f = n.math("MULTIPLY", f, lp.outputs["Is Camera Ray"])
        mx = n.new("ShaderNodeMixShader")
        n.link(f, mx.inputs[0])
        n.link(shader, mx.inputs[1])
        n.link(em.outputs[0], mx.inputs[2])
        shader = mx.outputs[0]
    n.link(shader, out.inputs["Surface"])


def principled(n, color, rough=0.8, spec=0.5, normal=None):
    p = n.new("ShaderNodeBsdfPrincipled")
    n._in(p.inputs["Base Color"], color)
    n._in(p.inputs["Roughness"], rough)
    p.inputs["Specular IOR Level"].default_value = spec
    if normal is not None:
        n.link(normal, p.inputs["Normal"])
    return p


# ------------------------------------------------------------------ camera
def look_rot(pitch_deg, yaw_deg, roll_deg=0.0):
    """camera euler for: yaw 0 looks +Y, pitch + looks up, roll + tilts clockwise"""
    return (math.radians(90 + pitch_deg), math.radians(roll_deg), math.radians(yaw_deg))


def key_camera(cam, frames, fn):
    """fn(frame) -> (loc, rot_euler); keys every frame (so motion blur sees the true path)"""
    for f in frames:
        loc, rot = fn(f)
        cam.location = loc
        cam.rotation_euler = rot
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
    act = cam.animation_data.action
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


def key_object(ob, frames, fn):
    for f in frames:
        loc, rot = fn(f)
        ob.location = loc
        ob.rotation_euler = rot
        ob.keyframe_insert("location", frame=f)
        ob.keyframe_insert("rotation_euler", frame=f)
    for fc in ob.animation_data.action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


def shake(t, amp, freq, seed=0):
    """smooth handheld shake, 3 channels"""
    return np.array([fbm(t * freq, 3.1 + i * 11.7, 3, seed + i) for i in range(3)]) * amp
