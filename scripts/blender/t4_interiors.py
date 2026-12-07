"""
Build T4 Interior & Furniture batch: church_pew, school_desk, bed, door (with exact node `Leaf`).

Usage:
    blender -b --python scripts/blender/t4_interiors.py
"""

import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets", "models")

if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from t4_helpers import (
    add_box,
    add_cyl,
    add_extruded_poly_x,
    add_lathe,
    add_tube_path,
    bmesh_to_object,
    clear_scene,
    export_objects_glb,
    make_pbr_mat,
    make_tex_mat,
)


# ============================================================================
# 5. CHURCH_PEW: ~3.0 m long worn oak church pew (faces -Y -> +Z in glTF)
# ============================================================================

def build_church_pew():
    clear_scene()
    m_oak = make_tex_mat("Oak_Pew", "wood_oak_worn", roughness=0.56, normal_strength=0.65)
    mats = [m_oak]

    bm = bmesh.new()

    # Total width 3.0m (X: -1.50..+1.50), depth ~0.60m (Y: -0.30..+0.30), height ~0.95m
    # Carved scrolled wooden end cheeks at X = -1.46 and X = +1.46
    cheek_yz = [
        (-0.28, 0.00), (0.28, 0.00), (0.28, 0.08),
        (0.24, 0.14), (0.26, 0.44), (0.31, 0.84),
        (0.28, 0.94), (0.18, 0.97), (0.12, 0.90),
        (0.10, 0.64), (-0.18, 0.62), (-0.26, 0.56),
        (-0.27, 0.44), (-0.23, 0.36), (-0.25, 0.08),
    ]
    for sx in (-1, 1):
        x0 = sx * 1.44 - 0.035
        x1 = sx * 1.44 + 0.035
        add_extruded_poly_x(bm, cheek_yz, x0, x1, mat_idx=0, smooth=False)
        # Foot plinth pad & sculpted top armrest cap on each end cheek
        add_box(bm, (sx * 1.44, 0.0, 0.03), (0.11, 0.60, 0.06), 0, bevel=0.01)
        add_box(bm, (sx * 1.44, -0.04, 0.63), (0.10, 0.42, 0.045), 0, bevel=0.012)
        add_box(bm, (sx * 1.44, 0.21, 0.95), (0.10, 0.16, 0.055), 0, bevel=0.015)

    # Central under-seat support leg (X = 0)
    add_box(bm, (0.0, -0.02, 0.21), (0.06, 0.44, 0.42), 0, bevel=0.008)
    add_box(bm, (0.0, -0.02, 0.025), (0.10, 0.50, 0.05), 0, bevel=0.008)

    # Contoured wooden bench seat (slight 3 deg recline, bullnose front edge)
    add_box(bm, (0.0, -0.02, 0.445), (2.86, 0.44, 0.045), 0, bevel=0.014, rot_euler=(-0.05, 0.0, 0.0))
    # Under-seat apron stretcher rail
    add_box(bm, (0.0, -0.18, 0.37), (2.86, 0.04, 0.09), 0, bevel=0.006)
    add_box(bm, (0.0, 0.14, 0.37), (2.86, 0.04, 0.09), 0, bevel=0.006)

    # Reclined panelled wooden backrest (tilted ~11 deg toward +Y)
    back_tilt = -0.19
    add_box(bm, (0.0, 0.21, 0.68), (2.86, 0.04, 0.46), 0, bevel=0.008, rot_euler=(back_tilt, 0.0, 0.0))
    # Moulded top cap rail along backrest
    add_box(bm, (0.0, 0.255, 0.92), (2.88, 0.075, 0.055), 0, bevel=0.014, rot_euler=(back_tilt, 0.0, 0.0))
    # 4 recessed decorative vertical stiles on front/back of backrest for authentic paneled woodwork
    for rx in (-0.95, -0.32, 0.32, 0.95):
        add_box(bm, (rx, 0.20, 0.68), (0.055, 0.055, 0.42), 0, bevel=0.006, rot_euler=(back_tilt, 0.0, 0.0))

    # Rear hymnbook rack shelf & lip on back face (+Y) + low kneeler bar
    add_box(bm, (0.0, 0.30, 0.70), (2.72, 0.09, 0.022), 0, bevel=0.004)
    add_box(bm, (0.0, 0.34, 0.74), (2.72, 0.02, 0.085), 0, bevel=0.004)
    add_box(bm, (0.0, 0.26, 0.13), (2.78, 0.12, 0.035), 0, bevel=0.008)

    obj = bmesh_to_object(bm, "church_pew", mats, uv_scale=0.85)
    export_objects_glb([obj], os.path.join(OUT_DIR, "church_pew.glb"))


# ============================================================================
# 6. SCHOOL_DESK: vintage wood & tubular-steel school desk with chair attached
# ============================================================================

def build_school_desk():
    clear_scene()
    m_wood = make_tex_mat("Wood_SchoolDesk", "wood_oak_worn", roughness=0.52, normal_strength=0.45, tint=(1.25, 1.15, 0.95))
    m_metal = make_tex_mat("Steel_SchoolDesk", "metal_cast_worn", roughness=0.44, metallic=0.82, use_normal=False)
    mats = [m_wood, m_metal]
    WD, MT = 0, 1

    bm = bmesh.new()

    # Desk sits toward front (-Y: -0.44..-0.02), attached chair sits behind (+Y: 0.08..0.44)
    # Faces -Y (+Z in glTF): student sits facing -Y (forward).
    r_tube = 0.015

    # Continuous left & right tubular steel sled frame (X = -0.26 and X = +0.26)
    for sx in (-1, 1):
        x = sx * 0.26
        # Floor runner with upturned front desk leg and rear chair leg
        runner_pts = [
            (x, -0.35, 0.71),   # top of front desk leg
            (x, -0.35, 0.05),
            (x, -0.31, 0.016),  # floor runner front
            (x,  0.34, 0.016),  # floor runner back
            (x,  0.37, 0.05),
            (x,  0.32, 0.43),   # chair rear support under seat
            (x,  0.14, 0.43),   # under seat front
            (x,  0.11, 0.016),  # vertical strut down to runner
        ]
        add_tube_path(bm, runner_pts, r_tube, segs=8, mat_idx=MT)
        # Front-to-rear desk upper support bar under book cubby
        add_tube_path(bm, [(x, -0.35, 0.61), (x, -0.06, 0.61), (x, -0.06, 0.71)], r_tube * 0.9, segs=8, mat_idx=MT)
        # Chair backrest curved steel spine bar rising from seat rear
        back_x = sx * 0.15
        add_tube_path(bm, [
            (back_x, 0.24, 0.42),
            (back_x, 0.37, 0.45),
            (back_x, 0.41, 0.56),
            (back_x, 0.43, 0.76),
        ], r_tube * 0.85, segs=8, mat_idx=MT)

    # Crossbar braces connecting left & right steel runners
    add_cyl(bm, (-0.26, -0.22, 0.016), (0.26, -0.22, 0.016), r_tube * 0.85, r_tube * 0.85, 8, MT)
    add_cyl(bm, (-0.26,  0.22, 0.016), (0.26,  0.22, 0.016), r_tube * 0.85, r_tube * 0.85, 8, MT)
    add_cyl(bm, (-0.26,  0.24, 0.42),  (0.26,  0.24, 0.42),  r_tube * 0.85, r_tube * 0.85, 8, MT)

    # Open wooden book cubby box under desktop (Y: -0.40..-0.04, Z: 0.61..0.72)
    add_box(bm, (0.0, -0.22, 0.615), (0.56, 0.35, 0.02), WD, bevel=0.004)   # cubby floor
    add_box(bm, (-0.27, -0.22, 0.67), (0.02, 0.35, 0.11), WD, bevel=0.004)  # left wall
    add_box(bm, ( 0.27, -0.22, 0.67), (0.02, 0.35, 0.11), WD, bevel=0.004)  # right wall
    add_box(bm, (0.0, -0.39, 0.67), (0.56, 0.02, 0.11), WD, bevel=0.004)    # front closed wall (open toward student +Y!)

    # Beveled hardwood desktop with slight ergonomic tilt (higher toward front -Y) + raised pencil ledge
    add_box(bm, (0.0, -0.22, 0.745), (0.64, 0.44, 0.028), WD, bevel=0.009, rot_euler=(0.06, 0.0, 0.0))
    add_box(bm, (0.0, -0.39, 0.770), (0.56, 0.018, 0.010), WD, bevel=0.003)  # pencil rail

    # Contoured vintage plywood chair seat & curved backrest
    add_box(bm, (0.0, 0.23, 0.448), (0.40, 0.36, 0.024), WD, bevel=0.009, rot_euler=(-0.04, 0.0, 0.0))
    # 3-segment gently curved backrest wrapping around student's back
    add_box(bm, (0.0,   0.415, 0.72), (0.20, 0.020, 0.17), WD, bevel=0.007, rot_euler=(-0.10, 0.0, 0.0))
    add_box(bm, (-0.15, 0.398, 0.72), (0.12, 0.020, 0.17), WD, bevel=0.007, rot_euler=(-0.10, 0.0, 0.28))
    add_box(bm, ( 0.15, 0.398, 0.72), (0.12, 0.020, 0.17), WD, bevel=0.007, rot_euler=(-0.10, 0.0, -0.28))

    obj = bmesh_to_object(bm, "school_desk", mats, uv_scale=1.4)
    export_objects_glb([obj], os.path.join(OUT_DIR, "school_desk.glb"))


# ============================================================================
# 7. BED: single wooden bed with mattress, plump pillow & crumpled blanket
# ============================================================================

def build_bed():
    clear_scene()
    m_wood = make_tex_mat("Wood_Bed", "wood_oak_worn", roughness=0.58, normal_strength=0.60)
    m_sheet = make_tex_mat("Sheet_Bed", "enamel_worn", roughness=0.90, use_normal=False)
    m_blanket = make_tex_mat("Blanket_Bed", "fabric_blanket", roughness=0.92, use_normal=False)
    mats = [m_wood, m_sheet, m_blanket]
    WD, SH, BL = 0, 1, 2

    bm = bmesh.new()

    # Single bed: W=1.06m (X: -0.53..+0.53), L=2.08m (Y: -1.04..+1.04)
    # Headboard at +Y (+1.02), Footboard at -Y (-1.02) so front view (-Y) shows the whole bed!
    bw, bl = 1.06, 2.04

    # 4 corner wooden posts resting at z=0
    for sx in (-1, 1):
        # Headboard tall posts (z=0..0.98)
        add_box(bm, (sx * 0.50,  1.00, 0.49), (0.075, 0.075, 0.98), WD, bevel=0.012)
        add_box(bm, (sx * 0.50,  1.00, 0.99), (0.095, 0.095, 0.04), WD, bevel=0.012)
        # Footboard shorter posts (z=0..0.64)
        add_box(bm, (sx * 0.50, -1.00, 0.32), (0.075, 0.075, 0.64), WD, bevel=0.012)
        add_box(bm, (sx * 0.50, -1.00, 0.65), (0.095, 0.095, 0.04), WD, bevel=0.012)
        # Side rails
        add_box(bm, (sx * 0.50, 0.0, 0.30), (0.04, 1.94, 0.16), WD, bevel=0.008)

    # Headboard horizontal panel + top moulded rail + 3 vertical stiles
    add_box(bm, (0.0, 1.00, 0.62), (0.94, 0.04, 0.56), WD, bevel=0.008)
    add_box(bm, (0.0, 1.00, 0.92), (0.98, 0.065, 0.055), WD, bevel=0.012)
    # Footboard panel + cap rail
    add_box(bm, (0.0, -1.00, 0.42), (0.94, 0.04, 0.34), WD, bevel=0.008)
    add_box(bm, (0.0, -1.00, 0.60), (0.98, 0.065, 0.05), WD, bevel=0.012)

    # Soft rounded mattress (X: -0.47..+0.47, Y: -0.96..+0.96, Z: 0.28..0.50)
    add_box(bm, (0.0, 0.0, 0.39), (0.95, 1.93, 0.22), SH, bevel=0.045, bevel_segs=2, smooth=True)

    # Sculpted plump creased pillow near headboard (centered at Y = +0.70, Z = 0.56)
    nx_p, ny_p = 8, 6
    p_verts_top = []
    p_verts_bot = []
    pw, pd = 0.64, 0.40
    for iy in range(ny_p + 1):
        vy = -1.0 + 2.0 * (iy / ny_p)
        row_t, row_b = [], []
        for ix in range(nx_p + 1):
            vx = -1.0 + 2.0 * (ix / nx_p)
            # Soft pillow dome profile with gentle head depression in center & corner puffs
            edge_env = max(0.0, (1.0 - vx * vx * 0.92) * (1.0 - vy * vy * 0.92)) ** 0.55
            indent = -0.022 * math.exp(-(vx * vx * 2.5 + vy * vy * 3.0))
            crease = 0.006 * math.sin(vx * 5.0 + vy * 3.2) * edge_env
            z_mid = 0.525
            h_top = 0.105 * edge_env + indent + crease
            h_bot = 0.035 * edge_env
            x = vx * pw * 0.5 + 0.02 * math.sin(vy * 2.0)  # slight casual skew
            y = 0.70 + vy * pd * 0.5 + 0.02 * vx
            row_t.append(bm.verts.new((x, y, z_mid + h_top)))
            row_b.append(bm.verts.new((x, y, z_mid - h_bot)))
        p_verts_top.append(row_t)
        p_verts_bot.append(row_b)

    for iy in range(ny_p):
        for ix in range(nx_p):
            ft = bm.faces.new((p_verts_top[iy][ix], p_verts_top[iy][ix + 1], p_verts_top[iy + 1][ix + 1], p_verts_top[iy + 1][ix]))
            ft.material_index = SH; ft.smooth = True
            fb = bm.faces.new((p_verts_bot[iy][ix], p_verts_bot[iy + 1][ix], p_verts_bot[iy + 1][ix + 1], p_verts_bot[iy][ix + 1]))
            fb.material_index = SH; fb.smooth = True
    # Stitch pillow perimeter seam
    for ix in range(nx_p):
        for r_idx, flip in [(0, False), (ny_p, True)]:
            q = (p_verts_bot[r_idx][ix], p_verts_bot[r_idx][ix + 1], p_verts_top[r_idx][ix + 1], p_verts_top[r_idx][ix])
            f = bm.faces.new(tuple(reversed(q)) if flip else q); f.material_index = SH; f.smooth = True
    for iy in range(ny_p):
        for c_idx, flip in [(0, True), (nx_p, False)]:
            q = (p_verts_bot[iy][c_idx], p_verts_bot[iy + 1][c_idx], p_verts_top[iy + 1][c_idx], p_verts_top[iy][c_idx])
            f = bm.faces.new(tuple(reversed(q)) if flip else q); f.material_index = SH; f.smooth = True

    # Organically crumpled, draped blanket covering lower ~70% of bed & hanging softly over both sides
    # Grid spans u in [-1..1] across width (including side overhangs!) and v in [0..1] from foot to folded-back top
    nu, nv = 13, 13
    b_top = []
    b_bot = []
    thick = 0.022
    for iv in range(nv + 1):
        v = iv / nv  # 0 at foot (-Y), 1 near pillow (+Y)
        row_t, row_b = [], []
        for iu in range(nu + 1):
            u = -1.0 + 2.0 * (iu / nu)  # -1..+1 across bed width + drape
            # Diagonal pulled-back top edge (right side pulled further back like someone just got out of bed!)
            y_max = 0.46 - 0.24 * max(0.0, u + 0.15) + 0.06 * math.sin(u * 4.2)
            y_min = -0.95 + 0.03 * math.sin(u * 3.5)
            y = y_min + v * (y_max - y_min)

            # Map u into mattress top (|u| <= 0.72) and overhanging side drape (|u| > 0.72)
            au = abs(u)
            sgn = -1.0 if u < 0 else 1.0
            if au <= 0.72:
                x = (u / 0.72) * 0.485
                z_base = 0.510
            else:
                over = (au - 0.72) / 0.28  # 0 at mattress edge -> 1 at hanging hem
                # Smoothly drape over mattress edge and hang down past side rail
                x = sgn * (0.485 + 0.055 * math.sin(over * math.pi * 0.55) + 0.018 * math.sin(v * 9.0 + sgn))
                z_base = 0.510 - 0.25 * (over ** 1.35)

            # Natural crumpled fabric folds & bunched ridge near pulled-back top edge (v > 0.75)
            crumple = (
                0.024 * math.sin(u * 5.8 + v * 7.2) * math.cos(v * 4.5 - u * 2.1)
                + 0.015 * math.sin(u * 11.0 - v * 9.0)
            )
            # Extra bunched-up roll along the turned-back top edge
            bunch = 0.052 * math.exp(-((v - 0.90) / 0.11) ** 2) * (0.7 + 0.4 * math.sin(u * 6.5))
            if au > 0.78:
                crumple *= 0.45
                bunch *= 0.45

            z = z_base + crumple + bunch
            row_t.append(bm.verts.new((x, y, z + thick * 0.5)))
            row_b.append(bm.verts.new((x, y, z - thick * 0.5)))
        b_top.append(row_t)
        b_bot.append(row_b)

    for iv in range(nv):
        for iu in range(nu):
            ft = bm.faces.new((b_top[iv][iu], b_top[iv][iu + 1], b_top[iv + 1][iu + 1], b_top[iv + 1][iu]))
            ft.material_index = BL; ft.smooth = True
            fb = bm.faces.new((b_bot[iv][iu], b_bot[iv + 1][iu], b_bot[iv + 1][iu + 1], b_bot[iv][iu + 1]))
            fb.material_index = BL; fb.smooth = True
    # Close blanket rim edges
    for iu in range(nu):
        for r_idx, flip in [(0, False), (nv, True)]:
            q = (b_bot[r_idx][iu], b_bot[r_idx][iu + 1], b_top[r_idx][iu + 1], b_top[r_idx][iu])
            f = bm.faces.new(tuple(reversed(q)) if flip else q); f.material_index = BL; f.smooth = True
    for iv in range(nv):
        for c_idx, flip in [(0, True), (nu, False)]:
            q = (b_bot[iv][c_idx], b_bot[iv + 1][c_idx], b_top[iv + 1][c_idx], b_top[iv][c_idx])
            f = bm.faces.new(tuple(reversed(q)) if flip else q); f.material_index = BL; f.smooth = True

    obj = bmesh_to_object(bm, "bed", mats, uv_scale=1.1, mat_scales={WD: 0.9, SH: 1.0, BL: 1.5})
    export_objects_glb([obj], os.path.join(OUT_DIR, "bed.glb"))


# ============================================================================
# 8. DOOR: Wooden paneled door in frame, separate `Leaf` node pivoted on hinge
# ============================================================================

def build_door():
    clear_scene()
    m_wood = make_tex_mat("Wood_Door", "wood_oak_worn", roughness=0.55, normal_strength=0.65)
    m_frame = make_tex_mat("Frame_Door", "wood_oak_worn", roughness=0.62, normal_strength=0.55, tint=(0.78, 0.74, 0.70))
    m_brass = make_pbr_mat("Brass_Door", (0.76, 0.58, 0.24), roughness=0.28, metallic=0.92)
    mats_frame = [m_frame, m_brass]
    mats_leaf = [m_wood, m_brass]

    # Door opening: W = 0.86m (X: -0.43..+0.43), H = 2.08m (Z: 0.02..2.10)
    # Hinge edge sits strictly at X = -0.425, Y = 0.0, Z = 0.0!
    hinge_x = -0.425

    # --- Node 1: DoorFrame (origin at ground center 0, 0, 0) ---
    bm_f = bmesh.new()
    # Threshold sill plate resting on z=0
    add_box(bm_f, (0.0, 0.0, 0.012), (0.96, 0.16, 0.024), 0, bevel=0.004)
    # Left & Right jambs + Top header jamb
    add_box(bm_f, (-0.465, 0.0, 1.08), (0.07, 0.14, 2.16), 0, bevel=0.008)
    add_box(bm_f, ( 0.465, 0.0, 1.08), (0.07, 0.14, 2.16), 0, bevel=0.008)
    add_box(bm_f, ( 0.0,   0.0, 2.125), (1.00, 0.14, 0.07), 0, bevel=0.008)
    # Moulded architrave casing trim on both front (-Y) and back (+Y) sides
    for sy in (-0.075, 0.075):
        add_box(bm_f, (-0.505, sy, 1.11), (0.095, 0.024, 2.22), 0, bevel=0.006)
        add_box(bm_f, ( 0.505, sy, 1.11), (0.095, 0.024, 2.22), 0, bevel=0.006)
        add_box(bm_f, ( 0.0,   sy, 2.18), (1.105, 0.024, 0.095), 0, bevel=0.006)
    # 3 Brass barrel hinges positioned right along hinge_x = -0.425
    for hz in (0.30, 1.08, 1.84):
        add_cyl(bm_f, (hinge_x, -0.026, hz - 0.045), (hinge_x, -0.026, hz + 0.045), 0.010, 0.010, 8, 1)

    obj_frame = bmesh_to_object(bm_f, "DoorFrame", mats_frame, uv_scale=0.85, origin=(0, 0, 0))

    # --- Node 2: `Leaf` (EXACT name, origin strictly on hinge edge at (-0.425, 0, 0)) ---
    bm_l = bmesh.new()
    # Built in world coords first, then shifted to origin=(hinge_x, 0.0, 0.0) so local X=0 is hinge edge!
    # Door leaf spans X: -0.425..+0.425 (width 0.85m), Z: 0.028..2.085 (height 2.057m), thickness 0.046m
    # Core inner panel slab (recessed)
    add_box(bm_l, (0.0, 0.0, 1.056), (0.83, 0.020, 2.03), 0)
    # Vertical stiles (slightly proud of horizontal rails by 2mm so zero coplanar Z-fighting!)
    add_box(bm_l, (-0.365, 0.0, 1.056), (0.12, 0.048, 2.056), 0, bevel=0.006)
    add_box(bm_l, ( 0.365, 0.0, 1.056), (0.12, 0.048, 2.056), 0, bevel=0.006)
    add_box(bm_l, ( 0.0,   0.0, 1.056), (0.09, 0.042, 1.84),  0, bevel=0.005)
    # Horizontal rails spanning cleanly BETWEEN the left & right stiles (width 0.612m -> zero overlap!)
    add_box(bm_l, (0.0, 0.0, 0.125), (0.612, 0.045, 0.195), 0, bevel=0.006)
    add_box(bm_l, (0.0, 0.0, 0.94),  (0.612, 0.045, 0.15),  0, bevel=0.006)
    add_box(bm_l, (0.0, 0.0, 1.56),  (0.612, 0.045, 0.11),  0, bevel=0.006)
    add_box(bm_l, (0.0, 0.0, 2.025), (0.612, 0.045, 0.12),  0, bevel=0.006)

    # 6 Beveled raised inset wood panels (left & right columns x 3 rows)
    for px in (-0.175, 0.175):
        for pz, ph in [(0.54, 0.54), (1.26, 0.42), (1.79, 0.28)]:
            add_box(bm_l, (px, 0.0, pz), (0.21, 0.034, ph), 0, bevel=0.007)

    # Brass escutcheon plates + lever handles on BOTH front (-Y) and back (+Y) near latch edge (X = +0.345)
    hx, hz = 0.345, 0.96
    for sy in (-1, 1):
        # Backplate
        add_box(bm_l, (hx, sy * 0.026, hz - 0.02), (0.042, 0.008, 0.16), 1, bevel=0.003)
        # Handle spindle + ergonomic curved brass lever pointing inward toward center
        add_cyl(bm_l, (hx, sy * 0.026, hz + 0.02), (hx, sy * 0.072, hz + 0.02), 0.010, 0.010, 8, 1)
        add_cyl(bm_l, (hx + 0.01, sy * 0.072, hz + 0.02), (hx - 0.11, sy * 0.072, hz + 0.02), 0.011, 0.008, 8, 1)

    obj_leaf = bmesh_to_object(bm_l, "Leaf", mats_leaf, uv_scale=0.85, origin=(hinge_x, 0.0, 0.0))
    # Parent Leaf to DoorFrame while preserving hinge-edge local translation (-0.425, 0, 0)
    obj_leaf.parent = obj_frame

    export_objects_glb([obj_frame, obj_leaf], os.path.join(OUT_DIR, "door.glb"))


def main():
    build_church_pew()
    build_school_desk()
    build_bed()
    build_door()


if __name__ == "__main__":
    main()
