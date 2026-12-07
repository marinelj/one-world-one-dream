"""
Build T4 Exterior & Bathroom batch: car_1, bench, mirror (exact material `Mirror`), bathtub.

Usage:
    blender -b --python scripts/blender/t4_exterior_bath.py
"""

import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets", "models")

if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from t4_helpers import (
    add_box,
    add_cyl,
    add_lathe,
    add_tube_path,
    bmesh_to_object,
    clear_scene,
    export_objects_glb,
    make_mirror_mat,
    make_pbr_mat,
    make_tex_mat,
)


# ============================================================================
# 9. CAR_1: Generic 4-door family sedan (faces -Y -> +Z in glTF, no brand logos)
# ============================================================================

def add_lofted_car_section(bm, sections, mat_idx=0, smooth=True):
    """
    Loft a symmetric left-right vehicle body across longitudinal stations along Y.
    Each station is (y, [(x_half, z), ...]) ordered from bottom-center (x=0) up around the right side
    to top-center (x=0). Mirrored automatically to left side for seamless closed hull.
    """
    rings = []
    for y, half_prof in sections:
        # Build full closed loop: bottom-center -> right side up -> top-center -> left side down
        pts = []
        for x, z in half_prof:
            pts.append((x, y, z))
        for x, z in reversed(half_prof[1:-1]):
            pts.append((-x, y, z))
        rings.append([bm.verts.new(p) for p in pts])

    n = len(rings[0])
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for i in range(n):
            inext = (i + 1) % n
            f = bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
            f.material_index = mat_idx
            f.smooth = smooth

    # Cap front (rings[0]) and rear (rings[-1])
    f_front = bm.faces.new(list(reversed(rings[0])))
    f_front.material_index = mat_idx; f_front.smooth = False
    f_back = bm.faces.new(rings[-1])
    f_back.material_index = mat_idx; f_back.smooth = False


def add_car_wheel(bm, center_xyz, radius, width, tire_mat, alloy_mat, side_sign):
    """Add a realistic beveled tire + recessed 5-spoke metallic alloy rim resting at z=0."""
    cx, cy, cz = center_xyz
    segs = 18
    # Revolve tire cross-section around X axis (wheel axle)
    hw = width * 0.5
    r_rim = radius * 0.60
    r_mid = radius * 0.94
    # Profile in (x_offset, radial_dist)
    tire_prof = [
        (-hw * 0.85, r_rim),
        (-hw,        r_rim + 0.04),
        (-hw,        r_mid),
        (-hw * 0.82, radius),
        ( hw * 0.82, radius),
        ( hw,        r_mid),
        ( hw,        r_rim + 0.04),
        ( hw * 0.85, r_rim),
    ]
    rings = []
    for xo, r in tire_prof:
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            ring.append(bm.verts.new((cx + xo, cy + r * math.cos(ang), cz + r * math.sin(ang))))
        rings.append(ring)
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = tire_mat; f.smooth = True

    # Outer rim barrel + recessed brake backing dish
    rim_x_out = cx + side_sign * (hw * 0.72)
    rim_x_in = cx + side_sign * (hw * 0.25)
    add_cyl(bm, (cx - side_sign * hw * 0.75, cy, cz), (rim_x_in, cy, cz), r_rim * 0.98, r_rim * 0.98, segs, tire_mat)
    # Metallic outer rim lip & center hub cap
    add_cyl(bm, (rim_x_in, cy, cz), (rim_x_out, cy, cz), r_rim * 0.96, r_rim * 0.98, segs, alloy_mat)
    add_cyl(bm, (rim_x_out - side_sign * 0.02, cy, cz), (rim_x_out + side_sign * 0.025, cy, cz), 0.065, 0.055, 10, alloy_mat)
    # 5 alloy spokes radiating from hub to rim lip
    for k in range(5):
        ang = 2.0 * math.pi * k / 5.0
        p0 = Vector((rim_x_out + side_sign * 0.01, cy, cz))
        p1 = Vector((rim_x_out - side_sign * 0.005, cy + r_rim * 0.90 * math.cos(ang), cz + r_rim * 0.90 * math.sin(ang)))
        add_cyl(bm, p0, p1, 0.024, 0.018, 6, alloy_mat)


def build_car_1():
    clear_scene()
    # Slightly lived-in dusty slate-blue suburban family sedan
    m_paint = make_pbr_mat("CarPaint", (0.12, 0.19, 0.26), roughness=0.26, metallic=0.62)
    m_glass = make_pbr_mat("CarGlass", (0.04, 0.06, 0.08), roughness=0.07, metallic=0.18)
    m_trim = make_pbr_mat("CarTrim", (0.055, 0.058, 0.062), roughness=0.82, metallic=0.05)
    m_alloy = make_pbr_mat("CarAlloy", (0.72, 0.74, 0.76), roughness=0.26, metallic=0.90)
    m_head = make_pbr_mat("CarHeadlight", (0.92, 0.94, 0.96), roughness=0.10, metallic=0.10)
    m_tail = make_pbr_mat("CarTaillight", (0.52, 0.04, 0.03), roughness=0.16, metallic=0.10)
    mats = [m_paint, m_glass, m_trim, m_alloy, m_head, m_tail]
    PNT, GLS, TRM, ALY, HDL, TAL = 0, 1, 2, 3, 4, 5

    bm = bmesh.new()

    # Sedan dimensions: L = 4.46m (Y: -2.23 front .. +2.23 rear), W = 1.82m (X: -0.91..+0.91), H = 1.44m
    # 1. Lower sculpted body hull (rocker -> beltline -> hood/trunk deck) lofted along Y
    # Every profile has 6 points: bottom-center, lower-rocker, mid-fender, shoulder-belt, top-edge, top-center
    body_sections = [
        (-2.22, [(0.0, 0.28), (0.64, 0.29), (0.76, 0.48), (0.74, 0.64), (0.62, 0.70), (0.0, 0.71)]),  # front nose
        (-2.06, [(0.0, 0.24), (0.78, 0.26), (0.87, 0.50), (0.85, 0.74), (0.74, 0.80), (0.0, 0.82)]),  # front bumper/hood edge
        (-1.60, [(0.0, 0.23), (0.84, 0.26), (0.91, 0.54), (0.89, 0.82), (0.78, 0.89), (0.0, 0.92)]),  # front fender peak
        (-0.98, [(0.0, 0.23), (0.85, 0.26), (0.91, 0.54), (0.89, 0.86), (0.80, 0.94), (0.0, 0.96)]),  # cowl base
        ( 0.00, [(0.0, 0.23), (0.85, 0.26), (0.91, 0.54), (0.89, 0.88), (0.80, 0.95), (0.0, 0.96)]),  # mid doors
        ( 1.05, [(0.0, 0.23), (0.85, 0.26), (0.91, 0.56), (0.89, 0.90), (0.80, 0.97), (0.0, 0.98)]),  # rear quarter
        ( 1.65, [(0.0, 0.24), (0.83, 0.28), (0.90, 0.58), (0.87, 0.91), (0.76, 0.98), (0.0, 1.00)]),  # trunk deck
        ( 2.12, [(0.0, 0.27), (0.78, 0.30), (0.86, 0.58), (0.82, 0.88), (0.70, 0.94), (0.0, 0.96)]),  # rear tail
        ( 2.23, [(0.0, 0.32), (0.64, 0.33), (0.76, 0.56), (0.72, 0.80), (0.60, 0.86), (0.0, 0.88)]),  # rear bumper tip
    ]
    add_lofted_car_section(bm, body_sections, mat_idx=PNT, smooth=True)

    # 2. Greenhouse / Cabin loft (raked windshield -> crowned roof -> sloped rear glass)
    # Slightly inset glass core + painted roof cap & pillars!
    cabin_glass_sections = [
        (-1.02, [(0.0, 0.91), (0.76, 0.91), (0.76, 0.94), (0.0, 0.94)]),  # base of windshield
        (-0.42, [(0.0, 0.92), (0.75, 0.92), (0.64, 1.38), (0.0, 1.41)]),  # top of windshield
        ( 0.45, [(0.0, 0.92), (0.75, 0.92), (0.64, 1.40), (0.0, 1.43)]),  # roof crown
        ( 0.95, [(0.0, 0.93), (0.74, 0.93), (0.63, 1.37), (0.0, 1.40)]),  # top of rear window
        ( 1.52, [(0.0, 0.94), (0.74, 0.94), (0.74, 0.97), (0.0, 0.97)]),  # base of rear glass
    ]
    add_lofted_car_section(bm, cabin_glass_sections, mat_idx=GLS, smooth=True)

    # Painted roof panel sitting cleanly over the glass greenhouse + A, B, C pillars
    roof_sections = [
        (-0.46, [(0.0, 1.36), (0.65, 1.36), (0.63, 1.40), (0.0, 1.43)]),
        ( 0.25, [(0.0, 1.39), (0.65, 1.39), (0.63, 1.43), (0.0, 1.46)]),
        ( 0.98, [(0.0, 1.35), (0.64, 1.35), (0.62, 1.39), (0.0, 1.42)]),
    ]
    add_lofted_car_section(bm, roof_sections, mat_idx=PNT, smooth=True)

    # Structural painted A, B, C window pillars on both sides
    for sx in (-1, 1):
        # A-pillar (front windshield post)
        add_cyl(bm, (sx * 0.77, -1.00, 0.91), (sx * 0.64, -0.42, 1.38), 0.042, 0.036, 6, PNT)
        # B-pillar (center door divider, dark matte trim)
        add_box(bm, (sx * 0.71, 0.14, 1.15), (0.045, 0.11, 0.47), TRM, bevel=0.008, rot_euler=(0.0, -sx * 0.22, 0.0))
        # C-pillar (rear slanted post)
        add_cyl(bm, (sx * 0.76, 1.48, 0.94), (sx * 0.63, 0.94, 1.38), 0.070, 0.055, 6, PNT)
        # Side door mirror on stalk
        add_box(bm, (sx * 0.87, -0.78, 0.95), (0.14, 0.07, 0.045), TRM, bevel=0.008)
        add_box(bm, (sx * 0.97, -0.76, 0.99), (0.16, 0.10, 0.10), PNT, bevel=0.025, smooth=True)
        # 2 door handles per side (front & rear doors -> unmistakable 4-door sedan!)
        add_box(bm, (sx * 0.905, -0.08, 0.78), (0.03, 0.13, 0.032), TRM, bevel=0.006)
        add_box(bm, (sx * 0.905,  0.76, 0.79), (0.03, 0.13, 0.032), TRM, bevel=0.006)
        # Side rubber rocker trim strip
        add_box(bm, (sx * 0.87, 0.0, 0.25), (0.05, 1.85, 0.08), TRM, bevel=0.01)

    # Front fascia details (y ~ -2.21, facing -Y = +Z in glTF): dark grille, lower intake, headlights
    add_box(bm, (0.0, -2.19, 0.56), (0.76, 0.08, 0.18), TRM, bevel=0.015)  # upper grille
    add_box(bm, (0.0, -2.20, 0.34), (1.16, 0.08, 0.12), TRM, bevel=0.015)  # lower air dam
    for sx in (-1, 1):
        # Swept headlight pods
        add_box(bm, (sx * 0.59, -2.16, 0.60), (0.34, 0.14, 0.14), HDL, bevel=0.025, rot_euler=(0.0, 0.0, sx * 0.24), smooth=True)
        # Rear taillight clusters
        add_box(bm, (sx * 0.60,  2.18, 0.74), (0.36, 0.12, 0.15), TAL, bevel=0.02, rot_euler=(0.0, 0.0, -sx * 0.18), smooth=True)
    # Rear lower bumper valence + exhaust tip + blank license plate recess
    add_box(bm, (0.0, 2.21, 0.34), (1.36, 0.09, 0.13), TRM, bevel=0.015)
    add_box(bm, (0.0, 2.20, 0.62), (0.42, 0.05, 0.16), TRM, bevel=0.008)
    add_cyl(bm, (0.52, 2.08, 0.27), (0.52, 2.24, 0.27), 0.036, 0.036, 8, ALY)

    # 4 Wheels (radius 0.33m, center z = 0.33m so bottom of tires sits cleanly at z = 0.000!)
    # Plus dark recessed wheel-well arches tucked right around each tire
    w_rad = 0.33
    w_wid = 0.22
    for wy in (-1.34, 1.32):
        for sx in (-1, 1):
            add_car_wheel(bm, (sx * 0.80, wy, w_rad), w_rad, w_wid, TRM, ALY, sx)
            # Subtle dark rubber wheel-arch flare trim over top of tire
            add_cyl(bm, (sx * 0.87, wy, w_rad + 0.02), (sx * 0.915, wy, w_rad + 0.02), w_rad + 0.055, w_rad + 0.045, 14, TRM, cap_bottom=False, cap_top=False)

    obj = bmesh_to_object(bm, "car_1", mats, uv_scale=0.5)
    export_objects_glb([obj], os.path.join(OUT_DIR, "car_1.glb"))


# ============================================================================
# 10. BENCH: Classic park bench, curved wooden slats & cast-iron legs
# ============================================================================

def build_bench():
    clear_scene()
    m_wood = make_tex_mat("Wood_Bench", "wood_slat_bench", roughness=0.68, use_normal=False)
    m_iron = make_tex_mat("Iron_Bench", "metal_cast_worn", roughness=0.46, metallic=0.84, use_normal=False)
    mats = [m_wood, m_iron]
    WD, IR = 0, 1

    bm = bmesh.new()

    # Width 1.80m (X: -0.90..+0.90), depth ~0.64m, height ~0.84m, faces -Y (+Z in glTF)
    # 2 sculpted curved cast-iron end frames (X = -0.76 and +0.76) + center brace (X = 0)
    r_bar = 0.018
    for sx in (-1, 1):
        x = sx * 0.76
        # Front leg curving smoothly into seat cradle & rear backrest spine
        front_to_back = [
            (x, -0.27, 0.00),
            (x, -0.24, 0.22),
            (x, -0.22, 0.42),
            (x, -0.06, 0.43),
            (x,  0.12, 0.41),
            (x,  0.22, 0.48),
            (x,  0.28, 0.66),
            (x,  0.34, 0.83),
        ]
        add_tube_path(bm, front_to_back, r_bar, segs=8, mat_idx=IR)
        # Rear leg curving down from seat rear to ground
        rear_leg = [
            (x, 0.20, 0.45),
            (x, 0.26, 0.24),
            (x, 0.30, 0.00),
        ]
        add_tube_path(bm, rear_leg, r_bar, segs=8, mat_idx=IR)
        # Graceful looped cast-iron armrest connecting front leg top to backrest
        arm_loop = [
            (x, -0.22, 0.42),
            (x, -0.25, 0.56),
            (x, -0.18, 0.61),
            (x,  0.08, 0.61),
            (x,  0.26, 0.62),
        ]
        add_tube_path(bm, arm_loop, r_bar * 0.85, segs=8, mat_idx=IR)
        # Foot pads flat on z=0
        add_box(bm, (x, -0.27, 0.012), (0.06, 0.07, 0.024), IR, bevel=0.004)
        add_box(bm, (x,  0.30, 0.012), (0.06, 0.07, 0.024), IR, bevel=0.004)

    # Center iron support strap & lower diagonal stretcher bar
    add_tube_path(bm, [(0, -0.21, 0.42), (0, 0.12, 0.41), (0, 0.24, 0.56), (0, 0.33, 0.82)], 0.012, segs=6, mat_idx=IR)
    add_cyl(bm, (-0.76, 0.04, 0.24), (0.76, 0.04, 0.24), 0.012, 0.012, 8, IR)

    # 8 Beveled weathered wooden slats (4 contoured seat slats + 4 reclined backrest slats)
    seat_slats = [
        (-0.225, 0.435,  0.22),  # rolled knee front edge slat
        (-0.120, 0.448, -0.02),
        (-0.005, 0.440, -0.08),
        ( 0.110, 0.428, -0.12),
    ]
    for sy, sz, tilt in seat_slats:
        add_box(bm, (0.0, sy, sz), (1.80, 0.092, 0.028), WD, bevel=0.007, rot_euler=(tilt, 0.0, 0.0))

    back_slats = [
        (0.225, 0.515, -0.34),
        (0.262, 0.615, -0.30),
        (0.296, 0.715, -0.28),
        (0.328, 0.812, -0.26),
    ]
    for sy, sz, tilt in back_slats:
        add_box(bm, (0.0, sy, sz), (1.80, 0.026, 0.086), WD, bevel=0.007, rot_euler=(tilt, 0.0, 0.0))

    obj = bmesh_to_object(bm, "bench", mats, uv_scale=1.1)
    export_objects_glb([obj], os.path.join(OUT_DIR, "bench.glb"))


# ============================================================================
# 11. MIRROR: 0.6 x 0.9 m framed bathroom wall mirror (exact material `Mirror`)
# ============================================================================

def build_mirror():
    clear_scene()
    m_frame = make_tex_mat("Frame_Mirror", "wood_oak_worn", roughness=0.45, normal_strength=0.45)
    m_mirror = make_mirror_mat("Mirror")  # EXACT name: metallic=1.0, roughness=0.05
    mats = [m_frame, m_mirror]
    FRM, MIR = 0, 1

    bm = bmesh.new()

    # Dimensions: 0.60 m wide (X: -0.30..+0.30) x 0.90 m tall (Z: 0.0..0.90), depth 0.045 m, faces -Y (+Z in glTF)
    w, h = 0.60, 0.90
    fw = 0.048  # moulded frame width
    fd = 0.042  # frame thickness

    # Backing board (sits slightly recessed behind mirror glass)
    add_box(bm, (0.0, 0.012, h * 0.5), (w - 0.02, 0.014, h - 0.02), FRM, bevel=0.003)

    # Outer beveled frame rails (left, right, bottom resting at z=0, top)
    add_box(bm, (-w * 0.5 + fw * 0.5, 0.0, h * 0.5), (fw, fd, h), FRM, bevel=0.009)
    add_box(bm, ( w * 0.5 - fw * 0.5, 0.0, h * 0.5), (fw, fd, h), FRM, bevel=0.009)
    add_box(bm, (0.0, 0.0, fw * 0.5), (w - fw * 1.9, fd, fw), FRM, bevel=0.009)
    add_box(bm, (0.0, 0.0, h - fw * 0.5), (w - fw * 1.9, fd, fw), FRM, bevel=0.009)

    # Inner stepped rabbet lip framing the glass cleanly
    lip = 0.016
    add_box(bm, (-w * 0.5 + fw + lip * 0.4, -0.006, h * 0.5), (lip, 0.022, h - fw * 2), FRM, bevel=0.004)
    add_box(bm, ( w * 0.5 - fw - lip * 0.4, -0.006, h * 0.5), (lip, 0.022, h - fw * 2), FRM, bevel=0.004)
    add_box(bm, (0.0, -0.006, fw + lip * 0.4), (w - fw * 2, 0.022, lip), FRM, bevel=0.004)
    add_box(bm, (0.0, -0.006, h - fw - lip * 0.4), (w - fw * 2, 0.022, lip), FRM, bevel=0.004)

    # Reflective Mirror glass pane facing -Y (+Z in glTF), exact material `Mirror`
    add_box(bm, (0.0, -0.004, h * 0.5), (w - fw * 2 - 0.01, 0.008, h - fw * 2 - 0.01), MIR)

    obj = bmesh_to_object(bm, "mirror", mats, uv_scale=1.6)
    export_objects_glb([obj], os.path.join(OUT_DIR, "mirror.glb"))


# ============================================================================
# 12. BATHTUB: White enamel roll-top tub with sculpted metal feet & chrome tap
# ============================================================================

def build_bathtub():
    clear_scene()
    m_enamel = make_tex_mat("Enamel_Tub", "enamel_worn", roughness=0.16, metallic=0.0, use_normal=False)
    m_chrome = make_pbr_mat("Chrome_Tub", (0.82, 0.84, 0.86), roughness=0.18, metallic=0.95)
    mats = [m_enamel, m_chrome]
    ENM, CHM = 0, 1

    bm = bmesh.new()

    # Roll-top oval-stadium bathtub: L = 1.68 m (X: -0.84..+0.84), W = 0.76 m (Y: -0.38..+0.38), H = 0.62 m
    # Build smooth stadium-curve cross-section rings from outer bottom -> outer wall -> rolled lip -> inner wall -> inner floor!
    n_around = 28

    def stadium_pt(theta, rx, ry, x_stretch=0.46):
        """Superellipse / rounded stadium point around tub perimeter."""
        c, s = math.cos(theta), math.sin(theta)
        # Blend rounded ends smoothly (superellipse power 0.78 gives classic cast-iron tub silhouette)
        ax = (abs(c) ** 0.80) * (1.0 if c >= 0 else -1.0)
        ay = (abs(s) ** 0.88) * (1.0 if s >= 0 else -1.0)
        return ax * rx, ay * ry

    # Profile stations: (rx, ry, z, backrest_lift_left_end)
    # Follows outer belly -> outward flared rim -> curled roll-top -> inner concave basin -> inner floor!
    tub_stations = [
        (0.58, 0.24, 0.13, 0.00),  # outer bottom edge (lifted 13cm on claw feet)
        (0.68, 0.30, 0.22, 0.00),  # lower curved belly
        (0.76, 0.34, 0.40, 0.02),  # mid outer hull
        (0.80, 0.36, 0.56, 0.05),  # upper wall under roll-top
        (0.85, 0.39, 0.60, 0.06),  # outer roll-top lip bulge
        (0.83, 0.38, 0.63, 0.06),  # top crest of rolled rim
        (0.77, 0.34, 0.60, 0.05),  # inner roll-top curl
        (0.73, 0.31, 0.44, 0.02),  # inner sloping basin wall
        (0.64, 0.26, 0.23, 0.00),  # inner lower cove
        (0.54, 0.21, 0.17, 0.00),  # inner floor edge
    ]

    rings = []
    for rx, ry, z_base, lift in tub_stations:
        ring = []
        for i in range(n_around):
            th = 2.0 * math.pi * i / n_around
            x, y = stadium_pt(th, rx, ry)
            # Classic gentle slipper-rise at backrest end (-X)
            back_boost = lift * max(0.0, -x / max(0.1, rx)) ** 1.4
            ring.append(bm.verts.new((x, y, z_base + back_boost)))
        rings.append(ring)

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for i in range(n_around):
            inext = (i + 1) % n_around
            f = bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
            f.material_index = ENM; f.smooth = True

    # Cap outer bottom & inner basin floor cleanly with center hubs
    v_bot_c = bm.verts.new((0.0, 0.0, 0.12))
    v_in_c = bm.verts.new((0.0, 0.0, 0.165))
    for i in range(n_around):
        inext = (i + 1) % n_around
        fb = bm.faces.new((v_bot_c, rings[0][inext], rings[0][i]))
        fb.material_index = ENM; fb.smooth = True
        fi = bm.faces.new((v_in_c, rings[-1][i], rings[-1][inext]))
        fi.material_index = ENM; fi.smooth = True

    # 4 Sculpted curved metal clawfoot-style feet resting flat on z=0.000
    for sx in (-1, 1):
        for sy in (-1, 1):
            fx = sx * 0.56
            fy = sy * 0.24
            foot_path = [
                (fx * 0.94, fy * 0.95, 0.23),  # bracket hugging tub belly
                (fx * 1.04, fy * 1.12, 0.16),  # knee curve
                (fx * 1.07, fy * 1.18, 0.06),  # ankle
                (fx * 1.11, fy * 1.24, 0.022), # ball foot
            ]
            add_tube_path(bm, foot_path, 0.024, segs=8, mat_idx=CHM)
            # Foot pad sitting cleanly at z = 0.000
            add_cyl(bm, (fx * 1.11, fy * 1.24, 0.000), (fx * 1.11, fy * 1.24, 0.028), 0.036, 0.028, 10, CHM)

    # Classic chrome tub faucet assembly at right end (+X = +0.78), overhanging inner basin
    tx = 0.77
    # Twin vertical riser pillars from tub rim + horizontal valve bridge
    add_cyl(bm, (tx, -0.09, 0.56), (tx, -0.09, 0.70), 0.016, 0.016, 8, CHM)
    add_cyl(bm, (tx,  0.09, 0.56), (tx,  0.09, 0.70), 0.016, 0.016, 8, CHM)
    add_cyl(bm, (tx, -0.10, 0.69), (tx,  0.10, 0.69), 0.018, 0.018, 8, CHM)
    # Curved gooseneck faucet spout arcing inward (-X) over basin
    spout_pts = [
        (tx,        0.0, 0.69),
        (tx - 0.04, 0.0, 0.76),
        (tx - 0.11, 0.0, 0.78),
        (tx - 0.17, 0.0, 0.74),
        (tx - 0.19, 0.0, 0.67),
    ]
    add_tube_path(bm, spout_pts, 0.014, segs=8, mat_idx=CHM)
    # Hot & cold cross-valve tap handles
    for sy in (-0.09, 0.09):
        add_cyl(bm, (tx, sy, 0.70), (tx, sy, 0.755), 0.011, 0.011, 8, CHM)
        add_cyl(bm, (tx - 0.045, sy, 0.75), (tx + 0.045, sy, 0.75), 0.007, 0.007, 6, CHM)
        add_cyl(bm, (tx, sy - 0.045, 0.75), (tx, sy + 0.045, 0.75), 0.007, 0.007, 6, CHM)
    # Drain plug in basin floor & overflow plate on faucet end wall
    add_cyl(bm, (0.48, 0.0, 0.165), (0.48, 0.0, 0.176), 0.032, 0.032, 12, CHM)
    add_cyl(bm, (0.71, 0.0, 0.45), (0.73, 0.0, 0.45), 0.030, 0.030, 12, CHM)

    obj = bmesh_to_object(bm, "bathtub", mats, uv_scale=0.8)
    export_objects_glb([obj], os.path.join(OUT_DIR, "bathtub.glb"))


def main():
    build_car_1()
    build_bench()
    build_mirror()
    build_bathtub()


if __name__ == "__main__":
    main()
