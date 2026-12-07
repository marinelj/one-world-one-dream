"""
Build T4 Architecture & Street batch: house_1, house_2, street_lamp, church_arch.

Usage:
    blender -b --python scripts/blender/t4_architecture.py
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
    add_extruded_poly_y,
    add_lathe,
    add_tube_path,
    bmesh_to_object,
    clear_scene,
    export_objects_glb,
    make_emissive_mat,
    make_pbr_mat,
    make_tex_mat,
)


def add_framed_window(bm, center, width, height, face_dir, trim_mat, win_mat, shutter_mat=None):
    """
    Build a realistic recessed window with outer casing, projecting sill, cross mullions,
    and emissive `Window` glass pane. `face_dir` in ('-Y', '+Y', '-X', '+X').
    """
    cx, cy, cz = center
    fw = 0.085  # frame thickness
    fd = 0.10   # frame depth

    if face_dir in ('-Y', '+Y'):
        sgn = -1.0 if face_dir == '-Y' else 1.0
        # Glass pane recessed slightly
        add_box(bm, (cx, cy + sgn * 0.015, cz), (width - fw * 1.4, 0.03, height - fw * 1.4), win_mat)
        # Outer frame rails (top, bottom, left, right)
        add_box(bm, (cx, cy + sgn * 0.04, cz + height * 0.5 - fw * 0.5), (width + 0.04, fd, fw), trim_mat, bevel=0.01)
        add_box(bm, (cx, cy + sgn * 0.065, cz - height * 0.5 + fw * 0.4), (width + 0.14, fd + 0.06, fw * 0.85), trim_mat, bevel=0.01)  # projecting sill
        add_box(bm, (cx - width * 0.5 + fw * 0.5, cy + sgn * 0.04, cz), (fw, fd, height - fw), trim_mat, bevel=0.008)
        add_box(bm, (cx + width * 0.5 - fw * 0.5, cy + sgn * 0.04, cz), (fw, fd, height - fw), trim_mat, bevel=0.008)
        # Cross mullions
        add_box(bm, (cx, cy + sgn * 0.035, cz + 0.04), (width - fw * 1.6, 0.035, 0.035), trim_mat)
        add_box(bm, (cx, cy + sgn * 0.035, cz), (0.035, 0.035, height - fw * 1.6), trim_mat)
        if shutter_mat is not None:
            sw = width * 0.34
            add_box(bm, (cx - width * 0.5 - sw * 0.5 - 0.02, cy + sgn * 0.035, cz), (sw, 0.04, height - 0.04), shutter_mat, bevel=0.008)
            add_box(bm, (cx + width * 0.5 + sw * 0.5 + 0.02, cy + sgn * 0.035, cz), (sw, 0.04, height - 0.04), shutter_mat, bevel=0.008)
    else:
        sgn = -1.0 if face_dir == '-X' else 1.0
        add_box(bm, (cx + sgn * 0.015, cy, cz), (0.03, width - fw * 1.4, height - fw * 1.4), win_mat)
        add_box(bm, (cx + sgn * 0.04, cy, cz + height * 0.5 - fw * 0.5), (fd, width + 0.04, fw), trim_mat, bevel=0.01)
        add_box(bm, (cx + sgn * 0.065, cy, cz - height * 0.5 + fw * 0.4), (fd + 0.06, width + 0.14, fw * 0.85), trim_mat, bevel=0.01)
        add_box(bm, (cx + sgn * 0.04, cy - width * 0.5 + fw * 0.5, cz), (fd, fw, height - fw), trim_mat, bevel=0.008)
        add_box(bm, (cx + sgn * 0.04, cy + width * 0.5 - fw * 0.5, cz), (fd, fw, height - fw), trim_mat, bevel=0.008)
        add_box(bm, (cx + sgn * 0.035, cy, cz + 0.04), (0.035, width - fw * 1.6, 0.035), trim_mat)
        add_box(bm, (cx + sgn * 0.035, cy, cz), (0.035, 0.035, height - fw * 1.6), trim_mat)


# ============================================================================
# 1. HOUSE_1: 2-story classic clapboard suburban house with porch & chimney
# ============================================================================

def build_house_1():
    clear_scene()
    m_siding = make_tex_mat("Siding_House1", "siding_cream", roughness=0.78, normal_strength=0.65)
    m_roof = make_tex_mat("Roof_House1", "roof_shingles", roughness=0.84, normal_strength=0.75)
    m_brick = make_tex_mat("Brick_House1", "brick_aged", roughness=0.86, use_normal=False)
    m_trim = make_pbr_mat("Trim_House1", (0.76, 0.74, 0.69), roughness=0.62)
    m_dark = make_pbr_mat("WoodDark_House1", (0.16, 0.11, 0.08), roughness=0.58)
    m_window = make_emissive_mat("Window", (0.95, 0.80, 0.48), (1.0, 0.74, 0.34), strength=2.6, roughness=0.14)
    mats = [m_siding, m_roof, m_brick, m_trim, m_dark, m_window]
    SID, ROF, BRK, TRM, DRK, WIN = 0, 1, 2, 3, 4, 5

    bm = bmesh.new()

    # Main body dimensions: W=8.8m (X: -4.4..4.4), D=6.2m (Y: -2.2..4.0), Porch extends to Y=-4.0 (total ~8.8 x 8.0m)
    w, y_front, y_back = 8.8, -2.2, 4.0
    yc = 0.5 * (y_front + y_back)
    d = y_back - y_front
    z_fnd = 0.46
    z_eave = 5.30
    z_ridge = 7.75

    # Foundation plinth (aged brick/stone base)
    add_box(bm, (0.0, yc, z_fnd * 0.5), (w + 0.14, d + 0.14, z_fnd), BRK, bevel=0.02)

    # Main 2-story walls
    add_box(bm, (0.0, yc, 0.5 * (z_fnd + z_eave)), (w, d, z_eave - z_fnd), SID, bevel=0.015)

    # Corner vertical trim boards & horizontal belt course
    for sx in (-1, 1):
        for sy in (y_front, y_back):
            add_box(bm, (sx * (w * 0.5 - 0.04), sy + (-0.03 if sy == y_front else 0.03), 0.5 * (z_fnd + z_eave)),
                    (0.16, 0.10, z_eave - z_fnd), TRM)

    # Gable triangles on left & right ends (ridge runs along X)
    gable_yz = [(y_front, z_eave), (y_back, z_eave), (yc, z_ridge)]
    add_extruded_poly_x(bm, gable_yz, -w * 0.5, -w * 0.5 + 0.25, SID)
    add_extruded_poly_x(bm, gable_yz, w * 0.5 - 0.25, w * 0.5, SID)

    # Pitched roof slopes with generous overhanging eaves
    oh_x, oh_y = 0.45, 0.48
    half_span = d * 0.5 + oh_y
    rise = z_ridge - z_eave
    slope_ang = math.atan2(rise, d * 0.5)
    slope_len = math.hypot(half_span, half_span * (rise / (d * 0.5)))
    roof_thick = 0.18

    # Front slope (-Y side) & Back slope (+Y side)
    mid_z_r = z_ridge - 0.5 * half_span * (rise / (d * 0.5)) + 0.08
    add_box(bm, (0.0, yc - half_span * 0.5, mid_z_r), (w + oh_x * 2, slope_len, roof_thick), ROF,
            bevel=0.02, rot_euler=(slope_ang, 0.0, 0.0))
    add_box(bm, (0.0, yc + half_span * 0.5, mid_z_r), (w + oh_x * 2, slope_len, roof_thick), ROF,
            bevel=0.02, rot_euler=(-slope_ang, 0.0, 0.0))
    # Ridge cap
    add_box(bm, (0.0, yc, z_ridge + 0.12), (w + oh_x * 2 + 0.04, 0.28, 0.16), ROF, bevel=0.02)
    # Front/back fascia & gutter lip
    eave_z_edge = z_eave - oh_y * (rise / (d * 0.5)) + 0.05
    add_box(bm, (0.0, y_front - oh_y, eave_z_edge), (w + oh_x * 2, 0.12, 0.18), TRM)
    add_box(bm, (0.0, y_back + oh_y, eave_z_edge), (w + oh_x * 2, 0.12, 0.18), TRM)

    # Tall weathered brick chimney on right gable wall (+X side)
    ch_x = w * 0.5 + 0.28
    ch_y = yc - 0.35
    add_box(bm, (ch_x, ch_y, 3.2), (0.88, 1.10, 6.4), BRK, bevel=0.02)
    add_box(bm, (ch_x, ch_y, 7.25), (0.72, 0.88, 2.2), BRK, bevel=0.02)
    add_box(bm, (ch_x, ch_y, 8.42), (0.86, 1.02, 0.16), BRK, bevel=0.02)  # corbeled cap
    add_cyl(bm, (ch_x, ch_y - 0.16, 8.48), (ch_x, ch_y - 0.16, 8.78), 0.11, 0.10, 8, DRK)
    add_cyl(bm, (ch_x, ch_y + 0.16, 8.48), (ch_x, ch_y + 0.16, 8.78), 0.11, 0.10, 8, DRK)

    # Covered front porch (Y: -4.0..-2.2, X: -3.5..3.5)
    pw = 7.0
    py0, py1 = -4.0, y_front
    pyc = 0.5 * (py0 + py1)
    pd = py1 - py0
    # Porch deck + skirting
    add_box(bm, (0.0, pyc, z_fnd * 0.5), (pw, pd, z_fnd), BRK, bevel=0.02)
    add_box(bm, (0.0, pyc, z_fnd + 0.04), (pw + 0.12, pd + 0.10, 0.09), DRK, bevel=0.01)

    # Porch steps centered at X = -1.1 (leading to front door)
    st_x = -1.1
    for si in range(3):
        sh = z_fnd * (3 - si) / 3.0
        sy = py0 - 0.16 - si * 0.28
        add_box(bm, (st_x, sy, sh * 0.5), (1.70, 0.30, sh), BRK, bevel=0.012)
        add_box(bm, (st_x, sy - 0.01, sh + 0.02), (1.76, 0.33, 0.045), DRK, bevel=0.008)

    # 4 porch columns + beam + sloped porch roof
    col_xs = [-3.3, -1.95, -0.25, 3.3]
    z_p_top = 3.02
    for cx in col_xs:
        add_box(bm, (cx, py0 + 0.14, z_fnd + 0.16), (0.24, 0.24, 0.24), TRM, bevel=0.012)
        add_box(bm, (cx, py0 + 0.14, 0.5 * (z_fnd + 0.25 + z_p_top)), (0.16, 0.16, z_p_top - z_fnd - 0.25), TRM, bevel=0.01)
        add_box(bm, (cx, py0 + 0.14, z_p_top - 0.08), (0.24, 0.24, 0.16), TRM, bevel=0.01)
    # Porch header beam
    add_box(bm, (0.0, py0 + 0.14, z_p_top + 0.10), (pw + 0.12, 0.22, 0.22), TRM, bevel=0.01)
    # Porch railing (left & right of stairs)
    for rx0, rx1 in [(-3.3, -1.95), (-0.25, 3.3)]:
        rc = 0.5 * (rx0 + rx1)
        rl = rx1 - rx0
        add_box(bm, (rc, py0 + 0.14, z_fnd + 0.88), (rl, 0.08, 0.07), TRM, bevel=0.008)
        add_box(bm, (rc, py0 + 0.14, z_fnd + 0.20), (rl, 0.06, 0.06), TRM)
        n_bal = max(2, int(rl / 0.34))
        for bi in range(1, n_bal):
            bx = rx0 + rl * (bi / n_bal)
            add_box(bm, (bx, py0 + 0.14, z_fnd + 0.54), (0.04, 0.04, 0.64), TRM)
    # Sloped porch shed roof
    p_ang = math.radians(14.0)
    add_box(bm, (0.0, pyc - 0.12, z_p_top + 0.42), (pw + 0.46, pd + 0.48, 0.14), ROF,
            bevel=0.015, rot_euler=(p_ang, 0.0, 0.0))

    # Front door at X = -1.1
    add_box(bm, (st_x, y_front - 0.03, z_fnd + 1.12), (1.16, 0.10, 2.22), TRM, bevel=0.01)
    add_box(bm, (st_x, y_front - 0.05, z_fnd + 1.08), (0.96, 0.08, 2.10), DRK, bevel=0.01)
    # Small door upper glass pane sitting cleanly proud of door slab
    add_box(bm, (st_x, y_front - 0.095, z_fnd + 1.62), (0.54, 0.025, 0.42), WIN)

    # Windows with exact material `Window`
    # Front downstairs (right of door, well-spaced so shutters never overlap)
    add_framed_window(bm, (0.88, y_front, z_fnd + 1.38), 1.08, 1.42, '-Y', TRM, WIN, DRK)
    add_framed_window(bm, (2.98, y_front, z_fnd + 1.38), 1.08, 1.42, '-Y', TRM, WIN, DRK)
    # Front upstairs (3 symmetrical windows)
    for wx in (-2.75, 0.0, 2.75):
        add_framed_window(bm, (wx, y_front, z_fnd + 3.72), 1.05, 1.35, '-Y', TRM, WIN, DRK)
    # Left side wall (-X)
    add_framed_window(bm, (-w * 0.5, yc - 1.1, z_fnd + 1.38), 1.05, 1.35, '-X', TRM, WIN)
    add_framed_window(bm, (-w * 0.5, yc + 1.2, z_fnd + 3.72), 1.05, 1.35, '-X', TRM, WIN)
    # Right side wall (+X)
    add_framed_window(bm, (w * 0.5, yc + 1.4, z_fnd + 1.38), 1.05, 1.35, '+X', TRM, WIN)
    # Back wall (+Y)
    add_framed_window(bm, (-2.1, y_back, z_fnd + 1.38), 1.25, 1.35, '+Y', TRM, WIN)
    add_framed_window(bm, (2.1, y_back, z_fnd + 3.72), 1.10, 1.35, '+Y', TRM, WIN)

    obj = bmesh_to_object(
        bm, "house_1", mats, uv_scale=0.36,
        mat_scales={SID: 0.42, ROF: 0.45, BRK: 0.50, TRM: 0.5, DRK: 0.5, WIN: 1.0},
    )
    export_objects_glb([obj], os.path.join(OUT_DIR, "house_1.glb"))


# ============================================================================
# 2. HOUSE_2: Cozy 1.5-story L-shaped brick cottage with cross-gable & dormer
# ============================================================================

def build_house_2():
    clear_scene()
    m_brick = make_tex_mat("Brick_House2", "brick_aged", roughness=0.84, normal_strength=0.72)
    m_roof = make_tex_mat("Roof_House2", "roof_shingles", roughness=0.84, normal_strength=0.72, tint=(0.78, 0.68, 0.62))
    m_stone = make_tex_mat("Stone_House2", "limestone_gothic", roughness=0.88, use_normal=False)
    m_trim = make_pbr_mat("Trim_House2", (0.20, 0.16, 0.13), roughness=0.68)  # dark warm timber trim
    m_window = make_emissive_mat("Window", (0.96, 0.78, 0.42), (1.0, 0.70, 0.28), strength=2.6, roughness=0.14)
    mats = [m_brick, m_roof, m_stone, m_trim, m_window]
    BRK, ROF, STN, TRM, WIN = 0, 1, 2, 3, 4

    bm = bmesh.new()

    # Main cottage wing: W=8.8m (X: -4.4..4.4), D=5.8m (Y: -2.0..3.8), lower eaves + steeper pitched roof
    w, y0, y1 = 8.8, -2.0, 3.8
    yc = 0.5 * (y0 + y1)
    d = y1 - y0
    z_fnd = 0.40
    z_eave = 3.55
    z_ridge = 6.95

    # Limestone foundation plinth
    add_box(bm, (0.0, yc, z_fnd * 0.5), (w + 0.16, d + 0.16, z_fnd), STN, bevel=0.02)
    # Main brick body
    add_box(bm, (0.0, yc, 0.5 * (z_fnd + z_eave)), (w, d, z_eave - z_fnd), BRK, bevel=0.015)

    # Gable walls on left & right ends
    gable_yz = [(y0, z_eave), (y1, z_eave), (yc, z_ridge)]
    add_extruded_poly_x(bm, gable_yz, -w * 0.5, -w * 0.5 + 0.28, BRK)
    add_extruded_poly_x(bm, gable_yz, w * 0.5 - 0.28, w * 0.5, BRK)

    # Main pitched roof slopes
    oh_x, oh_y = 0.42, 0.44
    half_span = d * 0.5 + oh_y
    rise = z_ridge - z_eave
    slope_ang = math.atan2(rise, d * 0.5)
    slope_len = math.hypot(half_span, half_span * (rise / (d * 0.5)))
    mid_z = z_ridge - 0.5 * half_span * (rise / (d * 0.5)) + 0.08
    add_box(bm, (0.0, yc - half_span * 0.5, mid_z), (w + oh_x * 2, slope_len, 0.18), ROF,
            bevel=0.02, rot_euler=(slope_ang, 0.0, 0.0))
    add_box(bm, (0.0, yc + half_span * 0.5, mid_z), (w + oh_x * 2, slope_len, 0.18), ROF,
            bevel=0.02, rot_euler=(-slope_ang, 0.0, 0.0))
    add_box(bm, (0.0, yc, z_ridge + 0.12), (w + oh_x * 2 + 0.04, 0.28, 0.16), ROF, bevel=0.02)

    # Projecting front-left cross-gable wing (X: -4.4..-0.6, Y: -4.0..-2.0) -> distinct L-shaped footprint!
    wx0, wx1 = -4.4, -0.6
    wxc = 0.5 * (wx0 + wx1)
    ww = wx1 - wx0
    wy0, wy1 = -3.9, y0
    wyc = 0.5 * (wy0 + wy1)
    wd = wy1 - wy0
    wz_ridge = 5.90

    add_box(bm, (wxc, wyc, z_fnd * 0.5), (ww + 0.16, wd + 0.16, z_fnd), STN, bevel=0.02)
    add_box(bm, (wxc, wyc, 0.5 * (z_fnd + z_eave)), (ww, wd, z_eave - z_fnd), BRK, bevel=0.015)

    # Front-facing gable triangle on the projecting wing (ridge runs along Y!)
    wg_xz = [(wx0, z_eave), (wx1, z_eave), (wxc, wz_ridge)]
    add_extruded_poly_y(bm, wg_xz, wy0, wy0 + 0.28, BRK)
    # Wing pitched roof intersecting back into main roof
    w_half = ww * 0.5 + 0.36
    w_rise = wz_ridge - z_eave
    w_ang = math.atan2(w_rise, ww * 0.5)
    w_slen = math.hypot(w_half, w_half * (w_rise / (ww * 0.5)))
    w_mid_z = wz_ridge - 0.5 * w_half * (w_rise / (ww * 0.5)) + 0.08
    w_roof_len = wd + 2.4
    w_roof_yc = wy0 - 0.36 + w_roof_len * 0.5
    add_box(bm, (wxc - w_half * 0.5, w_roof_yc, w_mid_z), (w_slen, w_roof_len, 0.16), ROF,
            bevel=0.015, rot_euler=(0.0, -w_ang, 0.0))
    add_box(bm, (wxc + w_half * 0.5, w_roof_yc, w_mid_z), (w_slen, w_roof_len, 0.16), ROF,
            bevel=0.015, rot_euler=(0.0, w_ang, 0.0))
    add_box(bm, (wxc, w_roof_yc, wz_ridge + 0.10), (0.24, w_roof_len, 0.14), ROF, bevel=0.015)

    # Roof dormer on the right side of the main front roof slope (X = +2.15)
    dx = 2.15
    dy_front = -1.25
    add_box(bm, (dx, dy_front + 0.85, 4.72), (1.65, 1.75, 1.45), TRM, bevel=0.015)
    # Dormer little pitched cap
    add_box(bm, (dx - 0.50, dy_front + 0.80, 5.66), (1.18, 2.05, 0.12), ROF, bevel=0.01, rot_euler=(0.0, -0.45, 0.0))
    add_box(bm, (dx + 0.50, dy_front + 0.80, 5.66), (1.18, 2.05, 0.12), ROF, bevel=0.01, rot_euler=(0.0, 0.45, 0.0))
    add_framed_window(bm, (dx, dy_front - 0.02, 4.72), 1.05, 1.05, '-Y', TRM, WIN)

    # Cozy stone entry stoop + timber awning canopy in the sheltered inner corner (X = +0.75, Y = -2.0..-3.2)
    ex = 0.78
    add_box(bm, (ex, y0 - 0.58, z_fnd * 0.5), (1.85, 1.18, z_fnd), STN, bevel=0.02)
    add_box(bm, (ex, y0 - 1.32, z_fnd * 0.25), (1.65, 0.36, z_fnd * 0.5), STN, bevel=0.015)
    # Front timber entry door + canopy roof & corbel brackets
    add_box(bm, (ex, y0 - 0.03, z_fnd + 1.08), (1.14, 0.10, 2.16), TRM, bevel=0.01)
    add_box(bm, (ex, y0 - 0.085, z_fnd + 1.56), (0.48, 0.025, 0.46), WIN)
    add_box(bm, (ex, y0 - 0.55, z_fnd + 2.38), (1.95, 1.18, 0.14), ROF, bevel=0.015, rot_euler=(0.24, 0.0, 0.0))
    for sx in (-0.82, 0.82):
        add_box(bm, (ex + sx, y0 - 0.96, z_fnd + 1.18), (0.12, 0.12, 2.22), TRM, bevel=0.008)

    # Windows (`Window` emissive material)
    # Projecting front wing downstairs (wide bay-style double window) + attic gable window
    add_framed_window(bm, (wxc, wy0, z_fnd + 1.45), 1.75, 1.45, '-Y', TRM, WIN)
    add_framed_window(bm, (wxc, wy0, 4.38), 0.95, 1.10, '-Y', TRM, WIN)
    # Front main wing downstairs right of entry
    add_framed_window(bm, (2.95, y0, z_fnd + 1.45), 1.35, 1.45, '-Y', TRM, WIN)
    # Left & Right & Back windows
    add_framed_window(bm, (-w * 0.5, yc + 0.8, z_fnd + 1.45), 1.15, 1.35, '-X', TRM, WIN)
    add_framed_window(bm, (w * 0.5, yc, z_fnd + 1.45), 1.25, 1.35, '+X', TRM, WIN)
    add_framed_window(bm, (w * 0.5, yc, 4.75), 0.95, 1.05, '+X', TRM, WIN)
    add_framed_window(bm, (-1.8, y1, z_fnd + 1.45), 1.30, 1.35, '+Y', TRM, WIN)
    add_framed_window(bm, (2.2, y1, z_fnd + 1.45), 1.30, 1.35, '+Y', TRM, WIN)

    obj = bmesh_to_object(
        bm, "house_2", mats, uv_scale=0.42,
        mat_scales={BRK: 0.45, ROF: 0.45, STN: 0.35, TRM: 0.5, WIN: 1.0},
    )
    export_objects_glb([obj], os.path.join(OUT_DIR, "house_2.glb"))


# ============================================================================
# 3. STREET_LAMP: ~4.5 m classic cast-iron post & hexagonal lantern (`Bulb`)
# ============================================================================

def build_street_lamp():
    clear_scene()
    m_iron = make_tex_mat("CastIron_Lamp", "metal_cast_worn", roughness=0.48, metallic=0.82, use_normal=False)
    m_bulb = make_emissive_mat("Bulb", (1.0, 0.92, 0.72), (1.0, 0.80, 0.42), strength=3.2, roughness=0.12)
    mats = [m_iron, m_bulb]
    IRN, BLB = 0, 1

    bm = bmesh.new()

    # Turned classical pedestal base + tapered fluted shaft + collar moldings (z=0.0..3.65m)
    post_profile = [
        (0.24, 0.00), (0.24, 0.08), (0.20, 0.14), (0.19, 0.32),
        (0.15, 0.42), (0.15, 0.88), (0.18, 0.94), (0.13, 1.04),
        (0.082, 1.12), (0.072, 2.20), (0.095, 2.26), (0.068, 2.34),
        (0.056, 3.42), (0.115, 3.50), (0.135, 3.58), (0.090, 3.66),
    ]
    add_lathe(bm, post_profile, center=(0, 0, 0), segs=10, mat_idx=IRN, smooth=True)

    # Classic crossbar ladder-rest near z=3.35m (iconic Victorian/suburban streetlamp silhouette!)
    add_cyl(bm, (-0.34, 0, 3.35), (0.34, 0, 3.35), 0.018, 0.018, 8, IRN)
    for sx in (-0.34, 0.34):
        add_lathe(bm, [(0.001, -0.025), (0.028, 0.0), (0.001, 0.025)], center=(sx, 0, 3.35), segs=8, mat_idx=IRN)

    # Hexagonal lantern cage: bottom ring at z=3.66, top eave ring at z=4.18
    r_bot, r_top = 0.13, 0.24
    z_bot, z_top = 3.66, 4.18
    # Glowing hexagonal glass lantern body (`Bulb`) recessed slightly inside ribs
    add_lathe(bm, [(r_bot * 0.88, z_bot + 0.02), (r_top * 0.88, z_top - 0.02)],
              center=(0, 0, 0), segs=6, mat_idx=BLB, smooth=False)

    # 6 angled corner iron ribs framing the lantern glass
    for i in range(6):
        ang = 2.0 * math.pi * i / 6.0
        p0 = Vector((r_bot * math.cos(ang), r_bot * math.sin(ang), z_bot))
        p1 = Vector((r_top * math.cos(ang), r_top * math.sin(ang), z_top))
        add_cyl(bm, p0, p1, 0.015, 0.015, 6, IRN)

    # Decorative peaked hexagonal lantern hood + finial spire (z=4.16..4.55m)
    hood_profile = [
        (0.26, 4.16), (0.29, 4.20), (0.24, 4.24),
        (0.12, 4.36), (0.045, 4.44), (0.062, 4.47),
        (0.020, 4.52), (0.001, 4.62),
    ]
    add_lathe(bm, hood_profile, center=(0, 0, 0), segs=6, mat_idx=IRN, smooth=False)

    obj = bmesh_to_object(bm, "street_lamp", mats, uv_scale=1.2)
    export_objects_glb([obj], os.path.join(OUT_DIR, "street_lamp.glb"))


# ============================================================================
# 4. CHURCH_ARCH: ~6 m wide x 9 m tall pale limestone Gothic arch section
# ============================================================================

def build_church_arch():
    clear_scene()
    m_stone = make_tex_mat("Limestone_Gothic", "limestone_gothic", roughness=0.84, normal_strength=0.78)
    mats = [m_stone]

    bm = bmesh.new()

    # Total width = 6.0m (X: -3.0..+3.0), height = 9.0m (Z: 0..9.0), depth = 1.25m (Y: -0.625..+0.625)
    # Two clustered stone piers at X = -2.55 and X = +2.55 -> clear inner nave arch opening = 4.2m
    pier_x = 2.55
    z_spring = 5.45  # arch spring line
    z_top = 9.00
    depth = 1.20

    for sx in (-1, 1):
        px = sx * pier_x
        # Stepped moulded square + octagonal plinth base (z=0.0..0.85m)
        add_box(bm, (px, 0.0, 0.22), (0.98, 1.32, 0.44), 0, bevel=0.025)
        add_box(bm, (px, 0.0, 0.56), (0.86, 1.18, 0.26), 0, bevel=0.025)
        add_box(bm, (px, 0.0, 0.78), (0.76, 1.06, 0.20), 0, bevel=0.02)

        # Core pier shaft (z=0.85..5.10m)
        add_box(bm, (px, 0.0, 2.98), (0.68, 0.94, 4.26), 0, bevel=0.03)
        # 4 engaged Gothic colonnette shafts attached to front, back, and inner/outer faces
        for ox, oy in [(0.0, -0.46), (0.0, 0.46), (-sx * 0.34, 0.0), (sx * 0.34, 0.0)]:
            add_cyl(bm, (px + ox, oy, 0.78), (px + ox, oy, 5.15), 0.145, 0.145, 10, 0)
            # Small colonnette necking ring & base torus
            add_lathe(bm, [(0.145, 0.0), (0.18, 0.04), (0.145, 0.09)], center=(px + ox, oy, 0.78), segs=10, mat_idx=0)
            add_lathe(bm, [(0.145, 0.0), (0.19, 0.06), (0.16, 0.12)], center=(px + ox, oy, 5.05), segs=10, mat_idx=0)

        # Flared Gothic stone capital & abacus slab (z=5.12..5.52m)
        add_box(bm, (px, 0.0, 5.26), (0.88, 1.16, 0.24), 0, bevel=0.03)
        add_box(bm, (px, 0.0, 5.44), (1.02, 1.30, 0.16), 0, bevel=0.025)

    # True Pointed Gothic Arch geometry:
    # Inner intrados radius R_in centered slightly inside the opposite pier so two circular arcs meet in a crisp point!
    half_open = pier_x - 0.45  # = 2.10m half-opening
    # Two-center equilateral-ish Gothic arch: center at x = +0.55 for left arc, x = -0.55 for right arc
    arc_cx = 0.75
    r_in = half_open + arc_cx  # = 2.85m
    # Apex occurs at x = 0: z_apex = z_spring + sqrt(r_in^2 - arc_cx^2) = 5.45 + 2.75 = 8.20m
    ang_max = math.acos(arc_cx / r_in)  # angle from horizontal up to apex
    n_arc = 12

    def arc_pt(side, t, r_offset=0.0):
        """side=-1 for left arch half, +1 for right arch half; t in [0..1] from spring to apex."""
        ang = t * ang_max
        r = r_in + r_offset
        if side == -1:
            x = arc_cx - r * math.cos(ang)
        else:
            x = -arc_cx + r * math.cos(ang)
        z = z_spring + r * math.sin(ang)
        return (x, z)

    # 1. Spandrel stone masonry wall filling space between arch extrados & rectangular top z=8.78m
    for side in (-1, 1):
        outer_x = side * 3.00
        spandrel_pts = []
        # Follow arch curve from spring (t=0) up to apex (t=1)
        for i in range(n_arc + 1):
            t = i / n_arc
            x, z = arc_pt(side, t, r_offset=0.0)
            if i == n_arc:
                x = 0.0
            spandrel_pts.append((x, z))
        # Close up to top cornice & outer vertical edge
        spandrel_pts.append((0.0, z_top - 0.22))
        spandrel_pts.append((outer_x, z_top - 0.22))
        spandrel_pts.append((outer_x, z_spring))
        if side == 1:
            spandrel_pts.reverse()
        add_extruded_poly_y(bm, spandrel_pts, -0.44, 0.44, mat_idx=0, smooth=False)

    # 2. Stepped chamfered stone Gothic arch ribs / voussoir mouldings (2 projecting orders!)
    for r_off_in, r_off_out, half_y in [
        (-0.08, 0.22, 0.56),   # inner bold arch rib
        (0.22,  0.42, 0.50),   # outer chamfered hood mould
    ]:
        for side in (-1, 1):
            for i in range(n_arc):
                t0, t1 = i / n_arc, (i + 1) / n_arc
                p0_in = arc_pt(side, t0, r_off_in)
                p1_in = arc_pt(side, t1, r_off_in)
                p1_out = arc_pt(side, t1, r_off_out)
                p0_out = arc_pt(side, t0, r_off_out)
                if i == n_arc - 1:
                    p1_in = (0.0, p1_in[1])
                    p1_out = (0.0, p1_out[1])
                quad = [p0_in, p1_in, p1_out, p0_out]
                if side == 1:
                    quad.reverse()
                add_extruded_poly_y(bm, quad, -half_y, half_y, mat_idx=0, smooth=False)

    # 3. Top Gothic cornice & stepped crown moulding (z=8.65..9.00m)
    add_box(bm, (0.0, 0.0, z_top - 0.24), (6.04, 1.06, 0.16), 0, bevel=0.02)
    add_box(bm, (0.0, 0.0, z_top - 0.08), (6.16, 1.24, 0.16), 0, bevel=0.025)

    obj = bmesh_to_object(bm, "church_arch", mats, uv_scale=0.32)
    export_objects_glb([obj], os.path.join(OUT_DIR, "church_arch.glb"))


def main():
    build_house_1()
    build_house_2()
    build_street_lamp()
    build_church_arch()


if __name__ == "__main__":
    main()
