/* Masked street dream: a playable sample made from the HappyWan clip of the "masked-street" dream
   (storyboard: dreamclip/storyboards/masked-street.json; clip: project files dreamclip/masked-street.mp4).
   Same dream, same order and, as far as possible, the same atmosphere as the clip, but you are inside it:
     1. waking up early in a sunny bedroom     2. breakfast at the window        3. out of the door with the bag
     4. fresh air and sunshine on the doorstep 5. the street: no bustle, no children, no neighbours greeting
     6. everyone masked and apart, looking away 7. alone on the subway platform; covid-19 limited my freedom
     8. waking up at the desk: two months of online classes.
   A custom scene for the dream walk engine (js/walk.js: DreamWalk.scenes). It keeps the engine's renderer, grading,
   Space-to-walk, the 360-degree look-around, captions and sound, and reuses Antigravity's models
   (trees, street lamps, benches, car, bed, door) and the engine's people, here all in light-blue masks. */
(function () {
  'use strict';
  const DW = window.DreamWalk; if (!DW || !DW.scenes) return;

  /* ---------- the dream's own words, in order, and where each starts on the walk (d) ---------- */
  const CAPS = ['In my dream, as usual, I woke up early.', 'I had breakfast.', 'I came out of the door with my bag.',
    'I enjoyed the fresh air in the morning.', 'I enjoyed the sunshine on my body.',
    'On my way to the subway station, I found that there was no bustle in the street,', 'no children playing in the street,',
    'no neighbors greeting each other in the street,', 'everyone wore masks, masks covered their usual smiles,',
    'everyone was separated by a certain distance,', 'no longer greeting each other, no longer shaking hands, no hugging,',
    'even no eyes God\'s communication.', 'When I got to the subway station,', 'I found that I was alone waiting for the subway.',
    'At this time, I realized that it was because covid-19 limited my freedom.', 'I woke up from my dream',
    'and found that I had been taking online classes at home for two months.'];
  const CAP_AT = [0, 5.25, 9.15, 13, 13.22, 15.5, 22, 31, 38, 45, 52, 60, 77, 96, 108.1, 116, 116.4];
  const WAKE = 'I woke up from my dream and found that I had been taking online classes at home for two months.';
  // where things are on the walk: the camera stands at z = Z0 - d
  const Z0 = .6, BREAK_D = 5.3, DOOR_D0 = 9.2, DOOR_OPEN_D = 9.9, SUN_D = 13, MASK_D = 38, STAIR_Z0 = -79, STAIR_Z1 = -89, DEEP = -5.4, WAIT_D = 108, HOME_D = 116, WAKE_T = 3;
  const HOME = { x: 0, z: 9000 };

  /* ---------- the clip's look, per place (first guesses from the storyboard; tuned against the clip's frames) ---------- */
  const LOOKS = {
    bed: { skyTop: '#c9a77a', skyBot: '#f2d6a8', cloud: '#f0dcc0', cloudAmt: 1, cdark: 0, fog: '#6a5038', dens: .02, hemiSky: '#ffe0b8', hemiGnd: '#4a3424', hemi: .34, sun: 0, sunCol: '#ffd9a0', sat: 1.12, con: 1.12, vig: .5, grain: .05, tint: [1.06, 1, .9], expo: .6, bloom: .26, shafts: 0, near: .03, far: 90 },
    kitchen: { skyTop: '#c9a77a', skyBot: '#f2d6a8', cloud: '#f0dcc0', cloudAmt: 1, cdark: 0, fog: '#7a6048', dens: .016, hemiSky: '#ffe6c8', hemiGnd: '#4a3424', hemi: .36, sun: 0, sunCol: '#ffd9a0', sat: 1.1, con: 1.12, vig: .42, grain: .05, tint: [1.05, 1, .91], expo: .5, bloom: .24, shafts: 0, near: .03, far: 160 },
    morning: { skyTop: '#8fb0c6', skyBot: '#e6e8da', cloud: '#f4f2e8', cloudAmt: .3, cdark: 0, fog: '#c4c8bc', dens: .006, hemiSky: '#b8cad8', hemiGnd: '#5a5444', hemi: 1.25, sun: 3.0, sunCol: '#ffe6c0', sat: .55, con: 1.12, vig: .3, grain: .04, tint: [1.03, 1.01, .95], expo: 1.15, bloom: .22, shafts: .85, near: .05, far: 900 },
    grey: { skyTop: '#7f8a84', skyBot: '#a4aca4', cloud: '#aab2aa', cloudAmt: 1, cdark: .3, fog: '#87908a', dens: .0125, hemiSky: '#b4bfb8', hemiGnd: '#33382f', hemi: 1.45, sun: .5, sunCol: '#d8ddd2', sat: .42, con: 1.1, vig: .45, grain: .06, tint: [.95, 1.02, 1.0], expo: 1.05, bloom: .08, shafts: 0, near: .05, far: 900 },
    subway: { skyTop: '#11171a', skyBot: '#11171a', cloud: '#11171a', cloudAmt: 1, cdark: 0, fog: '#141c1e', dens: .012, hemiSky: '#d8e8ea', hemiGnd: '#3a4442', hemi: .62, sun: .42, sunCol: '#e4f2f2', sat: .62, con: 1.12, vig: .52, grain: .06, tint: [.92, 1.02, 1.04], expo: .84, bloom: .26, shafts: 0, near: .03, far: 320 },
    home: { skyTop: '#161b20', skyBot: '#161b20', cloud: '#161b20', cloudAmt: 1, cdark: 0, fog: '#0f1316', dens: .02, hemiSky: '#7a8aa0', hemiGnd: '#14181c', hemi: .2, sun: 0, sunCol: '#000000', sat: .85, con: 1.06, vig: .62, grain: .07, tint: [.93, .99, 1.05], expo: .45, bloom: .24, shafts: 0, near: .02, far: 40 }
  };
  const CLIP_TONE = .6;
  Object.values(LOOKS).forEach(L => ['skyTop', 'skyBot', 'cloud', 'fog', 'hemiSky', 'hemiGnd', 'sunCol'].forEach(k => { L[k] = new THREE.Color(L[k]); }));
  function mixLook(A, B, t, out) {
    out = out || {}; for (const k in A) { const a = A[k], b = B[k]; if (a && a.isColor) { out[k] = (out[k] && out[k].isColor ? out[k] : new THREE.Color()).copy(a).lerp(b, t); } else if (Array.isArray(a)) out[k] = a.map((v, i) => v + (b[i] - v) * t); else out[k] = a + (b - a) * t; }
    return out;
  }

  /* ---------- sound: the clip's own soundtrack, cut into its moments and looped with crossfades; one made-up sound,
     a train far away in the tunnel that never comes ---------- */
  const SND = { ctx: null, out: null, buf: null, layers: {}, shots: [], rumble: null };
  const CUT = { bed: [1.15, 2.45], wake: [0, 1.15], breakfast: [2.5, 4.45], latch: [4.42, 5.1], doorway: [5.0, 6.45], sun: [6.5, 8.95], street: [9.0, 12.0], masked: [12.0, 14.95], subway: [15.0, 17.45], home: [17.5, 20.0] };
  function sndReady(K) {
    const S = K.S; if (!S.ctx) return false;
    if (SND.ctx !== S.ctx) {
      const c = SND.ctx = S.ctx; SND.buf = null; SND.layers = {}; SND.shots = []; SND.out = c.createGain(); SND.out.gain.value = 0; SND.out.connect(S.master);
      if (window.MASK_AUDIO) { try { const bin = atob(window.MASK_AUDIO), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); c.decodeAudioData(u8.buffer, b => { SND.buf = b; }, () => {}); } catch (e) { } }
      if (S.noise) { const s = c.createBufferSource(); s.buffer = S.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 85; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(SND.out); s.start(); SND.rumble = g; }
    }
    return !!SND.buf;
  }
  function sndLayer(name, vol) {
    const c = SND.ctx, [a, b] = CUT[name]; let L = SND.layers[name];
    if (!L) { const g = c.createGain(); g.gain.value = 0; g.connect(SND.out); L = SND.layers[name] = { g, next: 0, srcs: [] }; }
    const now = c.currentTime, len = b - a, xf = Math.min(.7, len * .3);
    L.g.gain.setTargetAtTime(vol, now, .35);
    if (vol < .002) { if (L.g.gain.value < .003) L.next = 0; return; }
    if (!L.next || L.next < now) L.next = now + .03;
    while (L.next < now + .7) {
      const s = c.createBufferSource(), e = c.createGain(), t0 = L.next; s.buffer = SND.buf; s.connect(e); e.connect(L.g);
      e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(1, t0 + xf); e.gain.setValueAtTime(1, t0 + len - xf); e.gain.linearRampToValueAtTime(0, t0 + len);
      s.start(t0, a, len); L.srcs.push(s); s.onended = () => { L.srcs = L.srcs.filter(x => x !== s); };
      L.next = t0 + len - xf;
    }
  }
  function sndShot(name, vol) {
    if (!SND.buf) return; const [a, b] = CUT[name], c = SND.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = SND.buf; g.gain.value = vol || 1; s.connect(g); g.connect(SND.out);
    s.start(c.currentTime + .01, a, b - a); SND.shots.push(s); s.onended = () => { SND.shots = SND.shots.filter(x => x !== s); };
  }
  function sndStop() {
    if (!SND.ctx) return; const now = SND.ctx.currentTime;
    Object.values(SND.layers).forEach(L => { L.srcs.forEach(s => { try { s.stop(now + .02); } catch (e) { } }); L.srcs = []; L.next = 0; L.g.gain.cancelScheduledValues(now); L.g.gain.setValueAtTime(0, now); });
    SND.shots.forEach(s => { try { s.stop(now + .02); } catch (e) { } }); SND.shots = []; if (SND.rumble) SND.rumble.gain.setValueAtTime(0, now);
  }

  DW.scenes['masked-street'] = function build(K, spec) {
    const { THREE, add, rnd, lerp, clamp, smooth, fx } = K;
    const C = h => new THREE.Color(h), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    const LOW = K.LOWEND, HDR = K.HDR ? 1 : .6;
    const root = new THREE.Group();
    const flatG = new THREE.Group(), streetG = new THREE.Group(), subG = new THREE.Group(), homeG = new THREE.Group(), view = new THREE.Group();
    homeG.position.set(HOME.x, 0, HOME.z);
    root.add(flatG, streetG, subG, homeG, view);
    const Mat = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .9, envMapIntensity: .3 }, o || {}));
    const Glow = (hex, k) => new THREE.MeshBasicMaterial({ color: C(hex).multiplyScalar(k || 1), toneMapped: false });
    const box = (g, w, h, d, m, x, y, z) => add(g, new THREE.BoxGeometry(w, h, d), m, x, y, z);
    const plane = (g, w, h, m, x, y, z, rx, ry) => { const p = add(g, new THREE.PlaneGeometry(w, h), m, x, y, z); p.rotation.set(rx || 0, ry || 0, 0, 'YXZ'); return p; };
    const tile = (t, rx, ry) => { const c = t.clone(); c.needsUpdate = true; c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(rx, ry); return c; };
    const hAt = z => z > STAIR_Z0 ? 0 : z > STAIR_Z1 ? DEEP * (STAIR_Z0 - z) / (STAIR_Z0 - STAIR_Z1) : DEEP;

    /* ---------- textures drawn here ---------- */
    const facadeTex = K.tex(256, 512, (g, w, h) => {
      // one 6 m bay of a six-storey block: two windows a floor, concrete bands, a few curtains and plants
      g.fillStyle = '#c9c2b4'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) { const v = 150 + rnd(0, 70) | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 12},${rnd(.05, .14)})`; g.fillRect(rnd(0, w), rnd(0, h), rnd(1, 4), rnd(1, 6)); }
      const fl = h / 6;
      for (let f = 0; f < 6; f++) {
        const y0 = f * fl; g.fillStyle = 'rgba(90,86,78,.35)'; g.fillRect(0, y0 + fl - 7, w, 7);
        [26, 140].forEach(x => {
          const wy = y0 + 18, ww = 90, wh = fl - 38, gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, '#7f93a0'); gr.addColorStop(1, '#3a4650'); g.fillStyle = '#e6e0d4'; g.fillRect(x - 4, wy - 4, ww + 8, wh + 10);
          g.fillStyle = gr; g.fillRect(x, wy, ww, wh); g.fillStyle = 'rgba(230,226,214,.9)'; g.fillRect(x + ww / 2 - 2, wy, 4, wh); g.fillRect(x, wy + wh * .35, ww, 3);
          if (Math.random() < .45) { g.fillStyle = Math.random() < .5 ? 'rgba(238,228,206,.85)' : 'rgba(196,182,160,.85)'; g.fillRect(x + 2, wy + 2, ww * rnd(.2, .45), wh - 4); }
          g.fillStyle = 'rgba(70,66,60,.5)'; g.fillRect(x - 6, wy + wh + 4, ww + 12, 5);
          if (Math.random() < .2) { g.fillStyle = '#4e6a3e'; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(x + rnd(4, ww - 4), wy + wh - rnd(0, 8), rnd(4, 9), 0, 7); g.fill(); } }
        });
      }
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(60,56,48,${rnd(.03, .09)})`; g.fillRect(rnd(0, w), rnd(0, h), rnd(2, 5), rnd(30, 160)); }
    });
    const shutterTex = K.tex(256, 128, (g, w, h) => { g.fillStyle = '#9ea2a0'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 6) { g.fillStyle = 'rgba(40,44,44,.35)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, y + 2, w, 1); } for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(70,60,50,${rnd(.03, .1)})`; g.fillRect(rnd(0, w), rnd(0, h), rnd(2, 30), rnd(1, 4)); } g.fillStyle = 'rgba(30,30,30,.5)'; g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h); });
    const paveTex = K.tex(256, 256, (g, w) => { g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, w, w); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = rnd(-10, 10) | 0; g.fillStyle = `rgb(${182 + v},${179 + v},${170 + v})`; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); } for (let i = 0; i < 900; i++) { const v = rnd(120, 220) | 0; g.fillStyle = `rgba(${v},${v},${v},.15)`; g.fillRect(rnd(0, w), rnd(0, w), 2, 2); } });
    const asphaltTex = K.tex(256, 256, (g, w) => { g.fillStyle = '#56585a'; g.fillRect(0, 0, w, w); for (let i = 0; i < 5000; i++) { const v = rnd(50, 140) | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(rnd(0, w), rnd(0, w), rnd(1, 2.5), rnd(1, 2.5)); } for (let i = 0; i < 12; i++) { g.strokeStyle = 'rgba(30,30,30,.25)'; g.lineWidth = rnd(1, 2); g.beginPath(); let x = rnd(0, w), y = rnd(0, w); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rnd(-20, 20); y += rnd(-20, 20); g.lineTo(x, y); } g.stroke(); } });
    const wallTileTex = K.tex(256, 256, (g, w) => { g.fillStyle = '#9aa29e'; g.fillRect(0, 0, w, w); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { const v = rnd(-8, 8) | 0; g.fillStyle = `rgb(${222 + v},${230 + v},${224 + v})`; g.fillRect(x * 32 + 1, y * 16 + 1, 30, 14); } for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(90,96,80,${rnd(.03, .08)})`; g.beginPath(); g.arc(rnd(0, w), rnd(0, w), rnd(4, 26), 0, 7); g.fill(); } });
    const stoneTex = K.tex(256, 256, (g, w) => { g.fillStyle = '#8f908c'; g.fillRect(0, 0, w, w); for (let i = 0; i < 4000; i++) { const v = rnd(90, 210) | 0; g.fillStyle = `rgba(${v},${v},${v - 6},.3)`; g.fillRect(rnd(0, w), rnd(0, w), rnd(1, 3), rnd(1, 3)); } g.fillStyle = 'rgba(40,40,40,.4)'; for (let x = 0; x < w; x += 128) g.fillRect(x, 0, 2, w); for (let y = 0; y < w; y += 128) g.fillRect(0, y, w, 2); });
    const plasterTex = K.tex(256, 256, (g, w) => { g.fillStyle = '#e8e2d6'; g.fillRect(0, 0, w, w); for (let i = 0; i < 1800; i++) { const v = rnd(205, 245) | 0; g.fillStyle = `rgba(${v},${v - 3},${v - 9},.25)`; g.fillRect(rnd(0, w), rnd(0, w), rnd(1, 4), rnd(1, 4)); } });
    const curtainTex = K.tex(256, 256, (g, w, h) => { for (let x = 0; x < w; x++) { const v = 214 + Math.sin(x / w * Math.PI * 9) * 34 + Math.sin(x / w * 41) * 7; g.fillStyle = `rgb(${v | 0},${(v - 10) | 0},${(v - 30) | 0})`; g.fillRect(x, 0, 1, h); } });
    const pleatTex = K.tex(128, 64, (g, w, h) => { g.fillStyle = '#b4d4ea'; g.fillRect(0, 0, w, h); [18, 32, 46].forEach(y => { g.fillStyle = 'rgba(90,130,160,.35)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, y + 2, w, 1); }); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, 4, w, 3); });
    const bandTex = K.tex(512, 128, (g, w, h) => {
      // the top edge of your own mask, just under the eyes: a soft arch over the nose
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d4e8f4'); gr.addColorStop(1, '#8fb8d4'); g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, h); g.lineTo(0, 62); g.bezierCurveTo(140, 58, 200, 14, 256, 12); g.bezierCurveTo(312, 14, 372, 58, 512, 62); g.lineTo(512, h); g.closePath(); g.filter = 'blur(5px)'; g.fill(); g.filter = 'none';
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(80,120,150,.25)'; [74, 96].forEach(y => g.fillRect(0, y, w, 3)); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(150, 26, 212, 4);
    });
    const blob = K.tex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(.5, 'rgba(255,255,255,.3)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    const screenTex = K.tex(512, 320, (g, w, h) => {
      // an online class: a grid of small cameras, the teacher speaking top left, a toolbar of round buttons
      g.fillStyle = '#1b1f25'; g.fillRect(0, 0, w, h);
      const bgs = ['#c9b9a2', '#9fb3c4', '#b7c2a6', '#d1b7b0', '#a9a3bd', '#c4c0b3', '#8f9ea8', '#bfae94', '#a7b8b0'];
      const skins = ['#f0c8a8', '#d8a580', '#b07a55', '#e8bc98', '#c48a62'];
      const tw = 152, th = 86, gx = 12, gy = 10;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        const i = r * 3 + c, x = 16 + c * (tw + gx), y = 14 + r * (th + gy);
        if (i === 5 || i === 7) { g.fillStyle = '#2b3038'; g.fillRect(x, y, tw, th); g.fillStyle = '#58606c'; g.beginPath(); g.arc(x + tw / 2, y + th / 2 - 6, 13, 0, 7); g.fill(); g.beginPath(); g.ellipse(x + tw / 2, y + th / 2 + 22, 24, 14, 0, Math.PI, 0); g.fill(); continue; }
        g.fillStyle = bgs[i]; g.fillRect(x, y, tw, th);
        if (i === 0) { g.fillStyle = '#eef0ee'; g.fillRect(x + 10, y + 8, tw - 20, 40); g.strokeStyle = '#7a8a9a'; g.lineWidth = 2; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x + 18, y + 18 + k * 10); g.lineTo(x + 18 + rnd(40, 100), y + 18 + k * 10); g.stroke(); } }
        g.fillStyle = ['#2c3e5a', '#5a3a3a', '#3a5a4a', '#e4e0d8', '#4a4a58', '#7a5a3a'][i % 6]; g.beginPath(); g.ellipse(x + tw / 2, y + th + 4, 40, 26, 0, Math.PI, 0); g.fill();
        g.fillStyle = skins[i % 5]; g.beginPath(); g.arc(x + tw / 2, y + th / 2 + 2, 17, 0, 7); g.fill();
        g.fillStyle = ['#1a1410', '#3a2618', '#111', '#5a3a20', '#222'][i % 5]; g.beginPath(); g.arc(x + tw / 2, y + th / 2 - 4, 18, Math.PI * 1.05, Math.PI * 1.95); g.fill();
        if (i === 0) { g.strokeStyle = '#46d07a'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, tw - 4, th - 4); }
      }
      g.fillStyle = '#121519'; g.fillRect(0, h - 26, w, 26); ['#e8eaec', '#e8eaec', '#e8eaec', '#e8eaec', '#e0483e'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(w / 2 - 80 + i * 40, h - 13, 7, 0, 7); g.fill(); });
    });
    const calTex = K.tex(256, 320, (g, w, h) => {
      // a wall calendar: a plain picture on top, then every day crossed out in red
      g.fillStyle = '#f6f3ec'; g.fillRect(0, 0, w, h);
      const sky = g.createLinearGradient(0, 0, 0, 110); sky.addColorStop(0, '#9cc0d8'); sky.addColorStop(1, '#e6eef0'); g.fillStyle = sky; g.fillRect(10, 10, w - 20, 100);
      g.fillStyle = '#7a9a6a'; g.beginPath(); g.moveTo(10, 110); g.quadraticCurveTo(80, 60, 150, 90); g.quadraticCurveTo(200, 70, w - 10, 95); g.lineTo(w - 10, 110); g.fill();
      const cw = (w - 20) / 7, ch = 34; g.strokeStyle = '#c9c4b8'; g.lineWidth = 1;
      for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) { const x = 10 + c * cw, y = 124 + r * ch; g.strokeRect(x, y, cw, ch); if (r * 7 + c < 31) { g.strokeStyle = '#c8282a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 6, y + 6); g.lineTo(x + cw - 6, y + ch - 6); g.moveTo(x + cw - 6, y + 6); g.lineTo(x + 6, y + ch - 6); g.stroke(); g.strokeStyle = '#c9c4b8'; g.lineWidth = 1; } }
    });

    const anims = [];
    const L1 = new THREE.PointLight(0xffffff, 0, 8, 1.6), L2 = new THREE.PointLight(0xffffff, 0, 8, 1.6), L3 = new THREE.PointLight(0xffffff, 0, 8, 1.6);
    root.add(L1, L2, L3);

    /* =================== the flat: bedroom, kitchen, front door =================== */
    const flat = { door: null, curtains: [], beams: [], steam: [], spoon: null };
    {
      const F = flatG, wallM = Mat('#efe7da', { map: tile(plasterTex, 2, 1) }), floorM = Mat('#a07a56', { map: tile(K.T.floor, 3, 8), roughness: .6 });
      const W2 = 2.4, Z1 = 3, ZF = -11, H = 2.7;
      plane(F, W2 * 2, Z1 - ZF, floorM, 0, 0, (Z1 + ZF) / 2, -Math.PI / 2).userData.noCast = 1;
      plane(F, W2 * 2, Z1 - ZF, Mat('#f4efe6'), 0, H, (Z1 + ZF) / 2, Math.PI / 2).userData.noCast = 1;
      [-1, 1].forEach(s => plane(F, Z1 - ZF, H, wallM, s * W2, H / 2, (Z1 + ZF) / 2, 0, -s * Math.PI / 2));
      plane(F, W2 * 2, H, wallM, 0, H / 2, Z1, 0, Math.PI);
      // partition with a doorway between the bedroom and the kitchen; front wall with the front door
      [[-1, -3.2], [1, -3.2], [-1, ZF], [1, ZF]].forEach(([s, z]) => { const w = W2 - .6; box(F, w, H, .12, wallM, s * (.6 + w / 2), H / 2, z); });
      box(F, 1.2, H - 2.12, .12, wallM, 0, 2.12 + (H - 2.12) / 2, -3.2); box(F, 1.2, H - 2.2, .12, wallM, 0, 2.2 + (H - 2.2) / 2, ZF);
      // bedroom: the bed against the back wall, a window with thin cream curtains glowing in the sunrise
      const bed = K.thing('bed', '#d9cdb8'); if (bed) { bed.position.set(0, 0, 1.95); bed.rotation.y = Math.PI; F.add(bed); }
      box(F, .45, .5, .4, Mat('#8a6a4a'), -1.2, .25, 2.6); box(F, .9, 2, .55, Mat('#9a7a58'), -2.05, 1, -1.6);
      const winM = Glow('#ffe3b0', 1.5 * HDR);
      [[.85, -6.15]].length;
      const curtM = new THREE.MeshStandardMaterial({ color: C('#f4e8d0'), map: curtainTex, emissive: C('#ffcf8a'), emissiveIntensity: .75, emissiveMap: curtainTex, side: THREE.DoubleSide, roughness: .9 });
      function window_(z, w, h) {
        plane(F, w, h, winM, W2 - .015, 1.45, z, 0, -Math.PI / 2);
        [-1, 1].forEach(s => { const c = plane(F, w * .47, h + .3, curtM, W2 - .08, 1.5, z + s * w * .29, 0, -Math.PI / 2); flat.curtains.push(c); });
        box(F, .08, .06, w + .4, Mat('#e8e0d0'), W2 - .06, 1.45 + h / 2 + .2, z);
        // a slant of light from the window across the room
        const beam = new THREE.Mesh(new THREE.PlaneGeometry(w * .9, 3.2), new THREE.MeshBasicMaterial({ map: blob, color: C('#ffd9a0'), transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.set(W2 - 1.25, 1.05, z); beam.rotation.set(0, Math.PI / 2, -.95); F.add(beam); flat.beams.push(beam); beam.userData.noCast = 1;
      }
      window_(.9, 1.4, 1.3); window_(-6.1, 1.5, 1.25);
      // kitchen: the table by the window with a simple breakfast; a counter, a fridge
      const TX = 1.72, TZ = -6.1, ty = .76, woodM = Mat('#6e4424', { roughness: .45 }), white = Mat('#f3f0ea', { roughness: .35 });
      add(F, new THREE.CylinderGeometry(.48, .48, .04, 40), woodM, TX, ty - .02, TZ); add(F, new THREE.CylinderGeometry(.05, .07, ty - .04, 16), woodM, TX, (ty - .04) / 2, TZ); add(F, new THREE.CylinderGeometry(.26, .28, .03, 24), woodM, TX, .015, TZ);
      const chair = K.thing('chair', '#7a5434'); if (chair) { chair.position.set(TX - .78, 0, TZ); chair.rotation.y = Math.PI / 2; F.add(chair); }
      const bx = TX - .1, bz = TZ - .02;
      add(F, new THREE.LatheGeometry([[0, 0], [.04, 0], [.055, .01], [.078, .045], [.082, .068], [.079, .07]].map(p => new THREE.Vector2(p[0], p[1])), 28), new THREE.MeshStandardMaterial({ color: C('#ece8e0'), roughness: .3, side: THREE.DoubleSide }), bx, ty, bz);
      add(F, new THREE.CircleGeometry(.074, 24), Mat('#e6d6bc', { roughness: .6 }), bx, ty + .056, bz).rotation.x = -Math.PI / 2;
      for (let i = 0; i < 9; i++) add(F, new THREE.SphereGeometry(.009, 10, 8), Mat('#262a44', { roughness: .3 }), bx + rnd(-.03, .03), ty + .06, bz + rnd(-.03, .03));
      add(F, new THREE.CylinderGeometry(.022, .016, .035, 16), white, TX + .16, ty + .018, TZ - .2); const egg = add(F, new THREE.SphereGeometry(.024, 16, 12), Mat('#d9b48a', { roughness: .45 }), TX + .16, ty + .055, TZ - .2); egg.scale.set(1, 1.3, 1);
      add(F, new THREE.CylinderGeometry(.034, .03, .13, 20, 1, true), new THREE.MeshStandardMaterial({ color: C('#ffffff'), transparent: true, opacity: .35, roughness: .05, side: THREE.DoubleSide }), TX - .05, ty + .065, TZ + .2);
      add(F, new THREE.CylinderGeometry(.031, .028, .1, 20), Mat('#fbfaf6', { roughness: .4 }), TX - .05, ty + .051, TZ + .2);
      for (let i = 0; i < 5; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: blob, color: C('#ffffff'), transparent: true, opacity: 0, depthWrite: false })); s.userData.ph = i / 5; F.add(s); flat.steam.push(s); }
      flat.bowl = V3(bx, ty, bz);
      box(F, .62, .9, 2.4, Mat('#e4ddd0', { roughness: .5 }), -2.07, .45, -6.4); box(F, .64, .04, 2.42, Mat('#7a7068', { roughness: .4 }), -2.07, .92, -6.4);
      box(F, .7, 1.8, .66, Mat('#eeeeea', { roughness: .35 }), -2.03, .9, -8.3);
      box(F, .4, .3, .02, Mat('#6a7a5a'), 2.38, 1.6, -8.6).rotation.y = Math.PI / 2;
      // the front door; a coat hook
      const door = K.thing('door', '#6e5640'); if (door) { door.position.set(0, 0, ZF + .07); F.add(door); flat.door = door; }
          }

    /* =================== the street =================== */
    const people = [];
    {
      const S = streetG, gnd = [];
      const pave = Mat('#a2a5a2', { map: tile(paveTex, 1, 1), roughness: .95 }), road = Mat('#5a5c5e', { map: tile(asphaltTex, 1, 1), roughness: .95 });
      const strip = (x0, x1, z0, z1, y, m, rep) => { const p = plane(S, x1 - x0, z0 - z1, m.clone(), (x0 + x1) / 2, y, (z0 + z1) / 2, -Math.PI / 2); if (m.map) { p.material.map = tile(m.map, (x1 - x0) / rep, (z0 - z1) / rep); } p.userData.noCast = 1; gnd.push(p); return p; };
      strip(1.6, 8.6, -11, -190, -.12, road, 4);
      strip(8.6, 12.4, 10, -190, 0, pave, 1.6);
      const grassTex = K.tex(256, 256, (g, w) => { g.fillStyle = '#56683e'; g.fillRect(0, 0, w, w); for (let i = 0; i < 7000; i++) { const v = rnd(-30, 30) | 0; g.fillStyle = `rgba(${70 + v},${96 + v},${52 + v},.55)`; g.fillRect(rnd(0, w), rnd(0, w), rnd(1, 2), rnd(2, 5)); } });
      const grass = Mat('#6a7c50', { map: tile(grassTex, 1, 1), roughness: 1 });
      strip(-2.4, .3, -11, STAIR_Z0, 0, pave, 1.6); strip(-2.4, -1.6, STAIR_Z0, -93, 0, pave, 1.6); strip(-2.4, .3, -93, -190, 0, pave, 1.6);
      strip(.3, 1.6, -11.6, STAIR_Z0, .01, grass, 2); strip(.3, 1.6, -93, -190, .01, grass, 2);
      strip(-3.4, -2.4, -11.6, -23, .01, grass, 2); strip(-3.4, -2.4, -35, -190, .01, grass, 2); strip(-3.4, -2.4, -23, -35, 0, pave, 1.6);
      strip(-60, -3.4, 10, -190, -.01, Mat('#8d8a82'), 4); strip(12.4, 60, 10, -190, -.01, Mat('#8d8a82'), 4);
      box(S, .2, .12, 201, Mat('#a9a69e'), 1.6, -.06, -90.5); box(S, .2, .12, 201, Mat('#a9a69e'), 8.6, -.06, -90.5);
      for (let z = -14; z > -188; z -= 7) { const m = plane(S, .14, 3.2, Glow('#d8d6cc', .8), 5.1, -.11, z, -Math.PI / 2); m.userData.noCast = 1; }
      // blocks of flats; shops on the ground floor, shutters down
      const plain = Mat('#b7b0a2'), roofM = Mat('#77736c'), balcM = Mat('#d6cfbf', { roughness: .85 });
      function block(x0, x1, z0, z1, floors, face, shops) {
        const w = x1 - x0, d = z0 - z1, h = floors * 3.08, len = face === 'x+' || face === 'x-' ? d : w;
        const fm = Mat('#ffffff', { map: tile(facadeTex, len / 6, 1), roughness: .92 }), mats = [plain, plain, roofM, plain, plain, plain];
        mats[{ 'x+': 0, 'x-': 1, 'z+': 4, 'z-': 5 }[face]] = fm;
        const b = add(S, new THREE.BoxGeometry(w, h, d), mats, (x0 + x1) / 2, h / 2, (z0 + z1) / 2);
        if (face === 'x+' || face === 'x-') {
          // a balcony in every bay above the ground floor: slab, front and side walls, merged into one mesh
          const sg = face === 'x+' ? 1 : -1, xf = face === 'x+' ? x1 : x0, parts = [];
          for (let f = 1; f < floors; f++) for (let zc = z0 - 3; zc > z1 + 1.5; zc -= 6) {
            const y = f * 3.08;
            const add3 = (bw, bh, bd, x, yy, z) => { const gz = new THREE.BoxGeometry(bw, bh, bd); gz.translate(x, yy, z); parts.push(gz); };
            add3(1.0, .12, 2.7, xf + sg * .5, y, zc); add3(.07, .95, 2.7, xf + sg * .97, y + .5, zc); add3(1.0, .95, .07, xf + sg * .5, y + .5, zc - 1.32); add3(1.0, .95, .07, xf + sg * .5, y + .5, zc + 1.32);
          }
          if (parts.length) add(S, K.mergeGeos(parts), balcM);
        }
        if (shops) {
          const n = Math.max(1, Math.round(len / 5.5)), sl = len / n, sx = face === 'x+' ? x1 + .16 : x0 - .16;
          for (let i = 0; i < n; i++) {
            const zc = z0 - sl * (i + .5);
            box(S, .3, 3.15, sl - .45, Mat('#9b9e9c', { map: tile(shutterTex, 1, 2), metalness: .3, roughness: .6 }), sx, 1.58, zc);
            box(S, .34, .62, sl - .2, Mat(K.pick(['#6d7a80', '#8a7460', '#6a7462', '#7d6a6a', '#5e6a78'])), sx + (face === 'x+' ? .03 : -.03), 3.5, zc);
          }
        }
        return b;
      }
      block(-9, 9, 6.5, -11, 6, 'z-'); block(9, 24, 6.5, -11, 6, 'z-');
      block(-15, -3.4, -11.4, -22.6, 6, 'x+'); block(-30, -15.5, -21, -36, 7, 'x+');
      block(-15, -3.4, -35.8, -55.4, 6, 'x+', true); block(-15, -3.4, -56, -76.5, 6, 'x+', true); block(-15, -3.4, -80, -112, 6, 'x+', true); block(-15, -3.4, -113, -170, 6, 'x+', true);
      block(12.4, 24, -11.2, -40, 6, 'x-', true); block(12.4, 24, -41, -70, 7, 'x-'); block(12.4, 24, -71, -100, 6, 'x-', true); block(12.4, 24, -101, -170, 6, 'x-', true);
      block(-40, 40, -176, -190, 7, 'z+');
      // the door we came out of, from outside: a little canopy and a step
      box(S, 2.2, .1, 1.3, Mat('#8f8a80'), 0, 2.65, -11.6); box(S, 2, .1, 1, Mat('#a7a39a'), 0, .05, -11.55);
      // the playground in the gap between the blocks: a swing and a slide, nobody there
      const PG = new THREE.Group(); PG.position.set(-9.4, 0, -29); S.add(PG);
      plane(PG, 11, 12, Mat('#8a5a4a', { roughness: 1 }), 0, .015, 0, -Math.PI / 2).userData.noCast = 1;
      const rail = Mat('#4f6e5a', { metalness: .3, roughness: .6 });
      box(PG, .05, .05, 12, rail, 5.9, .9, 0); box(PG, .05, .05, 12, rail, 5.9, .45, 0); for (let z = -6; z <= 6; z += 1.2) box(PG, .06, .95, .06, rail, 5.9, .47, z);
      const steel = Mat('#c84a3a', { metalness: .4, roughness: .5 }), chainM = Mat('#9a9c9e', { metalness: .8, roughness: .35 });
      [-1, 1].forEach(s => [-1, 1].forEach(k => { const p = add(PG, new THREE.CylinderGeometry(.04, .04, 2.6, 10), steel, -1.2 + s * 1.7, 1.25, -2.4 + k * .45); p.rotation.x = -k * .18; }));
      add(PG, new THREE.CylinderGeometry(.045, .045, 3.6, 10), steel, -1.2, 2.5, -2.4).rotation.z = Math.PI / 2;
      [-.75, .75].forEach(x => { [-.18, .18].forEach(dz => add(PG, new THREE.CylinderGeometry(.008, .008, 1.95, 6), chainM, -1.2 + x, 1.52, -2.4 + dz)); box(PG, .5, .04, .2, Mat('#2a2a2a'), -1.2 + x, .55, -2.4); });
      const slideM = Mat('#e0b040', { roughness: .4, metalness: .2 });
      box(PG, 1, .08, 1, Mat('#3a6aa8'), -1.4, 1.5, 2.4); [-1, 1].forEach(s => [-1, 1].forEach(k => box(PG, .06, 1.5, .06, Mat('#3a6aa8'), -1.4 + s * .45, .75, 2.4 + k * .45)));
      const sl = box(PG, .7, .05, 2.9, slideM, -1.4, .82, .55); sl.rotation.x = -.6; [-1, 1].forEach(s => { const r = box(PG, .05, .16, 2.9, slideM, -1.4 + s * .37, .9, .55); r.rotation.x = -.6; });
      for (let i = 0; i < 6; i++) box(PG, .7, .04, .12, Mat('#3a6aa8'), -1.4, .25 * i + .2, 3 + .05);
      // trees along the kerb, street lamps, benches, two parked cars; no traffic
      const tree = (x, z, s) => { const id = Math.random() < .5 ? 'tree_oak_1' : 'tree_oak_2', t = K.MODELS[id] ? K.modelGroup(id, s || .62) : null; if (t) { t.position.set(x, 0, z); t.rotation.y = rnd(0, 6.3); S.add(t); return t; } const g = new THREE.Group(); add(g, new THREE.CylinderGeometry(.16, .22, 4, 8), Mat('#6a5a48'), 0, 2, 0); const c = add(g, new THREE.SphereGeometry(2.6, 14, 10), Mat('#5f7a46'), 0, 5.4, 0); c.scale.y = .8; g.position.set(x, 0, z); S.add(g); return g; };
      tree(-1.6, -15.2, .7); tree(1.2, -17.4, .66);
      for (let z = -25; z > -175; z -= 8.5) { if (z < STAIR_Z0 + 3 && z > -95) continue; tree(1.15, z + rnd(-.6, .6)); }
      for (let z = -15; z > -175; z -= 8.5) tree(9.1, z + rnd(-.6, .6));
      for (let z = -21; z > -175; z -= 17) { const l = K.thing('streetlamp'); if (l) { l.position.set(1.35, 0, z); l.rotation.y = Math.PI / 2; S.add(l); } }
      const bench = (x, z, ry) => { const b = K.thing('bench'); if (b) { b.position.set(x, 0, z); b.rotation.y = ry; S.add(b); } else { const g = new THREE.Group(); box(g, 1.6, .06, .45, Mat('#7a5a3a'), 0, .45, 0); box(g, 1.6, .4, .05, Mat('#7a5a3a'), 0, .7, -.2); [-1, 1].forEach(s => box(g, .06, .45, .4, Mat('#333'), s * .7, .22, 0)); g.position.set(x, 0, z); g.rotation.y = ry; S.add(g); } };
      bench(-2.9, -18.5, Math.PI / 2); bench(-2.9, -44, Math.PI / 2); bench(-2.9, -64.5, Math.PI / 2); bench(-11, -33.4, 0); bench(11.8, -30, -Math.PI / 2); bench(11.8, -58, -Math.PI / 2);
      [[3.0, -31, '#5a6470'], [3.0, -69, '#8a8a86'], [7.2, -46, '#3a4048']].forEach(([x, z, c]) => { const car = K.thing('car', c); if (car) { car.position.set(x, -.12, z); car.rotation.y = x > 5 ? Math.PI : 0; S.add(car); } });
      // the subway entrance: stairs down in the pavement, a canopy, a plain lit panel
      const tileM = Mat('#e4ece6', { map: tile(wallTileTex, 1, 1), roughness: .4 });
      [-1, 1].forEach(s => { const w = plane(S, 14, 7, tileM.clone(), s * 1.65, -2.6 - .9, -86, 0, -s * Math.PI / 2); w.material.map = tile(wallTileTex, 14 / 2, 7 / 2); box(S, .2, 1, 14.4, Mat('#9c9a92'), s * 1.75, .5, -86); });
      box(S, 3.7, 1, .2, Mat('#9c9a92'), 0, .5, -93.1);
      box(S, 3.3, .25, 9, Mat('#6e6c66'), 0, -.13, -88.5);
      box(S, 4.6, .08, 5.8, new THREE.MeshStandardMaterial({ color: C('#bcd2d8'), transparent: true, opacity: .45, roughness: .1, metalness: .2 }), 0, 3, -81.3).userData.noCast = 1;
      [[-2.1, -78.6], [2.1, -78.6], [-2.1, -84], [2.1, -84]].forEach(([x, z]) => box(S, .1, 3, .1, Mat('#5a5e62', { metalness: .6, roughness: .4 }), x, 1.5, z));
      box(S, .12, 2.6, .12, Mat('#5a5e62', { metalness: .6 }), -2.4, 1.3, -78.1); box(S, .5, .5, .08, Glow('#dff2ff', 1.6 * HDR), -2.4, 2.75, -78.1);
      // the people: everyone in a light-blue mask, two metres apart or more
      const coats = ['#4a5058', '#6b6458', '#3c4a5c', '#7a6f62', '#2f3540', '#5d6b5f', '#5a4a44', '#8a8476'], hairs = ['#141010', '#241a14', '#2a2220', '#3a2c22', '#8a8a88'];
      const maskM = new THREE.MeshStandardMaterial({ color: C('#bcdcf0'), map: pleatTex, roughness: .9, side: THREE.DoubleSide });
      const maskG = new THREE.SphereGeometry(.125, 20, 10, Math.PI / 2 - 1.15, 2.3, 1.5, 1.08);
      const PEOPLE = [[-1.95, -38.5, 'stand', Math.PI / 2], [10.3, -41, 'walk', 0, .5], [-2.0, -43.5, 'stand', Math.PI / 2 + .4], [10.6, -47.5, 'stand', -Math.PI / 2],
        [-2.05, -50.8, 'stand', Math.PI], [10.1, -55.6, 'walk', Math.PI, .55], [-1.95, -61, 'stand', Math.PI / 2 - .3], [10.4, -64.5, 'stand', -Math.PI / 2 + .3],
        [-2.0, -70, 'stand', Math.PI], [10.0, -73, 'walk', 0, .45], [11.2, -36, 'stand', -Math.PI / 2], [-1.9, -74.8, 'stand', Math.PI / 2],
        [-1.85, -64, 'pass', 0], [-.85, -52, 'pass', Math.PI]];
      PEOPLE.forEach(([x, z, kind, ry, v], i) => {
        const a = K.human({ shirt: coats[i % coats.length], hair: hairs[i % hairs.length], coat: Math.random() < .75 ? 1 : 0, long: Math.random() < .35 ? 1 : 0, h: rnd(.95, 1.04) });
        const m = add(a.up, maskG, maskM, 0, 1.712, .006); m.scale.set(1.04, 1.16, 1.3);
        [-1, 1].forEach(s => { const lp = add(a.up, new THREE.TorusGeometry(.03, .003, 4, 12, Math.PI), Mat('#e8f0f4'), s * .112, 1.712, -.005); lp.rotation.y = s * Math.PI / 2; });
        if (kind !== 'walk') a.arms.forEach((arm, k) => { arm.userData.pose = 1; arm.rotation.x = .12; arm.rotation.z = (k ? 1 : -1) * -.06; const hand = arm.children[2]; if (hand) hand.visible = false; });
        a.g.position.set(x, 0, z); a.g.rotation.y = ry; S.add(a.g);
        people.push({ a, x, z, kind, ry, v: v || .5, ph: rnd(0, 6), turn: 0, z0: z });
      });
      gnd.forEach(p => { p.receiveShadow = true; });
    }

    /* =================== the subway station, underground =================== */
    const sub = { walls: [], lights: [], glim: null };
    {
      const U = subG, y0 = DEEP, yT = DEEP - 1.2, yC = -1.9, Z1 = -93, Z2 = -145;
      const tileM = (rx, ry) => Mat('#e6eee8', { map: tile(wallTileTex, rx, ry), roughness: .35 });
      const steps = [];
      for (let i = 0; i < 30; i++) { const gz = new THREE.BoxGeometry(3.3, .18, .36); gz.translate(0, -(i + .5) * .18, STAIR_Z0 - (i + .5) * (10 / 30)); steps.push(gz); }
      add(U, K.mergeGeos(steps), Mat('#9c9a94', { roughness: .8 }));
      [-1, 1].forEach(s => box(U, .06, .06, 10.4, Mat('#c0c4c6', { metalness: .8, roughness: .3 }), s * 1.5, -2.7 + .9, -84).rotation.x = Math.atan2(5.4, 10));
      plane(U, 3.3, 4.2, Mat('#8f8f8a', { map: tile(stoneTex, 1, 1.5) }), 0, y0 + .001, -91, -Math.PI / 2);
      // the hall: platform, track, tiled walls, a low ceiling with long lights
      plane(U, 7.3, Z1 - Z2, Mat('#8f908c', { map: tile(stoneTex, 3, 20) }), -.85, y0, (Z1 + Z2) / 2, -Math.PI / 2).userData.noCast = 1;
      plane(U, .26, Z1 - Z2, Glow('#e2bf2a', .9), 2.47, y0 + .004, (Z1 + Z2) / 2, -Math.PI / 2);
      plane(U, Z1 - Z2, 1.2, Mat('#5e5e5a'), 2.8, y0 - .6, (Z1 + Z2) / 2, 0, Math.PI / 2);
      plane(U, 5, 200, Mat('#3a3834', { map: tile(stoneTex, 2, 60), roughness: 1 }), 5.3, yT, -120, -Math.PI / 2);
      [4.55, 6.05].forEach(x => box(U, .07, .15, 200, Mat('#8c8e90', { metalness: .85, roughness: .3 }), x, yT + .2, -120));
      { const n = 300, im = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, .1, .22), Mat('#4a4642'), n), m4 = new THREE.Matrix4(); for (let i = 0; i < n; i++) im.setMatrixAt(i, m4.makeTranslation(5.3, yT + .05, -20 - i * .65 - 60)); U.add(im); }
      const nearW = new THREE.Group(), farW = new THREE.Group(), ceil = new THREE.Group(); U.add(nearW, farW, ceil);
      plane(nearW, Z1 - Z2, yC - y0, tileM((Z1 - Z2) / 2, 2), -4.5, (y0 + yC) / 2, (Z1 + Z2) / 2, 0, Math.PI / 2);
      plane(farW, Z1 - Z2 + 2, yC - yT, tileM((Z1 - Z2) / 2, 2.4), 7.8, (yT + yC) / 2, (Z1 + Z2) / 2, 0, -Math.PI / 2);
      plane(ceil, 12.3, Z1 - Z2, Mat('#2a3032', { roughness: .9 }), 1.65, yC, (Z1 + Z2) / 2, Math.PI / 2).userData.noCast = 1;
      const blueM = Mat('#2f5f8c', { roughness: .35 });
      [y0 + 2.05, yC - .25].forEach(y => { box(nearW, .03, .2, Z1 - Z2, blueM, -4.485, y, (Z1 + Z2) / 2); box(farW, .03, .2, Z1 - Z2 + 2, blueM, 7.785, y, (Z1 + Z2) / 2); });
      sub.walls = [nearW, farW, ceil];
      // end walls: the corridor comes in at one end; a tunnel mouth over the track at both ends
      const endM = tileM(4, 2);
      [[-4.5, -1.6, y0, yC], [1.6, 2.8, y0, yC], [-1.6, 1.6, -2.9, yC], [2.8, 7.8, -2.4, yC]].forEach(([x0, x1, ya, yb]) => plane(U, x1 - x0, yb - ya, endM, (x0 + x1) / 2, (ya + yb) / 2, Z1, 0, Math.PI));
      [[-4.5, 2.8, y0, yC], [2.8, 7.8, -2.4, yC]].forEach(([x0, x1, ya, yb]) => plane(U, x1 - x0, yb - ya, endM, (x0 + x1) / 2, (ya + yb) / 2, Z2, 0, 0));
      plane(U, 3.3, 2.7, endM, 0, -1.55, Z1, 0, 0);
      const tunM = new THREE.MeshStandardMaterial({ color: C('#1a1c1c'), roughness: 1, side: THREE.BackSide });
      [[Z2, Z2 - 110], [Z1 + 40, Z1]].forEach(([a, b]) => add(U, new THREE.BoxGeometry(5, 4.4, a - b), tunM, 5.3, (yT + -2.4) / 2 + .1, (a + b) / 2));
      sub.glim = new THREE.Sprite(new THREE.SpriteMaterial({ map: blob, color: C('#fff2d8').multiplyScalar(3), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      sub.glim.scale.set(2.2, 1.4, 1); sub.glim.position.set(5.3, -4.6, Z2 - 100); U.add(sub.glim);
      // long fluorescent lights, a few benches along the wall, nobody
      const lm = Glow('#eaf6f4', 2.4 * HDR);
      for (let z = Z1 - 2; z > Z2 + 1; z -= 3.2) [-.8, 5.3].forEach(x => { const l = box(ceil, .14, .05, 1.5, lm, x, yC - .04, z); l.userData.noCast = 1; sub.lights.push(l); });
      const seatM = Mat('#2c5a9c', { roughness: .35 }), legM = Mat('#8a9092', { metalness: .7, roughness: .35 });
      [-100, -116, -126, -137].forEach(z => { box(nearW, .4, .05, 2.1, legM, -4.22, y0 + .4, z); for (let k = 0; k < 4; k++) { const zz = z - .78 + k * .52; box(nearW, .42, .05, .44, seatM, -4.15, y0 + .46, zz); box(nearW, .05, .42, .44, seatM, -4.38, y0 + .7, zz); } });
      [-104, -131].forEach(z => box(nearW, .05, .9, 1.4, Mat('#2e3438'), -4.47, y0 + 1.9, z));
      // the corridor's side walls and ceiling
      [-1, 1].forEach(s => plane(U, 4, 2.5, tileM(2, 1.2), s * 1.65, y0 + 1.25, -91, 0, -s * Math.PI / 2));
      plane(U, 3.3, 4, Mat('#4a4e50'), 0, -2.9, -91, Math.PI / 2);
      plane(U, 3.3, 10.6, Mat('#6a6c6a'), 0, -.25, -84.9, Math.PI / 2).userData.noCast = 1;
      U.scale.x = -1; // the clip's platform has the track on the left
    }

    /* =================== home, at the desk =================== */
    const home = {};
    {
      const R = homeG, W2 = 1.7, H = 2.6, wallM = Mat('#c9cdd0', { map: tile(plasterTex, 2, 1) });
      plane(R, W2 * 2, 3.6, Mat('#7a6048', { map: tile(K.T.floor, 1, 3), roughness: .6 }), 0, 0, .2, -Math.PI / 2);
      plane(R, W2 * 2, 3.6, Mat('#d8dadc'), 0, H, .2, Math.PI / 2);
      plane(R, W2 * 2, H, wallM, 0, H / 2, -1.6, 0, 0); plane(R, W2 * 2, H, wallM, 0, H / 2, 2, 0, Math.PI);
      plane(R, 3.6, H, wallM, -W2, H / 2, .2, 0, Math.PI / 2); plane(R, 3.6, H, wallM, W2, H / 2, .2, 0, -Math.PI / 2);
      const wood = Mat('#8a6a4e', { roughness: .55 });
      box(R, 1.4, .04, .7, wood, 0, .74, -1.22); [[-.66, -1.52], [.66, -1.52], [-.66, -.92], [.66, -.92]].forEach(([x, z]) => box(R, .04, .72, .04, wood, x, .36, z));
      const lap = new THREE.Group(); lap.position.set(0, .76, -1.12); R.add(lap);
      box(lap, .34, .016, .24, Mat('#9aa0a6', { metalness: .6, roughness: .35 }), 0, .008, 0);
      const lid = new THREE.Group(); lid.position.set(0, .016, -.12); lid.rotation.x = -.28; lap.add(lid);
      box(lid, .34, .22, .008, Mat('#9aa0a6', { metalness: .6, roughness: .35 }), 0, .11, -.004);
      plane(lid, .31, .194, new THREE.MeshBasicMaterial({ map: screenTex, color: C('#ffffff').multiplyScalar(1.15 * HDR), toneMapped: false }), 0, .113, .001);
      home.speak = plane(lid, .095, .052, new THREE.MeshBasicMaterial({ color: C('#46d07a').multiplyScalar(1.4), transparent: true, opacity: 0, toneMapped: false, depthWrite: false }), -.104, .185, .002);
      const cal = plane(R, .34, .425, Mat('#ffffff', { map: calTex, roughness: .8 }), .62, 1.42, -1.595);
      const calPrev = plane(R, .34, .2, Mat('#f1ede4', { roughness: .8 }), .62, 1.7, -1.585); calPrev.rotation.x = .25;
      box(R, .02, .02, .01, Mat('#333'), .62, 1.66, -1.59);
      plane(R, 1.2, 1.1, Glow('#a9b8c8', 1.25 * HDR), -W2 + .01, 1.5, -.3, 0, Math.PI / 2);
      plane(R, .7, 1.4, new THREE.MeshStandardMaterial({ color: C('#7d8aa0'), map: curtainTex, side: THREE.DoubleSide }), -W2 + .06, 1.45, -.65, 0, Math.PI / 2);
      add(R, new THREE.CylinderGeometry(.04, .036, .09, 18), Mat('#d8e0e6', { roughness: .3 }), .34, .805, -1.05);
      [0, 1, 2].forEach(i => box(R, .22, .035, .3, Mat(['#7a3a3a', '#3a5a7a', '#c8b47a'][i]), -.48, .778 + i * .036, -1.28).rotation.y = rnd(-.1, .1));
      const chair = K.thing('chair', '#3a3e44'); if (chair) { chair.position.set(0, 0, -.42); R.add(chair); }
    }

    /* =================== your hands, your bag, your mask (seen from inside your own eyes) =================== */
    const skinM = Mat('#e0b090', { roughness: .62 }), sleeveM = Mat('#3e4650', { roughness: .95 });
    function makeHand(side) {
      const g = new THREE.Group(), cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
      const palm = add(g, cap(.034, .045), skinM, 0, .055, 0); palm.scale.set(1.3, 1, .55);
      [-.026, -.009, .009, .026].forEach((x, i) => { const f = add(g, cap(.0092, [.045, .055, .058, .05][i]), skinM, x * side, .118 + [0, .008, .006, 0][i], 0); f.rotation.z = -x * side * 1.2; });
      const th = add(g, cap(.0105, .04), skinM, .038 * side, .06, .012); th.rotation.z = -side * .75;
      add(g, new THREE.CylinderGeometry(.04, .046, .32, 14), sleeveM, 0, -.17, 0);
      g.traverse(o => { if (o.isMesh) o.userData.noCast = 1; });
      view.add(g); g.visible = false; return g;
    }
    const handR = makeHand(1), handL = makeHand(-1);
    const spoon = new THREE.Group(); add(spoon, new THREE.CylinderGeometry(.004, .005, .15, 8), Mat('#d8dcde', { metalness: .9, roughness: .25 }), 0, .02, 0); const sb = add(spoon, new THREE.SphereGeometry(.016, 12, 8), Mat('#d8dcde', { metalness: .9, roughness: .25 }), 0, .1, 0); sb.scale.set(1, 1.4, .35); spoon.position.set(0, .07, .02); spoon.rotation.set(.3, 0, .9); handR.add(spoon); spoon.visible = false;
    const bag = new THREE.Group(); box(bag, .34, .26, .11, Mat('#2a3036', { roughness: 1 }), 0, -.13, 0); box(bag, .3, .07, .115, Mat('#232a30'), 0, -.04, .001); view.add(bag); bag.position.set(-.02, -.37, -.44); bag.rotation.set(.35, .25, .1);
    const strap = add(view, new THREE.BoxGeometry(.026, .004, 1), Mat('#1c2024', { roughness: .8 })); strap.visible = bag.visible = false;
    const sa = V3(), sbv = V3(), Z1v = V3(0, 0, 1);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(.34, .046), new THREE.MeshBasicMaterial({ map: bandTex, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: true }));
    band.position.set(0, -.0735, -.1); band.renderOrder = 5; view.add(band);
    const POSE = {
      none: { R: [.2, -.7, -.35, 0, 0, 0], L: [-.2, -.7, -.35, 0, 0, 0] },
      spoon: { R: [.12, -.17, -.42, -1.25, 0, .25] },
      strap: { R: [.17, -.19, -.4, -.35, -.2, .55] },
      push: { L: [-.1, -.08, -.5, -.25, Math.PI, .05] },
      open: { R: [.07, -.13, -.38, -1.5, 0, .25] },
      touch: { R: [.075, -.105, -.19, .35, -.3, .55] }
    };
    const handState = { R: 'none', L: 'none' };
    const tq = new THREE.Quaternion(), te = new THREE.Euler();
    function hands(dt, swing) {
      [['R', handR], ['L', handL]].forEach(([k, h]) => {
        const p = (POSE[handState[k]] && POSE[handState[k]][k]) || POSE.none[k], e = Math.min(1, dt * 5);
        h.position.lerp(V3(p[0], p[1] + (k === 'L' ? Math.sin(swing) * .01 : 0), p[2]), e); te.set(p[3], p[4], p[5]); tq.setFromEuler(te); h.quaternion.slerp(tq, e);
        h.visible = h.position.y > -.62;
      });
      // the bag hangs from the strap in your right hand and swings a little as you walk
      const holding = handState.R === 'strap'; bag.visible = strap.visible = holding && handR.visible;
      if (holding) {
        bag.position.set(-.02 + Math.sin(swing) * .01, -.37, -.44); bag.rotation.z = .1 + Math.sin(swing) * .05;
        sa.set(.06, .035, 0).applyQuaternion(handR.quaternion).add(handR.position); sbv.set(.09, -.17, .02).applyEuler(bag.rotation).add(bag.position);
        strap.position.copy(sa).add(sbv).multiplyScalar(.5); strap.scale.z = sa.distanceTo(sbv); strap.quaternion.setFromUnitVectors(Z1v, sbv.sub(sa).normalize());
      }
    }

    root.traverse(o => { if (o.isMesh) { o.castShadow = !o.userData.noCast; o.receiveShadow = true; } });
    band.castShadow = false;

    /* =================== the dream, moment by moment =================== */
    const ST = { ph: 'W', t: 0, age: 0, woke: false, door: 0, mask: 0, force: null, shot: -1, birdT: 0, clinked: 0, flick: 0 };
    const api = { key: 'masked-street', length: 117, group: root, speed: 1.25, tone: CLIP_TONE, indoor: true, noDrone: true,
      beats: CAPS.map((cap, i) => ({ at: CAP_AT[i], cap })), shot: 0 };
    function go(ph) { ST.ph = ph; ST.t = 0; }
    api.update = function (s) {
      const dt = s.dt; let jump = null; fx.lockMove = false; ST.t += dt;
      if (ST.force != null) { jump = ST.force; ST.force = null; return { jump }; }
      const ph = ST.ph;
      if (ph === 'W') {
        api.speed = 1.2;
        if (!ST.woke) { if (s.d > .002) { ST.woke = true; ST.t = 0; } else jump = 0; }
        if (ST.woke) { fx.lockMove = true; jump = smooth(0, WAKE_T, ST.t) * .6; if (ST.t >= WAKE_T) go('K'); }
      } else if (ph === 'K') { api.speed = 1.25; if (s.d >= BREAK_D) { go('B'); jump = BREAK_D; } }
      else if (ph === 'B') { fx.lockMove = true; jump = BREAK_D + smooth(0, 4, ST.t) * .3; if (ST.t >= 4.3) { go('D'); jump = DOOR_D0; } }
      else if (ph === 'D') { api.speed = 1.25; if (s.d >= SUN_D) { go('S'); jump = SUN_D; } }
      else if (ph === 'S') { fx.lockMove = true; jump = SUN_D + smooth(0, 4.6, ST.t) * .4; if (ST.t >= 5) go('T'); }
      else if (ph === 'T') { const z = Z0 - s.d; api.speed = z > STAIR_Z0 + 1 ? 2.1 : z > STAIR_Z1 ? 1.35 : 1.6; if (s.d >= WAIT_D) { go('R'); jump = WAIT_D; } }
      else if (ph === 'R') { fx.lockMove = true; jump = WAIT_D + smooth(0, 7, ST.t) * .6; if (ST.t >= 7.3) { go('H'); jump = HOME_D; } }
      else if (ph === 'H') { fx.lockMove = true; jump = HOME_D + smooth(0, 6.5, ST.t) * .8; if (ST.t >= 7.4) return { wake: WAKE, jump }; }
      return jump != null ? { jump } : null;
    };

    const lookNow = {}, tmpC = new THREE.Color(), tmpV = V3(), sunMorning = V3(-.34, .4, -.85).normalize(), sunGrey = V3(-.2, .75, -.6).normalize(), sunTop = V3(.15, 1, .1).normalize();
    function grade(L, s, sunDir) {
      // the clip's look; moving the tone slider away from "Clip" blends toward the engine's own tone palette
      const w = clamp((Math.abs(s.tone.t - CLIP_TONE) - .03) * 4, 0, 1), u = K.post, sk = K.skyU, cam = K.camera;
      const mixC = (target, col) => { tmpC.copy(target); target.copy(col).lerp(tmpC, w); };
      mixC(sk.top.value, L.skyTop); mixC(sk.bot.value, L.skyBot); mixC(sk.cloudCol.value, L.cloud);
      sk.cloud.value = lerp(L.cloudAmt, sk.cloud.value, w); sk.cdark.value = (L.cdark || 0) * (1 - w); sk.sunCol.value.copy(L.sunCol).multiplyScalar(1.4); sk.sunDir.value.copy(sunDir); sk.sunSize.value = .9; sk.night.value = 0;
      const fogC = K.scene.fog.color; mixC(fogC, L.fog); K.renderer.setClearColor(fogC); K.scene.fog.density = lerp(L.dens, K.scene.fog.density, w);
      mixC(K.hemi.color, L.hemiSky); mixC(K.hemi.groundColor, L.hemiGnd); K.hemi.intensity = lerp(L.hemi, K.hemi.intensity, w);
      mixC(K.sun.color, L.sunCol); K.sun.intensity = lerp(L.sun, K.sun.intensity, w); K.sun.shadow.radius = lerp(3, 7, smooth(1.5, .4, L.sun));
      const yaw = cam.rotation.y; K.sun.target.position.set(cam.position.x - Math.sin(yaw) * 10, cam.position.y - 1.6, cam.position.z - Math.cos(yaw) * 10); K.sun.position.copy(K.sun.target.position).addScaledVector(sunDir, 60);
      u.sat.value = lerp(L.sat, u.sat.value, w); u.con.value = lerp(L.con, u.con.value, w); u.vig.value = Math.min(1, lerp(L.vig, u.vig.value, w) + fx.heart * .15); u.grain.value = lerp(L.grain, u.grain.value, w);
      u.tint.value.set(lerp(L.tint[0], u.tint.value.x, w), lerp(L.tint[1], u.tint.value.y, w), lerp(L.tint[2], u.tint.value.z, w));
      u.expo.value = lerp(L.expo, u.expo.value, w); u.bloom.value = lerp(L.bloom, u.bloom.value, w); u.red.value = fx.red;
      // light shafts from the morning sun when it is on screen
      if (L.shafts > .01 && K.rays) { cam.updateMatrixWorld(); const sv = tmpV.copy(cam.position).addScaledVector(sunDir, 400).project(cam), on = sv.z < 1 ? 1 - smooth(.9, 1.5, Math.max(Math.abs(sv.x), Math.abs(sv.y))) : 0; u.shafts.value = on * L.shafts * (1 - w); u.shaftCol.value.set(L.sunCol.r, L.sunCol.g, L.sunCol.b); K.rays.sp.value.set(sv.x * .5 + .5, sv.y * .5 + .5); } else u.shafts.value = 0;
      K.stars.material.opacity = 0;
      if (cam.near !== L.near || cam.far !== L.far) { cam.near = L.near; cam.far = L.far; cam.updateProjectionMatrix(); }
    }
    function lights(set) { [L1, L2, L3].forEach((L, i) => { const v = set[i]; if (!v) { L.intensity = 0; return; } L.position.set(v[0], v[1], v[2]); L.color.set(v[3]); L.intensity = v[4]; L.distance = v[5] || 8; }); }
    function shotOf(ph, d) { return ph === 'W' || ph === 'K' ? 0 : ph === 'B' ? 1 : ph === 'D' ? 2 : ph === 'S' ? 3 : ph === 'T' ? (Z0 - d < STAIR_Z0 + 2 ? 6 : d < MASK_D ? 4 : 5) : ph === 'R' ? 6 : 7; }

    api.beforeRender = function (s) {
      const t = s.time, dt = s.dt, cam = K.camera, ph = ST.ph, d = s.d, z = Z0 - d;
      ST.age += dt;
      const shot = shotOf(ph, d); if (shot !== ST.shot) { ST.shot = shot; api.shot = shot; if (DW.on.shot) DW.on.shot(shot); }
      // the engine already placed a walking camera with its step bob, hand-held drift and the player's look; keep those
      const bx = cam.position.x, by = cam.position.y - K.EYE, rx = cam.rotation.x, ry = cam.rotation.y, rz = cam.rotation.z;
      let pos = V3(bx, K.EYE + by + hAt(z), z), pitch = 0, yaw = 0, roll = 0, fov = 72 + (s.speed > .3 ? 2 : 0), L = LOOKS.kitchen, sunDir = sunMorning;
      let inFlat = true, inStreet = false, inSub = false, inHome = false;
      handState.R = 'none'; handState.L = 'none';
      const swing = t * 6.5 * Math.min(1, s.speed);
      if (ph === 'W') {
        const u = ST.woke ? ST.t : 0, a = smooth(0, 1.5, u), b = smooth(1.6, WAKE_T, u), breath = Math.sin(t * 1.3) * .01 * (1 - b);
        const P0 = V3(-.15, .86, 2.3), P1 = V3(.05, 1.18, 1.6), P2 = V3(0, K.EYE, Z0 - smooth(0, WAKE_T, u) * .6);
        pos = P0.clone().lerp(P1, a).lerp(P2, b); pos.y += breath + by * b;
        pitch = lerp(lerp(.12, .04, a), 0, b); yaw = lerp(lerp(-1.0, -.85, a), 0, b); roll = lerp(.42, 0, a);
        fx.dark = Math.max(fx.dark, 1 - smooth(.1, 1.8, ST.age)); L = LOOKS.bed;
      } else if (ph === 'K') { L = mixLook(LOOKS.bed, LOOKS.kitchen, smooth(-2.6, -4, z), lookNow); }
      else if (ph === 'B') {
        const e = smooth(0, 1.1, ST.t); pos.lerp(V3(.98, 1.2, -6.1), e); pitch = -.6 * e; yaw = -Math.PI / 2 * e;
        if (ST.t > .7) handState.R = 'spoon'; spoon.visible = ST.t > .4;
        handR.position.y += Math.sin(Math.max(0, ST.t - 1) * 2.4) * .0025;
        fx.dark = Math.max(fx.dark, smooth(3.85, 4.3, ST.t));
      } else if (ph === 'D') {
        spoon.visible = false; handState.R = 'strap';
        if (d >= DOOR_OPEN_D) ST.door = Math.min(1, ST.door + dt / .9);
        if (d > DOOR_OPEN_D - .5 && d < DOOR_OPEN_D + .9) handState.L = 'push';
        L = mixLook(LOOKS.kitchen, LOOKS.morning, smooth(-10.3, -11.9, z) * .85 + ST.door * .15, lookNow);
        fx.dark = Math.max(fx.dark, 1 - smooth(0, .35, ST.t));
        inStreet = ST.door > 0;
      } else if (ph === 'S') {
        inFlat = z > -14; inStreet = true; L = LOOKS.morning;
        const tt = ST.t; pitch = smooth(.3, 1.8, tt) * .78 - smooth(2.1, 3.2, tt) * 1.22 + smooth(4.2, 5, tt) * .44; yaw = smooth(.3, 1.8, tt) * .18 - smooth(2.1, 3.2, tt) * .18;
        handState.R = tt > 2.2 && tt < 4.5 ? 'open' : tt >= 4.5 ? 'strap' : 'none';
      } else if (ph === 'T') {
        inFlat = z > -30; inStreet = z > -100; inSub = z < -70;
        const g = smooth(16, 40, d), down = smooth(STAIR_Z0 + 1, STAIR_Z0 - 2, z) - smooth(STAIR_Z1 + 1, STAIR_Z1 - 1, z);
        const outL = mixLook(LOOKS.morning, LOOKS.grey, g, lookNow);
        L = z > STAIR_Z0 - 2 ? outL : mixLook(LOOKS.grey, LOOKS.subway, smooth(STAIR_Z0 - 2, STAIR_Z1, z), lookNow);
        sunDir = tmpV.copy(sunMorning).lerp(sunGrey, g).normalize().clone();
        if (z < STAIR_Z0 - 4) sunDir = sunTop;
        pitch = -.14 * down; handState.R = z > STAIR_Z0 + 4 ? 'strap' : 'none';
      } else if (ph === 'R') {
        inFlat = false; inSub = true; L = LOOKS.subway; sunDir = sunTop;
        const tt = ST.t, v = smooth(2.6, 6.2, tt);
        if (tt > 1.1 && tt < 4) handState.R = 'touch';
        yaw = -.1 * smooth(.4, 2.4, tt); fov = 72 + v * 26; pos.z -= v * 2.2;
        sub.walls[0].position.x = v * .55; sub.walls[1].position.x = -v * .7; sub.walls[2].position.y = -v * .32;
        sub.glim.material.opacity = smooth(3, 4, tt) * (1 - smooth(4.6, 5.6, tt)) * (.7 + Math.sin(t * 23) * .3);
        ST.flick = tt > 4.4 && tt < 4.75 ? (Math.sin(t * 90) > 0 ? .25 : 1) : 1;
        fx.heart = Math.max(fx.heart, v * .7); fx.dark = Math.max(fx.dark, smooth(6.4, 7.25, tt));
      } else if (ph === 'H') {
        inFlat = false; inHome = true; L = LOOKS.home;
        const tt = ST.t, a = smooth(.3, 2.4, tt), c = smooth(3, 4.2, tt) * (1 - smooth(5.1, 6.2, tt));
        pos.set(HOME.x + .02, lerp(.92, 1.2, a), HOME.z + lerp(-.74, -.36, a)); pitch = lerp(-1.22, -.33, a) + c * .3; yaw = -c * .42; roll = (1 - a) * .2;
        home.speak.material.opacity = (Math.sin(t * 7) > 0 ? .25 : 0) * smooth(1, 2, tt);
        fx.dark = Math.max(fx.dark, 1 - smooth(0, .7, tt));
      }
      if (ph !== 'R') { sub.walls[0].position.x = 0; sub.walls[1].position.x = 0; sub.walls[2].position.y = 0; sub.glim.material.opacity = 0; ST.flick = 1; }
      if (ph !== 'B') spoon.visible = false;
      flatG.visible = inFlat && !inHome; streetG.visible = inStreet && !inHome; subG.visible = inSub && !inHome; homeG.visible = inHome;
      api.indoor = inHome || ph === 'W' || ph === 'K' || ph === 'B' || (ph === 'D' && z > -11) || z < STAIR_Z0 - 4 || ph === 'R';
      // door, curtains, steam, people
      if (flat.door) { const leaf = flat.door.userData.leaf; if (leaf) leaf.rotation.y = -smooth(0, 1, ST.door) * 1.45; if (flat.door.userData.glow) flat.door.userData.glow.material.opacity = 0; }
      flat.curtains.forEach((c, i) => { c.rotation.y = -Math.PI / 2 + Math.sin(t * .8 + i) * .03; });
      flat.steam.forEach(sp => { const k = (t * .35 + sp.userData.ph) % 1; sp.position.set(flat.bowl.x + Math.sin(k * 6 + sp.userData.ph * 9) * .02, flat.bowl.y + .08 + k * .3, flat.bowl.z); sp.scale.setScalar(.05 + k * .12); sp.material.opacity = Math.sin(k * Math.PI) * .22 * (ph === 'B' || ph === 'K' ? 1 : 0); });
      if (streetG.visible) people.forEach(p => {
        const a = p.a; let walking = false;
        if (p.kind === 'walk') { const sgn = Math.cos(p.ry) > 0 ? 1 : -1; p.z = p.z0 + ((t * p.v + p.ph) % 8 - 4) * sgn; a.g.position.z = p.z; walking = true; }
        if (p.kind === 'pass' && p.ry === 0) { const k = clamp((d - 44) * .95, 0, 15); p.z = p.z0 + k; a.g.position.z = p.z; walking = k > 0 && k < 15; }
        if (p.kind === 'pass' && p.ry !== 0) { const k = clamp((d - 44) * .95, 0, 26), side = clamp((k - 9) * .9, 0, 11.4); p.z = p.z0 - Math.min(k, 9 + 4) - Math.max(0, k - 13) * .25; a.g.position.set(p.x + side, side > .3 ? -.12 * smooth(1.5, 1.7, p.x + side) * (1 - smooth(8.5, 8.7, p.x + side)) : 0, p.z); p.ryNow = lerp(Math.PI, Math.PI / 2 + .25, smooth(8, 11, k)); walking = k > 0 && k < 26; }
        const dx = pos.x - a.g.position.x, dz = pos.z - p.z, dist = Math.hypot(dx, dz), away = Math.atan2(-dx, -dz);
        const k = smooth(10, 4, dist) * (dz < 2 ? 1 : .5); p.turn += (k - p.turn) * Math.min(1, dt * 2);
        let diff = away - p.ry; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        if (walking) { a.g.rotation.y = p.ryNow != null ? p.ryNow : p.ry; a.up.rotation.y = clamp(diff, -1, 1) * p.turn * .8; }
        else a.g.rotation.y = p.ry + diff * p.turn * .85;
        a.up.rotation.x = .12 * p.turn; K.animateActor(a, t, walking, p.ph);
      });
      sub.lights.forEach(l => { l.material.color.setScalar(2.4 * HDR * ST.flick).multiply(C('#eaf6f4')); });
      // your mask: you see its top edge under your eyes once everyone wears one
      const maskOn = (ph === 'T' && d >= MASK_D - 1) || ph === 'R';
      ST.mask += ((maskOn ? 1 : 0) - ST.mask) * Math.min(1, dt * 1.5);
      band.material.opacity = ST.mask * .95; band.material.color.copy(ph === 'R' || z < STAIR_Z0 - 3 ? C('#dfe9ec') : C('#e4e8e2')).multiplyScalar(inSub ? .92 : .85);
      // the place's own lights
      if (ph === 'W' || ph === 'K' || ph === 'B' || ph === 'D') lights([[2.0, 1.7, .9, '#ffcf96', 1.5, 7], [2.0, 1.8, -6.1, '#ffd8a6', 1.6, 8], [0, 2.2, -9.6, '#fff0d8', .25 + ST.door * 1.4, 6]]);
      else if (inSub && z < STAIR_Z0 - 3 || ph === 'R') lights([[.8, -2.3, z - 2, '#e6f4f2', .9 * ST.flick, 12], [.8, -2.3, z - 12, '#e6f4f2', .7 * ST.flick, 14], [0, -2.3, -91, '#e6f4f2', .5, 8]]);
      else if (inHome) lights([[HOME.x, 1.0, HOME.z - .9, '#bcd2ff', .9, 2.6], [HOME.x - 1.35, 1.6, HOME.z - .3, '#9eb0c6', .7, 4.5], null]);
      else lights([null, null, null]);
      // dust in the warm light at home in the morning; none outside
      K.dust.material.opacity = ph === 'W' || ph === 'K' || ph === 'B' ? .5 : 0; if (K.dust.material.opacity) K.dust.material.color.set('#ffd9a8');
      cam.position.copy(pos);
      cam.rotation.set(pitch + rx, yaw + ry, roll + rz, 'YXZ'); cam.fov = fov; cam.updateProjectionMatrix();
      grade(L, s, sunDir);
      cam.updateMatrixWorld(); view.position.copy(cam.position); view.quaternion.copy(cam.quaternion);
      hands(dt, swing);
      sound(s, z);
    };

    function sound(s, z) {
      if (!K.S.on || !K.S.ctx) { if (SND.out) SND.out.gain.value = 0; return; }
      if (!sndReady(K)) return;
      const ph = ST.ph, d = s.d, now = SND.ctx.currentTime;
      SND.out.gain.setTargetAtTime(1, now, .1);
      const under = ph === 'R' || (ph === 'T' && z < STAIR_Z0 - 2), str = ph === 'T' && !under;
      const m = smooth(MASK_D - 6, MASK_D + 2, d), down = ph === 'T' ? smooth(STAIR_Z0 + 1, STAIR_Z0 - 4, z) : 0;
      sndLayer('bed', ph === 'W' || ph === 'K' ? .9 : ph === 'B' ? .5 : ph === 'D' ? .5 * (1 - ST.door) : 0);
      sndLayer('doorway', ph === 'D' ? ST.door * .9 : 0);
      sndLayer('sun', ph === 'S' ? 1 : 0);
      sndLayer('street', str ? (1 - m) * (1 - down) : 0);
      sndLayer('masked', str ? m * (1 - down) : 0);
      sndLayer('subway', under || ph === 'T' ? Math.max(down, under ? 1 : 0) : 0);
      sndLayer('home', ph === 'H' ? smooth(0, .8, ST.t) : 0);
      if (ph === 'W' && ST.woke && !ST.sWake) { ST.sWake = true; sndShot('wake', .9); }
      if (ph === 'W' && !ST.woke) ST.sWake = false;
      if (ph === 'B' && !ST.sBreak && ST.t > .6) { ST.sBreak = true; sndShot('breakfast', 1); }
      if (ph !== 'B') ST.sBreak = false;
      if (ph === 'D' && ST.door > 0 && !ST.latch) { ST.latch = true; sndShot('latch', 1); }
      if (ph !== 'D') ST.latch = false;
      if (SND.rumble) SND.rumble.gain.setTargetAtTime(ph === 'R' ? .45 * smooth(1.5, 3.6, ST.t) * (1 - smooth(4.5, 6.2, ST.t)) : 0, now, .4);
    }

    api.dispose = function () { sndStop(); if (DW.scenes['masked-street'].current === api) DW.scenes['masked-street'].current = null; const cam = K.camera; cam.near = .1; cam.far = 1000; cam.updateProjectionMatrix(); };
    // for tests: jump to a moment of the dream
    api.debug = function (ph, o) {
      o = o || {}; go(ph); ST.t = o.t || 0;
      if (ph === 'W') { ST.woke = !!o.t; ST.force = smooth(0, WAKE_T, ST.t) * .6; }
      if (ph === 'K') ST.force = o.d != null ? o.d : 1;
      if (ph === 'B') ST.force = BREAK_D;
      if (ph === 'D') { ST.force = o.d != null ? o.d : DOOR_D0; ST.door = o.door || 0; }
      if (ph === 'S') { ST.force = SUN_D; ST.door = 1; }
      if (ph === 'T') { ST.force = o.d != null ? o.d : 20; ST.door = 1; }
      if (ph === 'R') ST.force = WAIT_D;
      if (ph === 'H') ST.force = HOME_D;
      ST.age = 9;
    };
    api.freeze = false;
    DW.scenes['masked-street'].current = api;
    return api;
  };
})();
