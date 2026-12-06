/* Dream walk: first-person dream films.
   One input (hold Space, or hold the screen) moves you forward.
   A tone value from 0 (sunny) to 1 (eerie) drives sky, fog, light, grading, grain and sound,
   so the whole picture follows the dream's colour tone. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Tone palette: four stops, everything is interpolated between them ---------- */
  const STOPS = [
    { name: 'Sunny', skyTop: '#6ec3ff', skyBot: '#fff2c4', fog: '#f3e6c6', dens: .010, light: '#fff4d6', li: 1.3, amb: '#cfe6ff', ai: .95, gnd: '#7a6a4a', sat: 1.15, con: 1.0, vig: .12, grain: .02, tint: [1.03, 1.0, .95], accent: '#ffd36b' },
    { name: 'Dusk', skyTop: '#33397f', skyBot: '#f49a6c', fog: '#9c6a86', dens: .020, light: '#ffb48a', li: 1.0, amb: '#7070b8', ai: .6, gnd: '#3a2a3a', sat: 1.0, con: 1.06, vig: .32, grain: .04, tint: [1.0, .95, 1.0], accent: '#ff9a6c' },
    { name: 'Uncanny', skyTop: '#424a46', skyBot: '#9aa39a', fog: '#6f786f', dens: .036, light: '#d8e0c0', li: .75, amb: '#7f8a7f', ai: .45, gnd: '#2a2e28', sat: .42, con: 1.12, vig: .55, grain: .08, tint: [.96, 1.03, .94], accent: '#c8e06a' },
    { name: 'Eerie', skyTop: '#040102', skyBot: '#3a0508', fog: '#170204', dens: .060, light: '#ff2a1a', li: .9, amb: '#3a0810', ai: .32, gnd: '#120204', sat: .95, con: 1.32, vig: .88, grain: .13, tint: [1.18, .78, .78], accent: '#ff1a1a' }
  ];
  STOPS.forEach(s => ['skyTop', 'skyBot', 'fog', 'light', 'amb', 'gnd', 'accent'].forEach(k => (s[k] = new THREE.Color(s[k]))));
  function toneAt(t) {
    const x = clamp(t, 0, 1) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i, A = STOPS[i], B = STOPS[i + 1];
    const o = { t };
    for (const k in A) {
      if (A[k] instanceof THREE.Color) o[k] = A[k].clone().lerp(B[k], f);
      else if (Array.isArray(A[k])) o[k] = A[k].map((v, j) => lerp(v, B[k][j], f));
      else if (typeof A[k] === 'number') o[k] = lerp(A[k], B[k], f);
    }
    return o;
  }

  /* ---------- Renderer, post grading ---------- */
  const canvas = $('#c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, .05, 600);
  camera.layers.enable(0);
  const rt = new THREE.WebGLRenderTarget(4, 4);
  const post = new THREE.ShaderMaterial({
    uniforms: {
      tD: { value: rt.texture }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0 }, grain: { value: 0 },
      tint: { value: new THREE.Vector3(1, 1, 1) }, time: { value: 0 }, flash: { value: 0 }, flashCol: { value: new THREE.Vector3(1, 1, 1) },
      red: { value: 0 }, dark: { value: 0 }, ab: { value: 0 }
    },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D tD;uniform float sat,con,vig,grain,time,flash,red,dark,ab;uniform vec3 tint,flashCol;varying vec2 vUv;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){vec2 uv=vUv;vec2 dc=uv-.5;float d=length(dc);
        vec3 c;c.r=texture2D(tD,uv+dc*ab).r;c.g=texture2D(tD,uv).g;c.b=texture2D(tD,uv-dc*ab).b;
        float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,sat);c=(c-.5)*con+.5;c*=tint;
        c*=1.-vig*smoothstep(.25,.78,d);
        float n=h(uv*vec2(913.,577.)+fract(time*7.));c+=(n-.5)*grain;
        float edge=smoothstep(.28,.72,d+(h(floor(uv*40.)+floor(time*6.))-.5)*.06);
        c=mix(c,vec3(.32,0.,.01)*(.6+.4*n),clamp(red*edge,0.,1.));
        c=mix(c,vec3(0.),dark);c=mix(c,flashCol,flash);
        gl_FragColor=vec4(clamp(c,0.,1.),1.);}`
  });
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post));

  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 top,bot;varying vec3 p;void main(){gl_FragColor=vec4(mix(bot,top,smoothstep(-.05,.6,p.y)),1.);}'
  }));
  sky.renderOrder = -1;
  scene.add(sky);
  scene.fog = new THREE.FogExp2(0, .02);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.position.set(3, 10, 4); scene.add(sun);

  /* ---------- Canvas-drawn textures ---------- */
  function tex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    t.anisotropy = 4; return t;
  }
  function blood(g, x, y, r, a) {
    g.fillStyle = `rgba(${110 + Math.random() * 40 | 0},0,${Math.random() * 12 | 0},${a || 1})`;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    for (let i = 0; i < 14; i++) { const an = rnd(0, 7), dd = r * rnd(.8, 2.2); g.beginPath(); g.arc(x + Math.cos(an) * dd, y + Math.sin(an) * dd, r * rnd(.06, .3), 0, 7); g.fill(); }
  }
  const T = {};
  T.splat = tex(256, 256, (g, w) => { blood(g, w / 2, w / 2, 52); for (let i = 0; i < 6; i++) blood(g, rnd(60, 196), rnd(60, 196), rnd(10, 28)); });
  T.hand = tex(256, 384, (g) => {
    g.fillStyle = '#7a0006';
    g.beginPath(); g.ellipse(128, 230, 62, 74, 0, 0, 7); g.fill();
    [[60, 130, -.35, 70], [92, 95, -.12, 92], [130, 86, 0, 98], [166, 98, .14, 88], [205, 190, .8, 60]].forEach(([x, y, r, l]) => {
      g.save(); g.translate(x, y); g.rotate(r); g.beginPath(); g.ellipse(0, 0, 15, l / 2, 0, 0, 7); g.fill(); g.restore();
    });
    for (let i = 0; i < 5; i++) { const x = rnd(80, 180), l = rnd(40, 110); g.fillRect(x, 270, rnd(4, 9), l); g.beginPath(); g.arc(x + 3, 270 + l, 6, 0, 7); g.fill(); }
  });
  T.wall = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8ccb0'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(120,90,60,.18)'; g.fillRect(x, 0, 10, h); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(60,40,20,${rnd(.02, .08)})`; g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(6, 40), 0, 7); g.fill(); }
    g.fillStyle = '#6b5a44'; g.fillRect(0, h - 26, w, 26);
  }, [10, 1]);
  T.floor = tex(256, 256, (g, w, h) => {
    for (let y = 0; y < h; y += 32) { g.fillStyle = y % 64 ? '#6a4a30' : '#5c3f28'; g.fillRect(0, y, w, 32); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y, w, 2); }
    for (let i = 0; i < 80; i++) { g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(rnd(0, w), rnd(0, h), rnd(20, 90), 1); }
  }, [1, 40]);
  T.tile = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#e8eef0'; g.fillRect(0, 0, w, h); g.strokeStyle = '#9aa6a8'; g.lineWidth = 3;
    for (let i = 0; i <= w; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(80,90,60,${rnd(.03, .1)})`; g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(3, 22), 0, 7); g.fill(); }
  }, [3, 2]);
  function shadeDraw(col) { return (g) => {
    g.fillStyle = col;
    g.beginPath(); g.ellipse(128, 70, 34, 46, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(92, 110); g.quadraticCurveTo(40, 140, 52, 380); g.lineTo(30, 520); g.lineTo(60, 520); g.lineTo(92, 300);
    g.lineTo(96, 630); g.lineTo(126, 630); g.lineTo(128, 400); g.lineTo(132, 630); g.lineTo(162, 630); g.lineTo(166, 300);
    g.lineTo(198, 520); g.lineTo(228, 520); g.lineTo(206, 380); g.quadraticCurveTo(218, 140, 164, 110); g.closePath(); g.fill();
    for (let i = 0; i < 90; i++) { const y = rnd(110, 630); g.fillRect(rnd(60, 196), y, rnd(1, 3), rnd(8, 40)); }
    for (const x of [30, 228]) for (let k = 0; k < 4; k++) { g.save(); g.translate(x + (x < 128 ? k * 9 : -k * 9), 515); g.fillRect(-2, 0, 4, 52 + k * 6); g.restore(); }
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    g.beginPath(); g.ellipse(112, 68, 7, 4, 0, 0, 7); g.ellipse(144, 68, 7, 4, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(128, 98, 16, 3, 0, 0, 7); g.fill();
  }; }
  T.shade = tex(256, 640, shadeDraw('#000'));
  T.shadeA = tex(256, 640, shadeDraw('#fff'));
  T.eyes = tex(256, 640, (g) => {
    const grd = (x) => { const r = g.createRadialGradient(x, 68, 0, x, 68, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.beginPath(); g.arc(x, 68, 16, 0, 7); g.fill(); };
    grd(112); grd(144);
  });
  T.cloud = tex(256, 256, (g, w) => {
    for (let i = 0; i < 30; i++) { const x = rnd(50, 206), y = rnd(80, 176), r = rnd(25, 60), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }
  });
  T.glow = tex(256, 256, (g, w) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  T.crack = tex(512, 512, (g) => {
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2;
    for (let i = 0; i < 16; i++) { let x = 256, y = 230, a = rnd(0, 7); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { a += rnd(-.5, .5); x += Math.cos(a) * rnd(15, 40); y += Math.sin(a) * rnd(15, 40); g.lineTo(x, y); } g.stroke(); }
    g.lineWidth = 1; for (let r = 30; r < 120; r += 30) { g.beginPath(); for (let a = 0; a < 7; a += .4) g.lineTo(256 + Math.cos(a) * r * rnd(.8, 1.2), 230 + Math.sin(a) * r * rnd(.8, 1.2)); g.stroke(); }
  });
  T.words = tex(512, 256, (g) => {
    g.fillStyle = '#8a0008'; g.font = 'bold 92px Georgia, serif'; g.textAlign = 'center'; g.fillText('WAKE UP', 256, 140);
    for (let i = 0; i < 26; i++) { const x = rnd(70, 440), l = rnd(20, 100); g.fillRect(x, 120, rnd(2, 5), l); }
  });

  const decal = (t, w, h, opts) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial(Object.assign({ map: t, transparent: true, depthWrite: false, roughness: .25, metalness: .1, polygonOffset: true, polygonOffsetFactor: -2 }, opts)));

  /* ---------- Screen blood overlay (2D canvas over the picture) ---------- */
  const ov = $('#ov'), og = ov.getContext('2d');
  let drips = [];
  function drip(n) { for (let i = 0; i < n; i++) drips.push({ x: Math.random() < .5 ? rnd(0, .25) : rnd(.75, 1), y: rnd(-.05, .08), v: rnd(.015, .06), w: rnd(3, 9), len: 0, a: 1 }); }
  function drawDrips(dt, tone) {
    const W = ov.width, H = ov.height; og.clearRect(0, 0, W, H);
    const dpr = W / ov.clientWidth || 1;
    const dk = 1 - tone.t * .45;
    drips.forEach(d => {
      d.len = Math.min(.9, d.len + d.v * dt); d.a -= dt * .05;
      const x = d.x * W, y0 = d.y * H, y1 = y0 + d.len * H, w = d.w * dpr;
      og.fillStyle = `rgba(${150 * dk | 0},0,${8 * dk | 0},${clamp(d.a, 0, .9)})`;
      og.fillRect(x - w / 2, y0, w, y1 - y0); og.beginPath(); og.arc(x, y1, w * .9, 0, 7); og.fill();
      og.beginPath(); og.arc(x, y0, w * 2.2, 0, 7); og.fill();
    });
    drips = drips.filter(d => d.a > 0);
  }

  /* ---------- Sound (off until the player turns it on) ---------- */
  const S = { on: false, ctx: null };
  function audioStart() {
    if (S.ctx) return; const C = new (window.AudioContext || window.webkitAudioContext)(); S.ctx = C;
    S.master = C.createGain(); S.master.gain.value = .9; S.master.connect(C.destination);
    S.drone = C.createGain(); S.drone.gain.value = 0; S.lp = C.createBiquadFilter(); S.lp.type = 'lowpass'; S.lp.frequency.value = 400;
    S.lp.connect(S.drone); S.drone.connect(S.master);
    S.osc = [55, 55.6, 82.4].map(f => { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(S.lp); o.start(); return o; });
    S.noise = C.createBuffer(1, C.sampleRate * .5, C.sampleRate); const d = S.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function audioTone(tone, extra) {
    if (!S.ctx) return; const now = S.ctx.currentTime;
    S.drone.gain.setTargetAtTime(S.on ? .025 + tone.t * .07 + (extra || 0) * .08 : 0, now, .3);
    S.lp.frequency.setTargetAtTime(900 - tone.t * 650, now, .3);
    S.osc.forEach((o, i) => o.frequency.setTargetAtTime([55, 55.6, 82.4][i] * (1 - tone.t * .22) * (i === 2 ? lerp(1, .94, tone.t) : 1), now, .3));
  }
  function blip(kind, vol) {
    if (!S.on || !S.ctx) return; const C = S.ctx, t = C.currentTime, g = C.createGain(); g.connect(S.master);
    if (kind === 'beat') { const o = C.createOscillator(); o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + .18); o.connect(g); g.gain.setValueAtTime(vol || .5, t); g.gain.exponentialRampToValueAtTime(.001, t + .25); o.start(t); o.stop(t + .3); return; }
    const s = C.createBufferSource(); s.buffer = S.noise; const f = C.createBiquadFilter(); s.connect(f); f.connect(g);
    if (kind === 'step') { f.type = 'lowpass'; f.frequency.value = 260; g.gain.setValueAtTime(vol || .6, t); g.gain.exponentialRampToValueAtTime(.001, t + .16); }
    if (kind === 'click') { f.type = 'highpass'; f.frequency.value = 2500; g.gain.setValueAtTime(vol || .5, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); }
    if (kind === 'hit') { f.type = 'lowpass'; f.frequency.value = 1200; g.gain.setValueAtTime(vol || 1, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.2); }
    if (kind === 'wind') { f.type = 'bandpass'; f.frequency.value = 500; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol || .25, t + .2); g.gain.linearRampToValueAtTime(0, t + .5); }
    s.start(t); s.stop(t + 1.3);
  }

  /* ---------- Shared state passed to dreams ---------- */
  const EYE = 1.62;
  const fx = { shake: 0, red: 0, flash: 0, flashCol: [1, 1, 1], dark: 0, ab: 0, lockMove: false, camY: 0, pitch: 0, roll: 0, speedMul: 1, heart: 0 };

  /* ===================== DREAM 1: CHASE ===================== */
  function Chase() {
    const g = new THREE.Group(), L = 104, W = 3.2, H = 3.3;
    const wallM = new THREE.MeshStandardMaterial({ map: T.wall, roughness: .9 });
    const floorM = new THREE.MeshStandardMaterial({ map: T.floor, roughness: .7 });
    const ceilM = new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: 1 });
    const len = L + 20;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, len), floorM); floor.rotation.x = -Math.PI / 2; floor.position.z = -len / 2 + 6; g.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, len), ceilM); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, -len / 2 + 6); g.add(ceil);
    [-1, 1].forEach(s => { const w = new THREE.Mesh(new THREE.PlaneGeometry(len, H), wallM); w.rotation.y = -s * Math.PI / 2; w.position.set(s * W / 2, H / 2, -len / 2 + 6); g.add(w); });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallM); back.position.set(0, H / 2, 6); back.rotation.y = Math.PI; g.add(back);
    // end wall with a door
    const endWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallM); endWall.position.set(0, H / 2, -L - 8); g.add(endWall);
    const doorM = new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: .8 });
    const darkM = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const doors = [];
    for (let z = -8, i = 0; z > -L; z -= 7.5, i++) {
      const s = i % 2 ? 1 : -1, d = new THREE.Group();
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.2), darkM); hole.position.y = 1.1; d.add(hole);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, .06), doorM); leaf.geometry.translate(.55, 1.1, 0); leaf.position.set(-.55, 0, .02); d.add(leaf);
      d.position.set(s * (W / 2 - .01), 0, z); d.rotation.y = -s * Math.PI / 2; g.add(d); doors.push({ leaf, z, s, ph: rnd(0, 6) });
    }
    const endDoor = new THREE.Group(); const eh = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.3), darkM); eh.position.y = 1.15; endDoor.add(eh);
    const eleaf = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.3, .06), doorM); eleaf.geometry.translate(.6, 1.15, 0); eleaf.position.set(-.6, 0, .03); endDoor.add(eleaf);
    endDoor.position.set(0, 0, -L - 7.98); g.add(endDoor);
    // lamps
    const lampM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lampZ = []; for (let z = -2; z > -L - 8; z -= 9) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.18, .25, .12, 12), lampM); l.position.set(0, H - .06, z); g.add(l); lampZ.push(z); }
    const pls = [0, 1, 2, 3].map(() => { const p = new THREE.PointLight(0xffffff, 1, 14, 1.6); g.add(p); return p; });
    // gore: hand prints on walls, a blood trail on the floor that leads you forward
    for (let z = -22; z > -L - 4; z -= rnd(2.2, 5)) {
      const s = Math.random() < .5 ? -1 : 1, d = decal(T.hand, .42, .63, { roughness: .2 });
      d.position.set(s * (W / 2 - .02), rnd(.8, 2.1), z); d.rotation.y = -s * Math.PI / 2; d.rotation.z = rnd(-.6, .6); g.add(d);
      if (z < -50 && Math.random() < .6) { const d2 = d.clone(); d2.position.y += rnd(-.5, .5); d2.position.z -= rnd(.3, .8); d2.rotation.z = rnd(-.8, .8); g.add(d2); }
    }
    for (let z = -16; z > -L - 6; z -= rnd(.6, 1.6)) {
      const s = decal(T.splat, rnd(.3, .9), rnd(.3, 1.4)); s.rotation.x = -Math.PI / 2; s.rotation.z = rnd(0, 6); s.position.set(rnd(-.5, .5) + Math.sin(z * .2) * .3, .005, z); g.add(s);
    }
    // the pursuer's shadow, thrown forward along the floor past you
    const shadowM = new THREE.MeshBasicMaterial({ color: 0, alphaMap: T.shadeA, transparent: true, opacity: 0, depthWrite: false });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowM); shadow.rotation.x = -Math.PI / 2; shadow.rotation.z = Math.PI; shadow.position.y = .01; g.add(shadow);
    // the Shade itself (only glimpsed, then at the end)
    const shadeM = new THREE.SpriteMaterial({ map: T.shade, color: 0x000000, fog: false, depthTest: true });
    const shade = new THREE.Sprite(shadeM); shade.scale.set(1.2, 3.0, 1); shade.visible = false; g.add(shade);
    const eyeM = new THREE.SpriteMaterial({ map: T.eyes, color: 0xffffff, blending: THREE.AdditiveBlending, fog: false, depthWrite: false });
    const eyes = new THREE.Sprite(eyeM); eyes.scale.copy(shade.scale); eyes.visible = false; g.add(eyes);

    let near = 0, stepT = 0, beatT = 0, end = null, glimpse = false;
    return {
      key: 'chase', title: 'The chase', kind: 'Nightmare', tone: .86, length: L, group: g, speed: 3.6,
      beats: [
        { at: 0, cap: 'A long hallway. Something is behind you.', note: 'Hold Space to walk. If you stop, it comes closer. Watch its shadow on the floor.' },
        { at: 18, cap: 'Hand prints on the walls. A trail leads on.', note: 'Blood trail pulls the eye forward; prints get thicker deeper in.' },
        { at: 48, cap: 'The lights fail. The doors breathe.', note: 'Lamps flicker with how close it is. Doors open by themselves. A figure crosses far ahead.' },
        { at: 80, cap: 'A door at the end. Almost there.', note: 'Heartbeat rises; the shadow runs past your feet.' },
        { at: 100, cap: 'It was never behind you.', note: 'Jump scare. The door opens, it is standing there and lunges. Cut to black, wake.' }
      ],
      update(s) {
        const z = s.camZ, t = s.time;
        // pressure from behind
        if (!end) {
          if (s.d > 6) near = clamp(near + (s.moving ? -.11 : .2) * s.dt + .012 * s.dt * (s.d / L), 0, 1);
          if (near >= 1) end = { t: 0, caught: true };
          if (s.d >= L - 4) end = { t: 0, caught: false };
        }
        fx.heart = near;
        shadow.visible = near > .02;
        const sl = .8 + near * 7.5; shadow.scale.set(sl * .42, sl, 1); shadow.position.set(.15, .012, z - sl / 2 + 1.2 - near * .8); shadowM.opacity = smooth(0, .5, near) * .85;
        stepT -= s.dt; if (near > .05 && stepT <= 0) { blip('step', .2 + near * .8); stepT = lerp(.9, .28, near); }
        beatT -= s.dt; if (near > .25 && beatT <= 0) { blip('beat', near * .7); beatT = lerp(1, .42, near); }
        fx.red = Math.max(fx.red, near * .65); fx.ab = near * .012;
        // lamps follow you, flicker with fear
        const base = Math.max(0, Math.floor((-z - 2) / 9));
        const flickerAmt = clamp(near * 1.2 + smooth(45, 70, s.d) * .6, 0, 1);
        const blackout = s.d > 56 && s.d < 62 && (t % 1.4) < .55;
        pls.forEach((p, i) => {
          const lz = lampZ[base + i - 1]; if (lz === undefined) { p.intensity = 0; return; }
          p.position.set(0, H - .35, lz);
          const fl = Math.random() < flickerAmt * .25 ? rnd(0, .3) : 1;
          p.intensity = (blackout ? .03 : fl) * lerp(1.6, 1.0, s.tone.t) * (1 - fx.dark);
          p.color.copy(s.tone.light).lerp(s.tone.accent, .35);
        });
        lampM.color.copy(s.tone.light).multiplyScalar(blackout ? .1 : 1);
        doors.forEach(d => { const open = smooth(40, 70, s.d) * (.45 + .45 * Math.sin(t * .8 + d.ph)); d.leaf.rotation.y = -open * 1.3; });
        // glimpse: crosses the corridor far ahead during the blackout
        if (s.d > 56 && s.d < 63 && !end) { glimpse = true; const k = (s.d - 56) / 7; shade.visible = eyes.visible = (t % 1.4) < .55; shade.position.set(lerp(-1.2, 1.2, k), 1.5, z - 22); eyes.position.copy(shade.position); }
        else if (glimpse && !end) { shade.visible = eyes.visible = false; glimpse = false; }
        eyeM.color.copy(s.tone.accent).lerp(new THREE.Color(1, 1, 1), .25);
        // the ending
        if (end) {
          fx.lockMove = true; end.t += s.dt; const e = end.t;
          if (!end.caught) eleaf.rotation.y = -smooth(.2, 1.2, e) * 1.7;
          if (e > .6 || end.caught) {
            if (!end.played) { blip('hit', 1); end.played = 1; }
            const k = end.caught ? smooth(0, .5, e) : smooth(.6, 1.6, e);
            shade.visible = eyes.visible = true;
            shade.position.set(0, lerp(1.5, 1.6, k), lerp(z - 9, z - .9, k)); eyes.position.copy(shade.position); eyes.position.z += .01;
            shade.scale.set(lerp(1.2, 1.5, k), lerp(3.0, 3.6, k), 1); eyes.scale.copy(shade.scale);
            fx.shake = k * .08; fx.red = Math.max(fx.red, k); fx.ab = k * .03;
            if (k > .92) { fx.flash = Math.max(0, 1 - (e - (end.caught ? .5 : 1.6)) * 3) * .9; fx.flashCol = [.6, 0, 0]; fx.dark = smooth(.0, .5, e - (end.caught ? .5 : 1.6)); }
          }
          const done = end.caught ? 1.4 : 2.5;
          if (e > done) return { wake: end.caught ? 'It caught you. You wake up gasping.' : 'You wake up. Your heart is racing.' };
        }
      }
    };
  }

  /* ===================== DREAM 2: TEETH ===================== */
  function Teeth() {
    const g = new THREE.Group(), L = 52, W = 4, H = 3, M = -L - 3.2;
    const len0 = L + 12, wallT = T.tile.clone(); wallT.needsUpdate = true; wallT.repeat.set(len0 / 1.4, H / 1.4);
    const endT = T.tile.clone(); endT.needsUpdate = true; endT.repeat.set(W / 1.4, H / 1.4);
    const tileM = new THREE.MeshStandardMaterial({ map: wallT, roughness: .35 }), endM = new THREE.MeshStandardMaterial({ map: endT, roughness: .35 });
    const floorT = T.tile.clone(); floorT.needsUpdate = true; floorT.repeat.set(W / 1.4, len0 / 1.4);
    const floorM = new THREE.MeshStandardMaterial({ map: floorT, roughness: .3, color: 0xd0d6d8 });
    const len = L + 12;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, len), floorM); floor.rotation.x = -Math.PI / 2; floor.position.z = -len / 2 + 5; g.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, len), new THREE.MeshStandardMaterial({ color: 0xc8ccc8 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, -len / 2 + 5); g.add(ceil);
    [-1, 1].forEach(s => { const w = new THREE.Mesh(new THREE.PlaneGeometry(len, H), tileM); w.rotation.y = -s * Math.PI / 2; w.position.set(s * W / 2, H / 2, -len / 2 + 5); g.add(w); });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W, H), endM); back.position.set(0, H / 2, 5); back.rotation.y = Math.PI; g.add(back);
    const endW = new THREE.Mesh(new THREE.PlaneGeometry(W, H), endM); endW.position.set(0, H / 2, M - .02); g.add(endW);
    // sink + counter
    const porc = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: .2 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.2, .9, .7), porc); counter.position.set(0, .45, M + .35); g.add(counter);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(.42, .3, .2, 24, 1, true), porc); basin.position.set(0, .98, M + .4); g.add(basin);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(.4, 24), new THREE.MeshStandardMaterial({ color: 0x5a0006, roughness: .05, metalness: .2 })); pool.rotation.x = -Math.PI / 2; pool.position.set(0, .92, M + .4); pool.visible = false; g.add(pool);
    // mirror: a second camera renders the room behind you (no one is in it)
    const mrt = new THREE.WebGLRenderTarget(512, 512);
    const mcam = new THREE.PerspectiveCamera(60, 1.6 / 1.1, .05, 200); mcam.layers.enable(1);
    const mirrorM = new THREE.MeshBasicMaterial({ map: mrt.texture });
    const mirror = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), mirrorM); mirror.position.set(0, 1.75, M + .01); g.add(mirror);
    const crack = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), new THREE.MeshBasicMaterial({ map: T.crack, transparent: true, opacity: 0, depthWrite: false })); crack.position.set(0, 1.75, M + .02); g.add(crack);
    const words = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .7), new THREE.MeshBasicMaterial({ map: T.words, transparent: true, opacity: 0, depthWrite: false })); words.position.set(0, 1.8, M + .025); g.add(words);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.25, .02), new THREE.MeshStandardMaterial({ color: 0x333333 })); frame.position.set(0, 1.75, M - .012); g.add(frame);
    const lamp = new THREE.PointLight(0xffffff, 1.2, 16, 1.5); g.add(lamp);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.08, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); g.add(bulb);
    // a figure that only the mirror can see, standing behind you
    const behind = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.shade, color: 0x000000 })); behind.scale.set(1.1, 2.75, 1); behind.layers.set(1); g.add(behind);
    const beyes = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.eyes, color: 0xff2020, blending: THREE.AdditiveBlending, depthWrite: false })); beyes.scale.copy(behind.scale); beyes.layers.set(1); g.add(beyes);
    // teeth
    const toothG = new THREE.LatheGeometry([[0, -.05], [.018, -.048], [.022, -.02], [.03, .0], [.034, .025], [.028, .045], [0, .05]].map(p => new THREE.Vector2(p[0], p[1])), 10);
    const toothM = new THREE.MeshStandardMaterial({ color: 0xf4f0e2, roughness: .25, side: THREE.DoubleSide, emissive: 0x2a2620 });
    const rootM = new THREE.MeshStandardMaterial({ color: 0x7a0008, roughness: .2 });
    const rootG = new THREE.ConeGeometry(.012, .05, 6); rootG.translate(0, -.07, 0);
    const teeth = [];
    function makeTooth() { const m = new THREE.Group(); m.add(new THREE.Mesh(toothG, toothM)); const r = new THREE.Mesh(rootG, rootM); m.add(r); const r2 = r.clone(); r2.position.x = .012; m.add(r2); return m; }
    function spit(camZ, n) {
      for (let i = 0; i < n; i++) {
        const m = makeTooth(); m.position.set(rnd(-.12, .12), EYE - .3, camZ - .5); m.scale.setScalar(rnd(.9, 1.3)); g.add(m);
        teeth.push({ m, v: new THREE.Vector3(rnd(-.5, .5), rnd(.6, 1.4), rnd(-3.4, -2.2)), w: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), bounced: 0 });
      }
      blip('click', .6);
    }
    for (let i = 0; i < 40; i++) { const m = makeTooth(); m.position.set(rnd(-.3, .3), .95 + rnd(0, .06), M + .4 + rnd(-.25, .25)); m.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); m.visible = false; m.userData.sink = 1; g.add(m); }
    let next = 0, wakeT = -1, phase = 0;
    return {
      key: 'teeth', title: 'Teeth falling out', kind: 'Nightmare', tone: .68, length: L, group: g, speed: 2.4,
      beats: [
        { at: 0, cap: 'A clean bathroom. Your mouth feels loose.', note: 'Bright, quiet, too clean. A drip, a buzz from the lamp.' },
        { at: 10, cap: 'Click. A tooth hits the floor.', note: 'One tooth drops out of your view and bounces on the tiles.' },
        { at: 22, cap: 'More fall. You cannot stop them.', note: 'Every few steps, teeth and blood fall from you. Blood runs down the screen edges.' },
        { at: 38, cap: 'The sink is full of them.', note: 'The basin is full of teeth and blood.' },
        { at: 48, cap: 'The mirror is empty. Then it is not.', note: 'No one in the mirror, then a figure behind you and writing in blood. The glass cracks. Wake.' }
      ],
      update(s) {
        const z = s.camZ, t = s.time, d = s.d;
        lamp.position.set(0, H - .3, z - 4); bulb.position.copy(lamp.position); bulb.position.y = H - .1;
        lamp.intensity = (Math.random() < .02 + s.tone.t * .06 ? .2 : 1.2) * (1 - fx.dark); lamp.color.copy(s.tone.light);
        if (d > 10 && phase === 0) { phase = 1; spit(z, 1); }
        if (d > 22) { next -= s.dt * (s.moving ? 1 : .4); if (next <= 0 && wakeT < 0) { spit(z, 1 + (Math.random() * 3 | 0)); drip(2); fx.red = Math.max(fx.red, .55); next = rnd(.9, 1.8); } }
        fx.red = Math.max(fx.red, smooth(20, 50, d) * .45); fx.heart = smooth(20, 50, d);
        pool.visible = d > 30; g.children.forEach(c => { if (c.userData.sink) c.visible = d > 30; });
        teeth.forEach(o => {
          if (o.rest) return;
          o.v.y -= 9.8 * s.dt; o.m.position.addScaledVector(o.v, s.dt); o.m.rotation.x += o.w.x * s.dt; o.m.rotation.y += o.w.y * s.dt; o.m.rotation.z += o.w.z * s.dt;
          if (o.m.position.y < .035) {
            o.m.position.y = .035; o.v.y *= -.35; o.v.x *= .6; o.v.z *= .6; o.w.multiplyScalar(.5); o.bounced++;
            if (o.bounced === 1) { blip('click', .5); const sp = decal(T.splat, rnd(.15, .4), rnd(.15, .4)); sp.rotation.x = -Math.PI / 2; sp.rotation.z = rnd(0, 6); sp.position.set(o.m.position.x, .004, o.m.position.z); g.add(sp); }
            if (o.bounced > 3) { o.rest = 1; o.m.rotation.x = Math.PI / 2; }
          }
        });
        // mirror view
        const show = d > 46;
        behind.visible = beyes.visible = show; behind.position.set(.15, 1.45, z + 1.4 - smooth(46, 51, d) * .9); beyes.position.copy(behind.position); beyes.position.z -= .01;
        words.material.opacity = smooth(48, 50, d);
        mcam.position.set(-camera.position.x, camera.position.y, 2 * M - camera.position.z);
        mcam.lookAt(0, 1.6, M + 10); mcam.position.z = M + .05; mcam.position.x = 0; mcam.position.y = 1.7; mcam.lookAt(0, 1.55, M + 20); mcam.fov = lerp(55, 35, clamp((-z - 20) / (L - 20), 0, 1)); mcam.updateProjectionMatrix();
        mirrorM.map.repeat.x = -1; mirrorM.map.offset.x = 1; mirrorM.map.wrapS = THREE.RepeatWrapping;
        this.mirror = { rt: mrt, cam: mcam };
        if (d >= L - .5 && wakeT < 0) { wakeT = 0; blip('hit', .9); }
        if (wakeT >= 0) {
          fx.lockMove = true; wakeT += s.dt; crack.material.opacity = smooth(0, .15, wakeT); fx.shake = .03 * (1 - smooth(0, .6, wakeT));
          if (wakeT < .2) drip(3);
          fx.flash = smooth(.9, 2, wakeT); fx.flashCol = [1, 1, 1];
          if (wakeT > 2.2) return { wake: 'You wake up and touch your teeth. All still there.' };
        }
      }
    };
  }

  /* ===================== DREAM 3: FLYING (lucid) ===================== */
  function Fly() {
    const g = new THREE.Group(), L = 140, EDGE = 34;
    // meadow up to the cliff edge
    const mg = new THREE.PlaneGeometry(80, 60, 60, 45); mg.rotateX(-Math.PI / 2);
    const pa = mg.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), z = pa.getZ(i); pa.setY(i, Math.abs(x) < 2 ? 0 : Math.sin(x * .3) * Math.cos(z * .25) * .6 + Math.abs(x) * .04); }
    mg.computeVertexNormals();
    const grassM = new THREE.MeshStandardMaterial({ color: 0x6fae4a, roughness: 1, flatShading: true });
    const meadow = new THREE.Mesh(mg, grassM); meadow.position.z = -EDGE + 30; g.add(meadow);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 60), new THREE.MeshStandardMaterial({ color: 0x9a8662, roughness: 1 })); path.rotation.x = -Math.PI / 2; path.position.set(0, .02, -EDGE + 30); g.add(path);
    const cliff = new THREE.Mesh(new THREE.PlaneGeometry(80, 120), new THREE.MeshStandardMaterial({ color: 0x6a5a48, roughness: 1 })); cliff.position.set(0, -60, -EDGE); g.add(cliff);
    const below = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 40, 40), new THREE.MeshStandardMaterial({ color: 0x4a7a3a, roughness: 1, flatShading: true }));
    below.rotation.x = -Math.PI / 2; below.position.set(0, -120, -300); const bp = below.geometry.attributes.position; for (let i = 0; i < bp.count; i++) bp.setZ(i, Math.sin(bp.getX(i) * .02) * Math.cos(bp.getY(i) * .03) * 18); below.geometry.computeVertexNormals(); g.add(below);
    const trees = []; const treeG = new THREE.ConeGeometry(.9, 3.2, 6); treeG.translate(0, 1.6, 0); const treeM = new THREE.MeshStandardMaterial({ color: 0x2f6a3a, flatShading: true });
    for (let i = 0; i < 60; i++) { const s = Math.random() < .5 ? -1 : 1, t = new THREE.Mesh(treeG, treeM); t.position.set(s * rnd(4, 30), 0, rnd(-EDGE + 2, 10)); t.scale.setScalar(rnd(.7, 1.6)); g.add(t); trees.push(t); }
    // sun / moon ahead
    const sunM = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }); const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(26, 32, 16), sunM); sunMesh.position.set(0, 70, -420); g.add(sunMesh);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0xffffff, blending: THREE.AdditiveBlending, fog: false, depthWrite: false })); halo.scale.set(220, 220, 1); halo.position.copy(sunMesh.position); g.add(halo);
    // clouds
    const clouds = []; const cM = new THREE.SpriteMaterial({ map: T.cloud, color: 0xffffff, transparent: true, depthWrite: false, opacity: .9 });
    for (let i = 0; i < 70; i++) { const c = new THREE.Sprite(cM); const sc = rnd(14, 34); c.scale.set(sc, sc * .6, 1); c.position.set(rnd(-50, 50), rnd(26, 38), rnd(-60, -170)); g.add(c); clouds.push(c); }
    // birds
    const birdG = new THREE.BufferGeometry(); birdG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .25, -.6, 0, -.1, 0, 0, -.15, 0, 0, .25, .6, 0, -.1, 0, 0, -.15], 3)); birdG.computeVertexNormals();
    const birdM = new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide });
    const birds = []; for (let i = 0; i < 36; i++) { const b = new THREE.Mesh(birdG.clone(), birdM); b.userData = { ox: rnd(-8, 8), oy: rnd(-3, 4), oz: rnd(-14, -3), ph: rnd(0, 6) }; b.visible = false; g.add(b); birds.push(b); }
    let windT = 0, wakeT = -1;
    const heightAt = d => d < EDGE ? 0 : d < EDGE + 8 ? -Math.sin((d - EDGE) / 8 * Math.PI) * 3.5 : Math.pow(d - EDGE - 8, 1.25) * .38;
    return {
      key: 'fly', title: 'Flying', kind: 'Lucid', tone: .08, length: L, group: g, speed: 5.5,
      beats: [
        { at: 0, cap: 'A meadow. The wind pushes you on.', note: 'Open sky, a path to a cliff edge. Easy, warm.' },
        { at: EDGE - 6, cap: 'The ground ends.', note: 'The path stops at the edge. You keep going.' },
        { at: EDGE + 2, cap: 'You drop. Then you fly.', note: 'A short fall, stomach drop, then you rise; holding Space now means climbing.' },
        { at: 72, cap: 'Birds join you.', note: 'A flock flies around you and copies your speed.' },
        { at: 100, cap: 'Up through the clouds.', note: 'Burst through the cloud layer.' },
        { at: 126, cap: 'Above everything.', note: 'The sun fills the view (in Eerie tone it is a black sun). White out, wake.' }
      ],
      update(s) {
        const d = s.d, tone = s.tone, t = s.time;
        fx.camY = heightAt(d); fx.pitch = d > EDGE + 6 ? smooth(EDGE + 6, EDGE + 20, d) * .12 * (s.speed / this.speed) : d > EDGE ? -smooth(EDGE, EDGE + 3, d) * .35 : 0;
        fx.roll = d > EDGE + 8 ? Math.sin(t * .6) * .05 : 0;
        // colours follow tone: green-gold at sunny, ash black at eerie
        grassM.color.set(0x6fae4a).lerp(new THREE.Color(0x1a0e10), smooth(.3, 1, tone.t));
        treeM.color.set(0x2f6a3a).lerp(new THREE.Color(0x080404), smooth(.3, 1, tone.t));
        below.material.color.set(0x4a7a3a).lerp(new THREE.Color(0x150608), smooth(.3, 1, tone.t));
        const black = smooth(.7, 1, tone.t);
        sunM.color.copy(tone.light).lerp(new THREE.Color(0, 0, 0), black); halo.material.color.copy(tone.accent).multiplyScalar(lerp(1, 1.6, black));
        cM.color.copy(tone.fog).lerp(new THREE.Color(1, 1, 1), .5 - tone.t * .3); cM.opacity = .9;
        birdM.color.copy(tone.t > .5 ? new THREE.Color(0, 0, 0) : new THREE.Color(0x30303a));
        birds.forEach((b, i) => {
          b.visible = d > 70 && d < 118; const u = b.userData;
          b.position.set(u.ox + Math.sin(t * .7 + u.ph) * 1.5, s.camY + u.oy + Math.sin(t + u.ph) * .5, s.camZ + u.oz);
          const f = Math.sin(t * 9 + u.ph) * .6, p = b.geometry.attributes.position; p.setY(1, f); p.setY(4, f); p.needsUpdate = true;
        });
        windT -= s.dt; if (s.moving && d > EDGE && windT <= 0) { blip('wind', .15 + s.speed * .02); windT = .45; }
        if (d >= L - 8 && wakeT < 0) wakeT = 0;
        if (wakeT >= 0) { wakeT += s.dt; fx.flash = smooth(0, 2, wakeT); fx.flashCol = black > .5 ? [0, 0, 0] : [1, 1, 1]; if (wakeT > 2.2) return { wake: black > .5 ? 'The black sun swallows you. You wake up.' : 'You wake up feeling light.' }; }
      }
    };
  }

  const DREAMS = { chase: Chase, teeth: Teeth, fly: Fly };

  /* ---------- UI and loop ---------- */
  const toneIn = $('#tone'), toneName = $('#toneName');
  let tone = toneAt(.5), dream = null, d = 0, speed = 0, held = false, time = 0, beatIdx = -1, ended = false, started = false;

  function setTone(v) { toneIn.value = Math.round(v * 100); tone = toneAt(v); const n = STOPS[Math.round(v * (STOPS.length - 1))].name; toneName.textContent = n; document.documentElement.style.setProperty('--acc', '#' + tone.accent.getHexString()); document.querySelectorAll('.preset').forEach(b => b.setAttribute('aria-pressed', b.textContent === n)); }
  toneIn.addEventListener('input', () => setTone(toneIn.value / 100));
  document.querySelectorAll('.preset').forEach((b, i) => b.addEventListener('click', () => { setTone(i / (STOPS.length - 1)); b.blur(); }));
  $('#sound').addEventListener('click', e => { S.on = !S.on; if (S.on) audioStart(); if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume(); e.currentTarget.setAttribute('aria-pressed', S.on); e.currentTarget.textContent = S.on ? 'Sound on' : 'Sound off'; e.currentTarget.blur(); });

  function load(key) {
    if (dream) { scene.remove(dream.group); dream.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    dream = DREAMS[key](); scene.add(dream.group);
    d = 0; speed = 0; beatIdx = -1; ended = false; drips = [];
    Object.assign(fx, { shake: 0, red: 0, flash: 0, dark: 0, ab: 0, lockMove: false, camY: 0, pitch: 0, roll: 0, heart: 0 });
    setTone(dream.tone);
    document.querySelectorAll('.dream').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === key));
    $('#beats').innerHTML = dream.beats.map((b, i) => `<li data-i="${i}"><b>${i + 1}. ${b.cap}</b><span>${b.note}</span></li>`).join('');
    $('#kind').textContent = dream.kind; $('#wake').hidden = true; $('#cap').classList.remove('on');
    $('#bar i').style.width = '0%';
    $('#hint').hidden = false;
  }
  document.querySelectorAll('.dream').forEach(b => b.addEventListener('click', () => { load(b.dataset.k); b.blur(); }));
  $('#again').addEventListener('click', e => { load(dream.key); e.currentTarget.blur(); });

  const down = () => { if (ended) { load(dream.key); return; } held = true; started = true; $('#hint').hidden = true; if (S.on) audioStart(); };
  const up = () => { held = false; };
  addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) down(); } });
  addEventListener('keyup', e => { if (e.code === 'Space') { e.preventDefault(); up(); } });
  canvas.addEventListener('pointerdown', e => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); down(); });
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  addEventListener('blur', up);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio(); rt.setSize(w * pr, h * pr); ov.width = w * pr; ov.height = h * pr;
  }
  addEventListener('resize', resize);

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; time += dt;
    if (canvas.width !== Math.floor(canvas.clientWidth * renderer.getPixelRatio())) resize();
    const moving = held && !fx.lockMove && !ended;
    speed += ((moving ? dream.speed : 0) - speed) * Math.min(1, dt * 3.5);
    d = Math.min(dream.length + 20, d + speed * dt);
    // apply tone to the world
    sky.material.uniforms.top.value.copy(tone.skyTop); sky.material.uniforms.bot.value.copy(tone.skyBot);
    scene.fog.color.copy(tone.fog); scene.fog.density = tone.dens * (dream.key === 'fly' ? .5 : 1);
    hemi.color.copy(tone.amb); hemi.groundColor.copy(tone.gnd); hemi.intensity = tone.ai * (dream.key === 'fly' ? 1.2 : .7);
    sun.color.copy(tone.light); sun.intensity = tone.li * (dream.key === 'fly' ? 1 : .25);
    renderer.setClearColor(tone.fog);
    fx.red *= Math.pow(.2, dt); fx.shake *= Math.pow(.1, dt);
    const camZ = -d;
    const st = { d, dt, time, tone, moving, speed, camZ, camY: EYE + fx.camY };
    const r = dream.update(st);
    if (r && r.wake && !ended) { ended = true; $('#wakeMsg').textContent = r.wake; $('#wake').hidden = false; }
    // camera
    const bob = Math.sin(d * 2.1) * .035 * (speed / dream.speed) * (dream.key === 'fly' && d > 34 ? 0 : 1);
    const sh = reduced ? 0 : fx.shake;
    camera.position.set(rnd(-sh, sh), EYE + fx.camY + bob + rnd(-sh, sh), camZ);
    camera.rotation.set(fx.pitch, 0, fx.roll, 'YXZ');
    sky.position.copy(camera.position);
    // beats / captions
    let bi = 0; dream.beats.forEach((b, i) => { if (d >= b.at) bi = i; });
    if (bi !== beatIdx) {
      beatIdx = bi; const cap = $('#cap'); cap.textContent = dream.beats[bi].cap; cap.classList.remove('on'); void cap.offsetWidth; cap.classList.add('on');
      document.querySelectorAll('#beats li').forEach(li => li.classList.toggle('now', +li.dataset.i === bi));
    }
    $('#bar i').style.width = (clamp(d / dream.length, 0, 1) * 100).toFixed(1) + '%';
    audioTone(tone, fx.heart);
    // grade
    const u = post.uniforms;
    u.sat.value = tone.sat; u.con.value = tone.con; u.vig.value = Math.min(1, tone.vig + fx.heart * .2); u.grain.value = tone.grain; u.tint.value.set(...tone.tint);
    u.time.value = time; u.red.value = fx.red; u.dark.value = fx.dark; u.flash.value = reduced ? fx.flash * .6 : fx.flash; u.flashCol.value.set(...fx.flashCol); u.ab.value = fx.ab;
    // render: mirror pass first if the dream has one
    if (dream.mirror) { renderer.setRenderTarget(dream.mirror.rt); renderer.render(scene, dream.mirror.cam); }
    renderer.setRenderTarget(rt); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    drawDrips(dt, tone);
    requestAnimationFrame(frame);
  }
  const start = new URLSearchParams(location.search).get('d');
  load(DREAMS[start] ? start : 'chase');
  resize();
  requestAnimationFrame(frame);
  // test hook
  window.__walk = { set: (k, dist, tv) => { load(k); d = dist; if (tv != null) setTone(tv); }, hold: v => (v ? down() : up()), state: () => ({ d, ended, key: dream.key, tone: tone.t }) };
})();
