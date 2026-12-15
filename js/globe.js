// 3D painted globe: hand-painted Earth texture with soft cel shading, drifting clouds,
// a pale sky glow, a small waving flag for each country's dreams and golden threads (painted dawn look).
(function () {
  const T = THREE;
  const canvas = document.getElementById('globe');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(40, 1, 0.1, 100);
  let dist = 4.2, distTarget = 4.2;
  const globe = new T.Group();
  scene.add(globe);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const D2R = Math.PI / 180;
  function ll(lat, lon, r) { const p = lat * D2R, l = lon * D2R; return new T.Vector3(r * Math.cos(p) * Math.sin(l), r * Math.sin(p), r * Math.cos(p) * Math.cos(l)); }

  const NORM_VS = 'varying vec3 vN;varying vec3 vP;varying vec3 vO;varying vec2 vUv;void main(){vUv=uv;vO=position;vN=normalize(normalMatrix*normal);vP=(modelViewMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*vec4(vP,1.);}';
  // Light comes from the upper left, fixed to the camera, like a painted sun.
  const LIGHT_GLSL = 'float lit(vec3 n){return dot(normalize(n),normalize(vec3(-.55,.55,.7)));}';

  // Painted Earth: assets/textures/painted-earth-2k.jpg (equirectangular, made in Blender from
  // Natural Earth shapes). Three soft shading steps, cool shadows and a pale rim.
  const earthTex = new T.TextureLoader().load('assets/textures/painted-earth-2k.jpg');
  earthTex.wrapS = T.RepeatWrapping;
  earthTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const core = new T.Mesh(new T.SphereGeometry(0.995, 96, 64), new T.ShaderMaterial({
    uniforms: { map: { value: earthTex } }, vertexShader: NORM_VS,
    // The sphere's u = 0 sits at longitude -90, the texture's at -180: shift by a quarter turn.
    fragmentShader: 'uniform sampler2D map;varying vec3 vN;varying vec3 vP;varying vec2 vUv;' + LIGHT_GLSL +
      'void main(){vec3 base=texture2D(map,vec2(vUv.x+.25,vUv.y)).rgb;float d=lit(vN);' +
      'float s=.58+.3*smoothstep(-.3,-.12,d)+.2*smoothstep(.3,.48,d);vec3 c=base*s;' +
      'c=mix(c,c*vec3(.82,.9,1.12),1.-smoothstep(-.3,0.,d));' +
      'float rim=pow(1.-abs(dot(normalize(vN),normalize(-vP))),3.);c=mix(c,vec3(.86,.94,.98),rim*.55);gl_FragColor=vec4(c,1.);}'
  }));
  globe.add(core);

  // Painted clouds: a thin shell of soft noise that drifts slowly.
  const clouds = new T.Mesh(new T.SphereGeometry(1.006, 96, 64), new T.ShaderMaterial({
    uniforms: { t: { value: 0 } }, vertexShader: NORM_VS, transparent: true, depthWrite: false,
    fragmentShader: 'uniform float t;varying vec3 vN;varying vec3 vP;varying vec3 vO;' + LIGHT_GLSL +
      'float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}' +
      'float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}' +
      'float fbm(vec3 p){float v=0.,a=.5;for(int k=0;k<5;k++){v+=a*n3(p);p=p*2.03+3.1;a*=.5;}return v;}' +
      'void main(){vec3 p=vO*vec3(2.2,4.4,2.2)+vec3(t*.012,0.,0.);float n=fbm(p);float a=smoothstep(.56,.74,n)*.62;' +
      'float d=lit(vN);vec3 c=mix(vec3(.78,.82,.9),vec3(1.,.99,.96),smoothstep(-.35,.2,d));gl_FragColor=vec4(c,a);}'
  }));
  globe.add(clouds);

  // Pale sky glow around the globe.
  const atmo = new T.Mesh(new T.SphereGeometry(1.14, 64, 64), new T.ShaderMaterial({
    side: T.BackSide, transparent: true, depthWrite: false, vertexShader: NORM_VS,
    fragmentShader: 'varying vec3 vN;varying vec3 vP;void main(){float f=pow(max(0.,dot(vN,normalize(vP))+.05),2.4);gl_FragColor=vec4(vec3(.93,.98,1.),f*.9);}'
  }));
  scene.add(atmo);

  const uni = { t: { value: 0 }, px: { value: renderer.getPixelRatio() } };

  // ---------- Country flags: one small waving flag per country, with the number of dreams from there ----------
  // Flags: assets/flags/flags.png + flags.json (scripts/build-flags.mjs, flag-icons, MIT). Each country's flag is
  // drawn once into a marker sheet (flag, ink edge, count tag; blue edge when one of the dreams is yours), and the
  // markers are points that read their cell of that sheet. Flags that would cover a bigger country's flag fade out
  // until you zoom in, so crowded places stay readable.
  const CELL = 128, MCOLS = 8;
  const flagSheet = { info: null, img: null };
  const flagsReady = Promise.all([
    fetch('assets/flags/flags.json').then(r => (r.ok ? r.json() : null)).catch(() => null),
    new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = 'assets/flags/flags.png'; })
  ]).then(([info, img]) => { flagSheet.info = info; flagSheet.img = img; if (groups.length) drawMarkers(); });
  const mCanvas = document.createElement('canvas');
  const mTex = new T.CanvasTexture(mCanvas);
  mTex.anisotropy = 4;
  const mUni = { t: uni.t, px: uni.px, sheet: { value: mTex }, grid: { value: new T.Vector2(MCOLS, 1) }, wave: { value: reduce ? 0 : 1 } };
  const flagMat = new T.ShaderMaterial({
    // No depth test: a flag near the edge of the globe would otherwise be cut by the Earth bulging in front of it.
    // Flags on the far side fade out by their own facing test instead.
    uniforms: mUni, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `attribute float cell;attribute float sz;attribute float ph;attribute float hi;attribute float vis;attribute float fit;
      varying float vCell;varying float vA;varying float vH;varying float vPh;uniform float px;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vec3 n=normalize((modelViewMatrix*vec4(position,0.)).xyz);
        float facing=smoothstep(.04,.22,dot(n,normalize(-mv.xyz)));
        vCell=cell;vH=hi;vPh=ph;vA=facing*vis*fit;
        gl_PointSize=sz*(1.+hi*.45)*px*131.*pow(3.2/-mv.z,.45);gl_Position=projectionMatrix*mv;}`,
    // The flag ripples a little in the wind (not with reduced motion); a highlighted flag gets a soft warm glow.
    fragmentShader: `uniform sampler2D sheet;uniform vec2 grid;uniform float t;uniform float wave;
      varying float vCell;varying float vA;varying float vH;varying float vPh;
      void main(){if(vA<.01)discard;vec2 pc=gl_PointCoord;
        float w=sin(pc.x*7.-t*2.4+vPh*6.283)*wave;pc.y+=w*.012*smoothstep(.05,.8,pc.x);
        vec2 c=vec2(mod(vCell,grid.x),floor(vCell/grid.x));
        vec4 f=texture2D(sheet,vec2((c.x+pc.x)/grid.x,1.-(c.y+pc.y)/grid.y));
        f.rgb*=.95+.07*sin(pc.x*7.-t*2.4+vPh*6.283+1.3)*wave;
        float g=vH*.55*exp(-dot(pc-vec2(.45,.45),pc-vec2(.45,.45))*9.);
        vec3 col=mix(vec3(1.,.86,.5),f.rgb,f.a);float a=max(f.a,g);
        gl_FragColor=vec4(col,a*vA);}`
  });

  // The painted texture already shows the land, so the land points are not drawn any more.
  function setLand() {}

  let marks = null, groups = [], groupOf = new Map(), list = [];
  const fitNow = [], fitWant = [];
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  // One cell per country: the flag (or a plain parchment pennant with a brass moon), an ink edge, the count tag.
  function drawMarkers() {
    const rows = Math.max(1, Math.ceil(groups.length / MCOLS));
    mCanvas.width = CELL * MCOLS; mCanvas.height = CELL * rows;
    const g = mCanvas.getContext('2d'), info = flagSheet.info, img = flagSheet.img;
    g.clearRect(0, 0, mCanvas.width, mCanvas.height);
    groups.forEach((gr, i) => {
      const ox = (i % MCOLS) * CELL, oy = Math.floor(i / MCOLS) * CELL;
      const x = ox + 8, y = oy + 18, w = 100, h = 75;
      g.fillStyle = 'rgba(80,55,30,.35)'; roundRect(g, x + 3, y + 4, w, h, 7); g.fill();
      g.save(); roundRect(g, x, y, w, h, 7); g.clip();
      const f = info && img && info.countries[gr.country];
      if (f) {
        const [cw, ch] = info.cell; g.drawImage(img, (f.cell % info.cols) * cw, Math.floor(f.cell / info.cols) * ch, cw, ch, x, y, w, h);
      } else {
        g.fillStyle = '#F4E9D0'; g.fillRect(x, y, w, h);
        g.fillStyle = '#D9A441'; g.beginPath(); g.arc(x + w / 2, y + h / 2, 22, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#F4E9D0'; g.beginPath(); g.arc(x + w / 2 + 10, y + h / 2 - 7, 20, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(255,248,230,.10)'; g.fillRect(x, y, w, h);  // a touch of parchment, so flags sit in the painting
      g.restore();
      g.lineWidth = gr.mine ? 7 : 3.5; g.strokeStyle = gr.mine ? '#2F6F8F' : 'rgba(59,47,42,.9)'; roundRect(g, x, y, w, h, 7); g.stroke();
      const label = gr.count > 999 ? '999+' : String(gr.count);
      g.font = '700 30px "Noto Sans", system-ui, sans-serif';
      const tw = Math.max(38, g.measureText(label).width + 18), tx = ox + CELL - tw - 2, ty = oy + 80;
      g.fillStyle = '#FBF4E3'; roundRect(g, tx, ty, tw, 40, 11); g.fill();
      g.lineWidth = 3; g.strokeStyle = '#8A5A3B'; g.stroke();
      g.fillStyle = '#3B2F2A'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, tx + tw / 2, ty + 21);
    });
    mUni.grid.value.set(MCOLS, rows);
    mTex.needsUpdate = true;
  }

  function setDreams(dreams) {
    list = dreams;
    const by = new Map();
    for (const d of dreams) {
      const k = d.country || 'Somewhere';
      if (!by.has(k)) by.set(k, { country: k, dreams: [], mine: false });
      const gr = by.get(k); gr.dreams.push(d); if (d.mine) gr.mine = true;
    }
    groups = [...by.values()].sort((a, b) => b.dreams.length - a.dreams.length);
    groupOf = new Map();
    groups.forEach((gr, i) => {
      gr.i = i; gr.count = gr.dreams.length;
      // The flag stands on the city whose dreams sit nearest the middle of the country's dreams, so it is always on land.
      const vs = gr.dreams.map(d => ll(d.lat, d.lon, 1)), mean = new T.Vector3();
      vs.forEach(v => mean.add(v)); mean.normalize();
      let best = 0; vs.forEach((v, j) => { if (v.dot(mean) > vs[best].dot(mean)) best = j; });
      gr.pos = vs[best].clone().multiplyScalar(1.012);
      gr.dreams.forEach(d => groupOf.set(d.id, gr));
    });
    if (marks) { globe.remove(marks); marks.geometry.dispose(); }
    const n = groups.length, pos = new Float32Array(n * 3), cell = new Float32Array(n), sz = new Float32Array(n), ph = new Float32Array(n);
    groups.forEach((gr, i) => {
      pos.set([gr.pos.x, gr.pos.y, gr.pos.z], i * 3); cell[i] = i; ph[i] = Math.random();
      sz[i] = 0.26 + 0.07 * Math.min(1, Math.log2(gr.count) / 6);
      fitNow[i] = 1; fitWant[i] = 1;
    });
    fitNow.length = fitWant.length = n;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('cell', new T.BufferAttribute(cell, 1));
    geo.setAttribute('sz', new T.BufferAttribute(sz, 1)); geo.setAttribute('ph', new T.BufferAttribute(ph, 1));
    geo.setAttribute('hi', new T.BufferAttribute(new Float32Array(n), 1)); geo.setAttribute('vis', new T.BufferAttribute(new Float32Array(n).fill(1), 1));
    geo.setAttribute('fit', new T.BufferAttribute(new Float32Array(n).fill(1), 1));
    marks = new T.Points(geo, flagMat); marks.renderOrder = 4; globe.add(marks);
    drawMarkers();
  }
  const anchor = d => { const gr = d && groupOf.get(d.id); return gr ? gr.pos.clone() : ll(d.lat, d.lon, 1.012); };
  // focus: Map dream id -> highlight (0..1), or null for all. A country's flag takes its brightest dream.
  function focus(map, dimOthers) {
    if (!marks) return;
    const hi = marks.geometry.attributes.hi, vis = marks.geometry.attributes.vis;
    groups.forEach((gr, i) => {
      let h = null;
      if (map) for (const d of gr.dreams) { const v = map.get(d.id); if (v != null && (h == null || v > h)) h = v; }
      hi.array[i] = h != null ? h : 0;
      vis.array[i] = !map || !dimOthers || h != null || gr.mine ? 1 : 0.22;
    });
    hi.needsUpdate = vis.needsUpdate = true;
  }

  // Flag size on screen in CSS px (the same formula as the shader). It grows slower than the map when you zoom in,
  // so zooming in pulls close flags apart.
  const flagPx = (sz, hi, z) => sz * (1 + hi * 0.45) * 131 * Math.pow(3.2 / Math.max(0.1, z), 0.45);
  // Screen boxes of the flags; a flag that would cover a brighter or bigger one waits until you zoom in.
  const sp = new T.Vector3(), sn = new T.Vector3(), boxes = [];
  function flagBoxes() {
    boxes.length = 0;
    if (!marks) return boxes;
    const r = canvas.getBoundingClientRect(), a = marks.geometry.attributes;
    camera.updateMatrixWorld(); globe.updateMatrixWorld();
    groups.forEach((gr, i) => {
      sp.copy(gr.pos).applyMatrix4(globe.matrixWorld);
      sn.copy(sp).normalize();
      const toCam = camera.position.clone().sub(sp).normalize();
      const face = sn.dot(toCam), front = face > 0.04;  // the shader shows flags from 0.04 up
      const z = -sp.clone().applyMatrix4(camera.matrixWorldInverse).z;
      const size = flagPx(a.sz.array[i], a.hi.array[i], z);
      sp.project(camera);
      const cx = (sp.x + 1) / 2 * r.width + r.left, cy = (1 - sp.y) / 2 * r.height + r.top;
      // The flag fills x 8..108 and y 18..93 of its 128 px cell (the count tag hangs off the corner).
      boxes.push({ i, gr, front, face, x0: cx + size * (8 / 128 - .5), x1: cx + size * (124 / 128 - .5), y0: cy + size * (18 / 128 - .5), y1: cy + size * (120 / 128 - .5) });
    });
    return boxes;
  }
  function declutter(dt) {
    if (!marks) return;
    const a = marks.geometry.attributes, bs = flagBoxes().filter(b => b.front);
    // Highlighted first, then yours, then more dreams; a flag near the edge of the globe counts for less.
    bs.sort((p, q) => (a.hi.array[q.i] - a.hi.array[p.i]) || (a.vis.array[q.i] - a.vis.array[p.i]) || (q.gr.mine - p.gr.mine) ||
      (q.gr.count * (0.3 + q.face) - p.gr.count * (0.3 + p.face)));
    const placed = [];
    for (let i = 0; i < groups.length; i++) fitWant[i] = 1;
    for (const b of bs) {
      const hit = placed.some(p => b.x0 < p.x1 - 2 && b.x1 > p.x0 + 2 && b.y0 < p.y1 - 2 && b.y1 > p.y0 + 2);
      if (hit) fitWant[b.i] = 0; else placed.push(b);
    }
    const k = Math.min(1, dt * 7);
    let changed = false;
    for (let i = 0; i < groups.length; i++) {
      const v = fitNow[i] + (fitWant[i] - fitNow[i]) * k;
      if (Math.abs(v - fitNow[i]) > 1e-3) { fitNow[i] = v; a.fit.array[i] = v; changed = true; }
    }
    if (changed) a.fit.needsUpdate = true;
  }

  // Light threads between dreams, with a pulse travelling along each.
  const arcs = new T.Group(); globe.add(arcs);
  const arcMat = (c) => new T.ShaderMaterial({ uniforms: { t: uni.t, c: { value: new T.Color(c) }, o: { value: Math.random() } }, transparent: true, depthWrite: false,
    vertexShader: 'varying float u;void main(){u=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float t;uniform vec3 c;uniform float o;varying float u;void main(){float p=fract(t*.35+o);float head=smoothstep(.12,0.,abs(u-p));float base=.6*smoothstep(0.,.08,u)*smoothstep(1.,.92,u);gl_FragColor=vec4(mix(c,vec3(1.,.93,.7),head*.6),min(1.,base+head*.9));}' });
  function setArcs(pairs) {
    arcs.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); arcs.clear();
    for (const [a, b, color, w] of pairs) {
      const va = anchor(a), vb = anchor(b);  // threads run between the countries' flags
      const ang = va.angleTo(vb); if (ang < 0.01) continue;
      const mid = va.clone().add(vb).normalize().multiplyScalar(1.02 + ang * 0.35);
      const curve = new T.QuadraticBezierCurve3(va, mid, vb);
      arcs.add(new T.Mesh(new T.TubeGeometry(curve, 48, 0.0025 + 0.003 * (w || 0.5), 6, false), arcMat(color || '#B8862B')));
    }
  }

  // Ring pulse at a selected dream.
  const ring = new T.Mesh(new T.RingGeometry(0.02, 0.026, 48), new T.MeshBasicMaterial({ color: 0x2f6f8f, transparent: true, side: T.DoubleSide, depthWrite: false }));
  ring.visible = false; ring.material.depthTest = false; ring.renderOrder = 3; globe.add(ring);
  let ringT = 0;
  function mark(d) {
    if (!d) { ring.visible = false; return; }
    const v = anchor(d).multiplyScalar(1.002); ring.position.copy(v); ring.lookAt(v.clone().multiplyScalar(2)); ring.visible = true; ringT = 0;
  }

  // Controls: drag to rotate, wheel/pinch to zoom, idle auto-spin, fly-to.
  let rx = 0.35, ry = -0.4, vx = 0, vy = 0, dragging = false, last = null, idle = 0, fly = null, moved = 0;
  const pointers = new Map(); let pinch0 = 0;
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); dragging = true; last = [e.clientX, e.clientY]; moved = 0; fly = null; if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  canvas.addEventListener('pointermove', e => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch0) distTarget = Math.min(8, Math.max(1.7, distTarget * pinch0 / d)); pinch0 = d; return; }
    if (!dragging) { api.onHover && api.onHover(pick(e.clientX, e.clientY), e.clientX, e.clientY); return; }
    const dx = e.clientX - last[0], dy = e.clientY - last[1]; last = [e.clientX, e.clientY]; moved += Math.abs(dx) + Math.abs(dy);
    const k = 0.005 * (dist / 4.2); vy = dx * k; vx = dy * k; ry += vy; rx = Math.max(-1.3, Math.min(1.3, rx + vx)); idle = 0;
  });
  const up = e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch0 = 0; if (!dragging) return; dragging = pointers.size > 0; if (moved < 6 && api.onPick) api.onPick(pick(e.clientX, e.clientY)); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); distTarget = Math.min(8, Math.max(1.7, distTarget * (1 + e.deltaY * 0.001))); }, { passive: false });

  function flyTo(lat, lon, zoom) {
    let ty = -lon * D2R; while (ty - ry > Math.PI) ty -= 2 * Math.PI; while (ry - ty > Math.PI) ty += 2 * Math.PI;
    fly = { rx0: rx, ry0: ry, rx1: lat * D2R, ry1: ty, d0: distTarget, d1: zoom || 2.8, t: 0 }; idle = 0;
  }

  // The country flag under the pointer: { country, count, dreams }, or null.
  function pick(x, y) {
    if (!marks) return null;
    const a = marks.geometry.attributes;
    let best = null, bd = 14 * 14;
    for (const b of flagBoxes()) {
      if (!b.front || fitNow[b.i] < 0.5 || a.vis.array[b.i] < 0.5) continue;
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return b.gr;
      const d = ((b.x0 + b.x1) / 2 - x) ** 2 + ((b.y0 + b.y1) / 2 - y) ** 2; if (d < bd) { bd = d; best = b.gr; }
    }
    return best;
  }


  // Pip the dream moth flies around the Earth; Dreamlings pop up above chosen dreams.
  const texCache = new Map();
  function tex(key, svg) {
    if (texCache.has(key)) return texCache.get(key);
    const t = new T.Texture(); texCache.set(key, t);
    Toons.toImage(svg, 256).then(img => { if (img) { t.image = img; t.needsUpdate = true; } });
    return t;
  }
  function sprite(t, size) { const m = new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false }); const sp = new T.Sprite(m); sp.scale.set(size, size, 1); return sp; }
  const orbiters = [];
  function initToons() {
    if (!window.Toons || orbiters.length) return;
    const pip = sprite(new T.TextureLoader().load(Toons.PIP_SRC), 0.2); scene.add(pip); orbiters.push({ sp: pip, r: 1.7, sp0: 0.14, ph: 2.2, tilt: 0.3, base: 0.2, asp: 1.68 });
  }
  const pops = new T.Group(); globe.add(pops);
  function popToons(ds) {
    pops.children.forEach(c => c.material.dispose()); pops.clear();
    if (!window.Toons) return;
    const seen = new Set();
    ds.slice(0, 7).forEach((d, i) => {
      const sym = (d.symbols || [])[0], gr = groupOf.get(d.id); if (!sym || (gr && seen.has(gr))) return;
      if (gr) seen.add(gr);
      const spr = sprite(tex('dl-' + sym, Toons.dreamling(sym, 100)), 0.001);
      const n = anchor(d).normalize();
      spr.userData = { n, born: uni.t.value + i * 0.12, size: i ? 0.13 : 0.2, ph: Math.random() * 6 };
      spr.position.copy(n).multiplyScalar(1.05); spr.material.depthTest = true;
      pops.add(spr);
    });
  }
  function animToons(t) {
    for (const o of orbiters) {
      const a = t * o.sp0 + o.ph;
      o.sp.position.set(Math.cos(a) * o.r, Math.sin(a * 1.3) * 0.25 + Math.sin(a) * o.tilt, Math.sin(a) * o.r);
      const behind = o.sp.position.z < -0.2 && Math.hypot(o.sp.position.x, o.sp.position.y) < 1.05;
      const near = o.sp.position.distanceTo(camera.position);
      o.sp.material.opacity = behind ? 0 : Math.max(0, Math.min(1, (near - 1.2) / 0.8));
      const k = 1 + Math.sin(t * 2 + o.ph) * 0.04; o.sp.scale.set(o.base * k * (o.asp || 1), o.base * k * (1 - Math.abs(Math.sin(t * 9)) * 0.08), 1);
    }
    for (const sp of pops.children) {
      const u = sp.userData, age = Math.max(0, t - u.born);
      const pop = age < 0.6 ? Math.sin(age / 0.6 * Math.PI / 2) * (1 + 0.25 * Math.sin(age / 0.6 * Math.PI)) : 1;
      const sz = u.size * pop; sp.scale.set(sz, sz, 1);
      sp.position.copy(u.n).multiplyScalar(1.06 + u.size * 0.55 + Math.sin(t * 2.2 + u.ph) * 0.012);
    }
  }

  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); uni.px.value = renderer.getPixelRatio(); }
  window.addEventListener('resize', resize); resize();

  const clock = new T.Clock();
  function frame() {
    const dt = Math.min(0.05, clock.getDelta()); uni.t.value += dt;
    if (fly) { fly.t = Math.min(1, fly.t + dt / 1.6); const e = fly.t < .5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2; rx = fly.rx0 + (fly.rx1 - fly.rx0) * e; ry = fly.ry0 + (fly.ry1 - fly.ry0) * e; distTarget = fly.d0 + (fly.d1 - fly.d0) * e; if (fly.t >= 1) fly = null; }
    else if (!dragging) { vx *= 0.92; vy *= 0.92; ry += vy; rx = Math.max(-1.3, Math.min(1.3, rx + vx)); idle += dt; if (idle > 4 && !reduce) ry -= dt * 0.04 * Math.min(1, (idle - 4) / 3); }
    globe.rotation.set(rx, ry, 0);
    dist += (distTarget - dist) * 0.12;
    // Shift the globe left on wide screens so the panel does not cover it.
    const shift = canvas.clientWidth > 760 ? -0.55 * (dist / 4.2) : 0;
    camera.position.set(-shift, canvas.clientWidth > 760 ? 0 : -0.75 * (dist / 4.2), dist); camera.lookAt(-shift, canvas.clientWidth > 760 ? 0 : -0.75 * (dist / 4.2), 0);
    clouds.material.uniforms.t.value = uni.t.value; if (!reduce) clouds.rotation.y = uni.t.value * 0.004;
    animToons(uni.t.value);
    globe.updateMatrixWorld(); camera.updateMatrixWorld(); declutter(dt);
    if (ring.visible) { ringT += dt; const s = 1 + (ringT % 1.6) * 2.2; ring.scale.set(s, s, s); ring.material.opacity = Math.max(0, 1 - (ringT % 1.6) / 1.6); }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const api = { setLand, setDreams, focus, setArcs, mark, flyTo, initToons, popToons, countryOf: d => (groupOf.get(d.id) || {}).country, onPick: null, onHover: null, ready: flagsReady };
  window.Globe = api;
})();
