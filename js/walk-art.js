/* Dream walk art kit: the look of the 3D dream walk.
   Sky, clouds, moon and stars, haze and mist, ground, grass, flowers, trees, rocks, water,
   real materials (photo textures) and scanned models. js/walk.js builds the dream with these parts.
   Colours are linear light here: use A.C('#hex') for every colour, never new THREE.Color('#hex').
   Textures and models in assets/walk/ are CC0, from Poly Haven (see assets/walk/CREDITS.md).
   API: window.DWArt(renderer, opts) returns the kit. */
(function () {
  'use strict';
  const T3 = window.THREE;
  if (!T3) return;
  const BASE = (document.currentScript && document.currentScript.src ? new URL('../assets/walk/', document.currentScript.src).href : 'assets/walk/');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const C = h => new T3.Color(h).convertSRGBToLinear();

  /* ---------- Shared uniforms: one set of values, read by every material ---------- */
  const U = {
    uTime: { value: 0 }, uSunDir: { value: new T3.Vector3(0, .4, -1).normalize() }, uSunCol: { value: new T3.Color(1, 1, 1) },
    uFogSun: { value: new T3.Color(1, .9, .7) },
    uAtm: { value: new T3.Vector4(.02, 0, 1.6, 6) },        // haze falloff with height, mist amount, mist height, sun focus
    uWind: { value: new T3.Vector3(.8, .6, .32) },          // direction x, z and strength
    uLeaf: { value: new T3.Color(1, 1, 1) }, uWet: { value: 0 }, uSnow: { value: 0 }
  };
  const NOISE = `
    float dwh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float dwn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(dwh(i),dwh(i+vec2(1.,0.)),f.x),mix(dwh(i+vec2(0.,1.)),dwh(i+vec2(1.,1.)),f.x),f.y);}
    float dwf(vec2 p){return dwn(p)*.55+dwn(p*2.13+7.7)*.28+dwn(p*4.31+3.1)*.17;}`;

  /* ---------- Air: haze that thins with height, glows towards the sun, and mist that hugs the ground ---------- */
  const SC = T3.ShaderChunk;
  SC.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogV;\n#endif';
  SC.fog_vertex = '#ifdef USE_FOG\n vFogV = mvPosition.xyz;\n#endif';
  SC.fog_pars_fragment = `#ifdef USE_FOG
    #ifndef DW_NOISE
    #define DW_NOISE
    ${NOISE}
    #endif
    uniform vec3 fogColor;uniform float fogDensity;varying vec3 vFogV;
    uniform vec3 uFogSunDir,uFogSun;uniform vec4 uAtm;uniform float uFogTime;
    vec3 dwFog(vec3 col,vec3 vp){
      vec3 wd=(vec4(vp,0.)*viewMatrix).xyz;float dist=length(wd);vec3 dir=wd/max(dist,1e-3);float ch=cameraPosition.y;
      float k=clamp(uAtm.x*wd.y,-40.,40.);float od=fogDensity*dist*exp(-uAtm.x*max(ch,0.))*(abs(k)<1e-3?1.:(1.-exp(-k))/k);
      if(uAtm.y>0.){float k2=clamp(wd.y/uAtm.z,-60.,60.);float i2=abs(k2)<1e-3?1.:(1.-exp(-k2))/k2;vec2 q=(cameraPosition.xz+wd.xz)*.05+uFogTime*vec2(.05,.03);
        od+=uAtm.y*max(dist-1.5,0.)*exp(-max(ch,0.)/uAtm.z)*i2*(.35+1.3*dwn(q)*dwn(q*2.7+4.));}
      float s=max(dot(dir,uFogSunDir),0.);
      return mix(col,mix(fogColor,uFogSun,pow(s,uAtm.w)*.8),1.-exp(-od));}
    #endif`;
  SC.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb=dwFog(gl_FragColor.rgb,vFogV);\n#endif';
  // soft edges for cut-out leaves (used with alpha to coverage), and ambient light only from the sky lamps: the sky picture is for reflections
  SC.envmap_physical_pars_fragment = SC.envmap_physical_pars_fragment.replace('return PI * envMapColor.rgb * envMapIntensity;', 'return PI * envMapColor.rgb * envMapIntensity * 0.0;');
  // indoors, what lies outside the shadow picture is in the shade, not in the sun
  SC.shadowmap_pars_fragment = SC.shadowmap_pars_fragment.replace('float shadow = 1.0;', 'float shadow = 1.0;\n#ifdef USE_FOG\n shadow = uAtm.y < 0. ? 0. : 1.;\n#endif');
  const addAir = u => { u.uFogSunDir = U.uSunDir; u.uFogSun = U.uFogSun; u.uAtm = U.uAtm; u.uFogTime = U.uTime; };
  T3.Material.prototype.onBeforeCompile = function (sh) { addAir(sh.uniforms); };
  const hook = (mat, key, fn) => { mat.onBeforeCompile = sh => { addAir(sh.uniforms); fn(sh); }; mat.customProgramCacheKey = () => 'dw-' + key; return mat; };

  window.DWArt = function (renderer, o) {
    const LOW = o.low, scene = o.scene, A = { U, C, BASE, NOISE, LOW, addAir, hook, day: { value: 1 } };

    /* ---------- Files: loaded only when a dream needs them ---------- */
    const TL = new T3.TextureLoader(), texs = {}, models = {}, jobs = new Map();
    const url = (kind, id) => (window.DW_WALK_URLS && window.DW_WALK_URLS[id]) || (id[0] === '~' ? BASE + '../models/' + id.slice(1) : BASE + kind + '/' + id);
    function job(key, start) { if (!jobs.has(key)) { const j = { done: false }; j.p = new Promise(res => start(() => { j.done = true; res(); })); jobs.set(key, j); } return jobs.get(key); }
    const grey = new T3.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); grey.encoding = T3.sRGBEncoding; grey.needsUpdate = true;
    const flat = new T3.DataTexture(new Uint8Array([128, 128, 220, 255]), 1, 1); flat.needsUpdate = true;
    function loadTex(file, srgb, wrap) {
      return job('t:' + file, done => TL.load(url('tex', file), t => {
        if (srgb) t.encoding = T3.sRGBEncoding; if (wrap !== false) t.wrapS = t.wrapT = T3.RepeatWrapping; t.anisotropy = LOW ? 4 : Math.min(8, renderer.capabilities.getMaxAnisotropy()); texs[file] = t; done();
      }, undefined, done));
    }
    const loadSet = id => { loadTex(id + '_a.webp', true); loadTex(id + '_n.webp', false); };
    A.setA = id => texs[id + '_a.webp'] || grey; A.setN = id => texs[id + '_n.webp'] || flat; A.texOf = f => texs[f];
    // GLB files are packed with small integers; turn them back into plain metres
    function plain(geo, m4) {
      const g = new T3.BufferGeometry(); if (geo.index) g.setIndex(geo.index.clone());
      for (const k of ['position', 'normal', 'uv', 'color']) { const a = geo.attributes[k]; if (!a) continue; const n = a.itemSize, f = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) { f[i * n] = a.getX(i); f[i * n + 1] = a.getY(i); if (n > 2) f[i * n + 2] = a.getZ(i); if (n > 3) f[i * n + 3] = a.getW(i); } g.setAttribute(k, new T3.BufferAttribute(f, n)); }
      g.applyMatrix4(m4); if (g.attributes.normal) g.normalizeNormals(); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
    }
    const boxed = (parts, bb) => ({ parts, box: bb, size: bb.getSize(new T3.Vector3()), mid: bb.getCenter(new T3.Vector3()) });
    // Some scans hold a row of different plants or stones in one file. Take them apart, so that each can stand on its own.
    const ROWS = /^(shrub_|dandelion|rock_moss|flower_|periwinkle|fern_|wine_bottles|tea_set)/;
    function sortOut(parts) {
      const lumps = [];
      parts.forEach((p, k) => { const ix = p.geo.index.array, pos = p.geo.attributes.position, up = new Int32Array(pos.count).map((_, i) => i), top = a => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
        const seen = new Map(); for (let i = 0; i < pos.count; i++) { const h = Math.round(pos.getX(i) * 2e3) + ',' + Math.round(pos.getY(i) * 2e3) + ',' + Math.round(pos.getZ(i) * 2e3); if (seen.has(h)) up[top(i)] = top(seen.get(h)); else seen.set(h, i); }
        for (let i = 0; i < ix.length; i += 3) { up[top(ix[i + 1])] = top(ix[i]); up[top(ix[i + 2])] = top(ix[i]); }
        const by = new Map(); for (let i = 0; i < ix.length; i += 3) { const r = top(ix[i]); let l = by.get(r); if (!l) by.set(r, l = { box: new T3.Box3(), tri: {} }); (l.tri[k] = l.tri[k] || []).push(ix[i], ix[i + 1], ix[i + 2]); for (let j = 0; j < 3; j++) l.box.expandByPoint(new T3.Vector3().fromBufferAttribute(pos, ix[i + j])); }
        lumps.push(...by.values()); });
      const all = []; lumps.sort((a, b) => b.box.getSize(new T3.Vector3()).length() - a.box.getSize(new T3.Vector3()).length());
      const near = (a, b) => a.min.x < b.max.x + .012 && b.min.x < a.max.x + .012 && a.min.z < b.max.z + .012 && b.min.z < a.max.z + .012, join = (a, l) => { a.box.union(l.box); for (const k in l.tri) { const t = a.tri[k] = a.tri[k] || [], q = l.tri[k]; for (let i = 0; i < q.length; i++) t.push(q[i]); } };
      lumps.forEach(l => { const c = l.box.getCenter(new T3.Vector3()), h = all.find(a => near(a.box, { min: c, max: c })) || all.find(a => near(a.box, l.box)); if (h) join(h, l); else all.push({ box: l.box.clone(), tri: Object.assign({}, l.tri) }); });
      return all.filter(a => a.box.getSize(new T3.Vector3()).length() > .05).slice(0, 8).map(a => boxed(Object.keys(a.tri).map(k => { const g = new T3.BufferGeometry(); for (const n in parts[k].geo.attributes) g.setAttribute(n, parts[k].geo.attributes[n]); g.setIndex(a.tri[k]); g.boundingBox = a.box.clone(); g.boundingSphere = a.box.getBoundingSphere(new T3.Sphere()); return { geo: g, mat: parts[k].mat, name: parts[k].name }; }), a.box));
    }
    function loadModel(id) {
      return job('m:' + id, done => { if (!T3.GLTFLoader) return done(); new T3.GLTFLoader().load(url('models', id + '.glb'), gl => {
        const parts = []; gl.scene.updateMatrixWorld(true);
        if (gl.animations && gl.scene.getObjectByProperty('isSkinnedMesh', true)) { models[id] = { skinned: gl.scene }; return done(); }
        gl.scene.traverse(x => { if (!x.isMesh) return; const m = x.material; m.envMapIntensity = .8; if (/^(namaqualand|mountainside|rock_moss)/.test(id)) m.color.multiplyScalar(/boulder_02/.test(id) ? 1 : 1.6); if (m.map) m.map.anisotropy = 4; m.shadowSide = T3.DoubleSide; parts.push({ geo: plain(x.geometry, x.matrixWorld), mat: m, name: m.name }); });
        if (parts.length) { const bb = new T3.Box3(); parts.forEach(p => bb.union(p.geo.boundingBox)); models[id] = Object.assign(boxed(parts, bb), { kinds: ROWS.test(id) ? sortOut(parts) : null }); }
        done(); }, undefined, done); });
    }
    A.has = id => !!models[id];
    A.model = id => models[id];
    A.need = (sets, mods, files) => { (sets || []).forEach(loadSet); (mods || []).forEach(loadModel); (files || []).forEach(f => loadTex(f[0], f[1], f[2])); };
    A.pending = () => { let n = 0; jobs.forEach(j => { if (!j.done) n++; }); return n; };
    A.progress = () => jobs.size ? 1 - A.pending() / jobs.size : 1;
    A.whenReady = ms => new Promise(res => { const t0 = Date.now(); (function wait() { if (!A.pending() || Date.now() - t0 > (ms || 20000)) res(); else setTimeout(wait, 40); })(); });
    /* A scanned model, standing on the ground, centred, front to +z. h = height in metres (kept as scanned when left out). */
    A.place = function (id, opt) {
      let m = models[id]; if (!m || !m.parts) return null; opt = opt || {}; if (m.kinds && m.kinds.length) m = m.kinds[opt.kind == null ? Math.floor(Math.random() * m.kinds.length) : opt.kind % m.kinds.length];
      const g = new T3.Group(), s = opt.h ? opt.h / m.size.y : opt.s || 1, inner = new T3.Group();
      m.parts.forEach(p => { let mat = p.mat; if (opt.mat) mat = opt.mat(mat) || mat; const x = new T3.Mesh(p.geo, mat); x.userData.shared = 1; x.castShadow = x.receiveShadow = true; inner.add(x); });
      inner.scale.setScalar(s); inner.position.set(-m.mid.x * s, -m.box.min.y * s, -m.mid.z * s); if (opt.hang) inner.position.y = -m.box.max.y * s;
      const turn = new T3.Group(); turn.rotation.y = opt.ry || 0; turn.add(inner); g.add(turn); g.userData.size = m.size.clone().multiplyScalar(s); return g;
    };
    /* Many copies of one model in one draw. list: {x, y, z, s, ry, rx, rz, sy} */
    A.scatter = function (g, id, list, opt) {
      const m = opt && opt.m || models[id]; if (!m || !m.parts || !list.length) return; opt = opt || {};
      if (m.kinds && m.kinds.length > 1 && !opt.m) { const n = m.kinds.length; m.kinds.forEach((k, i) => A.scatter(g, id, list.filter((t, j) => j % n === i), Object.assign({}, opt, { m: k }))); return; }
      const m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(), v = new T3.Vector3(), sc = new T3.Vector3(), off = new T3.Matrix4().makeTranslation(-m.mid.x, -m.box.min.y, -m.mid.z);
      (opt.part ? m.parts.filter(opt.part) : m.parts).forEach(p => { const im = new T3.InstancedMesh(p.geo, opt.mat ? opt.mat(p.mat) : p.mat, list.length);
        list.forEach((t, i) => { e.set(t.rx || 0, t.ry || 0, t.rz || 0, 'YXZ'); q.setFromEuler(e); m4.compose(v.set(t.x, t.y || 0, t.z), q, sc.set(t.s, t.s * (t.sy || 1), t.s)).multiply(off); im.setMatrixAt(i, m4); });
        im.frustumCulled = false; im.castShadow = opt.shadow !== false; im.receiveShadow = true; im.userData.shared = 1; g.add(im); });
    };

    /* ---------- Materials from photo textures, laid out in metres (no UV work on the shapes) ---------- */
    // The texture pair: _a = colour, _n = (normal x, normal y, roughness).
    const TRI_V = 'varying vec3 vDwP,vDwN;', stdCache = {};
    A.surf = function (id, opt) {
      opt = Object.assign({ m: 2, rough: 1, bump: 1, metal: 0, color: '#ffffff', turn: 0, env: 1 }, opt || {});
      if (opt.dye == null) opt.dye = id === 'fabric' || id === 'velvet' ? 1 : 0; // dye: keep the pattern of the photo, take the colour from `color`
      const key = id + JSON.stringify(opt); if (stdCache[key]) return stdCache[key];
      const mat = new T3.MeshStandardMaterial({ color: opt.color.isColor ? opt.color : C(opt.color), roughness: opt.rough, metalness: opt.metal, envMapIntensity: opt.env, side: opt.side || T3.FrontSide });
      const un = { uA: { value: A.setA(id) }, uN: { value: A.setN(id) }, uTile: { value: new T3.Vector3(1 / opt.m, opt.bump, opt.turn) }, uDirt: { value: opt.dirt || 0 }, uWet: U.uWet, uSoak: { value: opt.soak ? 1 : 0 }, uDye: { value: opt.dye }, uSnow: U.uSnow };
      hook(mat, 'surf' + (opt.local ? 'L' : ''), sh => {
        Object.assign(sh.uniforms, un);
        sh.vertexShader = TRI_V + '\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
          vec4 dwp=vec4(transformed,1.);vec3 dwnn=objectNormal;
          #ifdef USE_INSTANCING
          dwp=instanceMatrix*dwp;dwnn=mat3(instanceMatrix)*dwnn;
          #endif
          ${opt.local ? 'vDwP=dwp.xyz;' : 'vDwP=(modelMatrix*dwp).xyz;'}vDwN=${opt.local ? 'dwnn' : 'mat3(modelMatrix)*dwnn'};`);
        sh.fragmentShader = `${TRI_V}uniform sampler2D uA,uN;uniform vec3 uTile;uniform float uDirt,uWet,uSoak,uDye,uSnow;vec4 dwNS;vec3 dwT,dwB;
          #ifndef DW_NOISE
          #define DW_NOISE
          ${NOISE}
          #endif\n` + sh.fragmentShader
          .replace('#include <map_fragment>', `
          vec3 an=abs(vDwN);vec2 duv;
          if(an.y>an.x&&an.y>an.z){duv=vec2(vDwP.x,-vDwP.z);dwT=vec3(1.,0.,0.);dwB=vec3(0.,0.,-1.);if(uTile.z>.5){duv=vec2(-duv.y,duv.x);dwT=vec3(0.,0.,1.);dwB=vec3(1.,0.,0.);}}
          else if(an.x>an.z){float sg=sign(vDwN.x);duv=vec2(-vDwP.z*sg,vDwP.y);dwT=vec3(0.,0.,-sg);dwB=vec3(0.,1.,0.);}
          else{float sg=sign(vDwN.z);duv=vec2(vDwP.x*sg,vDwP.y);dwT=vec3(sg,0.,0.);dwB=vec3(0.,1.,0.);}
          duv*=uTile.x;dwNS=texture2D(uN,duv);vec4 tA=texture2D(uA,duv);if(uDye>0.){float av=dot(texture2D(uA,duv,14.).rgb,vec3(.3,.55,.15));tA.rgb=mix(tA.rgb,vec3(clamp(dot(tA.rgb,vec3(.3,.55,.15))/max(av,.01),.3,1.6)),uDye);}diffuseColor.rgb*=tA.rgb;
          float grime=dwf(vDwP.xz*.35+vDwP.y*.5);diffuseColor.rgb*=mix(1.,.55+.7*grime,uDirt);
          float puddle=uWet*uSoak*smoothstep(.42,.62,dwf(vDwP.xz*.45))*step(.7,vDwN.y);diffuseColor.rgb*=1.-.45*uWet*uSoak;
          float sno=0.;if(uSnow>0.){sno=uSnow*smoothstep(.42,.80,normalize(vDwN).y)*smoothstep(.22,.46,dwf(vDwP.xz*.55)*.7+dwf(vDwP.xz*3.1)*.3);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.83,.92),sno);}`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(clamp(roughness*dwNS.b,.04,1.),.92,sno);roughnessFactor=mix(roughnessFactor,roughnessFactor*.55,uWet*uSoak);roughnessFactor=mix(roughnessFactor,.05,puddle);')
          .replace('#include <normal_fragment_maps>', 'vec2 nx=(dwNS.xy*2.-1.)*uTile.y*(1.-puddle*.92);normal=normalize((viewMatrix*vec4(normalize(normalize(vDwN)*faceDirection+dwT*nx.x+dwB*nx.y),0.)).xyz);');
      });
      if (opt.keep !== false) stdCache[key] = mat; mat.userData.shared = 1; return mat;
    };
    // plain painted or plastic things
    A.plain = (color, op) => { const m = new T3.MeshStandardMaterial(Object.assign({ color: color.isColor ? color : C(color), roughness: .8, envMapIntensity: .8 }, op || {})); return m; };

    /* ---------- Sky ---------- */
    // a small noise picture: 3D noise from one lookup (green holds red moved by 37, 239)
    const NT = (() => { const S = 256, d = new Uint8Array(S * S * 4); let r = 7; const rn = () => (r = (r * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < S * S; i++) { d[i * 4] = rn() * 256; d[i * 4 + 2] = rn() * 256; d[i * 4 + 3] = 255; }
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) d[(((y + 239) % S) * S + (x + 37) % S) * 4 + 1] = d[(y * S + x) * 4];
      const t = new T3.DataTexture(d, S, S); t.wrapS = t.wrapT = T3.RepeatWrapping; t.minFilter = t.magFilter = T3.LinearFilter; t.needsUpdate = true; return t; })();
    const K = { zen: { value: new T3.Color() }, hor: { value: new T3.Color() }, gnd: { value: new T3.Color() }, haze: { value: new T3.Color() }, glow: { value: new T3.Color() }, sunDir: U.uSunDir, sunCol: { value: new T3.Color() },
      cov: { value: .4 }, cLit: { value: new T3.Color() }, cAmb: { value: new T3.Color() }, night: { value: 0 }, stars: { value: 0 }, disc: { value: 1 }, hazeK: { value: 9 }, time: U.uTime, px: { value: .002 }, seed: { value: 0 }, tN: { value: NT }, pano: { value: null }, env: { value: 0 }, spin: { value: 0 }, blood: { value: 0 } };
    const SKYFN = `uniform sampler2D tN;
      float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);vec2 uv=i.xy+vec2(37.,239.)*i.z+f.xy;vec2 r=texture2D(tN,(uv+.5)/256.).yx;return mix(r.x,r.y,f.z);}
      float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return texture2D(tN,(i+f+.5)/256.).b;}`;
    const PW = LOW ? 1024 : 2048, PH = LOW ? 256 : 512, panoOpt = { type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, wrapS: T3.RepeatWrapping, depthBuffer: false };
    const pano = [new T3.WebGLRenderTarget(PW, PH, panoOpt), new T3.WebGLRenderTarget(PW, PH, panoOpt)]; let front = 0;
    const cloudM = new T3.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tN: K.tN, cov: K.cov, sunDir: { value: new T3.Vector3() }, cLit: { value: new T3.Color() }, cAmb: { value: new T3.Color() }, hor: { value: new T3.Color() }, seed: K.seed },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 vUv;uniform float cov,seed;uniform vec3 sunDir,cLit,cAmb,hor;${SKYFN}
        const float H0=1.1,H1=2.3;
        float dens(vec3 p,bool fine){float h=(p.y-H0)/(H1-H0);if(h<0.||h>1.)return 0.;vec2 q=p.xz*.40+seed;
          float b=n2(q)*.52+n2(q*2.13+3.3)*.26+n2(q*4.37+9.1)*.14+n2(q*8.9)*.08;float c=smoothstep(1.-cov,1.-cov+.30,b);if(c<=.14)return 0.;c=(c-.14)/.86;
          float d=c*smoothstep(0.,.10,h)*(1.-smoothstep(.25,1.,h/(.30+.75*c)));
          if(fine&&d>0.){float e=n3(p*vec3(4.6,6.,4.6))*.55+n3(p*vec3(10.7,13.,10.7))*.29+n3(p*24.)*.16;d-=(1.-d*.6)*e*.62;}
          return clamp(d*2.2,0.,1.);}
        void main(){float a=(vUv.x-.5)*6.28318;float y=max(vUv.y*vUv.y,.002);float r=sqrt(1.-y*y);vec3 d=vec3(sin(a)*r,y,cos(a)*r);
          float t0=H0/max(y,.045),t1=H1/max(y,.045);t1=min(t1,t0+7.);const int N=${LOW ? 22 : 30};float ds=(t1-t0)/float(N);
          float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);float T=1.;vec3 L=vec3(0.);
          float cs=dot(d,sunDir);float ph=mix(.75,1.9,pow(max(cs,0.),6.))+pow(max(cs,0.),40.)*1.6;
          for(int i=0;i<N;i++){vec3 p=d*(t0+ds*(float(i)+j));p.y=min(p.y,H1);float de=dens(p,true);if(de<.004)continue;
            float od=0.;float st=.07;vec3 q=p;for(int k=0;k<4;k++){q+=sunDir*st;od+=dens(q,false)*st;st*=1.8;}
            float h=(p.y-H0)/(H1-H0);float li=exp(-od*7.)*.85+exp(-od*1.6)*.22;float pw=1.-exp(-de*9.);
            vec3 c=cLit*li*ph*mix(.55,1.,pw)+cAmb*(.45+.75*h);float ex=exp(-de*ds*9.);L+=T*(1.-ex)*c;T*=ex;if(T<.01)break;}
          float al=1.-T;float hz=exp(-t0*.055);L=mix(hor*al,L,hz);
          float f=smoothstep(.03,.12,y);gl_FragColor=vec4(L*f,al*f);}` });
    const qScene = new T3.Scene(), qCam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new T3.Mesh(new T3.PlaneGeometry(2, 2), cloudM); quad.frustumCulled = false; qScene.add(quad);
    let bake = null, bakedKey = '';
    const STRIPS = 32;
    function bakeStrip(rt, i, n) { const x0 = Math.floor(PW * i / n), x1 = Math.floor(PW * (i + 1) / n), ac = renderer.autoClear; rt.scissorTest = true; rt.scissor.set(x0, 0, x1 - x0, PH); renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(qScene, qCam); renderer.setRenderTarget(null); renderer.autoClear = ac; rt.scissorTest = false; }
    A.sky = K;
    // call every frame; now = true paints the whole sky at once (used behind the loading veil)
    A.bakeSky = function (now) {
      const c = K, key = [c.cov.value.toFixed(2), c.cLit.value.getHexString(), c.cAmb.value.getHexString(), U.uSunDir.value.y.toFixed(2), U.uSunDir.value.x.toFixed(1), c.seed.value].join();
      if (!bake && key !== bakedKey) { bakedKey = key; const u = cloudM.uniforms; u.sunDir.value.copy(U.uSunDir.value); u.cLit.value.copy(c.cLit.value); u.cAmb.value.copy(c.cAmb.value); u.hor.value.copy(c.hor.value); bake = { i: 0, rt: pano[1 - front] }; }
      if (!bake) return false;
      do { bakeStrip(bake.rt, bake.i++, STRIPS); } while (now && bake.i < STRIPS);
      if (bake.i >= STRIPS) { front = 1 - front; K.pano.value = pano[front].texture; bake = null; return true; }
      return false;
    };
    const domeM = new T3.ShaderMaterial({ side: T3.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: K,
      vertexShader: 'varying vec3 p;void main(){p=position;vec4 q=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=q.xyww;}',
      fragmentShader: `varying vec3 p;uniform vec3 zen,hor,gnd,haze,glow,sunDir,sunCol;uniform float night,stars,disc,hazeK,time,px,env,spin,blood;uniform sampler2D pano;${SKYFN}
        vec3 h3(vec3 q){q=fract(q*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yxx)*q.zyx);}
        vec3 star(vec3 d,float n,float amt,float br){vec3 q=d*n,c=floor(q);vec3 h=h3(c+n);if(h.x>amt)return vec3(0.);vec3 s=normalize(c+.25+.5*h3(c+17.));float a=length(d-s)/px;
          float m=pow(h.y,14.)*3.4+pow(h.y,3.)*.22+.03;float tw=.75+.25*sin(time*(1.+h.z*3.)+h.y*40.);vec3 col=mix(vec3(.62,.76,1.),vec3(1.,.84,.66),h.z*h.z);return col*m*br*tw*exp(-a*a*(1.05-.55*pow(h.y,10.)));}
        void main(){vec3 d=normalize(p);float y=d.y,yp=max(y,0.);
          vec3 c=mix(hor,zen,pow(1.-pow(1.-yp,3.2),.85));
          float s=max(dot(d,sunDir),0.);
          c+=glow*(pow(s,5.)*.16+pow(s,28.)*.30+pow(s,220.)*.55);
          float al=0.;vec4 cl=vec4(0.);if(y>.001){cl=texture2D(pano,vec2(atan(d.x,d.z)/6.28318+.5+spin,sqrt(y)));al=cl.a;}
          if(env<.5){
            if(stars>.01&&y>0.){vec3 st=star(d,30.,.10,1.5)+star(d,64.,.10,.8)+star(d,120.,.10,.5);
              float b=dot(d,normalize(vec3(.62,.38,.69)));float band=exp(-b*b*16.);float mw=n3(d*3.2+4.)*.55+n3(d*8.1)*.3+n3(d*19.)*.15;float lane=smoothstep(.40,.66,n3(d*5.3+9.)*.6+n3(d*12.)*.4)*exp(-b*b*70.);
              st+=star(d,200.,.42*band,.34)*band;c+=(st+band*pow(mw,2.4)*mix(vec3(.10,.13,.26),vec3(.30,.20,.26),mw)*1.1*(1.-lane*.8))*stars*smoothstep(0.,.22,y);}
            vec3 R=normalize(cross(vec3(0.,1.,0.),sunDir)),Up=cross(sunDir,R);
            if(night>.5){float rad=.040;vec2 m=vec2(dot(d,R),dot(d,Up))/rad;float r=length(m);
              if(r<1.15&&s>.5){float e=1.-smoothstep(1.-px/rad*1.4,1.,r);vec3 n=vec3(m,sqrt(max(0.,1.-r*r)));
                float mar=smoothstep(.42,.66,n3(n*1.7+vec3(5.,2.,8.))*.65+n3(n*4.2+3.)*.35);float cr=n3(n*9.)*.5+n3(n*21.)*.3+n3(n*43.)*.2;
                float lit=smoothstep(-.12,.5,dot(n,normalize(vec3(-.45,.32,.84))));vec3 mc=mix(vec3(1.,.97,.90),vec3(.56,.58,.64),mar*.75)*(.50+.62*cr);mc=mix(mc,mc*vec3(1.5,.28,.16),blood);
                c=mix(c,mc*(1.02*lit+.03)*disc,e*step(.001,disc));}
              c+=glow*(exp(-r*1.15)*.40+exp(-r*.30)*.15);}
            else c+=sunCol*disc*smoothstep(.99978,.99990,s)*60.;
          }
          c=c*(1.-al)+cl.rgb;
          vec3 hz=mix(haze,glow*.5+haze*.6,pow(s,6.)*.8);c=mix(c,hz,exp(-yp*hazeK)*.92);
          if(y<0.)c=mix(hz,gnd,env>.5?smoothstep(0.,-.12,y):smoothstep(-.02,-.35,y)*.6);
          gl_FragColor=vec4(c,1.);}` });
    const dome = new T3.Mesh(new T3.SphereGeometry(1000, 64, 32), domeM); dome.frustumCulled = false; dome.renderOrder = 5; dome.userData.noCast = 1; scene.add(dome); A.dome = dome;
    // reflections come from the sky, or from the room around you
    const pmrem = new T3.PMREMGenerator(renderer), envScene = new T3.Scene(); envScene.add(new T3.Mesh(new T3.SphereGeometry(10, 32, 16), domeM));
    let envRT = null; const setEnv = rt => { const old = envRT; envRT = rt; scene.environment = rt.texture; if (old) old.dispose(); };
    A.envFromSky = () => { K.env.value = 1; const rt = pmrem.fromScene(envScene, 0, .1, 100); K.env.value = 0; setEnv(rt); };
    const cubeRT = new T3.WebGLCubeRenderTarget(LOW ? 64 : 128, { type: T3.HalfFloatType, generateMipmaps: false }), cubeCam = new T3.CubeCamera(.1, 60, cubeRT);
    A.envFromRoom = p => { cubeCam.position.copy(p); const e = scene.environment; scene.environment = null; cubeCam.update(renderer, scene); scene.environment = e; setEnv(pmrem.fromCubemap(cubeRT.texture)); };

    /* ---------- Land ---------- */
    let perm = null; const seedLand = s => { let r = (s * 7919 + 13) % 2147483647 || 1; perm = new Float32Array(65536); for (let i = 0; i < 65536; i++) { r = (r * 16807) % 2147483647; perm[i] = r / 2147483647; } }; seedLand(3); A.seedLand = seedLand;
    const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z); let f = x - i, g = z - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = perm[(i & 255) + ((j & 255) << 8)], b = perm[((i + 1) & 255) + ((j & 255) << 8)], c = perm[(i & 255) + (((j + 1) & 255) << 8)], d = perm[((i + 1) & 255) + (((j + 1) & 255) << 8)]; return a + (b - a) * f + (c - a + (a - b - c + d) * f) * g; };
    const fbm = (x, z, n) => { let v = 0, a = .5, s = 0; for (let i = 0; i < n; i++) { v += a * vn(x, z); s += a; a *= .5; x = x * 2.03 + 17.1; z = z * 2.03 + 5.3; } return v / s; };
    const ridge = (x, z, n) => { let v = 0, a = .5, s = 0, w = 1; for (let i = 0; i < n; i++) { let r = 1 - Math.abs(vn(x, z) * 2 - 1); r = r * r * w; w = clamp(r * 1.6, 0, 1); v += a * r; s += a; a *= .5; x = x * 2.07 + 31.7; z = z * 2.07 + 11.9; } return v / s; };
    A.vn = vn; A.fbm = fbm;
    /* Height of the land. o: flat (half width of level ground), amp (hills), rise (valley sides), bump, channel [x0, x1] (river bed), shore (beach: where the sea starts), edge (cliff: where the ground ends) */
    A.land = function (len, o) {
      o = Object.assign({ flat: 2.4, soft: 9, amp: 2.6, rise: 3, bump: .22, seed: Math.floor(Math.random() * 900) + 1 }, o || {}); const sx = o.seed * 3.7, sz = o.seed * 1.9, water = o.water == null ? -.35 : o.water;
      const chan = z => { const far = Math.max(0, z - 25, -len - 25 - z); return Math.sin(z * .018 + o.seed) * Math.min(26, far * .35); };
      function h(x, z) {
        const ax = Math.abs(x), k = smooth(o.flat, o.flat + o.soft, ax);
        let y = k * ((fbm(x * .035 + sx, z * .035 + sz, 3) - .5) * 2 * o.amp + (fbm(x * .21 + sz, z * .21, 2) - .5) * o.bump * 2 + o.rise * Math.pow(Math.max(0, ax - o.flat) / 42, 1.5));
        if (o.dune) { const w = x * .8 + z * .45 + fbm(x * .03, z * .03, 2) * 22; let f = (w * .045) % 1; if (f < 0) f++; const s = f < .72 ? smooth(0, .72, f) : 1 - smooth(.72, 1, f); y += k * s * o.dune * (.35 + fbm(x * .02 + 9, z * .02, 2)); }
        if (o.channel) { y = Math.max(y, water + .34 + .25 * k); const c = chan(z), a = o.channel[0] + c, b = o.channel[1] + c, n = (fbm(z * .16 + sx, x * .05, 2) - .5) * 1.1, d = Math.min(x - a + n, b - x + n); const w = smooth(-1.6, 1.5, d); if (w > 0) y = lerp(y, water - .35 - Math.min(1.5, Math.max(0, d) * .5), w); }
        if (o.shore != null) { const d = -z - o.shore + (fbm(x * .05 + sx, 1, 2) - .5) * 3; y = lerp(y, y * .25, smooth(-26, 0, d)); y -= Math.max(0, d + 6) * .07 + Math.max(0, d - 12) * .05; }
        if (o.edge != null) { const d = -z - o.edge + (fbm(x * .22 + sx, 2, 3) - .5) * 4.5 * smooth(0, 2.5, ax); y = lerp(y, -150, smooth(-.15, 6, d)); }
        return y;
      }
      h.o = o; h.len = len; h.water = water; return h;
    };
    // grid lines: close together near the path, further apart towards the horizon
    function lines(a, b, step, far, grow) { const v = []; for (let p = a; p <= b; p += step) v.push(p); let s = step, p = v[v.length - 1]; while (p < far[1]) { s *= grow; p += s; v.push(p); } s = step; p = v[0]; while (p > far[0]) { s *= grow; p -= s; v.unshift(p); } return v; }
    function gridGeo(xs, zs, h) {
      const nx = xs.length, nz = zs.length, pos = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3), idx = new Uint32Array((nx - 1) * (nz - 1) * 6); let o3 = 0, k = 0;
      const Y = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) Y[j * nx + i] = h(xs[i], zs[j]);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1); pos[o3] = xs[i]; pos[o3 + 1] = Y[j * nx + i]; pos[o3 + 2] = zs[j];
        const dx = (Y[j * nx + i1] - Y[j * nx + i0]) / (xs[i1] - xs[i0]), dz = (Y[j1 * nx + i] - Y[j0 * nx + i]) / (zs[j1] - zs[j0]), l = 1 / Math.hypot(dx, 1, dz); nor[o3] = -dx * l; nor[o3 + 1] = l; nor[o3 + 2] = -dz * l; o3 += 3; }
      for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('normal', new T3.BufferAttribute(nor, 3)); g.setIndex(new T3.BufferAttribute(idx, 1)); return g;
    }
    // height, grass density, path and dryness around the walk, as a small picture for the plants and the water
    function landMap(h, len, o) {
      const S = LOW ? 256 : 384, W = 190, x0 = -W / 2, z0 = -len / 2 - W / 2, d = new Uint16Array(S * S * 4), hf = T3.DataUtils.toHalfFloat, dens = o.dens || (() => 1), pw = o.pathW == null ? 1 : o.pathW;
      const Y = new Float32Array(S * S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) Y[j * S + i] = h(x0 + (i + .5) / S * W, z0 + (j + .5) / S * W);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = x0 + (i + .5) / S * W, z = z0 + (j + .5) / S * W, k = (j * S + i) * 4, y = Y[j * S + i], sl = Math.abs(Y[j * S + Math.min(S - 1, i + 1)] - y) + Math.abs(Y[Math.min(S - 1, j + 1) * S + i] - y);
        let g = dens(x, z, y) * (1 - smooth(.35, .7, sl / (W / S) * .5)); if (h.o.channel || h.o.shore != null) g *= smooth(h.water + .02, h.water + .3, y);
        d[k] = hf(clamp(y, -200, 200)); d[k + 1] = hf(clamp(g, 0, 1)); d[k + 2] = hf(pw > 0 ? 1 - smooth(pw - .1, pw + .55, Math.abs(x)) : 0); d[k + 3] = hf(fbm(x * .045 + 40, z * .045, 3)); }
      const t = new T3.DataTexture(d, S, S, T3.RGBAFormat, T3.HalfFloatType); t.minFilter = t.magFilter = T3.LinearFilter; t.needsUpdate = true;
      return { tex: t, rect: new T3.Vector4(x0, z0, 1 / W, 1 / W) };
    }
    const colorPair = a => a.map(c => (c.isColor ? c : C(c)));
    /* The ground: base + path + rock photo textures, mixed by a noisy edge, tinted like the grass that grows on it.
       o: base, path, rock (texture sets), pathW (half width, 0 = none), tint [a, b], tintK, m (metres per tile) */
    A.ground = function (g, len, h, o) {
      o = Object.assign({ base: 'grass', path: 'path', rock: 'rock', pathW: 1, tint: ['#ffffff', '#ffffff'], tintK: .5, m: [2.4, 2.2, 5], bump: 1, pathCol: '#ffffff', baseCol: '#ffffff', rockCol: '#ffffff', far: 260, step: .9 }, o || {});
      const xs = lines(-15, 15, o.step, [-o.far, o.far], 1.14), zs = lines(-len - 30, 24, o.step * 1.25, [-len - o.far, o.far], 1.14), geo = gridGeo(xs, zs, h), map = landMap(h, len, o), tn = colorPair(o.tint);
      const mat = new T3.MeshStandardMaterial({ roughness: 1, envMapIntensity: .9 }), un = { a0: { value: A.setA(o.base) }, n0: { value: A.setN(o.base) }, a1: { value: A.setA(o.path) }, n1: { value: A.setN(o.path) }, a2: { value: A.setA(o.rock) }, n2t: { value: A.setN(o.rock) },
        uM: { value: new T3.Vector3(1 / o.m[0], 1 / o.m[1], 1 / o.m[2]) }, uPW: { value: o.pathW }, uTA: { value: tn[0] }, uTB: { value: tn[1] }, uTK: { value: o.tintK }, uBump: { value: o.bump }, uPC: { value: C(o.pathCol) }, uBC: { value: C(o.baseCol) }, uRC: { value: C(o.rockCol) }, uWet: U.uWet, uSnow: U.uSnow, uHT: { value: map.tex }, uHR: { value: map.rect }, uGrass: { value: o.under == null ? .46 : o.under }, uShore: { value: h.o.channel || h.o.shore != null ? h.water : -999 }, uZ: { value: 0 } };
      hook(mat, 'land', sh => {
        Object.assign(sh.uniforms, un);
        sh.vertexShader = 'varying vec3 vDwP,vDwN;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvDwP=transformed;vDwN=objectNormal;');
        sh.fragmentShader = `varying vec3 vDwP,vDwN;uniform sampler2D a0,n0,a1,n1,a2,n2t;uniform vec3 uM,uTA,uTB,uPC,uBC,uRC;uniform sampler2D uHT;uniform vec4 uHR;uniform float uPW,uTK,uBump,uWet,uSnow,uShore,uGrass;vec3 dwN;float dwR;
          #ifndef DW_NOISE
          #define DW_NOISE
          ${NOISE}
          #endif\n` + sh.fragmentShader
          .replace('#include <map_fragment>', `
          vec2 q=vDwP.xz;float dist=length(vViewPosition);float nf=1.-smoothstep(12.,60.,dist);vec3 gn=normalize(vDwN);
          float big=dwf(q*.055+3.),mid=dwf(q*.31+11.),fine=dwf(q*1.7);
          vec3 c0=mix(texture2D(a0,q*uM.x).rgb,texture2D(a0,q.yx*uM.x*.17+.37).rgb,.25+.45*smoothstep(8.,50.,dist))*uBC;float l0=dot(c0,vec3(.3,.6,.1));
          c0=mix(c0,mix(uTA,uTB,smoothstep(.3,.7,big*.6+mid*.4))*(.35+l0*2.6),uTK)*(.78+.44*mid);
          vec2 hu=(q-uHR.xy)*uHR.zw;vec4 hm=texture2D(uHT,hu);float gd=hm.g*(1.-hm.b)*step(0.,min(min(hu.x,hu.y),min(1.-hu.x,1.-hu.y)));c0*=mix(1.,mix(uGrass,.80,smoothstep(22.,75.,dist)),gd);vec4 m0=texture2D(n0,q*uM.x);vec3 nrm=vec3((m0.x*2.-1.),0.,-(m0.y*2.-1.))*nf;dwR=mix(max(m0.b,.62),1.,gd);
          if(uPW>0.){float e=abs(q.x+(dwn(vec2(q.y*.35,2.))-.5)*.5)+(fine-.5)*.75+(mid-.5)*.5;float pm=1.-smoothstep(uPW-.25,uPW+.35,e);
            if(pm>.003){vec3 c1=texture2D(a1,q*uM.y).rgb*uPC*(.8+.4*mid);vec4 m1=texture2D(n1,q*uM.y);float l1=dot(c1,vec3(.333));pm=smoothstep(.18,.82,pm+(l1-l0)*.8);
              c1*=mix(.72,1.,smoothstep(0.,.5,1.-e/uPW*.6));c0=mix(c0,c1,pm);nrm=mix(nrm,vec3((m1.x*2.-1.),0.,-(m1.y*2.-1.))*nf*1.2,pm);dwR=mix(dwR,m1.b,pm);}}
          float rk=smoothstep(.16,.38,1.-gn.y+(mid-.5)*.16);
          if(rk>.003){vec3 an=abs(gn);vec2 ru=an.y>.62?q:(an.x>an.z?vec2(q.y,vDwP.y):vec2(q.x,vDwP.y));vec3 c2=mix(texture2D(a2,ru*uM.z).rgb,texture2D(a2,ru.yx*uM.z*.23).rgb,.4)*uRC;vec4 m2=texture2D(n2t,ru*uM.z);c0=mix(c0,c2*(.8+.4*mid),rk);nrm=mix(nrm,vec3((m2.x*2.-1.),(m2.y*2.-1.)*(1.-an.y),-(m2.y*2.-1.)*an.y)*1.4,rk);dwR=mix(dwR,m2.b,rk);}
          float damp=1.-smoothstep(uShore-.05,uShore+.32+mid*.2,vDwP.y);c0*=1.-damp*.5;dwR=mix(dwR,.28,damp*.8);
          float sn=uSnow*smoothstep(.55,.8,gn.y+(mid-.5)*.2);c0=mix(c0,vec3(.82,.87,.95),sn);
          float pud=uWet*smoothstep(.52,.66,mid*.6+big*.4)*smoothstep(.93,.99,gn.y);c0*=1.-uWet*.42;dwR=mix(dwR*(1.-uWet*.45),.06,pud);
          dwN=normalize(gn+nrm*uBump*(1.-pud*.95));diffuseColor.rgb*=c0;`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(dwR,.05,1.);')
          .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(dwN,0.)).xyz);');
      });
      const m = new T3.Mesh(geo, mat); m.receiveShadow = true; m.userData.gnd = 1; m.userData.noCast = 1; m.frustumCulled = false; g.add(m);
      const L = { mesh: m, h, map, len, tint: tn, o }; g.userData.hAt = h; g.userData.land = L; return L;
    };
    /* Mountains on the horizon: a wide ring around the walk. o: r0, r1, high, set, snow (height where snow starts), col */
    A.mountains = function (g, len, o) {
      o = Object.assign({ r0: 210, r1: 950, high: 170, set: 'rock', snow: 1e4, col: '#ffffff', low: '#5c7048', gap: 0, seed: Math.random() * 99 }, o || {});
      const na = LOW ? 150 : 260, nr = LOW ? 26 : 44, pos = [], idx = [], cz = -len / 2, wood = C(o.low);
      for (let j = 0; j <= nr; j++) { const t = j / nr, r = o.r0 * Math.pow(o.r1 / o.r0, t); for (let i = 0; i <= na; i++) { const a = i / na * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r, u = Math.sin(a) * 3, w = Math.cos(a) * 3;
        const lift = smooth(0, .55, t) * (.45 + .75 * vn(u * 1.3 + o.seed + 20, w * 1.3)), gap = o.gap ? 1 - o.gap * Math.pow(Math.max(0, -Math.cos(a)), 6) : 1; pos.push(x, -14 + lift * gap * o.high * (ridge(x * .0052 + o.seed, z * .0052, 5) * 1.15 + .12), z + cz); } }
      for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i, b = a + 1, c = a + na + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
      const geo = new T3.BufferGeometry(); geo.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const mat = new T3.MeshLambertMaterial(), un = { a2: { value: A.setA(o.set) }, n2t: { value: A.setN(o.set) }, uC: { value: C(o.col) }, uL: { value: wood }, uS: { value: o.snow } };
      hook(mat, 'mount', sh => { Object.assign(sh.uniforms, un); sh.vertexShader = 'varying vec3 vDwP,vDwN;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvDwP=transformed;vDwN=objectNormal;');
        sh.fragmentShader = `varying vec3 vDwP,vDwN;uniform sampler2D a2,n2t;uniform vec3 uC,uL;uniform float uS;
          #ifndef DW_NOISE
          #define DW_NOISE
          ${NOISE}
          #endif\n` + sh.fragmentShader.replace('#include <map_fragment>', `vec3 gn=normalize(vDwN),an=abs(gn);vec2 ru=an.x>an.z?vDwP.zy:vDwP.xy;vec3 c=mix(texture2D(a2,ru*.021).rgb,texture2D(a2,ru.yx*.0053).rgb,.5)*uC;float n=dwf(vDwP.xz*.02);
          float wd=smoothstep(.45,.8,gn.y+(n-.5)*.5)*(1.-smoothstep(40.,110.,vDwP.y+n*40.));c=mix(c,uL*(.6+.7*dwf(vDwP.xz*.16)),wd*.92);
          c*=.55+.9*dwf(ru*.045);float sn=smoothstep(uS-8.,uS+26.,vDwP.y+(n-.5)*50.)*smoothstep(.35,.62,gn.y+(n-.5)*.3);c=mix(c,vec3(.86,.9,.97),sn);diffuseColor.rgb*=c;`).replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
{vec3 g0=normalize(vDwN),aa=abs(g0);vec2 r2=aa.x>aa.z?vDwP.zy:vDwP.xy;vec2 nd=(texture2D(n2t,r2*.013).xy*2.-1.)*1.1+(texture2D(n2t,r2*.0037+.3).xy*2.-1.)*1.5;vec3 tn=aa.x>aa.z?vec3(0.,nd.y,nd.x):vec3(nd.x,nd.y,0.);normal=normalize((viewMatrix*vec4(normalize(g0+tn*.55),0.)).xyz);}`); });
      const m = new T3.Mesh(geo, mat); m.userData.noCast = 1; m.frustumCulled = false; g.add(m); return m;
    };

    /* ---------- Plants: light passes through thin leaves, wind moves in gusts over the field ---------- */
    const LEAF_LIGHT = T3.ShaderChunk.lights_lambert_pars_fragment.replace(/float dotNL[\s\S]*?directLight\.color;/, `float nl=dot(geometry.normal,directLight.direction);float dotNL=saturate((nl+.35)/1.35);
      float bk=pow(saturate(dot(-geometry.viewDir,directLight.direction)),4.)*1.5+.35*saturate(.4-nl);vec3 irradiance=(dotNL*vLeaf.x+bk*vLeaf.y)*directLight.color;`);
    const NOFLIP = 'vec3 normal=normalize(vNormal);vec3 geometryNormal=normal;';
    const GUST = `float gustAt(vec2 p){float a=dwn(p*.055-uTime*uWind.xy*.42);float b=dwn(p*.17-uTime*uWind.xy*.9+5.);return smoothstep(.38,.82,a*.75+b*.25);}`;
    function bladeGeo(seg) { const p = [], ix = []; for (let i = 0; i < seg; i++) { const t = i / seg; p.push(-1, t, 0, 1, t, 0); } p.push(0, 1, 0); for (let i = 0; i < seg - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } const a = (seg - 1) * 2; ix.push(a, a + 1, a + 2); const g = new T3.InstancedBufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g; }
    function strew(geo, n) { const a = new Float32Array(n * 4), G = .7548776662, H = .5698402910; for (let i = 0; i < n; i++) { a[i * 4] = (i * G + Math.random() * .35 / Math.sqrt(n)) % 1; a[i * 4 + 1] = (i * H + Math.random() * .35 / Math.sqrt(n)) % 1; a[i * 4 + 2] = Math.random(); a[i * 4 + 3] = Math.random(); } geo.setAttribute('aO', new T3.InstancedBufferAttribute(a, 4)); geo.instanceCount = n; }
    const followCam = (m, u) => { const v = new T3.Vector3(); m.onBeforeRender = (r, s, c) => { v.copy(c.position); m.worldToLocal(v); u.value.copy(v); }; m.frustumCulled = false; m.userData.noCast = 1; };
    let quality = 1; A.setQuality = q => { quality = q; scene.traverse(x => { if (x.userData.fullCount) x.geometry.instanceCount = Math.round(x.userData.fullCount * q); }); };
    /* Grass everywhere around the camera, in three rings: fine blades near, broader ones far.
       o: tall (metres), root / a / b / dry (colours), n (how much), dry (0..1), wild (0..1 uneven height) */
    A.grass = function (g, L, o) {
      o = Object.assign({ tall: .5, root: '#24350f', a: '#5d8a2c', b: '#9dbb4a', dryC: '#c2a55c', dry: .25, n: 1, wild: 1, w: 1 }, o || {});
      const k = (LOW ? .36 : 1) * o.n, rings = LOW ? [[13, 46000, 4, .0105, 4.6, -1, 0], [40, 76000, 3, .026, 13, 4, 7], [140, 56000, 2, .085, 46, 13, 22]] : [[13, 46000, 4, .0072, 4.6, -1, 0], [40, 80000, 3, .0185, 13, 4, 7], [140, 60000, 2, .062, 46, 13, 22]];
      rings.forEach(([patch, n, seg, w, f0, i0, i1], ri) => {
        const geo = bladeGeo(seg); strew(geo, Math.round(n * k)); const un = { uG: { value: new T3.Vector4(patch, w * o.w, o.tall, f0) }, uI: { value: new T3.Vector2(i0, i1) }, uHT: { value: L.map.tex }, uHR: { value: L.map.rect }, uCamL: { value: new T3.Vector3() }, uWind: U.uWind, uTime: U.uTime, gR: { value: C(o.root) }, gA: { value: C(o.a) }, gB: { value: C(o.b) }, gD: { value: C(o.dryC) }, uDry: { value: o.dry }, uWild: { value: o.wild }, uLeaf: U.uLeaf, uSnow: U.uSnow };
        const mat = new T3.MeshLambertMaterial({ side: T3.DoubleSide });
        hook(mat, 'grass', sh => { Object.assign(sh.uniforms, un);
          sh.vertexShader = `attribute vec4 aO;uniform vec4 uG,uHR;uniform vec2 uI;uniform sampler2D uHT;uniform vec3 uCamL,uWind;uniform float uTime,uWild;varying vec4 vG;varying vec2 vLeaf;${NOISE}${GUST}\n` + sh.vertexShader.replace('#include <beginnormal_vertex>', `
            vec2 cam=uCamL.xz;vec2 P=mod(aO.xy*uG.x-cam,uG.x)+cam-uG.x*.5;vec4 H=texture2D(uHT,(P-uHR.xy)*uHR.zw);float dist=distance(P,cam);
            float fade=1.-smoothstep(uG.w,uG.x*.49,dist);float inr=uI.x<0.?1.:smoothstep(uI.x,uI.y,dist);
            float cl=dwn(P*.42)*.6+dwn(P*1.45+3.)*.4,wide=dwn(P*.075+8.);float keep=step(aO.z*.98+.01,H.g*fade*inr*(1.-H.b));
            float tall=uG.z*mix(1.,(.35+1.15*cl)*(.6+.9*wide),uWild)*(.65+.7*aO.w)*(.45+.55*H.g)*(1.-.72*H.b)*keep;
            float ang=aO.w*43.;vec2 dir=vec2(cos(ang),sin(ang));vec2 tc=normalize(cam-P+1e-4);dir=normalize(mix(dir,vec2(-tc.y,tc.x)*sign(dot(dir,vec2(-tc.y,tc.x))+1e-4),.45));
            float t=position.y,sd=position.x;float gust=gustAt(P);float fl=sin(uTime*(2.2+aO.z*1.7)+P.x*1.3+P.y*.9+aO.w*6.28);
            vec2 ld=vec2(-dir.y,dir.x)*(aO.z>.5?1.:-1.)*.55+uWind.xy*(.25+gust*1.3);ld/=max(length(ld),.01);
            float lean=(.34+.80*aO.z*aO.z)+uWind.z*(gust*1.5+fl*.22);float bd=lean*t*t;
            float wd=uG.y*(1.-pow(t,1.7)*.96)*(.75+.6*aO.z)*max(1.,dist*.028);
            vec3 blade=vec3(P.x,H.r-.03,P.y)+vec3(ld.x*bd,t*(1.-.3*lean*t),ld.y*bd)*tall+vec3(dir.x,0.,dir.y)*sd*wd*keep;
            vec3 tg=normalize(vec3(ld.x*2.*lean*t,1.,ld.y*2.*lean*t));vec3 bn=cross(vec3(dir.x,0.,dir.y),tg);bn*=sign(dot(bn,vec3(tc.x,.25,tc.y))+1e-4);
            vec3 objectNormal=normalize(vec3(0.,1.,0.)*(.62+.3*smoothstep(6.,40.,dist))+bn*.5+vec3(dir.x,0.,dir.y)*sd*.28);
            vG=vec4(t,smoothstep(.25,.75,wide*.55+cl*.45),gust,aO.w);vLeaf=vec2(mix(.32,1.,smoothstep(0.,.75,t)),t*(.55+.35*aO.z));vLeaf=mix(vLeaf,vec2(.8,.5*t+.15),smoothstep(12.,45.,dist));`).replace('#include <begin_vertex>', 'vec3 transformed=blade;');
          sh.fragmentShader = 'varying vec4 vG;varying vec2 vLeaf;uniform vec3 gR,gA,gB,gD,uLeaf;uniform float uDry,uSnow;\n' + sh.fragmentShader.replace('#include <lights_lambert_pars_fragment>', LEAF_LIGHT).replace('#include <normal_fragment_begin>', NOFLIP).replace('#include <map_fragment>', `
            vec3 tip=mix(gA,gB,vG.y);tip=mix(tip,gD,step(1.-uDry*.55,vG.w)*(.5+.5*vG.x)+uDry*.35*(1.-vG.y));tip*=.86+.28*fract(vG.w*17.);tip*=1.+vG.z*.28*vG.x;
            diffuseColor.rgb=mix(gR,tip,smoothstep(-.1,.62,vG.x))*uLeaf;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.85,.93),uSnow*smoothstep(.35,.8,vG.x));`).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=vLeaf.x;'); });
        const m = new T3.Mesh(geo, mat); m.receiveShadow = ri < 2; followCam(m, un.uCamL); m.userData.fullCount = geo.instanceCount; geo.instanceCount = Math.round(geo.instanceCount * quality); g.add(m);
      });
    };
    /* Wild flowers in drifts. o: colors (up to 4), n, tall, drift (0 everywhere .. 1 only in patches) */
    A.flowers = function (g, L, o) {
      o = Object.assign({ colors: ['#f3efe2', '#e7b63a', '#c84a78', '#7f6fd0'], n: 2600, tall: .5, drift: .6, size: 1, patch: 44 }, o || {});
      const p = [], ix = [], nr = []; // position.x/z = petal plane, y = 0; normal.x marks the part: 0 stem, 1 petal, 2 heart
      const v = (x, y, z, k) => { p.push(x, y, z); nr.push(k, 0, 0); return p.length / 3 - 1; };
      { const a = v(-.006, 0, 0, 0), b = v(.006, 0, 0, 0), c = v(-.004, 1, 0, 0), d = v(.004, 1, 0, 0); ix.push(a, b, c, b, d, c); }
      const N = 9; for (let i = 0; i < N; i++) { const a = i / N * 6.283, w = .30, r = .040; const q = v(0, 0, 0, 1), l = v(Math.cos(a - w) * r * .72, .009, Math.sin(a - w) * r * .62, 1), m = v(Math.cos(a) * r, .020, Math.sin(a) * r, 1), n = v(Math.cos(a + w) * r * .72, .009, Math.sin(a + w) * r * .62, 1); ix.push(q, l, m, q, m, n); }
      { const c = v(0, .012, 0, 2), e = []; for (let i = 0; i < 6; i++) e.push(v(Math.cos(i * 1.047) * .013, .006, Math.sin(i * 1.047) * .013, 2)); for (let i = 0; i < 6; i++) ix.push(c, e[i], e[(i + 1) % 6]); }
      const geo = new T3.InstancedBufferGeometry(); geo.setAttribute('position', new T3.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new T3.Float32BufferAttribute(nr, 3)); geo.setIndex(ix); strew(geo, Math.round(o.n * (LOW ? .5 : 1)));
      const cs = colorPair(o.colors); while (cs.length < 4) cs.push(cs[cs.length % o.colors.length]);
      const un = { uG: { value: new T3.Vector4(o.patch, o.size, o.tall, o.patch * .34) }, uDr: { value: o.drift }, uHT: { value: L.map.tex }, uHR: { value: L.map.rect }, uCamL: { value: new T3.Vector3() }, uWind: U.uWind, uTime: U.uTime, uCs: { value: cs }, uLeaf: U.uLeaf };
      const mat = new T3.MeshLambertMaterial({ side: T3.DoubleSide });
      hook(mat, 'flower', sh => { Object.assign(sh.uniforms, un);
        sh.vertexShader = `attribute vec4 aO;uniform vec4 uG,uHR;uniform float uDr,uTime;uniform sampler2D uHT;uniform vec3 uCamL,uWind;varying vec4 vF;varying vec2 vLeaf;${NOISE}${GUST}\n` + sh.vertexShader.replace('#include <beginnormal_vertex>', `
          vec2 cam=uCamL.xz;vec2 P=mod(aO.xy*uG.x-cam,uG.x)+cam-uG.x*.5;vec4 H=texture2D(uHT,(P-uHR.xy)*uHR.zw);float dist=distance(P,cam);
          float dr=dwn(P*.16+21.)*.65+dwn(P*.5)*.35;float keep=step(.12+aO.z*.55,H.g*(1.-H.b))*step(uDr*.62,dr+aO.z*.12)*(1.-smoothstep(uG.w,uG.x*.5,dist));
          float kind=floor(clamp(dwn(P*.09+50.)*5.2-.6+(aO.w-.5)*1.4,0.,3.99));float s=uG.y*(.75+.7*aO.w)*keep*max(1.,dist*.055);float tall=uG.z*(.55+.6*aO.z)*keep;
          float a=aO.w*6.283,ca=cos(a),sa=sin(a);float gust=gustAt(P);vec2 ld=uWind.xy*uWind.z*(gust*.8+.12*sin(uTime*2.4+aO.w*40.));vec3 top=vec3(P.x+ld.x*tall,H.r+tall,P.y+ld.y*tall);vec3 bl;vec3 objectNormal=vec3(0.,1.,0.);
          vec2 tc=normalize(cam-P+1e-4);vec3 up=normalize(vec3(tc.x*.55+ld.x,.9,tc.y*.55+ld.y));vec3 sx=normalize(cross(up,vec3(ca,0.,sa)));vec3 sz=cross(sx,up);
          if(normal.x<.5){float t=position.y;bl=vec3(P.x,H.r-.02,P.y)+vec3(ld.x*t*t,t,ld.y*t*t)*tall+vec3(-tc.y,0.,tc.x)*position.x*keep;}
          else{bl=top+(sx*position.x+up*position.y+sz*position.z)*s*(kind<1.5?1.:kind<2.5?1.15:.8);objectNormal=normalize(up+(sx*position.x+sz*position.z)*4.);}
          vF=vec4(normal.x,kind,length(position.xz)*18.,aO.z);vLeaf=vec2(1.,.75);`).replace('#include <begin_vertex>', 'vec3 transformed=bl;');
        sh.fragmentShader = 'varying vec4 vF;varying vec2 vLeaf;uniform vec3 uCs[4];uniform vec3 uLeaf;\n' + sh.fragmentShader.replace('#include <lights_lambert_pars_fragment>', LEAF_LIGHT).replace('#include <normal_fragment_begin>', NOFLIP).replace('#include <map_fragment>', `
          vec3 pc=vF.y<.5?uCs[0]:vF.y<1.5?uCs[1]:vF.y<2.5?uCs[2]:uCs[3];diffuseColor.rgb=vF.x<.5?vec3(.10,.19,.04)*uLeaf:vF.x<1.5?pc*(.62+.5*vF.z)*(.85+.3*vF.w):vec3(.62,.36,.04);`); });
      const m = new T3.Mesh(geo, mat); m.receiveShadow = true; followCam(m, un.uCamL); m.userData.fullCount = geo.instanceCount; g.add(m);
    };

    /* Trees: scanned trees rebuilt from leaf cards. Near ones are full models, far ones are pictures that turn to the camera. */
    const TREE = { big: { id: 'tree_big', far: 0, frame: 26.22 }, small: { id: 'tree_small', far: 1, frame: 5.97 }, firA: { id: 'tree_fir_a', far: 2, frame: 8.91 }, firB: { id: 'tree_fir_b', far: 3, frame: 7.83 } };
    A.TREE = TREE;
    const leafMats = {}, woodMats = {};
    const WINDV = `float br=dwBend;vec3 wp0=dwAt;float gs=gustAt(wp0.xz);float fl=sin(uTime*1.7+wp0.x*.4+position.y*.7+position.x)*.5+sin(uTime*3.1+dwPh*6.28+position.z)*.5;transformed+=vec3(uWind.x,-.12,uWind.y)*br*uWind.z*(gs*1.1+fl*.35);`;
    function leafMat(id, tint) {
      const key = id + tint; if (leafMats[key]) return leafMats[key]; const src = models[id].parts.find(p => p.name === 'leaf').mat;
      const m = new T3.MeshLambertMaterial({ map: src.map, alphaTest: .42, side: T3.DoubleSide, vertexColors: true }); m.shadowSide = T3.DoubleSide; m.alphaToCoverage = !!o.msaa;
      const un = { uTint: { value: C(tint || '#ffffff') }, uLeaf: U.uLeaf, uTime: U.uTime, uWind: U.uWind, uSnow: U.uSnow, uBend: { value: /big/.test(id) ? 1.2 : /fir/.test(id) ? .5 : .55 } };
      hook(m, 'leaf' + (/fir/.test(id) ? 'F' : ''), sh => { Object.assign(sh.uniforms, un);
        sh.vertexShader = `uniform float uTime,uBend;uniform vec3 uWind;varying vec2 vLeaf;varying float vPh;${NOISE}${GUST}\n` + sh.vertexShader.replace('#include <color_vertex>', '').replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 dwAt=vec3(0.);
          #ifdef USE_INSTANCING
          dwAt=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
          #endif
          float dwPh=color.b,dwBend=color.r*uBend;${WINDV}vLeaf=vec2(mix(.22,1.,color.g*color.g),.55*color.g);vPh=fract(color.b+dwh(dwAt.xz));`);
        sh.fragmentShader = 'varying vec2 vLeaf;varying float vPh;uniform vec3 uTint,uLeaf;uniform float uSnow;\n' + sh.fragmentShader.replace('#include <color_pars_fragment>', `\n#ifndef DW_NOISE\n#define DW_NOISE\n${NOISE}\n#endif\n`).replace('#include <color_fragment>', '').replace('#include <lights_lambert_pars_fragment>', LEAF_LIGHT).replace('#include <normal_fragment_begin>', NOFLIP).replace('#include <alphatest_fragment>', `
          float mip=max(0.,log2(max(length(dFdx(vUv)),length(dFdy(vUv)))*1024.));diffuseColor.a*=1.+mip*${/fir/.test(id) ? '.10' : '.28'};
          ${o.msaa ? 'diffuseColor.a=clamp((diffuseColor.a-.42)/max(fwidth(diffuseColor.a),.001)+.5,0.,1.);if(diffuseColor.a<.02)discard;' : 'if(diffuseColor.a<.42)discard;'}
          diffuseColor.rgb*=uTint*uLeaf*(1.25+.5*vPh);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.35,1.12,.62),vPh*vPh*.55);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.85,.93),uSnow*smoothstep(.1,.75,normalize(vNormal).y)*(.12+.80*smoothstep(.34,.60,dwn(vUv*vec2(34.,30.)+vPh*9.)*.6+dwn(vUv*vec2(90.,80.))*.4)));`)
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=vLeaf.x*1.15;'); });
      return (leafMats[key] = m);
    }
    function woodMat(src) { if (woodMats[src.uuid]) return woodMats[src.uuid]; src.envMapIntensity = .3; return (woodMats[src.uuid] = src); }
    /* list: {kind: big|small|firA|firB, x, y, z, s (height factor), ry, bare} */
    // trees stand in patches of 24 m, so patches behind you or outside the sun's shadow picture are not drawn
    const patchOf = (geo, arr) => { if (!geo.boundingSphere) geo.computeBoundingSphere(); const b = geo.boundingSphere, c = new T3.BufferGeometry(), box = new T3.Box3(), v = new T3.Vector3(); c.index = geo.index; c.attributes = geo.attributes; c.groups = geo.groups; let far = 0;
      arr.forEach(t => box.expandByPoint(v.set(t.x, t.y || 0, t.z))); const mid = box.getCenter(new T3.Vector3()); arr.forEach(t => { const s = t.s * Math.max(1, t.sy || 1); far = Math.max(far, v.set(t.x, t.y || 0, t.z).distanceTo(mid) + (b.center.length() + b.radius) * s); }); c.boundingSphere = new T3.Sphere(mid, far); return c; };
    A.trees = function (g, list, opt) {
      opt = opt || {}; const by = {}; list.forEach(t => { const k = t.kind + (t.bare ? '-' : '') + '|' + (t.x < 0 ? 0 : 1) + Math.floor(t.z / 24); (by[k] = by[k] || []).push(t); });
      Object.keys(by).forEach(k => { const id = TREE[k.split(/[-|]/)[0]].id; if (!models[id]) return; const bare = k.split('|')[0].endsWith('-'), arr = by[k], m4 = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler();
        models[id].parts.forEach(p => { const leaf = p.name === 'leaf'; if (leaf && bare) return; const im = new T3.InstancedMesh(patchOf(p.geo, arr), leaf ? leafMat(id, opt.tint || '#ffffff') : woodMat(p.mat), arr.length);
          arr.forEach((t, i) => { e.set(t.rx || 0, t.ry || 0, t.rz || 0); q.setFromEuler(e); m4.compose(new T3.Vector3(t.x, t.y || 0, t.z), q, new T3.Vector3(t.s, t.s * (t.sy || 1), t.s)); im.setMatrixAt(i, m4); });
          im.castShadow = true; im.receiveShadow = true; im.userData.shared = 1; g.add(im); }); });
    };
    /* Far trees and forests on the hills. list: {k (0 big, 1 small, 2 / 3 fir), x, y, z, s} */
    A.farTrees = function (g, list, opt) {
      if (!list.length) return; opt = opt || {}; const n = list.length, geo = new T3.InstancedBufferGeometry(), fr = [26.22, 5.97, 8.91, 7.83];
      geo.setAttribute('position', new T3.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); geo.setAttribute('uv', new T3.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
      const a = new Float32Array(n * 4), b = new Float32Array(n * 2); list.forEach((t, i) => { a.set([t.x, t.y - .1, t.z, fr[t.k] * t.s], i * 4); b.set([t.k, Math.random()], i * 2); });
      geo.setAttribute('aP', new T3.InstancedBufferAttribute(a, 4)); geo.setAttribute('aK', new T3.InstancedBufferAttribute(b, 2)); geo.instanceCount = n;
      const m = new T3.MeshLambertMaterial({ map: A.texOf('trees_far.webp') || grey, alphaTest: .4, side: T3.DoubleSide }); m.alphaToCoverage = !!o.msaa; const un = { uCamL: { value: new T3.Vector3() }, uTint: { value: C(opt.tint || '#ffffff') }, uLeaf: U.uLeaf, uSnow: U.uSnow };
      hook(m, 'fartree', sh => { Object.assign(sh.uniforms, un);
        sh.vertexShader = 'attribute vec4 aP;attribute vec2 aK;uniform vec3 uCamL;varying vec2 vLeaf;varying float vPh;\n' + sh.vertexShader.replace('#include <uv_vertex>', 'vUv=vec2((aK.x+.004+.992*(aK.y>.5?uv.x:1.-uv.x))*.25,uv.y);').replace('#include <beginnormal_vertex>', `
          vec3 tc=normalize(vec3(uCamL.x-aP.x,0.,uCamL.z-aP.z));vec3 rt=vec3(tc.z,0.,-tc.x);vec3 bl=aP.xyz+(rt*position.x+vec3(0.,1.,0.)*position.y)*aP.w;
          vec3 objectNormal=normalize(rt*position.x*1.7+vec3(0.,1.,0.)*(position.y-.25)*1.2+tc*.45);vLeaf=vec2(.35+.65*position.y,.35);vPh=aK.y;`).replace('#include <begin_vertex>', 'vec3 transformed=bl;');
        sh.fragmentShader = 'varying vec2 vLeaf;varying float vPh;uniform vec3 uTint,uLeaf;uniform float uSnow;\n' + sh.fragmentShader.replace('#include <lights_lambert_pars_fragment>', LEAF_LIGHT).replace('#include <normal_fragment_begin>', NOFLIP).replace('#include <alphatest_fragment>', `
          float mip=max(0.,log2(max(length(dFdx(vUv)*vec2(4.,1.)),length(dFdy(vUv)*vec2(4.,1.)))*512.));diffuseColor.a*=1.+mip*.3;
          ${o.msaa ? 'diffuseColor.a=clamp((diffuseColor.a-.4)/max(fwidth(diffuseColor.a),.001)+.5,0.,1.);if(diffuseColor.a<.02)discard;' : 'if(diffuseColor.a<.4)discard;'}
          diffuseColor.rgb*=uTint*uLeaf*(1.3+.6*vPh);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.85,.93),uSnow*.55*smoothstep(.2,.9,vUv.y));`).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=vLeaf.x;'); });
      const x = new T3.Mesh(geo, m); followCam(x, un.uCamL); g.add(x); return x;
    };

    /* ---------- Fewer draws: equal things become one instanced draw, small things that share a material become one mesh ----------
       Skips anything marked userData.keep (doors that open, things that move) and everything under it. cell = length of one piece along z. */
    A.batch = function (g, opt) {
      opt = Object.assign({ cell: 26, small: 900 }, opt || {}); g.updateMatrixWorld(true); const inv = new T3.Matrix4().copy(g.matrixWorld).invert(), sets = new Map(), gone = [], v = new T3.Vector3();
      (function walk(o) { if (o !== g && (o.userData.keep || !o.visible)) return;
        if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !(o.material.transparent && !opt.glass) && !o.material.isShaderMaterial && o.children.length === 0 && o.geometry.attributes.position && o.geometry.attributes.normal && !Object.prototype.hasOwnProperty.call(o, 'onBeforeRender') && !o.renderOrder) {
          const m = new T3.Matrix4().multiplyMatrices(inv, o.matrixWorld); v.setFromMatrixPosition(m); const n = o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3, f = (o.castShadow ? 1 : 0) + (o.receiveShadow ? 2 : 0) + (o.userData.noCast ? 4 : 0) + (o.geometry.attributes.uv ? 8 : 0), key = o.material.uuid + f + ':' + (n > 6000 ? o.uuid : Math.floor(v.z / opt.cell));
          let s = sets.get(key); if (!s) sets.set(key, s = { mat: o.material, o, f, list: [] }); s.list.push({ o, m, n }); }
        o.children.forEach(walk); })(g);
      sets.forEach(s => { if (s.list.length < 2) return; const by = new Map(); s.list.forEach(t => { const k = t.o.geometry.uuid; if (!by.has(k)) by.set(k, []); by.get(k).push(t); });
        const flags = x => { x.castShadow = !!(s.f & 1); x.receiveShadow = !!(s.f & 2); if (s.f & 4) x.userData.noCast = 1; g.add(x); return x; }; let rest = [];
        by.forEach(l => { if (l.length >= 3 && l[0].n * l.length > opt.small) { const im = flags(new T3.InstancedMesh(l[0].o.geometry, s.mat, l.length)); l.forEach((t, i) => { im.setMatrixAt(i, t.m); gone.push(t.o); }); im.frustumCulled = false; if (l[0].o.userData.shared) im.userData.shared = 1; } else rest = rest.concat(l); });
        if (rest.length < 2) return; let nv = 0, ni = 0; rest.forEach(t => { const q = t.o.geometry; nv += q.attributes.position.count; ni += q.index ? q.index.count : q.attributes.position.count; });
        const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), UV = s.f & 8 ? new Float32Array(nv * 2) : null, CO = s.mat.vertexColors ? new Float32Array(nv * 3).fill(1) : null, I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), nm = new T3.Matrix3(); let a = 0, b = 0;
        rest.forEach(t => { const q = t.o.geometry, p = q.attributes.position, n = q.attributes.normal, u = q.attributes.uv, c = q.attributes.color, flip = t.m.determinant() < 0; nm.getNormalMatrix(t.m);
          for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(t.m).toArray(P, (a + i) * 3); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(N, (a + i) * 3); if (UV) { UV[(a + i) * 2] = u.getX(i); UV[(a + i) * 2 + 1] = u.getY(i); } if (CO && c) { CO[(a + i) * 3] = c.getX(i); CO[(a + i) * 3 + 1] = c.getY(i); CO[(a + i) * 3 + 2] = c.getZ(i); } }
          const k = q.index ? q.index.count : p.count; for (let i = 0; i < k; i += 3) { const x = q.index ? q.index.getX(i) : i, y = q.index ? q.index.getX(i + 1) : i + 1, z = q.index ? q.index.getX(i + 2) : i + 2; I[b++] = a + x; I[b++] = a + (flip ? z : y); I[b++] = a + (flip ? y : z); } a += p.count; gone.push(t.o); });
        const G = new T3.BufferGeometry(); G.setAttribute('position', new T3.BufferAttribute(P, 3)); G.setAttribute('normal', new T3.BufferAttribute(N, 3)); if (UV) G.setAttribute('uv', new T3.BufferAttribute(UV, 2)); if (CO) G.setAttribute('color', new T3.BufferAttribute(CO, 3)); G.setIndex(new T3.BufferAttribute(I, 1)); G.computeBoundingSphere(); flags(new T3.Mesh(G, s.mat)); });
      gone.forEach(o => { o.removeFromParent(); if (!o.userData.shared && !o.geometry.userData.shared) o.geometry.dispose(); }); return g;
    };

    /* ---------- House fronts: a photo wall with real-looking windows. Each window looks into its own small room behind the glass. ----------
       o: wall (texture set), m, color, floorH, bay (window spacing), win [width, height], sill (height above the floor), base (where the first floor starts), floors, lit (how many windows have light),
       frame, shutter (colour or null), shop (tall glass), glow (strength of the light inside), warm (its colour) */
    const facades = {};
    A.facade = function (o) {
      o = Object.assign({ wall: 'plaster', m: 3, color: '#ffffff', floorH: 3.2, bay: 2.6, win: [1.15, 1.6], sill: .9, base: 0, floors: 99, lit: .4, frame: '#e8e4da', shutter: null, shop: 0, glow: 1, warm: '#ffc27a', dirt: .5, edge: .5 }, o || {});
      const key = JSON.stringify(o); if (facades[key]) return facades[key];
      const mat = new T3.MeshStandardMaterial({ color: C(o.color), roughness: 1, envMapIntensity: 1 }), un = { uA: { value: A.setA(o.wall) }, uN: { value: A.setN(o.wall) }, uF: { value: new T3.Vector4(1 / o.m, o.floorH, o.bay, o.base) }, uWn: { value: new T3.Vector4(o.win[0] / 2, o.win[1] / 2, o.sill + o.win[1] / 2, o.floors) }, uFr: { value: C(o.frame) }, uSh: { value: C(o.shutter || '#000000') }, uOpt: { value: new T3.Vector4(o.shutter ? 1 : 0, o.shop, o.dirt, 0) }, uLit: { value: new T3.Vector2(o.lit, o.glow) }, uWarm: { value: C(o.warm) }, uDay: A.day, uWet: U.uWet, sunCol: K.sunCol };
      hook(mat, 'facade', sh => { Object.assign(sh.uniforms, un);
        sh.vertexShader = 'varying vec3 vDwP,vDwN,vLc;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvDwP=(modelMatrix*vec4(transformed,1.)).xyz;vDwN=mat3(modelMatrix)*objectNormal;vLc=transformed;');
        sh.fragmentShader = `varying vec3 vDwP,vDwN,vLc;uniform sampler2D uA,uN;uniform vec4 uF,uWn,uOpt;uniform vec3 uFr,uSh,uWarm;uniform vec2 uLit;uniform float uDay,uWet;vec3 dwT,dwEm;vec2 dwNxy;float dwRo,dwGl;
          #ifndef DW_NOISE
          #define DW_NOISE
          ${NOISE}
          #endif\n` + sh.fragmentShader.replace('#include <map_fragment>', `
          vec3 gn=normalize(vDwN),an=abs(gn);bool top=an.y>.5;dwT=an.x>an.z?vec3(0.,0.,-sign(gn.x)):vec3(sign(gn.z),0.,0.);vec2 p=top?vDwP.xz:vec2(dot(vDwP,dwT),vDwP.y);
          vec4 tA=texture2D(uA,p*uF.x),tN=texture2D(uN,p*uF.x);vec3 wall=tA.rgb;float gr=dwf(p*vec2(.5,.22));wall*=mix(1.,.55+.75*gr,uOpt.z);wall*=mix(1.,.62+.38*smoothstep(0.,1.6,vDwP.y),uOpt.z);dwNxy=tN.xy*2.-1.;dwRo=tN.b*(1.-.3*uWet);dwGl=0.;dwEm=vec3(0.);diffuseColor.rgb*=wall;
          float v=p.y-uF.w;if(!top&&v>0.&&v<uWn.w*uF.y){vec2 cell=vec2(floor(p.x/uF.z),floor(v/uF.y));vec2 q=vec2((fract(p.x/uF.z)-.5)*uF.z,fract(v/uF.y)*uF.y-uWn.z);
            vec3 V=normalize(vDwP-cameraPosition);vec3 dv=vec3(dot(V,dwT),V.y,max(-dot(V,gn),.05));vec2 hs=uWn.xy;vec2 qi=q+dv.xy/dv.z*.13;vec2 d0=abs(q)-hs,d1=abs(qi)-hs;float id=dwh(cell*1.37+vec2(floor(dot(gn,vec3(3.1,0.,7.7))*3.),4.));
            if(max(d0.x,d0.y)<0.){
              if(max(d1.x,d1.y)>0.){diffuseColor.rgb*=qi.y>hs.y?.30:.55;dwNxy=vec2(0.);}
              else{float fw=uOpt.y>.5?.045:.065;vec2 m1=abs(qi);float mull=uOpt.y>.5?abs(fract(qi.x/1.05+.5)-.5)*1.05:m1.x;float bar=uOpt.y>.5?abs(qi.y-hs.y+.55):abs(qi.y-hs.y*.32);float fr=min(min(hs.x-m1.x,hs.y-m1.y)-fw*.6,min(mull-fw*.42,bar-fw*.36));
                if(fr<0.){diffuseColor.rgb=uFr*(.75+.25*gr);dwRo=.55;dwNxy=vec2(0.);}
                else{vec3 rm=vec3(uF.z*.5,uF.y*.5,3.4);vec3 ro=vec3(qi.x,qi.y+uWn.z-uF.y*.5,0.);vec3 rd=normalize(dv);vec3 tm=(sign(rd)*vec3(rm.xy,rm.z)-ro)/rd;float t=min(min(tm.x,tm.y),tm.z);vec3 h=ro+rd*t;
                  vec3 rc=mix(vec3(.55,.47,.36),vec3(.42,.46,.50),dwh(cell+7.));vec3 ic=t==tm.z?rc*(.85+.15*step(.5,fract(h.x*1.7))):t==tm.x?rc*.72:rd.y>0.?vec3(.62):vec3(.20,.13,.09);
                  if(t==tm.z){vec2 o2=h.xy-vec2((dwh(cell+2.)-.5)*1.2,.12);if(max(abs(o2.x)-.34,abs(o2.y)-.26)<0.)ic=mix(vec3(.10,.09,.08),vec3(.5,.35,.2),dwh(cell+floor(o2*9.)));if(h.y<-.55)ic*=.35+.3*dwh(cell+5.);}
                  float lit=step(id,uLit.x);vec2 lp=h.xy-vec2(0.,.75);float fall=1.35/(.5+dot(lp,lp)*.5+(rm.z-h.z)*(rm.z-h.z)*.12);vec3 em=ic*(uWarm*fall*lit*uLit.y*mix(2.4,.8,uDay)+uDay*vec3(.10,.12,.14)/(1.+h.z*.7));
                  float cw=mix(.12,.62,dwh(cell+9.));float cur=uOpt.y>.5?0.:smoothstep(0.,.03,abs(qi.x)-hs.x*(1.-cw))*step(.25,dwh(cell+3.));float fold=.6+.4*sin(qi.x*46.+sin(qi.y*2.)*1.4);vec3 cc=mix(vec3(.78,.74,.66),vec3(.56,.38,.32),dwh(cell+13.))*fold;em=mix(em,cc*(uWarm*lit*uLit.y*mix(.75,.25,uDay)+uDay*.22),cur*.94);
                  float fz=pow(1.-dv.z,4.);dwEm=em*(1.-fz*.7);diffuseColor.rgb=vec3(.015);dwRo=.07;dwNxy=vec2(dwn(p*1.1+cell)-.5,dwn(p*1.1+cell+9.)-.5)*.035;dwGl=1.;}}
            }else{float sl=max(abs(q.x)-hs.x-.12,abs(q.y+hs.y+.05)-.06);if(sl<0.&&uOpt.y<.5){diffuseColor.rgb=uFr*.82*(.7+.3*gr);dwNxy=vec2(0.,q.y>-hs.y-.04?.5:-.2);dwRo=.8;}
              else if(uOpt.x>.5){vec2 s=vec2(abs(q.x)-hs.x-.05-hs.x*.42,q.y);vec2 sd=abs(s)-vec2(hs.x*.42,hs.y);if(max(sd.x,sd.y)<0.){float lv=fract(q.y*13.);diffuseColor.rgb=uSh*(.55+.5*lv)*(.8+.3*gr);if(max(sd.x,sd.y)>-.05)diffuseColor.rgb=uSh*.95;dwNxy=vec2(0.,(lv-.5)*.5);dwRo=.7;}else if(max(sd.x,sd.y)<.05)diffuseColor.rgb*=.6;}
              else if(max(d0.x,d0.y)<.09){diffuseColor.rgb=mix(diffuseColor.rgb,uFr*.7,.7);}
              diffuseColor.rgb*=1.-.35*smoothstep(.5,0.,abs(q.x)-hs.x)*smoothstep(.9,0.,-q.y-hs.y)*step(q.y,-hs.y)*gr;}
          }`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(dwRo,.05,1.);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=dwEm;')
          .replace('#include <normal_fragment_maps>', 'vec3 dwU=top?vec3(0.,0.,1.):vec3(0.,1.,0.);normal=normalize((viewMatrix*vec4(normalize(gn+dwT*dwNxy.x+dwU*dwNxy.y),0.)).xyz);'); });
      mat.userData.shared = 1; return (facades[key] = mat);
    };

    /* ---------- Water ---------- */
    /* o: deep, shallow (colours), wave (height in metres), clear (0..1), size [w, l], at [x, z], y, foam, scale */
    A.water = function (g, L, o) {
      o = Object.assign({ deep: '#0a2f3d', shallow: '#3f8f8a', wave: .02, clear: .5, y: -.35, at: [0, 0], far: 700, x: [-30, 30], z: [-90, 30], step: 1.6, foam: 1, scale: 1, flow: [.05, .12], blood: 0 }, o || {});
      const xs = lines(o.x[0], o.x[1], o.step, [o.x[0] - (o.farX == null ? o.far : o.farX), o.x[1] + (o.farX2 == null ? o.far : o.farX2)], 1.2), zs = lines(o.z[0], o.z[1], o.step, [o.z[0] - o.far, o.z[1] + (o.back == null ? o.far : o.back)], 1.2), geo = gridGeo(xs, zs, () => 0);
      const un = Object.assign({ fogColor: { value: new T3.Color() }, fogDensity: { value: .01 }, tN: { value: NT }, uDeep: { value: C(o.deep) }, uShal: { value: C(o.shallow) }, uW: { value: new T3.Vector4(o.wave, o.scale, o.clear, o.foam) }, uFlow: { value: new T3.Vector2(o.flow[0], o.flow[1]) }, uHT: { value: L ? L.map.tex : flat }, uHR: { value: L ? L.map.rect : new T3.Vector4(0, 0, 0, 0) }, uY: { value: o.y }, uHas: { value: L ? 1 : 0 }, uTime: U.uTime, sunCol: K.sunCol, uAmb: { value: new T3.Color(1, 1, 1) } }, {});
      ['zen', 'hor', 'haze', 'glow', 'sunDir', 'pano', 'spin', 'night', 'disc'].forEach(k => { un[k] = K[k]; }); addAir(un);
      const m = new T3.ShaderMaterial({ uniforms: un, transparent: true, fog: true, depthWrite: true,
        vertexShader: `uniform float uTime;uniform vec4 uW;varying vec3 vP,vL;varying float vCrest;
          #include <fog_pars_vertex>
          vec3 gw(vec2 p,vec2 d,float L,float A,float s,inout vec3 off){float k=6.28318/L;float f=k*dot(d,p)-uTime*s;off+=vec3(d.x*A*.75*cos(f),A*sin(f),d.y*A*.75*cos(f));return vec3(0.);}
          void main(){vec3 q=position;vec3 off=vec3(0.);if(uW.x>.03){float far=1.-smoothstep(120.,420.,length(position.xz-(inverse(modelMatrix)*vec4(cameraPosition,1.)).xz));
            gw(q.xz,normalize(vec2(.25,1.)),17.,uW.x,1.35,off);gw(q.xz,normalize(vec2(-.5,.9)),10.3,uW.x*.52,1.9,off);gw(q.xz,normalize(vec2(.8,.6)),6.1,uW.x*.30,2.5,off);gw(q.xz,normalize(vec2(-.1,1.)),31.,uW.x*1.1,.95,off);off*=far;}
            vL=q;q+=off;vCrest=off.y/max(uW.x,.001);vec4 w=modelMatrix*vec4(q,1.);vP=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: `varying vec3 vP,vL;varying float vCrest;uniform sampler2D uHT,pano;uniform vec4 uHR,uW;uniform vec3 uDeep,uShal,zen,hor,haze,glow,sunDir,sunCol,uAmb;uniform vec2 uFlow;uniform float uY,uHas,uTime,spin,night,disc;${SKYFN}
          #include <common>
          #include <fog_pars_fragment>
          float wh(vec2 p){float t=uTime;return n2(p*.55+uFlow*t*4.)*.9+n2(p*vec2(1.3,1.1)-uFlow.yx*t*5.+7.)*.5+n2(p*2.9+uFlow*t*9.+3.)*.26+n2(p*vec2(6.1,5.3)-uFlow*t*11.)*.13;}
          vec3 skyAt(vec3 d){float yp=max(d.y,0.);vec3 c=mix(hor,zen,pow(1.-pow(1.-yp,3.2),.85));float s=max(dot(d,sunDir),0.);c+=glow*(pow(s,5.)*.16+pow(s,28.)*.3+pow(s,220.)*.55);vec4 cl=texture2D(pano,vec2(atan(d.x,d.z)/6.28318+.5+spin,sqrt(yp)));c=c*(1.-cl.a)+cl.rgb;return mix(c,mix(haze,glow*.5+haze*.6,pow(s,6.)*.8),exp(-yp*9.)*.8);}
          void main(){vec3 V=cameraPosition-vP;float dist=length(V);V/=dist;vec2 p=vL.xz*uW.y;float e=.09+dist*.012;float h0=wh(p),hx=wh(p+vec2(e,0.)),hz=wh(p+vec2(0.,e));
            float st=(.10+uW.x*.5)/(1.+dist*.018);vec3 N=normalize(vec3(-(hx-h0)/e*st*2.2,1.,-(hz-h0)/e*st*2.2));if(uW.x>.03){vec3 G=normalize(cross(dFdz(vP),dFdx(vP)));}
            float bed=uHas>.5?texture2D(uHT,(vL.xz-uHR.xy)*uHR.zw).r:-30.;vec2 huv=(vL.xz-uHR.xy)*uHR.zw;if(huv.x<0.||huv.y<0.||huv.x>1.||huv.y>1.)bed=-30.;float dep=max(vP.y-bed,0.);
            vec3 R=reflect(-V,N);R.y=abs(R.y)+.015;R=normalize(R);float F=.02+.98*pow(1.-max(dot(N,V),0.),5.);F*=.92;
            vec3 re=skyAt(R);float gl=pow(max(dot(R,sunDir),0.),night>.5?420.:900.);re+=sunCol*gl*(night>.5?9.:26.)*disc;
            float ab=1.-exp(-dep*mix(1.5,.35,uW.z));vec3 lit=hor*.35+zen*.25+sunCol*max(sunDir.y,.08)*.55;vec3 body=mix(uShal,uDeep,ab)*lit*1.5;body+=uShal*sunCol*pow(max(dot(-V,sunDir),0.),3.)*.25*(uW.x>.1?max(vCrest,0.):.2);
            vec3 c=mix(body,re,F);float al=clamp(1.-exp(-dep*mix(4.,1.1,uW.z))+F,0.,1.);
            float ln=n2(vL.xz*2.3+uTime*.25)*.6+n2(vL.xz*6.1-uTime*.4)*.4;float sh=uHas*uW.w*smoothstep(.34,.02,dep+ln*.24-.06+.05*sin(uTime*.9+vL.x*.3));
            float cp=uW.x>.1?smoothstep(.95,1.9,vCrest+ln*.7)*smoothstep(.42,.75,ln)*uW.w:0.;float fo=clamp(sh*smoothstep(.25,.6,ln+.25)+cp*.8,0.,1.);
            c=mix(c,lit*1.05+vec3(.02),fo*.9);al=max(al,fo);if(uHas>.5)al*=smoothstep(0.,.05,dep+(ln-.5)*.07-.012);gl_FragColor=vec4(c,al);
            #include <fog_fragment>
          }`.replace('if(uW.x>.03){vec3 G=normalize(cross(dFdz(vP),dFdx(vP)));}', '') });
      const x = new T3.Mesh(geo, m); x.position.set(o.at[0], o.y, o.at[1]); x.frustumCulled = false; x.userData.noCast = 1; x.renderOrder = 6; g.add(x); x.userData.waterU = un; return x;
    };

    /* ---------- Small lives in the air: fireflies, pollen, petals, ash, leaves ---------- */
    A.motes = function (n) {
      const geo = new T3.BufferGeometry(), p = new Float32Array(n * 3); for (let i = 0; i < p.length; i++) p[i] = Math.random(); geo.setAttribute('position', new T3.BufferAttribute(p, 3));
      const un = { uTime: U.uTime, uCol: { value: new T3.Color(1, 1, 1) }, uK: { value: new T3.Vector4(1, 0, 0, 1) }, uH: { value: 1 }, uGrow: { value: 1 }, uRise: { value: 0 }, uBox: { value: new T3.Vector3(16, 5, 16) }, uBase: { value: 0 } };
      const m = new T3.ShaderMaterial({ uniforms: un, transparent: true, depthWrite: false, blending: T3.AdditiveBlending,
        vertexShader: `uniform float uTime,uH,uGrow,uRise,uBase;uniform vec3 uBox;uniform vec4 uK;varying float vA;void main(){vec3 r=position;vec3 q=r*uBox;q.x+=sin(uTime*.31+r.y*40.)*(.5+uK.y)+uTime*.12;q.z+=cos(uTime*.27+r.x*40.)*(.5+uK.y);q.y+=uTime*uRise*(.6+r.z)+sin(uTime*.5+r.z*30.)*.25*(1.+uK.y);
          q.xz=mod(q.xz-cameraPosition.xz,uBox.xz)+cameraPosition.xz-uBox.xz*.5;q.y=mod(q.y,uBox.y)+uBase;vec4 mv=viewMatrix*vec4(q,1.);float d=-mv.z;gl_Position=projectionMatrix*mv;gl_PointSize=clamp(uH*uGrow*(.5+r.z)/max(d,.2),0.,uH*.09);
          float bl=uK.y>.5?pow(max(0.,sin(uTime*(.7+r.x)+r.y*60.)),3.):.55+.45*sin(uTime*(.5+r.x)+r.y*20.);vA=bl*smoothstep(uBox.x*.5,uBox.x*.3,length(q.xz-cameraPosition.xz))*smoothstep(.3,1.1,d);}`,
        fragmentShader: 'uniform vec3 uCol;uniform vec4 uK;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;float a=max(0.,1.-r);gl_FragColor=vec4(uCol*(a*a*.35+smoothstep(.72,1.,1.-r)*1.6*uK.y+a*a*a*.5)*vA*uK.x,1.);}' });
      const x = new T3.Points(geo, m); x.frustumCulled = false; x.renderOrder = 8; x.userData.noCast = 1; x.userData.u = un; return x;
    };
    // petals, leaves or ash that drift down and turn
    A.drift = function (n) {
      const geo = new T3.InstancedBufferGeometry(); geo.setAttribute('position', new T3.Float32BufferAttribute([-1, -.55, 0, 1, -.55, 0, 1, .55, 0, -1, .55, 0], 3)); geo.setAttribute('uv', new T3.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
      const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); geo.setAttribute('aR', new T3.InstancedBufferAttribute(a, 4)); geo.instanceCount = n;
      const un = { uTime: U.uTime, uWind: U.uWind, cA: { value: C('#f4c3cf') }, cB: { value: C('#ffe9ee') }, uS: { value: .035 }, uLit: { value: new T3.Color(1, 1, 1) }, uFall: { value: .55 } };
      const m = new T3.ShaderMaterial({ uniforms: un, side: T3.DoubleSide, vertexShader: `attribute vec4 aR;uniform float uTime,uS,uFall;uniform vec3 uWind;varying vec2 vU;varying float vR,vS;void main(){vU=uv;vR=aR.w;vec3 b=vec3(26.,9.,26.);vec3 q=aR.xyz*b;q.y-=uTime*uFall*(.6+aR.w*.8);q.xz+=uWind.xy*uTime*(.5+aR.x*.6)+vec2(sin(uTime*1.1+aR.y*30.),cos(uTime*.9+aR.z*30.))*.5;q.xz=mod(q.xz-cameraPosition.xz,b.xz)+cameraPosition.xz-b.xz*.5;q.y=mod(q.y,b.y)-.2;
          float a=uTime*(1.2+aR.x*2.)+aR.y*40.,c=uTime*(.8+aR.z)+aR.w*20.;vec3 v=position*uS*(.7+.7*aR.w);v.z+=v.x*v.x*9.;v.xy=mat2(cos(a),-sin(a),sin(a),cos(a))*v.xy;v.yz=mat2(cos(c),-sin(c),sin(c),cos(c))*v.yz;vS=.6+.4*abs(cos(c));gl_Position=projectionMatrix*viewMatrix*vec4(q+v,1.);}`,
        fragmentShader: 'varying vec2 vU;varying float vR,vS;uniform vec3 cA,cB,uLit;void main(){vec2 p=vU*2.-1.;if(p.x*p.x+p.y*p.y*(1.+p.x*.5)>1.)discard;gl_FragColor=vec4(mix(cA,cB,vR)*uLit*vS*(.8+.2*p.x),1.);}' });
      const x = new T3.Mesh(geo, m); x.frustumCulled = false; x.userData.noCast = 1; x.userData.u = un; return x;
    };
    return A;
  };
})();
