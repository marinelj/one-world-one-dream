"""Build dressed, rigged people from the MakeHuman 1.2.0 asset set (CC0).
   python -I people.py <makehuman/data> <out dir> [name ...]     writes <name>.glb (big; people.mjs makes it small)
   Vertex colour: r = shirt (takes the shirt colour), g = trousers or skirt, b = gloss (skin .4, shoes .7, eyes 1)."""
import sys, json, io, struct, os
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
D = sys.argv[1].rstrip('/') + '/'; OUT = sys.argv[2]; os.makedirs(OUT, exist_ok=True)
Z = lambda p: np.load(D + p, allow_pickle=False)
BASE = Z('3dobjs/base.npz'); TG = Z('targets.npz'); NB = len(BASE['coord'])
WE = json.load(open(D + 'rigs/default_weights.mhw'))['weights']; SK = json.load(open(D + 'rigs/default.mhskel'))
G = {k: i for i, k in enumerate((lambda t, x: [t[a:b].decode() for a, b in zip(x, list(x[1:]) + [len(t)])])(BASE['fgstr'].tobytes(), BASE['fgidx']))}

BONES = ['hips', 'spine', 'chest', 'neck', 'head'] + [b + s for s in 'LR' for b in ('clav', 'uarm', 'larm', 'hand', 'thigh', 'calf', 'foot')]
PAR = dict(hips=None, spine='hips', chest='spine', neck='chest', head='neck')
for s in 'LR': PAR.update({'clav' + s: 'chest', 'uarm' + s: 'clav' + s, 'larm' + s: 'uarm' + s, 'hand' + s: 'larm' + s, 'thigh' + s: 'hips', 'calf' + s: 'thigh' + s, 'foot' + s: 'calf' + s})
HEADJ = dict(hips='spine05', spine='spine04', chest='spine02', neck='neck01', head='head', clavL='clavicle.L', uarmL='upperarm01.L', larmL='lowerarm01.L', handL='wrist.L', thighL='upperleg01.L', calfL='lowerleg01.L', footL='foot.L')
for k in list(HEADJ):
    if k.endswith('L'): HEADJ[k[:-1] + 'R'] = HEADJ[k][:-1] + 'R'
def owner(b):
    s = b[-1] if b[-2:] in ('.L', '.R') else ''; n = b.split('.')[0]
    if n in ('root', 'pelvis', 'spine05') or n.startswith('special'): return 'hips'
    if n in ('spine04', 'spine03'): return 'spine'
    if n in ('spine02', 'spine01', 'breast'): return 'chest'
    if n.startswith('neck'): return 'neck'
    if n in ('clavicle', 'shoulder01'): return 'clav' + s
    if n.startswith('upperarm'): return 'uarm' + s
    if n.startswith('lowerarm'): return 'larm' + s
    if n.startswith(('wrist', 'metacarpal', 'finger')): return 'hand' + s
    if n.startswith('upperleg'): return 'thigh' + s
    if n.startswith('lowerleg'): return 'calf' + s
    if n.startswith(('foot', 'toe')): return 'foot' + s
    return 'head'
W0 = np.zeros((NB, len(BONES)), np.float32)
for b, l in WE.items():
    a = np.array(l, np.float64).reshape(-1, 2); np.add.at(W0[:, BONES.index(owner(b))], a[:, 0].astype(int), a[:, 1])
W0 /= np.maximum(W0.sum(1, keepdims=True), 1e-9)

def target(v, name, k):
    if not k: return
    n = 'targets/' + name
    if n + '.index' not in TG.files: print('  no target', name); return
    v[TG[n + '.index']] += TG[n + '.vector'] * (k * 1e-3)
def joint(v, b, end='head'): return v[SK['joints'][SK['bones'][b][end]]].mean(0)
def rot(ax, a):
    ax = ax / np.linalg.norm(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K

def shape(p):
    v = BASE['coord'].astype(np.float64).copy(); g, ages = p['g'], p['age']
    for race, r in p['race'].items():
        for a, k in ages.items(): target(v, f'macrodetails/{race}-{g}-{a}', r * k)
    for a, k in ages.items():
        for (m, w), q in p.get('build', {('average', 'average'): 1}).items():
            t = f'{g}-{a}-{m}muscle-{w}weight'; target(v, f'macrodetails/universal-{t}', k * q)
            if p.get('tall'): target(v, f"macrodetails/height/{t}-{'max' if p['tall'] > 0 else 'min'}height", k * q * abs(p['tall']))
            target(v, f'macrodetails/proportions/{t}-idealproportions', k * q * p.get('ideal', .3))
    for n, k in p.get('more', {}).items(): target(v, n, k)
    for n, k in p.get('face', {}).items(): target(v, 'expression/units/caucasian/' + n, k)
    return v

def relax_hands(v, parts):
    """Bend the fingers a little, the way a resting hand looks."""
    M = [np.eye(4) for _ in range(NB)]; T = np.tile(np.eye(4), (NB, 1, 1)); acc = {}
    for s in ('.L', '.R'):
        w = joint(v, 'wrist' + s); a, b = joint(v, 'finger2-1' + s), joint(v, 'finger5-1' + s); n = np.cross(a - w, b - w); n /= np.linalg.norm(n); th = joint(v, 'finger1-3' + s, 'tail') - w
        if n @ th < 0: n = -n                                  # n points out of the palm
        for f, ang in ((1, (.10, .16, .20)), (2, (.24, .36, .26)), (3, (.30, .42, .30)), (4, (.36, .46, .32)), (5, (.42, .48, .34))):
            P = np.eye(4)
            for j in (1, 2, 3):
                b = f'finger{f}-{j}{s}'; h, t = joint(v, b), joint(v, b, 'tail'); d = t - h; ax = np.cross(d, n)
                R = rot(ax, ang[j - 1]); L = np.eye(4); L[:3, :3] = R; L[:3, 3] = h - R @ h; P = P @ L; acc[b] = P.copy()
    V = np.zeros((NB, 3)); tot = np.zeros(NB); h = np.c_[v, np.ones(NB)]
    for b, P in acc.items():
        a = np.array(WE[b]).reshape(-1, 2); i = a[:, 0].astype(int); V[i] += (h[i] @ P.T)[:, :3] * a[:, 1:2]; tot[i] += a[:, 1]
    return V + v * (1 - tot[:, None])

def fit(v, kind, name):
    p = Z(f'{kind}/{name}/{name}.mhpxy'); m = Z(f'{kind}/{name}/{name}.npz'); r = p['ref_vIdxs']; n = len(r); r = r.reshape(n, -1); w = p['weights'].reshape(n, -1) if 'weights' in p.files else np.eye(1, r.shape[1]).repeat(n, 0); o = p['offsets'] if 'offsets' in p.files else np.zeros((n, 3))
    si, sd = (p['tmat_scale_idx'], p['tmat_scale']) if 'tmat_scale' in p.files else ([], []); sc = np.ones(3)
    if len(si) == 6 and np.all(sd > 0): sc = np.array([abs(v[si[2 * i]][i] - v[si[2 * i + 1]][i]) / sd[i] for i in range(3)])
    co = (v[r] * w[:, :, None]).sum(1) + o * sc; we = (W0[r] * w[:, :, None]).sum(1); we = np.maximum(we, 0)
    return dict(co=co, we=we / np.maximum(we.sum(1, keepdims=True), 1e-9), F=m['fvert'].astype(int), U=m['fuvs'].astype(int), uv=m['texco'].astype(np.float64), dele=p['deleteVerts'] if 'deleteVerts' in p.files else np.zeros(NB, bool))

def comps(n, F):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components as cc
    a = np.repeat(F[:, :1], F.shape[1] - 1, 1).ravel(); b = F[:, 1:].ravel(); return cc(coo_matrix((np.ones(len(a)), (a, b)), (n, n)), directed=False)[1]

img = lambda p, mode='RGB': Image.open(D + p).convert(mode)
def neutral(im, mask, k=.55, mean=.72):
    """A shirt without its own colour: the folds stay, print and trim go away. The game gives it a colour."""
    a = np.asarray(im, np.float32) / 255; hue = a[..., 0] - a[..., 2]; lum = a @ np.array([.3, .55, .15], np.float32)
    med = np.median(a[mask], 0); odd = (np.abs(a - med).max(-1) > .16) & mask if k > .5 else np.zeros_like(mask); odd = nd.binary_dilation(odd, iterations=5); ok = (mask & ~odd).astype(np.float32)
    s = 24; b = nd.gaussian_filter(lum * ok, s) / np.maximum(nd.gaussian_filter(ok, s), 1e-4); L = np.where(odd, b, lum); m = L[mask].mean(); L = mean + (L - m) * (k / max(m, .12)) * .8
    return np.clip(L, .05, 1)

class Atlas:
    def __init__(s, n): s.n = n; s.items = []
    def add(s, img, nrm, uv, co, F, U, dens):
        """split the used faces into UV islands and remember their boxes"""
        lab = comps(len(uv), U); fl = lab[U[:, 0]]; W = np.array(img.size, float); boxes = []
        for k in np.unique(fl):
            f = fl == k; q = uv[U[f]].reshape(-1, 2); lo, hi = q.min(0), q.max(0); boxes.append([lo, hi, [k], f])
        ch = True
        while ch:                                              # islands that share a box travel together
            ch = False
            for i in range(len(boxes)):
                for j in range(i + 1, len(boxes)):
                    a, b = boxes[i], boxes[j]; ov = np.minimum(a[1], b[1]) - np.maximum(a[0], b[0])
                    if (ov > 0).all() and ov.prod() > .35 * min((a[1] - a[0]).prod(), (b[1] - b[0]).prod()): boxes[i] = [np.minimum(a[0], b[0]), np.maximum(a[1], b[1]), a[2] + b[2], a[3] | b[3]]; boxes.pop(j); ch = True; break
                if ch: break
        from PIL import ImageDraw
        W_, H_ = img.size; arr = np.asarray(img, np.float32)
        for lo, hi, ks, f in boxes:
            mk = Image.new('L', img.size); dr = ImageDraw.Draw(mk)
            for t in U[f]: dr.polygon([(float(uv[i][0]) * W_, (1 - float(uv[i][1])) * H_) for i in t], fill=255, outline=255)
            x0, x1, y0, y1 = max(0, int(lo[0] * W_) - 24), min(W_, int(hi[0] * W_) + 24), max(0, int((1 - hi[1]) * H_) - 24), min(H_, int((1 - lo[1]) * H_) + 24)
            reg = np.asarray(mk)[y0:y1, x0:x1] > 0; ok = nd.binary_dilation(reg, iterations=7); sub = arr[y0:y1, x0:x1]; mean = sub[reg].mean(0) if reg.any() else np.array([128.] * 3)
            box = Image.new('RGB', img.size, tuple(int(q) for q in mean)); box.paste(Image.fromarray(np.where(ok[..., None], sub, mean).clip(0, 255).astype(np.uint8)), (x0, y0)); inner = mean[0] > 1.75 * mean[1] and mean[0] > 120
            P = co[F[f]]; Q = uv[U[f]]; ar = lambda X: np.abs(np.linalg.norm(np.cross(X[:, 2] - X[:, 0], X[:, 3] - X[:, 1]), axis=-1)).sum() / 2 if X.shape[2] == 3 else np.abs((X[:, 2, 0] - X[:, 0, 0]) * (X[:, 3, 1] - X[:, 1, 1]) - (X[:, 2, 1] - X[:, 0, 1]) * (X[:, 3, 0] - X[:, 1, 0])).sum() / 2
            s.items.append(dict(img=box, nrm=nrm, lo=lo, hi=hi, ks=ks, dens=(.12 if inner else 1) * (dens(P.reshape(-1, 3).mean(0)) if callable(dens) else dens) * np.sqrt(ar(P) / max(ar(Q), 1e-9)), key=id(uv), lab=lab))
    def pack(s):
        def tryit(g):
            r = [(max(4, int(np.ceil(i['dens'] * g * (i['hi'] - i['lo'])[0]))) + 6, max(4, int(np.ceil(i['dens'] * g * (i['hi'] - i['lo'])[1]))) + 6) for i in s.items]
            sky = [(0, 0, s.n)]; pos = [None] * len(r)         # skyline packing
            for k in sorted(range(len(r)), key=lambda k: -r[k][1]):
                w, h = r[k]; best = None
                for a in range(len(sky)):
                    x = sky[a][0]; y = 0; rem = w; b = a
                    if x + w > s.n: continue
                    while rem > 0 and b < len(sky): y = max(y, sky[b][1]); rem -= sky[b][2]; b += 1
                    if rem <= 0 and y + h <= s.n and (best is None or y < best[1]): best = (x, y)
                if best is None: return None
                x, y = best; pos[k] = (x, y, w, h); new = []
                for (sx, sy, sw) in sky:
                    if sx + sw <= x or sx >= x + w: new.append((sx, sy, sw)); continue
                    if sx < x: new.append((sx, sy, x - sx))
                    if sx + sw > x + w: new.append((x + w, sy, sx + sw - x - w))
                new.append((x, y + h, w)); sky = sorted(new)
            return pos
        lo, hi = 1e-3, 1e5
        for _ in range(34):
            m = (lo * hi) ** .5
            if tryit(m): lo = m
            else: hi = m
        s.pos = tryit(lo); col = Image.new('RGBA', (s.n, s.n), (128, 128, 128, 0)); nr = Image.new('RGB', (s.n, s.n), (128, 128, 255))
        for i, (x, y, w, h) in zip(s.items, s.pos):
            W, H = i['img'].size; e = (i['hi'] - i['lo']) * 3 / np.array([w - 6, h - 6]); a, b = i['lo'] - e, i['hi'] + e; box = (a[0] * W, (1 - b[1]) * H, b[0] * W, (1 - a[1]) * H)
            size = lambda im: im.transform((w * 2, h * 2), Image.AFFINE, ((box[2] - box[0]) / (w * 2), 0, box[0], 0, (box[3] - box[1]) / (h * 2), box[1]), Image.BICUBIC).resize((w, h), Image.LANCZOS)
            box = tuple(float(q) for q in box); f = max((box[2] - box[0]) / (w * 2), 1); src = i['img'].filter(ImageFilter.GaussianBlur(f * .4)) if f > 1.6 else i['img']; col.paste(size(src), (x, y))
            if i['nrm'] is not None: k = i['nrm'].size[0] / W; box = tuple(q * k for q in box); nr.paste(size(i['nrm']), (x, y))
            i['map'] = (a, b, x, y, w, h)
        return col, nr
    def uv(s, uv, lab):
        o = np.zeros_like(uv)
        for i in s.items:
            if i['key'] != id(uv): continue
            a, b, x, y, w, h = i['map']; m = np.isin(lab, i['ks']); t = (uv[m] - a) / (b - a); o[m] = np.c_[(x + t[:, 0] * w) / s.n, (y + (1 - t[:, 1]) * h) / s.n]
        return o

def build(name, p):
    v = shape(p); v = relax_hands(v, p); suit = p['suit']; items = []
    cl = [('clothes', suit), ('clothes', p['shoes'])] if suit != 'male_elegantsuit01' else [('clothes', suit)]
    fits = [(k, n, fit(v, k, n)) for k, n in cl]; dele = np.zeros(NB, bool)
    for _, _, f in fits: dele |= f['dele'][:NB]
    dele |= (W0[:, BONES.index('footL')] + W0[:, BONES.index('footR')] > .5) & (suit == 'male_elegantsuit01'); body = BASE['group'] == G['body']; F = BASE['fvert'].astype(int); U = BASE['fuvs'].astype(int); keep = body & ~dele[F].all(1)
    if p.get('faceless'):
        adj = [[] for _ in range(NB)]
        for q in F[body]:
            for a in range(4): adj[q[a]].append(q[(a + 1) % 4]); adj[q[a]].append(q[(a + 3) % 4])
        hd = joint(v, 'head', 'tail'); eye = (joint(v, 'eye.L') + joint(v, 'eye.R')) / 2; c = eye + [0, -.35, -.5]; idx = np.unique(F[body]); zone = np.array([i for i in idx if v[i][2] > c[2] - .05 and abs(v[i][1] - c[1]) < 1.15 and abs(v[i][0]) < .72]); fall = np.clip(1.5 - np.linalg.norm((v[zone] - c) / [.78, 1.15, 1.6], axis=1) * 1.1, 0, 1)[:, None]
        for _ in range(420): m = np.array([v[adj[i]].mean(0) for i in zone]); v[zone] += (m - v[zone]) * fall * .7
    head = joint(v, 'neck03')[1]; skin = img('skins/textures/' + p['skin'] + '.png'); parts = []
    if p.get('skinmix'): q = img('skins/textures/' + p['skinmix'][0] + '.png').resize(skin.size); skin = Image.blend(skin, q, p['skinmix'][1])
    a = np.asarray(skin, np.float32); a = 255 * (a / 255) ** p.get('gam', 1); a = a * np.array(p.get('tone', (1, 1, 1)))
    if p.get('faceless'):
        W = a.shape[0]; y0, y1, x0, x1 = int(.34 * W), int(.72 * W), int(.76 * W), W; reg = a[y0:y1, x0:x1]; yy, xx = np.mgrid[0:1:reg.shape[0] * 1j, 0:1:reg.shape[1] * 1j]; k = np.clip(1.6 - 1.9 * np.hypot((yy - .5) / .5 * .9, np.clip((.42 - xx) / .42, 0, 1) * .9), 0, 1)[..., None]; flatc = a[int(.47 * W), int(.70 * W)] * 0 + np.median(a[int(.42 * W):int(.60 * W), int(.80 * W):int(.90 * W)].reshape(-1, 3), 0); a[y0:y1, x0:x1] = reg * (1 - k) + (flatc + nd.gaussian_filter(np.random.default_rng(1).normal(0, 9, reg.shape[:2]), 2)[..., None]) * k
        a = a * .55 + a.mean(-1, keepdims=True) * .45 + 14
    skin = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); hx = joint(v, 'head')
    parts.append(dict(co=v, we=W0, F=F[keep], U=U[keep], uv=BASE['texco'].astype(np.float64), img=skin, nrm=None, dens=lambda c: 2.6 if c[1] > head - .5 else 1.25, col=(0, 0, .42)))
    for k, n, f in fits:
        im = img(f'{k}/{n}/{n}_diffuse.png'); base = D + f'{k}/{n}/{n}'; nr = Image.open(base + '_normal.png').convert('RGB') if os.path.exists(base + '_normal.png') else None
        col = np.zeros((len(f['co']), 3))
        if n == suit:
            lab = comps(len(f['co']), f['F']); arr = np.asarray(im, np.float32) / 255; ao = np.asarray(img(f'{k}/{n}/{n}_ao.png', 'L').resize(im.size), np.float32) / 255 if os.path.exists(base + '_ao.png') else None
            low = {j: f['co'][lab == j][:, 1].min() for j in np.unique(lab)}; hip = joint(v, 'upperleg01.L')[1]; knee = joint(v, 'lowerleg01.L')[1]
            legs = [j for j in low if low[j] < (hip - 1.2 if suit != 'female_casualsuit02' else hip - .5)]; big = [j for j in low if j not in legs]
            if suit == 'male_casualsuit05': sz = {j: int((lab == j).sum()) for j in big}; jacket = max(sz, key=sz.get); shirt = [jacket]
            else: shirt = big
            col[np.isin(lab, legs), 1] = 1; col[np.isin(lab, shirt), 0] = 1; from PIL import ImageDraw
            mk = Image.new('L', im.size); dr = ImageDraw.Draw(mk); S = np.isin(lab[f['F'][:, 0]], shirt); H = im.size[1]
            for t in f['U'][S]: dr.polygon([(float(f['uv'][i][0]) * im.size[0], (1 - float(f['uv'][i][1])) * H) for i in t], fill=255)
            mask = np.asarray(mk) > 0; mask = nd.binary_dilation(mask, iterations=3)
            if suit == 'male_elegantsuit01': col[:] = [0, 0, 0]; col[:, 1] = 0; g2 = arr * 1.0
            else:
                strp = suit in ('male_casualsuit03', 'female_elegantsuit01'); L = neutral(im, mask, .30 if strp else .75, .74); g2 = np.where(mask[..., None], (L ** 1.0)[..., None], arr)
            if p.get('pants') == 'plain':
                pm = Image.new('L', im.size); dr = ImageDraw.Draw(pm)
                for t in f['U'][np.isin(lab[f['F'][:, 0]], legs)]: dr.polygon([(float(f['uv'][i][0]) * im.size[0], (1 - float(f['uv'][i][1])) * H) for i in t], fill=255)
                pmk = nd.binary_dilation(np.asarray(pm) > 0, iterations=3); lum = nd.gaussian_filter(arr @ np.array([.3, .5, .2], np.float32), 1.2); lum = .62 + (lum - lum[pmk].mean()) * (.45 if 'elegant' not in suit else 1.5); g2 = np.where(pmk[..., None], np.clip(lum, .05, 1)[..., None], g2)
            if ao is not None: g2 = g2 * (.35 + .65 * ao[..., None])
            im = Image.fromarray(np.clip(g2 * 255, 0, 255).astype(np.uint8))
        else: col[:, 2] = .7
        parts.append(dict(co=f['co'], we=f['we'], F=f['F'], U=f['U'], uv=f['uv'], img=im, nrm=nr, dens=1.0, col=col))
    if not p.get('faceless'):
        e = fit(v, 'eyes', 'low-poly'); im = Image.open(D + f"eyes/materials/{p.get('eye', 'brown')}_eye.png").convert('RGBA'); w = Image.new('RGBA', im.size, (235, 228, 220, 255)); w.alpha_composite(im); parts.append(dict(co=e['co'], we=e['we'], F=e['F'], U=e['U'], uv=e['uv'], img=w.convert('RGB'), nrm=None, dens=5.0, col=(0, 0, 1)))
    at = Atlas(1024)
    for q in parts:
        if q['nrm'] is not None and q['nrm'].size != q['img'].size: q['nrm'] = q['nrm'].resize(q['img'].size, Image.LANCZOS)
        at.add(q['img'], q['nrm'], q['uv'], q['co'], q['F'], q['U'], q['dens'])
    col, nr = at.pack()
    # hair, brows and lashes: cards with see-through edges, in one small picture
    hair = []; hs = ([('hair', p['hair'])] if p.get('hair') else []) + ([] if p.get('faceless') else [('eyebrows', p.get('brow', 'eyebrow001')), ('eyelashes', 'eyelashes01')]); HA = Image.new('RGBA', (1024, 1024), (60, 60, 60, 0)); slots = [(0, 0, 768, 1024), (768, 0, 256, 256), (768, 256, 256, 256)] if p.get('hair') else [(0, 0, 0, 0)] * 0 + [(768, 0, 256, 256), (768, 256, 256, 256)]
    for (k, n), (sx, sy, sw, sh) in zip(hs, slots):
        f = fit(v, k, n); d = D + f'{k}/{n}/'; pic = [x for x in sorted(os.listdir(d)) if x.endswith('.png') and 'normal' not in x][0]; im = Image.open(d + pic).convert('RGBA'); q = f['uv'][f['U']].reshape(-1, 2); lo, hi = np.maximum(q.min(0), 0), np.minimum(q.max(0), 1)
        a = np.asarray(im, np.float32); L = a[..., :3] @ np.array([.3, .5, .2], np.float32); al = a[..., 3]; m = al > 128
        if k == 'hair': mn = np.percentile(L[m], 60); L = np.clip(150 + (L - mn) * (62 / max(L[m].std(), 6)), 30, 255)
        else: L = np.full_like(L, 90 if k == 'eyebrows' else 26)
        ind = nd.distance_transform_edt(~m, return_distances=False, return_indices=True) if k == 'hair' else None
        if ind is not None: L = L[ind[0], ind[1]]
        im = Image.fromarray(np.dstack([L, L, L, al]).clip(0, 255).astype(np.uint8), 'RGBA'); W, H = im.size
        crop = im.crop((int(lo[0] * W), int((1 - hi[1]) * H), int(np.ceil(hi[0] * W)), int(np.ceil((1 - lo[1]) * H)))).resize((sw - 4, sh - 4), Image.LANCZOS); HA.paste(crop, (sx + 2, sy + 2))
        t = (f['uv'] - lo) / (hi - lo); uv = np.c_[(sx + 2 + t[:, 0] * (sw - 4)) / 1024, (sy + 2 + (1 - t[:, 1]) * (sh - 4)) / 1024]; hair.append(dict(co=f['co'], we=f['we'], F=f['F'], U=f['U'], uv2=uv, col=(1 if k != 'eyelashes' else 0, 0, 0)))
    for q in parts: q['uv2'] = at.uv(q['uv'], comps(len(q['uv']), q['U']))
    foot = min(q['co'][np.unique(q['F'])][:, 1].min() for q in parts); org = np.array([0, foot, 0])
    def flat(ps):
        P, N, T, C, J, WW, I = [], [], [], [], [], [], []; off = 0
        for q in ps:
            F_, U_ = q['F'], q['U']; co = q['co']; tri = np.r_[F_[:, [0, 1, 2]], F_[:, [0, 2, 3]]]; tu = np.r_[U_[:, [0, 1, 2]], U_[:, [0, 2, 3]]]; ok = (tri[:, 0] != tri[:, 2]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 1]); tri, tu = tri[ok], tu[ok]
            fn = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]); n = np.zeros_like(co)
            for k in range(3): np.add.at(n, tri[:, k], fn)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
            key = tri.ravel().astype(np.int64) * 200003 + tu.ravel(); u, inv = np.unique(key, return_inverse=True); vi = u // 200003; ti = u % 200003; we = q['we'][vi]; j = np.argsort(-we, 1)[:, :4]; w = np.take_along_axis(we, j, 1); w = w / w.sum(1, keepdims=True); c = q['col']; c = np.tile(np.array(c, float), (len(co), 1)) if np.ndim(c) < 2 else c
            P.append((co[vi] - org) * .1); N.append(n[vi]); T.append(q['uv2'][ti]); C.append(c[vi]); J.append(j); WW.append(w); I.append(inv.reshape(-1, 3) + off); off += len(u)
        return [np.concatenate(x) for x in (P, N, T, C, J, WW, I)]
    prims = [flat(parts)] + ([flat(hair)] if hair else []); jp = {b: (joint(v, HEADJ[b]) - org) * .1 for b in BONES}
    write(f'{OUT}/{name}.glb', prims, jp, [(col.convert('RGB'), nr), (HA.resize((512, 512), Image.LANCZOS), None)]); print(name, 'height %.2f' % ((v[np.unique(F[body])][:, 1].max() - foot) * .1), 'tris', [len(x[6]) for x in prims])

def write(path, prims, jp, pics):
    buf = bytearray(); bv = []; ac = []
    def put(b, **k): 
        while len(buf) % 4: buf.append(0)
        bv.append(dict(buffer=0, byteOffset=len(buf), byteLength=len(b), **k)); buf.extend(b); return len(bv) - 1
    def acc(a, ct, ty, **k): i = put(a.tobytes()); d = dict(bufferView=i, componentType=ct, count=len(a), type=ty, **k); ac.append(d); return len(ac) - 1
    mats = []; ims = []; tx = []
    for i, (c, n) in enumerate(pics[:len(prims)]):
        def pic(im):
            o = io.BytesIO(); im.save(o, 'PNG'); ims.append(dict(bufferView=put(o.getvalue()), mimeType='image/png')); tx.append(dict(source=len(ims) - 1)); return len(tx) - 1
        m = dict(name=['body', 'hair'][i], pbrMetallicRoughness=dict(baseColorTexture=dict(index=pic(c)), metallicFactor=0, roughnessFactor=.8))
        if n is not None: m['normalTexture'] = dict(index=pic(n))
        if i: m.update(alphaMode='MASK', alphaCutoff=.4, doubleSided=True)
        mats.append(m)
    pr = []
    for i, (P, N, T, C, J, W, I) in enumerate(prims):
        P = P.astype(np.float32); pr.append(dict(material=i, indices=acc(I.astype(np.uint32).ravel(), 5125, 'SCALAR'), attributes=dict(POSITION=acc(P, 5126, 'VEC3', min=P.min(0).tolist(), max=P.max(0).tolist()), NORMAL=acc(N.astype(np.float32), 5126, 'VEC3'), TEXCOORD_0=acc(T.astype(np.float32), 5126, 'VEC2'), COLOR_0=acc(C.astype(np.float32), 5126, 'VEC3'), JOINTS_0=acc(J.astype(np.uint8), 5121, 'VEC4'), WEIGHTS_0=acc(W.astype(np.float32), 5126, 'VEC4'))))
    nodes = []
    for b in BONES: q = jp[b] - (jp[PAR[b]] if PAR[b] else 0); nodes.append(dict(name=b, translation=[float(x) for x in q]))
    for i, b in enumerate(BONES): ch = [k for k, c in enumerate(BONES) if PAR[c] == b]; nodes[i].update(dict(children=ch) if ch else {})
    ib = np.tile(np.eye(4, dtype=np.float32), (len(BONES), 1, 1))
    for i, b in enumerate(BONES): ib[i, 3, :3] = -jp[b]
    nodes.append(dict(name='person', mesh=0, skin=0)); sk = dict(joints=list(range(len(BONES))), skeleton=0, inverseBindMatrices=acc(ib, 5126, 'MAT4'))
    js = dict(asset=dict(version='2.0', copyright='MakeHuman assets, CC0'), scene=0, scenes=[dict(nodes=[0, len(nodes) - 1])], nodes=nodes, meshes=[dict(primitives=pr)], skins=[sk], materials=mats, images=ims, textures=tx, accessors=ac, bufferViews=bv, buffers=[dict(byteLength=len(buf))])
    while len(buf) % 4: buf.append(0)
    j = json.dumps(js).encode(); j += b' ' * (-len(j) % 4); open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(j) + 8 + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + bytes(buf))

A, C_, B_ = 'asian', 'caucasian', 'african'; AV = ('average', 'average'); smile = {'mouth-corner-puller': .35}
MID, OLD, YNG, KID = dict(young=.55, old=.45), dict(old=1.0), dict(young=1.0), dict(child=.72, young=.28)
S = 'skinned_'
WHO = dict(
  mother=dict(g='female', race={A: .5, C_: .5}, age=dict(young=.68, old=.32), suit='female_elegantsuit01', shoes='shoes03', hair='bob01', skin='middleage_lightskinned_female_diffuse', pants='plain', face=smile, build={AV: 1}),
  father=dict(g='male', race={A: .5, C_: .5}, age=MID, suit='male_casualsuit03', shoes='shoes01', hair='short02', skin='middleage_lightskinned_male_diffuse', pants='plain', build={AV: .7, ('average', 'max'): .3}, face=smile),
  grandmother=dict(g='female', race={A: .45, C_: .55}, age=OLD, suit='female_elegantsuit01', shoes='shoes03', hair='bob02', skin='old_lightskinned_female_diffuse', pants='plain', tall=-.4, face=smile, brow='eyebrow004'),
  grandfather=dict(g='male', race={A: .4, C_: .6}, age=OLD, suit='male_casualsuit05', shoes='shoes01', hair='short04', skin='old_lightskinned_male_diffuse', pants='plain', tall=-.2, face=smile),
  sister=dict(g='female', race={A: .7, C_: .3}, age=YNG, suit='female_casualsuit01', shoes='shoes04', hair='long01', skin='young_lightskinned_female_diffuse3', build={AV: 1}, face=smile),
  brother=dict(g='male', race={A: .7, C_: .3}, age=YNG, suit='male_casualsuit04', shoes='shoes04', hair='short03', skin='young_lightskinned_male_diffuse3', build={AV: 1}, face=smile),
  child=dict(g='female', race={A: .5, C_: .5}, age=KID, suit='male_casualsuit04', shoes='shoes04', hair='short03', skin='young_lightskinned_female_diffuse', build={AV: 1}, face=smile),
  friend=dict(g='female', race={B_: 1}, age=YNG, suit='female_casualsuit01', shoes='shoes04', hair='afro01', skin='young_darkskinned_female_diffuse', build={AV: 1}, face=smile),
  guy=dict(g='male', race={B_: .9, C_: .1}, age=dict(young=.85, old=.15), suit='male_casualsuit02', shoes='shoes01', hair='short04', skin='young_darkskinned_male_diffuse', build={AV: 1}),
  partner=dict(g='female', race={C_: .85, A: .15}, age=YNG, suit='female_elegantsuit01', shoes='shoes03', hair='ponytail01', skin='young_lightskinned_female_diffuse2', pants='plain', eye='green', build={AV: 1}, face=smile),
  stranger=dict(g='male', race={C_: .8, A: .2}, age=dict(young=.75, old=.25), suit='male_casualsuit05', shoes='shoes03', hair='short01', skin='middleage_lightskinned_male_diffuse2', pants='plain', tall=.25),
  suit=dict(g='male', race={C_: .7, B_: .3}, age=MID, suit='male_elegantsuit01', shoes='shoes03', hair='short02', skin='middleage_lightskinned_male_diffuse', tall=.2),
  teacher=dict(g='female', race={B_: .55, C_: .45}, age=MID, suit='female_elegantsuit01', shoes='shoes03', hair='braid01', skin='middleage_darkskinned_female_diffuse', pants='plain', build={AV: 1}),
  faceless=dict(g='male', race={C_: 1}, age=YNG, suit='male_elegantsuit01', shoes='shoes03', hair=None, skin='young_lightskinned_male_diffuse', tall=.5, faceless=1),
)
if __name__ == '__main__':
    for n in (sys.argv[3:] or WHO): build(n, WHO[n])
