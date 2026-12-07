"""
Shared procedural tree & plant geometry generator and GLB exporter for T2.
Used by scripts/blender/build_t2_assets.py.
"""

import bpy
import bmesh
import math
import os
import random
from mathutils import Vector, Matrix, Euler

TEX_DIR = "/tmp/ow_t2_textures"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_bark_material(name: str, species: str, roughness: float = 0.88):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = roughness

    alb_path = os.path.join(TEX_DIR, f"bark_{species}_albedo.jpg")
    nrm_path = os.path.join(TEX_DIR, f"bark_{species}_normal.jpg")

    img_alb = bpy.data.images.load(alb_path, check_existing=True)
    img_alb.colorspace_settings.name = 'sRGB'
    tex_alb = nt.nodes.new('ShaderNodeTexImage')
    tex_alb.image = img_alb
    nt.links.new(tex_alb.outputs['Color'], bsdf.inputs['Base Color'])

    if os.path.exists(nrm_path):
        img_nrm = bpy.data.images.load(nrm_path, check_existing=True)
        img_nrm.colorspace_settings.name = 'Non-Color'
        tex_nrm = nt.nodes.new('ShaderNodeTexImage')
        tex_nrm.image = img_nrm
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = 0.72
        nt.links.new(tex_nrm.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])

    return mat


def create_leaf_material(name: str, species: str, roughness: float = 0.56, alpha_cutoff: float = 0.48):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False  # Exports doubleSided: true in glTF
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = roughness

    atlas_path = os.path.join(TEX_DIR, f"leaf_{species}_atlas.png")
    img = bpy.data.images.load(atlas_path, check_existing=True)
    img.colorspace_settings.name = 'sRGB'
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])

    # In Blender 4.2+/5.x, ShaderNodeMath GREATER_THAN exports glTF alphaMode: MASK
    math_node = nt.nodes.new('ShaderNodeMath')
    math_node.operation = 'GREATER_THAN'
    math_node.inputs[1].default_value = alpha_cutoff
    nt.links.new(tex.outputs['Alpha'], math_node.inputs[0])
    nt.links.new(math_node.outputs['Value'], bsdf.inputs['Alpha'])

    return mat


# ============================================================================
# WOOD & FOLIAGE BUILDER (Tracks UVs, Wind COLOR_0, and Custom Split Normals)
# ============================================================================

class PlantBuilder:
    def __init__(self, name: str, bark_mat, leaf_mat, approx_height: float, approx_radius: float):
        self.name = name
        self.bark_mat = bark_mat
        self.leaf_mat = leaf_mat
        self.approx_height = max(0.2, approx_height)
        self.approx_radius = max(0.2, approx_radius)

        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        # Store per-vertex wind weight (r, g, b, a) via float/vector dict keyed by vert
        self.vert_wind = {}
        # Store custom loop normals for foliage faces (face -> list of Vector per vert)
        self.foliage_normals = {}

    def _compute_wood_wind(self, p: Vector, phase: float = 0.0):
        """Wind weight R: 0 at ground (z<=0.02), rising smoothly with height and radial reach."""
        z_norm = max(0.0, min(1.0, p.z / self.approx_height))
        r_norm = max(0.0, min(1.0, math.hypot(p.x, p.y) / self.approx_radius))
        if p.z <= 0.03:
            bend_r = 0.0
        else:
            bend_r = min(0.68, 0.44 * (z_norm ** 1.35) + 0.26 * (r_norm ** 1.15) * (z_norm ** 0.5))
        return (bend_r, 0.0, 0.0, 1.0)

    def add_branch_tube(
        self,
        points,
        radii,
        sides_start: int,
        sides_end: int = None,
        root_flare: float = 0.0,
        flare_lobes: int = 5,
        uv_v_scale: float = 1.6,
        uv_u_scale: float = 1.4,
        phase: float = 0.0,
        cap_tip: bool = True,
        mat_idx: int = 0,
    ):
        """
        Build a tapered, UV-mapped, smoothly shaded organic branch tube along `points`.
        Supports optional fluted root flare at the base (first 20% of length).
        """
        if len(points) < 2:
            return
        sides = sides_start  # Keep uniform ring sides along one tube for clean quads & zero T-junctions
        rings = []
        v_coord = 0.0

        # Parallel-transport frame along the branch to avoid twist flips
        t0 = (points[1] - points[0]).normalized()
        ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
        u_vec = t0.cross(ref).normalized()
        v_vec = t0.cross(u_vec).normalized()

        n_pts = len(points)
        for i, (pt, rad) in enumerate(zip(points, radii)):
            frac = i / (n_pts - 1)
            if i > 0:
                seg = pt - points[i - 1]
                v_coord += seg.length / uv_v_scale
                t_cur = seg.normalized()
                if i < n_pts - 1:
                    t_next = (points[i + 1] - pt).normalized()
                    t_cur = (t_cur + t_next)
                    if t_cur.length > 1e-5:
                        t_cur.normalize()
                    else:
                        t_cur = seg.normalized()
                # Rotate frame minimally
                rot_axis = t0.cross(t_cur)
                if rot_axis.length > 1e-5:
                    ang = t0.angle(t_cur)
                    q = Matrix.Rotation(ang, 3, rot_axis.normalized())
                    u_vec = (q @ u_vec).normalized()
                    v_vec = t_cur.cross(u_vec).normalized()
                t0 = t_cur

            ring_verts = []
            ring_u = []
            u_reps = max(1.0, round((2.0 * math.pi * max(rad, 0.03)) / uv_u_scale))
            for s in range(sides):
                ang = 2.0 * math.pi * s / sides
                r_local = rad
                if root_flare > 0.0 and frac < 0.24:
                    f_t = (1.0 - frac / 0.24) ** 1.65
                    lobe = 0.65 + 0.35 * math.cos(ang * flare_lobes + 0.4)
                    r_local = rad * (1.0 + root_flare * f_t * lobe)
                p = pt + (u_vec * math.cos(ang) + v_vec * math.sin(ang)) * r_local
                # Clamp base ring onto ground z=0 cleanly when starting at ground level
                if i == 0 and pt.z <= 0.02:
                    p.z = 0.0
                v = self.bm.verts.new(p)
                self.vert_wind[v] = self._compute_wood_wind(p, phase=phase)
                ring_verts.append(v)
                ring_u.append((s / sides) * u_reps)
            rings.append((ring_verts, ring_u, v_coord, u_reps))

        for i in range(len(rings) - 1):
            rv0, ru0, vv0, ur0 = rings[i]
            rv1, ru1, vv1, ur1 = rings[i + 1]
            for s in range(sides):
                sn = (s + 1) % sides
                u0a = ru0[s]
                u0b = ur0 if sn == 0 else ru0[sn]
                u1a = ru1[s]
                u1b = ur1 if sn == 0 else ru1[sn]
                try:
                    f = self.bm.faces.new((rv0[s], rv0[sn], rv1[sn], rv1[s]))
                    f.smooth = True
                    f.material_index = mat_idx
                    uvs = [(u0a, vv0), (u0b, vv0), (u1b, vv1), (u1a, vv1)]
                    for lp, uv in zip(f.loops, uvs):
                        lp[self.uv_layer].uv = uv
                except ValueError:
                    pass

        if cap_tip and len(rings) >= 2:
            rv_last, ru_last, vv_last, ur_last = rings[-1]
            tip_dir = (points[-1] - points[-2]).normalized()
            tip_pos = points[-1] + tip_dir * max(0.02, radii[-1] * 1.4)
            v_tip = self.bm.verts.new(tip_pos)
            self.vert_wind[v_tip] = self._compute_wood_wind(tip_pos, phase=phase)
            for s in range(sides):
                sn = (s + 1) % sides
                try:
                    f = self.bm.faces.new((rv_last[s], rv_last[sn], v_tip))
                    f.smooth = True
                    f.material_index = mat_idx
                    u_a = ru_last[s]
                    u_b = ur_last if sn == 0 else ru_last[sn]
                    for lp, uv in zip(f.loops, [(u_a, vv_last), (u_b, vv_last), (0.5 * (u_a + u_b), vv_last + 0.1)]):
                        lp[self.uv_layer].uv = uv
                except ValueError:
                    pass

    def add_leaf_card(
        self,
        origin: Vector,
        forward: Vector,
        up_hint: Vector,
        length: float,
        width: float,
        quadrant: int,
        cluster_center: Vector,
        crown_center: Vector,
        arch: float = 0.14,
        cup: float = 0.10,
        flip_u: bool = False,
        phase: float = 0.5,
        mat_idx: int = 1,
        base_bend: float = None,
        min_z: float = 0.02,
    ):
        """
        Add a 6-vertex, 4-triangle gently arched & cupped leaf-sprig card mapped to one
        quadrant (0..3) of a 2x2 leaf atlas, with blended volumetric canopy normals and wind COLOR_0.
        """
        fwd = forward.normalized()
        right = fwd.cross(up_hint)
        if right.length < 1e-4:
            right = fwd.cross(Vector((1, 0, 0)))
        right.normalize()
        up = right.cross(fwd).normalized()

        # UV quadrant bounds with small inset to avoid neighbor bleed
        qx = quadrant % 2
        qy = quadrant // 2
        pad = 0.008
        u0, u1 = qx * 0.5 + pad, (qx + 1) * 0.5 - pad
        v0, v1 = qy * 0.5 + pad, (qy + 1) * 0.5 - pad
        if flip_u:
            u0, u1 = u1, u0
        u_mid = 0.5 * (u0 + u1)
        v_mid = 0.5 * (v0 + v1)

        # 6 vertices: 2 rows (mid, tip) + base row (actually 3 columns x 2? No: 2x3 = 6 verts -> 2 quads = 4 tris!)
        # Wait: let's do 3 rows along length (base=0, mid=0.5, tip=1.0) x 2 sides (left, right) = 6 verts, 4 tris
        # PLUS cup/arch! Actually a 3-column (left, spine, right) x 2-row (base, tip) also has 6 verts, 4 tris,
        # OR 3-row x 2-col arches lengthwise along the droop! Let's use 3-row x 2-col with slight twist/arch:
        hw = width * 0.5
        p_bl = origin - right * hw + up * (cup * hw)
        p_br = origin + right * hw + up * (cup * hw)
        p_ml = origin + fwd * (length * 0.5) - right * hw + up * (arch * length)
        p_mr = origin + fwd * (length * 0.5) + right * hw + up * (arch * length)
        p_tl = origin + fwd * length - right * hw + up * (arch * length * 0.25 - cup * hw * 0.6)
        p_tr = origin + fwd * length + right * hw + up * (arch * length * 0.25 - cup * hw * 0.6)

        pts = [p_bl, p_br, p_ml, p_mr, p_tl, p_tr]
        for p in pts:
            if p.z < min_z:
                p.z = min_z
        uvs_v = [(u0, v0), (u1, v0), (u0, v_mid), (u1, v_mid), (u0, v1), (u1, v1)]
        tip_factors = [0.0, 0.0, 0.55, 0.55, 1.0, 1.0]

        if base_bend is None:
            base_bend = self._compute_wood_wind(origin, phase=phase)[0]

        verts = []
        v_norms = []
        for p, tf in zip(pts, tip_factors):
            v = self.bm.verts.new(p)
            # Wind R rises from twig bend at base of card to 1.0 at outer leaf tips
            z_boost = max(0.0, min(1.0, p.z / self.approx_height))
            r_boost = max(0.0, min(1.0, math.hypot(p.x, p.y) / self.approx_radius))
            tip_target = min(1.0, 0.62 + 0.28 * z_boost + 0.22 * r_boost)
            bend_r = min(1.0, base_bend + (tip_target - base_bend) * tf + 0.14 * tf)
            self.vert_wind[v] = (bend_r, 0.0, 0.0, 1.0)
            verts.append(v)

            # Volumetric canopy normal: blend local cluster outward + overall crown outward + sky up
            n_cluster = (p - cluster_center)
            if n_cluster.length > 1e-4:
                n_cluster.normalize()
            else:
                n_cluster = Vector((0, 0, 1))
            n_crown = (p - crown_center)
            if n_crown.length > 1e-4:
                n_crown.normalize()
            else:
                n_crown = Vector((0, 0, 1))
            n_blend = (n_cluster * 0.50 + n_crown * 0.35 + Vector((0, 0, 0.25))).normalized()
            v_norms.append(n_blend)

        quads = [
            (0, 1, 3, 2),
            (2, 3, 5, 4),
        ]
        for q in quads:
            try:
                f = self.bm.faces.new(tuple(verts[i] for i in q))
                f.smooth = True
                f.material_index = mat_idx
                for lp, idx in zip(f.loops, q):
                    lp[self.uv_layer].uv = uvs_v[idx]
                self.foliage_normals[f] = [v_norms[idx] for idx in q]
            except ValueError:
                pass

    def add_grass_card(
        self,
        origin: Vector,
        yaw: float,
        tilt_out: float,
        height: float,
        width: float,
        strip_idx: int,
        segs: int = 3,
        droop: float = 0.28,
        flip_u: bool = False,
        phase: float = 0.0,
        mat_idx: int = 0,
    ):
        """
        Add a gracefully arching grass-blade-cluster card mapped to strip `strip_idx` (0..3)
        of the 4-strip grass atlas. Uses `segs * 2` triangles.
        """
        pad = 0.006
        u0 = strip_idx * 0.25 + pad
        u1 = (strip_idx + 1) * 0.25 - pad
        if flip_u:
            u0, u1 = u1, u0

        # Card faces perpendicular to radial yaw; arches outward along radial dir
        radial = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        tang = Vector((-math.sin(yaw), math.cos(yaw), 0.0))
        hw = width * 0.5

        rows = []
        for s in range(segs + 1):
            t = s / segs
            # Outward arch + slight droop near tip
            out_d = tilt_out * height * t + droop * height * (t ** 2.1)
            z = height * t * (1.0 - 0.14 * droop * (t ** 1.6))
            if s == 0:
                z = 0.0
            center = origin + radial * out_d + Vector((0.0, 0.0, z))
            # Slight taper in card width toward tip
            w_cur = hw * (1.0 - 0.12 * t)
            vl = self.bm.verts.new(center - tang * w_cur)
            vr = self.bm.verts.new(center + tang * w_cur)
            bend_r = 0.0 if s == 0 else min(1.0, t ** 1.45)
            self.vert_wind[vl] = (bend_r, 0.0, 0.0, 1.0)
            self.vert_wind[vr] = (bend_r, 0.0, 0.0, 1.0)
            # Almost-vertical upward normal (AAA grass technique) so double-sided blades shade evenly with zero dark backsides
            n_soft = (radial * 0.08 + Vector((0, 0, 1.0))).normalized()
            rows.append((vl, vr, t, n_soft))

        for s in range(segs):
            l0, r0, t0, n0 = rows[s]
            l1, r1, t1, n1 = rows[s + 1]
            try:
                f = self.bm.faces.new((l0, r0, r1, l1))
                f.smooth = True
                f.material_index = mat_idx
                for lp, uv in zip(f.loops, [(u0, t0), (u1, t0), (u1, t1), (u0, t1)]):
                    lp[self.uv_layer].uv = uv
                self.foliage_normals[f] = [n0, n0, n1, n1]
            except ValueError:
                pass

    def finalize_object(self) -> bpy.types.Object:
        """Convert bmesh to Blender mesh object with COLOR_0 and custom canopy split normals."""
        self.bm.normal_update()
        # Triangulate cleanly before exporting so exact triangle counts match and custom normals align
        # Capture per-face foliage normal lookup by vertex before triangulation
        vert_foliage_norm = {}
        for f, nlist in self.foliage_normals.items():
            for v, nvec in zip(f.verts, nlist):
                vert_foliage_norm[v] = nvec

        # Store wood smooth vertex normals before converting
        vert_wood_norm = {}
        for v in self.bm.verts:
            if v not in vert_foliage_norm:
                vert_wood_norm[v] = v.normal.copy()

        # Triangulate inside bmesh so loop order is exact
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:])

        # Record exact per-loop custom normals and linear wind colors after triangulation
        loop_normals = []
        loop_colors = []
        for f in self.bm.faces:
            for lp in f.loops:
                loop_colors.append(self.vert_wind.get(lp.vert, (0.0, 0.0, 0.0, 1.0)))
                if lp.vert in vert_foliage_norm:
                    loop_normals.append(vert_foliage_norm[lp.vert])
                else:
                    n = vert_wood_norm.get(lp.vert, lp.vert.normal)
                    loop_normals.append(n.normalized() if n.length > 1e-5 else Vector((0, 0, 1)))

        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        # Append materials
        if self.bark_mat is not None:
            mesh.materials.append(self.bark_mat)
        if self.leaf_mat is not None:
            mesh.materials.append(self.leaf_mat)

        # Create linear FLOAT_COLOR attribute "Color" and mark as active + render color for COLOR_0 export
        ca = mesh.color_attributes.new(name="Color", type='FLOAT_COLOR', domain='CORNER')
        for i, col in enumerate(loop_colors):
            ca.data[i].color = col
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0

        # Apply smooth canopy + wood split normals
        if len(loop_normals) == len(mesh.loops):
            mesh.normals_split_custom_set(loop_normals)

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj


def export_glb(obj: bpy.types.Object, out_path: str):
    """Export single object to .glb: Y-up, 1u=1m, textures embedded, COLOR_0 active, NO Draco."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color='NAME',
        export_vertex_color_name='Color',
        export_all_vertex_colors=False,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_jpeg_quality=82,
        export_draco_mesh_compression_enable=False,
    )
    kb = os.path.getsize(out_path) / 1024.0
    tris = len(obj.data.polygons)
    print(f"Exported {out_path}: {tris} tris, {kb:.1f} KB")
    return tris, kb
