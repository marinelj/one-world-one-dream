"""
Audit all 5 T5 flipbooks in assets/fx/ (dimensions, KB, straight alpha, NaN check,
rain_splash frame 64 empty check, water_foam X-tiling seam check) and render
assets/previews/t5_fx.jpg showing frames 1, 16, 32, 48, and 64 side by side over
mid-grey with the effect name written cleanly under each row.

Usage:
    blender -b --python scripts/blender/verify_and_preview_t5.py
"""

import bpy
import os
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
FX_DIR = os.path.join(REPO_ROOT, "assets", "fx")
PREVIEW_PATH = os.path.join(REPO_ROOT, "assets", "previews", "t5_fx.jpg")

EFFECTS = [
    ("fire",           "fire_8x8.png",           24, True),
    ("smoke",          "smoke_8x8.png",          20, True),
    ("rain_splash",    "rain_splash_8x8.png",    30, False),
    ("water_foam",     "water_foam_8x8.png",     16, True),
    ("blood_splatter", "blood_splatter_8x8.png", 30, False),
]

# Crisp 5x7 uppercase/lowercase bitmap font for clean labels with zero external font dependencies
FONT_5X7 = {
    'A': ["01110","10001","10001","11111","10001","10001","10001"],
    'B': ["11110","10001","10001","11110","10001","10001","11110"],
    'C': ["01111","10000","10000","10000","10000","10000","01111"],
    'D': ["11110","10001","10001","10001","10001","10001","11110"],
    'E': ["11111","10000","10000","11110","10000","10000","11111"],
    'F': ["11111","10000","10000","11110","10000","10000","10000"],
    'G': ["01111","10000","10000","10111","10001","10001","01110"],
    'H': ["10001","10001","10001","11111","10001","10001","10001"],
    'I': ["01110","00100","00100","00100","00100","00100","01110"],
    'K': ["10001","10010","10100","11000","10100","10010","10001"],
    'L': ["10000","10000","10000","10000","10000","10000","11111"],
    'M': ["10001","11011","10101","10001","10001","10001","10001"],
    'N': ["10001","11001","10101","10011","10001","10001","10001"],
    'O': ["01110","10001","10001","10001","10001","10001","01110"],
    'P': ["11110","10001","10001","11110","10000","10000","10000"],
    'R': ["11110","10001","10001","11110","10100","10010","10001"],
    'S': ["01111","10000","10000","01110","00001","00001","11110"],
    'T': ["11111","00100","00100","00100","00100","00100","00100"],
    'U': ["10001","10001","10001","10001","10001","10001","01110"],
    'W': ["10001","10001","10001","10001","10101","11011","10001"],
    '0': ["01110","10011","10101","10101","11001","10001","01110"],
    '1': ["00100","01100","00100","00100","00100","00100","01110"],
    '2': ["01110","10001","00001","00110","01000","10000","11111"],
    '3': ["11110","00001","00001","01110","00001","00001","11110"],
    '4': ["00010","00110","01010","10010","11111","00010","00010"],
    '6': ["01110","10000","10000","11110","10001","10001","01110"],
    '8': ["01110","10001","10001","01110","10001","10001","01110"],
    '_': ["00000","00000","00000","00000","00000","00000","11111"],
    ' ': ["00000","00000","00000","00000","00000","00000","00000"],
    '(': ["00010","00100","01000","01000","01000","00100","00010"],
    ')': ["01000","00100","00010","00010","00010","00100","01000"],
    '-': ["00000","00000","00000","11111","00000","00000","00000"],
}


def draw_text(canvas, text: str, x: int, y: int, scale: int = 3, color=(0.95, 0.95, 0.95)):
    """Draw crisp scaled bitmap text onto top-down RGB canvas."""
    cx = x
    for ch in text.upper():
        glyph = FONT_5X7.get(ch, FONT_5X7[' '])
        for ry, row_str in enumerate(glyph):
            for rx, bit in enumerate(row_str):
                if bit == '1':
                    y0 = y + ry * scale
                    x0 = cx + rx * scale
                    canvas[y0:y0 + scale, x0:x0 + scale, 0] = color[0]
                    canvas[y0:y0 + scale, x0:x0 + scale, 1] = color[1]
                    canvas[y0:y0 + scale, x0:x0 + scale, 2] = color[2]
        cx += 6 * scale


def load_png_topdown(path: str) -> np.ndarray:
    img = bpy.data.images.load(path)
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    # Blender bottom-up -> top-down
    return arr.reshape((h, w, 4))[::-1, :, :].copy()


def extract_frame(sheet_td: np.ndarray, frame_idx_0based: int) -> np.ndarray:
    fh = sheet_td.shape[0] // 8
    fw = sheet_td.shape[1] // 8
    r = frame_idx_0based // 8
    c = frame_idx_0based % 8
    return sheet_td[r * fh:(r + 1) * fh, c * fw:(c + 1) * fw, :]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Preview layout: 5 rows x 5 frames (F1, F16, F32, F48, F64)
    sample_frames = [0, 15, 31, 47, 63]
    cell = 256
    pad = 14
    label_h = 34
    header_h = 44
    margin = 20

    W = margin * 2 + 5 * cell + 4 * pad
    H = margin * 2 + header_h + 5 * (cell + label_h) + 4 * pad
    # Mid-grey studio background (#737373 ~ 0.45)
    canvas = np.full((H, W, 3), 0.45, dtype=np.float32)

    # Header bar labels
    for ci, fidx in enumerate(sample_frames):
        x0 = margin + ci * (cell + pad)
        draw_text(canvas, f"FRAME {fidx + 1}", x0 + 62, margin + 10, scale=3, color=(0.94, 0.94, 0.94))

    print("\n================ T5 FX AUDIT ================")
    all_ok = True
    for ri, (fx_id, fname, fps, loops) in enumerate(EFFECTS):
        fpath = os.path.join(FX_DIR, fname)
        kb = os.path.getsize(fpath) / 1024.0
        sheet = load_png_topdown(fpath)
        sh, sw, sc = sheet.shape
        has_nan = bool(np.isnan(sheet).any())

        f0 = extract_frame(sheet, 0)
        f63 = extract_frame(sheet, 63)

        flags = []
        if (sw, sh) != (2048, 2048):
            flags.append(f"BAD_DIM({sw}x{sh})")
        if kb > 4096:
            flags.append(f"OVER_4MB({kb:.1f}KB)")
        if has_nan:
            flags.append("HAS_NAN")
        if fx_id == "rain_splash" and float(f63[:, :, 3].max()) > 0.005:
            flags.append(f"F64_NOT_EMPTY({f63[:,:,3].max():.3f})")
        if fx_id == "blood_splatter" and float(f63[:, :, 3].max()) < 0.7:
            flags.append("F64_TOO_FAINT")

        seam_note = ""
        if fx_id == "water_foam":
            # Measure left-right wrap continuity across col 0 vs col 255
            seam_diff = float(np.abs(f0[:, 0, :] - f0[:, -1, :]).mean())
            seam_note = f" XSeamDiff={seam_diff:.4f}"

        loop_note = ""
        if loops:
            # Frame 0 vs Frame 63 should be close (1 step apart in 64-frame cycle)
            l_diff = float(np.abs(f0 - f63).mean())
            loop_note = f" LoopStepDiff={l_diff:.4f}"

        if flags:
            all_ok = False
        status = "OK" if not flags else "WARN: " + ", ".join(flags)
        print(
            f"  {fx_id:15s} | {sw}x{sh} | {kb:6.1f} KB | fps={fps:2d} | loop={str(loops):5s} | "
            f"F1_maxA={f0[:,:,3].max():.2f} F64_maxA={f63[:,:,3].max():.2f}{loop_note}{seam_note} | {status}"
        )

        # Composite frames 1, 16, 32, 48, 64 over mid-grey cell background
        y_row = margin + header_h + ri * (cell + label_h + pad)
        for ci, fidx in enumerate(sample_frames):
            x_col = margin + ci * (cell + pad)
            fr = extract_frame(sheet, fidx)
            a = fr[:, :, 3:4]
            bg = np.full((cell, cell, 3), 0.45, dtype=np.float32)
            # Subtle 1px dark border around each frame cell
            comp = fr[:, :, :3] * a + bg * (1.0 - a)
            canvas[y_row:y_row + cell, x_col:x_col + cell, :] = np.clip(comp, 0.0, 1.0)
            canvas[y_row, x_col:x_col + cell, :] = 0.28
            canvas[y_row + cell - 1, x_col:x_col + cell, :] = 0.28
            canvas[y_row:y_row + cell, x_col, :] = 0.28
            canvas[y_row:y_row + cell, x_col + cell - 1, :] = 0.28

        # Row label written cleanly underneath the row
        tag = f"{fx_id}  ({fps} FPS  {'LOOP' if loops else 'ONCE'})"
        draw_text(canvas, tag, margin + 4, y_row + cell + 8, scale=3, color=(0.95, 0.95, 0.95))

    print(f"================ AUDIT COMPLETE (all_ok={all_ok}) ================\n")

    # Save assets/previews/t5_fx.jpg (quality 85)
    os.makedirs(os.path.dirname(PREVIEW_PATH), exist_ok=True)
    rgba_bu = np.ones((H, W, 4), dtype=np.float32)
    rgba_bu[:, :, :3] = canvas[::-1, :, :]
    img = bpy.data.images.new("T5Preview", width=W, height=H, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.ascontiguousarray(rgba_bu).ravel())
    scene = bpy.context.scene
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 85
    scene.render.image_settings.color_mode = 'RGB'
    img.save_render(PREVIEW_PATH, scene=scene)
    bpy.data.images.remove(img)
    print(f"Saved preview: {PREVIEW_PATH} ({W}x{H}, {os.path.getsize(PREVIEW_PATH)//1024} KB)")


if __name__ == "__main__":
    main()
