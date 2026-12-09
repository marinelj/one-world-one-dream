/* Dream walk: first-person dream films.
   One input (hold Space, or hold the picture) moves you forward. The dreamer is never on screen.
   Look around freely, 360 degrees: arrow keys (up, down, left, right), the small pad, or drag the picture.
   Looking turns the head only; walking still follows the dream's path.
   A tone value from 0 (sunny) to 1 (eerie) drives sky, fog, light, grading, grain and sound,
   so the whole picture follows the dream's tone (the dream's tag).
   API: window.DreamWalk (see the bottom of this file). One WebGL view is shared and moves
   between "slots" on the page; only the visible slot plays. */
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
  const CSS = `.dw{container-type:size;position:relative;width:100%;height:100%;overflow:hidden;background:#000;user-select:none;-webkit-user-select:none;border-radius:inherit}
.dw canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.dw .dw-c{touch-action:none;cursor:pointer}
.dw .dw-ov{pointer-events:none}
.dw-cap{position:absolute;left:50%;bottom:9%;transform:translate(-50%,8px);width:min(92%,760px);text-align:center;color:#fff;font:300 clamp(14px,2.6vw,30px)/1.28 Outfit,system-ui,sans-serif;text-shadow:0 2px 12px #000,0 0 3px #000;opacity:0;pointer-events:none}
.dw-cap.on{animation:dwcap 4.6s ease forwards}
@keyframes dwcap{0%{opacity:0;transform:translate(-50%,8px)}12%,78%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,0)}}
.dw-hint{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;color:#fff;pointer-events:none;font:14px/1.4 system-ui,sans-serif;text-shadow:0 2px 10px #000;width:90%}
.dw-hint kbd{display:inline-block;font:600 clamp(13px,1.6vw,18px) Outfit,system-ui,sans-serif;border:2px solid #fff;border-bottom-width:5px;border-radius:10px;padding:6px 40px;margin-bottom:8px;background:rgba(0,0,0,.35)}
.dw-hint p{margin:0}
.dw-hint[hidden]{display:none}
.dw-bar{position:absolute;left:0;right:0;top:0;height:3px;background:rgba(255,255,255,.1);pointer-events:none}
.dw-bar i{display:block;height:100%;width:0;background:var(--dw-acc,#ffd36b)}
.dw-wake{position:absolute;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.55);text-align:center;color:#fff}
.dw-wake[hidden]{display:none}
.dw-wake p{font:300 clamp(17px,2.8vw,28px)/1.3 Outfit,system-ui,sans-serif;margin:0 0 14px;padding:0 16px}
.dw-wake button{font:500 14px Outfit,system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.4);border:1px solid var(--dw-acc,#ffd36b);border-radius:999px;padding:7px 16px;cursor:pointer}
.dw-tag{position:absolute;left:10px;top:10px;font:600 11px Outfit,system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--dw-acc,#ffd36b);background:rgba(0,0,0,.45);border-radius:999px;padding:3px 9px;pointer-events:none}
.dw-tag:empty{display:none}
.dw .touch{display:none}
@media (pointer:coarse){.dw .touch{display:inline}.dw .keys{display:none}}
@container (max-width:560px){.dw-hint p{display:none}.dw-hint kbd{padding:4px 26px;margin:0}.dw-hint{top:42%}}
@media (prefers-reduced-motion:reduce){.dw-cap.on{animation:none;opacity:1;transform:translate(-50%,0)}}
.dw-look{position:absolute;right:var(--dw-look-r,12px);bottom:var(--dw-look-b,12px);display:grid;grid-template-columns:repeat(3,34px);grid-template-rows:repeat(3,34px);gap:2px;opacity:.62;transition:opacity .2s;z-index:2}
.dw-look:hover,.dw-look.on{opacity:1}
.dw-look button{all:unset;box-sizing:border-box;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:rgba(0,0,0,.42);border:1px solid rgba(255,255,255,.28);color:#fff;font:600 13px/1 system-ui,sans-serif;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent}
.dw-look button:hover{background:rgba(255,255,255,.16)}
.dw-look button.on{background:var(--dw-acc,#ffd36b);color:#111;border-color:var(--dw-acc,#ffd36b)}
.dw-look button:focus-visible{outline:2px solid var(--dw-acc,#ffd36b);outline-offset:2px}
.dw-look [data-k=ArrowUp]{grid-area:1/2}.dw-look [data-k=ArrowLeft]{grid-area:2/1}.dw-look [data-c]{grid-area:2/2;font-size:10px}.dw-look [data-k=ArrowRight]{grid-area:2/3}.dw-look [data-k=ArrowDown]{grid-area:3/2}
.dw-look[hidden]{display:none}
@container (max-width:420px){.dw-look{grid-template-columns:repeat(3,28px);grid-template-rows:repeat(3,28px)}.dw-look button{width:28px;height:28px}}
.dwslot{position:relative;aspect-ratio:16/10;border-radius:16px;overflow:hidden;background:#05060f;border:1px solid rgba(255,255,255,.12)}
.dwslot .dw-poster{position:absolute;inset:0;display:grid;place-items:center;border:0;color:#fff;font:500 15px Outfit,system-ui,sans-serif;cursor:pointer;width:100%}`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const root = document.createElement('div'); root.className = 'dw';
  root.innerHTML = '<canvas class="dw-c" aria-label="First-person dream. Hold Space, or touch and hold, to move forward. Arrow keys, or drag, to look around."></canvas><canvas class="dw-ov" aria-hidden="true"></canvas>' +
    '<div class="dw-bar" aria-hidden="true"><i></i></div><div class="dw-tag"></div><div class="dw-cap" role="status" aria-live="polite"></div>' +
    '<div class="dw-hint"><kbd><span class="keys">Space</span><span class="touch">Hold</span></kbd><p><span class="keys">Hold Space to walk into the dream. Arrow keys look around.</span><span class="touch">Touch and hold to walk into the dream. Drag to look around.</span></p></div>' +
    '<div class="dw-look" role="group" aria-label="Look around"><button type="button" tabindex="-1" data-k="ArrowUp" aria-label="Look up" title="Look up (arrow up)">&#9650;</button><button type="button" tabindex="-1" data-k="ArrowLeft" aria-label="Look left" title="Look left (arrow left)">&#9664;</button><button type="button" tabindex="-1" data-c aria-label="Look straight ahead" title="Look straight ahead">&#9679;</button><button type="button" tabindex="-1" data-k="ArrowRight" aria-label="Look right" title="Look right (arrow right)">&#9654;</button><button type="button" tabindex="-1" data-k="ArrowDown" aria-label="Look down" title="Look down (arrow down)">&#9660;</button></div>' +
    '<div class="dw-wake" hidden><div><p></p><button type="button">Dream it again</button></div></div>';
  const q = s => root.querySelector(s);
  const canvas = q('.dw-c');
  const LOWEND = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700 || (navigator.hardwareConcurrency || 8) <= 4;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const basePR = Math.min(devicePixelRatio, LOWEND ? 1.25 : 2); let prScale = 1, perfT = 0, perfN = 0; renderer.setPixelRatio(basePR);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, .05, 600);
  camera.layers.enable(0);
  // HDR picture: the scene renders into a half-float target, so lights, flames and the sun can go brighter than white.
  const ext = renderer.extensions, gl2 = renderer.capabilities.isWebGL2;
  const HDR = gl2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
  window.__dwq = { HDR, gl2, LOWEND };
  const rtOpt = { type: HDR ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const rt = new THREE.WebGLRenderTarget(4, 4, Object.assign({}, rtOpt, { depthBuffer: true, samples: gl2 ? (LOWEND ? 2 : 4) : 0 }));
  // Bloom chain (bright pass, 4 steps down, 3 steps up) and a light-shaft buffer.
  const bl = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, rtOpt)), bu = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(4, 4, rtOpt)), rays = new THREE.WebGLRenderTarget(4, 4, rtOpt);
  const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const pass = (fs, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });
  const brightM = pass(`uniform sampler2D tD;uniform float th;uniform vec2 px;varying vec2 vUv;
    void main(){vec3 c=vec3(0.);c+=texture2D(tD,vUv+px*vec2(-1.,-1.)).rgb;c+=texture2D(tD,vUv+px*vec2(1.,-1.)).rgb;c+=texture2D(tD,vUv+px*vec2(-1.,1.)).rgb;c+=texture2D(tD,vUv+px*vec2(1.,1.)).rgb;c*=.25;
      float l=max(c.r,max(c.g,c.b));float k=clamp(l-th+.25,0.,.5);k=k*k*2.;gl_FragColor=vec4(c*max(k,l-th)/max(l,1e-4),1.);}`, { tD: { value: null }, th: { value: .85 }, px: { value: new THREE.Vector2() } });
  const downM = pass(`uniform sampler2D tD;uniform vec2 px;varying vec2 vUv;
    void main(){vec3 c=texture2D(tD,vUv).rgb*4.;c+=texture2D(tD,vUv-px).rgb;c+=texture2D(tD,vUv+px).rgb;c+=texture2D(tD,vUv+vec2(px.x,-px.y)).rgb;c+=texture2D(tD,vUv-vec2(px.x,-px.y)).rgb;gl_FragColor=vec4(c/8.,1.);}`, { tD: { value: null }, px: { value: new THREE.Vector2() } });
  const upM = pass(`uniform sampler2D tD,tA;uniform vec2 px;varying vec2 vUv;
    void main(){vec3 c=vec3(0.);c+=texture2D(tD,vUv+vec2(-px.x*2.,0.)).rgb;c+=texture2D(tD,vUv+vec2(-px.x,px.y)).rgb*2.;c+=texture2D(tD,vUv+vec2(0.,px.y*2.)).rgb;c+=texture2D(tD,vUv+vec2(px.x,px.y)).rgb*2.;
      c+=texture2D(tD,vUv+vec2(px.x*2.,0.)).rgb;c+=texture2D(tD,vUv+vec2(px.x,-px.y)).rgb*2.;c+=texture2D(tD,vUv+vec2(0.,-px.y*2.)).rgb;c+=texture2D(tD,vUv+vec2(-px.x,-px.y)).rgb*2.;
      gl_FragColor=vec4(c/12.+texture2D(tA,vUv).rgb,1.);}`, { tD: { value: null }, tA: { value: null }, px: { value: new THREE.Vector2() } });
  const raysM = pass(`uniform sampler2D tD;uniform vec2 sp;uniform float dens;varying vec2 vUv;
    void main(){vec2 dv=(vUv-sp)*dens/40.;vec2 uv=vUv;float w=1.;vec3 c=vec3(0.);
      for(int i=0;i<40;i++){uv-=dv;c+=texture2D(tD,uv).rgb*w;w*=.955;}
      gl_FragColor=vec4(c/18.,1.);}`, { tD: { value: null }, sp: { value: new THREE.Vector2(.5, .6) }, dens: { value: .9 } });
  const post = pass(`uniform sampler2D tD,tB,tR;uniform float sat,con,vig,grain,time,flash,red,dark,ab,expo,bloom,shafts,hdr;uniform vec3 tint,flashCol,shaftCol;varying vec2 vUv;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      void main(){vec2 uv=vUv;vec2 dc=uv-.5;float d=length(dc);
        vec3 c;c.r=texture2D(tD,uv+dc*ab).r;c.g=texture2D(tD,uv).g;c.b=texture2D(tD,uv-dc*ab).b;
        c+=texture2D(tB,uv).rgb*bloom;
        c+=texture2D(tR,uv).rgb*shaftCol*shafts*.5;
        c=mix(c,aces(c*expo),hdr);
        float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,sat);c=(c-.5)*con+.5;c*=tint;
        c*=1.-vig*smoothstep(.25,.78,d);
        float n=h(uv*vec2(913.,577.)+fract(time*7.));c+=(n-.5)*grain;
        float edge=smoothstep(.28,.72,d+(h(floor(uv*40.)+floor(time*6.))-.5)*.06);
        c=mix(c,vec3(.32,0.,.01)*(.6+.4*n),clamp(red*edge,0.,1.));
        c=mix(c,vec3(0.),dark);c=mix(c,flashCol,flash);
        gl_FragColor=vec4(clamp(c,0.,1.),1.);}`, {
      tD: { value: rt.texture }, tB: { value: bu[0].texture }, tR: { value: rays.texture }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0 }, grain: { value: 0 },
      tint: { value: new THREE.Vector3(1, 1, 1) }, time: { value: 0 }, flash: { value: 0 }, flashCol: { value: new THREE.Vector3(1, 1, 1) },
      red: { value: 0 }, dark: { value: 0 }, ab: { value: 0 }, expo: { value: 1.25 }, bloom: { value: .6 }, shafts: { value: 0 }, shaftCol: { value: new THREE.Vector3(1, .9, .7) }, hdr: { value: 1 }
    });
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post); quad.frustumCulled = false; postScene.add(quad);
  function blit(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(postScene, postCam); }

  // Sky: gradient, haze at the horizon, sun or moon disc, slow clouds.
  const skyU = { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, .3, -1).normalize() }, sunCol: { value: new THREE.Color(1, .9, .7) }, sunSize: { value: 1 }, cloud: { value: .5 }, cloudCol: { value: new THREE.Color(1, 1, 1) }, time: { value: 0 }, night: { value: 0 }, cdark: { value: 0 } };
  const skyM = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 top,bot,sunDir,sunCol,cloudCol;uniform float sunSize,cloud,time,night,cdark;varying vec3 p;
      float hs(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
      float ns(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 q){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(q);q=q*2.03+vec2(1.7,9.2);a*=.5;}return v;}
      void main(){vec3 d=normalize(p);float y=d.y;
        vec3 c=mix(bot,top,smoothstep(-.02,.55,y));
        float s=max(dot(d,normalize(sunDir)),0.);
        c+=sunCol*(pow(s,6.)*.35+pow(s,48.)*.6)*(1.-night*.6);
        c=mix(c,bot,exp(-max(y,0.)*12.)*.4);
        if(y>0.){vec2 q=d.xz/(y+.12)*1.4+vec2(time*.012,time*.004);float cl=smoothstep(.55-cloud*.35,.95,fbm(q));
          vec3 cc=mix(cloudCol,sunCol*1.3,pow(s,4.)*.6)*(1.-night*.75);cc=mix(cc,top*.6,.25);cc*=1.-cdark*smoothstep(.38,.78,fbm(q*.55+vec2(3.1,7.7)));
          c=mix(c,cc*(.75+.35*fbm(q*2.3+1.)),cl*smoothstep(0.,.18,y)*.9);}
        c+=sunCol*smoothstep(.9994-.0006*sunSize,.99975-.0004*sunSize,s)*(night>.5?2.2:9.);
        gl_FragColor=vec4(c,1.);}`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 24), skyM);
  sky.renderOrder = -1;
  scene.add(sky);
  scene.fog = new THREE.FogExp2(0, .02);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.position.set(3, 10, 4); scene.add(sun); scene.add(sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(LOWEND ? 1024 : 2048, LOWEND ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .04; sun.shadow.radius = 3;
  // Reflections: the sky itself lights shiny things (wet roads, water, glass, cars).
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyM));
  let envRT = null, envKey = '', envAt = 0;
  function updateEnv(now) {
    const k = skyU.top.value.getHexString() + skyU.bot.value.getHexString() + skyU.sunCol.value.getHexString() + skyU.sunDir.value.y.toFixed(1);
    if (k === envKey || now - envAt < 400) return; envKey = k; envAt = now;
    const old = envRT; envRT = pmrem.fromScene(envScene, 0, .1, 100); scene.environment = envRT.texture; if (old) old.dispose();
  }
  // Floating dust, pollen or ash in the air around the camera.
  const dustG = new THREE.BufferGeometry(); { const p = new Float32Array(500 * 3); for (let i = 0; i < 500; i++) { p[i * 3] = (Math.random() - .5) * 16; p[i * 3 + 1] = Math.random() * 5; p[i * 3 + 2] = (Math.random() - .5) * 16; } dustG.setAttribute('position', new THREE.BufferAttribute(p, 3)); }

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
  T.noise = tex(512, 512, (g, w) => {
    g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, w, w);
    for (let k = 0; k < 3; k++) for (let i = 0; i < [60, 400, 4000][k]; i++) { const r = [60, 14, 2.2][k] * rnd(.5, 1.4), v = rnd(150, 255) | 0; g.fillStyle = `rgba(${v},${v},${v},${[.12, .16, .35][k]})`; const x = rnd(0, w), y = rnd(0, w); [[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]].forEach(([ox, oy]) => { g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill(); }); }
  }, [1, 1]);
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
  const ov = q('.dw-ov'), og = ov.getContext('2d');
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
    S.drone.gain.setTargetAtTime(S.on && !(dream && dream.noDrone) ? .025 + tone.t * .07 + (extra || 0) * .08 : 0, now, .3);
    S.lp.frequency.setTargetAtTime(900 - tone.t * 650, now, .3);
    S.osc.forEach((o, i) => o.frequency.setTargetAtTime([55, 55.6, 82.4][i] * (1 - tone.t * .22) * (i === 2 ? lerp(1, .94, tone.t) : 1), now, .3));
  }
  function blip(kind, vol) {
    if (!S.on || !S.ctx) return; const C = S.ctx, t = C.currentTime, g = C.createGain(); g.connect(S.master);
    if (kind === 'beat') { const o = C.createOscillator(); o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + .18); o.connect(g); g.gain.setValueAtTime(vol || .5, t); g.gain.exponentialRampToValueAtTime(.001, t + .25); o.start(t); o.stop(t + .3); return; }
    const s = C.createBufferSource(); s.buffer = S.noise; const f = C.createBiquadFilter(); s.connect(f); f.connect(g);
    if (kind === 'step') { f.type = 'lowpass'; f.frequency.value = 260; g.gain.setValueAtTime(vol || .6, t); g.gain.exponentialRampToValueAtTime(.001, t + .16); }
    if (kind === 'foot') { f.type = 'bandpass'; f.frequency.value = 380 + Math.random() * 160; f.Q.value = .8; g.gain.setValueAtTime(vol || .12, t); g.gain.exponentialRampToValueAtTime(.001, t + .11); }
    if (kind === 'click') { f.type = 'highpass'; f.frequency.value = 2500; g.gain.setValueAtTime(vol || .5, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); }
    if (kind === 'hit') { f.type = 'lowpass'; f.frequency.value = 1200; g.gain.setValueAtTime(vol || 1, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.2); }
    if (kind === 'wind') { f.type = 'bandpass'; f.frequency.value = 500; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol || .25, t + .2); g.gain.linearRampToValueAtTime(0, t + .5); }
    s.start(t); s.stop(t + 1.3);
  }

  /* ---------- Shared state passed to dreams ---------- */
  const EYE = 1.62;
  const fx = { shake: 0, red: 0, flash: 0, flashCol: [1, 1, 1], dark: 0, ab: 0, lockMove: false, camY: 0, pitch: 0, roll: 0, heart: 0, fogMul: 1, night: 0, weather: 'clear', autoMove: false, underwater: 0 };

  T.flame = tex(128, 256, (g) => {
    const r = g.createRadialGradient(64, 190, 4, 64, 170, 110); r.addColorStop(0, 'rgba(255,255,220,1)'); r.addColorStop(.25, 'rgba(255,200,80,.95)'); r.addColorStop(.6, 'rgba(255,90,20,.55)'); r.addColorStop(1, 'rgba(255,40,0,0)');
    g.fillStyle = r; g.beginPath(); g.moveTo(64, 0); g.bezierCurveTo(100, 90, 128, 150, 110, 210); g.quadraticCurveTo(64, 260, 18, 210); g.bezierCurveTo(0, 150, 30, 90, 64, 0); g.fill();
  });
  T.fpart = tex(128, 128, (g) => { const r = g.createRadialGradient(64, 70, 0, 64, 64, 62); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.55)'); r.addColorStop(.7, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${rnd(.05, .25)})`; g.beginPath(); g.arc(rnd(0, 128), rnd(0, 128), rnd(4, 16), 0, 7); g.fill(); } });
  T.stone = tex(512, 512, (g, w) => { g.fillStyle = '#cfc4b0'; g.fillRect(0, 0, w, w); for (let y = 0, r = 0; y < w; y += 64, r++) for (let x = (r % 2) * -64; x < w; x += 128) { const v = rnd(-14, 14) | 0; g.fillStyle = `rgb(${200 + v},${190 + v},${172 + v})`; g.fillRect(x + 3, y + 3, 122, 58); for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(80,60,40,${rnd(.02, .07)})`; g.beginPath(); g.arc(x + rnd(0, 128), y + rnd(0, 64), rnd(2, 12), 0, 7); g.fill(); } } }, [6, 2]);
  T.flag = tex(512, 512, (g, w) => { g.fillStyle = '#7a7268'; g.fillRect(0, 0, w, w); for (let y = 0; y < w; y += 128) for (let x = 0; x < w; x += 128) { const v = rnd(-12, 12) | 0; g.fillStyle = `rgb(${150 + v},${142 + v},${130 + v})`; g.fillRect(x + 3, y + 3, 122, 122); for (let i = 0; i < 20; i++) { g.fillStyle = `rgba(40,30,20,${rnd(.03, .08)})`; g.beginPath(); g.arc(x + rnd(0, 128), y + rnd(0, 128), rnd(3, 16), 0, 7); g.fill(); } } }, [4, 20]);
  T.beam = tex(64, 256, (g) => { const r = g.createLinearGradient(0, 0, 0, 256); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(.6, 'rgba(255,255,255,.25)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 256); const s2 = g.createLinearGradient(0, 0, 64, 0); s2.addColorStop(0, 'rgba(0,0,0,1)'); s2.addColorStop(.3, 'rgba(0,0,0,0)'); s2.addColorStop(.7, 'rgba(0,0,0,0)'); s2.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = s2; g.fillRect(0, 0, 64, 256); });
  T.board = tex(512, 256, (g) => { g.fillStyle = '#1f3a2c'; g.fillRect(0, 0, 512, 256); g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '56px Georgia, serif'; g.textAlign = 'center'; g.fillText('TIME IS UP', 256, 120); g.font = '28px Georgia, serif'; g.fillText('Question 1 of 40', 256, 180); });
  T.sign = tex(256, 128, (g) => { g.fillStyle = '#c9b48a'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#3a2a1a'; g.font = 'bold 80px Georgia, serif'; g.textAlign = 'center'; g.fillText('?', 128, 98); g.fillRect(20, 54, 60, 14); g.beginPath(); g.moveTo(10, 61); g.lineTo(40, 36); g.lineTo(40, 86); g.fill(); });

  /* ===================== THE DREAM, BUILT FROM ITS SCRIPT =====================
     A script is a list of beats (see js/script.js). Each beat becomes one stretch of the walk:
     its place, its people, its things and its event, in the order the dream tells them.
     Stretches are joined by a short fade, the way dreams cut from one place to the next. */
  const C = h => new THREE.Color(h);
  const M = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .85, envMapIntensity: .4 }, o || {}));
  const add = (g, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); g.add(m); return m; };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  T.windows = tex(128, 256, (g, w, h) => { g.fillStyle = '#2a2a30'; g.fillRect(0, 0, w, h); for (let y = 8; y < h; y += 22) for (let x = 8; x < w; x += 24) { g.fillStyle = Math.random() < .45 ? '#ffd98a' : '#1a1a22'; g.fillRect(x, y, 14, 14); } });
  T.glyphs = tex(512, 512, (g) => { g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#222'; g.font = '30px serif'; const ch = 'ꙮᚠᛟ⍟⌘ꝏ☍⟁⧖ꖴᘐᗣᕦᔕ⨀⩫ꕥ'; for (let y = 60; y < 500; y += 44) { let s = ''; for (let i = 0; i < 16; i++) s += ch[Math.floor(Math.random() * ch.length)]; g.fillText(s, 30, y); } g.strokeStyle = '#a00'; g.lineWidth = 3; g.strokeRect(10, 10, 492, 492); });
  T.phone = tex(256, 480, (g) => { g.fillStyle = '#0c0c10'; g.fillRect(0, 0, 256, 480); g.fillStyle = '#2a2e38'; g.fillRect(14, 30, 228, 420); g.fillStyle = '#fff'; g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('No map', 128, 220); g.font = '22px system-ui, sans-serif'; g.fillStyle = '#ff6a6a'; g.fillText('No signal', 128, 262); g.strokeStyle = '#8890a0'; g.lineWidth = 3; g.beginPath(); g.arc(128, 140, 34, 0, 7); g.stroke(); g.fillStyle = '#8890a0'; g.font = 'bold 40px system-ui'; g.fillText('?', 128, 154); });
  T.stained = tex(128, 256, (g) => { const cs = ['#d8343a', '#3a6ee8', '#e8b73a', '#3aa64a', '#8a4ad8']; for (let y = 0; y < 256; y += 32) for (let x = 0; x < 128; x += 32) { g.fillStyle = pick(cs); g.fillRect(x, y, 32, 32); } g.strokeStyle = '#111'; g.lineWidth = 4; for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); } for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } });
  T.smile = tex(256, 128, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.arc(128, 20, 70, .5, Math.PI - .5); g.stroke(); });

  // Sky extras shared by every dream: stars at night, rain or snow.
  const starG = new THREE.BufferGeometry(); { const p = new Float32Array(900 * 3); for (let i = 0; i < 900; i++) { const v = new THREE.Vector3(rnd(-1, 1), rnd(.05, 1), rnd(-1, 1)).normalize().multiplyScalar(400); p.set([v.x, v.y, v.z], i * 3); } starG.setAttribute('position', new THREE.BufferAttribute(p, 3)); }
  const stars = new THREE.Points(starG, new THREE.PointsMaterial({ size: 1.6, color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false, sizeAttenuation: false })); scene.add(stars);
  const precipG = new THREE.BufferGeometry(); { const p = new Float32Array(1500 * 3); for (let i = 0; i < 1500; i++) p.set([rnd(-14, 14), rnd(0, 14), rnd(-20, 6)], i * 3); precipG.setAttribute('position', new THREE.BufferAttribute(p, 3)); }
  const precip = new THREE.Points(precipG, new THREE.PointsMaterial({ size: .05, color: 0xbfd0ff, transparent: true, opacity: .7, depthWrite: false })); precip.visible = false; scene.add(precip);
  const RN = LOWEND ? 1400 : 3000, rainG = new THREE.BufferGeometry(), rainP = new Float32Array(RN * 6); for (let i = 0; i < RN; i++) { const x = rnd(-12, 12), y = rnd(0, 12), z = rnd(-22, 4); rainP.set([x, y, z, x + .04, y + .55, z], i * 6); } rainG.setAttribute('position', new THREE.BufferAttribute(rainP, 3));
  const splashes = []; function makeSplashes() { if (splashes.length || !FX.rain_splash) return; for (let i = 0; i < (LOWEND ? 18 : 36); i++) { const m = new THREE.SpriteMaterial({ map: null, color: new THREE.Color(.8, .85, .95), transparent: true, depthWrite: false, opacity: .8 }); const sp = new THREE.Sprite(m); sp.scale.set(.45, .45, 1); sp.visible = false; scene.add(sp); const f = flip('rain_splash', Math.random()); m.map = f.t; f.restart = () => { sp.position.set(camera.position.x + rnd(-4, 4), .12, camera.position.z - rnd(.5, 9)); }; f.restart(); splashes.push(sp); } }
  const rain = new THREE.LineSegments(rainG, new THREE.LineBasicMaterial({ color: new THREE.Color(.75, .82, .95), transparent: true, opacity: .32, depthWrite: false })); rain.frustumCulled = false; rain.visible = false; scene.add(rain);

  const dust = new THREE.Points(dustG, new THREE.PointsMaterial({ size: .05, map: T.glow, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending })); dust.frustumCulled = false; scene.add(dust);
  /* ---------- Detail kit: trees, grass, water, people ---------- */
  function mergeGeos(list) {
    const parts = list.map(p => p.index ? p.toNonIndexed() : p); let n = 0; parts.forEach(p => n += p.attributes.position.count);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
    parts.forEach(p => { const c = p.attributes.position.count; pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); if (p.attributes.color) col.set(p.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + c) * 3); o += c; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere(); return g;
  }
  const wob = (x, y, z, f) => Math.sin(x * f + 1.3) * Math.cos(y * f * 1.3 + .7) * Math.sin(z * f * .9 + 2.1) + .5 * Math.sin(x * f * 2.3 + z * f * 1.7 + y * f * .6);
  function paint(geo, fn) { const p = geo.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color(); for (let i = 0; i < p.count; i++) { fn(col, p.getX(i), p.getY(i), p.getZ(i), i); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; }
  // a soft lump of leaves: displaced sphere, normals point out from the crown so it shades like foliage, not facets
  function leafBlob(r, cx, cy, cz, crown, base) {
    const geo = new THREE.IcosahedronGeometry(r, 3), p = geo.attributes.position, n = geo.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + wob(v.x + cx, v.y + cy, v.z + cz, 2.6 / r) * .22 + wob(v.x * 3, v.y * 3, v.z * 3, 4 / r) * .04; v.multiplyScalar(k).add(c.set(cx, cy, cz)); p.setXYZ(i, v.x, v.y, v.z); v.sub(crown).normalize().multiplyScalar(.6).add(c.fromBufferAttribute(n, i).multiplyScalar(.4)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    const lo = crown.y - 2, hi = crown.y + 2;
    return paint(geo, (col, x, y, z) => { const h = clamp((y - lo) / (hi - lo), 0, 1); col.copy(base).multiplyScalar(.5 + h * .75 + wob(x, y, z, 3.1) * .08); });
  }
  function barkGeo(r0, r1, h, y0, rx, rz) { const g = new THREE.CylinderGeometry(r1, r0, h, 9, 4); g.translate(0, h / 2, 0); if (rx || rz) { g.rotateX(rx || 0); g.rotateZ(rz || 0); } g.translate(0, y0 || 0, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin(p.getY(i) * 1.7) * .03); g.computeVertexNormals(); return paint(g, (col, x, y) => col.setRGB(.36, .26, .18).multiplyScalar(.8 + Math.sin(y * 9 + x * 20) * .1)); }
  const TREES = {};
  function treeKind(kind) {
    if (TREES[kind]) return TREES[kind];
    let trunk, leaf;
    if (kind === 'pine') {
      trunk = barkGeo(.24, .08, 8, 0);
      const parts = []; for (let k = 0; k < 6; k++) { const r = lerp(2.3, .6, k / 5), y = 1.8 + k * 1.05, cg = new THREE.ConeGeometry(r, 2.2, 14, 3); const p = cg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), yy = p.getY(i); const j = 1 + wob(x, yy + y, z, 3) * .14; p.setXYZ(i, x * j, yy + (yy < -1 ? -.25 * Math.abs(Math.sin(Math.atan2(z, x) * 5)) : 0), z * j); } cg.translate(0, y + 1.1, 0); cg.computeVertexNormals(); parts.push(paint(cg, (col, x, yy, z) => { const loc = (yy - y) / 2.2; col.setRGB(.13, .27, .16).multiplyScalar(.55 + loc * .7 + wob(x, yy, z, 4) * .08); })); }
      leaf = mergeGeos(parts);
    } else if (kind === 'birch') {
      trunk = paint(barkGeo(.13, .07, 7, 0), (col, x, y) => col.setRGB(.86, .84, .8).multiplyScalar(Math.sin(y * 13 + x * 30) > .75 ? .25 : 1));
      const crown = new THREE.Vector3(0, 5.6, 0), base = new THREE.Color(.42, .62, .26); leaf = mergeGeos([[0, 5.8, 0, 1.3], [.7, 5, .3, 1], [-.6, 4.8, -.2, 1], [0, 6.8, .1, .9], [.2, 4.2, -.5, .8]].map(([x, y, z, r]) => leafBlob(r, x, y, z, crown, base)));
    } else {
      trunk = mergeGeos([barkGeo(.32, .18, 3.4, 0), barkGeo(.13, .06, 1.9, 2.4, .1, .75), barkGeo(.12, .06, 1.7, 2.7, -.2, -.8)]);
      const crown = new THREE.Vector3(0, 4.6, 0), base = new THREE.Color(.3, .5, .2); const bl = [[0, 4.8, 0, 1.8], [1.4, 4.3, .4, 1.3], [-1.3, 4.4, -.3, 1.35], [.3, 5.9, -.4, 1.3], [-.4, 4, 1.1, 1.15], [.5, 4.1, -1.2, 1.2], [-.8, 5.5, .6, 1.1]];
      leaf = mergeGeos(bl.map(([x, y, z, r]) => leafBlob(r, x, y, z, crown, base)));
    }
    return (TREES[kind] = { trunk, leaf });
  }
  const leafMat = c => M(c || '#ffffff', { vertexColors: true, roughness: .92, envMapIntensity: .25 }), barkMat = M('#ffffff', { vertexColors: true, roughness: 1 });
  function oneTree(kind, color) { const g = new THREE.Group(), id = modelFor(kind); if (id) { MODELS[id].forEach(p => add(g, p.geo, p.mat)); g.scale.setScalar(MODEL_K[kind] || .6); const w = new THREE.Group(); w.add(g); return w; } const k = treeKind(kind); add(g, k.trunk, barkMat); add(g, k.leaf, leafMat(color)); return g; }
  // many trees at once: one instanced trunk mesh and one leaf mesh per kind
  function plantTrees(g, list, color) {
    const by = {}; list.forEach(t => { const id = modelFor(t.kind); if (id) t.model = id; else if (t.kind === 'bush') return; const key = id || t.kind; (by[key] = by[key] || []).push(t); });
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    Object.keys(by).forEach(key => { const arr = by[key], mdl = MODELS[key], k = mdl ? null : treeKind(key), lm = mdl ? null : leafMat(color), mk = mdl ? MODEL_K[arr[0].kind] || .6 : 1;
      (mdl ? mdl.map(p => [p.geo, p.mat]) : [[k.trunk, barkMat], [k.leaf, lm]]).forEach(([geo, mat]) => { const im = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((t, i) => { e.set(rnd(-.04, .04), t.ry, rnd(-.04, .04)); q4.setFromEuler(e); m4.compose(v.set(t.x, t.y || 0, t.z), q4, sc.setScalar(t.s * mk)); im.setMatrixAt(i, m4); }); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; g.add(im); });
    });
  }
  // Real models made by Antigravity in Blender (see assets/manifest.json). The procedural shapes above stay as the fallback.
  // grass_clump v2 (1.25 m wide, 448 tris): far fewer instances cover the same ground
  const MODELS = {}, USE_CLUMPS = true; let modelsReady = false;
  const modelBase = document.currentScript && document.currentScript.src ? new URL('../assets/models/', document.currentScript.src).href : 'assets/models/';
  const MODEL_OF = { oak: ['tree_oak_1', 'tree_oak_2'], pine: ['tree_pine_1', 'tree_pine_2'], birch: ['tree_birch_1'], bush: ['bush_1'] };
  const MODEL_K = { oak: .6, pine: .62, birch: .68, bush: .9 };
  // COLOR_0.r in the models is how much each vertex bends in the wind (0 at the trunk, 1 at the leaf tips)
  function windify(mat, amt) {
    mat.vertexColors = false; mat.envMapIntensity = .35;
    mat.onBeforeCompile = sh => { sh.uniforms.uTime = grassU.uTime; sh.vertexShader = 'uniform float uTime;\n#ifndef USE_COLOR\nattribute vec3 color;\n#endif\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vec3 wpos = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
      #else
      vec3 wpos = vec3(0.);
      #endif
      float bend = color.r * ${amt.toFixed(3)};
      transformed.x += (sin(uTime * 1.1 + wpos.x * .3 + wpos.z * .2) + .4 * sin(uTime * 2.7 + position.y * .5 + wpos.z)) * bend;
      transformed.z += cos(uTime * .9 + wpos.z * .3 + position.x * .2) * bend * .6;`); };
    mat.customProgramCacheKey = () => 'wind' + amt;
  }
  function loadModels() {
    if (!THREE.GLTFLoader) return; const L = new THREE.GLTFLoader(), plants = ['tree_oak_1', 'tree_oak_2', 'tree_pine_1', 'tree_pine_2', 'tree_birch_1', 'bush_1'].concat(USE_CLUMPS ? ['grass_clump'] : []), only = window.DW_ONLY_MODELS, ids = plants.concat(PROPS).filter(id => !only || only.includes(id)); let n = 0; if (!ids.length) { modelsReady = true; return; }
    const done = () => { if (++n < ids.length) return; modelsReady = true; window.__dwq && (window.__dwq.models = Object.keys(MODELS)); if (dream && d < 3) load(spec); };
    ids.forEach(id => L.load((window.DW_MODELS && window.DW_MODELS[id]) || modelBase + id + '.glb', gl => { const parts = []; gl.scene.updateMatrixWorld(true); gl.scene.traverse(o => { if (!o.isMesh) return; const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); geo.computeBoundingSphere(); const mat = o.material;
        if (plants.includes(id)) windify(mat, id === 'grass_clump' ? .1 : id === 'bush_1' ? .08 : .28); else { mat.envMapIntensity = .5; const gm = GLOW_MAT[mat.name]; if (gm) glowMats.push(Object.assign({ m: mat }, gm)); }
        let hinge = null; for (let a = o; a; a = a.parent) if (/Leaf/.test(a.name)) { hinge = new THREE.Vector3().setFromMatrixPosition(a.matrixWorld); break; }
        if (hinge) parts.push({ geo: geo.translate(-hinge.x, -hinge.y, -hinge.z), mat, hinge }); else parts.push({ geo, mat }); }); if (parts.length) MODELS[id] = parts; done(); }, undefined, done));
  }
  // props from T4; emissive materials glow more at night
  const PROPS = ['house_1', 'house_2', 'street_lamp', 'church_arch', 'church_pew', 'school_desk', 'bed', 'door', 'car_1', 'bench', 'bathtub'];
  const GLOW_MAT = { Window: { day: .12, night: 2.6 }, Bulb: { day: .6, night: 5 }, CarHeadlight: { day: .3, night: 3 }, CarTaillight: { day: .3, night: 2 } }, glowMats = [];
  const PROP_MODEL = { house: () => pick(['house_1', 'house_2']), desk: 'school_desk', bed: 'bed', door: 'door', car: 'car_1', streetlamp: 'street_lamp', bench: 'bench', bathtub: 'bathtub', pew: 'church_pew', arch: 'church_arch' };
  const PROP_SCALE = { house: .75 }, PEW_RY = Math.PI;
  function modelGroup(id, sc) {
    const parts = MODELS[id]; if (!parts) return null; const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner); let leaf = null;
    parts.forEach(p => { if (p.hinge) { if (!leaf) { leaf = new THREE.Group(); leaf.position.copy(p.hinge); inner.add(leaf); } leaf.add(new THREE.Mesh(p.geo, p.mat)); } else inner.add(new THREE.Mesh(p.geo, p.mat)); });
    if (sc) inner.scale.setScalar(sc); g.userData.leaf = leaf; return g;
  }
  function propModel(what, c) {
    const mid = PROP_MODEL[what]; if (!mid) return null; const g = modelGroup(typeof mid === 'function' ? mid() : mid, PROP_SCALE[what]); if (!g) return null;
    if (what === 'door') { const glow = add(g, new THREE.PlaneGeometry(.85, 2.05), new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0 }), 0, 1.05, .02); g.userData.glow = glow; }
    if (c && (what === 'car' || what === 'bed')) g.traverse(o => { if (o.isMesh && /CarPaint|Blanket/.test(o.material.name)) { o.material = o.material.clone(); o.material.color.set(c); } });
    return g;
  }
  // Flipbook effects from T5 (8 x 8 frames, frame 1 top-left). Png files are served as they are.
  const FX = {}, FXINFO = { fire: { fps: 24 }, smoke: { fps: 20 }, rain_splash: { fps: 30, once: 1 }, blood_splatter: { fps: 30, once: 1 } }, flips = [];
  const fxBase = document.currentScript && document.currentScript.src ? new URL('../assets/fx/', document.currentScript.src).href : 'assets/fx/';
  function loadFx() { const L = new THREE.TextureLoader(), only = window.DW_ONLY_FX; Object.keys(FXINFO).filter(id => !only || only.includes(id)).forEach(id => L.load(fxBase + id + '_8x8.png', t => { t.repeat.set(1 / 8, 1 / 8); t.anisotropy = 4; FX[id] = t; })); }
  function flip(id, ph) { const t = FX[id].clone(); t.needsUpdate = true; const f = { t, id, t0: time, ph: ph || 0 }; flips.push(f); setFrame(t, 0); return f; }
  function setFrame(t, f) { t.offset.set((f % 8) / 8, 1 - (Math.floor(f / 8) + 1) / 8); }
  function runFlips() { for (let i = flips.length - 1; i >= 0; i--) { const f = flips[i], info = FXINFO[f.id]; let n = Math.floor((time - f.t0) * info.fps + f.ph * 64); if (info.once) { if (n >= 63) { n = 63; if (f.done) { flips.splice(i, 1); continue; } f.done = !f.restart; if (f.restart) { f.restart(); f.t0 = time; n = 0; } } } else n = ((n % 64) + 64) % 64; setFrame(f.t, n); } }
  // Objects from the dream that have no built-in model: library glb, or a stand-in Claude drew (js/objects.js)
  const glbCache = new Map();
  function loadGlb(url) { if (!glbCache.has(url)) glbCache.set(url, new Promise(res => { if (!THREE.GLTFLoader) return res(null); new THREE.GLTFLoader().load(url, gl => res(gl.scene), undefined, () => res(null)); })); return glbCache.get(url); }
  function fromRecipe(rec) {
    const g = new THREE.Group(), D = Math.PI / 180;
    rec.parts.forEach(p => { const z = p.size; let geo;
      if (p.shape === 'box') geo = B(z[0], z[1], z[2]); else if (p.shape === 'cylinder') geo = new THREE.CylinderGeometry(z[0], z[0], z[1], 20); else if (p.shape === 'sphere') geo = new THREE.SphereGeometry(z[0], 20, 14); else if (p.shape === 'cone') geo = new THREE.ConeGeometry(z[0], z[1], 20); else geo = new THREE.TorusGeometry(z[0], Math.min(z[1], z[0]), 10, 28);
      const m = add(g, geo, M(p.color, { metalness: p.metal, roughness: p.rough }), p.pos[0], p.pos[1], p.pos[2]); m.rotation.set(p.rot[0] * D, p.rot[1] * D, p.rot[2] * D); });
    return g;
  }
  function fitHeight(obj, h) { const bb = new THREE.Box3().setFromObject(obj), hh = bb.max.y - bb.min.y; if (hh > .01 && h && (hh / h > 1.6 || h / hh > 1.6)) obj.scale.multiplyScalar(h / hh); const bb2 = new THREE.Box3().setFromObject(obj); obj.position.y -= bb2.min.y; return obj; }
  function dreamObject(t) {
    const g = new THREE.Group(), h = clamp(+t.height || 1, .05, 12);
    let ph = t.what !== 'new' ? thing(t.what, t.color) : null;
    if (!ph) { ph = new THREE.Mesh(B(h * .6, h, h * .6), new THREE.MeshStandardMaterial({ color: C(t.color || '#cfd6ff'), transparent: true, opacity: .35, emissive: C('#3a4060'), roughness: .3 })); ph.position.y = h / 2; ph.userData.shimmer = 1; }
    g.add(ph); g.userData.name = t.name;
    const R = window.DreamObjects; if (!R) return g;
    R.resolve(t.name, h).then(async r => { if (!r) return; let obj = null;
      if (r.glb) { const sc = await loadGlb(r.glb); if (sc) obj = sc.clone(true); }
      if (!obj && r.recipe) obj = fromRecipe(r.recipe);
      if (!obj) return; fitHeight(obj, r.height || h); obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); g.remove(ph); g.add(obj); }).catch(() => {});
    return g;
  }
  const modelFor = kind => { const ids = (MODEL_OF[kind] || []).filter(i => MODELS[i]); return ids.length ? pick(ids) : null; };
  // grass: thousands of instanced tufts that sway in the wind
  const grassU = { uTime: { value: 0 } };
  const tuftGeo = (() => { const parts = []; for (let b = 0; b < 7; b++) { const a = rnd(0, Math.PI * 2), h = rnd(.28, .6), w = rnd(.025, .045), lean = rnd(.05, .22), ox = rnd(-.12, .12), oz = rnd(-.12, .12); const pg = new THREE.PlaneGeometry(w, h, 1, 3); pg.translate(0, h / 2, 0); const p = pg.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / h; p.setX(i, p.getX(i) * (1 - t * .9)); p.setZ(i, t * t * lean * h * 2); } pg.rotateY(a); pg.translate(ox, 0, oz); const n = pg.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); parts.push(paint(pg, (col, x, y) => { const t = y / .6; col.setRGB(.55 + t * .5, .7 + t * .45, .5 + t * .25); })); } return mergeGeos(parts); })();
  function grassMat(col) {
    const m = M(col, { vertexColors: true, side: THREE.DoubleSide, roughness: .95, envMapIntensity: .2 });
    m.onBeforeCompile = sh => { sh.uniforms.uTime = grassU.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vec3 wp = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz; float hh = position.y * position.y;
      transformed.x += (sin(uTime * 1.6 + wp.x * .45 + wp.z * .3) * .7 + sin(uTime * 3.7 + wp.z * 1.3) * .3) * hh * .5;
      transformed.z += cos(uTime * 1.2 + wp.z * .4) * hh * .3;
      #endif`); };
    return m;
  }
  function sowGrass(g, len, col, hAt, o) {
    o = o || {}; const gc = USE_CLUMPS && MODELS.grass_clump && MODELS.grass_clump[0], n = Math.round((LOWEND ? .45 : 1) * (o.n || 5200) * len / 26 * (gc ? .16 : 1)), im = gc ? new THREE.InstancedMesh(gc.geo, gc.mat, n) : new THREE.InstancedMesh(tuftGeo, grassMat(col), n);
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const gap = o.gap || 1, far = o.far || 15;
    for (let i = 0; i < n; i++) { const side = Math.random() < .5 ? -1 : 1, x = side * (gap + Math.pow(Math.random(), 1.6) * (far - gap)), z = -rnd(-4, len + 4); if (o.skip && o.skip(x)) { im.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; } e.set(0, rnd(0, 6.3), 0); q4.setFromEuler(e); const s = rnd(.7, 1.5) * (1 + Math.abs(x) * .03); m4.compose(v.set(x, hAt(x, z) - .02, z), q4, sc.set(s, s * rnd(.8, 1.3), s)); im.setMatrixAt(i, m4); }
    im.frustumCulled = false; im.receiveShadow = true; im.userData.noCast = 1; g.add(im); return im;
  }
  // water: a moving normal map so the surface catches the sky and the sun
  const waterN = (() => { const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), im = g.createImageData(S, S), H = new Float32Array(S * S), P2 = Math.PI * 2;
    const waves = []; for (let k = 0; k < 14; k++) waves.push([Math.round(rnd(1, 9)) * (Math.random() < .5 ? -1 : 1), Math.round(rnd(1, 9)), rnd(0, 6), rnd(.3, 1) / (1 + k * .25)]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let h = 0; waves.forEach(([a, b, ph, amp]) => h += Math.sin((a * x + b * y) / S * P2 + ph) * amp); H[y * S + x] = h; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const dx = H[y * S + (x + 1) % S] - H[y * S + (x + S - 1) % S], dy = H[((y + 1) % S) * S + x] - H[((y + S - 1) % S) * S + x]; const nx = -dx * 2.2, ny = -dy * 2.2, l = Math.hypot(nx, ny, 1), i = (y * S + x) * 4; im.data[i] = (nx / l * .5 + .5) * 255; im.data[i + 1] = (ny / l * .5 + .5) * 255; im.data[i + 2] = (1 / l * .5 + .5) * 255; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(18, 18); t.anisotropy = 8; return t; })();
  const seaN = [];
  const waterMat = (col, clear) => M(col || '#1d5a80', { roughness: .06, metalness: .05, normalMap: waterN, normalScale: new THREE.Vector2(.45, .45), transparent: true, opacity: clear ? .62 : .93, envMapIntensity: 1.3 });

  // fire: animated noise flames, white-hot at the root
  const fireU = { time: { value: 0 }, seed: { value: 0 } };
  const FIRE_VS = 'varying vec2 vUv;varying float vS;void main(){vUv=uv;vS=fract(dot(modelMatrix[3].xyz,vec3(.131,0.,.071))+modelMatrix[0].z*.37)*40.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const FIRE_FS = `uniform float time,k;uniform vec3 col;varying vec2 vUv;varying float vS;
    float hs(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
    float ns(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 q){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*ns(q);q*=2.1;a*=.5;}return v;}
    void main(){vec2 uv=vUv;float sd=vS;
      float n=fbm(vec2(uv.x*3.2+sd,uv.y*2.4-time*2.2+sd));float n2=fbm(vec2(uv.x*6.+sd*2.,uv.y*5.-time*3.5));
      float x=abs(uv.x-.5+(n-.5)*.35*uv.y)*2.;float body=1.-x/(1.12-uv.y*.8);
      float f=body*1.1-uv.y*.95+(n*1.15+n2*.45)-.72;f=clamp(f*1.6,0.,1.);f*=smoothstep(0.,.08,uv.y)*.6+.4;
      vec3 c=mix(col*.35,col,smoothstep(.05,.45,f));c=mix(c,mix(col,vec3(1.,.95,.8),.55)*1.5,smoothstep(.6,.98,f));
      gl_FragColor=vec4(c*smoothstep(0.,.3,f)*k,1.);}`;
  // people: rounded bodies, hands, shoes and a simple face
  const torsoG = new THREE.LatheGeometry([[0, 0], [.16, 0], [.18, .08], [.165, .24], [.19, .4], [.205, .52], [.16, .6], [.07, .645], [0, .65]].map(p => new THREE.Vector2(p[0], p[1])), 20); torsoG.scale(1, 1, .68);
  const skirtG = new THREE.LatheGeometry([[0, .5], [.17, .5], [.2, .3], [.3, 0], [.33, -.06], [0, -.06]].map(p => new THREE.Vector2(p[0], p[1])), 20); skirtG.scale(1, 1, .8);
  const coatG = new THREE.LatheGeometry([[0, .62], [.2, .62], [.215, .45], [.2, .25], [.24, -.1], [.25, -.16], [0, -.16]].map(p => new THREE.Vector2(p[0], p[1])), 20); coatG.scale(1, 1, .72);
  const capG = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 12);
  const headG = new THREE.SphereGeometry(.118, 28, 20); { const p = headG.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); p.setXYZ(i, p.getX(i) * (y < 0 ? 1 - Math.abs(y) * 1.2 : 1), y * 1.16, z * (y < -.03 && z > 0 ? 1.04 : 1)); } headG.computeVertexNormals(); }
  const hairG = new THREE.SphereGeometry(.128, 28, 14, 0, Math.PI * 2, 0, Math.PI * .56); { const p = hairG.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 1.14); hairG.computeVertexNormals(); }
  /* ---------- People ---------- */
  const SKIN = ['#f1c9a5', '#d9a47c', '#a8714a', '#7a4a2c', '#e8b892'];
  const LOOK = {
    mother: { shirt: '#d86a8a', hair: '#3a2418', dress: 1, long: 1 }, father: { shirt: '#3a6ea8', hair: '#2a1a10' }, grandmother: { shirt: '#8a5aa8', hair: '#d8d8d8', old: 1, dress: 1 },
    grandfather: { shirt: '#6a6a50', hair: '#e0e0e0', old: 1 }, sister: { shirt: '#e8a03a', hair: '#2a1810', long: 1, dress: 1 }, brother: { shirt: '#3aa66a', hair: '#1a1008' },
    child: { shirt: '#f0d040', hair: '#3a2410', h: .62 }, friend: { shirt: '#3ab8b0', hair: '#4a2a18' }, partner: { shirt: '#d8343a', hair: '#2a1a10', long: 1 }, ex: { shirt: '#7a7a8a', hair: '#3a2a20' },
    stranger: { shirt: '#4a4a52', hair: '#222', coat: 1 }, faceless: { shirt: '#3a3a40', hair: null, skin: '#d8d0c8', faceless: 1, coat: 1 }, teacher: { shirt: '#6a4a3a', hair: '#555', book: 1 },
    doctor: { shirt: '#f4f4f4', hair: '#2a2a2a', coat: 1 }, police: { shirt: '#1a2a5a', hair: '#111', cap: 1 }, boss: { shirt: '#22242a', hair: '#333' }
  };
  function human(o) {
    const g = new THREE.Group(), up = new THREE.Group(); g.add(up);
    const skinM = M(o.skin || pick(SKIN), { roughness: .55 }), shirtM = M(o.shirt, { roughness: .82 }), pantsM = M(o.dress ? o.shirt : pick(['#2a2e3a', '#3a3428', '#1e2433', '#44454d', '#2b3a52']), { roughness: .9 }), shoeM = M(pick(['#1a1614', '#2a1c12', '#e8e4dc']), { roughness: .5 });
    const legs = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * .095, .9, 0); add(l, capG(.072, .4), pantsM, 0, -.24, 0); add(l, capG(.058, .38), o.dress ? skinM : pantsM, 0, -.6, 0); const sh = add(l, capG(.052, .14), shoeM, 0, -.86, .05); sh.rotation.x = Math.PI / 2; sh.scale.set(1.1, 1, .8); g.add(l); return l; });
    if (o.dress) add(up, skirtG, shirtM, 0, .62, 0);
    add(up, torsoG, shirtM, 0, .9, 0);
    if (o.coat) add(up, coatG, shirtM, 0, .9, 0).scale.set(1.04, 1, 1.04);
    const arms = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * .225, 1.47, 0); a.rotation.z = s * .06; add(a, capG(.056, .24), shirtM, 0, -.16, 0); add(a, capG(.047, .22), o.coat || o.long ? shirtM : skinM, 0, -.43, .01); const hd = add(a, new THREE.SphereGeometry(.05, 12, 10), skinM, 0, -.6, .015); hd.scale.set(.8, 1.25, .55); up.add(a); return a; });
    add(up, new THREE.CylinderGeometry(.052, .06, .12, 12), skinM, 0, 1.56, 0);
    const head = add(up, headG, skinM, 0, 1.71, .005);
    const eyes = [];
    if (!o.faceless) {
      const wM = M('#f4f2ee', { roughness: .3 }), pM = M('#1a120c', { roughness: .2 });
      [-1, 1].forEach(s => { add(up, new THREE.SphereGeometry(.02, 12, 8), wM, s * .043, 1.735, .099).scale.set(1, .8, .6); eyes.push(add(up, new THREE.SphereGeometry(.011, 10, 8), pM, s * .043, 1.735, .109)); const br = add(up, B(.04, .007, .01), M(o.hair || '#3a2418'), s * .045, 1.765, .108); br.rotation.z = s * -.12; add(up, new THREE.SphereGeometry(.024, 10, 8), skinM, s * .118, 1.71, -.005).scale.set(.5, 1, .8); });
      add(up, new THREE.ConeGeometry(.016, .045, 10), skinM, 0, 1.705, .118).rotation.x = Math.PI / 2 + .35;
      add(up, B(.038, .006, .008), M('#8a4a42'), 0, 1.663, .1);
    }
    if (o.hair) { const hm = M(o.hair, { roughness: .7 }); const h = add(up, hairG, hm, 0, 1.722, -.012); h.rotation.x = -.3; if (o.long) { const bk = add(up, capG(.1, .2), hm, 0, 1.56, -.07); bk.scale.set(1.15, 1, .6); } }
    if (o.cap) { const cm = M('#14161c'); add(up, new THREE.CylinderGeometry(.13, .132, .07, 20), cm, 0, 1.83, 0); add(up, B(.2, .015, .1), cm, 0, 1.8, .12); }
    if (o.book) add(arms[1], B(.18, .24, .05), M('#7a2a2a'), 0, -.62, .1);
    if (o.old) up.rotation.x = .16;
    g.scale.setScalar(o.h || 1);
    return { g, up, arms, legs, eyes, head };
  }
  function animal(kind) {
    const g = new THREE.Group(), col = kind === 'horse' ? '#6a4228' : kind === 'cat' ? '#e0a050' : '#8a6a4a', m = M(col);
    const s = kind === 'horse' ? 2.2 : kind === 'cat' ? .55 : 1;
    add(g, B(.3, .3, .7), m, 0, .45, 0); add(g, B(.24, .24, .3), m, 0, .66, .42);
    const legs = []; [[-.1, .25], [.1, .25], [-.1, -.25], [.1, -.25]].forEach(([x, z]) => { const l = new THREE.Group(); l.position.set(x, .32, z); add(l, B(.07, .32, .07), m, 0, -.16, 0); g.add(l); legs.push(l); });
    [-1, 1].forEach(sx => add(g, B(.06, .1, .04), m, sx * .08, .82, .4));
    add(g, B(.05, .05, .3), m, 0, .55, -.45).rotation.x = -.6;
    const eyes = [-1, 1].map(sx => add(g, new THREE.SphereGeometry(.02, 6, 4), M('#111'), sx * .06, .7, .57));
    g.scale.setScalar(s); return { g, legs, arms: [], eyes, up: g };
  }
  function shadowFig(big) {
    const g = new THREE.Group(); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.shade, color: 0 })); const sc = big ? 1.5 : 1.15; sp.scale.set(1.1 * sc, 2.8 * sc, 1); sp.position.y = 1.4 * sc; g.add(sp);
    const ey = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.eyes, blending: THREE.AdditiveBlending, depthWrite: false })); ey.scale.copy(sp.scale); ey.position.copy(sp.position); ey.position.z += .01; g.add(ey);
    return { g, sp, ey, arms: [], legs: [], eyes: [], up: g, shadow: true };
  }
  function makeActor(p) {
    let a;
    if (p.who === 'shadow') a = shadowFig(false);
    else if (p.who === 'monster') a = shadowFig(true);
    else if (p.who === 'dog' || p.who === 'cat' || p.who === 'horse') a = animal(p.who);
    else { const L = Object.assign({}, LOOK[p.who] || LOOK.stranger); if (p.color) L.shirt = p.color; if (!L.shirt) L.shirt = pick(['#d8343a', '#3a6ee8', '#3aa64a', '#e8b73a', '#8a4ad8', '#5a5a66', '#e07a3a']); if (L.hair === undefined) L.hair = pick(['#1a1008', '#3a2418', '#6a4a2a', '#c8a060', '#888']); a = human(L); }
    if (p.dead) {
      a.g.traverse(o => { if (o.material && o.material.isMeshStandardMaterial) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = .78; o.material.emissive = C('#cfd8ff'); o.material.emissiveIntensity = .55; } });
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .45 })); h.scale.set(3, 3.6, 1); h.position.y = 1.1; a.g.add(h); a.halo = h;
    }
    a.p = p; return a;
  }
  function animateActor(a, t, walking, ph) {
    const sw = walking ? Math.sin(t * 7 + ph) * .5 : Math.sin(t * 1.2 + ph) * .04;
    a.legs.forEach((l, i) => l.rotation.x = i % 2 ? sw : -sw);
    a.arms.forEach((m, i) => { if (!m.userData.pose) m.rotation.x = (i ? -sw : sw) * .8; });
    if (a.up && a.up !== a.g && !walking) a.up.rotation.z = Math.sin(t * .9 + ph) * .02;
  }
  const faceTo = (a, x, z) => { a.g.rotation.y = Math.atan2(x - a.g.position.x, z - a.g.position.z); };

  /* ---------- Things ---------- */
  function thing(what, color) {
    const pm = propModel(what, color); if (pm) return pm;
    if (what === 'streetlamp') { const w = new THREE.Group(), l = thing('lamp'); l.scale.setScalar(2.4); w.add(l); return w; }
    if (PROP_MODEL[what] && !['house', 'desk', 'bed', 'door', 'car'].includes(what)) return null;
    const g = new THREE.Group(); const c = color || null;
    const wood = M(c || '#7a5230'), white = M(c || '#eeeae0'), metal = M(c || '#8a8e98', { metalness: .6, roughness: .35 });
    switch (what) {
      case 'bed': add(g, B(1.6, .45, 2.1), wood, 0, .25, 0); add(g, B(1.5, .2, 2), M(c || '#e8e4f0'), 0, .55, 0); add(g, B(1.5, .25, .5), M('#ffffff'), 0, .7, -.75); add(g, B(1.6, 1, .1), wood, 0, .6, -1.05); break;
      case 'table': add(g, B(1.4, .08, .9), wood, 0, .75, 0); [[-.6, -.38], [.6, -.38], [-.6, .38], [.6, .38]].forEach(([x, z]) => add(g, B(.07, .75, .07), wood, x, .37, z)); break;
      case 'chair': add(g, B(.45, .06, .45), wood, 0, .45, 0); add(g, B(.45, .5, .06), wood, 0, .7, -.2); [[-.19, -.19], [.19, -.19], [-.19, .19], [.19, .19]].forEach(([x, z]) => add(g, B(.05, .45, .05), wood, x, .22, z)); break;
      case 'sofa': case 'furniture': { const m = M(c || pick(['#7a3a3a', '#3a5a7a', '#6a6a3a'])); add(g, B(1.9, .45, .8), m, 0, .3, 0); add(g, B(1.9, .5, .2), m, 0, .7, -.32); add(g, B(.2, .35, .8), m, -.95, .6, 0); add(g, B(.2, .35, .8), m, .95, .6, 0); if (what === 'furniture') { add(g, B(.9, 1.8, .5), wood, 2, .9, -.3); add(g, B(.6, .8, .5), M('#5a4a3a'), -2, .4, 0); } break; }
      case 'door': { add(g, B(1.3, 2.5, .12), M('#3a2a1a'), 0, 1.25, 0); const leaf = new THREE.Group(); leaf.position.set(-.5, 0, .08); add(leaf, B(1, 2.2, .06), M(c || '#6a4228'), .5, 1.1, 0); add(leaf, new THREE.SphereGeometry(.04, 8, 6), M('#e8c060', { metalness: .8 }), .88, 1.05, .05); g.add(leaf); g.userData.leaf = leaf; const glow = add(g, new THREE.PlaneGeometry(1, 2.2), new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0 }), 0, 1.1, .02); g.userData.glow = glow; break; }
      case 'key': { const m = M(c || '#e8c060', { metalness: .9, roughness: .25, emissive: C('#6a4a10') }); add(g, new THREE.TorusGeometry(.06, .015, 8, 16), m, 0, 0, 0); add(g, B(.02, .2, .02), m, 0, -.15, 0); add(g, B(.05, .02, .02), m, .03, -.22, 0); break; }
      case 'phone': add(g, B(.08, .16, .01), M('#111'), 0, 0, 0); break;
      case 'car': case 'bus': { const m = M(c || pick(['#c83a3a', '#3a5ac8', '#e8e8e8', '#222'])), L = what === 'bus' ? 8 : 4.2; add(g, B(1.9, 1, L), m, 0, .7, 0); add(g, B(1.7, .7, what === 'bus' ? 7.6 : 2.2), M('#1a2a3a', { metalness: .5, roughness: .2 }), 0, 1.5, what === 'bus' ? 0 : -.2); [[-.9, 1.3], [.9, 1.3], [-.9, -1.3], [.9, -1.3]].forEach(([x, z]) => { const w = add(g, new THREE.CylinderGeometry(.35, .35, .25, 12), M('#111'), x, .35, z * L / 4.2); w.rotation.z = Math.PI / 2; }); break; }
      case 'boat': add(g, B(1.6, .6, 4), M(c || '#f2f0ea'), 0, .1, 0); add(g, new THREE.CylinderGeometry(.05, .05, 4, 6), wood, 0, 2.2, 0); break;
      case 'stairs': for (let i = 0; i < 10; i++) add(g, B(1.4, .18, .3), wood, 0, .09 + i * .18, -i * .3); break;
      case 'mirror': { add(g, B(1.1, 1.6, .06), M('#3a2a1a'), 0, 0, 0); const gl = add(g, new THREE.PlaneGeometry(.95, 1.45), M('#0c1016', { metalness: 1, roughness: .05 }), 0, 0, .035); g.userData.glass = gl; break; }
      case 'book': add(g, B(.25, .05, .34), M(c || '#7a2a2a'), 0, 0, 0); break;
      case 'paper': add(g, new THREE.PlaneGeometry(.6, .8), new THREE.MeshBasicMaterial({ map: T.glyphs }), 0, 0, 0); break;
      case 'desk': add(g, B(1, .06, .6), wood, 0, .72, 0); add(g, B(.06, .72, .6), wood, -.47, .36, 0); add(g, B(.06, .72, .6), wood, .47, .36, 0); break;
      case 'blackboard': add(g, B(4, 1.6, .06), M('#1f3a2c'), 0, 1.7, 0); break;
      case 'flowers': for (let i = 0; i < 9; i++) { const f = add(g, new THREE.SphereGeometry(.07, 8, 6), M(c || pick(['#f04a6a', '#f0d040', '#f08ab8', '#ffffff', '#8a4ad8']), { emissive: C('#200810') }), rnd(-.25, .25), rnd(.35, .6), rnd(-.25, .25)); add(g, new THREE.CylinderGeometry(.01, .01, f.position.y), M('#3a8a3a'), f.position.x, f.position.y / 2, f.position.z); } break;
      case 'tree': g.add(oneTree(pick(['oak', 'oak', 'birch']), c)); g.children[0].scale.setScalar(.75); break;
      case 'house': { add(g, B(5, 3.4, 5), M(c || '#c8b090'), 0, 1.7, 0); const r = add(g, new THREE.ConeGeometry(4.1, 2, 4), M('#7a3a2a'), 0, 4.4, 0); r.rotation.y = Math.PI / 4; [[-1.3, 1.6], [1.3, 1.6]].forEach(([x, y]) => add(g, new THREE.PlaneGeometry(.8, .8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.3, .7) }), x, y, 2.51)); [[-1.3, 1.6], [1.3, 1.6]].forEach(([x, y]) => { add(g, B(.95, .08, .1), M('#f0ece4'), x, y - .44, 2.55); }); add(g, B(.9, 1.9, .05), M('#4a2a1a'), 0, .95, 2.51); add(g, B(.5, 1.4, .5), M('#8a4a3a'), 1.4, 4.6, -.8); add(g, B(5.3, .25, 5.3), M('#e8e0d0'), 0, 3.45, 0); break; }
      case 'lamp': add(g, new THREE.CylinderGeometry(.025, .04, 1.4, 10), M('#2a2c30', { metalness: .7, roughness: .4 }), 0, .7, 0); add(g, new THREE.CylinderGeometry(.06, .06, .04, 12), M('#2a2c30', { metalness: .7, roughness: .4 }), 0, 1.36, 0); add(g, new THREE.ConeGeometry(.2, .22, 20, 1, true), M('#2a2c30', { metalness: .6, roughness: .45, side: THREE.DoubleSide }), 0, 1.52, 0); add(g, new THREE.SphereGeometry(.07, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.1, 2) }), 0, 1.43, 0); break;
      case 'clock': { const f = add(g, new THREE.CylinderGeometry(.35, .35, .05, 24), white, 0, 0, 0); f.rotation.x = Math.PI / 2; const h = add(g, B(.03, .25, .02), M('#111'), 0, .1, .04); g.userData.hand = h; break; }
      case 'cake': add(g, new THREE.CylinderGeometry(.35, .35, .3, 18), M(c || '#f4e0f0'), 0, .15, 0); add(g, new THREE.CylinderGeometry(.25, .25, .25, 18), M('#ffffff'), 0, .42, 0); break;
      case 'ring': add(g, new THREE.TorusGeometry(.05, .012, 8, 18), M(c || '#e8c060', { metalness: .9, roughness: .2, emissive: C('#3a2a08') }), 0, 0, 0); break;
      case 'bag': case 'box': case 'gift': add(g, B(.5, .4, .35), M(c || (what === 'gift' ? '#d8343a' : '#7a5a3a')), 0, .2, 0); if (what === 'gift') add(g, B(.52, .06, .37), M('#e8c060'), 0, .41, 0); break;
      case 'window': add(g, new THREE.PlaneGeometry(1.2, 1.4), new THREE.MeshBasicMaterial({ color: 0x9ac8ff }), 0, 0, 0); break;
      case 'stove': add(g, B(.9, .9, .7), M('#d8d8d0'), 0, .45, 0); add(g, new THREE.CylinderGeometry(.22, .2, .25, 14), metal, -.2, 1.02, 0); break;
      case 'candle': add(g, new THREE.CylinderGeometry(.04, .04, .3, 8), white, 0, .15, 0); { const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.flame, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(3, 2.4, 1.6) })); f.scale.set(.08, .16, 1); f.position.y = .38; g.add(f); } break;
      case 'money': for (let i = 0; i < 8; i++) { const m = add(g, new THREE.CylinderGeometry(.06, .06, .015, 14), M('#e8c060', { metalness: .9, roughness: .3 }), rnd(-.2, .2), i * .016, rnd(-.2, .2)); } break;
      case 'letter': add(g, B(.3, .01, .2), white, 0, 0, 0); break;
      case 'knife': add(g, B(.03, .01, .25), metal, 0, 0, .1); add(g, B(.035, .03, .12), M('#222'), 0, 0, -.08); break;
      case 'ball': add(g, new THREE.SphereGeometry(.15, 12, 10), M(c || '#d8343a'), 0, .15, 0); break;
      case 'umbrella': add(g, new THREE.ConeGeometry(.6, .3, 10, 1, true), M(c || '#3a3a8a', { side: THREE.DoubleSide }), 0, 1.6, 0); add(g, new THREE.CylinderGeometry(.015, .015, 1.6, 6), metal, 0, .8, 0); break;
      case 'computer': add(g, B(.6, .4, .03), M('#111'), 0, 1, 0); add(g, new THREE.PlaneGeometry(.55, .35), new THREE.MeshBasicMaterial({ color: 0x8ac8ff }), 0, 1, .02); break;
      case 'food': add(g, new THREE.CylinderGeometry(.18, .14, .06, 14), white, 0, .03, 0); add(g, new THREE.SphereGeometry(.1, 8, 6), M('#c87a3a'), 0, .08, 0); break;
      case 'bottle': add(g, new THREE.CylinderGeometry(.06, .07, .3, 10), M(c || '#2a6a3a', { transparent: true, opacity: .8, roughness: .1 }), 0, .15, 0); break;
      case 'bridge': { const dm = M('#6a6a70'); add(g, B(6, .4, 30), dm, 0, -.2, -15); [-1, 1].forEach(s => { add(g, B(.15, 1, 30), metal, s * 3, .5, -15); for (let z = 0; z > -30; z -= 10) add(g, B(.4, 8, .4), metal, s * 3, 4, z); }); break; }
      case 'teeth': for (let i = 0; i < 12; i++) add(g, new THREE.SphereGeometry(.025, 6, 5), M('#f4f0e2'), rnd(-.2, .2), .03, rnd(-.2, .2)); break;
      default: return null;
    }
    return g;
  }
  const toothG = new THREE.LatheGeometry([[0, -.05], [.018, -.048], [.022, -.02], [.03, .0], [.034, .025], [.028, .045], [0, .05]].map(p => new THREE.Vector2(p[0], p[1])), 10);
  const toothM = new THREE.MeshStandardMaterial({ color: 0xf4f0e2, roughness: .25, side: THREE.DoubleSide, emissive: 0x2a2620 });
  function snakeChain(color, n) { const m = M(color || '#3f6a2a', { roughness: .45 }); const sg = new THREE.SphereGeometry(.11, 10, 8); const segs = []; const g = new THREE.Group(); for (let i = 0; i < (n || 30); i++) { const b = add(g, sg, m, 0, 0, 0); b.scale.setScalar(1 - i / 40); segs.push(b); } const ey = []; [-.05, .05].forEach(x => { const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0xffe060, blending: THREE.AdditiveBlending, depthWrite: false })); e.scale.set(.08, .08, 1); g.add(e); ey.push(e); }); return { g, segs, ey, m }; }

  /* ---------- Places ---------- */
  function ground(g, len, col, o) {
    o = o || {};
    const W = o.w || 140, gg = new THREE.PlaneGeometry(W, len + 30, 36, Math.ceil((len + 30) / 3)); gg.rotateX(-Math.PI / 2);
    const p = gg.attributes.position, flat = o.flat == null ? 2.6 : o.flat, hill = o.hill == null ? .8 : o.hill;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let y = (Math.sin(x * .25 + z * .05) * Math.cos(z * .2) * hill + Math.abs(x) * .04 * hill) * smooth(flat, flat + 4, Math.abs(x)); if (o.channel && x > o.channel[0] - 1 && x < o.channel[1] + 1) y = Math.min(y, -.7); p.setY(i, y); }
    const z0 = -len / 2 + 5; g.userData.hAt = (x, z) => { const zl = z - z0; let y = (Math.sin(x * .25 + zl * .05) * Math.cos(zl * .2) * hill + Math.abs(x) * .04 * hill) * smooth(flat, flat + 4, Math.abs(x)); if (o.channel && x > o.channel[0] - 1 && x < o.channel[1] + 1) y = Math.min(y, -.7); return y; };
    gg.computeVertexNormals(); const nm = T.noise.clone(); nm.needsUpdate = true; nm.repeat.set(W / 6, (len + 30) / 6);
    const m = add(g, gg, M(col, { roughness: 1, map: nm, bumpMap: nm, bumpScale: .04 }), 0, 0, -len / 2 + 5); m.userData.gnd = 1; return m;
  }
  function strip(g, len, col, w, y) { const nm = T.noise.clone(); nm.needsUpdate = true; nm.repeat.set(w / 3, (len + 10) / 3); const m = add(g, new THREE.PlaneGeometry(w, len + 10), M(col, { roughness: 1, map: nm, bumpMap: nm, bumpScale: .03 }), 0, y || .02, -len / 2 + 5); m.rotation.x = -Math.PI / 2; m.userData.gnd = 1; return m; }
  function water(g, w, l, x, z, col, clear) { const geo = new THREE.PlaneGeometry(w, l, 30, 30); geo.rotateX(-Math.PI / 2); const m = add(g, geo, waterMat(col, clear), x, -.25, z); m.userData.water = 1; return m; }
  function room(g, len, W, H, wallCol, floorCol, o) {
    o = o || {};
    const wm = M(wallCol, { map: o.wallTex || null, bumpMap: o.wallTex || null, bumpScale: .02 }), fm = M(floorCol, { map: o.floorTex || null, bumpMap: o.floorTex || null, bumpScale: .015, roughness: .45 });
    const f = add(g, new THREE.PlaneGeometry(W * 2, len + 2), fm, 0, 0, -len / 2); f.rotation.x = -Math.PI / 2;
    const c = add(g, new THREE.PlaneGeometry(W * 2, len + 2), M(o.ceil || '#c8c4bc'), 0, H, -len / 2); c.rotation.x = Math.PI / 2;
    [-1, 1].forEach(s => { const w = add(g, new THREE.PlaneGeometry(len + 2, H), wm, s * W, H / 2, -len / 2); w.rotation.y = -s * Math.PI / 2; });
    const back = add(g, new THREE.PlaneGeometry(W * 2, H), wm, 0, H / 2, 1); back.rotation.y = Math.PI;
    const end = add(g, new THREE.PlaneGeometry(W * 2, H), wm, 0, H / 2, -len - 1);
    return { wm, fm, end };
  }
  function buildPlace(b, g, len) {
    const P = { indoor: false, W: 6, H: 3, eye: EYE, speed: 3.6, lamps: [], updates: [], ground: true };
    const t = b.place;
    const outdoor = (col, o) => ground(g, len, col, o);
    switch (t) {
      case 'field': case 'park': case 'garden': {
        outdoor('#5f9a3e'); strip(g, len, t === 'field' ? '#9a8662' : '#b8a888', 1.6); const hAt = g.userData.hAt;
        sowGrass(g, len, '#6aa84a', hAt, { gap: .95, n: t === 'field' ? 6500 : 5200 });
        for (let i = 0; i < (t === 'garden' ? 40 : 14); i++) { const f = thing('flowers'); const x = (Math.random() < .5 ? -1 : 1) * rnd(1.4, t === 'garden' ? 4 : 12), z = -rnd(0, len); f.position.set(x, hAt(x, z), z); g.add(f); }
        const tl = []; for (let i = 0; i < (t === 'field' ? 10 : 18); i++) { const x = (Math.random() < .5 ? -1 : 1) * rnd(t === 'field' ? 9 : 4, 34), z = -rnd(-6, len + 24); tl.push({ kind: Math.random() < .7 ? 'oak' : 'birch', x, z, y: hAt(x, z) - .1, s: rnd(.7, 1.2), ry: rnd(0, 6.3) }); } for (let i = 0; i < 10; i++) { const x = (Math.random() < .5 ? -1 : 1) * rnd(2.2, 9), z = -rnd(0, len); tl.push({ kind: 'bush', x, z, y: hAt(x, z) - .05, s: rnd(.6, 1.1), ry: rnd(0, 6.3) }); } plantTrees(g, tl);
        if (t === 'park') for (let z = -4; z > -len; z -= 8) { const bm = thing('bench'); if (bm) { bm.position.set(-1.9, 0, z); bm.rotation.y = Math.PI / 2; g.add(bm); } else { add(g, B(1.6, .1, .5), M('#7a5230'), -1.8, .45, z); add(g, B(1.6, .5, .08), M('#7a5230'), -1.8, .75, z - .25); } const lp = thing('streetlamp'); lp.position.set(1.8, 0, z - 4); g.add(lp); }
        break;
      }
      case 'forest': {
        outdoor('#2f4a28'); strip(g, len, '#4a3a28', 1.4); const hAt = g.userData.hAt;
        sowGrass(g, len, '#3c5a2c', hAt, { gap: .85, n: 3200, far: 12 });
        const tl = []; for (let i = 0; i < (LOWEND ? 75 : 120); i++) { const s = Math.random() < .5 ? -1 : 1, x = s * rnd(2, 28), z = -rnd(-6, len + 8); tl.push({ kind: Math.random() < .72 ? 'pine' : 'oak', x, z, y: hAt(x, z) - .1, s: rnd(.8, 1.45), ry: rnd(0, 6.3) }); } plantTrees(g, tl);
        break;
      }
      case 'town': case 'city': case 'street': {
        outdoor('#4a4a4e', { hill: .1 }); strip(g, len, '#2e2e34', 5); [-1, 1].forEach(s => { const sw = add(g, B(1.6, .15, len + 10), M('#8a8a88'), s * 3.3, .07, -len / 2 + 5); });
        const city = t !== 'town';
        for (let z = 0; z > -len - 10; z -= city ? 9 : 7) [-1, 1].forEach(s => {
          if (city) { const h = rnd(10, 34), bm = M(pick(['#5a5e68', '#6a6258', '#4a5260', '#7a7068']), { map: T.windows }); const bd = add(g, B(7, h, 8), bm, s * 8, h / 2, z); bd.material.map = T.windows.clone(); bd.material.map.needsUpdate = true; bd.material.map.wrapS = bd.material.map.wrapT = THREE.RepeatWrapping; bd.material.map.repeat.set(2, h / 6); if (b.strange) bd.rotation.z = rnd(-.12, .12); }
          else { const hs = thing('house', pick(['#e8d8b8', '#c8a888', '#d8c0a0', '#b8c8d8'])); hs.position.set(s * 7.5, 0, z); hs.rotation.y = -s * Math.PI / 2; hs.scale.setScalar(.8); g.add(hs); }
        });
        for (let z = -3; z > -len; z -= 12) [-1, 1].forEach(s => { const lp = thing('streetlamp'); lp.position.set(s * 3, 0, z - (s > 0 ? 6 : 0)); lp.rotation.y = s * Math.PI / 2; g.add(lp); });
        P.speed = 4; break;
      }
      case 'road': case 'car': case 'bridge': {
        outdoor('#5a7a48'); strip(g, len, '#2e2e34', 6); for (let z = 0; z > -len; z -= 4) { const l = add(g, new THREE.PlaneGeometry(.15, 2), M('#f0f0e8'), 0, .03, z); l.rotation.x = -Math.PI / 2; }
        [-1, 1].forEach(s => add(g, B(.1, .5, len + 10), M('#b8b8b8', { metalness: .5 }), s * 3.3, .45, -len / 2 + 5));
        if (t === 'bridge' || (b.things || []).some(x => x.what === 'bridge')) { const br = thing('bridge'); br.position.set(0, 0, -len * .55); g.add(br); water(g, 160, 80, 0, -len * .55 - 15, '#2a6a9a').position.y = -9; }
        if (t === 'car') {
          P.speed = 9; P.eye = 1.2;
          const dash = new THREE.Group(); const dm = new THREE.MeshBasicMaterial({ color: 0x141418, fog: false }); add(dash, B(2.2, .3, .7), dm, 0, -.66, -1); const wh = add(dash, new THREE.TorusGeometry(.17, .025, 8, 24), dm, -.4, -.46, -.62); wh.rotation.x = -.6;
          [-1, 1].forEach(s => { const p = add(dash, B(.07, 1.3, .07), dm, s * 1.05, .05, -1.05); p.rotation.z = s * -.35; }); add(dash, B(2.4, .08, .1), dm, 0, .66, -1.05);
          const gauge = add(dash, new THREE.CircleGeometry(.06, 16), new THREE.MeshBasicMaterial({ color: 0xff7a3a, fog: false }), -.4, -.5, -.84); gauge.rotation.x = -.5; dash.userData.cam = true; P.dash = dash; g.add(dash);
        }
        break;
      }
      case 'river': case 'lake': {
        outdoor('#6fae4a', { channel: t === 'lake' ? [2.2, 80] : [1.8, 7.4] }); strip(g, len, '#a89470', 1.4);
        const w = water(g, t === 'lake' ? 60 : 6, len + 20, t === 'lake' ? 32 : 4.6, -len / 2, b.clear ? '#5ab8d8' : '#2a6a9a', b.clear); w.position.y = -.12; const hAt = g.userData.hAt;
        sowGrass(g, len, '#6aa84a', hAt, { gap: .9, skip: x => t === 'lake' ? x > 1.6 : x > 1.3 && x < 8 });
        add(g, B(t === 'lake' ? 60 : 7, .1, len + 20), M('#6a5a3a'), w.position.x, -1.4, -len / 2);
        { const tl = []; for (let i = 0; i < 12; i++) { const x = -rnd(3, 28), z = -rnd(-4, len + 10); tl.push({ kind: Math.random() < .6 ? 'oak' : 'birch', x, z, y: hAt(x, z) - .1, s: rnd(.7, 1.15), ry: rnd(0, 6.3) }); } for (let i = 0; i < 10; i++) { const x = -rnd(2.2, 9), z = -rnd(0, len); tl.push({ kind: 'bush', x, z, y: hAt(x, z) - .05, s: rnd(.6, 1.1), ry: rnd(0, 6.3) }); } plantTrees(g, tl); }
        break;
      }
      case 'beach': case 'sea': {
        if (t === 'beach') { const sand = outdoor('#e6d2a0', { hill: .15 }); const sp = sand.geometry.attributes.position, shore = len * .62; for (let i = 0; i < sp.count; i++) { const zz = sp.getZ(i) + sand.position.z; if (-zz > shore) sp.setY(i, sp.getY(i) - (-zz - shore) * .12); } sand.geometry.computeVertexNormals(); const sea = water(g, 400, 260, 0, -shore - 125, '#0c3f62'); sea.material = sea.material.clone(); sea.material.normalMap = null; sea.material.roughness = .22; sea.material.needsUpdate = true; sea.material.envMapIntensity = .9; sea.material.opacity = 1; sea.position.y = -.08; P.shore = shore; const foam = add(g, new THREE.PlaneGeometry(400, 1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.3, 1.25), transparent: true, opacity: .5, map: T.noise, depthWrite: false }), 0, -.04, -shore - .4); foam.rotation.x = -Math.PI / 2; foam.userData.foam = 1; }
        else { water(g, 300, len + 200, 0, -len / 2, '#1a5a8a'); P.ground = false; const deck = new THREE.Group(); add(deck, B(2.2, .3, 6), M('#8a6a4a'), 0, -.15, -1.5); add(deck, B(2.4, .6, .2), M('#f2f0ea'), 0, .1, -4.5); [-1, 1].forEach(s => add(deck, B(.1, .6, 6), M('#f2f0ea'), s * 1.15, .15, -1.5)); deck.userData.follow = true; P.deck = deck; g.add(deck); }
        P.speed = 3.4; break;
      }
      case 'mountain': case 'cliff': case 'snow': case 'desert': {
        const col = t === 'snow' ? '#e8eef4' : t === 'desert' ? '#d8b878' : '#7a7064';
        if (t === 'cliff') { const L2 = len * .72; const gg = ground(new THREE.Group(), L2, col, { hill: 1.2 }); const gm = add(g, new THREE.PlaneGeometry(140, L2 + 10), M(col, { flatShading: true, roughness: 1 }), 0, 0, -L2 / 2 + 5); gm.rotation.x = -Math.PI / 2; const face = add(g, new THREE.PlaneGeometry(140, 200), M('#5a5048', { roughness: 1 }), 0, -100, -L2); add(g, new THREE.PlaneGeometry(600, 600), M('#4a6a3a', { flatShading: true }), 0, -160, -L2 - 200).rotation.x = -Math.PI / 2; P.edge = L2; for (let i = 0; i < 30; i++) add(g, new THREE.DodecahedronGeometry(rnd(.3, 1.4)), M('#6a6258', { flatShading: true }), (Math.random() < .5 ? -1 : 1) * rnd(2, 20), .2, -rnd(0, L2 - 2)); }
        else { outdoor(col, { hill: t === 'desert' ? 2.4 : 1.6 }); for (let i = 0; i < 26; i++) { const x = (Math.random() < .5 ? -1 : 1) * rnd(3, 30); if (t === 'snow') { add(g, new THREE.ConeGeometry(1.2, 4, 7), M('#e8f0f4', { flatShading: true }), x, 2, -rnd(0, len)); } else add(g, new THREE.DodecahedronGeometry(rnd(.4, 2)), M(t === 'desert' ? '#c8a868' : '#6a6258', { flatShading: true }), x, .3, -rnd(0, len)); } if (t === 'mountain') for (let i = 0; i < 6; i++) add(g, new THREE.ConeGeometry(rnd(20, 40), rnd(30, 60), 6), M('#6a6a70', { flatShading: true }), (i % 2 ? 1 : -1) * rnd(50, 90), 0, -rnd(20, 150)); }
        if (t === 'snow') b.weather = b.weather === 'clear' ? 'snow' : b.weather;
        break;
      }
      case 'sky': case 'space': case 'void': case 'underwater': {
        P.ground = false;
        if (t === 'sky') { for (let i = 0; i < 40; i++) { const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.cloud, transparent: true, depthWrite: false, opacity: .85 })); const sc = rnd(10, 26); c.scale.set(sc, sc * .6, 1); c.position.set(rnd(-40, 40), rnd(-10, 10), -rnd(0, len + 40)); g.add(c); } }
        if (t === 'space') { b.time = 'night'; const pl = add(g, new THREE.SphereGeometry(40, 32, 20), M('#c87a4a', { roughness: .9 }), 60, 20, -len - 120); }
        if (t === 'underwater') { add(g, new THREE.PlaneGeometry(140, len + 30), M('#c8b888', { roughness: 1 }), 0, 0, -len / 2).rotation.x = -Math.PI / 2; for (let i = 0; i < 50; i++) { const h = rnd(1, 4); const w = add(g, B(.08, h, .08), M('#2a6a3a'), (Math.random() < .5 ? -1 : 1) * rnd(1.2, 12), h / 2, -rnd(0, len)); w.userData.weed = rnd(0, 6); } P.water = true; P.ground = true; }
        if (t === 'void') { add(g, new THREE.PlaneGeometry(140, len + 30), M('#050505'), 0, 0, -len / 2).rotation.x = -Math.PI / 2; P.ground = true; }
        break;
      }
      default: {
        // Indoor places
        P.indoor = true; P.speed = 2.6;
        const k = t;
        const big = ['church', 'station', 'party', 'shop', 'hospital', 'office', 'classroom'].includes(k);
        P.W = k === 'hallway' || k === 'rooms' || k === 'house' ? 1.6 : k === 'train' ? 1.5 : big ? 5 : 2.6;
        P.H = k === 'church' ? 9 : k === 'station' ? 7 : k === 'train' ? 2.3 : 3;
        const walls = { bathroom: ['#e8eef0', '#c8d0d4'], kitchen: ['#f0e6c8', '#a88a6a'], bedroom: ['#c8b8d8', '#8a6a4a'], hallway: ['#d8ccb0', '#6a4a30'], rooms: ['#d8ccb0', '#6a4a30'], house: ['#e0d0b0', '#7a5a3a'], classroom: ['#e0e4c8', '#9a8a6a'], office: ['#e4e4e8', '#8a8a90'], hospital: ['#eef4f0', '#c8d8d0'], church: ['#c8b8a0', '#6a5a4a'], shop: ['#f0f0f0', '#c8c8c8'], station: ['#b8b8c0', '#6a6a70'], train: ['#d8dce0', '#4a4e58'], party: ['#4a3a5a', '#6a4a3a'], cave: ['#4a4038', '#3a3028'] }[k] || ['#d8ccb0', '#6a4a30'];
        const R = room(g, len, P.W, P.H, walls[0], walls[1], { wallTex: k === 'bathroom' ? T.tile : k === 'hallway' || k === 'rooms' ? T.wall : k === 'church' || k === 'cave' ? T.stone : null, floorTex: k === 'hallway' || k === 'rooms' || k === 'bedroom' || k === 'house' ? T.floor : k === 'church' || k === 'station' ? T.flag : null, ceil: k === 'cave' ? '#3a3028' : k === 'party' ? '#2a2034' : '#c8c4bc' });
        for (let z = -2; z > -len; z -= k === 'train' ? 4 : 7) P.lamps.push(z);
        if (k === 'hallway' || k === 'rooms' || k === 'house') for (let z = -5, i = 0; z > -len + 2; z -= 5, i++) { const s = i % 2 ? 1 : -1; const d = thing('door'); d.position.set(s * (P.W - .02), 0, z); d.rotation.y = -s * Math.PI / 2; g.add(d); if (k === 'rooms' && i % 3 === 1) { d.userData.leaf.rotation.y = -1.2; d.userData.glow.material.opacity = .8; } }
        if (k === 'bedroom') { const bd = thing('bed'); bd.position.set(0, 0, -len + 2.2); g.add(bd); P.bed = bd; const wn = thing('window'); wn.position.set(P.W - .02, 1.6, -len + 4); wn.rotation.y = -Math.PI / 2; g.add(wn); const lp = thing('lamp'); lp.position.set(-1.6, 0, -len + 1.5); g.add(lp); add(g, B(1, 2, .6), M('#6a4a30'), -P.W + .4, 1, -len / 2); }
        if (k === 'kitchen') { [-1, 1].forEach(s => { add(g, B(.7, .9, len * .6), M('#e8e0d0'), s * (P.W - .35), .45, -len * .55); add(g, B(.75, .05, len * .6), M('#5a5a5a'), s * (P.W - .35), .92, -len * .55); }); const st = thing('stove'); st.position.set(0, 0, -len + .5); g.add(st); P.stove = st; const tb = thing('table'); tb.position.set(0, 0, -len * .45); g.add(tb); const fd = thing('food'); fd.position.set(0, .8, -len * .45); g.add(fd); }
        if (k === 'bathroom') { add(g, B(1.4, .85, .6), M('#f2f2ee'), 0, .42, -len + .3); const mr = thing('mirror'); mr.position.set(0, 1.75, -len - .95); g.add(mr); P.mirror = mr; (t2 => t2 ? (t2.position.set(-P.W + .42, 0, -len * .5), t2.rotation.y = Math.PI / 2, g.add(t2)) : add(g, B(.8, .6, 1.8), M('#f2f2ee'), -P.W + .45, .3, -len * .5))(thing('bathtub')); }
        if (k === 'classroom' || k === 'office') { for (let r = 0; r < 4; r++) for (let c = -2; c <= 2; c++) { if (c === 0) continue; const dk = thing('desk'); dk.position.set(c * 1.6, 0, -len * .3 - r * 2.2); g.add(dk); if (k === 'office') { const pc = thing('computer'); pc.position.set(c * 1.6, -.2, -len * .3 - r * 2.2 - .1); g.add(pc); } } if (k === 'classroom') { const bb = thing('blackboard'); bb.position.set(0, 0, -len - .9); g.add(bb); const ck = thing('clock'); ck.position.set(3, 2.6, -len - .9); g.add(ck); P.clock = ck; } }
        if (k === 'hospital') for (let z = -4; z > -len; z -= 4) [-1, 1].forEach(s => { const bd = thing('bed', '#e8f0f4'); bd.position.set(s * (P.W - 1.2), 0, z); bd.rotation.y = s * Math.PI / 2; g.add(bd); });
        if (k === 'church') { for (let z = -3; z > -len + 3; z -= 2.2) [-1, 1].forEach(s => { const pw = thing('pew'); if (pw) { pw.position.set(s * 2.6, 0, z); pw.rotation.y = PEW_RY; g.add(pw); } else add(g, B(3, .5, .5), M('#5a3a22'), s * 2.6, .45, z); }); for (let z = -2; z > -len; z -= 6) [-1, 1].forEach(s => { const arch = thing('arch'); if (arch) { arch.position.set(s * (P.W - .75), 0, z - 3); arch.rotation.y = Math.PI / 2; g.add(arch); } else add(g, new THREE.CylinderGeometry(.4, .4, P.H, 10), M('#b8a890'), s * (P.W - .8), P.H / 2, z); const wn = add(g, new THREE.PlaneGeometry(1.4, 3.4), new THREE.MeshBasicMaterial({ map: T.stained, color: new THREE.Color(2.2, 2, 1.8) }), s * (P.W - .02), 4.5, z - 3); wn.rotation.y = -s * Math.PI / 2; const bm = new THREE.MeshBasicMaterial({ map: T.beam, color: new THREE.Color(.34, .28, .2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); (s < 0 ? [0, Math.PI / 2] : []).forEach(ry => { const be = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 8), bm); be.position.set(s * (P.W - 2.3), 2.6, z - 3); be.rotation.set(0, ry, s * .62, 'ZYX'); be.userData.beam = 1; g.add(be); }); if (!arch) add(g, new THREE.TorusGeometry(1.6, .18, 8, 20, Math.PI), M('#b8a890', { map: T.stone }), s * (P.W - .2), P.H - 1.6, z - 3).rotation.y = Math.PI / 2; }); add(g, new THREE.PlaneGeometry(1.6, len), M('#7a1a1e', { roughness: 1 }), 0, .015, -len / 2).rotation.x = -Math.PI / 2; for (let i = 0; i < 12; i++) { const cd = thing('candle'); cd.position.set(rnd(-1.5, 1.5), .9, -len + rnd(0, 1)); g.add(cd); } add(g, B(2.4, .9, 1), M('#e8dcc8'), 0, .45, -len + .3); }
        if (k === 'shop') for (let z = -3; z > -len + 2; z -= 3.5) [-1, 1].forEach(s => { add(g, B(.6, 2, 3), M('#c8c8c8'), s * 2.2, 1, z); for (let i = 0; i < 12; i++) add(g, B(.25, .3, .2), M(pick(['#d8343a', '#3a6ee8', '#e8b73a', '#3aa64a', '#f08ab8'])), s * 2.2 + rnd(-.2, .2), rnd(.3, 1.8), z + rnd(-1.3, 1.3)); });
        if (k === 'station') { add(g, B(3, 3.2, len), M('#4a5a7a'), 4, 1.6, -len / 2); }
        if (k === 'train') { for (let z = -1.5; z > -len; z -= 2) [-1, 1].forEach(s => { add(g, B(1, .45, .5), M('#3a5a8a'), s * .95, .45, z); add(g, B(1, .6, .12), M('#3a5a8a'), s * .95, .9, z - .24); }); [-1, 1].forEach(s => { for (let z = -1; z > -len; z -= 2) { const w = add(g, new THREE.PlaneGeometry(1.4, .7), new THREE.MeshBasicMaterial({ color: 0x9ac8e8 }), s * (P.W - .01), 1.45, z); w.rotation.y = -s * Math.PI / 2; w.userData.win = 1; } }); add(g, new THREE.CylinderGeometry(.02, .02, len, 6), M('#aaa', { metalness: .8 }), 0, 2.05, -len / 2).rotation.x = Math.PI / 2; P.sway = true; }
        if (k === 'party') { for (let i = 0; i < 70; i++) add(g, new THREE.SphereGeometry(.05, 6, 5), new THREE.MeshBasicMaterial({ color: pick([0xffd98a, 0xff8ab8, 0x8ac8ff]) }), rnd(-P.W, P.W), P.H - .2 - Math.abs(Math.sin(i)) * .3, -rnd(0, len)); for (let z = -4; z > -len + 2; z -= 5) [-1, 1].forEach(s => { const tb = thing('table', '#f4f0e8'); tb.position.set(s * 3, 0, z); g.add(tb); const fl = thing('flowers'); fl.position.set(s * 3, .78, z); g.add(fl); }); const arch = add(g, new THREE.TorusGeometry(1.6, .12, 8, 24, Math.PI), M('#f4f0f0', { emissive: C('#402030') }), 0, 0, -len + 1.5); }
        if (k === 'cave') { R.wm.color.set('#4a4038'); for (let i = 0; i < 30; i++) add(g, new THREE.ConeGeometry(rnd(.1, .3), rnd(.5, 1.6), 6), M('#5a5048'), rnd(-P.W, P.W), P.H - .4, -rnd(0, len)).rotation.x = Math.PI; }
        break;
      }
    }
    return P;
  }

  /* ---------- One beat = one stretch of the walk ---------- */
  const LEN = { fly: 56, chase: 44, brakes_fail: 60, fall: 24, wave: 34, paralysis: 12, gasp: 12, lost: 34, fire: 32, teeth: 26, naked: 26, door_opens: 26 };
  function buildBeat(b, i, z0, ctx) {
    const len = LEN[b.event] || (b.place === 'car' ? 50 : ['kitchen', 'bedroom', 'bathroom', 'office'].includes(b.place) ? 16 : 26);
    const g = new THREE.Group(); g.position.z = z0;
    const P = buildPlace(b, g, len);
    const seg = { b, i, z0, len, g, P, actors: [], props: [], ev: {}, speed: b.slow ? P.speed * .5 : P.speed };
    // People
    let n = 0;
    (b.people || []).forEach(p => {
      const count = p.who === 'crowd' ? (b.place === 'train' ? 16 : b.place === 'classroom' ? 14 : 18) : p.who === 'bird' ? 0 : p.who === 'fish' ? 0 : 1;
      if (p.who === 'bird') { seg.birds = true; return; }
      if (p.who === 'fish') { b.event = b.event === 'walk' ? 'fish' : b.event; return; }
      if (p.who === 'snake') { (b.things = b.things || []).push({ what: 'snake', color: p.color }); return; }
      for (let k = 0; k < count; k++) {
        const pp = Object.assign({}, p); if (p.who === 'crowd') pp.who = pick(['stranger', 'friend', 'brother', 'sister', 'father', 'mother', 'child']);
        if (p.who === 'crowd') pp.color = null;
        const a = makeActor(pp); a.ph = rnd(0, 6); a.crowd = p.who === 'crowd'; a.do = p.do || 'stand';
        let x, z;
        if (a.do === 'chase') { x = 0; z = 6; a.g.visible = false; seg.chaser = a; }
        else if (a.crowd) {
          if (b.place === 'train') { x = (k % 2 ? 1 : -1) * rnd(.6, 1.2); z = -rnd(3, len - 2); if (Math.random() < .6) { a.sit = true; x = (k % 2 ? 1 : -1) * .95; } }
          else if (b.place === 'classroom') { const c = [-2, -1, 1, 2][k % 4], r = Math.floor(k / 4); x = c * 1.6; z = -len * .3 - r * 2.2 + .5; a.sit = true; }
          else { const W = P.indoor ? P.W - .5 : 9; x = (k % 2 ? 1 : -1) * rnd(1.4, W); z = -rnd(len * .25, len * .9); }
        } else {
          const W = P.indoor ? Math.min(1.1, P.W - .4) : 2.2; x = (n % 2 ? 1 : -1) * W * rnd(.5, 1); z = -len * (.45 + .12 * n); n++;
          if (a.do === 'cook' && P.stove) { x = .5; z = -len + 1.3; }
          if (a.do === 'lie' && P.bed) { x = 0; z = P.bed.position.z; a.lying = true; }
          if (['approach', 'hand_over', 'touch', 'hug', 'talk', 'fight', 'smile', 'wave'].includes(a.do) || ['touch', 'hand_over', 'approach', 'hug', 'fight'].includes(b.event)) { x = .3; z = Math.min(z, -len * .62); a.comes = true; }
        }
        if (a.sit) { a.g.position.y = -.35; a.legs.forEach(l => l.rotation.x = -1.4); }
        if (a.lying) { a.g.rotation.x = -Math.PI / 2; a.g.position.y = .75; }
        a.home = new THREE.Vector3(x, a.g.position.y, z); a.g.position.set(x, a.g.position.y, z);
        if (a.do === 'ignore') a.g.rotation.y = rnd(0, 6.28);
        g.add(a.g); seg.actors.push(a);
      }
    });
    // Things
    const side = [1, -1]; let si = 0;
    (b.things || []).forEach((t, k) => {
      if (['moon', 'sun', 'stars', 'fire', 'water', 'teeth', 'fish'].includes(t.what)) { if (t.what === 'moon' || t.what === 'sun') seg.orb = t.what; if (t.what === 'stars') seg.stars = 1; return; }
      if (t.what === 'snake') { const sn = snakeChain(t.color || (b.event === 'snake' && b.calm ? '#e8b73a' : null)); g.add(sn.g); seg.snake = sn; sn.onBed = !!(t.on === 'bed' || (P.bed && b.place === 'bedroom')); return; }
      if (t.what === 'bridge' && (b.place === 'road' || b.place === 'car' || b.place === 'bridge')) return;
      if (t.what === 'bed' && P.bed) return; if (t.what === 'mirror' && P.mirror) return; if (t.what === 'stove' && P.stove) return; if (t.what === 'blackboard' && b.place === 'classroom') return;
      if (t.what === 'baby') { seg.baby = true; return; }
      const m = t.name ? dreamObject(t) : thing(t.what, t.color); if (!m) return;
      let x = side[si % 2] * (P.indoor ? Math.min(1.1, P.W - .5) : 2.4 + (t.name && t.height > 2 ? Math.min(6, t.height) : 0)), z = -len * (.35 + .1 * (si % 5)), y = 0; si++;
      if (t.what === 'door' && !P.indoor) { x = 0; z = -len * .82; seg.door = m; }
      else if (t.what === 'door') { x = 0; z = -len + .02 - 1; seg.door = m; }
      if (t.what === 'mirror') { x = 0; y = 1.6; z = -len * .8; seg.mirror2 = m; }
      if (t.what === 'key') { y = 1.3; seg.key = m; x = .4; z = -len * .6; }
      if (t.what === 'phone') { seg.phone = m; m.visible = false; }
      if (t.what === 'paper') { seg.paper = m; m.visible = false; }
      if (t.what === 'clock') y = 2.4;
      if (['ring', 'letter', 'money', 'knife', 'book', 'food', 'bottle', 'cake', 'candle'].includes(t.what)) { const tb = thing('table'); tb.position.set(x, 0, z); g.add(tb); y = .8; }
      if (t.what === 'car' && !P.indoor) { x = 1.7; }
      if (t.what === 'house' && !P.indoor) { x = b.place === 'river' ? 14 : 9 * side[si % 2]; m.rotation.y = -Math.sign(x) * Math.PI / 2; }
      if (t.what === 'boat' && (b.place === 'river' || b.place === 'lake' || b.place === 'beach')) { x = 6; y = -.3; }
      m.position.set(x, y, z); g.add(m); seg.props.push(m);
    });
    if (seg.door && b.event === 'door_opens' && seg.door.userData.leaf && P.indoor) { /* door at end of indoor stretch */ }
    if (seg.orb) { const om = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.MeshBasicMaterial({ color: seg.orb === 'moon' ? 0xf4f0e0 : 0xfff0c0, fog: false })); om.position.set(30, 60, -len - 200); g.add(om); seg.orbMesh = om; }
    if (seg.birds || b.event === 'fly') { seg.flock = []; const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .25, -.6, 0, -.1, 0, 0, -.15, 0, 0, .25, .6, 0, -.1, 0, 0, -.15], 3)); for (let k = 0; k < 24; k++) { const m = new THREE.Mesh(bg.clone(), new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide })); m.userData = { ox: rnd(-8, 8), oy: rnd(-2, 4), oz: rnd(-14, -4), ph: rnd(0, 6) }; g.add(m); seg.flock.push(m); } }
    // Event set-up
    const e = b.event;
    if (e === 'fire') { seg.flames = [];
      const fm = new THREE.ShaderMaterial({ uniforms: { time: fireU.time, col: { value: C(b.fireColor || '#ff5a14') }, k: { value: P.indoor ? 1.1 : 1.5 } }, vertexShader: FIRE_VS, fragmentShader: FIRE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); seg.fireM = fm;
      const useFb = FX.fire && !b.fireColor;
      if (useFb) for (let k = 0; k < 26; k++) { const sx = (k % 2 ? 1 : -1) * rnd(P.indoor ? .8 : 1.6, P.indoor ? P.W - .3 : 7.5), sz = -rnd(2, len), h = rnd(2.2, P.indoor ? Math.min(3.4, P.H) : 6); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flip('fire', Math.random()).t, color: new THREE.Color(1.7, 1.55, 1.4), transparent: true, depthWrite: false, fog: false })); sp.scale.set(h, h, 1); sp.position.set(sx, h * .48, sz); g.add(sp); }
      if (!useFb) for (let k = 0; k < 22; k++) { const sx = (k % 2 ? 1 : -1) * rnd(P.indoor ? .8 : 1.6, P.indoor ? P.W - .3 : 7.5), sz = -rnd(2, len), h = rnd(1.8, P.indoor ? Math.min(3.2, P.H) : 5.5), w = h * rnd(.55, .8); [Math.PI / 4, -Math.PI / 4].forEach((ry, j) => { const pg = new THREE.PlaneGeometry(w, h); pg.translate(0, h / 2 - .05, 0); const f = new THREE.Mesh(pg, fm); f.position.set(sx, 0, sz); f.rotation.y = ry; g.add(f); seg.flames.push(f); }); }
      seg.embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(300 * 3).map((v, i) => i % 3 === 0 ? rnd(-8, 8) : i % 3 === 1 ? rnd(0, 9) : -rnd(0, len)), 3)), new THREE.PointsMaterial({ size: .06, map: T.glow, color: C(b.fireColor || '#ff8a3a').multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); seg.embers.frustumCulled = false; g.add(seg.embers);
      const fl = new THREE.PointLight(C(b.fireColor || '#ff7a2a'), 2.4, 34, 1.3); fl.position.set(0, 2.5, -len / 2); g.add(fl); seg.fireLight = fl; seg.dim = .2;
      const smM = new THREE.SpriteMaterial({ map: T.cloud, color: C('#1a1410'), transparent: true, opacity: .55, depthWrite: false }); seg.smoke = []; for (let k = 0; k < 30; k++) { const sm = new THREE.Sprite(FX.smoke ? new THREE.SpriteMaterial({ map: flip('smoke', Math.random()).t, color: C('#3a3430'), transparent: true, opacity: .7, depthWrite: false }) : smM); const sc = rnd(4, 8); sm.scale.set(sc, sc * .6, 1); sm.userData = { x: rnd(-6, 6), y: P.indoor ? P.H - rnd(.2, .9) : rnd(5, 12), z: -rnd(0, len), ph: rnd(0, 6) }; g.add(sm); seg.smoke.push(sm); } }
    if (e === 'wave') { const wave = add(g, new THREE.PlaneGeometry(200, 16, 40, 8), M('#2a7ab0', { side: THREE.DoubleSide, roughness: .2, metalness: .4, transparent: true, opacity: .95 }), 0, 0, 0); const wp = wave.geometry.attributes.position; for (let k = 0; k < wp.count; k++) { const y = wp.getY(k) + 8; wp.setZ(k, (y / 16) ** 2 * 6); wp.setY(k, y); } wave.geometry.computeVertexNormals(); wave.visible = false; seg.wave = wave; }
    if (e === 'flood' || P.water) { const wl = water(g, 60, len + 10, 0, -len / 2, '#2a6a9a'); wl.position.y = -1.2; seg.flood = wl; }
    if (e === 'fish') { seg.fish = []; const wx = b.place === 'river' ? 4.6 : b.place === 'lake' ? 6 : 0; for (let k = 0; k < 40; k++) { const f = add(g, new THREE.SphereGeometry(.12, 8, 6), M(pick(['#ff5a3a', '#ffd040', '#3ad8ff', '#ff8ad8', '#8aff6a', '#ffffff', '#ff9a2a']), { emissive: C('#202020') }), 0, 0, 0); f.scale.set(1, .6, 2); f.userData = { cx: wx + rnd(-2.5, 2.5), cz: -rnd(2, len), r: rnd(.4, 2), sp: rnd(.4, 1.2), ph: rnd(0, 6) }; seg.fish.push(f); } }
    if (e === 'teeth') seg.teeth = [];
    if (e === 'lost') { seg.signs = []; for (let k = 0; k < 6; k++) { const z = -4 - k * 5; add(g, B(.1, 2.2, .1), M('#4a3a2a'), 1.6, 1.1, z); const sg = add(g, new THREE.PlaneGeometry(.9, .45), new THREE.MeshBasicMaterial({ map: T.sign }), 1.6, 2, z + .06); seg.signs.push(sg); } if (!seg.phone) { seg.phone = thing('phone'); seg.phone.visible = false; g.add(seg.phone); } }
    if (seg.phone) { const scr = add(seg.phone, new THREE.PlaneGeometry(.075, .15), new THREE.MeshBasicMaterial({ map: T.phone }), 0, 0, .006); }
    if (e === 'unreadable' && !seg.paper) { seg.paper = thing('paper'); seg.paper.visible = false; g.add(seg.paper); }
    if (e === 'reflection' || seg.mirror2 || P.mirror) { const mr = P.mirror || seg.mirror2; if (mr) { const sil = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.shade, color: 0x101014, transparent: true, opacity: .9 })); sil.scale.set(.55, 1.4, 1); sil.position.set(0, -.1, -.05); sil.renderOrder = 2; mr.add(sil); const sm = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.smile, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); sm.scale.set(.18, .09, 1); sm.position.set(0, .38, -.04); mr.add(sm); seg.refl = { sil, sm }; if (mr.userData.glass) mr.userData.glass.material.transparent = true, mr.userData.glass.material.opacity = .65; } }
    if (e === 'chase' && !seg.chaser) { const a = makeActor({ who: 'shadow' }); a.g.visible = false; g.add(a.g); seg.chaser = a; a.do = 'chase'; seg.actors.push(a); }
    if (seg.chaser) { const sm = new THREE.MeshBasicMaterial({ color: 0, alphaMap: T.shadeA, transparent: true, opacity: 0, depthWrite: false }); const sh = add(g, new THREE.PlaneGeometry(1, 1), sm, 0, .015, 0); sh.rotation.x = -Math.PI / 2; sh.rotation.z = Math.PI; seg.shadow = sh; seg.near = 0; }
    if (seg.baby || e === 'hand_over') { const bb = new THREE.Group(); add(bb, new THREE.SphereGeometry(.16, 12, 10), M('#f4e8e0'), 0, 0, 0).scale.set(1, .8, 1.5); add(bb, new THREE.SphereGeometry(.09, 10, 8), M('#f1c9a5'), 0, .05, .22); const fl = thing('flowers'); fl.scale.setScalar(.6); fl.position.y = -.25; bb.add(fl); g.add(bb); seg.gift = bb; const giver = seg.actors.find(a => a.comes) || seg.actors[0]; seg.giver = giver; if (!giver) bb.position.set(0, 1, -len * .6); }
    if (e === 'paralysis') { seg.lock = 3.2; const sh = seg.actors.find(a => a.shadow) || (() => { const a = makeActor({ who: 'shadow' }); g.add(a.g); seg.actors.push(a); return a; })(); sh.g.position.set(.9, 0, -2.2); seg.stander = sh; }
    if (e === 'brakes_fail') seg.auto = true;
    if (e === 'fly' && (b.place === 'town' || b.place === 'city' || b.place === 'street')) for (let z = -10; z > -len - 30; z -= 7) for (let x = -24; x <= 24; x += 8) { if (Math.abs(x) < 3) continue; const hs = thing('house', pick(['#e8d8b8', '#c8a888', '#d8c0a0', '#b8c8d8'])); hs.position.set(x + rnd(-1, 1), 0, z + rnd(-1, 1)); hs.scale.setScalar(.7); g.add(hs); }
    if (e === 'lights_out') seg.lightsOut = true;
    return seg;
  }

  // The whole dream.
  function Script(spec) {
    const sc = spec.script, g = new THREE.Group(); let z = 0;
    const segs = sc.beats.map((b, i) => { const s = buildBeat(JSON.parse(JSON.stringify(b)), i, -z, spec); z += s.len; g.add(s.g); return s; });
    const L = z;
    g.traverse(o => { if (!o.isMesh) return; o.receiveShadow = true; const m = o.material; if (m && !m.isMeshBasicMaterial && !m.transparent && !o.userData.gnd && !o.userData.noCast) { o.geometry.computeBoundingSphere(); const sc = o.getWorldScale(new THREE.Vector3()); if (o.geometry.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z) < 25) o.castShadow = true; } });
    const lamps = [0, 1, 2].map(() => { const p = new THREE.PointLight(0xffffff, 0, 12, 1.5); g.add(p); return p; });
    // Caption timeline: each beat's sentences, spread over its stretch.
    const caps = spec.captions || [];
    const timeline = [];
    segs.forEach(s => { const a = Math.min(s.b.s[0], caps.length - 1), bEnd = Math.min(s.b.s[1], caps.length - 1); if (a < 0) return; const k = bEnd - a + 1; for (let j = 0; j < k; j++) { const at = -s.z0 + (j === 0 ? .2 : s.len * Math.min(.8, j / k + .1)); if (caps[a + j]) timeline.push({ at, cap: caps[a + j], seg: s.i }); } });
    timeline.sort((x, y) => x.at - y.at);
    for (let i = 1; i < timeline.length; i++) if (timeline[i].at < timeline[i - 1].at + 3) timeline[i].at = timeline[i - 1].at + 3;
    let wakeT = -1, wakeMsg = sc.wake || '';
    const api = {
      key: 'script', length: L, group: g, speed: 3.5, tone: .4, beats: timeline, indoor: false,
      update(s) {
        const d = s.d, t = s.time;
        let ci = segs.findIndex(x => d < -x.z0 + x.len); if (ci < 0) ci = segs.length - 1;
        const seg = segs[ci], b = seg.b, lz = -(d + seg.z0), ld = d + seg.z0; // ld: distance walked inside this stretch
        segs.forEach((x, i) => x.g.visible = Math.abs(i - ci) <= 1);
        api.indoor = seg.P.indoor; api.speed = seg.speed; fx.night = b.time === 'night' ? 1 : b.time === 'dusk' ? .45 : 0; fx.weather = b.weather;
        if (seg.P.water && b.place === 'underwater') { fx.fogMul = 2.4; fx.underwater = 1; } else fx.underwater = 0;
        if (b.weather === 'fog') fx.fogMul = Math.max(fx.fogMul, 2.2);
        // fade between stretches
        const toEnd = seg.len - ld;
        if (ci > 0) fx.dark = Math.max(fx.dark, (1 - smooth(0, 1.6, ld)) * .97);
        if (ci < segs.length - 1) fx.dark = Math.max(fx.dark, (1 - smooth(0, 1.8, toEnd)) * .97);
        // lamps
        if (seg.P.indoor) { const near = seg.P.lamps.map(z0 => z0).sort((a, b2) => Math.abs(a - lz) - Math.abs(b2 - lz)).slice(0, 3); lamps.forEach((p, i) => { if (near[i] === undefined) { p.intensity = 0; return; } p.position.set(0, seg.P.H - .3, seg.z0 + near[i]); p.color.copy(s.tone.light).lerp(s.tone.accent, .3); p.intensity = (seg.lightsOut && ld > seg.len * .4 ? .02 : (Math.random() < s.tone.t * .03 ? .2 : 1.3)) * (1 - fx.dark * .5) * (seg.dim || 1); }); } else lamps.forEach(p => p.intensity = 0);
        if (seg.P.sway) fx.roll = Math.sin(t * 1.3) * .012;
        // follow-the-camera pieces
        seg.g.children.forEach(o => { if (o.userData.follow) o.position.z = lz + 1.5; if (o.userData.cam) { o.position.set(0, (seg.P.eye || EYE), lz); } if (o.userData.water) { const p = o.geometry.attributes.position; for (let k = 0; k < p.count; k += 1) p.setY(k, Math.sin(p.getX(k) * .4 + t * 1.4) * .06 + Math.cos(p.getZ(k) * .3 + t) * .06); p.needsUpdate = true; } if (o.userData.foam) { o.material.opacity = .35 + Math.sin(t * .9) * .2; o.position.z = -(seg.P.shore || 0) - .4 + Math.sin(t * .9) * .6; } if (o.userData.weed !== undefined) o.rotation.z = Math.sin(t + o.userData.weed) * .15; if (o.userData.win) o.material.color.setHSL(.58, .4, .55 + .25 * Math.sin(t * 6 + o.position.z)); });
        if (seg.P.eye !== EYE) fx.camY += seg.P.eye - EYE;
        if (b.place === 'car') fx.pitch -= .05;
        if (b.place === 'sea') fx.roll += Math.sin(t * .8) * .03, fx.camY += Math.sin(t * 1.1) * .15;
        if (b.place === 'space') fx.camY += 2 + Math.sin(t * .5) * .4;
        if (b.place === 'sky') fx.camY += 18;
        if (seg.orbMesh) seg.orbMesh.material.color.copy(seg.orb === 'moon' ? C('#f4f0e0') : s.tone.light).lerp(s.tone.accent, s.tone.t * .8);
        if (seg.stars) fx.night = Math.max(fx.night, .6);
        // people
        seg.actors.forEach(a => {
          if (a.do === 'chase') return;
          const camX = 0, camZl = lz; let walking = false;
          if (a.comes) { const target = camZl - 1.5; const go = ld > seg.len * .32; if (go) { const z0p = a.g.position.z; a.g.position.z = Math.min(target, a.g.position.z + s.dt * 1.3); if (a.g.position.z < z0p) a.g.position.z = target; a.g.position.x = lerp(a.g.position.x, .15, s.dt); walking = a.g.position.z < target - .05; } if (a.g.position.z >= target - .05) a.arrived = (a.arrived || 0) + s.dt; }
          if (a.do === 'walk' && !a.crowd) { a.g.position.x = a.home.x + Math.sin(t * .3 + a.ph) * 2; walking = true; }
          if (a.do === 'walk' && a.crowd) { a.g.position.z = a.home.z + ((t * .8 + a.ph * 5) % 12) - 6; a.g.rotation.y = 0; walking = true; }
          if (a.do === 'leave') { a.g.position.z = Math.min(a.home.z, camZl - 6) - (t % 30) * .3; a.g.rotation.y = Math.PI; walking = true; }
          if (a.do === 'wave' && a.arms[1]) { a.arms[1].userData.pose = 1; a.arms[1].rotation.z = 2.6 + Math.sin(t * 6) * .3; }
          if (a.do === 'cook' && !a.arrived && !(a.comes && ld > seg.len * .32)) { a.g.rotation.y = Math.PI; if (a.arms[0]) a.arms[0].rotation.x = -1 + Math.sin(t * 3) * .2; if (a.arms[1]) a.arms[1].rotation.x = -1 + Math.cos(t * 3) * .2; }
          else if (a.do === 'ignore') { }
          else if (a.do === 'walk' && a.crowd) { }
          else if (!a.lying) faceTo(a, camX, camZl);
          if (a.crowd && (a.do === 'stare' || b.event === 'stare')) { faceTo(a, camX, camZl); const k2 = smooth(-a.home.z - 6, -a.home.z + 2, ld); a.g.position.x = lerp(a.home.x, Math.sign(a.home.x) * 1.1, k2 * .7); }
          if (a.shadow) { a.ey.material.color.copy(C('#ffffff')).lerp(s.tone.accent, s.tone.t); }
          if (a.halo) a.halo.material.opacity = .35 + .1 * Math.sin(t * 2);
          if ((b.event === 'touch' || b.event === 'hug') && a.arrived) { if (a.arms[1]) { a.arms[1].userData.pose = 1; a.arms[1].rotation.x = -1.4; } fx.flash = Math.max(fx.flash, smooth(0, 1.2, a.arrived) * .35 * (1 - smooth(2, 3.5, a.arrived))); fx.flashCol = [1, .92, .8]; if (!a.beat) { blip('beat', .4); a.beat = 1; } }
          if (b.event === 'fight' && a.arrived && a.arrived < .4) { fx.shake = .1; fx.red = .6; if (a.arrived - s.dt <= 0) blip('hit', .8); }
          if (!a.sit && !a.lying) animateActor(a, t, walking, a.ph);
        });
        // event: hand over (and keep losing it)
        if (seg.gift) {
          const gv = seg.giver, gg = seg.gift;
          if (gv && !gv.arrived) { gg.position.set(gv.g.position.x + .05, 1.1, gv.g.position.z + .35); if (gv.arms[0]) { gv.arms[0].userData.pose = 1; gv.arms[0].rotation.x = -1.2; } if (gv.arms[1]) { gv.arms[1].userData.pose = 1; gv.arms[1].rotation.x = -1.2; } }
          else if (gv && gv.arrived < 1.2) gg.position.lerp(new THREE.Vector3(0, s.camY + fx.camY - .55, lz - .6), Math.min(1, s.dt * 3));
          else if (b.after === 'lose_it' || b.event === 'lose_it') { const k = Math.floor((t % 9) / 3); if (!seg.lostAt || seg.lostK !== k) { seg.lostK = k; seg.lostAt = new THREE.Vector3(rnd(-2.5, 2.5), .6, lz - rnd(4, 9)); } gg.position.lerp(seg.lostAt, Math.min(1, s.dt * 6)); }
          else gg.position.set(0, s.camY + fx.camY - .55, lz - .6);
        }
        // event: chase from behind
        if (seg.chaser) {
          const a = seg.chaser;
          if (!seg.caught) { seg.near = clamp(seg.near + (s.moving ? -.1 : .2) * s.dt + .02 * s.dt, 0, 1); if (seg.near >= 1) seg.caught = 0.001; }
          fx.heart = Math.max(fx.heart, seg.near); fx.red = Math.max(fx.red, seg.near * .5); fx.ab = Math.max(fx.ab, seg.near * .01);
          const sl = .8 + seg.near * 7.5; seg.shadow.scale.set(sl * .42, sl, 1); seg.shadow.position.set(.15, .015, lz - sl / 2 + 1.2 - seg.near * .8); seg.shadow.material.opacity = smooth(0, .5, seg.near) * .85 * (b.time === 'night' ? .9 : 1);
          seg.stepT = (seg.stepT || 0) - s.dt; if (seg.near > .05 && seg.stepT <= 0) { blip('step', .2 + seg.near * .8); seg.stepT = lerp(.9, .28, seg.near); }
          if (b.slow) fx.camY += Math.sin(t * 3) * .05;
          const lunge = seg.caught != null ? seg.caught : (toEnd < 3 ? 0.001 : null);
          if (lunge != null) {
            seg.caught = (seg.caught || 0) + s.dt; const e = seg.caught, k = smooth(0, .45, e);
            a.g.visible = true; a.g.position.set(0, 0, lz - lerp(6, .7, k)); faceTo(a, 0, lz); fx.lockMove = true;
            if (e - s.dt <= 0) blip('hit', 1);
            fx.shake = Math.max(fx.shake, k * .08); fx.red = Math.max(fx.red, k); if (k > .9) { fx.flash = .8; fx.flashCol = [.5, 0, 0]; }
            if (e > 1.1) { fx.lockMove = false; a.g.visible = false; seg.near = 0; seg.caught = null; if (ci === segs.length - 1) return { wake: wakeMsg || 'It caught you. You wake up gasping.' }; return { jump: -seg.z0 + seg.len + .1 }; }
          }
        }
        // event: falling off the edge
        if (b.event === 'fall') {
          const edge = seg.P.edge || seg.len * .7;
          if (ld > edge && seg.fallT == null) seg.fallT = 0;
          if (seg.fallT != null) {
            seg.fallT += s.dt; const e = seg.fallT; fx.lockMove = true; fx.camY -= e * e * 5; fx.pitch = -smooth(0, .8, e) * .7; fx.shake = Math.max(fx.shake, .02);
            if (e > 2.2) fx.dark = Math.max(fx.dark, smooth(2.2, 3, e));
            if (e > 3) { fx.lockMove = false; seg.fallT = null; if (ci === segs.length - 1) { fx.flash = 1; fx.flashCol = [1, 1, 1]; return { wake: wakeMsg || 'You jerk awake.' }; } return { jump: -seg.z0 + seg.len + .1 }; }
          }
        }
        // event: flying
        if (b.event === 'fly' || b.event === 'float') {
          const up = b.event === 'fly' ? smooth(seg.len * .15, seg.len * .5, ld) * 14 : smooth(seg.len * .2, seg.len * .6, ld) * 3;
          fx.camY += up; fx.pitch = b.event === 'fly' ? -smooth(seg.len * .15, seg.len * .4, ld) * .42 : 0; fx.fogMul = Math.min(fx.fogMul, .6); fx.roll += b.event === 'fly' ? Math.sin(t * .7) * .04 : 0;
          if (s.moving && up > 0) { seg.windT = (seg.windT || 0) - s.dt; if (seg.windT <= 0) { blip('wind', .2); seg.windT = .5; } }
        }
        if (seg.flock) seg.flock.forEach(m => { const u = m.userData; m.visible = b.event !== 'fly' || ld > seg.len * .35; m.position.set(u.ox + Math.sin(t * .7 + u.ph) * 1.5, s.camY + fx.camY + u.oy, lz + u.oz); const f = Math.sin(t * 9 + u.ph) * .6, p = m.geometry.attributes.position; p.setY(1, f); p.setY(4, f); p.needsUpdate = true; m.material.color.copy(s.tone.t > .5 ? C('#000') : C('#30303a')); });
        // event: teeth
        if (seg.teeth) {
          if (ld > 3) { seg.nextT = (seg.nextT || 0) - s.dt * (s.moving ? 1 : .5); if (seg.nextT <= 0) { for (let k = 0; k < 1 + (Math.random() * 3 | 0); k++) { const m = add(seg.g, toothG, toothM, rnd(-.12, .12), s.camY + fx.camY - .3, lz - .5); m.scale.setScalar(rnd(.9, 1.3)); seg.teeth.push({ m, v: new THREE.Vector3(rnd(-.5, .5), rnd(.6, 1.4), rnd(-3.4, -2.2)), w: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), bounced: 0 }); } blip('click', .6); drip(2); fx.red = Math.max(fx.red, .5); seg.nextT = rnd(1, 2); } }
          seg.teeth.forEach(o => { if (o.rest) return; o.v.y -= 9.8 * s.dt; o.m.position.addScaledVector(o.v, s.dt); o.m.rotation.x += o.w.x * s.dt; o.m.rotation.y += o.w.y * s.dt; if (o.m.position.y < .035) { o.m.position.y = .035; o.v.y *= -.35; o.v.x *= .6; o.v.z *= .6; o.bounced++; if (o.bounced === 1) { blip('click', .5); const sp = FX.blood_splatter ? decal(flip('blood_splatter').t, rnd(.35, .6), rnd(.35, .6)) : decal(T.splat, rnd(.15, .4), rnd(.15, .4)); sp.rotation.x = -Math.PI / 2; sp.position.set(o.m.position.x, .004, o.m.position.z); seg.g.add(sp); } if (o.bounced > 3) o.rest = 1; } });
          fx.heart = Math.max(fx.heart, .4);
        }
        // event: fire
        if (seg.flames) { seg.fireM.uniforms.col.value.copy(C(b.fireColor || '#ff5a14')).lerp(s.tone.accent, b.fireColor ? 0 : s.tone.t * .35); seg.fireLight.intensity = (seg.P.indoor ? 1.1 : 2) + Math.random() * .9; { const ep = seg.embers.geometry.attributes.position; for (let k = 0; k < ep.count; k++) { let y = ep.getY(k) + s.dt * (1.2 + (k % 5) * .3); if (y > 9) y = 0; ep.setY(k, y); ep.setX(k, ep.getX(k) + Math.sin(t * 2 + k) * s.dt * .3); } ep.needsUpdate = true; } if (seg.smoke) seg.smoke.forEach(m => { const u = m.userData; m.position.set(u.x + Math.sin(t * .2 + u.ph) * .8, u.y + Math.sin(t * .3 + u.ph) * .2, u.z); }); if (!b.fireColor) fx.red = Math.max(fx.red, .12); }
        // event: big wave
        if (seg.wave) { const k = smooth(seg.len * .35, seg.len * .85, ld); seg.wave.visible = k > 0 && k < 1; seg.wave.position.set(0, -1, lz - lerp(70, .5, k)); seg.wave.material.color.copy(C('#2a7ab0')).lerp(s.tone.fog, .3); seg.actors.forEach(a => { if (a.crowd) faceTo(a, 0, lz - 60); }); if (k >= 1 && !seg.hit) { seg.hit = 1; fx.flash = .9; fx.flashCol = [.8, .9, 1]; fx.shake = .15; blip('hit', .9); } if (k > .3) fx.heart = Math.max(fx.heart, k); }
        if (seg.flood) { const rise = b.event === 'flood' ? smooth(2, seg.len * .6, ld) : 1; seg.flood.position.y = b.place === 'underwater' ? 6 : lerp(-1.2, 1.1, rise); if (b.event === 'flood' && rise > .5) fx.camY -= (rise - .5) * .6; }
        if (seg.fish) seg.fish.forEach(f => { const u = f.userData; f.position.set(u.cx + Math.cos(t * u.sp + u.ph) * u.r, -.3, u.cz + Math.sin(t * u.sp + u.ph) * u.r); f.rotation.y = -(t * u.sp + u.ph); });
        // event: snake
        if (seg.snake) { const sn = seg.snake; const bed = seg.P.bed; const cx = sn.onBed && bed ? bed.position.x : 0, cz = sn.onBed && bed ? bed.position.z + .3 : -seg.len * .6, cy = sn.onBed && bed ? .72 : .1; sn.segs.forEach((m, i) => { const a = i * .45 + (b.calm ? t * .1 : t * .8); const r = .15 + i * .012; m.position.set(cx + Math.cos(a) * r, cy + (i < 4 ? (4 - i) * .07 + Math.sin(t * 1.5) * .03 : 0), cz + Math.sin(a) * r); }); const hd = sn.segs[0].position; sn.ey.forEach((e, i) => { e.position.set(hd.x + (i ? .05 : -.05), hd.y + .06, hd.z + .08); }); sn.m.color.set(sn.m.userData.base || (sn.m.userData.base = '#' + sn.m.color.getHexString())); sn.m.color.lerp(C('#111'), s.tone.t * .4); if (!b.calm && toEnd < seg.len * .25 && !seg.lunged) { seg.lunged = 1; fx.shake = .09; fx.flash = .35; fx.flashCol = [0, 0, 0]; blip('hit', .8); } }
        // event: a door at the end opens (or will not)
        if (seg.door && seg.door.userData.leaf) { const lf = seg.door.userData.leaf, gl = seg.door.userData.glow; if (b.event === 'door_opens') { const k = smooth(seg.len * .55, seg.len * .8, ld); lf.rotation.y = -k * 1.7; gl.material.opacity = k * .9; gl.material.color.copy(s.tone.light); fx.flash = Math.max(fx.flash, k * .25 * smooth(seg.len * .85, seg.len * .95, ld)); fx.flashCol = [1, .95, .85]; } else if (b.event === 'door_closed') { const near = smooth(seg.len * .5, seg.len * .78, ld); lf.rotation.y = -near * .04 * (1 + Math.sin(t * 13)); gl.material.opacity = near * .35 * (.6 + .4 * Math.sin(t * 3)); gl.material.color.copy(s.tone.light); if (near > .9) { fx.lockMove = true; seg.hold = (seg.hold || 0) + s.dt; if (seg.hold > 2.5) { fx.lockMove = false; if (ci === segs.length - 1 && wakeT < 0) wakeT = 0; } } } }
        if (seg.key) { seg.key.position.y = 1.3 + Math.sin(t * 2) * .08; seg.key.rotation.y = t; }
        // event: lost (the same sign, a phone with no map)
        if (b.event === 'lost') { fx.fogMul = Math.max(fx.fogMul, 1.8); if (seg.signs) seg.signs.forEach((sg, k) => { sg.parent && (sg.position.z = -4 - (((-lz - 4) / 5 | 0) + k) * 5 + .06); }); }
        if (seg.phone) { const k = smooth(seg.len * .3, seg.len * .45, ld) * (1 - smooth(seg.len * .8, seg.len * .9, ld)); seg.phone.visible = k > 0; seg.phone.position.set(.12, s.camY + fx.camY - .32 + (1 - k) * -.3, lz - .45); seg.phone.rotation.x = -.35; }
        if (seg.paper) { const k = smooth(seg.len * .35, seg.len * .5, ld); seg.paper.visible = k > 0; seg.paper.position.set(0, s.camY + fx.camY - .35 - (1 - k) * .4, lz - .7); seg.paper.rotation.x = -.6; if (k > 0 && seg.P.clock) { seg.tick = (seg.tick || 0) - s.dt; if (seg.tick <= 0) { blip('click', .35); seg.tick = 1; } seg.P.clock.userData.hand && (seg.P.clock.userData.hand.rotation.z = -t * 2); } }
        if (seg.refl) { const k = smooth(seg.len * .55, seg.len * .75, ld); seg.refl.sm.material.opacity = b.event === 'reflection' ? (ld > seg.len * .7 ? smooth(0, .3, ((t + 1) % 3) - 1) : 0) : 0; seg.refl.sil.material.opacity = .9; }
        if (b.event === 'naked') { fx.red = Math.max(fx.red, .18); }
        if (b.event === 'earthquake' && ld > seg.len * .3) { fx.shake = Math.max(fx.shake, .05); }
        if (b.event === 'gasp') { fx.dark = Math.max(fx.dark, .35 + .3 * Math.sin(t * 2)); fx.heart = 1; }
        if (b.event === 'cry') { fx.flashCol = [.5, .6, 1]; fx.flash = Math.max(fx.flash, .08); }
        if (seg.lock && ld > 1) { seg.lockT = (seg.lockT || 0) + s.dt; const e = seg.lockT; fx.lockMove = e < seg.lock; fx.pitch = .9 * (1 - smooth(seg.lock, seg.lock + .6, e)); fx.camY -= .9 * (1 - smooth(seg.lock, seg.lock + .6, e)); fx.heart = 1; if (seg.stander) { seg.stander.g.position.set(.7, 0, lz - .9); faceTo(seg.stander, 0, lz); } }
        if (seg.auto) { const k = smooth(seg.len * .3, seg.len * .85, ld); api.speed = seg.speed * (1 + k * 2.2); fx.autoMove = ld > seg.len * .3; fx.shake = Math.max(fx.shake, k * .04); fx.heart = Math.max(fx.heart, k); if (toEnd < 2 && !seg.crash) { seg.crash = 1; fx.flash = 1; fx.flashCol = [1, 1, 1]; blip('hit', 1); } } else fx.autoMove = false;
        // end of the dream
        if (d >= L - .5 && wakeT < 0) wakeT = 0;
        if (wakeT >= 0) { fx.lockMove = true; wakeT += s.dt; fx.flash = Math.max(fx.flash, smooth(0, 1.6, wakeT)); fx.flashCol = s.tone.t > .5 ? [0, 0, 0] : [1, 1, 1]; if (wakeT > 1.8) return { wake: wakeMsg || 'You wake up.' }; }
      }
    };
    return api;
  }


  const TONE_V = { sunny: 0, dusk: 1 / 3, uncanny: 2 / 3, eerie: 1 };
  /* ---------- Engine state, loop and API ---------- */
  const capEl = q('.dw-cap'), hintEl = q('.dw-hint'), wakeEl = q('.dw-wake'), barEl = q('.dw-bar i'), tagEl = q('.dw-tag');
  let tone = toneAt(.5), dream = null, spec = null, d = 0, speed = 0, held = false, time = 0, beatIdx = -1, ended = false, beats = [];
  const API = { on: {}, fixedTone: false, scenes: {} };
  function setTone(v) {
    tone = toneAt(v); root.style.setProperty('--dw-acc', '#' + tone.accent.getHexString());
    if (API.on.tone) API.on.tone(v, STOPS[Math.round(clamp(v, 0, 1) * (STOPS.length - 1))].name);
  }
  function load(sp) {
    spec = sp || spec || {};
    if (dream) { if (dream.dispose) dream.dispose(); scene.remove(dream.group); dream.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const custom = spec.scene && API.scenes[spec.scene];
    if (custom) { dream = custom(KIT, spec); return start(spec); }
    if (!spec.script) { const DS = window.DreamScript; const sc = DS ? DS.readText(spec.text || '') : { beats: [{ s: [0, 0], place: 'field', time: 'night', event: 'walk', people: [], things: [] }] }; spec.script = sc; }
    if (!spec.captions) spec.captions = window.DreamScript ? DreamScript.splitSentences(spec.text || '') : [];
    dream = Script(spec); start(spec);
  }
  function start(spec) {
    const key = spec.scene || 'script'; scene.add(dream.group);
    d = 0; speed = 0; beatIdx = -1; ended = false; drips = []; held = false; spaceHeld = false; ptrs.clear(); lastWet = null;
    look.yaw = look.pitch = look.vy = look.vp = 0; look.home = false;
    Object.assign(fx, { shake: 0, red: 0, flash: 0, dark: 0, ab: 0, lockMove: false, camY: 0, pitch: 0, roll: 0, heart: 0, fogMul: 1, night: 0, autoMove: false });
    const tv = spec.tone == null ? .4 : typeof spec.tone === 'number' ? spec.tone : (TONE_V[spec.tone] != null ? TONE_V[spec.tone] : .4);
    setTone(tv);
    beats = dream.beats;
    tagEl.textContent = spec.tag || '';
    wakeEl.hidden = true; capEl.classList.remove('on'); barEl.style.width = '0%'; hintEl.hidden = false;
    if (API.on.load) API.on.load(key, dream, beats);
  }
  wakeEl.querySelector('button').addEventListener('click', e => { load(); e.currentTarget.blur(); });

  const typing = el => el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/range|button|checkbox|radio/.test(el.type)) || el.isContentEditable);
  // a focused slider or list keeps its own arrow keys
  const ownsArrows = el => el && (typing(el) || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && /range|radio/.test(el.type)) || el.getAttribute('role') === 'slider' || el.getAttribute('role') === 'listbox');
  let inView = true;
  const visible = () => root.isConnected && root.offsetParent !== null && inView;
  // Walking: Space or any finger/mouse button held still on the picture. A press that moves turns into a look-drag.
  const ptrs = new Map(); let spaceHeld = false;
  const syncHeld = () => { held = spaceHeld || [...ptrs.values()].some(p => p.hold); };
  const down = () => { if (!dream) return false; if (ended) { load(); return false; } hintEl.hidden = true; if (S.on) { audioStart(); if (S.ctx.state === 'suspended') S.ctx.resume(); } return true; };
  const up = () => { spaceHeld = false; ptrs.forEach(p => { p.hold = false; }); syncHeld(); };
  addEventListener('keydown', e => { if (e.code !== 'Space' || !visible() || typing(document.activeElement)) return; e.preventDefault(); if (!e.repeat && down()) { spaceHeld = true; syncHeld(); } });
  addEventListener('keyup', e => { if (e.code === 'Space') { spaceHeld = false; syncHeld(); } });
  canvas.addEventListener('pointerdown', e => { e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (x) { } const ok = down(); ptrs.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, hold: ok, drag: false }); syncHeld(); });
  canvas.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    if (!p.drag && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 10) { p.drag = true; p.hold = false; syncHeld(); look.home = false; lookPad.classList.add('on'); hintEl.hidden = true; }
    if (p.drag) { const k = camera.fov * Math.PI / 180 / Math.max(200, root.clientHeight); look.yaw += (e.clientX - p.x) * k; look.pitch = clamp(look.pitch + (e.clientY - p.y) * k, -LOOK_MAX, LOOK_MAX); }
    p.x = e.clientX; p.y = e.clientY;
  });
  const ptrEnd = e => { ptrs.delete(e.pointerId); syncHeld(); if (![...ptrs.values()].some(p => p.drag)) lookPad.classList.remove('on'); };
  canvas.addEventListener('pointerup', ptrEnd); canvas.addEventListener('pointercancel', ptrEnd); canvas.addEventListener('contextmenu', e => e.preventDefault());
  // Looking around: arrow keys and the pad turn the head left/right (a full circle) and up/down; the dot looks straight ahead again.
  const LOOK_MAX = 1.36, LOOK_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const look = { yaw: 0, pitch: 0, vy: 0, vp: 0, home: false, keys: {}, pad: {} };
  const lookPad = q('.dw-look');
  const lookOn = c => look.keys[c] || look.pad[c];
  const padShow = () => { lookPad.classList.toggle('on', LOOK_KEYS.some(lookOn)); lookPad.querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', !!lookOn(b.dataset.k))); };
  addEventListener('keydown', e => {
    if (!LOOK_KEYS.includes(e.code) || API.lookAround === false || !visible() || ownsArrows(document.activeElement) || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); look.keys[e.code] = 1; look.home = false; padShow();
  });
  addEventListener('keyup', e => { if (LOOK_KEYS.includes(e.code)) { look.keys[e.code] = 0; padShow(); } });
  lookPad.querySelectorAll('[data-k]').forEach(b => {
    const on = v => e => { e.preventDefault(); e.stopPropagation(); if (v) { try { b.setPointerCapture(e.pointerId); } catch (x) { } look.home = false; } look.pad[b.dataset.k] = v; padShow(); };
    b.addEventListener('pointerdown', on(1)); b.addEventListener('pointerup', on(0)); b.addEventListener('pointercancel', on(0)); b.addEventListener('lostpointercapture', on(0));
    b.addEventListener('click', e => { e.preventDefault(); b.blur(); });
  });
  lookPad.querySelector('[data-c]').addEventListener('click', e => { e.preventDefault(); look.home = true; e.currentTarget.blur(); });
  const lookReset = () => { look.keys = {}; look.pad = {}; padShow(); };
  addEventListener('blur', () => { up(); ptrs.clear(); lookReset(); });
  if ('IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(x => { inView = x.isIntersecting; if (!inView) { up(); lookReset(); } })).observe(root);
  function lookStep(dt) {
    const kh = (lookOn('ArrowLeft') ? 1 : 0) - (lookOn('ArrowRight') ? 1 : 0), kv = (lookOn('ArrowUp') ? 1 : 0) - (lookOn('ArrowDown') ? 1 : 0);
    const e = Math.min(1, dt * 9);
    look.vy += (kh * 1.9 - look.vy) * e; look.vp += (kv * 1.25 - look.vp) * e;
    look.yaw += look.vy * dt; look.pitch = clamp(look.pitch + look.vp * dt, -LOOK_MAX, LOOK_MAX);
    look.yaw = Math.atan2(Math.sin(look.yaw), Math.cos(look.yaw)); // keep it in one turn; left and right go all the way round
    if (look.home) { const k = Math.min(1, dt * 4); look.yaw -= look.yaw * k; look.pitch -= look.pitch * k; if (Math.abs(look.yaw) + Math.abs(look.pitch) < .002) { look.yaw = look.pitch = 0; look.home = false; } }
  }

  let lastW = 0, lastH = 0;
  function resize() {
    const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return; lastW = w; lastH = h; renderer.setPixelRatio(Math.max(.6, basePR * prScale));
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio(), W = Math.round(w * pr), H = Math.round(h * pr); rt.setSize(W, H); ov.width = W; ov.height = H;
    bl.forEach((t, i) => t.setSize(Math.max(1, W >> (i + 1)), Math.max(1, H >> (i + 1)))); bu.forEach((t, i) => t.setSize(Math.max(1, W >> (i + 1)), Math.max(1, H >> (i + 1)))); rays.setSize(Math.max(1, W >> 2), Math.max(1, H >> 2));
  }

  let last = performance.now(), stepPh = 0, lastWet = null;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!dream || !visible()) return;
    time += dt;
    // keep it smooth: lower the resolution a little on slow machines, raise it again when there is room
    perfT += dt; perfN++; if (perfT > 2 && !/[?&]q=full/.test(location.search)) { const avg = perfT / perfN; if (avg > .024 && prScale > .5) { prScale -= .15; resize(); } else if (avg < .013 && prScale < 1) { prScale = Math.min(1, prScale + .1); resize(); } perfT = perfN = 0; }
    if (root.clientWidth !== lastW || root.clientHeight !== lastH) resize();
    const moving = (held || fx.autoMove) && !fx.lockMove && !ended;
    speed += ((moving ? dream.speed : 0) - speed) * Math.min(1, dt * 3.5);
    d = Math.min(dream.length + 20, d + speed * dt);
    fx.camY = 0; fx.pitch = 0; fx.roll = 0; fx.fogMul = 1; fx.dark = 0;
    fx.red *= Math.pow(.2, dt); fx.shake *= Math.pow(.1, dt); fx.ab *= Math.pow(.3, dt); fx.flash *= Math.pow(.25, dt); fx.heart *= Math.pow(.5, dt);
    const camZ = -d;
    const r = dream.update({ d, dt, time, tone, moving, speed, camZ, camY: EYE });
    if (r && r.jump != null) d = r.jump;
    // light and sky: tone first, then time of day and weather
    const night = fx.night || 0, outdoor = !dream.indoor, tt = tone.t, wet = fx.weather === 'rain' || fx.weather === 'storm';
    const skyTop = skyU.top.value, skyBot = skyU.bot.value;
    skyTop.copy(tone.skyTop).lerp(C('#070a1e'), night * .8); skyBot.copy(tone.skyBot).lerp(C('#1a2040'), night * .6);
    if (wet || fx.weather === 'fog') { skyTop.lerp(C('#5a6270').multiplyScalar(1 - night * .8), .55); skyBot.lerp(C('#8a9098').multiplyScalar(1 - night * .75), .5); }
    if (fx.underwater) { skyTop.set('#0a3a5a'); skyBot.set('#1a6a8a'); }
    // the sun sits ahead of the walker, so light comes through the scene toward the camera
    const elev = night > .5 ? .5 : lerp(lerp(.78, .1, smooth(0, .33, tt)), lerp(.42, .06, smooth(.67, 1, tt)), smooth(.33, .67, tt)) * (1 - night * .6) + night * .05;
    const az = .38, sd = skyU.sunDir.value.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev));
    const sunC = night > .5 ? C('#b8c8ff') : tone.light.clone().lerp(C('#ff9a50'), smooth(.35, .05, elev) * .5);
    skyU.sunCol.value.copy(sunC); skyU.sunSize.value = night > .5 ? .7 : 1; skyU.night.value = night; skyU.time.value = time;
    const overcast = wet || fx.weather === 'fog' || fx.weather === 'snow' ? 1 : 0;
    skyU.cloud.value = clamp(lerp(.42, .62, smooth(0, .4, tt)) + smooth(.4, .67, tt) * .35 - smooth(.8, 1, tt) * .25 + overcast * .6, 0, 1);
    skyU.cloudCol.value.copy(tone.skyBot).lerp(C('#ffffff'), .55 - tt * .4).multiplyScalar(1 - overcast * .35);
    const hidden = clamp(skyU.cloud.value * 1.2 - .5, 0, 1); // how much clouds hide the sun
    hemi.color.copy(tone.amb); hemi.groundColor.copy(tone.gnd); hemi.intensity = Math.max(outdoor ? .32 : .18, tone.ai * (outdoor ? .5 : .42) * (1 - night * (outdoor ? .45 : .7))) * (1 + hidden * .45);
    sun.color.copy(sunC); sun.intensity = Math.max(outdoor ? .25 + night * .2 : .08, tone.li * (outdoor ? 1.05 : .2) * (1 - night * .6)) * (1 - hidden * .5);
    sun.castShadow = outdoor;
    sun.position.copy(camera.position).addScaledVector(sd, 60); sun.target.position.set(camera.position.x - Math.sin(look.yaw) * 14, 0, camera.position.z - Math.cos(look.yaw) * 14); sun.shadow.radius = 2 + hidden * 6;
    const fogC = tone.fog.clone().lerp(C('#141a30'), night * .6); if (wet) fogC.lerp(C('#6a7078').multiplyScalar(1 - night * .7), .4); if (fx.underwater) fogC.set('#0e4a6a');
    renderer.setClearColor(fogC); scene.fog.color.copy(fogC); scene.fog.density = tone.dens * (outdoor ? .8 : 1) * fx.fogMul * (wet ? 1.5 : 1);
    stars.material.opacity = outdoor ? night * (1 - tone.t * .5) * (1 - hidden) : 0; stars.position.copy(camera.position);
    dust.position.set(camera.position.x, 0, camera.position.z); dust.material.color.copy(tt > .8 ? C('#ff6a3a') : sunC).multiplyScalar(outdoor ? .8 : .5); dust.material.opacity = fx.underwater ? .9 : wet ? 0 : (outdoor ? .55 : .7) * (1 - night * .5);
    { const p = dustG.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * (tt > .8 ? -.25 : .05) + Math.sin(time * .7 + i) * .002; if (y > 5) y -= 5; if (y < 0) y += 5; p.setY(i, y); let x = p.getX(i) + Math.sin(time * .3 + i * 1.3) * dt * .1; p.setX(i, x); let z = p.getZ(i); if (z + camZ - dust.position.z > 8) z -= 16; p.setZ(i, z); } p.needsUpdate = true; }
    // wet ground: a little shinier in the rain
    if (wet !== lastWet) { lastWet = wet; dream.group.traverse(o => { if (o.isMesh && o.userData.gnd) { o.material.roughness = wet ? .35 : 1; o.material.metalness = wet ? .15 : 0; } }); }
    if (wet && outdoor) makeSplashes(); splashes.forEach(sp => sp.visible = wet && outdoor);
    rain.visible = wet; if (wet) { const a = rainG.attributes.position.array, fall = dt * 15, wind = fx.weather === 'storm' ? .12 : .04; for (let i = 0; i < a.length; i += 6) { let y = a[i + 1] - fall; if (y < 0) y += 12; a[i + 1] = y; a[i + 4] = y + .55; a[i + 3] = a[i] + wind; } rainG.attributes.position.needsUpdate = true; rain.position.set(camera.position.x, camera.position.y - 5, camera.position.z); rain.material.opacity = .22 + (1 - night) * .15; }
    precip.visible = fx.weather === 'snow';
    if (precip.visible) { const p = precipG.attributes.position, snow = fx.weather === 'snow'; precip.material.size = snow ? .09 : .045; precip.material.color.set(snow ? '#ffffff' : '#bfd0ff'); for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * (snow ? 1.4 : 14); if (y < 0) y += 14; p.setY(i, y); if (snow) p.setX(i, p.getX(i) + Math.sin(time + i) * .005); } p.needsUpdate = true; precip.position.set(camera.position.x, camera.position.y - 6, camera.position.z); if (fx.weather === 'storm' && Math.random() < .004) { fx.flash = .6; fx.flashCol = [.9, .9, 1]; } }
    if (r && r.wake && !ended) { ended = true; held = false; wakeEl.querySelector('p').textContent = r.wake; wakeEl.hidden = false; if (API.on.wake) API.on.wake(r.wake); }
    // a body behind the camera: steps, sway, breath, a hand-held drift
    const sp = speed / Math.max(1, dream.speed), grounded = fx.camY > 3 ? 0 : 1;
    const stepBefore = Math.floor(stepPh / Math.PI); stepPh += dt * speed * 1.95;
    if (Math.floor(stepPh / Math.PI) !== stepBefore && grounded && sp > .3 && !dream.indoorCar) blip('foot', .12 * sp);
    const bob = (-Math.abs(Math.sin(stepPh)) * .055 + .03) * sp * grounded + Math.sin(time * 1.5) * .01;
    const swayX = Math.sin(stepPh) * .028 * sp * grounded;
    const sh = reduced ? 0 : fx.shake, drift = reduced ? 0 : 1;
    camera.position.set(swayX + rnd(-sh, sh), EYE + fx.camY + bob + rnd(-sh, sh), camZ);
    lookStep(dt);
    camera.rotation.set(fx.pitch + look.pitch + (Math.sin(time * .41) * .008 + Math.sin(time * .93) * .004) * drift - sp * .012, look.yaw + (Math.sin(time * .29) * .014 + Math.sin(time * .67) * .006) * drift, fx.roll + Math.sin(stepPh) * .006 * sp * grounded, 'YXZ');
    const fov = 72 + sp * 3 + fx.heart * 6; if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
    sky.position.copy(camera.position);
    let bi = 0; beats.forEach((b, i) => { if (d >= b.at) bi = i; });
    if (bi !== beatIdx) {
      beatIdx = bi; capEl.textContent = beats[bi].cap; capEl.classList.remove('on'); void capEl.offsetWidth; capEl.classList.add('on');
      if (API.on.beat) API.on.beat(bi);
    }
    barEl.style.width = (clamp(d / dream.length, 0, 1) * 100).toFixed(1) + '%';
    audioTone(tone, fx.heart);
    updateEnv(now); runFlips(); glowMats.forEach(q => { q.m.emissiveIntensity = lerp(q.day, q.night, Math.max(night, outdoor ? 0 : .5)); }); grassU.uTime.value = time; fireU.time.value = time; waterN.offset.set(time * .012, time * .02); seaN.forEach(t2 => t2.offset.set(time * .02, time * .03));
    const u = post.uniforms;
    u.sat.value = tone.sat; u.con.value = tone.con; u.vig.value = Math.min(1, tone.vig + fx.heart * .2); u.grain.value = tone.grain; u.tint.value.set(...tone.tint);
    u.time.value = time; u.red.value = fx.red; u.dark.value = fx.dark; u.flash.value = reduced ? fx.flash * .6 : fx.flash; u.flashCol.value.set(...fx.flashCol); u.ab.value = fx.ab;
    u.expo.value = lerp(.95, 1.25, tt) * (outdoor ? 1 + night * .2 : 1.1); u.bloom.value = (lerp(.16, .3, tt) + night * .1 + (outdoor ? 0 : .06));
    // light shafts from the sun or moon when it is on screen
    const sv = camera.position.clone().addScaledVector(sd, 400).project(camera), onScr = sv.z < 1 ? 1 - smooth(.9, 1.5, Math.max(Math.abs(sv.x), Math.abs(sv.y))) : 0;
    u.shafts.value = outdoor && !fx.underwater ? onScr * lerp(lerp(.5, .9, smooth(0, .33, tt)), .7, smooth(.33, 1, tt)) * (1 - hidden * .7) * (1 - night * .5) : 0;
    u.shaftCol.value.set(sunC.r, sunC.g, sunC.b); raysM.uniforms.sp.value.set(sv.x * .5 + .5, sv.y * .5 + .5);
    if (dream.beforeRender) dream.beforeRender({ time, dt, d, speed, moving, tone, outdoor, night, look });
    // a scene's own tilt plus the player's look can pass straight up or down: stop just short, so the view never flips
    if (Math.abs(camera.rotation.x) > 1.52) camera.rotation.x = clamp(camera.rotation.x, -1.52, 1.52);
    renderer.setRenderTarget(rt); renderer.render(scene, camera);
    brightM.uniforms.tD.value = rt.texture; brightM.uniforms.th.value = HDR ? 1.25 : .9; brightM.uniforms.px.value.set(1 / rt.width, 1 / rt.height); blit(brightM, bl[0]);
    for (let i = 1; i < 4; i++) { downM.uniforms.tD.value = bl[i - 1].texture; downM.uniforms.px.value.set(1 / bl[i - 1].width, 1 / bl[i - 1].height); blit(downM, bl[i]); }
    for (let i = 2; i >= 0; i--) { const src = i === 2 ? bl[3] : bu[i + 1]; upM.uniforms.tD.value = src.texture; upM.uniforms.tA.value = bl[i].texture; upM.uniforms.px.value.set(1 / src.width, 1 / src.height); blit(upM, bu[i]); }
    if (u.shafts.value > .01) { raysM.uniforms.tD.value = bl[1].texture; blit(raysM, rays); }
    blit(post, null);
    drawDrips(dt, tone);
  }
  loadModels(); loadFx();
  requestAnimationFrame(frame);

  /* Kit for custom scenes (DreamWalk.scenes): the engine's own parts, so a scene reuses the models, effects, people and sound. */
  const KIT = { THREE, T, M, C, B, add, rnd, lerp, clamp, smooth, pick, tex, decal, fx, EYE, LOWEND, HDR,
    MODELS, modelGroup, propModel, thing, human, makeActor, animateActor, faceTo, mergeGeos, paint, wob, tuftGeo, grassU,
    waterN, waterMat, FX, FXINFO, flip, fxBase, modelBase, blip, S, audioStart, drip,
    scene, camera, renderer, sky, skyU, sun, hemi, dust, stars, post: post.uniforms, rays: raysM.uniforms, glowMats,
    modelsReady: () => modelsReady, get time() { return time; }, look };

  /* Slots: placeholders in the page. The view moves to the visible slot and plays its dream. */
  const specs = new Map(); let nid = 0, host = null;
  function slot(sp, opts) { const id = 'dw' + (++nid); specs.set(id, sp); return `<div class="dwslot${opts && opts.cls ? ' ' + opts.cls : ''}" data-dw="${id}"></div>`; }
  function setSlot(el, sp) { if (!el.dataset.dw) el.dataset.dw = 'dw' + (++nid); const same = JSON.stringify(specs.get(el.dataset.dw)) === JSON.stringify(sp); specs.set(el.dataset.dw, sp); el.classList.add('dwslot'); if (host === el && !same) load(sp); }
  function mount(el, sp) { host = el; el.appendChild(root); resize(); load(sp || specs.get(el.dataset.dw)); }
  setInterval(() => {
    if (host && host.isConnected && host.offsetParent !== null && root.parentNode === host) return;
    const el = [...document.querySelectorAll('[data-dw]')].find(x => x.offsetParent !== null && specs.has(x.dataset.dw));
    if (el) mount(el);
  }, 400);

  Object.assign(API, {
    mount, slot, setSlot, load,
    setTone,
    sound(on) { S.on = on; if (on) audioStart(); if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume(); },
    hold: v => { if (v) { if (down()) spaceHeld = true; } else spaceHeld = false; syncHeld(); },
    // look around: lookAround = false turns it off; look(yaw, pitch) in radians sets it (left and up are positive)
    lookAround: true,
    look(yaw, pitch) { if (yaw != null) look.yaw = yaw; if (pitch != null) look.pitch = clamp(pitch, -LOOK_MAX, LOOK_MAX); look.home = false; return { yaw: look.yaw, pitch: look.pitch }; },
    showLookPad(on) { lookPad.hidden = !on; },
    state: () => ({ d, ended, len: dream && dream.length, tone: tone.t, beats: beats.length, segs: spec && spec.script && spec.script.beats.map(b => b.place + ':' + b.event).join(' > ') }),
    jump(dist) { d = dist; },
    TONE_V, STOPS: STOPS.map(x => x.name)
  });
  window.DreamWalk = API;
})();
