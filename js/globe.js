// 3D night globe: dotted land, atmosphere, star field, glowing dream orbs and light threads.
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

  // Core sphere with a soft rim.
  const core = new T.Mesh(new T.SphereGeometry(0.995, 64, 64), new T.ShaderMaterial({
    uniforms: {}, vertexShader: 'varying vec3 vN;varying vec3 vP;void main(){vN=normalize(normalMatrix*normal);vP=(modelViewMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*vec4(vP,1.);}',
    fragmentShader: 'varying vec3 vN;varying vec3 vP;void main(){float f=pow(1.-abs(dot(vN,normalize(-vP))),2.5);vec3 c=mix(vec3(.02,.035,.11),vec3(.25,.35,.95),f);gl_FragColor=vec4(c,1.);}'
  }));
  globe.add(core);

  // Atmosphere glow.
  const atmo = new T.Mesh(new T.SphereGeometry(1.16, 64, 64), new T.ShaderMaterial({
    side: T.BackSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    vertexShader: 'varying vec3 vN;varying vec3 vP;void main(){vN=normalize(normalMatrix*normal);vP=(modelViewMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*vec4(vP,1.);}',
    fragmentShader: 'varying vec3 vN;varying vec3 vP;void main(){float f=pow(max(0.,dot(vN,normalize(vP))+.05),3.);gl_FragColor=vec4(vec3(.35,.45,1.)*f*1.6,f);}'
  }));
  scene.add(atmo);

  // Stars.
  { const n = 2500, pos = new Float32Array(n * 3), sz = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = new T.Vector3().randomDirection().multiplyScalar(30 + Math.random() * 30); pos.set([v.x, v.y, v.z], i * 3); sz[i] = Math.random(); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('s', new T.BufferAttribute(sz, 1));
    scene.add(new T.Points(g, new T.ShaderMaterial({ uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute float s;varying float a;uniform float t;void main(){a=.25+.5*s*(.6+.4*sin(t*.8+s*40.));vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=1.+s*1.8;gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(.85,.9,1.),a*smoothstep(.5,.0,d));}' }))); }

  const uni = { t: { value: 0 }, px: { value: renderer.getPixelRatio() } };
  const orbMat = new T.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `attribute vec3 col;attribute float sz;attribute float ph;attribute float hi;attribute float vis;
      varying vec3 vC;varying float vA;varying float vH;uniform float t;uniform float px;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vec3 n=normalize((modelViewMatrix*vec4(position,0.)).xyz);
        float facing=smoothstep(-.15,.25,dot(n,normalize(-mv.xyz)));
        float tw=.75+.25*sin(t*1.7+ph*6.283);vC=col;vH=hi;vA=facing*vis*(.55+.45*tw)*(1.+hi);
        gl_PointSize=(sz*(1.+hi*1.6)*tw)*px*(260./-mv.z);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec3 vC;varying float vA;varying float vH;void main(){float d=length(gl_PointCoord-.5)*2.;
      float core=smoothstep(.35,0.,d);float glow=exp(-d*d*4.)*.7;float ring=vH*smoothstep(.08,0.,abs(d-.8))*.6;
      gl_FragColor=vec4(vC*(glow*1.3+core*1.1)+vec3(core*.25)+vC*ring,(glow+core*.8+ring)*vA);}`
  });

  let landPts = null;
  function setLand(arr) {
    const n = arr.length / 2, pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = ll(arr[i * 2 + 1], arr[i * 2], 1.0); pos.set([v.x, v.y, v.z], i * 3); rnd[i] = Math.random(); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('r', new T.BufferAttribute(rnd, 1));
    landPts = new T.Points(g, new T.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false,
      vertexShader: 'attribute float r;varying float a;varying float y;uniform float px;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vec3 n=normalize((modelViewMatrix*vec4(position,0.)).xyz);a=smoothstep(-.1,.4,dot(n,normalize(-mv.xyz)));y=position.y;gl_PointSize=(1.6+r*.6)*px*(4.2/-mv.z);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying float a;varying float y;void main(){float d=length(gl_PointCoord-.5);vec3 c=mix(vec3(.38,.5,1.),vec3(.6,.85,1.),y*.5+.5);gl_FragColor=vec4(c,a*.55*smoothstep(.5,.2,d));}' }));
    globe.add(landPts);
  }

  // Dream orbs.
  let orbs = null, list = [], posArr = null;
  const tmpC = new T.Color();
  function setDreams(dreams, colorOf) {
    list = dreams;
    if (orbs) { globe.remove(orbs); orbs.geometry.dispose(); }
    const n = dreams.length; posArr = new Float32Array(n * 3);
    const col = new Float32Array(n * 3), sz = new Float32Array(n), ph = new Float32Array(n), hi = new Float32Array(n), vis = new Float32Array(n);
    const now = Date.now();
    dreams.forEach((d, i) => {
      const v = ll(d.lat, d.lon, 1.012); posArr.set([v.x, v.y, v.z], i * 3);
      tmpC.set(colorOf(d)); col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
      const ageDays = Math.max(0, (now - Date.parse(d.ts)) / 864e5);
      const fresh = Math.max(0.35, 1 - ageDays / 30); // dreams fade over a month
      sz[i] = (0.2 + 0.1 * Math.min(1, Math.log2(d.count || 1) / 4)) * fresh * (d.mine ? 1.6 : 1);
      ph[i] = Math.random(); vis[i] = 1; hi[i] = d.mine ? 0.6 : 0;
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(posArr, 3)); g.setAttribute('col', new T.BufferAttribute(col, 3));
    g.setAttribute('sz', new T.BufferAttribute(sz, 1)); g.setAttribute('ph', new T.BufferAttribute(ph, 1));
    g.setAttribute('hi', new T.BufferAttribute(hi, 1)); g.setAttribute('vis', new T.BufferAttribute(vis, 1));
    orbs = new T.Points(g, orbMat); orbs.renderOrder = 2; globe.add(orbs);
  }
  // focus: Map id->highlight(0..1) or null for all visible
  function focus(map, dimOthers) {
    if (!orbs) return;
    const hi = orbs.geometry.attributes.hi, vis = orbs.geometry.attributes.vis;
    list.forEach((d, i) => { const h = map && map.get(d.id); hi.array[i] = h != null ? h : (d.mine ? 0.6 : 0); vis.array[i] = !map || !dimOthers || h != null || d.mine ? 1 : 0.18; });
    hi.needsUpdate = vis.needsUpdate = true;
  }

  // Light threads between dreams, with a pulse travelling along each.
  const arcs = new T.Group(); globe.add(arcs);
  const arcMat = (c) => new T.ShaderMaterial({ uniforms: { t: uni.t, c: { value: new T.Color(c) }, o: { value: Math.random() } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'varying float u;void main(){u=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float t;uniform vec3 c;uniform float o;varying float u;void main(){float p=fract(t*.35+o);float head=smoothstep(.12,0.,abs(u-p));float base=.22*smoothstep(0.,.08,u)*smoothstep(1.,.92,u);gl_FragColor=vec4(c,base+head*.9);}' });
  function setArcs(pairs) {
    arcs.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); arcs.clear();
    for (const [a, b, color, w] of pairs) {
      const va = ll(a.lat, a.lon, 1.012), vb = ll(b.lat, b.lon, 1.012);
      const ang = va.angleTo(vb); if (ang < 0.01) continue;
      const mid = va.clone().add(vb).normalize().multiplyScalar(1.02 + ang * 0.35);
      const curve = new T.QuadraticBezierCurve3(va, mid, vb);
      arcs.add(new T.Mesh(new T.TubeGeometry(curve, 48, 0.0025 + 0.003 * (w || 0.5), 6, false), arcMat(color || '#ffcf5a')));
    }
  }

  // Ring pulse at a selected dream.
  const ring = new T.Mesh(new T.RingGeometry(0.02, 0.026, 48), new T.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
  ring.visible = false; ring.material.depthTest = false; ring.renderOrder = 3; globe.add(ring);
  let ringT = 0;
  function mark(d) {
    if (!d) { ring.visible = false; return; }
    const v = ll(d.lat, d.lon, 1.014); ring.position.copy(v); ring.lookAt(v.clone().multiplyScalar(2)); ring.visible = true; ringT = 0;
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

  const proj = new T.Vector3(), wp = new T.Vector3(), camDir = new T.Vector3();
  function pick(x, y) {
    if (!orbs) return null;
    const r = canvas.getBoundingClientRect(); let best = null, bd = 18 * 18;
    const vis = orbs.geometry.attributes.vis.array;
    for (let i = 0; i < list.length; i++) {
      if (vis[i] < 0.5) continue;
      wp.set(posArr[i * 3], posArr[i * 3 + 1], posArr[i * 3 + 2]).applyMatrix4(globe.matrixWorld);
      camDir.copy(camera.position).sub(wp); if (wp.dot(camDir) < 0) continue;
      proj.copy(wp).project(camera);
      const sx = (proj.x + 1) / 2 * r.width + r.left, sy = (1 - proj.y) / 2 * r.height + r.top;
      const d = (sx - x) ** 2 + (sy - y) ** 2; if (d < bd) { bd = d; best = list[i]; }
    }
    return best;
  }


  // Cartoon characters in 3D: Snoozy the Moon and Puff orbit the Earth; Dreamlings pop up above chosen dreams.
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
    const moon = sprite(tex('snoozy', Toons.snoozy(100)), 0.4); scene.add(moon); orbiters.push({ sp: moon, r: 1.75, sp0: 0.12, ph: 0.6, tilt: 0.35, base: 0.4 });
    const puff = sprite(tex('puff', Toons.dreamling('flying', 100)), 0.32); scene.add(puff); orbiters.push({ sp: puff, r: 1.45, sp0: -0.22, ph: 2.4, tilt: -0.25, base: 0.32 });
    const noodle = sprite(tex('noodle', Toons.dreamling('snake', 100)), 0.26); scene.add(noodle); orbiters.push({ sp: noodle, r: 1.6, sp0: 0.17, ph: 4.2, tilt: 0.6, base: 0.26 });
  }
  const pops = new T.Group(); globe.add(pops);
  function popToons(ds) {
    pops.children.forEach(c => c.material.dispose()); pops.clear();
    if (!window.Toons) return;
    ds.slice(0, 7).forEach((d, i) => {
      const sym = (d.symbols || [])[0]; if (!sym) return;
      const sp = sprite(tex('dl-' + sym, Toons.dreamling(sym, 100)), 0.001);
      const n = ll(d.lat, d.lon, 1).normalize();
      sp.userData = { n, born: uni.t.value + i * 0.12, size: i ? 0.13 : 0.2, ph: Math.random() * 6 };
      sp.position.copy(n).multiplyScalar(1.05); sp.material.depthTest = true;
      pops.add(sp);
    });
  }
  function animToons(t) {
    for (const o of orbiters) {
      const a = t * o.sp0 + o.ph;
      o.sp.position.set(Math.cos(a) * o.r, Math.sin(a * 1.3) * 0.25 + Math.sin(a) * o.tilt, Math.sin(a) * o.r);
      const behind = o.sp.position.z < -0.2 && Math.hypot(o.sp.position.x, o.sp.position.y) < 1.05;
      const near = o.sp.position.distanceTo(camera.position);
      o.sp.material.opacity = behind ? 0 : Math.max(0, Math.min(1, (near - 1.2) / 0.8));
      const k = 1 + Math.sin(t * 2 + o.ph) * 0.04; o.sp.scale.set(o.base * k, o.base * k, 1);
    }
    for (const sp of pops.children) {
      const u = sp.userData, age = Math.max(0, t - u.born);
      const pop = age < 0.6 ? Math.sin(age / 0.6 * Math.PI / 2) * (1 + 0.25 * Math.sin(age / 0.6 * Math.PI)) : 1;
      const sz = u.size * pop; sp.scale.set(sz, sz, 1);
      sp.position.copy(u.n).multiplyScalar(1.03 + u.size * 0.55 + Math.sin(t * 2.2 + u.ph) * 0.012);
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
    animToons(uni.t.value);
    if (ring.visible) { ringT += dt; const s = 1 + (ringT % 1.6) * 2.2; ring.scale.set(s, s, s); ring.material.opacity = Math.max(0, 1 - (ringT % 1.6) / 1.6); }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const api = { setLand, setDreams, focus, setArcs, mark, flyTo, initToons, popToons, onPick: null, onHover: null };
  window.Globe = api;
})();
