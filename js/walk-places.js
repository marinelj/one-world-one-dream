/* Dream walk places: every place a dream can happen in, built from the art kit (js/walk-art.js).
   A place stands on the line x = 0 and runs from z = 0 to z = -len. build(beat, group, len) returns P:
   { indoor, W, H (half width and height of a room), eye, speed, lamps [{x, y, z, k, dist, color, spot}], bed, stove, mirror, clock,
     shore, edge, waterY, seats, sunIn (strength of daylight through the windows), az / elev (where the light comes from), update } */
(function () {
  'use strict';
  window.DWPlaces = function (E) {
    const { THREE, A, T, lerp, clamp, smooth, rnd, pick, C, B, M, add, glowMat, LOW, EYE } = E, thing = (w, c) => E.cast.thing(w, c), PI = Math.PI;
    const side = () => (Math.random() < .5 ? -1 : 1), many = (n, fn) => { const l = []; for (let i = 0; i < n; i++) { const r = fn(i); if (r) l.push(r); } return l; };
    const S = A.surf;

    /* ---------- Nature kit ---------- */
    // loose stones, plants and logs beside the path. list: [model, count, near, far, smallest, biggest, options]
    function litter(g, h, len, list) {
      list.forEach(([id, n, x0, x1, s0, s1, o]) => { o = o || {}; const m = A.model(id); if (!m) return;
        A.scatter(g, id, many(Math.round(n * (LOW ? .6 : 1)), () => { const wide = m.kinds ? m.kinds[0].size : m.size, sd = o.side || side(); let x = lerp(x0, x1, Math.pow(Math.random(), o.pull || 1.3)); const s = rnd(s0, s1); x = sd * Math.max(x, (o.clear == null ? .95 : o.clear) + Math.max(wide.x, wide.z) * .55 * s); const z = rnd(o.z0 == null ? 8 : o.z0, -len - (o.over == null ? 14 : o.over)), y = h(x, z); if (o.keep && !o.keep(x, z, y)) return null; const tl = o.tilt || 0; return { x, z, y: y - (o.sink || 0) * s, s, ry: rnd(0, 6.3), rx: rnd(-tl, tl), rz: rnd(-tl, tl) }; })); });
    }
    // full trees near the path. o: n, x0, x1, kinds [[kind, weight, smallest, biggest]], gap (least distance), keep
    function grove(g, h, len, o) {
      const put = [], list = [], tot = o.kinds.reduce((a, k) => a + k[1], 0); let tries = 0;
      while (list.length < o.n * (LOW ? .6 : 1) && tries++ < o.n * 12) { const x = (o.side || side()) * lerp(o.x0, o.x1, Math.pow(Math.random(), o.pull || 1.25)), z = rnd(o.z0 == null ? 10 : o.z0, -len - (o.over == null ? 26 : o.over)); if (o.keep && !o.keep(x, z)) continue; if (put.some(p => Math.hypot(p[0] - x, p[1] - z) < (o.gap || 4))) continue; put.push([x, z]);
        let r = Math.random() * tot, k = o.kinds[0]; for (const q of o.kinds) { r -= q[1]; if (r <= 0) { k = q; break; } } list.push({ kind: k[0], x, z, y: h(x, z) - .12, s: rnd(k[2], k[3]), ry: rnd(0, 6.3), rx: rnd(-.03, .03), rz: rnd(-.03, .03), sy: rnd(.92, 1.12), bare: Math.random() < (o.bare || 0) }); }
      A.trees(g, list, o); return list;
    }
    // woods in the distance. o: n, r0, r1, kinds [picture 0..3], s0, s1, clump, keep
    function woods(g, h, len, o) {
      const cz = -len / 2; A.farTrees(g, many(Math.round(o.n * (LOW ? .55 : 1)), () => { const a = Math.random() * PI * 2, r = lerp(o.r0, o.r1, Math.pow(Math.random(), .75)), x = Math.sin(a) * r, z = cz + Math.cos(a) * (r + len / 2); if (A.vn(x * .021 + 7, z * .021) < (o.clump == null ? .42 : o.clump)) return null; const y = h(x, z); if (o.keep && !o.keep(x, z, y)) return null; const k = pick(o.kinds), f = [.62, 1.7, 1.7, 1.8][k]; return { k, x, z, y, s: f * rnd(o.s0 || .75, o.s1 || 1.25) }; }), o);
    }
    const LEAFY = [['big', 3, .42, .72], ['small', 2, .8, 1.35]], GREEN = { a: '#5f8f2c', b: '#a3bf4c', root: '#22330e' };
    const meadow = (tn) => ({ tint: ['#6f9438', '#a3b454'], tintK: .55 });
    const grade = (tone, set) => set; // the tone colours the light, not the plants

    const P0 = o => Object.assign({ indoor: false, W: 6, H: 3, eye: EYE, speed: 3.6, lamps: [], has: [] }, o || {});
    // a lamp post with a real light at night
    function post(g, P, x, z, y, ry, h) { const m = thing('streetlamp'); m.position.set(x, y || 0, z); m.rotation.y = ry || 0; g.add(m); const l = m.userData.lamp || { h: 4, r: 0 }; P.lamps.push({ x: x + Math.sin(ry || 0) * (l.r || 0), z: z + Math.cos(ry || 0) * (l.r || 0), y: (y || 0) + l.h - .25, k: 2.6, dist: 15 }); return m; }

    const OUT = {
      field(b, g, len, P) {
        const h = A.land(len, { flat: 2.4, soft: 12, amp: 2.4, rise: 2.4, bump: .3 }), L = A.ground(g, len, h, Object.assign({ base: 'grass', path: 'path', rock: 'rock', pathW: .62, m: [2.6, 2.0, 5] }, meadow()));
        A.grass(g, L, Object.assign({ tall: .62, dry: .34 }, GREEN)); A.flowers(g, L, { n: 3000, tall: .62, drift: .72 });
        grove(g, h, len, { n: 7, x0: 11, x1: 40, kinds: LEAFY, gap: 9 }); woods(g, h, len, { n: 1500, r0: 62, r1: 235, kinds: [0, 0, 0, 1] });
        A.mountains(g, len, { high: 120, r0: 250, set: 'rock', low: '#4f6d3f' });
        litter(g, h, len, [['namaqualand_boulder_03', 7, 3.2, 26, .25, .9, { sink: .12 }], ['shrub_01', 12, 5, 26, .7, 1.4], ['dandelion_01', 26, 1.0, 4, .8, 1.3, { pull: 1 }]]);
        P.az = .5;
      },
      park(b, g, len, P) {
        const h = A.land(len, { flat: 4, soft: 12, amp: 1.2, rise: .8, bump: .12 }), L = A.ground(g, len, h, { base: 'grass', path: 'paving', rock: 'rock', pathW: 1.55, m: [2.4, 2.4, 5], tint: ['#6c9a35', '#8fb347'], tintK: .5 });
        A.grass(g, L, { tall: .16, dry: .06, wild: .35, n: 1.05, a: '#5c932a', b: '#8db63f', root: '#263b10', w: .8 }); A.flowers(g, L, { n: 700, tall: .16, drift: .85, size: .5, colors: ['#ffffff', '#f7e27a'] });
        grove(g, h, len, { n: 13, x0: 6.5, x1: 34, kinds: [['big', 4, .42, .68], ['small', 1, 1, 1.5]], gap: 7 }); woods(g, h, len, { n: 1100, r0: 44, r1: 170, kinds: [0, 0, 1], clump: .33 });
        for (let z = -5; z > -len - 6; z -= 9) { const s = (z / 9 | 0) % 2 ? 1 : -1, bn = thing('bench'); bn.position.set(s * 2.15, 0, z); bn.rotation.y = -s * PI / 2; g.add(bn); post(g, P, -s * 2.1, z - 3.5, 0, s * PI / 2); }
        litter(g, h, len, [['shrub_02', 10, 4, 18, .7, 1.2], ['shrub_04', 8, 4, 18, .7, 1.2]]); P.speed = 3.4;
      },
      garden(b, g, len, P) {
        const h = A.land(len, { flat: 3.2, soft: 9, amp: .9, rise: .9, bump: .15 }), L = A.ground(g, len, h, { base: 'grass', path: 'stonetile', rock: 'mossrock', pathW: .95, m: [2.4, 2.6, 4], tint: ['#5f9132', '#8cb046'], tintK: .5 });
        A.grass(g, L, { tall: .24, dry: .05, wild: .6, a: '#4f8a28', b: '#8bb63c', root: '#1f350d' });
        A.flowers(g, L, { n: 5200, tall: .55, drift: .25, size: 1.35, patch: 30, colors: ['#e86a92', '#fff3f6', '#8c6fd8', '#f2b233'] }); A.flowers(g, L, { n: 2600, tall: .85, drift: .55, size: 1.7, patch: 30, colors: ['#d8334a', '#ffd6e2', '#5f7fe0', '#fff3d0'] });
        grove(g, h, len, { n: 14, x0: 3.6, x1: 22, kinds: [['small', 4, .75, 1.35], ['big', 1, .38, .5]], gap: 3.4, tint: '#ffe9f0' }); woods(g, h, len, { n: 800, r0: 34, r1: 130, kinds: [0, 1, 1], clump: .3 });
        litter(g, h, len, [['shrub_01', 18, 2.6, 12, .8, 1.5], ['shrub_03', 14, 2.4, 10, .8, 1.5], ['periwinkle_plant', 30, 1.35, 4, .9, 1.6, { pull: 1 }], ['flower_gazania', 26, 1.3, 4, .9, 1.5, { pull: 1 }], ['rock_moss_set_01', 6, 2, 8, .5, .9]]);
        const bn = thing('bench'); bn.position.set(-1.9, 0, -len * .3); bn.rotation.y = PI / 2; g.add(bn); P.petals = ['#f7c6d6', '#ffeef4']; P.speed = 3;
      },
      forest(b, g, len, P) {
        const h = A.land(len, { flat: 1.4, soft: 7, amp: 2.2, rise: 3.2, bump: .5 }), L = A.ground(g, len, h, { base: 'forest', path: 'needles', rock: 'mossrock', pathW: .75, m: [2.6, 2.2, 3.4], tint: ['#4b5a2a', '#6d5a34'], tintK: .22, dens: (x, z) => smooth(.50, .66, A.fbm(x * .14 + 3, z * .14, 3)) });
        A.grass(g, L, { tall: .34, dry: .12, n: .8, a: '#4c7a2a', b: '#7d9a3c', root: '#18260c' });
        const list = grove(g, h, len, { n: 92, x0: 2.3, x1: 40, kinds: [['big', 5, .55, 1.0], ['firA', 3, 1.5, 2.6], ['firB', 3, 1.4, 2.5], ['small', 2, .7, 1.2]], gap: 2.7, over: 30, z0: 24, pull: 1.1 });
        woods(g, h, len, { n: 1700, r0: 36, r1: 120, kinds: [0, 0, 2, 3], clump: 0, s0: 1, s1: 1.6 });
        litter(g, h, len, [['fern_02', 90, 1.5, 15, .8, 1.7], ['rock_moss_set_01', 14, 1.9, 16, .5, 1.3], ['rock_moss_set_02', 14, 1.9, 16, .5, 1.3], ['tree_stump_01', 5, 2.2, 12, .7, 1.2], ['dead_tree_trunk_02', 5, 3.2, 14, .7, 1.2, { sink: .05 }], ['shrub_04', 22, 2.4, 18, .7, 1.3], ['namaqualand_boulder_05', 6, 4, 18, .6, 1.6, { sink: .15 }]]);
        P.look = k => { k.atm = [k.atm[0], Math.max(k.atm[1], .006) * .9, 2.2, k.atm[3]]; k.fog = Math.max(k.fog * 1.2, .0062); k.hs.multiplyScalar(.82); k.hg.multiplyScalar(.7); k.sun.multiplyScalar(1.25); k.expo *= 1.22; k.con += .03; }; P.az = .34; P.elev = b.time === 'night' ? .62 : null; P.shafts = 1.7; P.speed = 3.2;
      },
      river(b, g, len, P) {
        const lake = b.place === 'lake', h = A.land(len, lake ? { flat: 2, soft: 9, amp: 2, rise: 2, channel: [3.4, 118], water: -.32 } : { flat: 1.9, soft: 8, amp: 2.2, rise: 2.6, channel: [2.7, 9.6], water: -.32 });
        const L = A.ground(g, len, h, Object.assign({ base: 'grass', path: 'path', rock: 'rock', pathW: .55, m: [2.6, 2, 4], dens: (x) => (x > 1.4 ? .8 : 1) }, meadow()));
        A.grass(g, L, Object.assign({ tall: .55, dry: .2 }, GREEN)); A.flowers(g, L, { n: 2400, tall: .5, drift: .66 });
        const clear = b.clear ? .95 : .55; A.water(g, L, lake ? { y: -.32, deep: '#0b3340', shallow: '#4a8f86', wave: .028, clear, x: [3, 60], z: [-len - 30, 24], farX: 0, farX2: 90, step: 2.2, flow: [.02, .03] } : { y: -.32, deep: '#123a3c', shallow: '#5d9484', wave: .02, clear, x: [-1, 14], z: [-len - 30, 24], farX: 14, farX2: 20, far: 200, step: 1.4, flow: [.03, -.16] });
        grove(g, h, len, { n: 9, x0: 5, x1: 34, side: -1, kinds: LEAFY, gap: 7 }); if (!lake) grove(g, h, len, { n: 7, x0: 14, x1: 40, side: 1, kinds: LEAFY, gap: 7 });
        woods(g, h, len, { n: 1500, r0: 48, r1: 230, kinds: [0, 0, 1, 2], keep: (x, z, y) => y > -.1 }); A.mountains(g, len, { high: lake ? 230 : 150, r0: 230, snow: lake ? 130 : 1e4, low: '#46643c' });
        litter(g, h, len, [['namaqualand_boulder_02', lake ? 9 : 14, 2.4, lake ? 5 : 10.5, .25, .8, { side: 1, sink: .2 }], ['namaqualand_boulder_05', 12, 2.3, lake ? 4.6 : 10.5, .3, .9, { side: 1, sink: .2 }], ['shrub_03', 14, 3, 22, .7, 1.3, { keep: (x, z, y) => y > 0 }], ['fern_02', 24, 1.6, 9, .6, 1.2, { side: -1 }]]);
        P.waterY = -.32; P.boatX = lake ? 9 : 6; if (lake) { const pr = pier(9); pr.position.set(3.2, -.28, -len * .62); pr.rotation.y = -PI / 2; g.add(pr); } P.az = lake ? .75 : .5;
      },
      lake(b, g, len, P) { OUT.river(b, g, len, P); },
      beach(b, g, len, P) {
        const shore = len * .60, h = A.land(len, { flat: 5, soft: 16, amp: 1.5, rise: 1.2, bump: .16, shore, water: -.30 });
        const L = A.ground(g, len, h, { base: 'sand', path: 'sanddamp', rock: 'cliff', pathW: 0, m: [3.4, 3, 7], tint: ['#e2c795', '#d8b982'], tintK: .18, bump: 1.1, dens: (x, z, y) => smooth(9, 20, Math.abs(x) + Math.max(0, z + 4) * .8) * smooth(.46, .62, A.fbm(x * .09, z * .09, 3)) });
        A.grass(g, L, { tall: .75, dry: .85, n: .7, a: '#8c9a4c', b: '#c2b169', root: '#4a4a24', dryC: '#d8c284' });
        A.water(g, L, { y: -.30, deep: '#06304a', shallow: '#3fa3a0', wave: .24, clear: .75, x: [-60, 60], z: [-shore - 90, -shore + 14], back: 6, step: LOW ? 2.2 : 1.35, far: 900, foam: 1.15, flow: [.02, .10] });
        litter(g, h, len, [['namaqualand_boulder_02', 10, 6, 34, .5, 1.8, { sink: .25, z0: -shore + 8 }], ['namaqualand_boulder_03', 12, 5, 30, .3, 1.2, { sink: .25, z0: -shore + 6 }]]);
        A.scatter(g, 'namaqualand_cliff_02', [{ x: 46, y: -1.5, z: -shore - 6, s: 1.15, ry: -1.2 }, { x: 58, y: -2, z: -shore + 14, s: 1.3, ry: -1.6 }, { x: 40, y: -3, z: -shore - 24, s: .7, ry: .4 }, { x: -74, y: -3, z: -shore - 2, s: 1.4, ry: 1.1 }]);
        woods(g, h, len, { n: 260, r0: 40, r1: 160, kinds: [1, 1, 0], keep: (x, z, y) => z > -shore + 20 && y > .5 }); P.shore = shore; P.waterY = -.30; P.boatX = 7; P.speed = 3.3; P.az = .55;
      },
      sea(b, g, len, P) {
        A.water(g, null, { y: 0, deep: '#052a42', shallow: '#23788a', wave: .42, clear: .35, x: [-70, 70], z: [-len - 60, 50], step: LOW ? 2.2 : 1.4, far: 900, flow: [.02, .08] });
        const deck = boat(); P.deck = deck; g.add(deck); P.eye = 2.05; P.speed = 3.2; P.has = ['boat']; const isl = A.model('mountainside'); if (isl) A.scatter(g, 'mountainside', [{ x: 210, y: -6, z: -len - 330, s: .5, ry: 1 }, { x: -260, y: -8, z: -len - 260, s: .4, ry: 2.4 }]);
        P.update = s => { deck.position.set(0, .28 + Math.sin(s.t * 1.1) * .15, s.lz); deck.rotation.set(Math.sin(s.t * .9 + 1) * .035, 0, Math.sin(s.t * .8) * .045); }; P.waterY = 0; P.boatX = 14;
      },
      mountain(b, g, len, P) {
        const h = A.land(len, { flat: 1.9, soft: 7, amp: 5.5, rise: 9, bump: .7 }), L = A.ground(g, len, h, { base: 'grass', path: 'scree', rock: 'rock', pathW: .8, m: [2.8, 2.4, 6], tint: ['#76893f', '#9c9450'], tintK: .5, dens: (x, z) => smooth(.36, .6, A.fbm(x * .07, z * .07, 3)) });
        A.grass(g, L, { tall: .3, dry: .55, a: '#6f8a35', b: '#a8a64f', root: '#33391a' }); A.flowers(g, L, { n: 2200, tall: .3, drift: .6, size: .7 });
        A.mountains(g, len, { high: 330, r0: 150, snow: 135, low: '#4a5f3a', seed: 4.2 }); A.mountains(g, len, { high: 520, r0: 520, r1: 1900, snow: 150, low: '#4a5f3a', seed: 31 });
        grove(g, h, len, { n: 14, x0: 7, x1: 40, kinds: [['firA', 1, .9, 1.9], ['firB', 1, .9, 1.9]], gap: 3.4 }); woods(g, h, len, { n: 1500, r0: 40, r1: 220, kinds: [2, 3], clump: .5 });
        litter(g, h, len, [['namaqualand_boulder_02', 18, 2.2, 24, .4, 2.2, { sink: .2, tilt: .3 }], ['namaqualand_boulder_03', 20, 2, 20, .3, 1.6, { sink: .2, tilt: .3 }], ['namaqualand_boulder_05', 14, 2.6, 26, .5, 2.4, { sink: .2, tilt: .3 }], ['shrub_03', 14, 2.6, 20, .5, 1]]); P.speed = 3.1; P.az = .8;
      },
      cliff(b, g, len, P) {
        const edge = len * .72, h = A.land(len, { flat: 2.6, soft: 10, amp: 2.4, rise: 2, bump: .5, edge }), L = A.ground(g, len, h, { base: 'grass', path: 'scree', rock: 'cliff', pathW: .75, m: [2.6, 2.4, 9], tint: ['#73883c', '#98924e'], tintK: .5, dens: (x, z, y) => smooth(.34, .56, A.fbm(x * .09, z * .09, 3)) * (y > -1.2 ? 1 : 0) });
        A.grass(g, L, { tall: .42, dry: .5, a: '#6a8a34', b: '#aaa751', root: '#2e3716' }); A.flowers(g, L, { n: 1500, tall: .34, drift: .66, size: .8 });
        A.water(g, null, { y: -62, at: [0, -edge - 300], deep: '#062c40', shallow: '#256f7c', wave: .5, clear: .3, x: [-200, 200], z: [-200, 260], step: LOW ? 9 : 6, far: 900, scale: .35, back: 0 });
        A.scatter(g, 'namaqualand_cliff_02', [{ x: 26, y: -21, z: -edge + 1.5, s: 1.5, ry: .3 }, { x: -30, y: -23, z: -edge + 2, s: 1.6, ry: -.5 }, { x: 74, y: -58, z: -edge - 36, s: 3.0, ry: 1.2 }, { x: -98, y: -60, z: -edge - 58, s: 3.4, ry: 2.2 }]);
        A.scatter(g, 'mountainside', [{ x: 330, y: -80, z: -edge - 420, s: 1.0, ry: 2 }, { x: -380, y: -90, z: -edge - 360, s: 1.1, ry: .4 }]);
        litter(g, h, len, [['namaqualand_boulder_02', 16, 2.2, 22, .4, 1.8, { sink: .2, tilt: .3, over: -9 }], ['namaqualand_boulder_03', 18, 2, 18, .3, 1.4, { sink: .2, tilt: .3, over: -9 }], ['namaqualand_boulder_05', 10, 2.4, 20, .5, 2, { sink: .2, tilt: .3, over: -9 }], ['shrub_03', 10, 2.6, 16, .5, 1, { over: -10 }]]);
        grove(g, h, len, { n: 4, x0: 7, x1: 26, kinds: [['small', 1, .8, 1.3]], gap: 5, z0: 4, over: -12 }); P.edge = edge; P.speed = 3.2; P.az = .55;
      },
      snow(b, g, len, P) {
        const h = A.land(len, { flat: 2, soft: 9, amp: 3, rise: 3, bump: .35 }), L = A.ground(g, len, h, { base: 'snow', path: 'snow', rock: 'rock', pathW: .7, pathCol: '#d3dfee', m: [3, 2.2, 5], tintK: 0, bump: 1.2, dens: () => 0 });
        grove(g, h, len, { n: 46, x0: 3, x1: 40, kinds: [['firA', 1, .9, 2.5], ['firB', 1, .9, 2.4]], gap: 2.6 }); woods(g, h, len, { n: 1700, r0: 40, r1: 230, kinds: [2, 3], clump: .4 });
        A.mountains(g, len, { high: 300, r0: 170, snow: 10, set: 'rock', col: '#c8d2de', low: '#aeb9c4', seed: 11 }); litter(g, h, len, [['namaqualand_boulder_02', 8, 3, 22, .4, 1.4, { sink: .3 }], ['namaqualand_boulder_05', 8, 3, 22, .4, 1.6, { sink: .3 }]]);
        if (b.weather === 'clear' && Math.random() < .8) b.weather = 'snow'; P.speed = 3; P.az = .7;
      },
      desert(b, g, len, P) {
        const h = A.land(len, { flat: 2, soft: 16, amp: 2.4, rise: 3, bump: .1, dune: 9 }), L = A.ground(g, len, h, { base: 'sand', path: 'sand', rock: 'sand', pathW: 0, m: [3.6, 3, 5], tint: ['#dfae6c', '#e9c284'], tintK: .5, bump: 1.4, far: 420, dens: (x, z) => smooth(.66, .74, A.fbm(x * .2, z * .2, 2)) * .6 });
        A.grass(g, L, { tall: .45, dry: 1, n: .25, a: '#a08c50', b: '#cdb070', root: '#5a4826', dryC: '#d8b878' }); A.mountains(g, len, { high: 150, r0: 380, r1: 1500, set: 'cliff', col: '#d8a878', low: '#c89a62', seed: 8 });
        litter(g, h, len, [['namaqualand_boulder_03', 12, 4, 30, .4, 1.8, { sink: .3 }], ['namaqualand_boulder_05', 8, 5, 34, .6, 2.4, { sink: .3 }], ['shrub_03', 10, 4, 24, .5, .9]]); P.speed = 3; P.az = .95; P.elev = b.time === 'day' ? .42 : null;
      },
      sky(b, g, len, P) { P.ground = false; cloudSea(g, len); P.speed = 4; P.az = .5; P.look = k => { k.fog *= .5; if (!k.night) k.elev = Math.min(k.elev, .42); }; P.elev = b.time === 'day' ? .34 : null; },
      space(b, g, len, P) {
        const pl = new THREE.Mesh(new THREE.SphereGeometry(150, 96, 64), A.surf('cliff', { m: 74, local: true, color: '#e0a07a', rough: 1.1, env: .1 })); pl.position.set(150, 40, -len - 330); pl.userData.noCast = 1; g.add(pl);
        const rim = new THREE.Mesh(new THREE.SphereGeometry(157, 96, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, uniforms: { c: { value: C('#7fb4ff').multiplyScalar(1.6) }, s: A.U.uSunDir }, vertexShader: 'varying vec3 n,v;void main(){n=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);v=normalize(w.xyz-cameraPosition);gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: 'uniform vec3 c,s;varying vec3 n,v;void main(){float r=pow(clamp(dot(n,v),0.,1.)*2.6,3.);gl_FragColor=vec4(c*r*smoothstep(-.35,.7,dot(n,s)),1.);}' })); rim.position.copy(pl.position); rim.userData.noCast = 1; g.add(rim);
        const h = A.land(len, { flat: 3, soft: 14, amp: 2.6, rise: 1.6, bump: .5, seed: 77 }), L = A.ground(g, len, h, { base: 'moon', path: 'moon', rock: 'moon', pathW: 0, m: [6, 6, 8], tintK: 0, baseCol: '#c9c6c2', rockCol: '#b8b4b0', bump: 1.5, far: 420, dens: () => 0 }); L.mesh.material.envMapIntensity = .15;
        litter(g, h, len, [['namaqualand_boulder_02', 14, 3, 30, .3, 1.8, { sink: .3, tilt: .5 }], ['namaqualand_boulder_03', 20, 2.4, 26, .2, 1.2, { sink: .3, tilt: .5 }]]); P.ground = false; P.speed = 3; P.az = -.7; P.elev = .30;
      },
      void(b, g, len, P) { const m = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: C('#0b0c10'), roughness: .16, metalness: .2, envMapIntensity: 1.4 })); m.rotation.x = -PI / 2; m.position.z = -len / 2; m.receiveShadow = true; m.userData.noCast = 1; g.add(m); for (let i = 0; i < 9; i++) { const d = thing('door'); const s = i % 2 ? 1 : -1; d.position.set(s * rnd(2.4, 9), 0, -4 - i * len / 8); d.rotation.y = rnd(-.7, .7); g.add(d); if (i % 3 === 0) { d.userData.leaf.rotation.y = -1.1; d.userData.glow.material.opacity = 1; d.userData.glow.material.color.multiplyScalar(3); P.lamps.push({ x: d.position.x, z: d.position.z + .8, y: 1.3, k: 1.6, dist: 7, steady: 1 }); } } },
      underwater(b, g, len, P) {
        const h = A.land(len, { flat: 2, soft: 10, amp: 3, rise: 5, bump: .5 }), L = A.ground(g, len, h, { base: 'sand', path: 'sanddamp', rock: 'mossrock', pathW: 0, m: [3, 3, 4], tint: ['#c2b98c', '#a9b78e'], tintK: .3, dens: (x, z) => smooth(.44, .62, A.fbm(x * .11, z * .11, 3)) });
        A.grass(g, L, { tall: 1.5, dry: .1, n: .5, a: '#2c7a58', b: '#5fa56a', root: '#0f3a30', w: 2.6 }); litter(g, h, len, [['rock_moss_set_01', 18, 2.2, 18, .6, 2.2], ['rock_moss_set_02', 18, 2.2, 18, .6, 2.2], ['namaqualand_boulder_02', 12, 3, 22, .6, 2.6, { sink: .2 }], ['fern_02', 40, 1.8, 12, .8, 2], ['shrub_04', 18, 2.2, 14, .7, 1.4]]);
        P.water = true; P.speed = 2.6; P.az = .4; P.petals = null;
      }
    };
    function pier(n) { const g = new THREE.Group(), wd = S('oldfloor', { m: 2.2, local: true, turn: 1 }), dk = S('darkwood', { m: 1.6, local: true }); for (let i = 0; i < n * 4; i++) { const p = add(g, B(1.7, .05, .23), wd, rnd(-.02, .02), .32, -i * .25); p.rotation.y = rnd(-.012, .012); } [-1, 1].forEach(s => { add(g, B(.10, .14, n), dk, s * .68, .22, -n / 2); for (let z = 0; z >= -n; z -= 2.2) { const c = add(g, new THREE.CylinderGeometry(.07, .08, 2.6, 10), dk, s * .82, -.35, z); c.rotation.z = rnd(-.03, .03); } }); return g; }
    // a wooden rowing boat around you
    function boat() {
      const g = new THREE.Group(), wd = S('oak', { m: 1.4, local: true, turn: 1, color: '#c79a68' }), dk = S('darkwood', { m: 1.4, local: true, turn: 1 }), L = 5.4, prof = t => Math.sin(Math.min(1, (1 - t) * 1.35) * PI / 2) * (t < .12 ? lerp(.72, 1, t / .12) : 1);
      const hull = (inner) => { const nu = 26, nv = 10, p = [], ix = []; for (let i = 0; i <= nu; i++) { const t = i / nu, w = (inner ? .80 : .86) * prof(t), sh = .62 + .34 * t * t; for (let j = 0; j <= nv; j++) { const a = (j / nv * 2 - 1), x = Math.sign(a) * Math.pow(Math.abs(a), .7) * w, y = -.42 + (sh + .1) * Math.pow(Math.abs(a), 2.3) + .25 * t * t * t; p.push(x, y + (inner ? .035 : 0), 1.7 - t * L); } } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, c = a + nv + 1; ix.push(a, a + 1, c, a + 1, c + 1, c); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(ix); q.computeVertexNormals(); return q; };
      add(g, hull(false), S('oak', { m: 1.4, local: true, turn: 1, color: '#e9e2d2', side: THREE.DoubleSide })); add(g, hull(true), S('oak', { m: 1.4, local: true, turn: 1, color: '#b98e60', side: THREE.DoubleSide }));
      [[.9, .72], [-1.0, .78], [-2.4, .56]].forEach(([z, w]) => add(g, B(w * 2, .045, .30), wd, 0, .02, z)); [-1, 1].forEach(s => { const oar = new THREE.Group(); add(oar, new THREE.CylinderGeometry(.022, .026, 2.5, 8), wd, 0, 0, 0).rotation.z = PI / 2; add(oar, B(.52, .02, .15), wd, s * 1.45, 0, 0); oar.position.set(s * 1.35, .30, -.9); oar.rotation.z = -s * .22; oar.rotation.y = s * .2; g.add(oar); });
      for (let i = 0; i < 7; i++) { const t = .1 + i * .12, r = add(g, new THREE.TorusGeometry(.78 * prof(t), .018, 6, 20, PI), dk, 0, .14, 1.7 - t * L); r.rotation.z = PI; r.scale.y = .66; } return g;
    }
    // walking above the clouds: a soft white land lit by the sun
    function cloudSea(g, len) {
      const geo = new THREE.PlaneGeometry(900, 900, LOW ? 150 : 260, LOW ? 150 : 260); geo.rotateX(-PI / 2); const un = { uTime: A.U.uTime, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, sunC: A.U.uSunCol, amb: { value: new THREE.Color() }, sunDir: A.U.uSunDir }; A.addAir(un);
      const m = new THREE.ShaderMaterial({ uniforms: un, fog: true, transparent: true, vertexShader: `uniform float uTime;varying vec3 vP;varying float vH;${A.NOISE}
        #include <fog_pars_vertex>
        float hh(vec2 p){float b=dwf(p*.012+uTime*.004);float c=dwf(p*.045+4.);return smoothstep(.32,.85,b)*17.+c*c*9.+dwf(p*.16)*2.6;}
        void main(){vec3 q=position;q.xz=sign(q.xz)*pow(abs(q.xz)/450.,vec2(1.7))*450.;vec3 w=(modelMatrix*vec4(q,1.)).xyz;float h=hh(w.xz);w.y+=h;vP=w;vH=h;vec4 mvPosition=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
        }`, fragmentShader: `uniform vec3 sunC,amb,sunDir;uniform float uTime;varying vec3 vP;varying float vH;
        #include <common>
        #include <fog_pars_fragment>
        float hh(vec2 p){float b=dwf(p*.012+uTime*.004);float c=dwf(p*.045+4.);return smoothstep(.32,.85,b)*17.+c*c*9.+dwf(p*.16)*2.6+dwf(p*.55)*.9;}
        void main(){vec2 p=vP.xz;float e=.6,h=hh(p);vec3 n=normalize(vec3(h-hh(p+vec2(e,0.)),e*1.5,h-hh(p+vec2(0.,e))));float sh=smoothstep(-6.,9.,h-hh(p+normalize(sunDir.xz)*9.)*.9+3.);float nl=clamp(dot(n,sunDir)*.6+.4,0.,1.);
          vec3 v=normalize(vP-cameraPosition);float rim=pow(max(dot(v,sunDir),0.),6.)*.7+pow(1.-abs(n.y),3.)*.25;vec3 c=amb*(.55+.45*smoothstep(2.,22.,vH))+sunC*(nl*sh*.30+rim*.22);gl_FragColor=vec4(c,1.);
          #include <fog_fragment>
        }` });
      const x = new THREE.Mesh(geo, m); x.position.set(0, -13, -len / 2); x.frustumCulled = false; x.userData.noCast = 1; g.add(x); x.onBeforeRender = () => { un.amb.value.copy(E.look.hs).multiplyScalar(.75); }; return x;
    }

    /* ---------- Streets ---------- */
    const box = (g, w, h, d, m, x, y, z) => add(g, B(w, h, d), m, x, y, z);
    // many equal boxes in one draw. list: [x, y, z, (sx, sy, sz), (ry), (rz)]
    function boxes(g, w, h, d, mat, list, geo) { if (!list.length) return null; const im = new THREE.InstancedMesh(geo || B(w, h, d), mat, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(); list.forEach((t, i) => { e.set(t[8] || 0, t[6] || 0, t[7] || 0); q.setFromEuler(e); m4.compose(v.set(t[0], t[1], t[2]), q, s.set(t[3] || 1, t[4] || 1, t[5] || 1)); im.setMatrixAt(i, m4); if (t[9]) im.setColorAt(i, t[9]); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im); return im; }
    // a road: driving surface, kerbs, pavement and worn lines
    function street(g, len, o) {
      const L = len + 150, zc = -len / 2 + 5, road = add(g, new THREE.PlaneGeometry(o.road * 2, L).rotateX(-PI / 2), S(o.set, { m: o.m || 3.2, soak: 1, dirt: .5, bump: 1.1, color: o.col || '#ffffff', local: true }), 0, 0, zc); road.userData.noCast = 1; road.castShadow = false;
      if (o.walk) [-1, 1].forEach(s => { const w = o.walk - o.road, sw = box(g, w, .16, L, S(o.walkSet || 'paving', { m: 2.4, soak: 1, dirt: .5, local: true }), s * (o.road + w / 2 + .12), .06, zc); sw.castShadow = false; box(g, .16, .18, L, S('granite', { m: 1.2, soak: 1, color: '#d8d4cc', local: true }), s * (o.road + .06), .065, zc).castShadow = false; });
      if (o.lines) { const pm = new THREE.MeshStandardMaterial({ color: C('#d9d6cb'), roughness: .8, transparent: true, opacity: .72, polygonOffset: true, polygonOffsetFactor: -2 }), l = []; for (let z = 14; z > -len - 60; z -= 5) l.push([0, .006, z]); const im = boxes(g, .13, .004, 2.4, pm, l); im.castShadow = false; }
      if (o.base) { const b = add(g, new THREE.PlaneGeometry(500, 700).rotateX(-PI / 2), S(o.base, { m: 4, local: true }), 0, -.06, -len / 2); b.userData.noCast = 1; b.castShadow = false; }
    }
    const DARK = { sunny: 1 };
    // one city building facing the street. s = side, z = middle, w = width along the street
    function tower(g, P, s, x0, z, w, n, o) {
      const night = o.night, d = o.depth || 13, sh = o.shop ? 4.2 : .9, fh = o.floorH || 3.3, H = sh + n * fh, x = s * (x0 + d / 2), wall = o.wall, tint = o.color || '#ffffff', bay = o.bay || 2.5, trim = S('concrete', { m: 2.2, color: o.trim || '#d8d2c6', dirt: .5, local: true });
      const up = A.facade({ wall, m: o.m || 3, color: tint, floorH: fh, bay, win: o.win || [1.2, 1.85], sill: o.sill == null ? .75 : o.sill, base: sh, floors: n, lit: night ? o.lit || .42 : .10, frame: o.frame || '#e6e1d6', glow: night ? 1.15 : .5 });
      const b = new THREE.Mesh(B(d, H, w), up); b.position.set(x, H / 2, z); b.castShadow = b.receiveShadow = true; g.add(b);
      const f = s * x0, fx = off => f - s * off;
      box(g, .5, .42, w + .1, trim, fx(.12), H - .15, z); box(g, .34, .16, w, trim, fx(.10), H - .75, z); box(g, d, .5, .25, trim, x, H + .1, z - w / 2 + .12); box(g, d, .5, .25, trim, x, H + .1, z + w / 2 - .12);
      if (o.shop) {
        const gl = A.facade({ wall: o.shopWall || 'darkwood', m: 1.6, color: o.shopCol || '#ffffff', floorH: sh, bay: w / Math.max(1, Math.round(w / 4.4)), win: [w / Math.max(1, Math.round(w / 4.4)) - .7, 2.5], sill: .55, base: 0, floors: 1, lit: night ? .8 : .7, shop: 1, frame: o.shopFrame || '#2c2a28', glow: night ? 1.6 : 1.1, warm: pick(['#ffd09a', '#ffc27a', '#fff0d8']) });
        const front = new THREE.Mesh(B(.3, sh - .5, w - .5), gl); front.position.set(fx(.10), (sh - .5) / 2, z); front.receiveShadow = true; g.add(front); box(g, .55, .5, w, trim, fx(.18), sh - .28, z);
        if (Math.random() < .6) { const col = pick(['#7d2a2a', '#2f4a3c', '#33415e', '#8a6a34']), aw = add(g, new THREE.PlaneGeometry(w - 1.2, 1.5, 24, 1), S('fabric', { m: .8, color: col, side: THREE.DoubleSide, local: true }), fx(.92), sh - .98, z); aw.rotation.set(-PI / 2 + .42, 0, 0); const h = new THREE.Group(); h.position.copy(aw.position); h.rotation.y = -s * PI / 2; aw.position.set(0, 0, 0); h.add(aw); g.add(h); }
        if (night && Math.random() < .75) P.lamps.push({ x: fx(1.1), y: 2.4, z, k: 1.5, dist: 8, color: C(pick(['#ffca8c', '#ffdcae', '#ffb36a'])) });
      } else { const dr = thing('door', o.door || null); dr.position.set(fx(.02), .1, z + w * .5 - 1.6); dr.rotation.y = -s * PI / 2; g.add(dr); box(g, .9, .14, 1.5, trim, fx(.35), .12, z + w * .5 - 1.6); }
      if (o.balcony) for (let k = 1; k < n; k++) if (Math.random() < .5) { const bz = z + (Math.random() - .5) * (w - 3); box(g, 1, .12, 2.1, trim, fx(.5), sh + k * fh + .1, bz); const rl = [], im = S('darkwood', { m: 1, color: '#20201f', local: true }); for (let i = 0; i <= 14; i++) rl.push([fx(.96), sh + k * fh + .62, bz - 1.02 + i * .146]); [-1, 1].forEach(q => { for (let i = 1; i < 6; i++) rl.push([fx(.96 - i * .16), sh + k * fh + .62, bz + q * 1.02]); }); boxes(g, .022, .95, .022, im, rl); box(g, .05, .05, 2.1, im, fx(.96), sh + k * fh + 1.1, bz); }
      return H;
    }
    // an old-town house with a tiled roof
    function gable(w, d, h, over) { const a = w / 2 + over, b = d / 2 + over, k = h * (1 + over / (d / 2)), t = .14, v = [], ix = []; const quad = (p) => { const o = v.length / 3; p.forEach(q => v.push(...q)); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }; const y0 = h - k; [0, t].forEach((e, i) => { const f = i ? q => q : q => q.slice().reverse(); quad(f([[-a, y0 + e, b], [a, y0 + e, b], [a, h + e, 0], [-a, h + e, 0]])); quad(f([[a, y0 + e, -b], [-a, y0 + e, -b], [-a, h + e, 0], [a, h + e, 0]])); }); quad([[-a, y0, b], [a, y0, b], [a, y0 + t, b], [-a, y0 + t, b]]); quad([[a, y0, -b], [-a, y0, -b], [-a, y0 + t, -b], [a, y0 + t, -b]]); [-1, 1].forEach(s => { quad(s > 0 ? [[a, y0, b], [a, h, 0], [a, h + t, 0], [a, y0 + t, b]] : [[-a, h, 0], [-a, y0, b], [-a, y0 + t, b], [-a, h + t, 0]]); quad(s > 0 ? [[a, h, 0], [a, y0, -b], [a, y0 + t, -b], [a, h + t, 0]] : [[-a, y0, -b], [-a, h, 0], [-a, h + t, 0], [-a, y0 + t, -b]]); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
    let turn = 0;
    const HOUSES = [['plaster', '#efe0c0', '#4e6a58'], ['plaster', '#e2b48c', '#5a4634'], ['plasterold', '#f0e6d4', '#46607a'], ['plaster', '#c8d0c6', '#7a4a3a'], ['plaster', '#e8c8b4', '#5c6b4a'], ['brick', '#f4e4d8', '#f0ece2'], ['blocks', '#ffffff', '#5a4634']];
    function cottage(g, P, x, z, ry, o) {
      o = o || {}; const h = new THREE.Group(), pal = o.pal || HOUSES[(turn += 1 + (Math.random() * 3 | 0)) % HOUSES.length], w = o.w || rnd(6.2, 8.6), d = o.d || 8, n = o.n || (Math.random() < .5 ? 2 : 3), fh = 2.85, H = .35 + n * fh, tr = rnd(1.9, 2.6);
      const wall = A.facade({ wall: pal[0], m: 2.8, color: pal[1], floorH: fh, bay: w / Math.max(2, Math.round(w / 2.3)), win: [.95, 1.35], sill: .85, base: .35, floors: n, lit: o.night ? .55 : .08, frame: '#efe9dc', shutter: pal[2], glow: o.night ? 1.2 : .5, warm: '#ffbe74' });
      const body = new THREE.Mesh(B(w, H, d), wall); body.position.y = H / 2; body.castShadow = body.receiveShadow = true; h.add(body); const gb = new THREE.BufferGeometry(); gb.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, H, d / 2, -w / 2, H, -d / 2, -w / 2, H + tr, 0, w / 2, H, -d / 2, w / 2, H, d / 2, w / 2, H + tr, 0].map((v, i) => v), 3)); gb.setIndex([0, 2, 1, 3, 5, 4]); gb.computeVertexNormals(); add(h, gb, S(pal[0], { m: 2.8, color: pal[1], dirt: .5, side: THREE.DoubleSide }));
      add(h, gable(w, d, tr, .42), S(o.roof || (Math.random() < .8 ? 'roof' : 'roofgrey'), { m: 2.6, dirt: .4, bump: 1.4, side: THREE.DoubleSide }), 0, H, 0); box(h, .62, 1.5, .62, S('brick2', { m: 1.6 }), rnd(-w * .3, w * .3), H + tr * .8, -d * .16); box(h, w + .05, .4, d + .05, S('blocks', { m: 1.6, dirt: .4 }), 0, .16, 0);
      const dr = thing('door', pick(['#6a3f28', '#33503f', '#2f4560', '#7a2f2a'])); dr.position.set(o.doorX == null ? w * .5 - 1.35 : o.doorX, .18, d / 2 + .03); h.add(dr); box(h, 1.7, .18, .8, S('granite', { m: 1.2 }), dr.position.x, .09, d / 2 + .4);
      if (A.has('potted_plant_02') && Math.random() < .7) { const pt = A.place(pick(['potted_plant_01', 'potted_plant_02']), { s: rnd(.9, 1.25) }); if (pt) { pt.position.set(dr.position.x - 1.15, 0, d / 2 + .45); h.add(pt); } }
      h.position.set(x, 0, z); h.rotation.y = ry || 0; g.add(h); return { h, H, w };
    }
    // cars, street things
    function parked(g, x, z, back) { const c = thing('car', pick(['#8a1f1f', '#24395e', '#d8d8d4', '#1c1e22', '#4c5a4a', '#a8a49a'])); c.position.set(x, 0, z); c.rotation.y = back ? PI : 0; g.add(c); return c; }

    const TOWN = {
      town(b, g, len, P) {
        const night = b.time === 'night'; street(g, len, { road: 3.1, walk: 4.2, set: 'cobble', m: 2.3, walkSet: 'stonetile', base: 'cobble' }); P.speed = 3.6; P.az = .5; P.elev = night ? .5 : b.time === 'dusk' ? null : .62;
        [-1, 1].forEach(s => { let z = 15; while (z > -len - 46) { const w = rnd(6, 8.6), gap = Math.random() < .10 ? 2.4 : .02; cottage(g, P, s * (4.3 + 4), z - w / 2, -s * PI / 2, { w, night }); z -= w + gap; } });
        for (let z = -3; z > -len - 30; z -= 11) [-1, 1].forEach(s => { if ((s > 0) === ((-z / 11 | 0) % 2 === 0)) post(g, P, s * 3.55, z, .12, -s * PI / 2); });
        spire(g, 0, -len - 58, night); const h = () => 0; [-1, 1].forEach(s => { for (let z = -7; z > -len; z -= 13) { const pt = A.place('potted_plant_01', { s: 1.3 }); if (pt) { pt.position.set(s * 3.8, .13, z + rnd(-2, 2)); g.add(pt); } } }); const bn = thing('bench'); bn.position.set(-3.7, .13, -len * .3); bn.rotation.y = PI / 2; g.add(bn);
        A.farTrees(g, many(180, () => { const s = side(); return { k: 0, x: s * rnd(24, 90), z: rnd(20, -len - 120), y: -1, s: rnd(.35, .6) }; }).concat(many(60, () => ({ k: 0, x: rnd(-60, 60), z: -len - rnd(75, 140), y: 0, s: rnd(.5, .8) })))); A.mountains(g, len, { high: 130, r0: 260, low: '#4f6d3f' }); P.look = k => { k.hg.lerp(C('#a08c74').multiplyScalar(k.night ? .06 : .4), .5); };
      },
      city(b, g, len, P) {
        const night = b.time === 'night', low = b.place === 'street', X = 7.6; street(g, len, { road: 4.4, walk: X + .1, set: 'asphalt', m: 3.4, lines: 1, base: 'asphalt' }); P.speed = 4; P.az = .42; P.elev = night ? .55 : b.time === 'dusk' ? null : .8;
        const WALLS = [['brick', '#ffffff'], ['brick2', '#f2e2d2'], ['concrete', '#d8cfc0'], ['brick', '#d8b8a0'], ['blocks', '#e8e0d2'], ['plasterold', '#d8d0c4'], ['brick2', '#c8c0ba']];
        [-1, 1].forEach(s => { let z = 20; while (z > -len - 95) { const w = pick([10, 12.5, 15]), wl = pick(WALLS); tower(g, P, s, X, z - w / 2, w, low ? pick([3, 4, 4, 5]) : pick([5, 7, 9, 12]), { night, wall: wl[0], color: wl[1], shop: Math.random() < (low ? .5 : .8), bay: pick([2.5, 2.5, 2.9]), win: pick([[1.2, 1.85], [1.35, 1.7], [1.05, 1.95]]), balcony: Math.random() < .35, trim: pick(['#d8d2c6', '#b8b0a4', '#e6dfd2']), lit: rnd(.28, .55), door: pick(['#33503f', '#5a2f2a', '#2f3a50']) }); z -= w + .02; } });
        // taller blocks further away fill the end of the street
        const far = A.facade({ wall: 'concrete', m: 6, color: '#b8bcc2', floorH: 3.6, bay: 3.2, win: [2.2, 2.1], sill: .8, floors: 60, lit: night ? .38 : .05, frame: '#8c9298', glow: night ? 1.2 : .4 }), fl = []; for (let i = 0; i < 26; i++) { const s = side(), H = rnd(34, 95); fl.push([s * rnd(24, 90), H / 2 - 1, rnd(-10, -len - 190), rnd(.8, 1.6), H / 10, rnd(.8, 1.6)]); } for (let i = 0; i < 6; i++) { const H = rnd(40, 90); fl.push([rnd(-26, 26), H / 2 - 1, -len - rnd(130, 200), 1.2, H / 10, 1]); }
        fl.forEach(t => { const m = new THREE.Mesh(B(15 * t[3], t[4] * 10, 15 * t[5]), far); m.position.set(t[0], t[1], t[2]); g.add(m); });
        for (let z = -2; z > -len - 40; z -= 12) [-1, 1].forEach(s => { if ((s > 0) === ((-z / 12 | 0) % 2 === 0)) post(g, P, s * 5, z, .13, -s * PI / 2); });
        [-1, 1].forEach(s => { for (let z = 4; z > -len - 40; z -= rnd(6.5, 11)) if (Math.random() < .55) parked(g, s * 3.35, z, s > 0); });
        [-1, 1].forEach(s => { for (let z = -8; z > -len - 10; z -= rnd(9, 15)) { const m = A.place(pick(['metal_trash_can', 'fire_hydrant']), {}); if (m) { m.position.set(s * 5.1, .14, z); m.rotation.y = rnd(0, 6); g.add(m); } } }); const tl = []; [-1, 1].forEach(s => { for (let z = 2; z > -len - 40; z -= 17) tl.push({ kind: 'small', x: s * 5.3, y: .1, z: z + s * 4, s: rnd(1.15, 1.5), ry: rnd(0, 6) }); }); A.trees(g, tl);
        if (b.strange) g.children.forEach(m => { if (m.geometry && m.geometry.type === 'BoxGeometry' && m.position.y > 6) m.rotation.z = rnd(-.10, .10); }); P.look = k => { k.hs.multiplyScalar(.85); if (k.night) { k.haze.lerp(C('#6a5a4a').multiplyScalar(.35), .35); k.hor.lerp(C('#6a5a4a').multiplyScalar(.35), .3); } };
      },
      street(b, g, len, P) { TOWN.city(b, g, len, P); },
      road(b, g, len, P) {
        const car = b.place === 'car', h = A.land(len, { flat: 5.2, soft: 16, amp: 3, rise: 3, bump: .25 }), L = A.ground(g, len, (() => { const f = (x, z) => h(x, z) - .10 * (1 - smooth(3.6, 5, Math.abs(x))); f.o = h.o; f.len = h.len; f.water = h.water; return f; })(), Object.assign({ base: 'grass', path: 'scree', rock: 'rock', pathW: 4.4, m: [2.6, 2.4, 5] }, { tint: ['#6f9438', '#a3a454'], tintK: .55 }));
        A.grass(g, L, Object.assign({ tall: .55, dry: .4 }, GREEN)); A.flowers(g, L, { n: 1600, tall: .5, drift: .7 }); street(g, len + (car ? 160 : 60), { road: 3.6, set: 'asphalt', m: 3.4, lines: 1 });
        const edge = new THREE.MeshStandardMaterial({ color: C('#d9d6cb'), roughness: .8, transparent: true, opacity: .7, polygonOffset: true, polygonOffsetFactor: -2 }); [-1, 1].forEach(s => { box(g, .12, .004, len + 200, edge, s * 3.3, .006, -len / 2).castShadow = false; });
        // guard rail on the left, wooden poles with wires on the right
        const steel = M('#b4b8ba', { metalness: .85, roughness: .42 }), pp = []; for (let z = 16; z > -len - 60; z -= 3) pp.push([-4.15, .36, z]); boxes(g, .09, .85, .13, steel, pp); const rs = new THREE.Shape(); rs.moveTo(0, -.15); rs.lineTo(.05, -.10); rs.lineTo(.0, -.03); rs.lineTo(.0, .03); rs.lineTo(.05, .10); rs.lineTo(0, .15); rs.lineTo(-.012, .15); rs.lineTo(.035, .10); rs.lineTo(-.012, .03); rs.lineTo(-.012, -.03); rs.lineTo(.035, -.10); rs.lineTo(-.012, -.15); const rg = new THREE.ExtrudeGeometry(rs, { depth: len + 80, bevelEnabled: false }); add(g, rg, steel, -4.08, .62, -len - 62);
        const wood = S('darkwood', { m: 1.2, local: true }), wires = []; for (let z = 6; z > -len - 120; z -= 24) { const y = h(6.6, z); add(g, new THREE.CylinderGeometry(.10, .15, 8.4, 10), wood, 6.6, y + 4.1, z); box(g, 2, .12, .12, wood, 6.6, y + 7.7, z); [-.85, 0, .85].forEach(o => { const y2 = h(6.6, z - 24), p = []; for (let i = 0; i <= 10; i++) { const t = i / 10; p.push(new THREE.Vector3(6.6 + o, lerp(y, y2, t) + 7.85 - Math.sin(t * PI) * .7, z - 24 * t)); } for (let i = 0; i < 10; i++) wires.push(p[i], p[i + 1]); }); } const wl = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wires), new THREE.LineBasicMaterial({ color: C('#15161a') })); g.add(wl);
        grove(g, h, len, { n: 12, x0: 9.5, x1: 42, kinds: LEAFY, gap: 7 }); woods(g, h, len, { n: 1700, r0: 48, r1: 235, kinds: [0, 0, 1, 2] }); A.mountains(g, len, { high: 170, r0: 240, low: '#4b683c' }); litter(g, h, len, [['shrub_01', 12, 6, 22, .7, 1.3], ['namaqualand_boulder_03', 8, 6, 26, .4, 1.2, { sink: .15 }]]);
        P.speed = 4; P.az = .5; if (car) { P.speed = 9.5; P.eye = 1.22; P.fov = 66; P.dash = cockpit(b.time === 'night'); g.add(P.dash); if (b.time === 'night') P.lamps.push({ x: 0, y: .9, z: -6, k: 2, dist: 24, color: C('#fff0d0'), steady: 1 }); P.reach = 60; P.update = s => { if (P.lamps[0]) P.lamps[0].z = s.lz - 9; P.dash.userData.wheel.rotation.z = Math.sin(s.t * .7) * .05; }; }
      },
      car(b, g, len, P) { TOWN.road(b, g, len, P); },
      bridge(b, g, len, P) {
        const Y = -15, L = len + 180, zc = -len / 2; A.water(g, null, { y: Y, deep: '#07283a', shallow: '#2c6f7a', wave: .16, clear: .3, x: [-120, 120], z: [-len - 120, 90], step: LOW ? 5 : 3, far: 900, scale: .7 }); A.mountains(g, len, { high: 190, r0: 190, low: '#46643c', gap: .55 }); const h0 = (x, z) => Y - 1; woods(g, (x, z) => Y + .3, len, { n: 700, r0: 165, r1: 240, kinds: [0, 0, 2], clump: .3, keep: (x) => Math.abs(x) > 60 });
        const dk = add(g, new THREE.PlaneGeometry(7.4, L).rotateX(-PI / 2), S('asphalt', { m: 3.4, soak: 1, dirt: .5, local: true }), 0, 0, zc); dk.castShadow = false; const con = S('concrete', { m: 3, dirt: .6, local: true, color: '#c8c4bc' }), red = M('#8c3a2c', { roughness: .55, metalness: .35 }), cab = M('#3a2a28', { roughness: .6, metalness: .4 });
        const pm = new THREE.MeshStandardMaterial({ color: C('#d9d6cb'), roughness: .8, transparent: true, opacity: .7 }), ln = []; for (let z = 14; z > -len - 60; z -= 5) ln.push([0, .006, z]); boxes(g, .13, .004, 2.4, pm, ln).castShadow = false; box(g, 9.6, .9, L, con, 0, -.47, zc); [-1, 1].forEach(s => { box(g, 1.05, .16, L, con, s * 4.2, .07, zc); box(g, .5, 1.6, L, red, s * 4.9, -.9, zc); });
        const posts = [], bars = []; for (let z = 30; z > -len - 60; z -= .22) [-1, 1].forEach(s => bars.push([s * 4.68, .62, z])); for (let z = 30; z > -len - 60; z -= 2.64) [-1, 1].forEach(s => posts.push([s * 4.68, .62, z])); boxes(g, .022, .95, .022, red, bars); boxes(g, .10, 1.12, .10, red, posts); [-1, 1].forEach(s => { box(g, .09, .07, L, red, s * 4.68, 1.16, zc); box(g, .06, .05, L, red, s * 4.68, .2, zc); });
        const T1 = 12, T2 = -len - 22, TH = 26, span = T1 - T2, ty = z => { const t = clamp((T1 - z) / span, -.6, 1.6); if (t < 0) return Math.max(.5, TH + t * span * .62); if (t > 1) return Math.max(.5, TH - (t - 1) * span * .62); return TH - 4 * (TH - 2.4) * t * (1 - t); };
        [T1, T2].forEach(z => [-1, 1].forEach(s => { box(g, 1.5, TH - Y + 1, 1.9, red, s * 5.1, (TH + Y) / 2, z); box(g, 1.75, 1, 2.2, red, s * 5.1, TH + .6, z); })); [T1, T2].forEach(z => [8.2, 15, 21.5, 25.4].forEach(y => box(g, 9, 1.1, 1.0, red, 0, y, z)));
        const hang = []; [-1, 1].forEach(s => { const p = []; for (let z = 46; z >= -len - 60; z -= 2) p.push(new THREE.Vector3(s * 4.95, ty(z), z)); add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), p.length * 2, .17, 8), red); for (let z = 40; z > -len - 58; z -= 3) { const y = ty(z); if (y > 1.4) hang.push([s * 4.95, y / 2, z, 1, y, 1]); } }); boxes(g, .055, 1, .055, cab, hang);
        for (let z = -4; z > -len - 30; z -= 16) [-1, 1].forEach(s => { post(g, P, s * 4.3, z - (s > 0 ? 8 : 0), .15, -s * PI / 2); }); P.speed = 4.2; P.az = .6; P.has = ['bridge'];
      }
    };
    function spire(g, x, z, night) { const w = S('churchwall', { m: 3.4, dirt: .5 }), r = S('roofgrey', { m: 2.6, dirt: .4 }), k = new THREE.Group(); box(k, 6, 20, 6, A.facade({ wall: 'churchwall', m: 3.4, floorH: 9, bay: 3, win: [.8, 3.4], sill: 3.6, base: 0, floors: 2, lit: night ? .8 : .1, frame: '#8a8276' }), 0, 10, 0); box(k, 6.6, .5, 6.6, w, 0, 20, 0); const c = add(k, new THREE.ConeGeometry(4.5, 13, 4), r, 0, 26.7, 0); c.rotation.y = PI / 4; box(k, 9, 11, 22, w, 0, 5.5, -13); add(k, gable(22, 9, 5, .5), r, 0, 11, -13).rotation.y = PI / 2; const cl = A.place('wall_clock', { h: 2.6 }); if (cl) { cl.position.set(0, 15.4, 3.02); k.add(cl); } k.position.set(x, 0, z); g.add(k); }
    // inside a car: soft dashboard, wheel, pillars, mirror
    function cockpit(night) {
      const d = new THREE.Group(), lea = S('fabric', { m: .35, color: '#24252a', local: true, rough: .8 }), dk = M('#101114', { roughness: .55 }), chr = M('#9aa0a6', { metalness: .9, roughness: .25 });
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(.62, 0); sh.quadraticCurveTo(.66, .02, .64, .10); sh.lineTo(.56, .24); sh.quadraticCurveTo(.50, .31, .38, .31); sh.lineTo(.0, .27); const top = new THREE.ExtrudeGeometry(sh, { depth: 1.9, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 3, curveSegments: 8 }); top.rotateY(PI / 2); top.translate(-.95, -.74, -.42); add(d, top, lea); const hood = new THREE.CylinderGeometry(.24, .24, .30, 24, 1, false, 0, PI); hood.rotateZ(PI / 2); hood.rotateX(-PI / 2 + .1); hood.scale(1.35, .55, 1); add(d, hood, lea, -.38, -.46, -.80);
      const wheel = new THREE.Group(); add(wheel, new THREE.TorusGeometry(.185, .0165, 14, 48), S('fabric', { m: .2, color: '#17181b', local: true, rough: .7 })); add(wheel, new THREE.CylinderGeometry(.062, .07, .045, 24).rotateX(PI / 2), dk, 0, 0, -.02); [0, 2.2, -2.2].forEach(a => { const s = add(wheel, B(.026, .135, .018), dk, Math.sin(a) * .11, -Math.cos(a) * .11, -.012); s.rotation.z = a; }); const wh = new THREE.Group(); wh.position.set(-.38, -.40, -.56); wh.rotation.x = -.42; wh.add(wheel); d.add(wh); d.userData.wheel = wheel;
      [-1, 1].forEach(s => { const p = add(d, B(.075, 1.1, .11), lea, s * .93, .16, -.80); p.rotation.set(-.62, 0, s * .16); const dr = add(d, B(.09, .5, 1.6), lea, s * .92, -.62, .1); dr.rotation.y = 0; add(d, B(.03, .03, .5), chr, s * .865, -.44, -.1); }); add(d, B(2.0, .10, .5), lea, 0, .66, -.36); const mi = add(d, B(.25, .068, .03), dk, .04, .45, -.62); mi.rotation.set(.12, -.12, 0); const mg = add(d, new THREE.PlaneGeometry(.232, .054), M('#c8d2dc', { metalness: 1, roughness: .05 }), .04 - .0018, .45, -.603); mg.rotation.copy(mi.rotation); add(d, B(.012, .12, .012), dk, .04, .54, -.62);
      [-.45, -.31].forEach(x => { add(d, new THREE.CircleGeometry(.055, 28), glowMat('#0c1016', 1), x, -.475, -.70).rotation.x = -.35; const r = add(d, new THREE.RingGeometry(.044, .050, 28), glowMat('#ffd0a0', night ? 1.6 : .8), x, -.4745, -.698); r.rotation.x = -.35; const n = add(d, B(.004, .040, .001), glowMat('#ff5030', night ? 3 : 1.4), x + .012, -.462, -.696); n.rotation.set(-.35, 0, -.7); }); add(d, B(.26, .13, .012), glowMat('#14202c', night ? .7 : .4), .16, -.55, -.62).rotation.x = -.3; d.traverse(o => { if (o.isMesh) o.castShadow = false; }); return d;
    }

    /* Which files a place needs before it can be built */
    const N = (sets, models, far) => ({ sets, models, files: far ? [['trees_far.webp', true, false]] : [] });
    const ROCKS = ['namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_boulder_05'], TREES = ['tree_big', 'tree_small'], FIRS = ['tree_fir_a', 'tree_fir_b'];
    const NEED = {
      field: N(['grass', 'path', 'rock'], [...TREES, 'namaqualand_boulder_03', 'shrub_01', 'dandelion_01'], 1), park: N(['grass', 'paving', 'rock'], [...TREES, 'painted_wooden_bench', 'street_lamp_01', 'shrub_02', 'shrub_04'], 1),
      garden: N(['grass', 'stonetile', 'mossrock'], [...TREES, 'shrub_01', 'shrub_03', 'periwinkle_plant', 'flower_gazania', 'rock_moss_set_01', 'painted_wooden_bench'], 1),
      forest: N(['forest', 'needles', 'mossrock'], [...TREES, ...FIRS, 'fern_02', 'rock_moss_set_01', 'rock_moss_set_02', 'tree_stump_01', 'dead_tree_trunk_02', 'shrub_04', 'namaqualand_boulder_05'], 1),
      river: N(['grass', 'path', 'rock'], [...TREES, 'namaqualand_boulder_02', 'namaqualand_boulder_05', 'shrub_03', 'fern_02'], 1), lake: N(['grass', 'path', 'rock', 'oldfloor', 'darkwood'], [...TREES, 'namaqualand_boulder_02', 'namaqualand_boulder_05', 'shrub_03', 'fern_02'], 1),
      beach: N(['sand', 'sanddamp', 'cliff'], ['namaqualand_boulder_02', 'namaqualand_boulder_03', 'namaqualand_cliff_02'], 1), sea: N(['oak', 'darkwood'], ['mountainside']),
      mountain: N(['grass', 'scree', 'rock'], [...FIRS, ...ROCKS, 'shrub_03'], 1), cliff: N(['grass', 'scree', 'cliff'], ['tree_small', ...ROCKS, 'shrub_03', 'namaqualand_cliff_02', 'mountainside'], 1),
      snow: N(['snow', 'rock'], [...FIRS, 'namaqualand_boulder_02', 'namaqualand_boulder_05'], 1), desert: N(['sand', 'cliff'], ['namaqualand_boulder_03', 'namaqualand_boulder_05', 'shrub_03']),
      sky: N([], []), space: N(['moon', 'cliff'], ['namaqualand_boulder_02', 'namaqualand_boulder_03']), void: N(['darkwood', 'oak'], []), underwater: N(['sand', 'sanddamp', 'mossrock'], ['rock_moss_set_01', 'rock_moss_set_02', 'namaqualand_boulder_02', 'fern_02', 'shrub_04']),
      town: N(['cobble', 'granite', 'stonetile', 'plaster', 'plasterold', 'brick', 'brick2', 'blocks', 'roof', 'roofgrey', 'churchwall', 'rock'], ['street_lamp_01', 'potted_plant_01', 'potted_plant_02', 'painted_wooden_bench', 'wall_clock'], 1),
      city: N(['asphalt', 'granite', 'paving', 'concrete', 'brick', 'brick2', 'blocks', 'plasterold', 'darkwood'], ['street_lamp_01', '~car_1', 'covered_car', 'metal_trash_can', 'fire_hydrant', 'tree_small']),
      road: N(['asphalt', 'grass', 'scree', 'rock', 'darkwood'], [...TREES, 'shrub_01', 'namaqualand_boulder_03'], 1), bridge: N(['asphalt', 'concrete', 'rock'], ['street_lamp_01'], 1)
    };
    NEED.street = NEED.city; NEED.car = NEED.road;
    return {
      needs: b => NEED[b.place] || NEED.field,
      build(b, g, len) { const P = P0(); (OUT[b.place] || TOWN[b.place] || OUT.field)(b, g, len, P); (P.keep || []).concat([P.bed, P.stove, P.mirror, P.clock, P.endDoor, P.deck, P.dash]).forEach(o => { if (o) o.userData.keep = 1; }); A.batch(g); return P; }
    };
  };
})();
