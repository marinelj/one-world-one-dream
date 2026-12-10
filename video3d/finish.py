"""Turn the rendered frames into the finished film: dark fade as the wave closes over,
black for the jolt, eyes opening on the ceiling, then a cold grade, film grain and the
synthesized soundtrack.

  python3 video3d/finish.py FRAMES_DIR SOUND.wav OUT.mp4 [--clip CLIP.mp4 --sheet SHEET.jpg]
"""
import os
import sys
import argparse
import subprocess
import tempfile
import numpy as np
from PIL import Image

TOTAL = 480


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("frames")
    ap.add_argument("sound")
    ap.add_argument("out")
    ap.add_argument("--clip", default=None, help="reference clip, for a side-by-side sheet")
    ap.add_argument("--sheet", default=None)
    a = ap.parse_args()
    seq = tempfile.mkdtemp(prefix="seq_")
    size = None
    for f in range(TOTAL):
        src = os.path.join(a.frames, "f_%04d.png" % f)
        dst = os.path.join(seq, "f_%04d.png" % f)
        if 432 <= f <= 437:  # the jolt: black
            Image.new("RGB", size, (0, 0, 0)).save(dst)
            continue
        if not os.path.exists(src):
            raise SystemExit("missing frame %d" % f)
        im = Image.open(src).convert("RGB")
        if im.size != (1280, 720):
            im = im.resize((1280, 720), Image.LANCZOS)
        size = im.size
        k = 1.0
        if 418 <= f <= 431:  # the crest closes over: everything goes dark
            k = 1.0 - 0.97 * ((f - 417) / 14.0) ** 1.4
        if f >= 438:  # eyes open on a dim ceiling
            k = 0.62 * ([0.25, 0.5, 0.72, 0.88, 0.96][f - 438] if f <= 442 else 1.0)
        if k < 1.0:
            im = Image.fromarray(np.clip(np.asarray(im, np.float32) * k, 0, 255).astype(np.uint8))
        im.save(dst, compress_level=1)
    vf = ("eq=saturation=0.86:contrast=1.02:gamma=1.15,"
          "colorbalance=rs=-0.02:bs=0.03:rm=-0.015:bm=0.02,"
          "vignette=angle=PI/5.5,"
          "noise=c0s=7:c0f=t+u:c1s=2:c2s=2:c1f=t:c2f=t")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", os.path.join(seq, "f_%04d.png"),
           "-i", a.sound, "-vf", vf, "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", a.out]
    subprocess.run(cmd, check=True)
    print("wrote", a.out)
    if a.clip and a.sheet:
        sheet(a.clip, a.out, a.sheet)


def grab(video, t, w=480):
    r = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", "%.3f" % t, "-i", video, "-frames:v", "1",
                        "-vf", "scale=%d:-2" % w, "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True)
    import io
    return Image.open(io.BytesIO(r.stdout)).convert("RGB")


def sheet(clip, film, out, times=(1.0, 3.5, 5.6, 8.0, 13.0, 16.2, 19.0)):
    from PIL import ImageDraw
    rows = []
    for t in times:
        a, b = grab(clip, t), grab(film, t)
        h = max(a.height, b.height)
        row = Image.new("RGB", (a.width + b.width + 8, h), (0, 0, 0))
        row.paste(a, (0, 0))
        row.paste(b, (a.width + 8, 0))
        d = ImageDraw.Draw(row)
        d.text((6, 4), "clip %.1fs" % t, fill=(255, 230, 0))
        d.text((a.width + 14, 4), "Blender %.1fs" % t, fill=(255, 230, 0))
        rows.append(row)
    W = max(r.width for r in rows)
    S = Image.new("RGB", (W, sum(r.height + 4 for r in rows)), (0, 0, 0))
    y = 0
    for r in rows:
        S.paste(r, (0, y))
        y += r.height + 4
    S.save(out, quality=88)
    print("wrote", out)


if __name__ == "__main__":
    main()
