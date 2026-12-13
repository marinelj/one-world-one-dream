/* Cliff dream: a playable sample made from the HappyWan clip of the "cliff-wave" dream
   (storyboard: dreamclip/storyboards/cliff-wave.json; clip: project files dreamclip/cliff-wave.mp4).
   Same dream, same order and, as far as possible, the same atmosphere as the clip, but you are inside it:
     1. the edge of a cliff (hold Space to walk to the edge)   2. the ground gives way
     3. a very long fall along the cliff wall                  4. a wave taller than any building; the people on the beach just watch
     5. the body jerks; you wake up with your heart racing.
   It is a custom scene for the dream walk engine (js/walk.js: DreamWalk.scenes), so it keeps the engine's renderer,
   HDR grading, one-button input, captions and sound, and it reuses Antigravity's models (grass clumps, bushes, houses,
   street lamps, benches, car, bed, door), the water-foam flipbook and the engine's people.
   Colours, light and fog were measured from the clip's frames; the sound is the clip's own soundtrack (js/cliff-audio.js). */
(function () {
  'use strict';
  const DW = window.DreamWalk; if (!DW || !DW.scenes) return;

  /* ---------- small noise kit ---------- */
  const hs = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  function vn(x, y, per) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const w = j => per ? ((j % per) + per) % per : j;
    const a = hs(ix, w(iy)), b = hs(ix + 1, w(iy)), c = hs(ix, w(iy + 1)), d = hs(ix + 1, w(iy + 1));
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm(x, y, o) { let v = 0, a = .5; for (let i = 0; i < (o || 4); i++) { v += a * vn(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= .5; } return v / (1 - Math.pow(.5, o || 4)); }
  // periodic in y (period per lattice cells at the first octave), for the endless fall
  function pfbm(x, y, per, o) { let v = 0, a = .5, f = 1; for (let i = 0; i < (o || 4); i++) { v += a * vn(x * f + i * 7.3, y * f, per * f); f *= 2; a *= .5; } return v / (1 - Math.pow(.5, o || 4)); }

  /* ---------- the dream's own words, in order ---------- */
  const CAPS = ['I was standing at the edge of a cliff', 'and the ground just gave way.', 'I fell for a very long time.',
    'Then, a huge wave rose from the sea, taller than any building,', 'and everyone on the beach just watched.',
    'My whole body jerked and I woke up.', 'I woke up with my heart racing.'];
  const WAKE = 'I woke up with my heart racing. This is the 35th time I have had this dream.';
  // where each caption starts on the progress line (d), and which clip shot each moment is
  const CAP_AT = [0, 12.4, 15.2, 24.3, 36, 44.1, 46.4];
  const SHOT_OF = { A: 0, G: 1, F: 2, B: 3, R: 4 };

  /* ---------- the clip's look, per place (colours sampled from its frames, then tuned in the engine) ---------- */
  const LOOKS = {
    cliff: { skyTop: '#55656c', skyBot: '#8a9ba1', cloud: '#8a9aa0', cdark: .55, fog: '#8494a0', dens: .00026, hemiSky: '#aebcc2', hemiGnd: '#2e3631', hemi: 1.35, sun: .34, sunCol: '#d4dadc', sat: .7, con: 1.04, vig: .46, grain: .05, tint: [.94, 1.0, 1.02], expo: 1.0, bloom: .07, near: .1, far: 4200 },
    fall: { skyTop: '#55666c', skyBot: '#7f9095', cloud: '#7a8a8f', cdark: .4, fog: '#6d7d82', dens: .0018, hemiSky: '#a9bac0', hemiGnd: '#2a322f', hemi: 1.7, sun: .3, sunCol: '#d0d6d8', sat: .62, con: 1.06, vig: .6, grain: .06, tint: [.94, 1.0, 1.02], expo: .95, bloom: .06, near: .1, far: 2500 },
    beach: { skyTop: '#2e3d44', skyBot: '#5b6c73', cloud: '#647780', cdark: .65, fog: '#66787e', dens: .00095, hemiSky: '#a2b2b8', hemiGnd: '#2a302e', hemi: 1.2, sun: .3, sunCol: '#cfd6d8', sat: .66, con: 1.06, vig: .5, grain: .055, tint: [.94, 1.0, 1.02], expo: .98, bloom: .07, near: .1, far: 3500 },
    room: { skyTop: '#101515', skyBot: '#101515', cloud: '#101515', fog: '#0e1312', dens: .02, hemiSky: '#5a6a6c', hemiGnd: '#121514', hemi: .1, sun: 0, sunCol: '#000000', sat: .55, con: 1.0, vig: .75, grain: .08, tint: [.92, 1.0, 1.0], expo: .62, bloom: .05, near: .05, far: 60 }
  };
  const CLIP_TONE = .78;

  /* ---------- sound: the clip's soundtrack, cut into its five moments and looped with crossfades ---------- */
  const SND = { ctx: null, out: null, buf: null, layers: {}, shots: [] };
  function sndReady(K) {
    const S = K.S; if (!S.ctx) return false;
    if (SND.ctx !== S.ctx) {
      SND.ctx = S.ctx; SND.buf = null; SND.layers = {}; SND.shots = []; SND.out = S.ctx.createGain(); SND.out.gain.value = 0; SND.out.connect(S.master);
      if (window.CLIFF_AUDIO) { try { const bin = atob(window.CLIFF_AUDIO), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); S.ctx.decodeAudioData(u8.buffer, b => { SND.buf = b; }, () => {}); } catch (e) { } }
    }
    return !!SND.buf;
  }
  function sndLayer(name, a, b, vol) {
    const c = SND.ctx; let L = SND.layers[name];
    if (!L) { const g = c.createGain(); g.gain.value = 0; g.connect(SND.out); L = SND.layers[name] = { g, a, b, next: 0, srcs: [] }; }
    const now = c.currentTime, len = L.b - L.a, xf = Math.min(.9, len * .3);
    L.g.gain.setTargetAtTime(vol, now, .3);
    if (vol < .002) { if (L.g.gain.value < .003) L.next = 0; return; }
    if (!L.next || L.next < now) L.next = now + .03;
    while (L.next < now + .7) {
      const s = c.createBufferSource(), e = c.createGain(), t0 = L.next; s.buffer = SND.buf; s.connect(e); e.connect(L.g);
      e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(1, t0 + xf); e.gain.setValueAtTime(1, t0 + len - xf); e.gain.linearRampToValueAtTime(0, t0 + len);
      s.start(t0, L.a, len); L.srcs.push(s); s.onended = () => { L.srcs = L.srcs.filter(x => x !== s); };
      L.next = t0 + len - xf;
    }
  }
  function sndShot(a, b, vol) {
    if (!SND.buf) return; const c = SND.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = SND.buf; g.gain.value = vol || 1; s.connect(g); g.connect(SND.out);
    s.start(c.currentTime + .01, a, b - a); SND.shots.push(s); s.onended = () => { SND.shots = SND.shots.filter(x => x !== s); };
  }
  function sndCut() { // the crash of water cut off into silence
    if (!SND.ctx) return; const now = SND.ctx.currentTime;
    Object.values(SND.layers).forEach(L => { L.srcs.forEach(s => { try { s.stop(now + .02); } catch (e) { } }); L.srcs = []; L.next = 0; L.g.gain.cancelScheduledValues(now); L.g.gain.setValueAtTime(0, now); });
    SND.shots.forEach(s => { try { s.stop(now + .02); } catch (e) { } }); SND.shots = [];
  }

  let foamTex = null, foamWait = null;

  DW.scenes['cliff-wave'] = function build(K, spec) {
    const { THREE, add, rnd, lerp, clamp, smooth, fx } = K;
    const C = h => new THREE.Color(h), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    const LOW = K.LOWEND, Q = LOW ? .45 : 1;
    const root = new THREE.Group();
    const cliffG = new THREE.Group(), fallG = new THREE.Group(), beachG = new THREE.Group(), roomG = new THREE.Group();
    fallG.position.set(6000, 0, 0); beachG.position.set(-6000, 0, 0); roomG.position.set(0, 0, 9000);
    root.add(cliffG, fallG, beachG, roomG);
    const anims = [], seaNormals = [];
    const tile = (t, rx, ry) => { const c = t.clone(); c.needsUpdate = true; c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(rx, ry); return c; };
    const Mat = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .9, envMapIntensity: .35 }, o || {}));

    /* ---------- textures drawn here ---------- */
    const rockTex = K.tex(512, 512, (g, w) => {
      g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 2600; i++) { const v = 110 + Math.random() * 145 | 0; g.fillStyle = `rgba(${v},${v},${v},${rnd(.08, .3)})`; const r = rnd(1, 7); g.fillRect(rnd(0, w), rnd(0, w), r, r * rnd(.6, 2.6)); }
      g.strokeStyle = 'rgba(30,30,30,.5)'; for (let i = 0; i < 46; i++) { g.lineWidth = rnd(.6, 2.2); g.beginPath(); let x = rnd(0, w), y = rnd(0, w); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rnd(-9, 9); y += rnd(10, 42); g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${150 + rnd(0, 40) | 0},${165 + rnd(0, 40) | 0},145,${rnd(.08, .2)})`; g.beginPath(); g.arc(rnd(0, w), rnd(0, w), rnd(3, 16), 0, 7); g.fill(); }
    }, [1, 1]);
    // rock that streams past: long vertical streaks (reads as motion blur at falling speed); tiles vertically
    const streakTex = K.tex(256, 1024, (g, w, h) => {
      g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) { const v = 70 + Math.random() * 170 | 0, x = rnd(0, w), y = rnd(0, h), l = rnd(30, 400), lw = rnd(.6, 4); g.fillStyle = `rgba(${v},${v},${v},${rnd(.08, .35)})`; g.fillRect(x, y, lw, l); if (y + l > h) g.fillRect(x, y - h, lw, l); }
      for (let i = 0; i < 70; i++) { const x = rnd(0, w), y = rnd(0, h), l = rnd(60, 260); g.fillStyle = `rgba(150,170,140,${rnd(.05, .14)})`; g.fillRect(x, y, rnd(6, 20), l); if (y + l > h) g.fillRect(x, y - h, 10, l); }
    }, [1, 1]);
    const grassTex = K.tex(512, 512, (g, w) => {
      g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 5200; i++) { const v = 90 + Math.random() * 165 | 0, x = rnd(0, w), y = rnd(0, w), l = rnd(4, 16); g.strokeStyle = `rgba(${v},${v + 8},${v - 10},${rnd(.25, .6)})`; g.lineWidth = rnd(.8, 2); g.beginPath(); g.moveTo(x, y); g.lineTo(x - l * .5, y - l); g.stroke(); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(40,34,28,${rnd(.15, .4)})`; g.beginPath(); g.ellipse(rnd(0, w), rnd(0, w), rnd(6, 30), rnd(4, 18), rnd(0, 3), 0, 7); g.fill(); }
    }, [1, 1]);
    const seaTex = K.tex(512, 512, (g, w) => {
      g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, w);
      // long, low-contrast wind lanes (stretched along the swell), then thin broken whitecap lines
      for (let i = 0; i < 140; i++) { const x = rnd(0, w), y = rnd(0, w), rx = rnd(40, 160), ry = rx * rnd(.08, .2), v = Math.random() < .5 ? 120 : 175, a = rnd(.05, .12);
        [[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]].forEach(([ox, oy]) => { g.save(); g.translate(x + ox, y + oy); g.scale(1, ry / rx); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, `rgba(${v},${v},${v},${a})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(-rx, -rx, rx * 2, rx * 2); g.restore(); }); }
      for (let i = 0; i < 220; i++) { let x = rnd(0, w), y = rnd(0, w); g.strokeStyle = `rgba(235,240,240,${rnd(.12, .45)})`; g.lineWidth = rnd(.5, 1.8); g.beginPath(); g.moveTo(x, y); const l = rnd(8, 50); for (let k = 0; k < 5; k++) { x += l / 5; y += rnd(-1.5, 1.5); g.lineTo(x, y); } g.stroke(); }
    }, [1, 1]);
    const bubbleTex = K.tex(512, 512, (g, w) => {
      g.clearRect(0, 0, w, w);
      for (let i = 0; i < 900; i++) { const x = rnd(0, w), y = rnd(0, w), r = rnd(2, 22) * (Math.random() < .1 ? 2.5 : 1), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(245,248,248,${rnd(.3, .8)})`); gr.addColorStop(.7, `rgba(245,248,248,${rnd(.1, .4)})`); gr.addColorStop(1, 'rgba(245,248,248,0)'); g.fillStyle = gr; [[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]].forEach(([ox, oy]) => g.fillRect(x - r + ox, y - r + oy, r * 2, r * 2)); }
      g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${rnd(.3, .9)})`; g.beginPath(); g.arc(rnd(0, w), rnd(0, w), rnd(1.5, 7), 0, 7); g.fill(); }
    }, [1, 1]);
    const facadeTex = K.tex(256, 512, (g, w, h) => { g.fillStyle = '#9a9c98'; g.fillRect(0, 0, w, h); for (let y = 12; y < h; y += 32) for (let x = 10; x < w; x += 30) { const lit = Math.random() < .12; g.fillStyle = lit ? '#c8b48a' : `rgb(${40 + rnd(0, 25) | 0},${48 + rnd(0, 25) | 0},${52 + rnd(0, 25) | 0})`; g.fillRect(x, y, 18, 20); } for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(40,40,36,${rnd(.04, .12)})`; g.fillRect(rnd(0, w), rnd(0, h), rnd(2, 6), rnd(30, 140)); } });
    const capTex = K.tex(128, 64, (g) => { for (let i = 0; i < 26; i++) { const x = rnd(20, 108), y = rnd(22, 42), r = rnd(6, 16), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 64); } });
    const crackLineTex = K.tex(1024, 64, (g) => { g.strokeStyle = 'rgba(0,0,0,.95)'; g.lineCap = 'round'; let y = 32; g.lineWidth = 5; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 1024; x += 16) { y = clamp(y + rnd(-7, 7), 14, 50); g.lineTo(x, y); if (Math.random() < .25) { g.moveTo(x, y); g.lineTo(x + rnd(-10, 20), y + rnd(-14, 14)); g.moveTo(x, y); } } g.stroke(); });
    const footTex = K.tex(512, 1024, (g, w, h) => {
      const print = (x, y, a, s) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(0,0,0,.38)'; g.beginPath(); g.ellipse(0, 0, 4.2 * s, 9 * s, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(0, 12 * s, 3.4 * s, 4 * s, 0, 0, 7); g.fill(); g.restore(); };
      for (let k = 0; k < 7; k++) { let x = rnd(40, w - 40), a = rnd(-.25, .25); for (let y = h + 10, i = 0; y > -10; y -= rnd(22, 28), i++) { a += rnd(-.05, .05); x += Math.sin(a) * 25; print(x + (i % 2 ? 7 : -7), y, a, rnd(.9, 1.1)); } }
    });
    const waveFoamTex = K.tex(1024, 1024, (g, w) => {
      g.clearRect(0, 0, w, w); g.lineCap = 'round';
      // streaks dragged up the face (water draining off the wall), denser in loose bands
      const band = x => .35 + .65 * Math.pow(.5 + .5 * Math.sin(x / w * Math.PI * 6 + Math.sin(x / w * 17) * 1.3), 2);
      for (let i = 0; i < 230; i++) { let x = rnd(0, w), y = rnd(0, w); if (Math.random() > band(x) * band(y * 1.7)) continue; const len = rnd(60, 380), a = rnd(.1, .42);
        g.strokeStyle = `rgba(232,240,240,${a})`; g.lineWidth = rnd(2, 11); g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 10; k++) { x += rnd(-14, 14); y -= len / 10; g.lineTo(x, y); } g.stroke(); }
      // lace: short wiggly threads joining into a net
      for (let i = 0; i < 200; i++) { let x = rnd(0, w), y = rnd(0, w); if (Math.random() > band(x) * band(y * 1.7)) continue; g.strokeStyle = `rgba(236,242,242,${rnd(.1, .35)})`; g.lineWidth = rnd(1.5, 5); g.beginPath(); g.moveTo(x, y); let a = rnd(0, 7); for (let k = 0; k < 6; k++) { a += rnd(-1, 1); x += Math.cos(a) * 22; y += Math.sin(a) * 12; g.lineTo(x, y); } g.stroke(); }
    }, [1, 1]);

    /* ---------- water ---------- */
    function seaMat(col, rep, o) { const n = tile(K.waterN, rep, rep); seaNormals.push(n); return Mat(col, Object.assign({ roughness: .56, metalness: .03, map: tile(seaTex, rep / 7, rep / 7), normalMap: n, normalScale: new THREE.Vector2(.26, .26), envMapIntensity: .5 }, o || {})); }
    function sea(g, y, col, rep) { const m = add(g, new THREE.PlaneGeometry(9000, 9000), seaMat(col, rep || 220), 0, y, 0); m.rotation.x = -Math.PI / 2; return m; }
    // white water hugging the foot of a cliff: a band of bubbly foam that surges in and out
    function surf(g, cst, s0, s1, y, width) {
      const n = Math.ceil((s1 - s0) / 3), pos = [], col = [], uv = [], idx = [];
      for (let i = 0; i <= n; i++) { const s = lerp(s0, s1, i / n), f = cst.foot(s), wd = width * (.55 + fbm(s * .02, 1.7, 3) * .9); [-3, wd * .35, wd].forEach((d, j) => { pos.push(f.x + f.o.x * d, y + j * .01, f.z + f.o.z * d); col.push(1, 1, 1, j === 0 ? .95 : j === 1 ? .75 : 0); uv.push(s / 40, d / 40); }); }
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
      const bt = tile(bubbleTex, 1, 1), m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: bt, vertexColors: true, transparent: true, depthWrite: false, color: C('#c9d2d2'), side: THREE.DoubleSide })); m.renderOrder = 2; g.add(m);
      anims.push(t => { bt.offset.set(t * .004, Math.sin(t * .5) * .03); m.material.opacity = .78 + .2 * Math.sin(t * .5 + 1); });
      return m;
    }
    // the water-foam flipbook from Antigravity's T5 effects (loaded once, swapped in when it arrives)
    const foamMats = [];
    function foamMat(col, op) { const m = new THREE.MeshBasicMaterial({ color: C(col || '#b4bebe'), map: foamTex ? K.flip('water_foam', Math.random()).t : null, alphaMap: null, transparent: true, opacity: op == null ? .85 : op, depthWrite: false }); if (!foamTex) { m.map = K.T.cloud; } foamMats.push(m); return m; }
    if (!foamTex && !foamWait) foamWait = new Promise(res => new THREE.TextureLoader().load(K.fxBase + 'water_foam_8x8_1k.png', t => { t.repeat.set(1 / 8, 1 / 8); t.anisotropy = 4; K.FX.water_foam = t; K.FXINFO.water_foam = { fps: 16 }; foamTex = t; res(t); }, undefined, () => res(null)));
    if (!foamTex && foamWait) foamWait.then(t => { if (!t) return; foamMats.forEach(m => { m.map = K.flip('water_foam', Math.random()).t; m.needsUpdate = true; }); });
    function whitecaps(g, n, area, y, sz) {
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: capTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: C('#e8eeee') }), n);
      const caps = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
      for (let i = 0; i < n; i++) { const x = rnd(area[0], area[1]), z = rnd(area[2], area[3]), s = rnd(sz[0], sz[1]); e.set(0, rnd(-.4, .4) + .3, 0); q.setFromEuler(e); m4.compose(V3(x, y, z), q, V3(s, 1, s * .35)); im.setMatrixAt(i, m4); caps.push({ ph: rnd(0, 6.3), sp: rnd(.25, .6) }); im.setColorAt(i, c.setScalar(0)); }
      im.frustumCulled = false; g.add(im);
      anims.push(t => { caps.forEach((k, i) => { const v = Math.max(0, Math.sin(t * k.sp + k.ph)); im.setColorAt(i, c.setScalar(.25 + v * v * 1.1)); }); im.instanceColor.needsUpdate = true; });
      return im;
    }
    function mist(g, n, box, col, op, size) {
      const list = [];
      for (let i = 0; i < n; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: K.T.cloud, color: C(col), transparent: true, opacity: op * rnd(.6, 1), depthWrite: false })); const s = rnd(size[0], size[1]); sp.scale.set(s, s * rnd(.35, .55), 1); sp.position.set(rnd(box[0], box[1]), rnd(box[2], box[3]), rnd(box[4], box[5])); sp.userData = { x0: sp.position.x, v: rnd(1.5, 5), span: box[1] - box[0] }; g.add(sp); list.push(sp); }
      anims.push((t, dt) => list.forEach(sp => { sp.position.x -= sp.userData.v * dt; if (sp.position.x < box[0]) sp.position.x += sp.userData.span; }));
      return list;
    }

    /* ---------- coastline: grassy land on one side of a curve, a basalt wall from its edge down to the sea ---------- */
    const GR = { grass: C('#2f3d26'), dry: C('#4d5436'), soil: C('#26231e') }, RK = { base: C('#262d2c'), lichen: C('#56605b'), moss: C('#2c3a22'), wet: C('#0d1111') };
    function orient(geo, want) { const p = geo.attributes.position, ix = geo.index.array, a = V3().fromBufferAttribute(p, ix[0]), b = V3().fromBufferAttribute(p, ix[1]), c = V3().fromBufferAttribute(p, ix[2]); const n = b.sub(a).cross(c.sub(a)); if (n.dot(want) < 0) { for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } geo.index.needsUpdate = true; } }
    function gridGeo(pos, col, uv, ni, nj, want) {
      const g = new THREE.BufferGeometry(), idx = []; g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) { const a = i * nj + j, b = a + nj; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      g.setIndex(idx); if (want) orient(g, want); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
    }
    function coast(parent, pts, o) {
      const g = new THREE.Group(); parent.add(g);
      const curve = new THREE.CatmullRomCurve3(pts.map(p => V3(p[0], 0, p[1])), false, 'centripetal'), Lc = curve.getLength();
      let s0 = 0, best = 1e18; for (let k = 0; k <= 3000; k++) { const p = curve.getPointAt(k / 3000), dd = (p.x - o.focus[0]) ** 2 + (p.z - o.focus[1]) ** 2; if (dd < best) { best = dd; s0 = k / 3000 * Lc; } }
      const ds = s => o.fine * (1 + Math.max(0, Math.abs(s - s0) - o.near) * o.grow);
      const ss = []; for (let s = s0; s > 0; s -= ds(s)) ss.unshift(s); ss.unshift(0); for (let s = s0 + ds(s0); s < Lc; s += ds(s)) ss.push(s); ss.push(Lc);
      const t0 = curve.getTangentAt(s0 / Lc), side = Math.sign(t0.z * (o.land[0] - o.focus[0]) - t0.x * (o.land[1] - o.focus[1])) || 1;
      const N = ss.length, P = [], Mv = [];
      ss.forEach(s => { const u = s / Lc, p = curve.getPointAt(u), t = curve.getTangentAt(u), m = V3(t.z, 0, -t.x).multiplyScalar(side).normalize(); p.addScaledVector(m, o.jag * ((fbm(s * .045, 3.1, 3) - .5) * 2 + (fbm(s * .21, 8.7, 2) - .5) * .5)); P.push(p); Mv.push(m); });
      const hTop = (x, z, u) => o.base + o.hill * (fbm(x * .02 + 3, z * .02 + 7, 3) - .5) + .35 * (fbm(x * .15, z * .15, 2) - .5) + Math.min(u, 220) * o.rise - o.lip * (1 - smooth(0, 1.4, u));
      const cc = new THREE.Color();
      // land
      const us = o.us, NU = us.length, tp = new Float32Array(N * NU * 3), tc = new Float32Array(N * NU * 3), tu = new Float32Array(N * NU * 2);
      for (let i = 0; i < N; i++) for (let j = 0; j < NU; j++) {
        const k = i * NU + j, u = us[j], x = P[i].x + Mv[i].x * u, z = P[i].z + Mv[i].z * u;
        tp[k * 3] = x; tp[k * 3 + 1] = hTop(x, z, u); tp[k * 3 + 2] = z;
        const n = fbm(x * .07, z * .07, 3), m = fbm(x * .5 + 9, z * .5, 2);
        cc.copy(GR.grass).lerp(GR.dry, smooth(.45, .78, n) * .55);
        cc.lerp(GR.soil, clamp(smooth(.6, .72, fbm(x * .11 + 4, z * .11 - 2, 3)) * (u < 40 ? 1 : .4) + (1 - smooth(.1, 1.1, u)) * .8, 0, 1)).multiplyScalar(.82 + m * .32);
        tc.set([cc.r, cc.g, cc.b], k * 3); tu[k * 2] = x / 2.2; tu[k * 2 + 1] = z / 2.2;
      }
      const land = new THREE.Mesh(gridGeo(tp, tc, tu, N, NU, V3(0, 1, 0)), Mat('#ffffff', { vertexColors: true, map: tile(grassTex, 1, 1), roughness: 1, envMapIntensity: .2 }));
      land.receiveShadow = true; g.add(land);
      // basalt wall: columns, ledges and big bulges, a little lean toward the foot, wet and dark at the sea
      const colDisp = (s, y) => { const cs = s / 1.7, ci = Math.floor(cs), f = cs - ci; let d = (Math.abs(f - .5) - .25) * .9 * (.5 + hs(ci, 3)) + (hs(ci, 7) - .5) * .9; d += (hs(Math.floor((y + 400) / 8.5), Math.floor(s / 11)) - .5) * 2.4; d += (fbm(s * .012, y * .018, 3) - .5) * 10; return d; };
      const R = o.rows, wp = new Float32Array(N * R * 3), wc = new Float32Array(N * R * 3), wu = new Float32Array(N * R * 2);
      const dispAt = (s, top, y, sp) => { const dep = top - y; return (sp > 2.5 ? (fbm(s * .012, y * .018, 3) - .5) * 10 : colDisp(s, y)) * smooth(0, 4, dep) - smooth(0, 1, dep) * (1 - smooth(1.5, 4, dep)) * .6 + dep * o.lean; };
      for (let i = 0; i < N; i++) { const s = ss[i], top = hTop(P[i].x, P[i].z, 0); for (let r = 0; r < R; r++) {
        const k = i * R + r, y = lerp(top, o.bottom, Math.pow(r / (R - 1), o.vpow || 1)), dep = top - y, dd = dispAt(s, top, y, ss[Math.min(N - 1, i + 1)] - ss[Math.max(0, i - 1)]);
        wp[k * 3] = P[i].x - Mv[i].x * dd; wp[k * 3 + 1] = y; wp[k * 3 + 2] = P[i].z - Mv[i].z * dd;
        const n1 = fbm(s * .25, y * .12, 3), n2 = fbm(s * .06 + 5, y * .04, 3);
        cc.copy(RK.base).multiplyScalar(.72 + n1 * .55); cc.lerp(RK.lichen, smooth(.56, .8, n2) * .5);
        cc.lerp(RK.moss, clamp((1 - smooth(0, 5, dep)) * .65 + smooth(.64, .72, fbm(s * .2, y * .6 + 3, 2)) * .3, 0, 1)); cc.lerp(RK.wet, smooth(o.sea + 8, o.sea + 1, y) * .85);
        wc.set([cc.r, cc.g, cc.b], k * 3); wu[k * 2] = s / 5; wu[k * 2 + 1] = y / 5;
      } }
      const ow = Mv[Math.min(N - 1, ss.indexOf(s0) + 1)].clone().negate();
      const wall = new THREE.Mesh(gridGeo(wp, wc, wu, N, R, ow), Mat('#ffffff', { vertexColors: true, flatShading: true, map: tile(rockTex, 1, 1), roughness: .95, envMapIntensity: .22 }));
      wall.receiveShadow = true; g.add(wall);
      const i0 = Math.max(0, ss.findIndex(s => s >= s0));
      function idxAt(s) { let lo = 0, hi = N - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ss[m] <= s) lo = m; else hi = m; } return lo; }
      function at(s, u) { const i = idxAt(s), f = clamp((s - ss[i]) / Math.max(1e-6, ss[i + 1] - ss[i]), 0, 1), p = P[i].clone().lerp(P[i + 1], f), m = Mv[i].clone().lerp(Mv[i + 1], f).normalize(); const x = p.x + m.x * u, z = p.z + m.z * u; return { x, z, y: hTop(x, z, u), m, p }; }
      function uAt(x, z) { let bi = i0, bd = 1e18; for (let i = Math.max(0, i0 - 260); i < Math.min(N, i0 + 260); i++) { const dd = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (dd < bd) { bd = dd; bi = i; } } return { u: (x - P[bi].x) * Mv[bi].x + (z - P[bi].z) * Mv[bi].z, i: bi, s: ss[bi] }; }
      function foot(s) { const i = idxAt(s), top = hTop(P[i].x, P[i].z, 0), dd = dispAt(s, top, o.sea, ss[Math.min(N - 1, i + 1)] - ss[Math.max(0, i - 1)]); return { x: P[i].x - Mv[i].x * dd, z: P[i].z - Mv[i].z * dd, o: Mv[i].clone().negate() }; }
      return { g, s0, Lc, ss, P, Mv, hTop, at, uAt, foot, height: (x, z) => hTop(x, z, uAt(x, z).u), land, wall };
    }

    /* ---------- grass that the sea wind flattens in waves (Antigravity's grass_clump + the engine's blade tufts) ---------- */
    const windU = { uTime: { value: 0 }, uStr: { value: 1 } };
    function windify(mat, weight, str, key) {
      mat.onBeforeCompile = sh => {
        sh.uniforms.uTime = windU.uTime; sh.uniforms.uStr = windU.uStr;
        sh.vertexShader = 'uniform float uTime, uStr;\n' + (/color/.test(weight) ? '#ifndef USE_COLOR\nattribute vec3 color;\n#endif\n' : '') + sh.vertexShader.replace('#include <project_vertex>', `
          vec4 mvPosition = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition; vec3 wp = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
          #else
          vec3 wp = vec3(0.);
          #endif
          float w = ${weight};
          float gust = .5 + .5 * sin(dot(wp.xz, vec2(.11, .045)) - uTime * 1.9) * sin(dot(wp.xz, vec2(.027, -.05)) - uTime * .63);
          float flut = sin(uTime * 8.3 + wp.x * 1.7 + wp.z * 1.1 + position.y * 4.) * .16;
          float push = uStr * ${str.toFixed(3)} * (.5 + gust + flut) * w;
          mvPosition.x -= push; mvPosition.z += push * .3; mvPosition.y -= push * push * .7;
          mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`);
      };
      mat.customProgramCacheKey = () => 'cliffwind-' + key;
      return mat;
    }
    const clumpSrc = K.MODELS.grass_clump && K.MODELS.grass_clump[0];
    const clumpMat = clumpSrc ? windify(clumpSrc.mat.clone(), 'color.r', .34, 'clump') : null;
    if (clumpMat) { clumpMat.vertexColors = false; clumpMat.color = C('#9ea38a'); clumpMat.envMapIntensity = .25; clumpMat.side = THREE.DoubleSide; }
    const tuftMat = windify(Mat('#4c5a3a', { vertexColors: true, side: THREE.DoubleSide, roughness: .95, envMapIntensity: .2 }), 'position.y * position.y * 2.4', .34, 'tuft');
    function instances(g, geo, mat, list, o) {
      const im = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      list.forEach((t, i) => { e.set(t.rx || 0, t.ry || 0, t.rz || 0); q.setFromEuler(e); m4.compose(V3(t.x, t.y, t.z), q, V3(t.sx || t.s, t.sy || t.s, t.sz || t.s)); im.setMatrixAt(i, m4); });
      im.frustumCulled = false; im.receiveShadow = true; im.castShadow = !!(o && o.cast); g.add(im); return im;
    }

    /* =================== 1. THE CLIFF TOP =================== */
    const coastA = coast(cliffG, [[300, 170], [150, 74], [60, 22], [18, 4], [0, 0], [-16, -6], [-42, -25], [-85, -72], [-140, -160], [-200, -300], [-250, -540], [-285, -920], [-300, -1420], [-280, -2000], [-220, -2700]],
      { focus: [0, 0], land: [0, 20], fine: .6, near: 70, grow: .035, jag: 2.2, base: 0, hill: 1.6, rise: .02, lip: .45, lean: .07, rows: 104, bottom: -103, sea: -100, us: [0, .12, .35, .7, 1.2, 1.9, 2.8, 4, 5.5, 7.5, 10, 13.5, 18, 24, 32, 43, 57, 75, 100, 135, 180, 240] });
    sea(cliffG, -100, '#2a3d41', 240);
    const Z0 = 14; let zStop = Z0; for (let z = Z0; z > -6; z -= .05) { if (coastA.uAt(0, z).u <= 1.15) { zStop = z; break; } }
    const DSTOP = Z0 - zStop, STAND = 2.6;
    const stopInfo = coastA.uAt(0, zStop), sStop = stopInfo.s;
    { // grass, tussocks at the edge, bushes and stones
      const near = [], far = [], edge = [], tufts = [], bushes = [], stones = [];
      const pickS = (span, pw) => coastA.s0 + (Math.random() < .5 ? -1 : 1) * Math.pow(Math.random(), pw) * span;
      const keepPath = p => Math.abs(p.x) < .9 && p.z > zStop - .6 && p.z < Z0 + 2; // leave the walk itself lighter so the camera does not sit inside a clump
      for (let i = 0; i < 2600 * Q; i++) { const p = coastA.at(pickS(60, 1.2), .35 + Math.pow(Math.random(), 1.4) * 46); if (keepPath(p) && Math.random() < .6) continue; near.push({ x: p.x, y: p.y - .03, z: p.z, s: rnd(.75, 1.3), sy: rnd(.9, 1.7), ry: rnd(0, 6.3) }); }
      for (let i = 0; i < 900 * Q; i++) { const p = coastA.at(pickS(190, 1), rnd(2, 140)); far.push({ x: p.x, y: p.y - .03, z: p.z, s: rnd(1, 1.6), sy: rnd(.9, 1.5), ry: rnd(0, 6.3) }); }
      for (let i = 0; i < 360 * Q; i++) { const p = coastA.at(pickS(70, 1), rnd(.05, 1.3)); edge.push({ x: p.x, y: p.y - .05, z: p.z, s: rnd(.8, 1.2), sy: rnd(1.5, 2.4), ry: rnd(0, 6.3) }); }
      for (let i = 0; i < 6000 * Q; i++) { const p = coastA.at(pickS(45, 1.3), .1 + Math.pow(Math.random(), 1.3) * 30); tufts.push({ x: p.x, y: p.y - .02, z: p.z, s: rnd(.8, 1.5), sy: rnd(1, 1.9), ry: rnd(0, 6.3) }); }
      for (let i = 0; i < 26; i++) { const p = coastA.at(pickS(120, 1), rnd(9, 90)); bushes.push({ x: p.x, y: p.y - .1, z: p.z, s: rnd(.6, 1.1), sy: rnd(.6, .9), ry: rnd(0, 6.3) }); }
      for (let i = 0; i < 70; i++) { const p = coastA.at(pickS(90, 1), rnd(.3, 40)); const s = rnd(.2, 1); stones.push({ x: p.x, y: p.y - s * .4, z: p.z, s, sx: s * rnd(.8, 1.6), sy: s * rnd(.5, .9), rx: rnd(0, 3), ry: rnd(0, 6) }); }
      if (clumpSrc) { instances(cliffG, clumpSrc.geo, clumpMat, near); instances(cliffG, clumpSrc.geo, clumpMat, far); instances(cliffG, clumpSrc.geo, clumpMat, edge); }
      instances(cliffG, K.tuftGeo, tuftMat, tufts);
      const bush = K.MODELS.bush_1; if (bush) bush.forEach(pt => { const m = pt.mat.clone(); m.color = C('#56603f'); windify(m, 'color.r', .12, 'bush'); instances(cliffG, pt.geo, m, bushes, { cast: true }); });
      instances(cliffG, new THREE.DodecahedronGeometry(1, 1), Mat('#3a403d', { flatShading: true, roughness: 1, map: tile(rockTex, 1, 1) }), stones, { cast: true });
    }
    { // the sea below: surf against the foot of the cliff, black rocks, whitecaps, drifting sea mist
      const rocks = [];
      for (let i = 0; i < 70; i++) { const f = coastA.foot(coastA.s0 + rnd(-260, 320)), d = rnd(-1, 16) * (Math.random() < .3 ? 2.2 : 1), s = rnd(1.2, 6); rocks.push({ x: f.x + f.o.x * d, y: -100 + rnd(-1.5, .6) * s * .4, z: f.z + f.o.z * d, s, sx: s * rnd(.8, 1.8), sy: s * rnd(.6, 1.2), rx: rnd(0, 3), ry: rnd(0, 6) }); }
      instances(cliffG, new THREE.DodecahedronGeometry(1, 1), Mat('#121716', { flatShading: true, roughness: .55, map: tile(rockTex, 1, 1), envMapIntensity: .6 }), rocks);
      for (let i = 0; i < 110 * Q + 30; i++) { const f = coastA.foot(coastA.s0 + rnd(-300, 420)), d = rnd(0, 26) * Math.random(), s = rnd(7, 24); const m = add(cliffG, new THREE.PlaneGeometry(s, s), foamMat('#c2cbcb', rnd(.55, .95)), f.x + f.o.x * d, -99.9 + i * .0004, f.z + f.o.z * d); m.rotation.set(-Math.PI / 2, 0, rnd(0, 6.3)); m.userData.ph = rnd(0, 6); m.renderOrder = 2; }
      whitecaps(cliffG, LOW ? 260 : 600, [-900, 1100], -99.85, [7, 26]).position.z = -260;
      surf(cliffG, coastA, coastA.s0 - 320, coastA.s0 + 520, -99.8, 34);
      mist(cliffG, 22, [-500, 500, -96, -55, -700, -80], '#9aa8ac', .22, [60, 160]);
      mist(cliffG, 10, [-900, 900, -40, 30, -1600, -500], '#9aa8ac', .16, [200, 420]);
    }
    // the slab of turf and rock you stand on: it breaks off, tips forward and drops
    const slab = new THREE.Group(); cliffG.add(slab);
    { const a = coastA.at(sStop, 0), T = V3(-a.m.z, 0, a.m.x), O = a.m.clone().negate(); // local x = along the edge, local z = out to sea
      const T2 = V3().crossVectors(V3(0, 1, 0), O); slab.position.set(a.p.x, a.y - 2.2, a.p.z); slab.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(T2, V3(0, 1, 0), O)); slab.updateMatrixWorld(true);
      const NI = 16, NJ = 9, sp = new Float32Array(NI * NJ * 3), sc = new Float32Array(NI * NJ * 3), su = new Float32Array(NI * NJ * 2), cc = new THREE.Color(), v = V3();
      for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) { const p = coastA.at(sStop + lerp(-3.6, 3.6, i / (NI - 1)), lerp(0, 3.3, j / (NJ - 1))); v.set(p.x, p.y + .025, p.z); slab.worldToLocal(v); const k = i * NJ + j; sp.set([v.x, v.y, v.z], k * 3); cc.copy(GR.grass).lerp(GR.soil, (1 - smooth(.1, 1, lerp(0, 3.3, j / (NJ - 1)))) * .8 + rnd(0, .25)); sc.set([cc.r, cc.g, cc.b], k * 3); su.set([p.x / 3, p.z / 3], k * 2); }
      add(slab, gridGeo(sp, sc, su, NI, NJ, V3(0, 1, 0)), Mat('#ffffff', { vertexColors: true, map: tile(K.T.noise, 1, 1), roughness: 1 })).receiveShadow = true;
      const body = new THREE.BoxGeometry(7.4, 4.4, 3.5, 10, 6, 5), bp = body.attributes.position; for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i); bp.setXYZ(i, x + (hs(x * 3, y * 5) - .5) * .5, y + (y < 0 ? (hs(x * 2, z * 4) - .5) * 1.2 : 0), z + (hs(y * 3, x * 4) - .5) * .5); } body.computeVertexNormals();
      const bm = add(slab, body, Mat('#2a302e', { flatShading: true, map: tile(rockTex, 1, 1), roughness: .95 }), 0, 0, -1.55); bm.castShadow = true;
      const tl = []; for (let i = 0; i < 170 * Q; i++) { const p = coastA.at(sStop + rnd(-3.5, 3.5), rnd(.05, 3.2)); v.set(p.x, p.y, p.z); slab.worldToLocal(v); tl.push({ x: v.x, y: v.y, z: v.z, s: rnd(.8, 1.4), sy: rnd(1.1, 2), ry: rnd(0, 6.3) }); }
      instances(slab, K.tuftGeo, tuftMat, tl);
      if (clumpSrc) { const cl = []; for (let i = 0; i < 26; i++) { const p = coastA.at(sStop + rnd(-3.4, 3.4), rnd(.1, 3)); if (Math.abs(p.x) < .7 && Math.abs(p.z - zStop) < 1.2) continue; v.set(p.x, p.y, p.z); slab.worldToLocal(v); cl.push({ x: v.x, y: v.y, z: v.z, s: rnd(.8, 1.1), sy: rnd(1.2, 2), ry: rnd(0, 6.3) }); } instances(slab, clumpSrc.geo, clumpMat, cl); }
      // cracks: a star under your feet on the slab, and the rift that opens behind it
      const cm = new THREE.MeshBasicMaterial({ map: K.T.crack, color: 0x000000, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
      const camL = V3(0, a.y, zStop); slab.worldToLocal(camL); slab.userData.cam = camL;
      const star = add(slab, new THREE.PlaneGeometry(5, 5), cm, camL.x, camL.y + .04, camL.z - .6); star.rotation.x = -Math.PI / 2; slab.userData.star = star;
      const rift = add(cliffG, new THREE.PlaneGeometry(8.5, .6), new THREE.MeshBasicMaterial({ map: crackLineTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), 0, 0, 0);
      const b = coastA.at(sStop, 3.35); rift.position.set(b.x, b.y + .05, b.z); rift.rotation.set(-Math.PI / 2, 0, Math.atan2(-T2.z, T2.x)); slab.userData.rift = rift;
      const dustM = new THREE.SpriteMaterial({ map: K.T.cloud, color: C('#5b5850'), transparent: true, opacity: 0, depthWrite: false }); slab.userData.dust = [];
      for (let i = 0; i < 14; i++) { const d = new THREE.Sprite(dustM.clone()); d.position.set(b.x + T2.x * rnd(-4, 4), b.y + rnd(0, .5), b.z + T2.z * rnd(-4, 4)); d.scale.setScalar(.5); cliffG.add(d); slab.userData.dust.push(d); }
      slab.userData.pebbles = []; for (let i = 0; i < 20; i++) { const pm = add(cliffG, new THREE.DodecahedronGeometry(rnd(.05, .22), 0), Mat('#2e3331', { flatShading: true }), 0, 0, 0); pm.visible = false; slab.userData.pebbles.push({ m: pm, v: V3() }); }
      slab.userData.T = T2; slab.userData.O = O; slab.userData.home = slab.position.clone();
    }

    /* =================== 3. THE FALL: a chasm in the cliff, rock streaming up, the sea far below that never gets closer =================== */
    const PER = 80, fallWalls = [];
    function fallWall(xBase, dir) {
      const NZ = LOW ? 70 : 96, NY = LOW ? 220 : 320, z0 = -86, z1 = 46, y0 = -330, y1 = 110, pos = new Float32Array(NZ * NY * 3), col = new Float32Array(NZ * NY * 3), uv = new Float32Array(NZ * NY * 2), cc = new THREE.Color();
      for (let i = 0; i < NZ; i++) for (let j = 0; j < NY; j++) {
        const z = lerp(z0, z1, i / (NZ - 1)), y = lerp(y1, y0, j / (NY - 1)), yy = ((y % PER) + PER) % PER, k = i * NY + j;
        const cs = z / 1.9, ci = Math.floor(cs), f = cs - ci;
        let d = (pfbm(z * .045 + dir * 5, y / PER * 3, 3) - .5) * 9 + (Math.abs(f - .5) - .25) * .9 + (hs(ci, dir) - .5) * .8 + (hs(Math.floor(yy / 10), Math.floor(z / 9) + dir * 3) - .5) * 1.6;
        d += smooth(-40, -86, z) * 7; // the chasm opens toward the sea ahead
        pos.set([xBase + dir * d, y, z], k * 3);
        const n = pfbm(z * .2 + dir, y / PER * 12, 12, 2); cc.copy(RK.base).multiplyScalar(1.05 + n * .9).lerp(RK.moss, smooth(.6, .75, pfbm(z * .08, y / PER * 6, 6, 2)) * .4);
        col.set([cc.r, cc.g, cc.b], k * 3); uv.set([z / 11, y / PER], k * 2);
      }
      const m = new THREE.Mesh(gridGeo(pos, col, uv, NZ, NY, V3(dir, 0, 0)), Mat('#ffffff', { vertexColors: true, map: tile(streakTex, 1, 1), roughness: .95, envMapIntensity: .22 }));
      fallG.add(m); fallWalls.push(m); return m;
    }
    fallWall(-9.5, 1); fallWall(11.5, -1);
    sea(fallG, -300, '#3a5155', 160);
    { const rocks = []; for (let i = 0; i < 40; i++) { const s = rnd(3, 12); rocks.push({ x: rnd(-30, 30), y: -300 + rnd(-.5, .3) * s, z: rnd(-160, 10), s, sy: s * rnd(.6, 1.6), ry: rnd(0, 6) }); } instances(fallG, new THREE.DodecahedronGeometry(1, 1), Mat('#101413', { flatShading: true }), rocks);
      for (let i = 0; i < 46; i++) { const s = rnd(14, 40), m = add(fallG, new THREE.PlaneGeometry(s, s), foamMat('#c2cbcb', rnd(.5, .9)), rnd(-26, 26), -299.9 + i * .001, rnd(-170, 0)); m.rotation.set(-Math.PI / 2, 0, rnd(0, 6.3)); m.renderOrder = 2; }
      whitecaps(fallG, 260, [-600, 600], -299.85, [10, 30]).position.z = -500;
      for (let i = 0; i < 30; i++) { const s = rnd(20, 60), m = add(fallG, new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: bubbleTex, transparent: true, depthWrite: false, color: C('#c9d2d2') }), rnd(-24, 24), -299.8, rnd(-180, -10)); m.rotation.set(-Math.PI / 2, 0, rnd(0, 6.3)); m.renderOrder = 2; }
      mist(fallG, 18, [-40, 40, -290, -150, -200, 10], '#8f9da1', .2, [30, 90]);
      // a far headland beyond the opening, like the clip
      const hd = add(fallG, new THREE.BoxGeometry(900, 160, 140), Mat('#2c3634', { roughness: 1 }), -380, -220, -1500); hd.rotation.y = .25;
      add(fallG, new THREE.BoxGeometry(900, 2, 140), Mat('#33402c', { roughness: 1 }), -380, -139, -1500).rotation.y = .25; }
    // rock dust streaming up past you, and loose stones that fall with you
    const streakN = LOW ? 260 : 520, streakG = new THREE.BufferGeometry(), streakP = new Float32Array(streakN * 6);
    for (let i = 0; i < streakN; i++) { const side = Math.random() < .5 ? -1 : 1, x = side < 0 ? rnd(-6, -2) : rnd(4, 8), y = rnd(-60, 40), z = rnd(-60, 20); streakP.set([x, y, z, x, y + 1, z], i * 6); }
    streakG.setAttribute('position', new THREE.BufferAttribute(streakP, 3));
    const streaks = new THREE.LineSegments(streakG, new THREE.LineBasicMaterial({ color: C('#8e9899'), transparent: true, opacity: .3, depthWrite: false })); streaks.frustumCulled = false; fallG.add(streaks);
    const stones = []; for (let i = 0; i < 18; i++) { const m = add(fallG, new THREE.DodecahedronGeometry(rnd(.12, .6), 0), Mat('#2d3331', { flatShading: true, map: tile(rockTex, 1, 1) }), rnd(-4, 6), rnd(-14, 8), rnd(-14, 3)); m.userData = { vy: rnd(-2.5, 1.8), w: V3(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)) }; stones.push(m); }

    /* =================== 4. THE BEACH, THE PEOPLE AND THE WAVE =================== */
    const zW = x => x < -25 ? -34 + (x + 25) * 2.2 : -34 + Math.sin(x * .05) * 1.2;
    const sandY = (x, z) => clamp(-.6 + (z - zW(x)) * .04, -1.6, 1.3) + Math.sin(x * .7 + z * .3) * .008 + smooth(-40, -80, x) * 1.2;
    { const xs = [], zs = []; for (let x = -900; x <= 900;) { xs.push(x); x += Math.abs(x) < 120 ? 2 : Math.abs(x) < 300 ? 6 : 25; } for (let z = 320; z >= -1100;) { zs.push(z); z -= z > 60 ? 20 : z > -60 ? 2 : z > -300 ? 5 : 20; }
      const NI = xs.length, NJ = zs.length, pos = new Float32Array(NI * NJ * 3), col = new Float32Array(NI * NJ * 3), uv = new Float32Array(NI * NJ * 2), cc = new THREE.Color(), dry = C('#3e4845'), wet = C('#262e2d');
      for (let i = 0; i < NI; i++) for (let j = 0; j < NJ; j++) { const x = xs[i], z = Math.max(zs[j], zW(x) - 9), k = i * NJ + j, y = sandY(x, z); pos.set([x, y, z], k * 3); const n = fbm(x * .08, z * .08, 3); cc.copy(dry).lerp(wet, smooth(10, 1, z - zW(x)) * .9).multiplyScalar(.86 + n * .28); col.set([cc.r, cc.g, cc.b], k * 3); uv.set([x / 3, z / 3], k * 2); }
      const sand = new THREE.Mesh(gridGeo(pos, col, uv, NI, NJ, V3(0, 1, 0)), Mat('#ffffff', { vertexColors: true, map: tile(K.T.noise, 1, 1), roughness: .9, envMapIntensity: .3 })); sand.receiveShadow = true; beachG.add(sand);
      // wet sheen near the water, footprints leading to the line, the shore foam
      const sheen = add(beachG, new THREE.PlaneGeometry(240, 9), Mat('#29302f', { roughness: .3, metalness: .05, transparent: true, opacity: .4, envMapIntensity: .7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 100, -.55, -30); sheen.rotation.x = -Math.PI / 2 - .04;
      const fp = add(beachG, new THREE.PlaneGeometry(30, 60), new THREE.MeshBasicMaterial({ map: footTex, transparent: true, depthWrite: false, color: C('#000000'), polygonOffset: true, polygonOffsetFactor: -4 }), 0, sandY(0, -6) + .03, -6); fp.rotation.x = -Math.PI / 2 - .04; fp.material.opacity = .55;
      const foamT = tile(K.T.noise, 40, 1); const shoreFoam = add(beachG, new THREE.PlaneGeometry(300, 5), new THREE.MeshBasicMaterial({ map: foamT, color: C('#a8b2b2'), transparent: true, opacity: .55, depthWrite: false }), 120, -.56, -35); shoreFoam.rotation.x = -Math.PI / 2;
      anims.push(t => { shoreFoam.position.z = -35.5 + Math.sin(t * .55) * 1.6; shoreFoam.material.opacity = .35 + .25 * Math.sin(t * .55 + 1); foamT.offset.x = t * .01; });
      for (let i = 0; i < 26; i++) { const x = rnd(-24, -110), z = zW(x) - rnd(0, 4), s = rnd(4, 10), m = add(beachG, new THREE.PlaneGeometry(s, s * .6), foamMat('#aab4b4', rnd(.4, .8)), x, -.55, z); m.rotation.set(-Math.PI / 2, 0, -.6); }
    }
    sea(beachG, -.6, '#1f2e30', 300);
    whitecaps(beachG, LOW ? 120 : 260, [-900, 900], -.5, [3, 12]).position.z = -380;
    // the headland on the right: the same basalt cliff
    coast(beachG, [[60, 140], [96, 10], [132, -90], [190, -230], [262, -480], [312, -820], [335, -1350]],
      { focus: [132, -90], land: [500, -200], fine: 3, near: 80, grow: .03, jag: 3, base: 52, hill: 3, rise: .03, lip: .3, lean: .06, rows: 44, bottom: -3, sea: -.6, us: [0, 1, 3, 7, 14, 26, 45, 80, 140, 220] });
    // a seaside town on the left, for scale: Antigravity's houses, street lamps, benches and car, and taller blocks behind
    const town = new THREE.Group(); beachG.add(town);
    { const outward = Math.atan2(.81, -.58);
      for (let k = 0; k < 6; k++) { const x = -44 - k * 10.5 + rnd(-1, 1), z = zW(x) + 17 + rnd(-2, 2), id = k % 2 ? 'house_2' : 'house_1'; const h = K.MODELS[id] ? K.modelGroup(id, 1) : K.thing('house', '#8a8f8c'); h.position.set(x, sandY(x, z) - .1, z); h.rotation.y = outward + Math.PI; town.add(h); }
      for (let k = 0; k < 8; k++) { const x = -33 - k * 9, z = zW(x) + 8; const l = K.thing('streetlamp'); if (l) { l.position.set(x, sandY(x, z), z); l.rotation.y = outward; town.add(l); } if (k % 3 === 1) { const b = K.thing('bench'); if (b) { b.position.set(x + 3, sandY(x, z) , z + .6); b.rotation.y = outward + Math.PI; town.add(b); } } }
      const car = K.thing('car', '#2a3640'); if (car) { car.position.set(-62, sandY(-62, zW(-62) + 11), zW(-62) + 11); car.rotation.y = outward + Math.PI / 2; town.add(car); }
      const wm = Mat('#7a7e7c', { map: facadeTex, roughness: .9 });
      [[-70, -122, 24], [-92, -170, 31], [-120, -212, 19], [-56, -100, 15]].forEach(([x, z, h]) => { const zz = Math.max(z, zW(x) + 30); const b = add(town, new THREE.BoxGeometry(14, h, 11), wm.clone(), x, h / 2 + sandY(x, zz) - .2, zz); b.material.map = tile(facadeTex, 1, h / 16); b.rotation.y = outward; b.castShadow = true; });
      town.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    }
    // about forty people in a long line, in everyday coats, jeans and sweaters, all facing the sea; a gap where you stand
    const LINE_Z = -16, peopleMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: C('#6b7073'), roughness: .9, envMapIntensity: .2 });
    function bake(o) {
      o.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(), parts = [];
      o.traverse(m => { if (!m.isMesh) return; const g = m.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)); const c = m.material.color || C('#888'), n = g.attributes.position.count, cl = new Float32Array(n * 3); for (let i = 0; i < n; i++) cl.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(cl, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); if (g.attributes.uv2) g.deleteAttribute('uv2'); parts.push(g); });
      return K.mergeGeos(parts);
    }
    const people = [];
    { const coats = ['#1f2631', '#2b2f36', '#3e3b34', '#4b4036', '#2f3a2d', '#5b4b3f', '#4a4e52', '#262626', '#5a544a', '#3d2b2b', '#77726a', '#5a5f64', '#384452', '#5a3a36', '#2a3544', '#1c1f24'], hair = ['#1a1310', '#3a2a1e', '#5a4632', '#8a7a64', '#b9b3a8', '#2a201a'];
      for (let x = -27.6; x <= 27.7; x += 1.38) { if (Math.abs(x) < .8) continue; const kid = Math.random() < .12, H = K.human({ shirt: K.pick(coats), hair: K.pick(hair), coat: Math.random() < .7 ? 1 : 0, long: Math.random() < .4 ? 1 : 0, h: kid ? rnd(.62, .76) : rnd(.92, 1.06) });
        const mesh = new THREE.Mesh(bake(H.g), peopleMat); const xx = x + rnd(-.18, .18), zz = LINE_Z + rnd(-.25, .25); mesh.position.set(xx, sandY(xx, zz) - .02, zz); mesh.rotation.y = Math.PI + rnd(-.07, .07); mesh.castShadow = true; mesh.receiveShadow = true; beachG.add(mesh); people.push({ m: mesh, ph: rnd(0, 6), ry: mesh.rotation.y }); }
    }
    // THE WAVE: a dark green wall, rising, lighter where it is thin near the top, foam streaks pulled up its face, lost in mist
    const WX = LOW ? 110 : 160, WP = LOW ? 56 : 76, wxs = [];
    for (let i = 0; i < WX; i++) { const t = i / (WX - 1) * 2 - 1; wxs.push(Math.sign(t) * Math.pow(Math.abs(t), 1.55) * 1700); }
    const waveGeo = new THREE.BufferGeometry(), wPos = new Float32Array(WX * WP * 3), wCol = new Float32Array(WX * WP * 3), wUv = new Float32Array(WX * WP * 2), wIdx = [];
    for (let i = 0; i < WX - 1; i++) for (let j = 0; j < WP - 1; j++) { const a = i * WP + j, b = a + WP; wIdx.push(a, a + 1, b, b, a + 1, b + 1); }
    waveGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3)); waveGeo.setAttribute('color', new THREE.BufferAttribute(wCol, 3)); waveGeo.setAttribute('uv', new THREE.BufferAttribute(wUv, 2)); waveGeo.setIndex(wIdx);
    const waveN = tile(K.waterN, 34, 6); seaNormals.push(waveN);
    const waveMesh = new THREE.Mesh(waveGeo, Mat('#ffffff', { vertexColors: true, roughness: .34, metalness: .05, normalMap: waveN, normalScale: new THREE.Vector2(.55, .55), envMapIntensity: .38, side: THREE.DoubleSide }));
    const waveFoamT = tile(waveFoamTex, 1, 1);
    const waveFoam = new THREE.Mesh(waveGeo, new THREE.MeshStandardMaterial({ map: waveFoamT, transparent: true, depthWrite: false, roughness: .9, color: C('#c8d2d2'), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
    waveMesh.frustumCulled = waveFoam.frustumCulled = false; const waveG = new THREE.Group(); waveG.add(waveMesh, waveFoam); waveG.position.y = -.6; beachG.add(waveG);
    const spray = []; for (let i = 0; i < (LOW ? 160 : 300); i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: K.T.cloud, color: new THREE.Color(1.45, 1.55, 1.58), transparent: true, opacity: 0, depthWrite: false })); sp.userData = { i: Math.floor(rnd(.14, .86) * WX), up: rnd(-.05, .35), back: rnd(-.1, .5), ph: rnd(0, 1), k: rnd(.4, 1.1) }; waveG.add(sp); spray.push(sp); }
    const prof = { pts: [], curve: null };
    function waveProfile(c) {
      const a = .03 + .42 * c, b = .03 + .32 * c, zc = .3 * c;
      const P = [[-2.4, 0], [-1.4, .24], [-.7, .66], [-.24, .94], [zc, 1 + .05 * c], [zc + a, 1 - b], [zc + .02 + .04 * c, .8 - .06 * c], [zc + .08, .5], [zc + .22, .18], [zc + .5, 0]];
      const cv = new THREE.CatmullRomCurve3(P.map(p => V3(0, p[1], p[0])), false, 'centripetal'); return cv.getSpacedPoints(WP - 1);
    }
    const WAVE = { p: 0, H: 0, zb: -760, c: 0, lift: 0 };
    const waveCol = { deep: C('#060d0e'), body: C('#0c1717'), thin: C('#1a2b2a'), foam: C('#a3b0b0'), back: C('#060c0d') };
    function updateWave(t) {
      const pts = waveProfile(WAVE.c), H = WAVE.H, cc = new THREE.Color();
      let crestK = 0, bestY = -1; pts.forEach((p, k) => { if (p.y > bestY) { bestY = p.y; crestK = k; } });
      for (let i = 0; i < WX; i++) {
        const x = wxs[i], ax = Math.abs(x), hf = (x > 0 ? 1 - smooth(110, 230, x) : 1 - smooth(800, 1600, ax)) * (1 + .022 * Math.sin(x * .009 + 1.3) + .012 * Math.sin(x * .037)), Hi = Math.max(.01, H * hf), zo = (x / 900) ** 2 * 70 + Math.sin(x * .006) * 8;
        for (let k = 0; k < WP; k++) {
          const p = pts[k], j = i * WP + k, y = p.y * Hi, front0 = k > crestK, z = WAVE.zb + zo + p.z * Hi + (front0 ? (fbm(x * .012, p.y * 3 + 1.7, 3) - .5) * .16 * Hi * Math.sin(Math.PI * Math.min(1, p.y)) : 0);
          wPos[j * 3] = x; wPos[j * 3 + 1] = y; wPos[j * 3 + 2] = z;
          const front = k > crestK ? 1 : 0, top = p.y;
          if (!front) cc.copy(waveCol.back).lerp(waveCol.body, smooth(.5, 1, top) * .7);
          else { cc.copy(waveCol.deep).lerp(waveCol.body, smooth(0, .45, top)).lerp(waveCol.thin, smooth(.55, .95, top) * .75 * (1 - WAVE.c * .3)); }
          const nearCrest = 1 - smooth(0, 4, Math.abs(k - crestK)); cc.lerp(waveCol.foam, clamp(nearCrest * (.35 + .5 * WAVE.c) * smooth(10, 40, Hi), 0, 1));
          wCol.set([cc.r, cc.g, cc.b], j * 3); wUv[j * 2] = x / 130; wUv[j * 2 + 1] = k / (WP - 1) * 4 * Hi / 130 + (front ? 0 : 7.3);
        }
      }
      waveGeo.attributes.position.needsUpdate = true; waveGeo.attributes.color.needsUpdate = true; waveGeo.attributes.uv.needsUpdate = true; waveGeo.computeVertexNormals();
      waveFoamT.offset.y = -t * .02; waveFoam.material.opacity = smooth(8, 50, H) * .62;
      spray.forEach(sp => { const u = sp.userData, x = wxs[u.i], hf = (x > 0 ? 1 - smooth(110, 230, x) : 1 - smooth(800, 1600, Math.abs(x))), Hi = H * hf, zo = (x / 900) ** 2 * 70 + Math.sin(x * .006) * 8, cp = pts[crestK], ph = (t * .08 * u.k + u.ph) % 1;
        const s = Hi * (.22 + u.k * .3) * (1 + ph * .5);
        sp.position.set(x + Math.sin(t * .2 + u.ph * 6) * 10, cp.y * Hi + s * (-.06 + u.up * .22 + ph * .18), WAVE.zb + zo + cp.z * Hi - (u.back + ph * .3) * Hi * .3); sp.scale.set(s * 2.6, s * .9, 1); sp.material.opacity = smooth(12, 60, Hi) * .7 * Math.sin(ph * Math.PI) * (hf > .2 ? 1 : 0); });
    }

    /* =================== 5. THE BEDROOM: a dim ceiling in grey pre-dawn light =================== */
    { const W2 = 1.75, D = 2.3, H2 = 2.55, wall = Mat('#8e9694', { roughness: .95, map: tile(K.T.noise, 2, 2) }), ceil = Mat('#9aa2a0', { roughness: .98, map: tile(K.T.noise, 3, 3) });
      const f = add(roomG, new THREE.PlaneGeometry(W2 * 2, D * 2), Mat('#4a3a2c', { map: tile(K.T.floor, 2, 6) }), 0, 0, 0); f.rotation.x = -Math.PI / 2;
      const c = add(roomG, new THREE.PlaneGeometry(W2 * 2, D * 2), ceil, 0, H2, 0); c.rotation.x = Math.PI / 2;
      [[-W2, 0, Math.PI / 2], [W2, 0, -Math.PI / 2]].forEach(([x, z, r]) => { const w = add(roomG, new THREE.PlaneGeometry(D * 2, H2), wall, x, H2 / 2, z); w.rotation.y = r; });
      add(roomG, new THREE.PlaneGeometry(W2 * 2, H2), wall, 0, H2 / 2, -D); const bk = add(roomG, new THREE.PlaneGeometry(W2 * 2, H2), wall, 0, H2 / 2, D); bk.rotation.y = Math.PI;
      const win = add(roomG, new THREE.PlaneGeometry(1.3, 1.25), new THREE.MeshBasicMaterial({ color: new THREE.Color(.42, .5, .54) }), W2 - .01, 1.55, -.7); win.rotation.y = -Math.PI / 2;
      [-1, 1].forEach(s => { const cu = add(roomG, new THREE.BoxGeometry(.05, 1.9, .5), Mat('#3d4447', { roughness: 1 }), W2 - .06, 1.45, -.7 + s * .8); });
      add(roomG, new THREE.BoxGeometry(.08, .08, 1.6), Mat('#2a2e30'), W2 - .06, 2.42, -.7);
      const lamp = add(roomG, new THREE.SphereGeometry(.22, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), Mat('#b9bfbd', { roughness: .4, emissive: C('#000000') }), .1, H2 - .005, -.75); lamp.rotation.x = Math.PI; lamp.scale.y = .45;
      add(roomG, new THREE.CylinderGeometry(.05, .05, .03, 16), Mat('#d8dcd8'), -.6, H2 - .015, .5);
      add(roomG, new THREE.BoxGeometry(.3, .1, .015), Mat('#2a2e2e'), -.35, H2 - .3, -D + .01);
      const bed = K.thing('bed', '#39424a'); if (bed) { bed.position.set(0, 0, .25); bed.rotation.y = Math.PI; bed.scale.setScalar(1.15); roomG.add(bed); }
      const door = K.thing('door'); if (door) { door.position.set(-W2 + .02, 0, -1.1); door.rotation.y = Math.PI / 2; roomG.add(door); }
      add(roomG, new THREE.BoxGeometry(.6, 2.1, 1.1), Mat('#3a3029'), -W2 + .32, 1.05, 1.4);
      const wl = new THREE.PointLight(C('#a8bcc4'), .75, 6, 1.8); wl.position.set(W2 - .45, 1.7, -.7); roomG.add(wl);
      const wl2 = new THREE.PointLight(C('#8a9ca4'), .18, 5, 1.6); wl2.position.set(0, 2.2, -1.6); roomG.add(wl2);
    }

    /* =================== the dream, moment by moment =================== */
    const ST = { ph: 'A', ta: 0, g: 0, tf: 0, fall: 0, v: 0, walkB: 0, p: 0, tj: 0, curl: -1, tr: 0, lastSet: 0, force: null, crackPlayed: false, beat: 0, cut: false };
    const WALKB = 12, BEACH_Z0 = 6, RISE = 15, CURL = 7.5, FALL = 9;
    const api = { key: 'cliff-wave', length: 48, group: root, speed: 1.5, tone: CLIP_TONE, indoor: false, noDrone: true,
      beats: CAPS.map((cap, i) => ({ at: CAP_AT[i], cap })), shot: 0 };
    function go(ph) { ST.ph = ph; api.shot = SHOT_OF[ph]; if (DW.on.shot) DW.on.shot(api.shot); }
    const camWorld = V3(), tmpV = V3();
    let gRot = 0, gDrop = 0, gVel = 0, gCamFree = null;
    api.update = function (s) {
      const dt = api.freeze ? 0 : s.dt; let jump = null; fx.lockMove = false;
      if (ST.force != null) { jump = ST.force; ST.force = null; ST.lastSet = jump; return { jump }; }
      if (ST.ph === 'A') {
        api.speed = 1.5;
        if (s.d >= DSTOP - .02) { fx.lockMove = true; ST.ta += dt; jump = DSTOP + smooth(0, STAND, ST.ta) * .5; if (ST.ta >= STAND) { go('G'); ST.g = 0; } }
      } else if (ST.ph === 'G') {
        fx.lockMove = true; ST.g += dt; jump = DSTOP + .5 + Math.min(1, ST.g / 2.3) * 2.2;
        if (ST.g >= 2.3) { go('F'); ST.tf = 0; ST.fall = 0; }
      } else if (ST.ph === 'F') {
        fx.lockMove = true; ST.tf += dt; ST.v = Math.min(54, 9 + 9.8 * ST.tf); ST.fall += ST.v * dt; jump = 15 + Math.min(1, ST.tf / FALL) * 9;
        if (ST.tf >= FALL) { go('B'); ST.walkB = 0; ST.p = 0; ST.tj = 0; ST.curl = -1; ST.lastSet = 24; jump = 24; }
      } else if (ST.ph === 'B') {
        api.speed = 1.6; const step = Math.max(0, s.d - ST.lastSet); ST.walkB = Math.min(WALKB, ST.walkB + step);
        const joined = ST.walkB >= WALKB - .03; if (joined) fx.lockMove = true;
        if (ST.curl < 0) { ST.p = Math.min(.72, ST.p + dt * .72 / RISE); if (ST.p >= .72 && joined) ST.curl = 0; }
        else { ST.curl += dt; ST.p = .72 + .28 * Math.min(1, ST.curl / CURL); }
        if (joined) ST.tj += dt;
        jump = 24 + 20 * ST.p; ST.lastSet = jump;
        if (ST.curl >= CURL) { go('R'); ST.tr = 0; ST.cut = true; }
      } else if (ST.ph === 'R') {
        fx.lockMove = true; ST.tr += dt; jump = 44 + Math.min(1, ST.tr / 6) * 4;
        if (ST.tr > 6.4) return { wake: WAKE };
      }
      return jump != null ? { jump } : null;
    };

    const lookNow = {}, tmpC = new THREE.Color();
    function grade(L, s) {
      // the clip's look; moving the tone slider away from "Clip" blends toward the engine's own tone palette
      const w = clamp((Math.abs(s.tone.t - CLIP_TONE) - .03) * 4, 0, 1), u = K.post, sk = K.skyU;
      const mixC = (target, hex) => { tmpC.copy(target); target.set(hex).lerp(tmpC, w); };
      mixC(sk.top.value, L.skyTop); mixC(sk.bot.value, L.skyBot); mixC(sk.cloudCol.value, L.cloud);
      sk.cloud.value = lerp(1, sk.cloud.value, w); sk.cdark.value = (L.cdark || 0) * (1 - w); sk.sunCol.value.set('#4d585c'); sk.sunDir.value.set(.3, .62, .75).normalize(); sk.sunSize.value = .4; sk.night.value = 0;
      const fogC = K.scene.fog.color; mixC(fogC, L.fog); K.renderer.setClearColor(fogC); K.scene.fog.density = lerp(L.dens, K.scene.fog.density, w);
      mixC(K.hemi.color, L.hemiSky); mixC(K.hemi.groundColor, L.hemiGnd); K.hemi.intensity = lerp(L.hemi, K.hemi.intensity, w);
      mixC(K.sun.color, L.sunCol); K.sun.intensity = lerp(L.sun, K.sun.intensity, w); K.sun.shadow.radius = 8;
      const cam = K.camera; tmpV.set(.3, .62, .75).normalize(); K.sun.target.position.set(cam.position.x, cam.position.y - 1.6, cam.position.z - 10); K.sun.position.copy(K.sun.target.position).addScaledVector(tmpV, 60);
      u.sat.value = lerp(L.sat, u.sat.value, w); u.con.value = lerp(L.con, u.con.value, w); u.vig.value = Math.min(1, lerp(L.vig, u.vig.value, w) + fx.heart * .15); u.grain.value = lerp(L.grain, u.grain.value, w);
      u.tint.value.set(lerp(L.tint[0], u.tint.value.x, w), lerp(L.tint[1], u.tint.value.y, w), lerp(L.tint[2], u.tint.value.z, w));
      u.expo.value = lerp(L.expo, u.expo.value, w); u.bloom.value = lerp(L.bloom, u.bloom.value, w); u.shafts.value = 0; u.red.value = fx.red;
      K.dust.material.opacity = 0; K.stars.material.opacity = 0;
      if (cam.near !== L.near || cam.far !== L.far) { cam.near = L.near; cam.far = L.far; }
    }

    api.beforeRender = function (s) {
      const t = s.time, dt = s.dt, cam = K.camera, ph = ST.ph;
      cliffG.visible = ph === 'A' || ph === 'G'; fallG.visible = ph === 'F'; beachG.visible = ph === 'B'; roomG.visible = ph === 'R'; api.indoor = ph === 'R';
      windU.uTime.value = t; seaNormals.forEach((n, i) => n.offset.set(t * (.006 + i * .0007), t * .011));
      anims.forEach(f => f(t, dt));
      // the engine already placed a walking camera with its step bob and hand-held drift; keep those, move it to this dream's place
      const bx = cam.position.x, by = cam.position.y - K.EYE, rx = cam.rotation.x, ry = cam.rotation.y, rz = cam.rotation.z;
      let pos = V3(), pitch = 0, yaw = 0, roll = 0, fov = cam.fov, look = LOOKS.cliff;
      if (ph === 'A') {
        const z = Z0 - Math.min(s.d, DSTOP), u = coastA.uAt(0, z).u;
        pos.set(bx, coastA.height(0, z) + K.EYE + by, z);
        pitch = -smooth(7, 1.4, u) * .32 - smooth(0, STAND, ST.ta) * .62; yaw = smooth(7, 1.4, u) * .05;
        fx.heart = Math.max(fx.heart, smooth(4, 1.3, u) * .3 + smooth(0, STAND, ST.ta) * .3);
        slab.position.copy(slab.userData.home); slab.rotation.set(0, 0, 0); slab.quaternion.copy(slabQ); slab.userData.star.material.opacity = 0; slab.userData.rift.material.opacity = 0;
        slab.userData.dust.forEach(d => d.material.opacity = 0); slab.userData.pebbles.forEach(p => p.m.visible = false); gCamFree = null; gRot = gDrop = gVel = 0;
      } else if (ph === 'G') {
        const g = ST.g, ud = slab.userData;
        // cracks race through the turf, then the edge breaks off and tips forward into the drop
        ud.star.material.opacity = smooth(0, .25, g); ud.star.scale.setScalar(.2 + smooth(0, .6, g) * .9);
        ud.rift.material.opacity = smooth(.1, .5, g); ud.rift.scale.y = 1 + smooth(.5, 1.6, g) * 2.5;
        if (g > .55) { gVel += 9.8 * dt * smooth(.55, 1, g); gDrop += gVel * dt; gRot = Math.min(1.15, gRot + dt * (.25 + gVel * .2)); }
        slab.quaternion.copy(slabQ); slab.rotateX(gRot); slab.position.copy(ud.home).addScaledVector(ud.O, gDrop * .35); slab.position.y -= gDrop; slab.updateMatrixWorld(true);
        ud.dust.forEach((d, i) => { const k = smooth(.45, 1.6, g + i * .02); d.material.opacity = k * (1 - smooth(1.4, 2.3, g)) * .7; d.scale.setScalar(.5 + k * 4); d.position.y += dt * .6; });
        ud.pebbles.forEach((p, i) => { if (g > .5 && !p.m.visible) { p.m.visible = true; const sp = slab.localToWorld(V3(rnd(-3, 3), 2.2, rnd(-3.2, 0))); p.m.position.copy(sp); p.v.set(rnd(-1, 1), rnd(0, 2), rnd(-1, 1)).addScaledVector(ud.O, rnd(.5, 2)); } if (p.m.visible) { p.v.y -= 9.8 * dt; p.m.position.addScaledVector(p.v, dt); p.m.rotation.x += dt * 5; } });
        camWorld.copy(ud.cam); slab.localToWorld(camWorld);
        if (g < 1.35) { pos.set(camWorld.x + bx * .3, camWorld.y + K.EYE, camWorld.z); pitch = -.62 - gRot * .55; gCamFree = null; }
        else { if (!gCamFree) gCamFree = { p: V3(camWorld.x, camWorld.y + K.EYE, camWorld.z), v: V3().copy(ud.O).multiplyScalar(2.2), t: 0 }; gCamFree.t += dt; gCamFree.v.y -= 9.8 * dt; gCamFree.p.addScaledVector(gCamFree.v, dt); pos.copy(gCamFree.p); pitch = -.62 - gRot * .55 - smooth(1.35, 2.1, g) * .4; roll = smooth(1.35, 2.3, g) * .15; }
        fx.shake = Math.max(fx.shake, g < .6 ? .025 : .05); fx.heart = Math.max(fx.heart, .7); fov = 72 + smooth(.5, 2.2, g) * 8;
        if (g > 2.1) fx.dark = Math.max(fx.dark, smooth(2.1, 2.3, g));
      } else if (ph === 'F') {
        const tf = ST.tf, v = ST.v; look = LOOKS.fall;
        fallWalls.forEach(m => m.position.y = ST.fall % PER);
        const sp = streakG.attributes.position.array, len = clamp(v * .06, .4, 3.2);
        for (let i = 0; i < sp.length; i += 6) { let y = sp[i + 1] + v * .92 * dt; if (y > 40) y -= 100; sp[i + 1] = y; sp[i + 4] = y + len; } streakG.attributes.position.needsUpdate = true; streaks.material.opacity = smooth(4, 25, v) * .32;
        stones.forEach(m => { const u = m.userData; m.position.y += u.vy * dt; m.rotation.x += u.w.x * dt; m.rotation.y += u.w.y * dt; m.rotation.z += u.w.z * dt; if (m.position.y > 10) m.position.y -= 26; if (m.position.y < -16) m.position.y += 26; });
        pos.set(fallG.position.x + 1 + bx * .4, by * .4, 0);
        pitch = -.6 + Math.sin(t * .9) * .05; yaw = Math.sin(tf * .35) * .12; roll = Math.sin(tf * .27 + 1) * .14 + tf * .012;
        fx.shake = Math.max(fx.shake, .012 + smooth(10, 50, v) * .018); fx.heart = Math.max(fx.heart, .8); fov = 74 + smooth(10, 54, v) * 10;
        if (tf < .25) fx.dark = Math.max(fx.dark, 1 - smooth(0, .25, tf));
        if (tf > FALL - .2) fx.dark = Math.max(fx.dark, smooth(FALL - .2, FALL, tf));
      } else if (ph === 'B') {
        look = LOOKS.beach;
        const p = ST.p, rise = smooth(0, .72, p), cu = ST.curl < 0 ? 0 : Math.min(1, ST.curl / CURL), fin = smooth(.55, 1, cu);
        WAVE.H = 6 + 146 * Math.pow(rise, .9) + fin * 30; WAVE.c = smooth(.15, .9, cu); WAVE.zb = -800 + 505 * Math.pow(smooth(0, 1, p / .72), 1.25) + fin * fin * 250;
        updateWave(t);
        const z = BEACH_Z0 - ST.walkB; pos.set(beachG.position.x + bx, sandY(0, z) + K.EYE + by, z);
        const tilt = ST.curl < 0 ? smooth(.3, .72, p) * .12 : .12 + smooth(0, .6, cu) * .3 + fin * .2;
        pitch = tilt; yaw = 0;
        people.forEach(o => { o.m.rotation.z = Math.sin(t * .7 + o.ph) * .006; });
        fx.heart = Math.max(fx.heart, rise * .6 + cu * .4); fx.shake = Math.max(fx.shake, fin * .03);
        fov = 72 + cu * 4;
        if (ST.walkB < .3 && p < .02) fx.dark = Math.max(fx.dark, 1 - smooth(0, .03, p));
        if (cu > .86) fx.dark = Math.max(fx.dark, smooth(.86, 1, cu));
      } else if (ph === 'R') {
        look = LOOKS.room; const tr = ST.tr, breath = Math.sin(tr * 2 * Math.PI * lerp(1.25, .7, smooth(0, 6, tr)));
        pos.set(roomG.position.x + .05, .78 + breath * .012 * (1 - smooth(3, 6.4, tr) * .5), roomG.position.z + .9);
        pitch = 1.42 + breath * .012; yaw = .08; roll = .06;
        if (tr < .5) { fx.shake = Math.max(fx.shake, .09 * (1 - tr / .5)); fx.dark = Math.max(fx.dark, 1 - smooth(.05, .5, tr)); }
        fx.heart = 1 - smooth(2, 6.4, tr) * .5;
      }
      cam.position.copy(pos); if (ph !== 'B' && ph !== 'A') cam.position.add(V3(rnd(-1, 1) * fx.shake, rnd(-1, 1) * fx.shake, 0));
      cam.rotation.set(pitch + rx, yaw + ry, roll + rz, 'YXZ'); cam.fov = fov; grade(look, s); cam.updateProjectionMatrix();
      sound(s);
    };
    const slabQ = slab.quaternion.clone();

    function sound(s) {
      if (!K.S.on || !K.S.ctx) { if (SND.out) SND.out.gain.value = 0; return; }
      if (!sndReady(K)) return;
      const ph = ST.ph, now = SND.ctx.currentTime;
      if (ST.cut && ph === 'R') { sndCut(); ST.cut = false; SND.out.gain.setValueAtTime(0, now); SND.out.gain.setTargetAtTime(1, now + .35, .05); sndShot(17.9, 20.04, 1.1); ST.beat = .9; }
      else if (ph !== 'R') SND.out.gain.setTargetAtTime(1, now, .1);
      const u = ph === 'A' ? coastA.uAt(0, Z0 - Math.min(s.d, DSTOP)).u : 0;
      sndLayer('wind', .25, 4.15, ph === 'A' ? .55 + .5 * smooth(12, 1.3, u) : ph === 'G' ? .9 : 0);
      if (ph === 'G' && !ST.crackPlayed) { ST.crackPlayed = true; sndShot(4.2, 6.6, 1.1); }
      if (ph === 'A') ST.crackPlayed = false;
      sndLayer('fall', 6.7, 11.4, ph === 'F' ? 1 : 0);
      const cu = ST.curl < 0 ? 0 : ST.curl / CURL;
      sndLayer('roar', 11.9, 14.6, ph === 'B' ? (.25 + .9 * smooth(0, .72, ST.p)) * (1 - smooth(.5, .7, cu) * .7) : 0);
      if (ph === 'B' && ST.curl >= CURL - 3.5 && !ST.swell) { ST.swell = true; sndShot(14.6, 17.95, 1.25); }
      if (ph !== 'B') ST.swell = false;
      if (ph === 'R') { ST.beat -= s.dt; if (ST.beat <= 0 && ST.tr > 2) { K.blip('beat', .5); setTimeout(() => K.blip('beat', .3), 150); ST.beat = lerp(.48, .85, smooth(2, 6.4, ST.tr)); } }
    }

    api.dispose = function () { sndCut(); if (SND.out) SND.out.gain.value = 0; if (DW.scenes['cliff-wave'].current === api) DW.scenes['cliff-wave'].current = null; };
    // for tests: jump to a moment of the dream
    api.debug = function (ph, o) {
      o = o || {}; go(ph);
      if (ph === 'A') { ST.ta = o.ta || 0; ST.force = o.d != null ? o.d : 0; }
      if (ph === 'G') { ST.g = o.g || 0; }
      if (ph === 'F') { ST.tf = o.tf || 0; ST.fall = (o.tf || 0) * 30; ST.v = Math.min(54, 9 + 9.8 * ST.tf); }
      if (ph === 'B') { ST.walkB = o.walk || 0; ST.p = o.p || 0; ST.curl = o.curl == null ? -1 : o.curl; ST.lastSet = 24 + 20 * ST.p; ST.force = ST.lastSet; }
      if (ph === 'R') { ST.tr = o.tr || 0; }
    };
    api.DSTOP = DSTOP; api.freeze = false;
    DW.scenes['cliff-wave'].current = api;
    go('A');
    return api;
  };
})();
