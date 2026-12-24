/* Dream walk cast: the people, animals and things a dream can name. Built from scanned models and
   rigged people (assets/walk/models, all public domain, see assets/walk/CREDITS.md) plus shapes made here.
   thing(what, color) stands on the ground with its front to +z. userData used by the walk:
   leaf + glow (door), lamp {h, r, k, dist} (gives light), top (height of a table or bed), hand (clock), glass (mirror). */
(function () {
  'use strict';
  window.DWCast = function (E) {
    const { THREE, A, T, decal, lerp, clamp, smooth, rnd, pick, C, B, M, add, glowMat, LOW, camera } = E, PI = Math.PI, V3 = THREE.Vector3, S = A.surf;
    const cyl = (r0, r1, h, n, open) => new THREE.CylinderGeometry(r0, r1, h, n || 16, 1, !!open), ball = (r, n) => new THREE.SphereGeometry(r, n || 20, (n || 20) * .7 | 0), lathe = (p, n) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), n || 28);
    const group = (...m) => { const g = new THREE.Group(); m.forEach(x => x && g.add(x)); return g; };
    const at = (o, x, y, z, ry) => { if (o) { o.position.set(x || 0, y || 0, z || 0); if (ry) o.rotation.y = ry; } return o; };
    // a rounded slab: cushions, phones, mattresses
    function soft(w, h, d, r) { r = Math.min(r, w / 2 - .001, d / 2 - .001); const s = new THREE.Shape(), x = w / 2 - r, y = d / 2 - r; s.absarc(x, y, r, 0, PI / 2); s.absarc(-x, y, r, PI / 2, PI); s.absarc(-x, -y, r, PI, PI * 1.5); s.absarc(x, -y, r, PI * 1.5, PI * 2); const b = Math.min(h * .42, r * .8), g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.001, h - 2 * b), bevelEnabled: true, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 4, curveSegments: 6 }); g.rotateX(-PI / 2); g.translate(0, b, 0); return g; }

    /* ===================== THINGS ===================== */
    const wood = c => (c ? S('oak', { m: 1.2, local: true, turn: 1, color: c }) : S('darkwood', { m: 1.2, local: true, turn: 1 }));
    const cloth = (c, m) => S('fabric', { m: m || .7, local: true, color: c, bump: .8 });
    const brass = () => M('#c9a04e', { metalness: 1, roughness: .28 }), steel = () => M('#b9bdc2', { metalness: 1, roughness: .32 }), ink = () => M('#15161a', { roughness: .5 });
    const gold = c => M(c || '#e2b04a', { metalness: 1, roughness: .22 });
    // a scan, painted with the dream's own colour when it names one
    function scan(id, o, color) { const g = A.place(id, Object.assign({}, o, color ? { mat: m => { const k = m.clone(); k.color = C(color).multiplyScalar(1.6); return k; } } : null)); return g; }
    function flameAt(g, x, y, z, s) { const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.flame, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(7, 4.6, 2.2) })); f.scale.set(.10 * s, .20 * s, 1); f.position.set(x, y, z); g.add(f); return f; }
    function door(color) {
      const g = new THREE.Group(), fr = S('oak', { m: 1.2, local: true, turn: 1, color: '#d8c6a8' }), w = S(color ? 'oak' : 'darkwood', { m: 1.1, local: true, turn: 1, color: color || '#c8a888' }), W = .96, H = 2.14, leaf = new THREE.Group();
      [-1, 1].forEach(s => { add(g, B(.12, H + .1, .20), fr, s * (W / 2 + .06), (H + .1) / 2, 0); add(g, B(.17, H + .16, .035), fr, s * (W / 2 + .085), (H + .16) / 2, .115); }); add(g, B(W + .24, .12, .20), fr, 0, H + .06, 0); add(g, B(W + .42, .17, .04), fr, 0, H + .10, .118); add(g, B(W, .02, .2), S('granite', { m: .8, local: true }), 0, .01, 0);
      leaf.position.set(-W / 2, 0, .05); const t = .045, x0 = W / 2; [[x0, .11, W, .22], [x0, H - .07, W, .14], [x0, .98, W, .15], [.065, H / 2, .13, H], [W - .065, H / 2, .13, H], [x0, H / 2, .11, H]].forEach(([x, y, w2, h2]) => add(leaf, B(w2 - .002, h2 - .002, t), w, x, y, 0));
      [[.13, x0 - .055], [x0 + .055, W - .13]].forEach(([a, b]) => [[.22, .905], [1.055, H - .14]].forEach(([c, d]) => { add(leaf, B(b - a, d - c, .018), w, (a + b) / 2, (c + d) / 2, 0); [-1, 1].forEach(s => add(leaf, new THREE.CylinderGeometry(.707 * (b - a - .06), .707 * (b - a), .012, 4, 1).rotateY(PI / 4).rotateX(s * PI / 2).scale(1, (d - c - .02) / (b - a), 1), w, (a + b) / 2, (c + d) / 2, s * .014)); }));
      [-1, 1].forEach(s => { add(leaf, B(.05, .20, .008), brass(), W - .075, 1.02, s * .026); const k = add(leaf, lathe([[0, 0], [.012, 0], [.012, .03], [.026, .036], [.031, .05], [.024, .066], [0, .07]], 18), brass(), W - .075, 1.04, s * .028); k.rotation.x = s * PI / 2; });
      g.add(leaf); g.userData.leaf = leaf; const glow = add(g, new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0, fog: false }), 0, H / 2, -.02); glow.castShadow = false; glow.userData.noCast = 1; g.userData.glow = glow; g.userData.back = add(g, new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0x020203 }), 0, H / 2, -.06); return g;
    }
    // shapes for flowers in a vase or a bunch
    const petalG = (() => { const g = new THREE.PlaneGeometry(.030, .052, 2, 4); g.translate(0, .026, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / .052, x = p.getX(i); p.setX(i, x * (.35 + 1.5 * y * (1.35 - y))); p.setZ(i, .014 * y * y - x * x * 9); } g.computeVertexNormals(); return g; })();
    function bunch(color, n) {
      const g = new THREE.Group(), cs = color ? [color, color, '#fff4ec'] : ['#e4506a', '#f4c64a', '#f29ab8', '#fbf4ec', '#8a62c8'], green = M('#4f7a34', { roughness: .8, side: THREE.DoubleSide }), eye = M('#e8b43a', { roughness: .9 }), pm = {};
      for (let i = 0; i < (n || 12); i++) { const a = rnd(0, 6.3), r = Math.sqrt(Math.random()) * .16, h = rnd(.26, .42), c = pick(cs), f = new THREE.Group(), m = pm[c] || (pm[c] = M(c, { roughness: .7, side: THREE.DoubleSide })); const x = Math.sin(a) * r, z = Math.cos(a) * r, st = add(g, cyl(.003, .004, h, 5), green, x * .6, h / 2, z * .6); st.rotation.set(z * 1.2 / h * .5, 0, -x * 1.2 / h * .5);
        for (let k = 0; k < 14; k++) { const p = add(f, petalG, m); p.rotation.set(k % 2 ? .95 : .55, k * 2 * PI / 7 + (k % 2) * .4, 0, 'YXZ'); p.userData.shared = 1; } add(f, ball(.012, 8), eye, 0, .008, 0).scale.y = .6; f.position.set(x, h, z); f.rotation.set(z * 2.4, 0, -x * 2.4); f.scale.setScalar(rnd(.9, 1.35)); g.add(f);
        for (let k = 0; k < 2; k++) { const l = add(g, petalG, green, x * .7, h * rnd(.35, .7), z * .7); l.scale.set(1.1, 2.1, 1); l.rotation.set(rnd(.4, 1.1), rnd(0, 6), 0, 'YXZ'); l.userData.shared = 1; } } return g;
    }
    function carBody(color, bus) {
      if (bus) {
        const g = new THREE.Group(), L = 9.4, paint = M(color || '#c23a2c', { metalness: .25, roughness: .28 }), glass = M('#0b0f14', { metalness: .6, roughness: .06 }), blk = M('#121315', { roughness: .7 }), cream = M('#ece4d2', { roughness: .4 });
        const s = new THREE.Shape(); const w = 1.22, h = 2.55, r = .3; s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); const bd = new THREE.ExtrudeGeometry(s, { depth: L - .3, bevelEnabled: true, bevelSize: .10, bevelOffset: -.10, bevelThickness: .15, bevelSegments: 5, curveSegments: 8 }); bd.translate(0, .42, -L / 2 + .15); add(g, bd, paint); add(g, B(2.46, .10, L - .1), cream, 0, 1.42, 0);
        for (let i = 0; i < 6; i++) [-1, 1].forEach(q => add(g, soft(.02, .9, 1.22, .06), glass, q * 1.222, 1.60, -3.4 + i * 1.34)); add(g, B(2.1, 1.15, .03), glass, 0, 1.98, L / 2 - .02); add(g, B(1.9, .8, .03), glass, 0, 2.1, -L / 2 + .02); add(g, B(1.4, .24, .03), glowMat('#ffb050', 1.6), 0, 2.74, L / 2 - .02);
        [-1, 1].forEach(q => { add(g, cyl(.13, .13, .05, 20).rotateX(PI / 2), glowMat('#fff2d8', 2.2), q * .85, .82, L / 2 + .02); add(g, B(.2, .12, .03), glowMat('#ff2a1a', 1.4), q * .9, .9, -L / 2 - .01); [-3, 2.9].forEach(z => { add(g, cyl(.46, .46, .28, 28).rotateZ(PI / 2), blk, q * 1.08, .46, z); add(g, cyl(.22, .24, .30, 20).rotateZ(PI / 2), steel(), q * 1.08, .46, z); }); }); add(g, B(2.5, .22, .2), blk, 0, .52, L / 2); return g;
      }
      const old = !color && Math.random() < .35 && A.has('covered_car'); let g = old ? A.place('covered_car') : null; if (g) return g;
      g = A.place('~car_1', { mat: m => { const k = m.clone(); if (/paint/i.test(m.name)) { k.color = C(color || pick(['#7d1d1d', '#1f3654', '#c9c9c4', '#191b1f', '#3f5145', '#8f8a7e'])); k.metalness = .30; k.roughness = .22; k.envMapIntensity = 1.3; } if (/alloy/i.test(m.name)) { k.metalness = 1; k.roughness = .3; } if (/trim/i.test(m.name)) { k.color = C('#101113'); k.roughness = .6; } if (/head/i.test(m.name)) { k.roughness = .1; k.envMapIntensity = 1.5; } if (/tail/i.test(m.name)) { k.roughness = .15; k.color = C('#7a0c0a'); } if (/glass|window/i.test(m.name)) { k.color = C('#0b1016'); k.metalness = .6; k.roughness = .05; k.envMapIntensity = 1.4; } return k; } });
      return g || group(add(new THREE.Group(), B(1.8, 1.2, 4.2), M(color || '#3a5ac8'), 0, .7, 0).parent);
    }
    function boat(color) {
      const g = new THREE.Group(), hull = S('oak', { m: 1.4, local: true, turn: 1, color: color || '#f0ece0', side: THREE.DoubleSide }), inn = S('oak', { m: 1.4, local: true, turn: 1, color: '#b98e60' }), L = 4.4, nu = 24, nv = 10, p = [], ix = [];
      for (let i = 0; i <= nu; i++) { const t = i / nu, w = .82 * Math.pow(Math.sin(Math.min(1, .16 + t * .92) * PI * .5 + (t > .5 ? (t - .5) * PI * .92 : 0)), .8); for (let j = 0; j <= nv; j++) { const a = j / nv * 2 - 1; p.push(Math.sign(a) * Math.pow(Math.abs(a), .7) * Math.max(.02, w), -.32 + (.72 + .3 * Math.pow(t * 2 - 1, 2)) * Math.pow(Math.abs(a), 2.2) + .12 * Math.pow(t * 2 - 1, 4), (t - .5) * L); } }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, c = a + nv + 1; ix.push(a, c, a + 1, a + 1, c, c + 1); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(ix); q.computeVertexNormals(); add(g, q, hull);
      [-1.1, .1, 1.2].forEach(z => add(g, B(1.36, .04, .26), inn, 0, .18, z)); const oar = add(g, cyl(.022, .026, 2.4, 8), inn, .5, .42, 0); oar.rotation.set(PI / 2 - .1, 0, .12); return g;
    }
    function thing(what, color) {
      const g = new THREE.Group(), c = color || null; let m;
      switch (what) {
        case 'bed': m = scan('GothicBed_01', {}); if (!m) { m = new THREE.Group(); add(m, soft(1.5, .3, 2, .1), cloth('#e8e4da'), 0, .3, 0); } g.add(m); if (c) { const q = add(g, soft(1.42, .10, 1.30, .08), cloth(c), 0, .60, .30); q.scale.y = 1; } g.userData.top = .66; return g;
        case 'table': m = scan('wooden_table_02', { ry: 0 }, c); if (m) { m.userData.top = m.userData.size.y; return m; } add(g, B(1.3, .06, .8), wood(c), 0, .75, 0); g.userData.top = .78; return g;
        case 'chair': return scan(pick(['painted_wooden_chair_01', 'dining_chair_02']), {}, c) || scan('dining_chair_02', {}, c) || g;
        case 'sofa': return scan('sofa_02', {}, c) || g;
        case 'furniture': g.add(at(scan('Sofa_01', {}, c) || new THREE.Group(), 0, 0, 0)); g.add(at(scan('painted_wooden_cabinet', {}) || new THREE.Group(), 1.7, 0, -.1)); return g;
        case 'door': return door(c);
        case 'key': { const k = gold(c); add(g, new THREE.TorusGeometry(.045, .011, 12, 32), k, 0, 0, 0); add(g, new THREE.TorusGeometry(.016, .007, 8, 20), k, 0, .052, 0); add(g, cyl(.0095, .0095, .19, 14), k, 0, -.135, 0); [-.06, -.085].forEach(y => add(g, new THREE.TorusGeometry(.012, .005, 8, 18).rotateX(PI / 2), k, 0, y, 0)); [[.026, -.215, .02], [.032, -.195, .012], [.022, -.178, .012]].forEach(([w, y, h]) => add(g, B(w, h, .009), k, w / 2, y, 0)); g.scale.setScalar(1.25); return g; }
        case 'phone': { add(g, soft(.074, .0085, .152, .012).rotateX(PI / 2), M('#17181b', { metalness: .7, roughness: .25 }), 0, 0, -.006); const scr = canvasPhone(); add(g, new THREE.PlaneGeometry(.066, .143), scr, 0, 0, .0046); return g; }
        case 'car': return carBody(c); case 'bus': return carBody(c, 1); case 'boat': return boat(c);
        case 'stairs': { const w = S('woodfloor', { m: 1.6, local: true }), r = S('plaster', { m: 2, local: true }), rail = wood(); for (let i = 0; i < 12; i++) { add(g, B(1.5, .04, .32), w, 0, .175 * (i + 1), -i * .28); add(g, B(1.46, .175, .03), r, 0, .175 * i + .087, -i * .28 + .13); [-1, 1].forEach(s => add(g, cyl(.016, .016, .86, 8), rail, s * .68, .175 * (i + 1) + .43, -i * .28)); } [-1, 1].forEach(s => { const L = Math.hypot(12 * .28, 12 * .175), h = add(g, B(.06, .05, L), rail, s * .68, .175 * 6.5 + .88, -5.5 * .28); h.rotation.x = Math.atan2(.175, .28); add(g, cyl(.045, .05, 1.2, 12), rail, s * .68, .6, .2); add(g, ball(.06, 14), rail, s * .68, 1.24, .2); }); return g; }
        case 'mirror': { const f = S('oak', { m: .9, local: true, turn: 1, color: c || '#b08a4e' }), w = .92, h = 1.6; [[0, h / 2, w + .14, .09], [0, -h / 2, w + .14, .09]].forEach(([x, y, a, b]) => add(g, soft(a, .06, b, .03).rotateX(PI / 2), f, x, y, -.03)); [-1, 1].forEach(s => add(g, soft(.09, .06, h, .03).rotateX(PI / 2), f, s * w / 2, 0, -.03)); const gl = add(g, new THREE.PlaneGeometry(w - .04, h - .04), M('#c8d0d6', { metalness: 1, roughness: .03, envMapIntensity: 1.2 }), 0, 0, .012); add(g, B(w, h, .02), ink(), 0, 0, -.02); g.userData.glass = gl; return g; }
        case 'book': { const cv = S('velvet', { m: .3, local: true, color: c || '#7a2a26' }), pg = M('#efe6cf', { roughness: .95 }); add(g, B(.17, .034, .235), pg, .003, .022, 0); [.002, .042].forEach(y => add(g, B(.18, .005, .25), cv, 0, y, 0)); add(g, cyl(.0225, .0225, .25, 14, false).rotateX(PI / 2), cv, -.088, .022, 0).scale.x = .4; g.rotation.y = .3; return group(g); }
        case 'paper': { const p = new THREE.PlaneGeometry(.21, .297, 8, 10), a = p.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 9 + a.getY(i) * 6) * .006 + a.getX(i) * a.getX(i) * .5); p.computeVertexNormals(); add(g, p, new THREE.MeshStandardMaterial({ map: T.glyphs, roughness: .9, side: THREE.DoubleSide })); g.scale.setScalar(1.5); return group(g); }
        case 'desk': m = scan(c ? 'SchoolDesk_01' : pick(['metal_office_desk', 'SchoolDesk_01']), {}) || scan('SchoolDesk_01', {}); if (m) { m.userData.top = m.userData.size.y; return m; } return g;
        case 'blackboard': { add(g, B(3.6, 1.35, .03), S('concrete', { m: 3, local: true, color: '#2f4a3c', bump: .3 }), 0, 1.6, 0); const f = S('oak', { m: 1.2, local: true, turn: 1 }); [[0, 2.31, 3.72, .06], [0, .9, 3.72, .06]].forEach(([x, y, w, h]) => add(g, B(w, h, .06), f, x, y, 0)); [-1, 1].forEach(s => add(g, B(.06, 1.44, .06), f, s * 1.83, 1.6, 0)); add(g, B(3.6, .02, .1), f, 0, .94, .06); const wr = decal(T.chalk || T.glyphs, 2.6, .9, { opacity: .5 }); if (wr) { wr.position.set(-.2, 1.65, .02); g.add(wr); } for (let i = 0; i < 3; i++) add(g, cyl(.006, .006, .07, 8).rotateZ(PI / 2), M('#f4f2ea'), -.8 + i * .5, .958, .07); return g; }
        case 'flowers': { const v = scan('ceramic_vase_01', { h: .26 }); const b = bunch(c, 16); if (v) { g.add(v); b.position.y = .10; } g.add(b); g.scale.setScalar(1.7); return group(g); }
        case 'tree': A.trees(g, [{ kind: A.has('tree_big') ? 'big' : 'small', x: 0, y: -.05, z: 0, s: A.has('tree_big') ? .42 : 1.2, ry: rnd(0, 6) }], c ? { tint: c } : {}); return g;
        case 'house': return scan(pick(['~house_1', '~house_2']), {}, c) || g;
        case 'lamp': m = scan('vintage_oil_lamp', { h: .55 }); if (m) { const t = new THREE.Group(), tb = scan('side_table_01', {}); if (tb) { t.add(tb); m.position.y = tb.userData.size.y; } t.add(m); const y = m.position.y + .30; flameAt(t, 0, y, 0, .5); t.userData.lamp = { h: y + .1, r: 0, k: 1.6, dist: 7, fire: 1 }; return t; } g.userData.lamp = { h: 1.4, r: 0, k: 1.5, dist: 7 }; return g;
        case 'streetlamp': m = scan('street_lamp_01', { h: 4.1 }); if (!m) { m = new THREE.Group(); add(m, cyl(.05, .08, 4, 10), ink(), 0, 2, 0); } m.userData.lamp = { h: 3.75, r: 0, k: 2.6, dist: 15 }; m.userData.bulb = add(m, ball(.075, 12), glowMat('#ffd9a0', E.look && (E.look.night || E.look.elev < .2) ? 9 : .5), 0, 3.62, 0); m.userData.bulb.castShadow = false; return m;
        case 'bench': { const wd = S('oak', { m: 1.1, local: true, turn: 0, color: c || '#8a5c34', dye: .75, rough: .8 }), ir = M('#1f2624', { metalness: .7, roughness: .5 }), W = 1.75, sl = (y, z, a, h) => { const q = add(g, soft(W, .032, h || .085, .008), wd, 0, y, z); q.rotation.x = a; }; // slats on cast-iron ends
          [.20, .10, 0, -.10].forEach((z, i) => sl(.425 - i * .008 + (i ? 0 : -.012), z + .02, i ? 0 : .35)); [.56, .67, .78, .89].forEach((y, i) => sl(y - .02, -.155 - i * .032, PI / 2 - .28, .09));
          [-1, 0, 1].forEach(s => { const x = s * (W / 2 - .10), t = (pts, r) => add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(x, q[0], q[1]))), 22, r, 8), ir); t([[0, .27], [.10, .235], [.28, .25], [.40, .215], [.405, 0], [.41, -.10], [.62, -.165], [.90, -.27]], .017); t([[0, -.26], [.12, -.20], [.28, -.15], [.41, -.10]], .017); if (s) { t([[.40, .215], [.55, .245], [.625, .20], [.63, 0], [.66, -.17]], .015); add(g, ball(.026, 12), ir, x, .625, .225); } add(g, B(.05, .018, .09), ir, x, .009, .27); add(g, B(.05, .018, .09), ir, x, .009, -.26); }); return g; }
        case 'clock': { m = scan('wall_clock', { h: .42 }); if (m) { m.children[0].position.y = -.21; g.add(m); } else add(g, cyl(.21, .21, .04, 32).rotateX(PI / 2), M('#f2eee2')); const h = add(g, B(.007, .15, .004), M('#a8281e'), 0, .06, .040), piv = new THREE.Group(); g.remove(h); piv.add(h); piv.position.z = .004; g.add(piv); g.userData.hand = piv; return g; }
        case 'cake': { m = scan('strawberry_chocolate_cake', { h: .15 }, c); if (m) { g.add(m); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28, x = Math.sin(a) * .10, z = Math.cos(a) * .10; add(g, cyl(.004, .004, .07, 8), M(pick(['#e86a8a', '#f4d04a', '#7ab8e8', '#fbf6ea'])), x, .18, z); flameAt(g, x, .23, z, .22); } g.userData.lamp = { h: .4, r: 0, k: .8, dist: 4, fire: 1 }; } return g; }
        case 'ring': { const k = gold(c); add(g, new THREE.TorusGeometry(.012, .0018, 12, 48), k, 0, .014, 0); add(g, new THREE.OctahedronGeometry(.0052, 1), M('#eef6ff', { metalness: .1, roughness: .02, envMapIntensity: 3 }), 0, .030, 0); const bx = add(g, soft(.062, .03, .062, .008), S('velvet', { m: .2, local: true, color: '#3a1020' }), 0, -.016, 0); bx.castShadow = true; g.scale.setScalar(3); return group(at(g, 0, .05, 0)); }
        case 'bag': return scan('vintage_suitcase', { s: 1, kind: 0 }, c) || g;
        case 'box': return scan('cardboard_box_01', { s: 1.2 }, c) || g;
        case 'gift': { add(g, soft(.42, .32, .42, .012), S('fabric', { m: .5, local: true, color: c || '#b32a34', bump: .3, rough: .5 }), 0, 0, 0); const r = M('#e8c878', { roughness: .3, metalness: .3, side: THREE.DoubleSide }); add(g, B(.05, .325, .424), r, 0, .161, 0); add(g, B(.424, .325, .05), r, 0, .161, 0); [-1, 1].forEach(s => { const k = add(g, new THREE.TorusGeometry(.055, .018, 6, 22), r, s * .058, .37, 0); k.scale.set(1, .75, .7); k.rotation.z = s * .5; }); return g; }
        case 'window': { const f = M('#f0ece2', { roughness: .5 }), gl = add(g, new THREE.PlaneGeometry(1.1, 1.35), glowMat('#9ab8dc', E.look && E.look.night ? .12 : 1.2), 0, 0, .012); gl.castShadow = false; [[0, .7, 1.24, .08], [0, -.7, 1.24, .08], [0, .1, 1.1, .035]].forEach(([x, y, w, h]) => add(g, B(w, h, .07), f, x, y, .03)); [-.58, 0, .58].forEach(x => add(g, B(x ? .08 : .035, 1.4, .07), f, x, 0, .03)); add(g, B(1.36, .04, .16), f, 0, -.75, .07); return g; }
        case 'stove': { m = scan('electric_stove', { s: 1.05 }); if (!m) return null; g.add(m); const p = scan('brass_pot_01', { s: .8 }); if (p) { p.position.set(-.10, m.userData.size.y * .97, .02); g.add(p); } return g; }
        case 'candle': { m = scan('brass_candleholders', { kind: 0, h: .5 }); const w = M('#f2e8d0', { roughness: .5, emissive: C('#6a3a10') }); add(g, cyl(.05, .055, .012, 24), brass(), 0, .006, 0); add(g, cyl(.018, .019, .16, 18), w, 0, .09, 0); flameAt(g, 0, .215, 0, .55); g.userData.lamp = { h: .45, r: 0, k: 1.2, dist: 5, fire: 1 }; return g; }
        case 'money': { const k = gold(), cg = cyl(.013, .013, .002, 24); for (let s = 0; s < 6; s++) { const n = 3 + Math.random() * 9 | 0, x = rnd(-.09, .09), z = rnd(-.07, .07); for (let i = 0; i < n; i++) add(g, cg, k, x + rnd(-.001, .001), .001 + i * .0021, z + rnd(-.001, .001)); } for (let i = 0; i < 16; i++) { const q = add(g, cg, k, rnd(-.16, .16), .002, rnd(-.13, .13)); q.rotation.set(rnd(-.15, .15), 0, rnd(-.15, .15)); } const bill = M('#8fae86', { roughness: .9, side: THREE.DoubleSide }); for (let i = 0; i < 5; i++) { const q = add(g, B(.156, .0008, .066), bill, rnd(-.1, .1), .002 + i * .001, rnd(-.12, .12)); q.rotation.y = rnd(0, 3); } g.scale.setScalar(1.6); return group(g); }
        case 'letter': { const p = S('fabric', { m: .6, local: true, color: '#f3ead6', bump: .2 }); add(g, B(.22, .003, .14), p, 0, .002, 0); const s = new THREE.Shape(); s.moveTo(-.109, 0); s.lineTo(.109, 0); s.lineTo(0, .085); add(g, new THREE.ShapeGeometry(s).rotateX(-PI / 2).rotateY(PI), M('#e8dcc2', { roughness: .9, side: THREE.DoubleSide }), 0, .005, -.07); add(g, cyl(.014, .015, .004, 20), M('#8e1f1f', { roughness: .35 }), 0, .007, .012); g.rotation.y = .4; return group(g); }
        case 'knife': { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(.17, 0); s.quadraticCurveTo(.20, .008, .205, .024); s.lineTo(0, .034); add(g, new THREE.ExtrudeGeometry(s, { depth: .0016, bevelEnabled: true, bevelSize: .0004, bevelThickness: .0004, bevelSegments: 1 }).rotateX(-PI / 2), M('#dfe3e8', { metalness: 1, roughness: .14 }), 0, .004, .017); add(g, soft(.115, .018, .024, .006), wood(), -.056, 0, 0); g.scale.setScalar(1.3); return group(g); }
        case 'ball': { const q = add(g, ball(.14, 32), S('fabric', { m: .5, local: true, color: c || '#c8322e', bump: .2, rough: .6 }), 0, .14, 0); add(q, new THREE.TorusGeometry(.1405, .0022, 6, 48), M('#f4efe4')); return g; }
        case 'umbrella': { const s = new THREE.SphereGeometry(.62, 8, 6, 0, PI * 2, 0, PI * .36); s.scale(1, .72, 1); const k = add(g, s, S('fabric', { m: .6, local: true, color: c || '#2c3866', side: THREE.DoubleSide }), 0, 1.36, 0); k.castShadow = true; add(g, cyl(.007, .007, .95, 10), steel(), 0, 1.36, 0); add(g, new THREE.TorusGeometry(.04, .010, 8, 20, PI), wood(), .04, .885, 0).rotation.x = PI; add(g, cyl(.004, .002, .06, 8), steel(), 0, 1.84, 0); return g; }
        case 'computer': m = scan('classic_laptop', { h: .3 }, c); if (m) g.add(m); return g;
        case 'food': m = scan('tea_set_01', { s: 1 }); if (m) return m; add(g, lathe([[0, 0], [.09, .004], [.13, .022], [.128, .026], [.088, .010], [0, .008]]), M('#f2eee4', { roughness: .2 })); return g;
        case 'bottle': m = scan('wine_bottles_01', { h: .32 }, c); return m || g;
        case 'bridge': { const w = S('oldfloor', { m: 2, local: true, turn: 1 }), d = wood(); for (let i = 0; i < 40; i++) add(g, B(2.6, .06, .26), w, 0, .28 + Math.sin(i / 39 * PI) * .9, -i * .28); [-1, 1].forEach(s => { for (let i = 0; i <= 8; i++) add(g, cyl(.05, .06, 1.2, 10), d, s * 1.25, .8 + Math.sin(i / 8 * PI) * .9, -i * 1.36); for (let i = 0; i < 24; i++) { const t = (i + .5) / 24, q = add(g, B(.07, .07, .50), d, s * 1.25, 1.36 + Math.sin(t * PI) * .9, -t * 10.9); q.rotation.x = Math.cos(t * PI) * .9 * PI / 10.9; } }); return g; }
        case 'teeth': for (let i = 0; i < 12; i++) { const t = tooth(); t.position.set(rnd(-.2, .2), .02, rnd(-.2, .2)); t.rotation.set(rnd(0, 6), rnd(0, 6), 0); g.add(t); } return g;
        case 'cabinet': return scan(pick(['vintage_cabinet_01', 'painted_wooden_cabinet']), {}, c) || g; case 'bookshelf': return scan('wooden_bookshelf_worn', {}) || g; case 'plant': return scan(pick(['potted_plant_01', 'potted_plant_02']), {}) || g;
        default: return null;
      }
    }
    function canvasPhone() { const cv = document.createElement('canvas'); cv.width = 132; cv.height = 286; const x = cv.getContext('2d'); x.fillStyle = '#e9e4d8'; x.fillRect(0, 0, 132, 286); x.strokeStyle = '#cfc8b8'; for (let i = 0; i < 9; i++) { x.lineWidth = 2 + i % 3 * 2; x.beginPath(); x.moveTo(-10, i * 40 - 20); x.bezierCurveTo(40, i * 34, 90, i * 46 - 30, 142, i * 36); x.stroke(); } x.fillStyle = 'rgba(20,22,28,.86)'; x.fillRect(0, 0, 132, 60); x.fillRect(0, 226, 132, 60); x.fillStyle = '#fff'; x.font = '600 13px sans-serif'; x.textAlign = 'center'; x.fillText('No signal', 66, 34); x.strokeStyle = '#d2483a'; x.lineWidth = 3; x.beginPath(); x.arc(66, 143, 15, 0, 5.4); x.stroke(); const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.1, 1.1, 1.1) }); }

    /* ===================== PEOPLE ===================== */
    // who -> the scanned-look person, and the colours of shirt, trousers and hair
    const LOOK = {
      mother: { m: 'mother', shirt: '#b4546a', pants: '#3c3a48', hair: '#3a2418' }, father: { m: 'father', shirt: '#4a6e96', pants: '#4a4238', hair: '#2c211a' },
      grandmother: { m: 'grandmother', shirt: '#8a78a8', pants: '#5a5560', hair: '#d6d4d0', old: 1 }, grandfather: { m: 'grandfather', shirt: '#8a7a58', pants: '#4a4640', hair: '#cfcdc8', old: 1 },
      sister: { m: 'sister', shirt: '#dc9a4a', pants: '#ffffff', hair: '#3a2418' }, brother: { m: 'brother', shirt: '#4f8a68', pants: '#ffffff', hair: '#241a14' }, child: { m: 'child', shirt: '#e6b83c', pants: '#ffffff', hair: '#4a3020' },
      friend: { m: 'friend', shirt: '#3f9a94', pants: '#ffffff', hair: '#2a1c16' }, partner: { m: 'partner', shirt: '#b8343c', pants: '#2c2a30', hair: '#5a3a22' }, ex: { m: 'brother', shirt: '#74747e', pants: '#8890a0', hair: '#3a2a20' },
      stranger: { m: 'stranger', shirt: '#565a5e', pants: '#34363c', hair: '#221a16' }, faceless: { m: 'faceless', shirt: '#ffffff', pants: '#ffffff', hair: '#222222' }, teacher: { m: 'teacher', shirt: '#7a5a48', pants: '#3a3a42', hair: '#1c1614', book: 1 },
      doctor: { m: 'stranger', shirt: '#f6f8fa', pants: '#4a5a6a', hair: '#2a221e', gain: 1.25 }, police: { m: 'guy', shirt: '#24345e', pants: '#46506e', hair: '#111111', cap: 1 }, boss: { m: 'suit', shirt: '#ffffff', pants: '#ffffff', hair: '#2a2420' }, guy: { m: 'guy', shirt: '#9a4a3a', pants: '#ffffff', hair: '#15100e' }
    };
    const CROWD = ['stranger', 'friend', 'sister', 'father', 'mother', 'boss', 'brother', 'guy', 'grandfather', 'partner', 'child', 'teacher'];
    const SHADE = ['#8c4a40', '#4a6078', '#6c7a58', '#c49a58', '#745a80', '#9a9a96', '#3e4a5c', '#b07a58', '#dcd2be', '#5a3c34'];
    const pid = who => 'person_' + (LOOK[who] || LOOK.stranger).m;
    const BN = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'uarmL', 'larmL', 'handL', 'thighL', 'calfL', 'footL', 'clavR', 'uarmR', 'larmR', 'handR', 'thighR', 'calfR', 'footR'];
    function bodyMat(src, un, hair) {
      const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap || null, vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: hair ? .55 : .8, side: hair ? THREE.DoubleSide : THREE.FrontSide, alphaTest: hair ? .38 : 0 }); if (hair) m.alphaToCoverage = true;
      A.hook(m, 'person' + (hair ? 'H' : ''), sh => { Object.assign(sh.uniforms, un);
        sh.fragmentShader = 'uniform vec3 pShirt,pPants,pHair;uniform float pGhost;\n' + sh.fragmentShader.replace('#include <color_fragment>', hair ? 'diffuseColor.rgb*=mix(vec3(.35),pHair*2.1,vColor.r);' : 'diffuseColor.rgb*=mix(vec3(1.),pShirt*1.55,vColor.r)*mix(vec3(1.),pPants*1.5,vColor.g);float pSkin=step(.3,vColor.b)*step(vColor.b,.55);')
          .replace('#include <roughnessmap_fragment>', hair ? 'float roughnessFactor=.52;' : 'float roughnessFactor=clamp(.97-vColor.b*.92,.06,1.);')
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          ${hair ? '' : '{float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);reflectedLight.indirectDiffuse*=1.35+pSkin*vec3(.85,.62,.52);reflectedLight.directDiffuse+=pSkin*diffuseColor.rgb*vec3(.10,.025,.015)*(1.-nv);}'}`)
          .replace('#include <output_fragment>', 'outgoingLight+=pGhost*vec3(.55,.68,1.)*(.10+pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.)*1.1);\n#include <output_fragment>'); });
      return m;
    }
    // a black figure that smokes at its edges
    const shadeU = { sT: { value: 0 } };
    function shadeMat() { const m = new THREE.MeshStandardMaterial({ color: 0x020203, roughness: 1, envMapIntensity: 0 }); m.alphaToCoverage = true;
      A.hook(m, 'shade', sh => { sh.uniforms.sT = shadeU.sT; sh.vertexShader = 'uniform float sT;varying vec3 sP;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\nsP=transformed;').replace('#include <project_vertex>', 'transformed+=objectNormal*.012*sin(sP.y*19.+sT*2.3);\n#include <project_vertex>');
        sh.fragmentShader = `uniform float sT;varying vec3 sP;
          #ifndef DW_NOISE
          #define DW_NOISE
          ${A.NOISE}
          #endif\n` + sh.fragmentShader.replace('#include <alphatest_fragment>', 'float nv=abs(dot(normalize(vNormal),normalize(vViewPosition)));float sn=dwf(sP.xy*vec2(9.,5.)+vec2(sP.z*7.,-sT*.7));if(nv*1.5+(sn-.5)*.8<.24)discard;'); }); m.side = THREE.DoubleSide; return m; }
    const bones0 = {};
    function person(o) {
      const id = 'person_' + o.m, src = A.model(id), g = new THREE.Group(), body = new THREE.Group(); g.add(body); const a = { g, body, ph: rnd(0, 6.28), old: o.old, id }; if (!src || !src.skinned) return a;
      const root = src.skinned.clone(true), b = {}, un = { pShirt: { value: C(o.shirt || '#888888').multiplyScalar(o.gain || 1) }, pPants: { value: C(o.pants || '#ffffff') }, pHair: { value: C(o.hair || '#2a1c14') }, pGhost: { value: 0 } };
      const old = [], neu = []; src.skinned.traverse(x => old.push(x)); root.traverse(x => { neu.push(x); if (x.isBone || BN.includes(x.name)) b[x.name] = x; });
      neu.forEach((x, i) => { if (!x.isSkinnedMesh) return; const s = old[i]; x.skeleton = new THREE.Skeleton(s.skeleton.bones.map(q => neu[old.indexOf(q)]), s.skeleton.boneInverses); x.bindMatrix.copy(s.bindMatrix); x.bindMatrixInverse.copy(s.bindMatrixInverse); const hair = s.material.name === 'hair' || s.material.alphaTest > 0; x.material = o.shade ? shadeMat() : bodyMat(s.material, un, hair); x.castShadow = x.receiveShadow = true; x.frustumCulled = false; x.userData.shared = 0; x.geometry.userData.shared = 1; });
      if (!bones0[id]) { const r = bones0[id] = { p: {}, d: {} }; BN.forEach(n => { r.p[n] = b[n].position.clone(); }); [['uarm', 'larm'], ['larm', 'hand'], ['thigh', 'calf'], ['calf', 'foot']].forEach(([p, c]) => 'LR'.split('').forEach(s => { r.d[p + s] = b[c + s].position.clone().normalize(); })); r.hip = r.p.hips.y; r.leg = r.p.calfL.length() + r.p.footL.length(); }
      body.add(root); Object.assign(a, { b, r: bones0[id], un, cur: null }); return a;
    }
    // a pose: directions of the limbs in body space (x = the person's left, y = up, z = forward) and angles of the back and head
    const rest = () => ({ hy: 0, hx: 0, hz: 0, hp: 0, hr: 0, tw: 0, lean: 0, side: 0, hd: 0, hn: 0, cl: 0, uL: [.17, -1, -.02], lL: [.07, -1, .20], uR: [-.17, -1, -.02], lR: [-.07, -1, .20], tL: [.045, -1, .02], cL: [.0, -1, -.03], tR: [-.045, -1, .02], cR: [0, -1, -.03], fL: 0, fR: 0 });
    const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), qp = new THREE.Quaternion(), e0 = new THREE.Euler(), v0 = new V3(), v1 = new V3(), YUP = new V3(0, 1, 0);
    function solve(a, p) {
      const { b, r } = a, W = {}; if (!b) return;
      b.hips.position.set(r.p.hips.x + p.hx, r.hip + p.hy, r.p.hips.z + p.hz); e0.set(p.hp, 0, p.hr); b.hips.quaternion.setFromEuler(e0); W.hips = b.hips.quaternion.clone();
      const step = (n, par, x, y, z) => { e0.set(x, y, z, 'YXZ'); b[n].quaternion.setFromEuler(e0); W[n] = W[par].clone().multiply(b[n].quaternion); };
      step('spine', 'hips', p.lean * .45 - p.hp * .4, p.tw * .4, p.side * .5 - p.hr * .6); step('chest', 'spine', p.lean * .55, p.tw * .6, p.side * .5 - p.hr * .4); step('neck', 'chest', -p.lean * .35 + p.hn * .4, p.hd * .4, 0); step('head', 'neck', -p.lean * .3 + p.hn * .6, p.hd * .6, -p.side * .4);
      ['L', 'R'].forEach(s => { const k = s === 'L' ? 1 : -1;
        step('clav' + s, 'chest', 0, 0, k * p.cl); aim('uarm' + s, 'clav' + s, p['u' + s]); aim('larm' + s, 'uarm' + s, p['l' + s]); b['hand' + s].quaternion.identity(); W['hand' + s] = W['larm' + s];
        aim('thigh' + s, 'hips', p['t' + s]); aim('calf' + s, 'thigh' + s, p['c' + s]); e0.set(p['f' + s], k * .12, 0); q0.setFromEuler(e0); b['foot' + s].quaternion.copy(qp.copy(W['calf' + s]).invert().multiply(q0)); });
      function aim(n, par, d) { const dr = v0.copy(r.d[n]).applyQuaternion(W[par]); v1.set(d[0], d[1], d[2]).normalize(); q1.setFromUnitVectors(dr, v1); W[n] = q1.clone().multiply(W[par]); b[n].quaternion.copy(qp.copy(W[par]).invert().multiply(W[n])); }
    }
    function mixPose(a, p, k) { if (!a.cur) { a.cur = p; return p; } const c = a.cur; for (const n in p) { if (typeof p[n] === 'number') c[n] += (p[n] - c[n]) * k; else for (let i = 0; i < 3; i++) c[n][i] += (p[n][i] - c[n][i]) * k; } return c; }
    const tmpV = new V3();
    function posePerson(a, t, dt, walking) {
      const p = rest(), ph = a.ph || 0, br = Math.sin(t * 1.5 + ph), slow = Math.sin(t * .31 + ph * 2); let k = Math.min(1, dt * 7); a.fit = a.r.hip;
      p.lean = .02 + br * .008; p.cl = br * .010; if (a.old) { p.lean += .13; p.hn -= .02; p.uL[2] = p.uR[2] = .10; p.lL[2] = p.lR[2] = .45; }
      if (a.sit) {
        p.hy = .56 - a.r.hip; p.hz = -.06; const o = Math.sin(ph * 7) * .06; p.tL = [.13 + o, -.10, 1]; p.tR = [-.13 + o, -.10, 1]; p.cL = [.02, -1, .02 + o]; p.cR = [-.02, -1, -.08]; p.lean = .06 + br * .01;
        if (a.desk) { p.uL = [.24, -.86, .48]; p.uR = [-.24, -.86, .48]; p.lL = [-.35, .02, .95]; p.lR = [.30, .02, .95]; p.lean = .16; } else { p.uL = [.16, -.95, .20]; p.uR = [-.16, -.95, .20]; p.lL = [-.12, -.42, .90]; p.lR = [.12, -.42, .90]; }
      } else if (walking && !a.lying) {
        const w = t * (a.old ? 4.4 : a.shadow ? 6.4 : 5.7) * (a.id === 'person_child' ? 1.35 : 1) + ph; k = Math.min(1, dt * 14); ['L', 'R'].forEach((s, i) => { const f = w + i * PI, th = Math.sin(f) * .46 + .05, kn = .10 + Math.max(0, Math.sin(f + 1.15)) * .95 * (Math.cos(f) > -.2 ? 1 : .55), x = (i ? -1 : 1) * .02; p['t' + s] = [x, -Math.cos(th), Math.sin(th)]; const c = th - kn; p['c' + s] = [0, -Math.cos(c), Math.sin(c)]; p['f' + s] = clamp(-Math.sin(f) * .32 + Math.max(0, -Math.cos(f)) * .0 + (kn - .1) * .35, -.35, .7); const ar = -Math.sin(f) * .42; p['u' + s] = [(i ? -1 : 1) * .15, -Math.cos(ar), Math.sin(ar)]; p['l' + s] = [(i ? -1 : 1) * .02, -Math.cos(ar + .35), Math.sin(ar + .35)]; });
        p.hy = -.035 + Math.abs(Math.cos(w)) * .035 - .01; p.hr = Math.cos(w) * .035; p.tw = Math.sin(w) * .13; p.hx = Math.cos(w) * .018; p.lean += .05;
      } else if (!a.lying) { // standing: the weight goes from one leg to the other
        const w = smooth(-.5, .5, slow) * 2 - 1; p.hx = w * .028; p.hr = -w * .045; p.side = w * .03; const free = w > 0 ? 'R' : 'L', s = w > 0 ? -1 : 1, am = Math.abs(w); p['t' + free] = [s * (.05 + .05 * am), -1, .13 * am]; p['c' + free] = [s * .02, -1, -.10 * am]; p.hy = -.006 * am; const h = w > 0 ? 'L' : 'R'; p['t' + h] = [-w * .028 + (w > 0 ? .02 : -.02), -1, .01]; p.uL[2] += br * .015; p.uR[2] += br * .012; p.hd = Math.sin(t * .23 + ph) * .18;
      }
      const po = a.pose;
      if (po === 'wave') { const w = Math.sin(t * 7) * .42; p.uR = [-.62, .42, .30]; p.lR = [-.05 + w, 1, .22]; p.cl = .05; }
      else if (po === 'cook') { p.uR = [-.22, -.86, .42]; p.lR = [.16 + Math.sin(t * 3) * .12, -.06, .95 + Math.cos(t * 3) * .10]; p.uL = [.22, -.9, .30]; p.lL = [-.12, -.12, .95]; p.lean = .13; p.hn = .32; p.hd = 0; }
      else if (po === 'reach') { p.uR = [-.10, -.34, .94]; p.lR = [.06, .10, 1]; p.lean = .08; k = Math.min(1, dt * 2.6); }
      else if (po === 'hug') { p.uR = [-.42, -.22, .88]; p.lR = [.28, .10, 1]; p.uL = [.42, -.22, .88]; p.lL = [-.28, .10, 1]; p.lean = .15; k = Math.min(1, dt * 2.6); }
      else if (po === 'give') { p.uR = [-.10, -.86, .40]; p.lR = [.16, .0, .95]; p.uL = [.10, -.86, .40]; p.lL = [-.16, .0, .95]; p.hn = .10; }
      else if (po === 'fight') { const s = Math.sin(t * 9), a1 = Math.max(0, s), a2 = Math.max(0, -s); p.uR = [-.25 + a1 * .15, -.75 + a1 * .75, .55 + a1 * .4]; p.lR = [.15, .85 - a1 * .8, .5 + a1 * .5]; p.uL = [.25 - a2 * .15, -.75 + a2 * .75, .55 + a2 * .4]; p.lL = [-.15, .85 - a2 * .8, .5 + a2 * .5]; p.tw = s * .35; p.lean = .16; p.tL = [.10, -1, .34]; p.cL = [.05, -1, -.12]; p.tR = [-.14, -1, -.2]; p.cR = [-.05, -1, -.42]; p.hy = -.07; k = Math.min(1, dt * 18); }
      else if (po === 'grab') { p.uR = [-.34, .02, .95]; p.lR = [.10, .22, 1]; p.uL = [.34, .02, .95]; p.lL = [-.10, .22, 1]; p.lean = .30; p.hn = -.05; p.cl = .16; k = Math.min(1, dt * 12); }
      else if (po === 'loom') { p.uR = [-.20, -.92, .26]; p.lR = [-.02, -.90, .48]; p.uL = [.20, -.92, .26]; p.lL = [.02, -.90, .48]; p.lean = .34; p.hn = .10; p.side = Math.sin(t * .6) * .03; }
      if (a.lying) { p.uL = [.24, -1, .06]; p.lL = [-.12, -.92, .24]; p.uR = [-.24, -1, .06]; p.lR = [.10, -.92, .24]; p.tL = [.06, -1, 0]; p.tR = [-.06, -1, 0]; p.fL = p.fR = -.35; p.lean = .05 + br * .02; }
      // eyes on you when you are near
      const g = a.gaze; if (!a.lying && !(walking && a.crowd) && po !== 'cook') { const c = g || (a.crowd ? null : camera && tmpV.copy(camera.position).sub(a.seg0 || tmpV.set(0, 0, 0))); if (g) { const dx = g.x - a.g.position.x, dz = g.z - a.g.position.z; let y = Math.atan2(dx, dz) - a.g.rotation.y; y = Math.atan2(Math.sin(y), Math.cos(y)); p.hd = clamp(y, -1.15, 1.15); p.tw += clamp(y, -1, 1) * .3; p.hn = -.04; k = Math.min(1, dt * 2.5); } else if (!a.crowd) { p.hd *= .4; p.hn = a.eyeDrop || 0; } }
      solve(a, mixPose(a, p, a.cur ? k : 1));
    }

    /* ---------- Animals: smooth bodies, made from the same skin of rounded shapes ---------- */
    const ANIMAL = { dog: { m: 'animal_dog', c: '#ffffff', sp: 9 }, cat: { m: 'animal_cat', c: '#ffffff', sp: 9 }, horse: { m: 'animal_horse', c: '#ffffff', sp: 5.5 } };
    function beast(kind) {
      const o = ANIMAL[kind], src = A.model(o.m), g = new THREE.Group(), a = { g, body: g, ph: rnd(0, 6.28), beast: kind, sp: o.sp }; if (!src || !src.skinned) return a;
      const root = src.skinned.clone(true), old = [], neu = [], b = {}; src.skinned.traverse(x => old.push(x)); root.traverse(x => { neu.push(x); b[x.name] = x; });
      neu.forEach((x, i) => { if (!x.isSkinnedMesh) return; const s = old[i]; x.skeleton = new THREE.Skeleton(s.skeleton.bones.map(q => neu[old.indexOf(q)]), s.skeleton.boneInverses); x.bindMatrix.copy(s.bindMatrix); x.bindMatrixInverse.copy(s.bindMatrixInverse); x.material = furMat(kind); x.castShadow = x.receiveShadow = true; x.frustumCulled = false; x.geometry.userData.shared = 1; });
      a.b = b; a.p0 = {}; for (const n in b) if (b[n].isBone) a.p0[n] = b[n].position.clone(); g.add(root); return a;
    }
    function furMat(kind) { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, envMapIntensity: .7 }); A.hook(m, 'fur', sh => { sh.vertexShader = 'varying vec3 fP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfP=(mat4(1.)*vec4(position,1.)).xyz;'); sh.uniforms.fS = { value: kind === 'horse' ? 1 : 2.4 };
      sh.fragmentShader = `varying vec3 fP;uniform float fS;
        #ifndef DW_NOISE
        #define DW_NOISE
        ${A.NOISE}
        #endif\n` + sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb*=vColor.rgb;vec3 q=fP*fS*60.;float fu=dwn(vec2(q.x*2.6+q.y*.3,q.z*.55+q.y*.8))*.5+dwn(vec2(q.x*5.+q.y,q.z*1.2-q.y*1.7))*.5;diffuseColor.rgb*=.72+.5*fu;').replace('#include <output_fragment>', 'float fnv=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);outgoingLight+=diffuseColor.rgb*reflectedLight.indirectDiffuse*fnv*fnv*1.4;\n#include <output_fragment>'); }); return m; }
    function poseBeast(a, t, dt, walking) {
      const b = a.b; if (!b) return; const w = t * a.sp + a.ph, k = a.go = (a.go || 0) + ((walking ? 1 : 0) - (a.go || 0)) * Math.min(1, dt * 5), br = Math.sin(t * 2.2 + a.ph);
      [['fl', 0], ['fr', PI], ['bl', PI + .5], ['br', .5]].forEach(([n, f]) => { const s = Math.sin(w + f), up = Math.max(0, Math.cos(w + f)), front = n[0] === 'f'; if (b[n + '1']) b[n + '1'].rotation.x = -s * .42 * k; if (b[n + '2']) b[n + '2'].rotation.x = up * (front ? .85 : -.7) * k; if (b[n + '3']) b[n + '3'].rotation.x = up * (front ? .35 : .9) * k; });
      if (b.body) b.body.position.y = a.p0.body.y + Math.abs(Math.sin(w)) * .012 * k * (a.beast === 'horse' ? 3 : 1); if (b.neck) { b.neck.rotation.x = Math.sin(t * .5 + a.ph) * .07 + Math.sin(w * 2) * .03 * k; b.neck.rotation.y = Math.sin(t * .37 + a.ph) * .22 * (1 - k); } if (b.head) { b.head.rotation.x = br * .02; b.head.rotation.y = Math.sin(t * .41 + a.ph) * .22 * (1 - k); }
      const wag = a.beast === 'dog' ? Math.sin(t * 9) * .5 : Math.sin(t * 1.1 + a.ph) * .3; ['t1', 't2', 't3'].forEach((n, i) => { if (b[n]) { b[n].rotation.y = wag * (.4 + i * .25) * (a.beast === 'cat' ? Math.sin(t * .9 + i) : 1); b[n].rotation.x = a.beast === 'cat' ? Math.sin(t * .7 + i * .8) * .16 : 0; } });
    }

    function makeActor(p) {
      let a; const beastly = p.who === 'dog' || p.who === 'cat' || p.who === 'horse', dark = p.who === 'shadow' || p.who === 'monster';
      if (beastly) a = beast(p.who);
      else if (dark) {
        a = person({ m: 'faceless', shade: 1 }); a.shadow = true; const big = p.who === 'monster'; a.body.scale.set(big ? 1.32 : 1.02, big ? 1.42 : 1.14, big ? 1.25 : 1.02); if (a.b) { ['uarm', 'larm'].forEach(n => 'LR'.split('').forEach(s => { const ch = a.b[(n === 'uarm' ? 'larm' : 'hand') + s]; ch.position.multiplyScalar(big ? 1.34 : 1.16); })); a.b.handL.scale.setScalar(1.35); a.b.handR.scale.setScalar(1.35); }
        const ey = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.eyes, color: new THREE.Color(5, 4.6, 4), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); ey.scale.set(.30, .76, 1); ey.renderOrder = 6; a.eyes = [-1, 1].map(s => { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: new THREE.Color(9, 8.2, 7), blending: THREE.AdditiveBlending, depthWrite: false })); e.scale.set(.046, .030, 1); e.position.set(s * .031, .020, .128); e.renderOrder = 6; if (a.b) a.b.head.add(e); return e; });
      } else {
        const L = Object.assign({}, LOOK[p.who] || LOOK.stranger); if (p.color) L.shirt = p.color; if (p.crowd) { if (p.who !== 'boss') L.shirt = pick(SHADE); if (L.pants !== '#ffffff') L.pants = pick(['#33363e', '#4a4238', '#565a62', '#2a2c34']); }
        a = person(L); if (a.b && L.book) { const bk = thing('book', '#5a2f26'); bk.position.set(.02, -.10, .03); bk.rotation.set(.2, 1.4, 1.45); a.b.handL.add(bk); }
        if (a.b && L.cap) { const cm = S('fabric', { m: .3, local: true, color: '#141c34' }), cp = new THREE.Group(); add(cp, lathe([[0, .10], [.08, .098], [.145, .075], [.15, .06], [.115, .03], [.112, -.01], [0, -.01]], 28), cm); const vs = add(cp, new THREE.SphereGeometry(.13, 20, 6, -PI * .25, PI * .5 + PI, 0, .5), ink()); vs.visible = false; const pk = new THREE.Shape(); pk.absarc(0, 0, .115, PI * 1.12, PI * 1.88, false); pk.quadraticCurveTo(.09, -.165, 0, -.175); pk.quadraticCurveTo(-.09, -.165, -.108, -.042); add(cp, new THREE.ExtrudeGeometry(pk, { depth: .006, bevelEnabled: false }).rotateX(-PI / 2 + PI), M('#0c0e14', { roughness: .25 }), 0, 0, 0).rotation.x = .18; add(cp, cyl(.018, .018, .006, 6).rotateX(PI / 2), gold(), 0, .045, .122); cp.position.set(0, .165, .022); cp.rotation.x = -.08; a.b.head.add(cp); }
      }
      if (p.dead) { if (a.un) a.un.pGhost.value = 1; const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: C('#9fb8ff'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .3 })); h.scale.set(2.4, 3, 1); h.position.y = 1.05; a.g.add(h); a.halo = h; }
      a.p = p; return a;
    }
    function animateActor(a, t, dt, walking) { shadeU.sT.value = t; if (a.beast) return poseBeast(a, t, dt, walking); if (!a.b) return; posePerson(a, t, dt, walking); if (a.eyes) { const bl = Math.sin(t * .9 + a.ph) > .985 ? .1 : 1; a.eyes.forEach(e => { e.scale.y = .030 * bl; }); } }
    function setPose(a) { if (a.lying && a.b) { a.body.rotation.x = -PI / 2; a.body.position.set(0, .13, .82); } else if (a.lying && a.beast) { a.body.rotation.z = PI / 2 * .9; } if (a.b) (a.beast ? poseBeast : posePerson)(a, a.ph || 0, 1, false); }
    const faceTo = (a, x, z) => { let d = Math.atan2(x - a.g.position.x, z - a.g.position.z) - a.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); if (a.turned) a.g.rotation.y += d * .16; else a.g.rotation.y += d; a.turned = 1; };

    /* ===================== THE DREAM'S OWN THINGS (js/objects.js) ===================== */
    const glbs = new Map();
    function loadGlb(url) { if (!glbs.has(url)) glbs.set(url, new Promise(res => { if (!THREE.GLTFLoader) return res(null); new THREE.GLTFLoader().load(url, gl => res(gl.scene), undefined, () => res(null)); })); return glbs.get(url); }
    function fromRecipe(rec) {
      const g = new THREE.Group(), D = PI / 180;
      rec.parts.forEach(p => { const z = p.size; let geo;
        if (p.shape === 'box') { const r = Math.min(z[0], z[1], z[2]) * .12; geo = r > .002 ? soft(z[0], z[1], z[2], Math.max(r, .003)).translate(0, -z[1] / 2, 0) : B(z[0], z[1], z[2]); } else if (p.shape === 'cylinder') geo = cyl(z[0], z[0], z[1], 32); else if (p.shape === 'sphere') geo = ball(z[0], 32); else if (p.shape === 'cone') geo = new THREE.ConeGeometry(z[0], z[1], 32); else geo = new THREE.TorusGeometry(z[0], Math.min(z[1], z[0]), 14, 44);
        const m = add(g, geo, p.metal > .4 ? M(p.color, { metalness: p.metal, roughness: Math.max(.15, p.rough) }) : S('fabric', { m: .8, local: true, color: p.color, bump: .35, rough: Math.max(.35, p.rough) }), p.pos[0], p.pos[1], p.pos[2]); m.rotation.set(p.rot[0] * D, p.rot[1] * D, p.rot[2] * D); });
      return g;
    }
    function fitHeight(obj, h) { const bb = new THREE.Box3().setFromObject(obj), hh = bb.max.y - bb.min.y; if (hh > .01 && h && (hh / h > 1.6 || h / hh > 1.6)) obj.scale.multiplyScalar(h / hh); const bb2 = new THREE.Box3().setFromObject(obj); obj.position.y -= bb2.min.y; return obj; }
    function dreamObject(t) {
      const g = new THREE.Group(), h = clamp(+t.height || 1, .05, 12);
      let ph = t.what !== 'new' ? thing(t.what, t.color) : null;
      if (!ph) { ph = new THREE.Mesh(B(h * .6, h, h * .6), new THREE.MeshStandardMaterial({ color: C(t.color || '#cfd6ff'), transparent: true, opacity: .35, emissive: C('#3a4060'), roughness: .3 })); ph.position.y = h / 2; ph.userData.shimmer = 1; }
      g.add(ph); g.userData.name = t.name; if (ph.userData.lamp) g.userData.lamp = ph.userData.lamp; if (ph.userData.leaf) { g.userData.leaf = ph.userData.leaf; g.userData.glow = ph.userData.glow; }
      const R = window.DreamObjects; if (!R) return g;
      R.resolve(t.name, h).then(async r => { if (!r) return; let obj = null;
        if (r.glb) { const sc = await loadGlb(r.glb); if (sc) obj = sc.clone(true); }
        if (!obj && r.recipe) obj = fromRecipe(r.recipe);
        if (!obj) return; fitHeight(obj, r.height || h); obj.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); g.remove(ph); g.add(obj); }).catch(() => {});
      return g;
    }

    /* ===================== SMALL LIFE ===================== */
    // one long body that slides along its own track
    function snakeChain(color) {
      const N = LOW ? 60 : 110, K = 12, geo = new THREE.BufferGeometry(), pos = new Float32Array((N + 1) * (K + 1) * 3), nor = new Float32Array(pos.length), uv = new Float32Array((N + 1) * (K + 1) * 2), ix = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= K; j++) { const o = i * (K + 1) + j; uv[o * 2] = j / K; uv[o * 2 + 1] = i / N; if (i < N && j < K) ix.push(o, o + 1, o + K + 1, o + 1, o + K + 2, o + K + 1); }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(ix);
      const m = new THREE.MeshStandardMaterial({ color: C(color || '#5a7038'), roughness: .38 }); A.hook(m, 'snake', sh => { sh.vertexShader = 'varying vec2 kU;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nkU=uv;');
        sh.fragmentShader = `varying vec2 kU;float kS;
          #ifndef DW_NOISE
          #define DW_NOISE
          ${A.NOISE}
          #endif\n` + sh.fragmentShader.replace('#include <map_fragment>', `vec2 s=vec2(kU.x*22.,kU.y*230.);vec2 a=fract(s)-.5,b=fract(s+.5)-.5;float da=max(abs(a.x)*1.0+abs(a.y)*.9,0.),db=max(abs(b.x)+abs(b.y)*.9,0.);kS=min(da,db);float bk=abs(kU.x-.5)*2.;float zig=smoothstep(.10,.0,abs(abs(fract(kU.y*17.)-.5)-.25+(bk-.28)*.5));float top=1.-smoothstep(.42,.62,bk);diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.6,1.5,1.2)+.05,diffuseColor.rgb,1.-smoothstep(.66,.9,bk));diffuseColor.rgb*=mix(1.,.28,top*zig);diffuseColor.rgb*=.55+.75*smoothstep(.5,.12,kS);`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.30,.65,smoothstep(.2,.5,kS));'); });
      const g = new THREE.Group(), me = new THREE.Mesh(geo, m); me.castShadow = me.receiveShadow = true; me.frustumCulled = false; g.add(me);
      const head = new THREE.Group(), hg = ball(.05, 22); { const p = hg.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / .05; p.setXYZ(i, p.getX(i) * (1.12 - z * .28), p.getY(i) * (.62 - z * .12), p.getZ(i) * 1.55); } hg.computeVertexNormals(); } add(head, hg, m); const ey = M('#e8c23a', { roughness: .08, emissive: C('#4a3608') }), pu = M('#050505', { roughness: .1 }); [-1, 1].forEach(s => { add(head, ball(.0095, 12), ey, s * .036, .017, .030); add(head, ball(.0055, 8), pu, s * .0425, .018, .033).scale.set(.5, 1.5, .8); }); const tg = add(head, new THREE.PlaneGeometry(.006, .055).rotateX(-PI / 2), M('#7a1420', { side: THREE.DoubleSide }), 0, -.008, .095); g.add(head);
      const P = [], v = new V3(), sd = new V3(), nn = new V3(), L = 2.6;
      return { g, move(t, x, y, z, calm) {
        const sp = calm ? .28 : .5, bend = u => Math.sin(u * 5.2), cx = u => bend(u) * .16 + Math.sin(u * .9) * .26;
        const slide = t * sp; for (let i = 0; i <= N; i++) { const s = i / N * L, u = slide - s, r = .046 * Math.pow(Math.sin(Math.min(1, .16 + i / N * 1.1) * PI), .55) * (i > N * .72 ? 1 - (i / N - .72) / .28 * .93 : 1) + .002; const ang = u * .62, R = .62 + cx(u) * .5, up = i < N * .13 ? Math.pow(1 - i / (N * .13), 1.6) * (calm ? .07 : .20) : 0; (P[i] = P[i] || new V3()).set(x + Math.sin(ang) * R, y - .045 + r + up, z + Math.cos(ang) * R); P[i].r = r; }
        for (let i = 0; i <= N; i++) { v.copy(P[Math.max(0, i - 1)]).sub(P[Math.min(N, i + 1)]).normalize(); sd.crossVectors(YUP, v).normalize(); nn.crossVectors(v, sd); for (let j = 0; j <= K; j++) { const a = j / K * PI * 2, c = -Math.cos(a), s = -Math.sin(a), o = (i * (K + 1) + j) * 3; const nx = nn.x * c + sd.x * s, ny = nn.y * c + sd.y * s, nz = nn.z * c + sd.z * s; nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz; pos[o] = P[i].x + nx * P[i].r * (Math.abs(s) * .12 + 1); pos[o + 1] = P[i].y + ny * P[i].r * .86; pos[o + 2] = P[i].z + nz * P[i].r * (Math.abs(s) * .12 + 1); } }
        geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true; head.position.copy(P[0]); v.copy(P[0]).sub(P[2]).normalize(); if (!calm) v.y *= .2; head.rotation.set(-Math.asin(clamp(v.y, -1, 1)) * .4, Math.atan2(v.x, v.z), 0, 'YXZ'); tg.visible = Math.sin(t * 5) > .3; tg.scale.z = .6 + .4 * Math.sin(t * 30); } };
    }
    const wingG = (() => { const s = new THREE.Shape(); s.moveTo(0, .055); s.quadraticCurveTo(.13, .085, .20, .055); s.quadraticCurveTo(.32, .025, .42, -.045); s.quadraticCurveTo(.28, -.035, .20, -.04); s.quadraticCurveTo(.10, -.06, 0, -.05); return new THREE.ShapeGeometry(s, 6).rotateX(-PI / 2); })(), birdG = (() => { const g = lathe([[0, -.17], [.012, -.16], [.030, -.08], [.040, 0], [.034, .07], [.024, .10], [.022, .125], [.012, .145], [0, .175]], 10); g.rotateX(PI / 2); g.rotateY(PI); return g; })();
    const birdM = [M('#2a2b30', { roughness: .8, side: THREE.DoubleSide }), M('#d8d6d0', { roughness: .8, side: THREE.DoubleSide }), M('#4a4640', { roughness: .8, side: THREE.DoubleSide })];
    function bird() { const g = new THREE.Group(), m = pick(birdM), bd = add(g, birdG, m); bd.userData.shared = 1; const w = [-1, 1].map(s => { const p = new THREE.Group(), q = new THREE.Mesh(wingG, m); q.userData.shared = 1; q.scale.x = s; p.add(q); g.add(p); return p; }); const tl = add(g, wingG, m, 0, 0, .15); tl.userData.shared = 1; tl.scale.set(.22, 1, 1.1); tl.rotation.y = -PI / 2; g.scale.setScalar(1.3); g.userData.flap = v => { w[0].rotation.z = -v * 1.2 - .1; w[1].rotation.z = v * 1.2 + .1; }; return g; }
    const fishG = (() => { const g = ball(.1, 18); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / .1; p.setXYZ(i, x * .17, p.getY(i) * .82 * (1 - .35 * Math.pow(Math.max(0, -x), 2)) * (x < -.5 ? 1 - (-.5 - x) * 1.1 : 1), p.getZ(i) * .42 * (x < 0 ? 1 + x * .75 : 1)); } g.computeVertexNormals(); return g; })(), finG = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(-.05, .07, -.13, .09); s.quadraticCurveTo(-.09, 0, -.13, -.09); s.quadraticCurveTo(-.05, -.07, 0, 0); return new THREE.ShapeGeometry(s, 6); })(), topG = (() => { const s = new THREE.Shape(); s.moveTo(.09, 0); s.quadraticCurveTo(.02, .075, -.09, .05); s.quadraticCurveTo(-.06, .02, -.08, 0); return new THREE.ShapeGeometry(s, 6); })();
    function fish(color) { const g = new THREE.Group(), m = M(color, { roughness: .25, metalness: .35 }), f = M(color, { roughness: .5, side: THREE.DoubleSide, transparent: true, opacity: .85 }); const b = add(g, fishG, m); b.userData.shared = 1; const t = add(g, finG, f, -.14, 0, 0); t.userData.shared = 1; const u = add(g, topG, f, 0, .062, 0); u.userData.shared = 1; const e = M('#0a0a0c', { roughness: .1 }); [-1, 1].forEach(s => { add(g, ball(.012, 8), e, .105, .018, s * .030); const p = add(g, topG, f, .03, -.015, s * .04); p.userData.shared = 1; p.scale.setScalar(.5); p.rotation.x = s * 1.1; }); return g; }
    // the big wave: a wall of water that curls over
    function wave() {
      const nu = LOW ? 70 : 130, nv = LOW ? 34 : 56, W = 220, geo = new THREE.PlaneGeometry(W, 1, nu, nv), un = { uTime: A.U.uTime, sunC: A.U.uSunCol, sunD: A.U.uSunDir, skyC: { value: new THREE.Color() }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 } }; A.addAir(un);
      const m = new THREE.ShaderMaterial({ uniforms: un, fog: true, side: THREE.DoubleSide, vertexShader: `uniform float uTime;varying vec3 vP;varying vec2 vU;varying vec3 vN;${A.NOISE}
        #include <fog_pars_vertex>
        vec3 wv(vec2 u){float s=u.y;float w=1.-.35*pow(abs(u.x-.5)*2.,2.);float n=dwf(vec2(u.x*14.,uTime*.12))-.5;float H=(17.+n*7.)*w;float a=-.75+s*3.55;float r=H*(.62-.28*s);vec2 c=vec2(0.,H*.52);vec2 p=s<.30?mix(vec2(-H*.95,0.),vec2(-H*.10,H*.14),s/.30):vec2(0.);float t=clamp((s-.30)/.70,0.,1.);if(s>=.30){float th=-1.25+t*3.6;p=vec2(-cos(th)*0.+sin(th+1.57)*-r*.55+H*.10,c.y+sin(th)*H*.46);p.x=H*.16-cos(th)*r*.62*(1.-.25*t)-(t*t)*H*.0;}
          p+=vec2(1.,.4)*(dwf(vec2(u.x*46.,s*9.-uTime*.9))-.5)*1.5*smoothstep(.1,.5,s);return vec3((u.x-.5)*${W}.,p.y,-p.x);}
        void main(){vU=uv;vec3 q=wv(uv),a=wv(uv+vec2(.004,0.)),b=wv(uv+vec2(0.,.010));vN=normalize(cross(a-q,b-q));vec4 w=modelMatrix*vec4(q,1.);vP=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
        }`, fragmentShader: `uniform float uTime;uniform vec3 sunC,sunD,skyC;varying vec3 vP;varying vec2 vU;varying vec3 vN;
        #include <common>
        #include <fog_pars_fragment>
        void main(){vec3 v=normalize(cameraPosition-vP),n=normalize(vN);if(dot(n,v)<0.)n=-n;vec2 p=vec2(vU.x*90.,vU.y*7.-uTime*.55);float r1=dwf(p),r2=dwf(p*vec2(3.1,2.3)+7.);n=normalize(n+vec3(r1-.5,r2-.5,r2-r1)*.75);
          float fr=.03+.97*pow(1.-clamp(dot(n,v),0.,1.),5.);vec3 deep=vec3(.006,.035,.045),thin=vec3(.05,.24,.22);float th=smoothstep(.45,.95,vU.y);vec3 c=mix(deep,thin,th)*(skyC*1.5+sunC*.35)+skyC*fr*1.1;c+=sunC*thin*th*pow(clamp(dot(-v,sunD),0.,1.),2.)*.9;c+=sunC*pow(clamp(dot(reflect(-v,n),sunD),0.,1.),90.)*.8;
          float st=dwf(vec2(vU.x*150.,vU.y*3.-uTime*1.2));float foam=smoothstep(.86,.99,vU.y+(st-.5)*.18)+smoothstep(.56,.78,st)*smoothstep(.2,.9,vU.y)*.45+smoothstep(.16,.02,vU.y+(r2-.5)*.2);foam*=.6+.6*r2;c=mix(c,(skyC*1.1+sunC*.5)*.9,clamp(foam,0.,1.));float al=1.;if(vU.y>.985&&st<.5)discard;gl_FragColor=vec4(c,al);
          #include <fog_fragment>
        }` });
      if (!/dwf/.test(m.fragmentShader.split('void main')[0])) m.fragmentShader = '#define DW_NOISE\n' + A.NOISE + m.fragmentShader; const x = new THREE.Mesh(geo, m); x.frustumCulled = false; x.userData.noCast = 1; x.onBeforeRender = () => { if (E.look) un.skyC.value.copy(E.look.hs); }; const g = new THREE.Group(); g.add(x);
      const sp = new THREE.BufferGeometry(), n = LOW ? 400 : 1100, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = rnd(-90, 90); a[i * 3 + 1] = rnd(9, 19); a[i * 3 + 2] = rnd(-6, 9); } sp.setAttribute('position', new THREE.BufferAttribute(a, 3)); const pt = new THREE.Points(sp, new THREE.PointsMaterial({ map: T.glow, size: 1.1, color: C('#c8d6dc'), transparent: true, opacity: .35, depthWrite: false })); pt.frustumCulled = false; g.add(pt); return g;
    }
    function signpost() { const g = new THREE.Group(), w = S('oldfloor', { m: 1.4, local: true, turn: 1 }); add(g, cyl(.05, .06, 2.5, 10), wood(), 0, 1.25, 0); [[2.2, .16], [1.86, -.5], [1.52, .7]].forEach(([y, r], i) => { const s = new THREE.Shape(), L = .92, h = .24; s.moveTo(0, 0); s.lineTo(L - .12, 0); s.lineTo(L, h / 2); s.lineTo(L - .12, h); s.lineTo(0, h); const p = new THREE.Group(); add(p, new THREE.ExtrudeGeometry(s, { depth: .03, bevelEnabled: false }), w, -.24, -h / 2, .05); const t = decal(T.glyphs, .55, .12, { opacity: .8 }); if (t) { t.position.set(.12, 0, .086); p.add(t); } p.position.y = y; p.rotation.set(0, r + (i % 2 ? PI : 0), rnd(-.05, .05)); g.add(p); }); return g; }
    // you, in the mirror
    function reflection(mr) {
      const gl = mr.userData.glass; if (!gl) return null; const a = person({ m: 'faceless', shade: 1 }), holder = new THREE.Group(); if (!a.b) return null; mr.add(holder); holder.add(a.g); a.g.position.set(0, -1.45, -.9); a.ph = 0; gl.material = gl.material.clone(); gl.material.transparent = true; gl.material.opacity = .55; const fc = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.smile || T.eyes, color: new THREE.Color(2.4, 2.2, 2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); fc.scale.set(.2, .2, 1); fc.position.set(0, .05, .15); a.b.head.add(fc);
      return s => { const d = Math.abs(mr.getWorldPosition(tmpV).z - camera.position.z); a.g.position.z = -clamp(d, .5, 6); animateActor(a, s.t, .016, false); fc.material.opacity = lerp(fc.material.opacity, s.smile ? 1 : 0, .05); };
    }
    function gift(baby) {
      if (!baby) { const g = thing('gift'), k = new THREE.Group(); g.scale.setScalar(.55); g.position.y = -.08; k.add(g); return k; }
      const g = new THREE.Group(), cl = cloth('#f2e6d6', .4), sk = M('#e6b494', { roughness: .55 }); const bd = lathe([[0, -.27], [.05, -.262], [.092, -.20], [.112, -.08], [.108, .04], [.088, .12], [.092, .17], [.088, .22], [.05, .262], [0, .275]], 26); const p = bd.attributes.position; for (let i = 0; i < p.count; i++) { const f = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i), k = 1 + .035 * Math.sin(f * 3 + y * 26); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k * .86); } bd.computeVertexNormals(); const b = new THREE.Group(); add(b, bd, cl); const fc = add(b, ball(.072, 26), sk, 0, .175, .032); fc.scale.set(.92, 1.02, .86); add(b, ball(.012, 12), sk, 0, .165, .095).scale.set(.9, .7, .8); [-1, 1].forEach(s => { const l = add(b, new THREE.TorusGeometry(.013, .0016, 6, 14, PI), M('#4a2c20'), s * .027, .182, .0935); l.rotation.set(0, s * .35, PI); add(b, ball(.022, 12), M('#e29a86', { roughness: .7 }), s * .036, .150, .072).scale.set(1, .8, .5); }); const mo = add(b, new THREE.TorusGeometry(.009, .0022, 6, 14, PI), M('#b05a50'), 0, .143, .094); mo.rotation.z = PI; const hd = add(b, new THREE.TorusGeometry(.074, .017, 10, 30), cl, 0, .178, .040); hd.scale.set(.96, 1.06, 1); b.rotation.set(-1.12, 0, .30); g.add(b); return g;
    }
    const toothG = (() => { const g = lathe([[0, .028], [.010, .029], [.0165, .024], [.0185, .014], [.0165, .002], [.0125, -.010], [.0075, -.030], [.003, -.043], [0, -.046]], 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > .02) p.setY(i, y - .006 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 2) * Math.hypot(p.getX(i), p.getZ(i)) / .0165); p.setZ(i, p.getZ(i) * .8); } g.computeVertexNormals(); return g; })(), toothM = M('#f6f1e4', { roughness: .16, envMapIntensity: 1.1 });
    function tooth() { const m = new THREE.Mesh(toothG, toothM); m.castShadow = true; m.userData.shared = 1; return m; }

    /* Files each beat needs */
    const TH = { bed: ['GothicBed_01'], table: ['wooden_table_02'], chair: ['painted_wooden_chair_01', 'dining_chair_02'], sofa: ['sofa_02'], furniture: ['Sofa_01', 'painted_wooden_cabinet'], car: ['~car_1', 'covered_car'], desk: ['SchoolDesk_01', 'metal_office_desk'], flowers: ['ceramic_vase_01'], tree: ['tree_big'], house: ['~house_1', '~house_2'], lamp: ['vintage_oil_lamp', 'side_table_01'], clock: ['wall_clock'], cake: ['strawberry_chocolate_cake'], bag: ['vintage_suitcase'], box: ['cardboard_box_01'], stove: ['electric_stove', 'brass_pot_01'], computer: ['classic_laptop'], food: ['tea_set_01'], bottle: ['wine_bottles_01'] };
    const ON_TABLE = ['ring', 'letter', 'money', 'knife', 'book', 'food', 'bottle', 'cake', 'candle', 'computer'];
    function needs(b) {
      const m = [], s = ['oak', 'darkwood', 'fabric']; (b.people || []).forEach(p => { if (p.who === 'crowd') CROWD.forEach(w => m.push(pid(w))); else if (p.who === 'shadow' || p.who === 'monster') m.push('person_faceless'); else if (ANIMAL[p.who]) m.push(ANIMAL[p.who].m); else if (!['bird', 'fish', 'snake'].includes(p.who)) m.push(pid(p.who)); });
      if (['chase', 'paralysis', 'reflection'].includes(b.event) || (b.things || []).some(t => t.what === 'mirror')) m.push('person_faceless');
      (b.things || []).forEach(t => { (TH[t.what] || []).forEach(x => m.push(x)); if (ON_TABLE.includes(t.what)) m.push('wooden_table_02'); if (['stairs'].includes(t.what)) s.push('woodfloor', 'plaster'); if (t.what === 'blackboard') s.push('concrete'); if (['ring', 'book'].includes(t.what)) s.push('velvet'); if (t.what === 'door') s.push('granite'); if (t.what === 'bridge') s.push('oldfloor'); });
      if (b.event === 'hand_over') s.push('fabric'); if (b.event === 'lost') s.push('oldfloor'); return { sets: s, models: m };
    }
    return { thing, makeActor, animateActor, setPose, faceTo, dreamObject, snakeChain, bird, fish, wave, signpost, reflection, gift, tooth, needs, scan, bunch, soft, CROWD };
  };
})();
