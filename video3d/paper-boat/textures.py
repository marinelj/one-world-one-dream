"""Paints every picture the film needs with numpy and PIL: no downloaded files.

  python3 textures.py <folder>
"""
import math
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(11)


def tile_noise(h, w, cells, octaves=5, seed=0, gain=0.5, stretch=(1, 1)):
    """fractal noise in 0..1 that repeats at the edges"""
    r = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp = 1.0
    for o in range(octaves):
        ch, cw = max(1, int(cells * stretch[0] * 2 ** o)), max(1, int(cells * stretch[1] * 2 ** o))
        if ch > h or cw > w:
            break
        g = r.random((ch, cw)).astype(np.float32)
        g = np.pad(g, 2, mode="wrap")
        yy = np.arange(h) * ch / h + 2
        xx = np.arange(w) * cw / w + 2
        out += amp * ndimage.map_coordinates(g, np.meshgrid(yy, xx, indexing="ij"), order=3 if o < 3 else 1)
        amp *= gain
    out -= out.min()
    return out / out.max()


def save(name, rgb):
    Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / name, quality=95)


# ---------------------------------------------------------------- wallpaper: climbing stems, leaves, small flowers
def wallpaper(s=2048):
    img = Image.new("RGB", (s, s), (41, 66, 60))
    d = ImageDraw.Draw(img)

    def leaf(cx, cy, ang, L, W, col, vein):
        pts = []
        for k in range(25):
            u = k / 24
            pts.append((u * L, W * math.sin(math.pi * u ** 0.8)))
        pts += [(x, -y) for x, y in reversed(pts)]
        ca, sa = math.cos(ang), math.sin(ang)
        rot = [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts]
        for ox in (-s, 0, s):
            for oy in (-s, 0, s):
                q = [(x + ox, y + oy) for x, y in rot]
                xs, ys = [p[0] for p in q], [p[1] for p in q]
                if max(xs) < 0 or min(xs) > s or max(ys) < 0 or min(ys) > s:
                    continue
                d.polygon(q, fill=col)
                d.line([(cx + ox, cy + oy), (cx + ox + L * 0.92 * ca, cy + oy + L * 0.92 * sa)], fill=vein, width=5)
                for k in range(1, 5):
                    u = 0.18 * k
                    bx, by = cx + ox + L * u * ca, cy + oy + L * u * sa
                    for sg in (-1, 1):
                        a2 = ang + sg * 0.75
                        l2 = W * 0.85 * math.sin(math.pi * u ** 0.8)
                        d.line([(bx, by), (bx + l2 * 1.25 * math.cos(a2), by + l2 * 1.25 * math.sin(a2))], fill=vein, width=3)

    def flower(cx, cy, r, col, eye):
        for ox in (-s, 0, s):
            for oy in (-s, 0, s):
                for k in range(6):
                    a = k * math.pi / 3 + 0.3
                    px, py = cx + ox + r * 0.62 * math.cos(a), cy + oy + r * 0.62 * math.sin(a)
                    d.ellipse([px - r * .46, py - r * .46, px + r * .46, py + r * .46], fill=col)
                d.ellipse([cx + ox - r * .3, cy + oy - r * .3, cx + ox + r * .3, cy + oy + r * .3], fill=eye)

    greens = [(98, 133, 112), (83, 117, 100), (118, 148, 121)]
    for col_i, (x0, ph) in enumerate(((s * .25, 0.0), (s * .75, math.pi))):
        path = [(x0 + s * .105 * math.sin(2 * math.pi * y / s + ph), y) for y in range(-20, s + 21, 6)]
        for ox in (-s, 0, s):
            d.line([(x + ox, y) for x, y in path], fill=(122, 138, 104), width=15, joint="curve")
        for k in range(8):
            y = (k + 0.5 * col_i) * s / 8
            x = x0 + s * .105 * math.sin(2 * math.pi * y / s + ph)
            sg = 1 if k % 2 else -1
            a = -0.55 if sg > 0 else math.pi + 0.55
            leaf(x, y, a, s * .185, s * .043, greens[(k + col_i) % 3], (52, 80, 70))
            leaf(x, y + s * .05, a + sg * .95, s * .105, s * .026, greens[(k + 1) % 3], (52, 80, 70))
        for k in range(4):
            y = (k + .25 + .5 * col_i) * s / 4
            x = x0 + s * .105 * math.sin(2 * math.pi * y / s + ph) + (s * .125 if k % 2 else -s * .125)
            flower(x, y, s * .036, (226, 208, 172), (190, 128, 74))
    a = np.asarray(img.resize((1024, 1024), Image.LANCZOS), np.float32) / 255
    n = tile_noise(1024, 1024, 6, 6, 3)[..., None]
    fib = tile_noise(1024, 1024, 60, 3, 4)[..., None]
    a = a * (0.80 + 0.30 * n) * (0.94 + 0.12 * fib)
    save("wallpaper.jpg", a)


# ---------------------------------------------------------------- floor boards (they run along the hall)
def boards(h=2048, w=1024, nb=8):
    grain = tile_noise(h, w, 3, 6, 21, 0.62, (1, 12))
    fine = tile_noise(h, w, 8, 5, 22, 0.7, (1, 24))
    bw = w // nb
    tone = np.zeros((h, w), np.float32)
    gap = np.zeros((h, w), np.float32)
    for b in range(nb):
        cut = int(rng.integers(0, h))
        t1, t2 = rng.uniform(.7, 1.1, 2)
        col = np.where(((np.arange(h) - cut) % h) < h // 2, t1, t2).astype(np.float32)
        tone[:, b * bw:(b + 1) * bw] = col[:, None]
        gap[:, b * bw:b * bw + 5] = 1
        for c in (cut, (cut + h // 2) % h):
            gap[max(0, c - 2):c + 3, b * bw:(b + 1) * bw] = 1
    gap = ndimage.gaussian_filter(gap, 1.0)
    v = tone * (0.55 + 0.55 * grain) * (0.8 + 0.3 * fine)
    rgb = v[..., None] * np.array([0.44, 0.27, 0.15], np.float32)
    save("boards.jpg", rgb * (1 - 0.88 * gap[..., None]))


# ---------------------------------------------------------------- old photographs: each one already holds a piece of the dream
def photos():
    W, H = 480, 600

    def base(top=.72, low=.42):
        g = np.linspace(top, low, H)[:, None] * np.ones((1, W))
        return Image.fromarray((g * 255).astype(np.uint8))

    def boat(d, x, y, s, c=235):
        d.polygon([(x - s, y - s * .35), (x + s, y - s * .35), (x + s * .55, y + s * .2), (x - s * .55, y + s * .2)], fill=c)
        d.polygon([(x - s * .5, y - s * .3), (x, y - s * .95), (x + s * .5, y - s * .3)], fill=int(c * .85))

    def p_sea(d):
        d.rectangle([0, 330, W, H], fill=70)
        for k in range(26):
            y = 340 + k * 10
            d.line([(rng.integers(0, 200), y), (rng.integers(260, W), y)], fill=int(78 + rng.integers(0, 24)), width=2)
        boat(d, 250, 420, 70)

    def p_house(d):
        d.rectangle([0, 400, W, H], fill=66)
        d.rectangle([130, 260, 350, 430], fill=200)
        d.polygon([(105, 265), (240, 150), (375, 265)], fill=52)
        d.rectangle([215, 330, 265, 430], fill=40)
        for x in (155, 290):
            d.rectangle([x, 300, x + 38, 345], fill=245)

    def p_door(d):
        d.rectangle([0, 420, W, H], fill=88)
        d.rectangle([180, 180, 300, 424], fill=36)
        d.rectangle([194, 194, 286, 424], fill=246)
        d.polygon([(194, 424), (286, 424), (350, 600), (130, 600)], fill=190)

    def p_moon(d):
        d.rectangle([0, 0, W, H], fill=46)
        d.ellipse([110, 130, 370, 390], fill=214)
        d.rectangle([0, 380, W, H], fill=30)
        for k in range(12):
            d.line([(240 - 90 + k * 5, 395 + k * 15), (240 + 90 - k * 5, 395 + k * 15)], fill=150, width=4)

    def p_hands(d):       # a folded boat on a table by a window
        d.rectangle([270, 60, 430, 300], fill=240)
        d.line([(350, 60), (350, 300)], fill=90, width=8)
        d.line([(270, 180), (430, 180)], fill=90, width=8)
        d.rectangle([0, 400, W, H], fill=58)
        boat(d, 190, 400, 92, 225)

    def p_lamp(d):
        d.rectangle([0, 0, W, H], fill=70)
        d.ellipse([90, 90, 390, 390], fill=112)
        d.line([(240, 260), (240, 520)], fill=26, width=9)
        d.polygon([(185, 170), (295, 170), (335, 270), (145, 270)], fill=250)
        d.ellipse([180, 505, 300, 535], fill=26)

    for i, f in enumerate((p_sea, p_house, p_moon, p_hands, p_lamp, p_door)):
        im = base()
        f(ImageDraw.Draw(im))
        a = np.asarray(im.filter(ImageFilter.GaussianBlur(3.0)), np.float32) / 255
        a = a * (0.86 + 0.28 * tile_noise(H, W, 5, 6, 40 + i)) + rng.normal(0, .025, (H, W))
        yy, xx = np.mgrid[0:H, 0:W]
        a *= 1 - 0.5 * np.clip(np.hypot((xx - W / 2) / W, (yy - H / 2) / H) * 1.25 - .2, 0, 1)
        rgb = a[..., None] * np.array([1.0, .84, .62])
        m = 52                                                    # the cream mount around the photograph
        full = np.ones((H + 2 * m, W + 2 * m, 3)) * np.array([.80, .73, .60])
        full *= (0.93 + .1 * tile_noise(H + 2 * m, W + 2 * m, 8, 4, 60 + i))[..., None]
        full[m:-m, m:-m] = rgb
        save(f"photo{i}.jpg", full)


# ---------------------------------------------------------------- skies (equirectangular, saved as float .npy)
def dirs(h, w):
    lat = (0.5 - (np.arange(h) + .5) / h) * math.pi                 # +90 at the top
    lon = ((np.arange(w) + .5) / w - .5) * 2 * math.pi              # 0 = straight ahead (+y), + = right (+x)
    return np.meshgrid(lat, lon, indexing="ij")


def night(h=3072, w=6144):
    lat, lon = dirs(h, w)
    x, y, z = np.cos(lat) * np.sin(lon), np.cos(lat) * np.cos(lon), np.sin(lat)
    el = np.clip(np.degrees(lat), 0, 90)
    base = np.stack([.0035 + .010 * np.exp(-el / 9), .0085 + .024 * np.exp(-el / 11), .021 + .046 * np.exp(-el / 14)], -1)
    # the milky way climbs from the lower right to the upper left
    n = np.array([.62, -.30, .72]); n /= np.linalg.norm(n)
    b = np.degrees(np.arcsin(np.clip(x * n[0] + y * n[1] + z * n[2], -1, 1)))
    f1 = tile_noise(h, w, 9, 7, 101, .56, (1, 2))
    f2 = tile_noise(h, w, 14, 7, 102, .60, (1, 2))
    band = np.exp(-(b / 11) ** 2) * (.35 + 1.1 * f1 ** 1.5)
    core = np.exp(-(b / 4.5) ** 2) * f1
    dust = np.clip((f2 - .42) * 4.2, 0, 1) * np.exp(-((b + 1.2) / 5.5) ** 2)
    glow = np.clip(band * .055 + core * .07, 0, None) * (1 - .82 * dust)
    img = base + glow[..., None] * np.array([.86, .86, 1.12]) + (core * dust)[..., None] * np.array([.028, .012, .010])
    # stars: denser in the band; each star is a soft dot 1-2 pixels wide so that it does not flicker
    img = img.astype(np.float32)
    N = 26000
    u = rng.random(N * 3) * 2 - 1
    lo = rng.random(N * 3) * 2 * math.pi - math.pi
    la = np.arcsin(u)
    sx, sy, sz = np.cos(la) * np.sin(lo), np.cos(la) * np.cos(lo), np.sin(la)
    sb = np.degrees(np.arcsin(np.clip(sx * n[0] + sy * n[1] + sz * n[2], -1, 1)))
    keep = (rng.random(N * 3) < .22 + .78 * np.exp(-(sb / 12) ** 2)) & (la > -.02)
    la, lo = la[keep], lo[keep]
    mag = np.minimum(.055 * (rng.random(len(la)) + 1e-4) ** -.72, 7.0)
    temp = rng.random(len(la))
    layer = np.zeros((h, w, 3), np.float32)
    py = ((.5 - la / math.pi) * h).astype(int).clip(1, h - 2)
    px = ((lo / (2 * math.pi) + .5) * w).astype(int) % w
    colr = np.stack([.80 + .35 * temp, np.full_like(temp, .90), 1.18 - .42 * temp], -1)
    np.add.at(layer, (py, px), (mag[:, None] * colr).astype(np.float32))
    soft = np.stack([ndimage.gaussian_filter(layer[..., c], .75, mode=("nearest", "wrap")) for c in range(3)], -1)
    big = np.stack([ndimage.gaussian_filter(np.where(layer[..., c] > 1.2, layer[..., c], 0), 2.4, mode=("nearest", "wrap")) for c in range(3)], -1)
    fade = np.clip((np.degrees(lat) - .3) / 7, 0, 1)[..., None]     # haze hides the low stars
    img += (soft * 2.6 + big * 1.3) * fade
    img[lat < 0] = base[lat < 0]
    np.save(OUT / "night.npy", img.astype(np.float16))


def dawn(h=1536, w=3072):
    lat, lon = dirs(h, w)
    el = np.degrees(lat)
    az = np.degrees(lon)
    e = np.clip(el, 0, 90)
    stops = np.array([0, 2.2, 6, 12, 22, 40, 90.])
    cols = np.array([[1.45, .56, .20], [1.22, .48, .24], [.84, .38, .34], [.46, .31, .46], [.19, .24, .46], [.08, .14, .36], [.035, .07, .22]])
    img = np.stack([np.interp(e, stops, cols[:, c]) for c in range(3)], -1)
    side = np.exp(-(az / 62) ** 2)[..., None]                       # away from the sun it stays night-blue for longer
    img = img * (.42 + .58 * side) + (1 - side) * np.array([.02, .03, .075])
    sun = np.exp(-np.hypot((az - 9) / 9, (el - .6) / 4.0) ** 1.35)[..., None] * np.array([2.3, 1.15, .42])
    disc = np.exp(-(np.hypot(az - 9, el - .9) / 1.05) ** 6)[..., None] * np.array([9., 5.6, 2.6])
    img += sun + disc
    f = tile_noise(h, w, 5, 7, 201, .55, (5, 2))                    # long thin clouds
    g = tile_noise(h, w, 9, 7, 202, .58, (6, 2))
    c = np.clip((f * .65 + g * .35 - .50) * 4.2, 0, 1) * np.clip((el - 1.5) / 5, 0, 1) * np.clip((58 - el) / 30, 0, 1)
    lit = np.stack([np.interp(e, [0, 8, 20, 45], v) for v in ([1.9, 1.35, .78, .30], [.86, .60, .42, .24], [.52, .50, .52, .42])], -1)
    lit = lit * (.45 + .55 * side)
    img = img * (1 - .62 * c[..., None]) + lit * .62 * c[..., None]
    under = np.clip((g - .55) * 3, 0, 1) * c
    img *= 1 - .25 * under[..., None]
    img[h // 2:] = img[h // 2 - 1]
    np.save(OUT / "dawn.npy", img.astype(np.float16))


# ---------------------------------------------------------------- the moon
def moon(s=1536):
    yy, xx = np.mgrid[0:s, 0:s]
    X, Y = (xx - s / 2 + .5) / (s * .48), (yy - s / 2 + .5) / (s * .48)
    r = np.hypot(X, Y)
    Z = np.sqrt(np.clip(1 - r * r, 0, 1))
    m = tile_noise(s, s, 3, 7, 301, .55)
    m2 = tile_noise(s, s, 5, 7, 302, .6)
    maria = np.clip((m * .75 + m2 * .25 - .46) * 5.0, 0, 1)
    alb = .96 - .56 * ndimage.gaussian_filter(maria, 5) + .16 * (m2 - .5)
    hgt = np.zeros((s, s), np.float32)
    for _ in range(150):
        a, rad = rng.random() * 2 * math.pi, math.sqrt(rng.random()) * .97
        cx, cy = rad * math.cos(a), rad * math.sin(a)
        cr = min(.005 * rng.random() ** -.5, .032)
        q = math.sqrt(max(1 - rad * rad, .05))                      # craters flatten towards the edge
        x0, x1 = int((cx - 2.2 * cr) * s * .48 + s / 2), int((cx + 2.2 * cr) * s * .48 + s / 2)
        y0, y1 = int((cy - 2.2 * cr) * s * .48 + s / 2), int((cy + 2.2 * cr) * s * .48 + s / 2)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, s), min(y1, s)
        if x1 <= x0 or y1 <= y0:
            continue
        dx, dy = X[y0:y1, x0:x1] - cx, Y[y0:y1, x0:x1] - cy
        ur, ut = (dx * math.cos(a) + dy * math.sin(a)) / q, -dx * math.sin(a) + dy * math.cos(a)
        k = np.hypot(ur, ut) / cr
        hgt[y0:y1, x0:x1] += cr * (np.exp(-((k - 1) / .16) ** 2) * .55 - np.where(k < 1, (1 - k * k) * .35, 0))
        alb[y0:y1, x0:x1] += .10 * np.exp(-(k / .9) ** 2) * rng.uniform(-.4, 1)
    gy, gx = np.gradient(ndimage.gaussian_filter(hgt, 1.0) * s * .48)
    shade = np.clip(1 + .16 * (gx * .8 + gy * .6), .7, 1.3)
    v = alb * shade * (.62 + .38 * Z ** .5)
    rgb = v[..., None] * np.array([.86, .93, 1.0])
    alpha = np.clip((1 - r) * s * .48 / 2.0, 0, 1)
    np.save(OUT / "moon.npy", np.concatenate([rgb, alpha[..., None]], -1).astype(np.float16))


if __name__ == "__main__":
    from multiprocessing import Pool
    todo = sys.argv[2:] or ["night", "dawn", "moon", "photos", "wallpaper", "boards"]
    with Pool(4) as pool:                                           # they don't depend on each other
        for job in [pool.apply_async(globals()[n]) for n in todo]:
            job.get()
    # one look at everything
    def tm(a):
        return Image.fromarray((np.clip(a / (a + .25) * 1.25, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
    n = np.load(OUT / "night.npy").astype(np.float32)
    dn = np.load(OUT / "dawn.npy").astype(np.float32)
    mo = np.load(OUT / "moon.npy").astype(np.float32)
    sheet = Image.new("RGB", (1800, 1200))
    sheet.paste(tm(n[600:1536, 2200:3940] * 4).resize((900, 484)), (0, 0))
    sheet.paste(tm(dn).resize((900, 450)), (900, 0))
    sheet.paste(Image.open(OUT / "wallpaper.jpg").resize((500, 500)), (0, 500))
    sheet.paste(Image.open(OUT / "boards.jpg").resize((250, 500)), (510, 500))
    sheet.paste(Image.fromarray((np.clip(mo[..., :3] * mo[..., 3:], 0, 1) ** .8 * 255).astype(np.uint8)).resize((500, 500)), (770, 500))
    for i in range(6):
        sheet.paste(Image.open(OUT / f"photo{i}.jpg").resize((160, 200)), (1290 + (i % 3) * 168, 500 + (i // 3) * 210))
    sheet.save(OUT / "_look.jpg", quality=88)
