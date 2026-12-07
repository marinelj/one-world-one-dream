"""
Shared bmesh modeling, beveling, box-UV projection, PBR material, and GLB export helpers for T4.
All models are authored in Blender coordinates where:
  -Y = FRONT (+Z in exported glTF)
  +Z = UP    (+Y in exported glTF)
  +X = RIGHT (+X in exported glTF)
Origin sits at bottom center (0, 0, 0) on the ground (minZ = 0).
"""

import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix, Euler

TEX_DIR = "/tmp/ow_t4_textures"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_tex_mat(
    name: str,
    tex_base: str,
    roughness: float = 0.78,
    metallic: float = 0.0,
    normal_strength: float = 0.70,
    use_normal: bool = True,
    tint=None,
):
    """Create PBR material backed by baked JPEG albedo (+ optional normal) in /tmp/ow_t4_textures/."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness

    alb_path = os.path.join(TEX_DIR, f"{tex_base}_albedo.jpg")
    nrm_path = os.path.join(TEX_DIR, f"{tex_base}_normal.jpg")

    img_alb = bpy.data.images.load(alb_path, check_existing=True)
    img_alb.colorspace_settings.name = 'sRGB'
    tex_alb = nt.nodes.new('ShaderNodeTexImage')
    tex_alb.image = img_alb

    if tint is not None:
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs['B'].default_value = (*tint, 1.0)
        nt.links.new(tex_alb.outputs['Color'], mix.inputs['A'])
        nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    else:
        nt.links.new(tex_alb.outputs['Color'], bsdf.inputs['Base Color'])

    if use_normal and os.path.exists(nrm_path):
        img_nrm = bpy.data.images.load(nrm_path, check_existing=True)
        img_nrm.colorspace_settings.name = 'Non-Color'
        tex_nrm = nt.nodes.new('ShaderNodeTexImage')
        tex_nrm.image = img_nrm
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = normal_strength
        nt.links.new(tex_nrm.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])

    return mat


def make_pbr_mat(name: str, base_rgb, roughness: float = 0.5, metallic: float = 0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*base_rgb, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def make_emissive_mat(name: str, base_rgb, emissive_rgb, strength: float = 2.6, roughness: float = 0.15):
    """Exact emissive material for `Window` and `Bulb`."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*base_rgb, 1.0)
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Emission Color'].default_value = (*emissive_rgb, 1.0)
    bsdf.inputs['Emission Strength'].default_value = strength
    return mat


def make_mirror_mat(name: str = "Mirror"):
    """Exact Mirror material: metallic 1.0, roughness 0.05."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.94, 0.96, 0.98, 1.0)
    bsdf.inputs['Metallic'].default_value = 1.0
    bsdf.inputs['Roughness'].default_value = 0.05
    return mat


# ============================================================================
# BMESH PRIMITIVES WITH BEVELS & BOX-UV PROJECTION
# ============================================================================

def box_uv_project(bm: bmesh.types.BMesh, scale: float = 1.0, mat_scales: dict = None):
    """Apply clean tri-planar world-space box UV projection to every face in `bm`."""
    bm.normal_update()
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        sc = mat_scales.get(f.material_index, scale) if mat_scales else scale
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * sc, co.y * sc
            elif ax >= ay and ax >= az:
                u, v = co.y * sc, co.z * sc
            else:
                u, v = co.x * sc, co.z * sc
            lp[uv_layer].uv = (u, v)


def add_box(
    bm: bmesh.types.BMesh,
    center,
    size,
    mat_idx: int = 0,
    bevel: float = 0.0,
    bevel_segs: int = 1,
    rot_euler=None,
    smooth: bool = False,
):
    """Add an axis-aligned or rotated box with optional chamfered bevel edges."""
    sx, sy, sz = size
    cx, cy, cz = center
    mat = Matrix.Translation(Vector((cx, cy, cz)))
    if rot_euler is not None:
        mat = mat @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
    mat = mat @ Matrix.Diagonal((sx, sy, sz, 1.0))

    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = res['verts']
    vset = set(verts)
    faces = [f for f in bm.faces if all(v in vset for v in f.verts)]
    edges = [e for e in bm.edges if all(v in vset for v in e.verts)]
    for f in faces:
        f.material_index = mat_idx
        f.smooth = smooth

    if bevel > 0.0:
        max_b = min(sx, sy, sz) * 0.35
        b_amt = min(bevel, max_b)
        bev = bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=b_amt,
            segments=bevel_segs,
            profile=0.5,
            affect='EDGES',
            clamp_overlap=True,
        )
        for f in bev.get('faces', []):
            f.material_index = mat_idx
            f.smooth = smooth
    return verts


def add_cyl(
    bm: bmesh.types.BMesh,
    p0,
    p1,
    r0: float,
    r1: float,
    segs: int = 12,
    mat_idx: int = 0,
    cap_bottom: bool = True,
    cap_top: bool = True,
    smooth: bool = True,
):
    """Add a tapered cylinder/tube between p0 and p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    axis = v1 - v0
    length = axis.length
    if length < 1e-6:
        return []
    t = axis.normalized()
    ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
    u = t.cross(ref).normalized()
    v = t.cross(u).normalized()

    ring0 = []
    ring1 = []
    for i in range(segs):
        ang = 2.0 * math.pi * i / segs
        d = u * math.cos(ang) + v * math.sin(ang)
        ring0.append(bm.verts.new(v0 + d * r0))
        ring1.append(bm.verts.new(v1 + d * r1))

    for i in range(segs):
        inext = (i + 1) % segs
        f = bm.faces.new((ring0[i], ring0[inext], ring1[inext], ring1[i]))
        f.material_index = mat_idx
        f.smooth = smooth

    if cap_bottom and r0 > 1e-5:
        fb = bm.faces.new(list(reversed(ring0)))
        fb.material_index = mat_idx
        fb.smooth = False
    if cap_top and r1 > 1e-5:
        ft = bm.faces.new(ring1)
        ft.material_index = mat_idx
        ft.smooth = False
    return ring0 + ring1


def add_lathe(
    bm: bmesh.types.BMesh,
    profile_rz,
    center=(0, 0, 0),
    segs: int = 12,
    mat_idx: int = 0,
    smooth: bool = True,
    cap_bottom: bool = True,
    cap_top: bool = True,
):
    """Revolve a list of (radius, z) pairs around vertical Z axis at `center`."""
    cx, cy, cz = center
    rings = []
    for r, z in profile_rz:
        if r <= 1e-5:
            rings.append([bm.verts.new(Vector((cx, cy, cz + z)))])
        else:
            ring = []
            for i in range(segs):
                ang = 2.0 * math.pi * i / segs
                ring.append(bm.verts.new(Vector((cx + r * math.cos(ang), cy + r * math.sin(ang), cz + z))))
            rings.append(ring)

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        if len(r0) == 1 and len(r1) > 1:
            for i in range(segs):
                inext = (i + 1) % segs
                f = bm.faces.new((r0[0], r1[inext], r1[i]))
                f.material_index = mat_idx
                f.smooth = smooth
        elif len(r0) > 1 and len(r1) == 1:
            for i in range(segs):
                inext = (i + 1) % segs
                f = bm.faces.new((r0[i], r0[inext], r1[0]))
                f.material_index = mat_idx
                f.smooth = smooth
        elif len(r0) > 1 and len(r1) > 1:
            for i in range(segs):
                inext = (i + 1) % segs
                f = bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
                f.material_index = mat_idx
                f.smooth = smooth

    if cap_bottom and len(rings[0]) > 1:
        fb = bm.faces.new(list(reversed(rings[0])))
        fb.material_index = mat_idx
    if cap_top and len(rings[-1]) > 1:
        ft = bm.faces.new(rings[-1])
        ft.material_index = mat_idx


def add_extruded_poly_x(bm, yz_pts, x0, x1, mat_idx=0, smooth=False):
    """Extrude a 2D polygon defined in (y, z) from x0 to x1."""
    r0 = [bm.verts.new((x0, y, z)) for (y, z) in yz_pts]
    r1 = [bm.verts.new((x1, y, z)) for (y, z) in yz_pts]
    n = len(yz_pts)
    for i in range(n):
        inext = (i + 1) % n
        f = bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
        f.material_index = mat_idx
        f.smooth = smooth
    f0 = bm.faces.new(list(reversed(r0)))
    f1 = bm.faces.new(r1)
    f0.material_index = mat_idx
    f1.material_index = mat_idx


def add_extruded_poly_y(bm, xz_pts, y0, y1, mat_idx=0, smooth=False):
    """Extrude a 2D polygon defined in (x, z) from y0 to y1."""
    r0 = [bm.verts.new((x, y0, z)) for (x, z) in xz_pts]
    r1 = [bm.verts.new((x, y1, z)) for (x, z) in xz_pts]
    n = len(xz_pts)
    for i in range(n):
        inext = (i + 1) % n
        f = bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
        f.material_index = mat_idx
        f.smooth = smooth
    f0 = bm.faces.new(list(reversed(r0)))
    f1 = bm.faces.new(r1)
    f0.material_index = mat_idx
    f1.material_index = mat_idx


def add_tube_path(bm, pts, radius, segs=8, mat_idx=0, cap_ends=True, smooth=True):
    """Sweep a circular cross-section along a polyline `pts`."""
    if len(pts) < 2:
        return
    vecs = [Vector(p) for p in pts]
    t0 = (vecs[1] - vecs[0]).normalized()
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    u = t0.cross(ref).normalized()
    v = t0.cross(u).normalized()

    rings = []
    for i, pt in enumerate(vecs):
        if i > 0:
            t_cur = (pt - vecs[i - 1]).normalized()
            if i < len(vecs) - 1:
                t_nxt = (vecs[i + 1] - pt).normalized()
                tm = t_cur + t_nxt
                if tm.length > 1e-4:
                    t_cur = tm.normalized()
            ax = t0.cross(t_cur)
            if ax.length > 1e-5:
                q = Matrix.Rotation(t0.angle(t_cur), 3, ax.normalized())
                u = (q @ u).normalized()
                v = t_cur.cross(u).normalized()
            t0 = t_cur
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            ring.append(bm.verts.new(pt + (u * math.cos(ang) + v * math.sin(ang)) * radius))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_idx
            f.smooth = smooth
    if cap_ends:
        f0 = bm.faces.new(list(reversed(rings[0]))); f0.material_index = mat_idx
        f1 = bm.faces.new(rings[-1]); f1.material_index = mat_idx


def bmesh_to_object(bm: bmesh.types.BMesh, name: str, materials, uv_scale: float = 0.5, mat_scales: dict = None, origin=(0, 0, 0)):
    """Recalculate outward normals, project box UVs, triangulate, and create a Blender mesh object."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    box_uv_project(bm, scale=uv_scale, mat_scales=mat_scales)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])

    if origin != (0, 0, 0):
        ox, oy, oz = origin
        for v in bm.verts:
            v.co.x -= ox
            v.co.y -= oy
            v.co.z -= oz

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in materials:
        mesh.materials.append(m)

    obj = bpy.data.objects.new(name, mesh)
    obj.location = origin
    bpy.context.collection.objects.link(obj)
    return obj


def export_objects_glb(objs, out_path: str):
    """Export one or more objects (preserving hierarchy/node names like `Leaf`) to .glb."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,  # Preserve node transforms (e.g., Leaf hinge pivot!)
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_jpeg_quality=82,
        export_draco_mesh_compression_enable=False,
    )
    kb = os.path.getsize(out_path) / 1024.0
    tris = sum(len(o.data.polygons) for o in objs if o.type == 'MESH')
    print(f"Exported {out_path}: {tris} tris, {kb:.1f} KB, nodes={[o.name for o in objs]}")
    return tris, kb
