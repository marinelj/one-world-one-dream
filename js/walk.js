/* Dream walk: first-person dream films.
   One input (hold Space, or hold the picture) moves you forward. The dreamer is never on screen.
   Look around freely, 360 degrees: arrow keys (up, down, left, right), the small pad, or drag the picture.
   Looking turns the head only; walking still follows the dream's path.
   A tone value from 0 (sunny) to 1 (eerie) drives sky, fog, light, grading, grain and sound,
   so the whole picture follows the dream's tone (the dream's tag).
   Files: walk-art.js (sky, land, plants, water, materials, scanned models), walk-cast.js (people, animals, things),
   walk-places.js (the places), and this file (the picture, the dream's script, the controls).
   The dream is built one stretch at a time: only the stretch you are in exists, the next one is built in the dark cut between them.
   API: window.DreamWalk (see the bottom of this file). One WebGL view is shared and moves
   between "slots" on the page; only the visible slot plays. */
(function () {
  'use strict';
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const here = (document.currentScript && document.currentScript.src) || '';

  /* ---------- Tone: four stops by day and four by night, everything is mixed between them ----------
     Colours are '#hex' or ['#hex', strength]. Sky: zen (top), hor (horizon), haze (far air), glow (around the sun or moon).
     Clouds: cov (how much), cLit, cAmb. Light: sun, elev (height of the sun or moon), hs / hg (light from sky / ground).
     Air: fog, fogSun (haze towards the sun), atm [thins with height, ground mist, mist height, sun focus]. */
  const STOPS = [{ name: 'Sunny', accent: '#ffd36b' }, { name: 'Dusk', accent: '#ff9a6c' }, { name: 'Uncanny', accent: '#c8e06a' }, { name: 'Eerie', accent: '#ff2a1a' }];
  const DAY = [
    { zen: '#2a66c4', hor: '#a8d2f4', gnd: '#5f6f4c', haze: '#cbe1f2', glow: ['#ffe6b8', .5], sun: ['#ffeccb', 2.55], elev: .66, cov: .56, cLit: ['#ffffff', 1.05], cAmb: ['#9bb6da', .62], hs: ['#a4c4f0', .74], hg: ['#8a8a55', .34], fog: .0021, fogSun: ['#fff0cf', 1.05], atm: [.018, 0, 1.6, 7], leaf: '#ffffff', stars: 0, expo: .92, sat: 1.1, con: 1.04, vig: .16, grain: .010, tint: [1.02, 1.0, .97], shade: [0, .004, .014], lamp: '#ffe2bf' },
    { zen: '#37619e', hor: '#f0c09c', gnd: '#5a4a3c', haze: '#d3b9ac', glow: ['#ffae62', 1.7], sun: ['#ffbd86', 2.7], elev: .16, cov: .50, cLit: ['#ffbe92', 1.25], cAmb: ['#7d7fa6', .58], hs: ['#94a6cc', .80], hg: ['#6f5f4c', .42], fog: .0036, fogSun: ['#ffc694', 1.15], atm: [.030, .010, 1.8, 5], leaf: '#fff2dc', stars: 0, expo: 1.0, sat: 1.02, con: 1.07, vig: .26, grain: .014, tint: [1.02, .995, .98], shade: [.006, .003, .014], lamp: '#ffd6ac' },
    { zen: '#7a8786', hor: '#b4bdb2', gnd: '#565c50', haze: '#adb6aa', glow: ['#dfe3cc', .22], sun: ['#e4e8d0', .85], elev: .55, cov: .92, cLit: ['#dbe0d6', .80], cAmb: ['#87938b', .62], hs: ['#b4bfb6', .86], hg: ['#5e6452', .44], fog: .017, fogSun: ['#cfd6c2', 1.0], atm: [.030, .035, 1.5, 8], leaf: '#d4dcc6', stars: 0, expo: .95, sat: .62, con: 1.08, vig: .38, grain: .022, tint: [.97, 1.02, .95], shade: [0, .012, .004], lamp: '#e6eccb' },
    { zen: '#22101a', hor: '#8e3420', gnd: '#1a0c0a', haze: '#6c2c22', glow: ['#ff5e2a', 1.6], sun: ['#ff8a5c', 2.0], elev: .13, cov: .66, cLit: ['#ff7240', .95], cAmb: ['#3c1518', .5], hs: ['#6a4048', .60], hg: ['#30180f', .38], fog: .011, fogSun: ['#ff5228', 1.05], atm: [.030, .030, 1.4, 5], leaf: '#c8a090', stars: 0, expo: 1.0, sat: .96, con: 1.18, vig: .50, grain: .032, tint: [1.08, .92, .90], shade: [.020, 0, .004], lamp: '#ff8a5a' }
  ];
  const NIGHT = [
    { zen: '#0b1c4a', hor: '#3f629a', gnd: '#141c26', haze: '#34548a', glow: ['#a4c4f4', .40], sun: ['#a8c4ff', 1.35], elev: .40, cov: .40, cLit: ['#a9c2ee', .46], cAmb: ['#27396a', .34], hs: ['#4e72b8', .52], hg: ['#1f2c3c', .30], fog: .0038, fogSun: ['#86aae4', .62], atm: [.030, .012, 1.4, 5], leaf: '#cfe0ee', stars: 1, expo: 1.35, sat: 1.05, con: 1.05, vig: .28, grain: .014, tint: [.98, 1.0, 1.04], shade: [.002, .008, .028], lamp: '#ffc98a' },
    { zen: '#0f1a48', hor: '#47588e', gnd: '#15181f', haze: '#3a4a7c', glow: ['#b2bcf0', .40], sun: ['#aebefa', 1.25], elev: .38, cov: .50, cLit: ['#aab2de', .44], cAmb: ['#2b335e', .34], hs: ['#5166ac', .50], hg: ['#242a38', .30], fog: .0050, fogSun: ['#8f9cdc', .62], atm: [.030, .022, 1.4, 5], leaf: '#d2d4ea', stars: 1, expo: 1.35, sat: 1.05, con: 1.06, vig: .32, grain: .018, tint: [1.0, .99, 1.03], shade: [.004, .006, .026], lamp: '#ffbd7c' },
    { zen: '#0c181b', hor: '#3c5252', gnd: '#0f1513', haze: '#334846', glow: ['#bcd4bc', .34], sun: ['#b4ccc0', .95], elev: .42, cov: .62, cLit: ['#9cb4a8', .34], cAmb: ['#26342f', .34], hs: ['#54706a', .50], hg: ['#1c2621', .28], fog: .014, fogSun: ['#93ae9c', .55], atm: [.030, .045, 1.3, 6], leaf: '#b4c6b4', stars: .55, expo: 1.35, sat: .66, con: 1.12, vig: .46, grain: .028, tint: [.95, 1.03, .97], shade: [0, .014, .008], lamp: '#e2ecb4' },
    { zen: '#0a070b', hor: '#43181a', gnd: '#080405', haze: '#321517', glow: ['#ff6a48', .55], sun: ['#ffa088', .95], elev: .36, cov: .55, cLit: ['#b8503e', .38], cAmb: ['#241318', .36], hs: ['#5a3a48', .46], hg: ['#1c1212', .26], fog: .012, fogSun: ['#c8483a', .46], atm: [.030, .045, 1.2, 5], leaf: '#b09088', stars: .4, expo: 1.35, sat: .98, con: 1.22, vig: .58, grain: .036, tint: [1.08, .92, .90], shade: [.018, 0, .003], lamp: '#ff7448' }
  ];
  const lin = h => new THREE.Color(h).convertSRGBToLinear();
  const isCol = v => (typeof v === 'string' && v[0] === '#') || (Array.isArray(v) && typeof v[0] === 'string');
  [DAY, NIGHT].forEach(set => set.forEach(s => Object.keys(s).forEach(k => { if (isCol(s[k])) s[k] = Array.isArray(s[k]) ? lin(s[k][0]).multiplyScalar(s[k][1]) : lin(s[k]); })));
  STOPS.forEach(s => { s.css = s.accent; s.accent = lin(s.accent); });
  function mix(A, B, f) { const o = {}; for (const k in A) { const a = A[k], b = B[k]; o[k] = a.isColor ? a.clone().lerp(b, f) : Array.isArray(a) ? a.map((v, j) => lerp(v, b[j], f)) : lerp(a, b, f); } return o; }
  function stopAt(set, t) { const x = clamp(t, 0, 1) * 3, i = Math.min(2, Math.floor(x)); return mix(set[i], set[i + 1], x - i); }
  /* The light for one stretch: tone first, then the time of day and the weather. */
  function lookFor(t, when, weather, under, place) {
    let k = stopAt(when === 'night' ? NIGHT : DAY, when === 'day' && t < 1 / 3 ? Math.pow(t * 3, 2.4) / 3 : t); // a sunny day stays blue for longer
    if (when === 'dusk') k = mix(k, DAY[1], .72 * (1 - smooth(.7, 1, t) * .5));
    k.night = when === 'night' ? 1 : 0; k.wet = weather === 'rain' || weather === 'storm' ? 1 : 0; k.disc = 1; k.snow = weather === 'snow' || place === 'snow' ? 1 : 0; k.blood = when === 'night' ? smooth(.72, 1, t) : 0; k.wind = lerp(.26, .42, t) * (weather === 'storm' ? 1.9 : k.wet ? 1.3 : 1);
    const grey = (c, a) => { const l = c.r * .3 + c.g * .5 + c.b * .2; c.lerp(new THREE.Color(l * .92, l * 1, l * 1.1), a); return c; };
    if (k.wet || weather === 'fog' || weather === 'snow') {
      const a = weather === 'fog' ? .55 : .7; ['zen', 'hor', 'haze', 'cLit', 'cAmb', 'hs'].forEach(c => grey(k[c], a)); k.zen.lerp(k.hor, .45); k.hor.multiplyScalar(k.wet ? .72 : .92); k.haze.multiplyScalar(k.wet ? .74 : .95);
      k.sun.multiplyScalar(k.wet ? .28 : .42); k.glow.multiplyScalar(.35); k.fogSun.copy(k.haze).multiplyScalar(1.12); k.cov = Math.max(k.cov, .94); k.stars = 0; k.disc = .15; k.cLit.multiplyScalar(k.wet ? .55 : .8); k.hs.multiplyScalar(k.wet && k.night ? 2.1 : 1.12); if (k.wet && k.night) { k.sun.multiplyScalar(2.2); k.hor.multiplyScalar(1.6); k.haze.multiplyScalar(1.5); k.cAmb.multiplyScalar(1.7); }
      k.fog = k.fog * 1.4 + (weather === 'fog' ? .034 : k.wet ? .008 : .007); if (weather === 'fog') { k.atm = [.02, .05, 1.8, 8]; k.zen.copy(k.haze).multiplyScalar(.92); k.hor.copy(k.haze); k.cov = 0; } if (weather === 'snow' && !k.night) { k.cLit.multiplyScalar(1.6); k.cAmb.multiplyScalar(1.9); k.hor.multiplyScalar(1.15); k.haze.multiplyScalar(1.05); } k.sat *= .9;
    }
    if (place === 'snow') { k.hg.copy(k.hs).multiplyScalar(.55); k.sun.multiplyScalar(.86); k.hs.multiplyScalar(.86); }
    if (place === 'desert' || place === 'beach') { k.hg.lerp(lin('#c8a878').multiplyScalar(k.night ? .16 : .5), .6); if (place === 'desert') k.haze.lerp(lin('#e8c79a').multiplyScalar(k.night ? .1 : .9), .35); }
    if (place === 'space') { k.zen.setRGB(.0012, .0016, .004); k.hor.setRGB(.002, .0024, .006); k.haze.copy(k.hor); k.gnd.copy(k.hor); k.cov = 0; k.stars = 1.7; k.fog = 0; k.atm = [.02, 0, 1, 5]; k.sun.copy(lin('#fff1de')).multiplyScalar(2.4); k.elev = .32; k.hs.setRGB(.03, .04, .07); k.hg.setRGB(.015, .015, .02); k.expo = 1.15; k.disc = 0; k.night = 1; k.blood = 0; k.glow.multiplyScalar(.12); }
    if (place === 'void') { k.zen.multiplyScalar(.08); k.hor.multiplyScalar(.12); k.haze.multiplyScalar(.14); k.gnd.multiplyScalar(.05); k.cov = 0; k.stars = 0; k.disc = 0; k.sun.multiplyScalar(.05); k.fogSun.multiplyScalar(.2); k.glow.multiplyScalar(.2); k.fog = .02; k.hs.multiplyScalar(.4); }
    if (under) { const dk = k.night ? .22 : 1; k.zen = lin('#2f9fc0').multiplyScalar(dk * .8); k.hor = lin('#0f5a7c').multiplyScalar(dk); k.haze = lin('#0e567a').multiplyScalar(dk * .85); k.gnd = lin('#083348').multiplyScalar(dk); k.fogSun = lin('#2f94b4').multiplyScalar(dk); k.glow.multiplyScalar(.15); k.cov = 0; k.stars = 0; k.disc = 0; k.fog = .040; k.atm = [0, 0, 1, 4]; k.sun = lin('#bfe9f2').multiplyScalar(dk * 1.5); k.hs = lin('#4fb0cc').multiplyScalar(dk * .8); k.hg = lin('#1c5468').multiplyScalar(dk * .5); k.elev = 1.15; k.leaf = lin('#9cc4bc'); }
    return k;
  }
  const toneAt = t => { const x = clamp(t, 0, 1) * 3, i = Math.min(2, Math.floor(x)); return { t, accent: STOPS[i].accent.clone().lerp(STOPS[i + 1].accent, x - i), css: STOPS[Math.round(x)].css }; };

  /* ---------- The view on the page ---------- */
  const CSS = `.dw{container-type:size;position:relative;width:100%;height:100%;overflow:hidden;background:#000;user-select:none;-webkit-user-select:none;border-radius:inherit}
.dw canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.dw .dw-c{touch-action:none;cursor:pointer}
.dw .dw-ov{pointer-events:none}
.dw-cap{position:absolute;left:50%;bottom:17%;transform:translate(-50%,8px);width:min(88%,720px);text-align:center;color:#fff;font:400 clamp(15px,2.5vw,27px)/1.32 Alegreya,Georgia,serif;text-shadow:0 1px 3px rgba(0,0,0,.85),0 2px 18px rgba(0,0,0,.7);opacity:0;pointer-events:none;text-wrap:balance}
.dw-cap.on{animation:dwcap 5s ease forwards}
@keyframes dwcap{0%{opacity:0;transform:translate(-50%,8px)}12%,80%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,0)}}
.dw-hint{position:absolute;left:50%;bottom:5.5%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;color:#fff;pointer-events:none;font:14px/1.3 "Noto Sans",system-ui,sans-serif;text-shadow:0 1px 6px rgba(0,0,0,.8);white-space:nowrap}
.dw-hint kbd{font:600 13px/1 "Noto Sans",system-ui,sans-serif;border:1px solid rgba(255,255,255,.55);border-bottom-width:3px;border-radius:7px;padding:7px 22px 6px;background:rgba(10,14,24,.38);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:dwpress 2.6s ease-in-out infinite}
@keyframes dwpress{0%,60%,100%{transform:none}72%{transform:translateY(2px)}}
.dw-hint p{margin:0;opacity:.9}
.dw-hint[hidden]{display:none}
.dw-bar{position:absolute;left:0;right:0;top:0;height:2px;background:rgba(255,255,255,.08);pointer-events:none}
.dw-bar i{display:block;height:100%;width:0;background:var(--dw-acc,#ffd36b)}
.dw-veil{position:absolute;inset:0;display:grid;place-items:center;background:radial-gradient(120% 90% at 50% 40%,#1b2740 0%,#0a0f1c 60%,#05070d 100%);color:#e9eefb;pointer-events:none;opacity:1;transition:opacity .9s ease}
.dw-veil.off{opacity:0}
.dw-veil div{text-align:center;font:400 clamp(15px,2.2vw,21px)/1.4 Alegreya,Georgia,serif}
.dw-veil i{display:block;width:150px;height:2px;margin:12px auto 0;background:rgba(255,255,255,.14);border-radius:2px;overflow:hidden}
.dw-veil i b{display:block;height:100%;width:0;background:var(--dw-acc,#ffd36b);transition:width .3s}
.dw-wake{position:absolute;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.5);text-align:center;color:#fff}
.dw-wake[hidden]{display:none}
.dw-wake p{font:400 clamp(17px,2.8vw,28px)/1.3 Alegreya,Georgia,serif;margin:0 0 14px;padding:0 16px}
.dw-wake button{font:500 14px "Noto Sans",system-ui,sans-serif;color:#fff;background:rgba(10,14,24,.45);border:1px solid var(--dw-acc,#ffd36b);border-radius:999px;padding:8px 18px;cursor:pointer}
.dw-tag{position:absolute;left:10px;top:10px;font:600 11px "Noto Sans",system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--dw-acc,#ffd36b);background:rgba(10,14,24,.42);border-radius:999px;padding:3px 9px;pointer-events:none}
.dw-tag:empty{display:none}
.dw .touch{display:none}
@media (pointer:coarse){.dw .touch{display:inline}.dw .keys{display:none}}
@container (max-width:560px){.dw-hint p{display:none}.dw-hint kbd{padding:6px 18px 5px}}
@media (prefers-reduced-motion:reduce){.dw-cap.on{animation:none;opacity:1;transform:translate(-50%,0)}.dw-hint kbd{animation:none}}
.dw-look{position:absolute;right:var(--dw-look-r,12px);bottom:var(--dw-look-b,12px);display:grid;grid-template-columns:repeat(3,28px);grid-template-rows:repeat(3,28px);gap:1px;opacity:.34;transition:opacity .25s;z-index:2}
.dw:hover .dw-look{opacity:.5}.dw .dw-look:hover,.dw .dw-look.on,.dw-look:focus-within{opacity:1}
.dw-look button{all:unset;box-sizing:border-box;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:rgba(10,14,24,.36);border:1px solid rgba(255,255,255,.22);color:#fff;font:600 10px/1 system-ui,sans-serif;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent}
.dw-look button:hover{background:rgba(255,255,255,.18)}
.dw-look button.on{background:var(--dw-acc,#ffd36b);color:#111;border-color:var(--dw-acc,#ffd36b)}
.dw-look button:focus-visible{outline:2px solid var(--dw-acc,#ffd36b);outline-offset:2px}
.dw-look [data-k=ArrowUp]{grid-area:1/2}.dw-look [data-k=ArrowLeft]{grid-area:2/1}.dw-look [data-c]{grid-area:2/2;font-size:8px}.dw-look [data-k=ArrowRight]{grid-area:2/3}.dw-look [data-k=ArrowDown]{grid-area:3/2}
.dw-look[hidden]{display:none}
@media (pointer:coarse){.dw-look{opacity:.5;grid-template-columns:repeat(3,34px);grid-template-rows:repeat(3,34px)}.dw-look button{width:34px;height:34px}}
.dwslot{position:relative;aspect-ratio:16/10;border-radius:16px;overflow:hidden;background:#05060f;border:1px solid rgba(255,255,255,.12)}
.dwslot .dw-poster{position:absolute;inset:0;display:grid;place-items:center;border:0;color:#fff;font:500 15px "Noto Sans",system-ui,sans-serif;cursor:pointer;width:100%}`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const root = document.createElement('div'); root.className = 'dw';
  root.innerHTML = '<canvas class="dw-c" aria-label="First-person dream. Hold Space, or touch and hold, to move forward. Arrow keys, or drag, to look around."></canvas><canvas class="dw-ov" aria-hidden="true"></canvas>' +
    '<div class="dw-bar" aria-hidden="true"><i></i></div><div class="dw-tag"></div><div class="dw-cap" role="status" aria-live="polite"></div>' +
    '<div class="dw-hint"><kbd><span class="keys">Space</span><span class="touch">Hold</span></kbd><p><span class="keys">Hold to walk. Arrow keys look around.</span><span class="touch">Touch and hold to walk. Drag to look around.</span></p></div>' +
    '<div class="dw-look" role="group" aria-label="Look around"><button type="button" tabindex="-1" data-k="ArrowUp" aria-label="Look up" title="Look up (arrow up)">&#9650;</button><button type="button" tabindex="-1" data-k="ArrowLeft" aria-label="Look left" title="Look left (arrow left)">&#9664;</button><button type="button" tabindex="-1" data-c aria-label="Look straight ahead" title="Look straight ahead">&#9679;</button><button type="button" tabindex="-1" data-k="ArrowRight" aria-label="Look right" title="Look right (arrow right)">&#9654;</button><button type="button" tabindex="-1" data-k="ArrowDown" aria-label="Look down" title="Look down (arrow down)">&#9660;</button></div>' +
    '<div class="dw-veil"><div>The dream is forming<i><b></b></i></div></div>' +
    '<div class="dw-wake" hidden><div><p></p><button type="button">Dream it again</button></div></div>';
  const q = s => root.querySelector(s);
  const canvas = q('.dw-c');

  /* ---------- Renderer and the finished picture ---------- */
  const QS = new URLSearchParams(location.search);
  const LOW = QS.get('dw') === 'low' || (QS.get('dw') !== 'high' && (matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700 || (navigator.hardwareConcurrency || 8) <= 4));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const PIXELS = LOW ? 1.0e6 : 2.6e6, basePR = () => Math.min(devicePixelRatio, 2, Math.sqrt(PIXELS / Math.max(1, root.clientWidth * root.clientHeight)));
  let prScale = 1, perfT = 0, perfN = 0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(64, 1, .06, 2200);
  const gl2 = renderer.capabilities.isWebGL2, HDR = gl2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
  const rtOpt = { type: HDR ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const AO = gl2 && !LOW, rt = new THREE.WebGLRenderTarget(4, 4, Object.assign({}, rtOpt, { depthBuffer: true, samples: gl2 ? (LOW ? 2 : 4) : 0 }));
  if (AO) { rt.depthTexture = new THREE.DepthTexture(4, 4); rt.depthTexture.type = THREE.UnsignedIntType; rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; }
  const target = o => new THREE.WebGLRenderTarget(4, 4, Object.assign({}, rtOpt, o || {})), bl = [0, 1, 2, 3, 4].map(() => target()), bu = [0, 1, 2, 3].map(() => target()), rays = target(), ao = [target({ type: THREE.UnsignedByteType }), target({ type: THREE.UnsignedByteType })];
  const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const pass = (fs, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });
  const v2 = () => ({ value: new THREE.Vector2() });
  // bloom: bright parts, softened over five sizes
  const brightM = pass(`uniform sampler2D tD;uniform float th;uniform vec2 px;varying vec2 vUv;
    vec3 g(vec2 o){vec3 c=min(texture2D(tD,vUv+px*o).rgb,vec3(24.));return c/(1.+max(c.r,max(c.g,c.b))*.12);}
    void main(){vec3 c=(g(vec2(-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.)))*.25;float l=max(c.r,max(c.g,c.b));float k=clamp(l-th+.4,0.,.8);k=k*k*.78;gl_FragColor=vec4(c*max(k,l-th)/max(l,1e-4),1.);}`, { tD: { value: null }, th: { value: 1 }, px: v2() });
  const downM = pass(`uniform sampler2D tD;uniform vec2 px;varying vec2 vUv;
    void main(){vec3 c=texture2D(tD,vUv).rgb*4.;c+=texture2D(tD,vUv-px).rgb;c+=texture2D(tD,vUv+px).rgb;c+=texture2D(tD,vUv+vec2(px.x,-px.y)).rgb;c+=texture2D(tD,vUv-vec2(px.x,-px.y)).rgb;gl_FragColor=vec4(c/8.,1.);}`, { tD: { value: null }, px: v2() });
  const upM = pass(`uniform sampler2D tD,tA;uniform vec2 px;varying vec2 vUv;
    void main(){vec3 c=texture2D(tD,vUv+vec2(-px.x*2.,0.)).rgb;c+=texture2D(tD,vUv+vec2(-px.x,px.y)).rgb*2.;c+=texture2D(tD,vUv+vec2(0.,px.y*2.)).rgb;c+=texture2D(tD,vUv+px).rgb*2.;
      c+=texture2D(tD,vUv+vec2(px.x*2.,0.)).rgb;c+=texture2D(tD,vUv+vec2(px.x,-px.y)).rgb*2.;c+=texture2D(tD,vUv+vec2(0.,-px.y*2.)).rgb;c+=texture2D(tD,vUv-px).rgb*2.;
      gl_FragColor=vec4(c/12.+texture2D(tA,vUv).rgb,1.);}`, { tD: { value: null }, tA: { value: null }, px: v2() });
  // light shafts from the sun or the moon
  const raysM = pass(`uniform sampler2D tD;uniform vec2 sp;uniform float dens;varying vec2 vUv;
    void main(){float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));vec2 dv=(vUv-sp)*dens/32.;vec2 uv=vUv-dv*j;float w=1.;vec3 c=vec3(0.);
      for(int i=0;i<32;i++){uv-=dv;c+=texture2D(tD,uv).rgb*w;w*=.945;}gl_FragColor=vec4(c/15.,1.);}`, { tD: { value: null }, sp: v2(), dens: { value: .85 } });
  // soft contact shadows where things meet (ambient occlusion), from the depth picture
  const DEPTH = 'uniform sampler2D tZ;uniform vec2 uNF;vec2 onPx(vec2 uv){vec2 rs=vec2(textureSize(tZ,0));return(floor(uv*rs+.25)+.5)/rs;}float vz(vec2 uv){float z=texture2D(tZ,onPx(uv)).x;return uNF.x*uNF.y/((uNF.y-uNF.x)*z-uNF.y);}';
  const aoM = pass(`${DEPTH}uniform vec2 uK,px;uniform float R;varying vec2 vUv;
    vec3 vp(vec2 uv){uv=onPx(uv);float z=vz(uv);return vec3((uv*2.-1.)*uK*-z,z);}
    void main(){vec3 p=vp(vUv);if(-p.z>70.){gl_FragColor=vec4(1.);return;}
      vec3 r1=vp(vUv+vec2(px.x,0.))-p,l1=p-vp(vUv-vec2(px.x,0.)),u1=vp(vUv+vec2(0.,px.y))-p,d1=p-vp(vUv-vec2(0.,px.y));
      vec3 dx=abs(r1.z)<abs(l1.z)?r1:l1,dy=abs(u1.z)<abs(d1.z)?u1:d1;vec3 n=normalize(cross(dx,dy));
      float rot=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.28318;float Rw=R*(1.+max(0.,-p.z-6.)*.05);vec2 sr=vec2(Rw/uK.x,Rw/uK.y)*.5/-p.z;sr*=min(1.,.22/max(sr.x,sr.y));
      float a=0.;for(int i=0;i<12;i++){float t=(float(i)+.5)/12.;float an=rot+float(i)*2.39996;vec2 q=vUv+vec2(cos(an),sin(an))*sr*t;vec3 v=vp(q)-p;float d2=dot(v,v);float f=max(0.,1.-d2/(Rw*Rw));a+=f*f*max(0.,dot(v,n)-.012+p.z*.0025)/(sqrt(d2)+.004);}
      a=1.-a/12.*2.6;gl_FragColor=vec4(vec3(mix(clamp(a,0.,1.),1.,smoothstep(28.,60.,-p.z))),1.);}`, { tZ: { value: rt.depthTexture || null }, uNF: v2(), uK: v2(), px: v2(), R: { value: .7 } });
  const aoBlurM = pass(`${DEPTH}uniform sampler2D tD;uniform vec2 px;varying vec2 vUv;
    void main(){float z=vz(vUv),s=0.,w=0.;for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 q=vUv+(vec2(float(x),float(y))+.5)*px;float k=1./(.02+abs(vz(q)-z)*4./max(1.,-z*.12));s+=texture2D(tD,q).r*k;w+=k;}gl_FragColor=vec4(vec3(s/w),1.);}`, { tD: { value: null }, tZ: { value: rt.depthTexture || null }, uNF: v2(), px: v2() });
  const post = pass(`uniform sampler2D tD,tB,tR,tO;uniform float sat,con,vig,grain,time,flash,red,dark,ab,expo,bloom,shafts,uAO;uniform vec3 tint,shade,flashCol,shaftCol;varying vec2 vUv;
      float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec3 film(vec3 c){const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=A*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(B*c,0.,1.);}
      void main(){vec2 uv=vUv,dc=uv-.5;float d=length(dc);
        vec3 c;if(ab>.0002){c.r=texture2D(tD,uv+dc*ab).r;c.g=texture2D(tD,uv).g;c.b=texture2D(tD,uv-dc*ab).b;}else c=texture2D(tD,uv).rgb;
        c=min(c,vec3(60.));if(uAO>0.){float o=texture2D(tO,uv).r;float l=dot(c,vec3(.3,.6,.1))*expo;c*=mix(1.,o,uAO*(1.-smoothstep(.5,2.2,l)*.7));}
        c+=texture2D(tB,uv).rgb*bloom;c+=texture2D(tR,uv).rgb*shaftCol*shafts;
        c=film(c*expo*1.55);c=mix(c*12.92,1.055*pow(max(c,vec3(.0031308)),vec3(.41667))-.055,step(vec3(.0031308),c));
        float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,sat);c=(c-.45)*con+.45;c*=tint;c+=shade*(1.-l)*(1.-l);
        c*=1.-vig*smoothstep(.22,.86,d);
        float n=h(gl_FragCoord.xy+floor(fract(time*3.7)*vec2(911.,577.)));c+=(n-.5)*grain*(1.2-l);
        float edge=smoothstep(.28,.72,d+(h(floor(uv*40.)+floor(time*6.))-.5)*.06);
        c=mix(c,vec3(.30,0.,.012)*(.6+.4*n),clamp(red*edge,0.,1.));
        c=mix(c,vec3(0.),dark);c=mix(c,flashCol,flash);
        gl_FragColor=vec4(clamp(c,0.,1.),1.);}`, {
      tD: { value: rt.texture }, tB: { value: bu[0].texture }, tR: { value: rays.texture }, tO: { value: ao[1].texture }, uAO: { value: 0 }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0 }, grain: { value: 0 },
      tint: { value: new THREE.Vector3(1, 1, 1) }, shade: { value: new THREE.Vector3() }, time: { value: 0 }, flash: { value: 0 }, flashCol: { value: new THREE.Vector3(1, 1, 1) },
      red: { value: 0 }, dark: { value: 0 }, ab: { value: 0 }, expo: { value: 1 }, bloom: { value: .3 }, shafts: { value: 0 }, shaftCol: { value: new THREE.Color(1, .9, .7) }
    });
  const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post); quad.frustumCulled = false; postScene.add(quad);
  function blit(mat, to) { quad.material = mat; renderer.setRenderTarget(to); renderer.render(postScene, postCam); }

  // the light: sky and ground light, the sun or the moon with shadows, a few lamps, and one lamp that throws shadows indoors
  scene.fog = new THREE.FogExp2(0, .002);
  const A = window.DWArt(renderer, { low: LOW, scene, msaa: gl2 });
  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1); scene.add(sun, sun.target); sun.castShadow = true; sun.shadow.mapSize.setScalar(LOW ? 1024 : 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .05;
  const bulbs = [0, 1, 2, 3].map(() => { const p = new THREE.PointLight(0xffffff, 0, 10, 1.7); scene.add(p); return p; });
  const spot = new THREE.SpotLight(0xffffff, 0, 9, 1.25, .85, 1.5); spot.castShadow = true; spot.shadow.mapSize.setScalar(LOW ? 512 : 1024); spot.shadow.bias = -.002; spot.shadow.normalBias = .02; spot.shadow.camera.near = .15; scene.add(spot, spot.target);

  /* ---------- Canvas-drawn textures ---------- */
  function tex(w, h, draw, rep, mask) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } if (!mask) t.encoding = THREE.sRGBEncoding;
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
  T.flame = tex(128, 256, (g) => {
    const r = g.createRadialGradient(64, 190, 4, 64, 170, 110); r.addColorStop(0, 'rgba(255,255,220,1)'); r.addColorStop(.25, 'rgba(255,200,80,.95)'); r.addColorStop(.6, 'rgba(255,90,20,.55)'); r.addColorStop(1, 'rgba(255,40,0,0)');
    g.fillStyle = r; g.beginPath(); g.moveTo(64, 0); g.bezierCurveTo(100, 90, 128, 150, 110, 210); g.quadraticCurveTo(64, 260, 18, 210); g.bezierCurveTo(0, 150, 30, 90, 64, 0); g.fill();
  });
  T.glyphs = tex(512, 512, (g) => { g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#222'; g.font = '30px serif'; const ch = 'ꙮᚠᛟ⍟⌘ꝏ☍⟁⧖ꖴᘐᗣᕦᔕ⨀⩫ꕥ'; for (let y = 60; y < 500; y += 44) { let s = ''; for (let i = 0; i < 16; i++) s += ch[Math.floor(Math.random() * ch.length)]; g.fillText(s, 30, y); } g.strokeStyle = '#a00'; g.lineWidth = 3; g.strokeRect(10, 10, 492, 492); });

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
  const fx = { shake: 0, red: 0, flash: 0, flashCol: [1, 1, 1], dark: 0, ab: 0, lockMove: false, camY: 0, pitch: 0, roll: 0, heart: 0, fogMul: 1, autoMove: false };
  T.beam = tex(64, 256, (g) => { const r = g.createLinearGradient(0, 0, 0, 256); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(.6, 'rgba(255,255,255,.25)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 256); const s2 = g.createLinearGradient(0, 0, 64, 0); s2.addColorStop(0, 'rgba(0,0,0,1)'); s2.addColorStop(.3, 'rgba(0,0,0,0)'); s2.addColorStop(.7, 'rgba(0,0,0,0)'); s2.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = s2; g.fillRect(0, 0, 64, 256); });
  T.board = tex(512, 256, (g) => { g.fillStyle = '#1f3a2c'; g.fillRect(0, 0, 512, 256); g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '56px Georgia, serif'; g.textAlign = 'center'; g.fillText('TIME IS UP', 256, 120); g.font = '28px Georgia, serif'; g.fillText('Question 1 of 40', 256, 180); });
  T.phone = tex(256, 480, (g) => { g.fillStyle = '#0c0c10'; g.fillRect(0, 0, 256, 480); g.fillStyle = '#2a2e38'; g.fillRect(14, 30, 228, 420); g.fillStyle = '#fff'; g.font = 'bold 34px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('No map', 128, 220); g.font = '22px system-ui, sans-serif'; g.fillStyle = '#ff6a6a'; g.fillText('No signal', 128, 262); g.strokeStyle = '#8890a0'; g.lineWidth = 3; g.beginPath(); g.arc(128, 140, 34, 0, 7); g.stroke(); g.fillStyle = '#8890a0'; g.font = 'bold 40px system-ui'; g.fillText('?', 128, 154); });
  T.stained = tex(128, 256, (g) => { const cs = ['#d8343a', '#3a6ee8', '#e8b73a', '#3aa64a', '#8a4ad8']; for (let y = 0; y < 256; y += 32) for (let x = 0; x < 128; x += 32) { g.fillStyle = pick(cs); g.fillRect(x, y, 32, 32); } g.strokeStyle = '#111'; g.lineWidth = 4; for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); } for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } });
  T.smile = tex(256, 128, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.arc(128, 20, 70, .5, Math.PI - .5); g.stroke(); });
  T.paper = tex(512, 660, (g) => { g.fillStyle = '#efe9da'; g.fillRect(0, 0, 512, 660); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(120,95,60,${rnd(.01, .05)})`; g.beginPath(); g.arc(rnd(0, 512), rnd(0, 660), rnd(1, 26), 0, 7); g.fill(); } g.fillStyle = '#2c2a33'; g.font = '27px Georgia,serif'; const ch = 'ꙮᚠᛟ⍟⌘ꝏ☍⟁⧖ꖴᘐᗣᕦᔕ⨀⩫ꕥ'; for (let y = 84; y < 620; y += 40) { let s = ''; const n = y > 580 ? 7 : 15; for (let i = 0; i < n; i++) s += ch[Math.floor(Math.random() * ch.length)] + (Math.random() < .2 ? ' ' : ''); g.fillText(s, 44, y); } });

  // Flipbook effects (8 x 8 frames, frame 1 top-left). Png files are served as they are.
  const FX = {}, FXINFO = { fire: { fps: 24 }, smoke: { fps: 20 }, rain_splash: { fps: 30, once: 1 }, blood_splatter: { fps: 30, once: 1 } }, flips = [];
  const fxBase = here ? new URL('../assets/fx/', here).href : 'assets/fx/';
  function loadFx() { const L = new THREE.TextureLoader(), only = window.DW_ONLY_FX; Object.keys(FXINFO).filter(id => !only || only.includes(id)).forEach(id => L.load(fxBase + id + '_8x8.png', t => { t.encoding = THREE.sRGBEncoding; t.repeat.set(1 / 8, 1 / 8); t.anisotropy = 4; FX[id] = t; })); }
  function flip(id, ph) { const t = FX[id].clone(); t.needsUpdate = true; const f = { t, id, t0: time, ph: ph || 0 }; flips.push(f); setFrame(t, 0); return f; }
  function setFrame(t, f) { t.offset.set((f % 8) / 8, 1 - (Math.floor(f / 8) + 1) / 8); }
  function runFlips() { for (let i = flips.length - 1; i >= 0; i--) { const f = flips[i], info = FXINFO[f.id]; let n = Math.floor((time - f.t0) * info.fps + f.ph * 64); if (info.once) { if (n >= 63) { n = 63; if (f.done) { flips.splice(i, 1); continue; } f.done = !f.restart; if (f.restart) { f.restart(); f.t0 = time; n = 0; } } } else n = ((n % 64) + 64) % 64; setFrame(f.t, n); } }

  /* ---------- Weather: rain, snow, splashes and small things in the air, all moved on the graphics card ---------- */
  const sky3 = { uTime: A.U.uTime, uWind: A.U.uWind, uCol: { value: new THREE.Color(1, 1, 1) }, uK: { value: 1 }, uH: { value: 800 } };
  const rain = (() => { const n = LOW ? 2600 : 6500, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const a = [Math.random(), Math.random(), Math.random()]; p.set(a, i * 6); p.set(a, i * 6 + 3); e[i * 2 + 1] = 1; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 1));
    const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: sky3, transparent: true, depthWrite: false, vertexShader: `attribute float aE;uniform float uTime;uniform vec3 uWind;varying float vA;void main(){vec3 b=vec3(22.,13.,22.);float sp=13.+position.x*5.;vec3 v=vec3(uWind.x*uWind.z*7.,-sp,uWind.y*uWind.z*7.);vec3 q=position*b+v*uTime+vec3(0.,0.,position.y*7.);q=mod(q-cameraPosition,b)+cameraPosition-b*.5;q+=v*aE*.034;vec4 mv=viewMatrix*vec4(q,1.);vA=smoothstep(11.,4.,-mv.z)*smoothstep(.4,1.4,-mv.z)*(1.-aE*.7);gl_Position=projectionMatrix*mv;}`, fragmentShader: 'uniform vec3 uCol;uniform float uK;varying float vA;void main(){gl_FragColor=vec4(uCol,vA*uK);}' })); m.frustumCulled = false; m.visible = false; m.renderOrder = 9; scene.add(m); return m; })();
  const snowfall = (() => { const n = LOW ? 1600 : 4200, p = new Float32Array(n * 3).map(() => Math.random()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: sky3, transparent: true, depthWrite: false, vertexShader: `uniform float uTime,uH;uniform vec3 uWind;varying float vA;void main(){vec3 b=vec3(26.,12.,26.);vec3 q=position*b;q.y-=uTime*(.7+position.z*.8);q.x+=uWind.x*uWind.z*uTime*2.4+sin(uTime*.9+position.y*50.)*.35;q.z+=uWind.y*uWind.z*uTime*2.4+cos(uTime*.8+position.x*50.)*.35;q=mod(q-cameraPosition,b)+cameraPosition-b*.5;vec4 mv=viewMatrix*vec4(q,1.);float d=-mv.z;vA=smoothstep(13.,8.,length(mv.xyz))*smoothstep(.25,.8,d);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(uH*.017*(.5+position.x)/max(d,.2),1.2,uH*.03);}`, fragmentShader: 'uniform vec3 uCol;uniform float uK;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(uCol*1.3+vec3(.10,.11,.13),smoothstep(1.,.25,r)*vA*min(1.,uK*2.1));}' })); m.frustumCulled = false; m.visible = false; m.renderOrder = 9; scene.add(m); return m; })();
  const splashes = []; function makeSplashes() { if (splashes.length || !FX.rain_splash) return; for (let i = 0; i < (LOW ? 18 : 40); i++) { const m = new THREE.SpriteMaterial({ map: null, transparent: true, depthWrite: false, opacity: .55 }); const sp = new THREE.Sprite(m); sp.scale.set(.32, .32, 1); sp.visible = false; sp.userData.noCast = 1; scene.add(sp); const f = flip('rain_splash', Math.random()); m.map = f.t; f.restart = () => { sp.position.set(camera.position.x + rnd(-5, 5), .09, camera.position.z - rnd(-1, 9)); }; f.restart(); splashes.push(sp); } }
  const motes = A.motes(LOW ? 220 : 520); scene.add(motes);
  const petals = A.drift(LOW ? 90 : 240); petals.visible = false; scene.add(petals);

  // fire: animated noise flames, white-hot at the root
  const fireU = { time: A.U.uTime };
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

  /* ===================== THE DREAM, BUILT FROM ITS SCRIPT =====================
     A script is a list of beats (see js/script.js). Each beat becomes one stretch of the walk:
     its place, its people, its things and its event, in the order the dream tells them.
     Stretches are joined by a short fade, the way dreams cut from one place to the next. */
  const C = lin, B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const M = (color, o) => A.plain(color, o);
  const add = (g, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const glowMat = (color, k, o) => new THREE.MeshBasicMaterial(Object.assign({ color: C(color).multiplyScalar(k) }, o || {}));
  const E = { THREE, A, T, tex, decal, lerp, clamp, smooth, rnd, pick, C, B, M, add, glowMat, LOW, EYE, scene, camera, renderer, get time() { return time; }, get look() { return cur && cur.look; } };
  const cast = window.DWCast(E), { thing, makeActor, animateActor, faceTo, dreamObject, snakeChain } = cast; E.cast = cast;
  const places = window.DWPlaces(E);

  const LEN = { fly: 56, chase: 44, brakes_fail: 60, fall: 24, wave: 34, paralysis: 12, gasp: 12, lost: 34, fire: 32, teeth: 26, naked: 26, door_opens: 26 };
  const ROOMS = { bedroom: 9, kitchen: 9, bathroom: 7.5, house: 12, classroom: 13, office: 14, party: 15, shop: 14, train: 18, hospital: 20 };
  const lenOf = b => LEN[b.event] || (b.place === 'car' ? 50 : ROOMS[b.place] || 26);
  const isOn = a => ['approach', 'hand_over', 'touch', 'hug', 'talk', 'fight', 'smile', 'wave'].includes(a);
  function needFiles(b) { const n = places.needs(b), c = cast.needs(b); A.need(n.sets.concat(c.sets), n.models.concat(c.models), n.files); }

  // a flame picture without its faint square edge; it thins out when it is right in front of you
  const flameMat = map => A.hook(new THREE.SpriteMaterial({ map, color: new THREE.Color(4.2, 3.2, 2.4), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), 'flame', sh => { sh.vertexShader = 'varying float vFz;\n' + sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvFz=-mvPosition.z;'); sh.fragmentShader = 'varying float vFz;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'vec4 fl=texture2D(map,vUv);fl.rgb=max(fl.rgb-.05,0.)*1.05*smoothstep(.4,1.8,vFz);diffuseColor*=fl;'); });
  const bb = new THREE.Box3();
  // the nearest floor spot that no furniture stands on
  function freeSpot(P, x, z, r, W) {
    const hit = (a, b) => (P.solid || []).some(q => a > q[0] - r && a < q[1] + r && b > q[2] - r && b < q[3] + r); if (!hit(x, z)) return [x, z]; let best = null, bd = 1e9;
    for (let dz = -2.4; dz <= 2.4; dz += .3) for (let a = -W; a <= W + .01; a += .15) { if (Math.abs(a) < .42) continue; const d = (a - x) * (a - x) * 1.6 + dz * dz; if (d < bd && !hit(a, z + dz)) { bd = d; best = [a, z + dz]; } }
    return best || [x, z];
  }

  /* ---------- One beat = one stretch of the walk ---------- */
  function buildBeat(b, i, z0, len) {
    const g = new THREE.Group(); g.position.z = z0; A.seedLand(3 + i * 7 + b.place.length);
    const P = places.build(b, g, len), hAt = g.userData.hAt || (() => 0), wAt = z => P.hall && z > P.hall.z ? P.hall.W : P.W;
    const seg = { b, i, z0, len, g, P, actors: [], props: [], ev: {}, speed: b.slow ? P.speed * .5 : P.speed };
    // People
    let n = 0;
    (b.people || []).forEach(p => {
      if (p.who === 'bird') { seg.birds = true; return; }
      if (p.who === 'fish') { b.event = b.event === 'walk' ? 'fish' : b.event; return; }
      if (p.who === 'snake') { if (!(b.things || []).some(t => t.what === 'snake')) (b.things = b.things || []).push({ what: 'snake', color: p.color }); return; }
      const count = p.who === 'crowd' ? Math.min(P.seats ? P.seats.length : 99, (b.place === 'train' ? 14 : b.place === 'classroom' ? 14 : 18)) * (LOW ? .6 : 1) | 0 : 1;
      for (let k = 0; k < count; k++) {
        const pp = Object.assign({}, p); if (p.who === 'crowd') { pp.who = ['stranger', 'friend', 'sister', 'father', 'mother', 'boss', 'brother', 'child', 'grandfather', 'partner'][k % 10]; pp.color = null; pp.crowd = true; }
        const a = makeActor(pp); a.ph = rnd(0, 6); a.crowd = p.who === 'crowd'; a.do = p.do || 'stand';
        let x, z, y = 0;
        if (a.do === 'chase') { x = 0; z = 6; a.g.visible = false; seg.chaser = a; }
        else if (a.crowd) {
          if (P.seats) { const s = P.seats[k]; x = s.x; z = s.z; y = s.y; a.sit = s.sit !== false; a.seatRy = s.ry; a.desk = s.desk; }
          else { z = -rnd(len * .25, len * .9); const W = P.indoor ? wAt(z) - .5 : 9; x = (k % 2 ? 1 : -1) * rnd(Math.min(1.4, W), W); }
        } else {
          z = -len * (.45 + .12 * n); const W = P.indoor ? Math.min(1.1, wAt(z) - .45) : 2.2; x = (n % 2 ? 1 : -1) * W * rnd(.62, 1); n++;
          if (a.do === 'cook' && P.stove) { x = P.stove.position.x - Math.sign(P.stove.position.x || 1) * .75; z = P.stove.position.z; if (!P.stove.position.x) { x = 0; z += .85; } a.cookAt = P.stove.position; }
          if (a.do === 'lie' && P.bed) { x = P.bed.position.x; z = P.bed.position.z; a.lying = true; }
          if (isOn(a.do) || ['touch', 'hand_over', 'approach', 'hug', 'fight'].includes(b.event)) { x = .3; z = Math.min(z, -len * .62); a.comes = true; }
          else if (!a.lying && a.do !== 'cook') [x, z] = freeSpot(P, x, z, .42, P.indoor ? wAt(z) - .4 : 3);
        }
        if (!P.indoor && !a.lying && !P.seats) y = Math.max(hAt(x, z), P.shore != null && -z > P.shore - 1 ? -.3 : -9);
        if (a.lying) y = P.bed ? P.bed.userData.top || .6 : .2;
        a.home = new THREE.Vector3(x, y, z); a.g.position.copy(a.home); cast.setPose(a);
        if (a.do === 'ignore') a.g.rotation.y = rnd(0, 6.28);
        if (a.seatRy != null) a.g.rotation.y = a.seatRy;
        g.add(a.g); seg.actors.push(a);
      }
    });
    // Things
    const side = [1, -1]; let si = 0;
    (b.things || []).forEach(t => {
      if (['moon', 'sun', 'stars', 'fire', 'water', 'teeth', 'fish'].includes(t.what)) { if (t.what === 'moon' || t.what === 'sun') seg.orb = t.what; if (t.what === 'stars') seg.stars = 1; return; }
      if (t.what === 'snake') { if (seg.snake) return; const sn = snakeChain(t.color || (b.event === 'snake' && b.calm ? '#e8b73a' : null)); g.add(sn.g); seg.snake = sn; sn.onBed = !!(t.on === 'bed' || (P.bed && b.place === 'bedroom')); return; }
      if (t.what === 'bridge' && (b.place === 'road' || b.place === 'car' || b.place === 'bridge')) return;
      if ((P.has || []).includes(t.what) || (t.what === 'bed' && P.bed) || (t.what === 'mirror' && P.mirror) || (t.what === 'stove' && P.stove) || (t.what === 'clock' && P.clock)) return;
      if (t.what === 'baby') { seg.baby = true; return; }
      const m = t.name ? dreamObject(t) : thing(t.what, t.color); if (!m) return;
      let z = -len * (.35 + .1 * (si % 5)), y = 0, up = 0; const WZ = wAt(z); let x = side[si % 2] * (P.indoor ? Math.min(1.25, WZ - .55) : 2.4 + (t.name && t.height > 2 ? Math.min(6, t.height) : 0)); si++;
      if (t.what === 'door' && !P.indoor) { x = 0; z = -len * .82; seg.door = m; }
      else if (t.what === 'door') { x = 0; z = P.endZ != null ? P.endZ + .04 : -len + .02 - 1; seg.door = m; if (P.endDoor) P.endDoor.visible = false; }
      if (t.what === 'mirror') { x = 0; up = 1.45; z = -len * .8; seg.mirror2 = m; }
      if (t.what === 'key') { up = 1.3; seg.key = m; x = .4; z = -len * .6; }
      if (t.what === 'phone') { seg.phone = m; m.visible = false; }
      if (t.what === 'paper') { seg.paper = m; m.visible = false; }
      if (t.what === 'clock') { if (P.indoor) { up = Math.min(2.2, P.H - .5); x = (WZ - .06) * Math.sign(x); m.rotation.y = -Math.sign(x) * Math.PI / 2; } else up = 1.8; }
      if (t.what === 'window' && P.indoor) { up = 1.5; x = (WZ - .04) * Math.sign(x); m.rotation.y = -Math.sign(x) * Math.PI / 2; }
      if (['ring', 'letter', 'money', 'knife', 'book', 'food', 'bottle', 'cake', 'candle', 'computer'].includes(t.what)) { const tb = thing('table'); tb.position.set(x, P.indoor ? 0 : hAt(x, z), z); if (P.indoor) tb.rotation.y = Math.PI / 2; g.add(tb); up = tb.userData.top || .76; }
      if (t.what === 'car' && !P.indoor) { x = 2.6 * Math.sign(x); }
      if (t.what === 'house' && !P.indoor) { x = b.place === 'river' ? 16 : 12 * side[si % 2]; m.rotation.y = -Math.sign(x) * Math.PI / 2; }
      if (t.what === 'tree' && !P.indoor) x = 5.5 * Math.sign(x);
      if (t.what === 'boat' && P.waterY != null) { x = P.boatX == null ? 6 : P.boatX; up = P.waterY; m.rotation.y = .5; } else if (!P.indoor && !(b.place === 'sea' && t.what === 'boat')) y = hAt(x, z);
      if (!P.indoor && !up && t.what !== 'door') { bb.setFromObject(m); if (bb.max.y - bb.min.y < .75) { x = .95 * Math.sign(x); y = hAt(x, z); } } // small things lie beside the path, not lost in the grass
      if (!up && t.what !== 'door' && P.solid.length && m.userData.size !== 0) { bb.setFromObject(m); const w = Math.min(1.2, Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2); [x, z] = freeSpot(P, x, z, w, P.indoor ? Math.max(.6, WZ - w) : 5); if (!P.indoor) y = m.position.y || y; }
      m.position.set(x, y + up, z); g.add(m); seg.props.push(m); if (m.userData.lamp) P.lamps.push(Object.assign({ x, z, y: y + m.userData.lamp.h }, m.userData.lamp));
    });
    if (seg.birds || b.event === 'fly') { seg.flock = []; for (let k = 0; k < 24; k++) { const m = cast.bird(); m.userData.o = { ox: rnd(-9, 9), oy: rnd(-2, 5), oz: rnd(-22, -6), ph: rnd(0, 6) }; g.add(m); seg.flock.push(m); } }
    // Event set-up
    const e = b.event, fireC = C(b.fireColor || '#ff5a14');
    if (e === 'fire') { seg.flames = [];
      const fm = new THREE.ShaderMaterial({ uniforms: { time: fireU.time, col: { value: fireC.clone().multiplyScalar(1.6) }, k: { value: P.indoor ? 2.4 : 3.4 } }, vertexShader: FIRE_VS, fragmentShader: FIRE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); seg.fireM = fm;
      const useFb = FX.fire && !b.fireColor, spot3 = (k, lo, hi) => { const sz = -rnd(2, len), sx = (k % 2 ? 1 : -1) * rnd(P.indoor ? .9 : 1.9, P.indoor ? wAt(sz) - .3 : 8); return [sx, P.indoor ? 0 : hAt(sx, sz), sz, rnd(lo, hi)]; };
      for (let k = 0; k < (useFb ? 26 : 22); k++) { const [sx, sy, sz, h] = spot3(k, 1.8, P.indoor ? Math.min(3.0, P.H) : 5.5);
        if (useFb) { const sp = new THREE.Sprite(flameMat(flip('fire', Math.random()).t)); sp.scale.set(h, h, 1); sp.position.set(sx, sy + h * .46, sz); sp.renderOrder = 7; g.add(sp); }
        else [Math.PI / 4, -Math.PI / 4].forEach(ry => { const pg = new THREE.PlaneGeometry(h * .7, h); pg.translate(0, h / 2 - .05, 0); const f = new THREE.Mesh(pg, fm); f.position.set(sx, sy, sz); f.rotation.y = ry; f.userData.noCast = 1; g.add(f); seg.flames.push(f); });
        if (k % 4 === 0) P.lamps.push({ x: sx * .8, y: 1.6, z: sz, color: fireC, k: 3.4, dist: 11, fire: 1 }); }
      seg.embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(300 * 3).map((v, j) => j % 3 === 0 ? rnd(-8, 8) : j % 3 === 1 ? rnd(0, 9) : -rnd(0, len)), 3)), new THREE.PointsMaterial({ size: .05, map: T.glow, color: C(b.fireColor || '#ff8a3a').multiplyScalar(8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); seg.embers.frustumCulled = false; seg.embers.renderOrder = 8; g.add(seg.embers);
      seg.smoke = []; if (FX.smoke) for (let k = 0; k < 26; k++) { const sm = new THREE.Sprite(new THREE.SpriteMaterial({ map: flip('smoke', Math.random()).t, color: C('#2c2622'), transparent: true, opacity: .55, depthWrite: false })); const sc = rnd(4, 8); sm.scale.set(sc, sc * .6, 1); sm.renderOrder = 7; sm.userData = { x: rnd(-6, 6), y: P.indoor ? P.H - rnd(.2, .9) : rnd(5, 12), z: -rnd(0, len), ph: rnd(0, 6) }; g.add(sm); seg.smoke.push(sm); } }
    if (e === 'wave') { seg.wave = cast.wave(); seg.wave.visible = false; g.add(seg.wave); }
    if (e === 'flood') { seg.flood = A.water(g, null, P.indoor ? { y: -1.2, x: [-P.W, P.W], z: [-len - 1, 2], far: 0, step: .6, deep: '#0c2a30', shallow: '#3a7a78', wave: .012, clear: .7 } : { y: -1.2, deep: '#0c2c36', shallow: '#3c7f80', wave: .05, clear: .6 }); }
    if (e === 'fish') { seg.fish = []; const wx = b.place === 'river' ? 4.6 : b.place === 'lake' ? 6 : 0, wet = P.waterY != null || P.water; for (let k = 0; k < 40; k++) { const f = cast.fish(pick(['#ff5a3a', '#ffb020', '#2aa8d8', '#f07ac0', '#7ac85a', '#f2f2f2', '#ff8a2a'])); f.scale.setScalar(rnd(.7, 1.6)); g.add(f); f.userData.o = { cx: wx + rnd(-2.5, 2.5), cz: -rnd(2, len), cy: wet && !P.water ? P.waterY - rnd(.03, .16) : rnd(.6, 3), r: rnd(.4, 2), sp: rnd(.4, 1.2), ph: rnd(0, 6) }; seg.fish.push(f); } }
    if (e === 'teeth') seg.teeth = [];
    if (e === 'lost') { seg.signs = []; for (let k = 0; k < 6; k++) { const s = cast.signpost(); s.position.set(1.7, 0, -4 - k * 5); g.add(s); seg.signs.push(s); } if (!seg.phone) { seg.phone = thing('phone'); seg.phone.visible = false; g.add(seg.phone); } }
    if (e === 'unreadable' && !seg.paper) { seg.paper = thing('paper'); seg.paper.visible = false; g.add(seg.paper); }
    const mr = P.mirror || seg.mirror2; if (mr) seg.refl = cast.reflection(mr);
    if (e === 'chase' && !seg.chaser) { const a = makeActor({ who: 'shadow' }); a.g.visible = false; g.add(a.g); seg.chaser = a; a.do = 'chase'; a.ph = 0; seg.actors.push(a); }
    if (seg.chaser) { const sm = new THREE.MeshBasicMaterial({ color: 0, alphaMap: T.shadeA, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }); const sh = add(g, new THREE.PlaneGeometry(1, 1), sm, 0, .03, 0); sh.castShadow = false; sh.rotation.x = -Math.PI / 2; sh.rotation.z = Math.PI; sh.renderOrder = 3; seg.shadow = sh; seg.near = 0; }
    if (seg.baby || e === 'hand_over') { const bb = cast.gift(seg.baby); g.add(bb); seg.gift = bb; seg.giver = seg.actors.find(a => a.comes) || seg.actors[0]; if (!seg.giver) bb.position.set(0, 1.05, -len * .6); }
    if (e === 'paralysis') { seg.lock = 3.2; const sh = seg.actors.find(a => a.shadow) || (() => { const a = makeActor({ who: 'shadow' }); a.ph = 0; a.do = 'stand'; a.home = new THREE.Vector3(.9, 0, -2.2); g.add(a.g); seg.actors.push(a); return a; })(); sh.g.position.set(.9, 0, -2.2); sh.do = 'loom'; seg.stander = sh; }
    if (e === 'brakes_fail') seg.auto = true;
    if (e === 'lights_out') seg.lightsOut = true;
    g.traverse(o => { if (o.isMesh && !o.userData.noCast && o.material && o.material.transparent) o.castShadow = false; });
    return seg;
  }
  function dropSeg(seg) {
    scene.remove(seg.g); if (seg.P.drop) seg.P.drop();
    seg.g.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !o.userData.shared && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); const m = o.material; if (m && !Array.isArray(m) && !m.userData.shared && !o.userData.shared) m.dispose(); });
    if (seg.g.userData.land) seg.g.userData.land.map.tex.dispose(); flips.length = 0; splashes.length = splashes.length ? (splashes.forEach(sp => scene.remove(sp)), 0) : 0;
  }

  // The whole dream.
  function Script(spec) {
    const sc = spec.script; let z = 0;
    const segs = sc.beats.map((b, i) => { b = JSON.parse(JSON.stringify(b)); const s = { b, i, z0: z, len: lenOf(b) }; z -= s.len; return s; }), L = -z;
    const caps = spec.captions || [];
    const timeline = [];
    segs.forEach(s => { const a = Math.min(s.b.s[0], caps.length - 1), bEnd = Math.min(s.b.s[1], caps.length - 1); if (a < 0) return; const k = bEnd - a + 1; for (let j = 0; j < k; j++) { const at = -s.z0 + (j === 0 ? .2 : s.len * Math.min(.8, j / k + .1)); if (caps[a + j]) timeline.push({ at, cap: caps[a + j], seg: s.i }); } });
    timeline.sort((x, y) => x.at - y.at);
    for (let i = 1; i < timeline.length; i++) if (timeline[i].at < timeline[i - 1].at + 3) timeline[i].at = timeline[i - 1].at + 3;
    let wakeT = -1; const wakeMsg = sc.wake || '', tmp = new THREE.Vector3();
    return {
      key: 'script', length: L, speed: 3.5, beats: timeline, segs,
      at: d => { const i = segs.findIndex(x => d < -x.z0 + x.len); return i < 0 ? segs.length - 1 : i; },
      update(s) {
        const d = s.d, t = s.time, dt = s.dt, seg = cur, ci = seg.i, b = seg.b, P = seg.P, lz = -(d + seg.z0), ld = d + seg.z0, hAt = seg.g.userData.hAt || (() => 0); // ld: distance walked inside this stretch
        this.speed = seg.speed;
        if (P.water && b.place === 'underwater') fx.under = 1;
        // fade between stretches
        const toEnd = seg.len - ld;
        if (ci > 0) fx.dark = Math.max(fx.dark, 1 - smooth(.1, 1.7, ld));
        if (ci < segs.length - 1) fx.dark = Math.max(fx.dark, 1 - smooth(.25, 1.9, toEnd));
        if (P.sway) { fx.roll = Math.sin(t * 1.3) * .010; fx.camY += Math.sin(t * 9) * .003; }
        if (P.update) P.update({ t, dt, lz, ld, toEnd, tone: s.tone });
        fx.camY += (P.eye || EYE) - EYE; if (b.place === 'car') fx.pitch -= .03;
        if (b.place === 'sea') { fx.roll += Math.sin(t * .8) * .03; fx.camY += Math.sin(t * 1.1) * .15; }
        if (b.place === 'space') fx.camY += 2 + Math.sin(t * .5) * .4;
        if (b.place === 'sky') fx.camY += 18;
        // people
        seg.actors.forEach(a => {
          if (a.do === 'chase' || a.do === 'loom') return;
          const camX = 0, camZl = lz; let walking = false; const pz = a.g.position.z;
          if (a.comes) { const target = camZl - 1.35, go = ld > seg.len * .32; if (go) { a.g.position.z = Math.min(target, a.g.position.z + dt * 1.25); if (a.g.position.z < pz) a.g.position.z = target; a.g.position.x = lerp(a.g.position.x, .12, dt); walking = a.g.position.z < target - .05; } if (a.g.position.z >= target - .05) a.arrived = (a.arrived || 0) + dt; }
          if (a.do === 'walk' && !a.crowd) { a.g.position.x = a.home.x + Math.sin(t * .3 + a.ph) * 2 * (P.indoor ? .3 : 1); walking = true; }
          if (a.do === 'walk' && a.crowd && !a.sit) { a.g.position.z = a.home.z + ((t * .8 + a.ph * 5) % 12) - 6; a.g.rotation.y = 0; walking = true; }
          if (a.do === 'leave') { a.g.position.z = Math.min(a.home.z, camZl - 6) - (t % 30) * .3; a.g.rotation.y = Math.PI; walking = true; }
          if (a.do === 'wave') a.pose = 'wave';
          if (a.do === 'cook' && !a.arrived && !(a.comes && ld > seg.len * .32)) { a.pose = 'cook'; if (a.cookAt) faceTo(a, a.cookAt.x, a.cookAt.z); else a.g.rotation.y = Math.PI; }
          else if (a.do === 'ignore' || (a.do === 'walk' && a.crowd) || a.sit || a.do === 'leave') { if (a.do === 'cook') a.pose = null; }
          else if (a.do === 'walk') { a.g.rotation.y = Math.cos(t * .3 + a.ph) > 0 ? Math.PI / 2 : -Math.PI / 2; }
          else if (!a.lying) { faceTo(a, camX, camZl); if (a.do === 'cook') a.pose = null; }
          if (a.crowd && !a.sit && (a.do === 'stare' || b.event === 'stare')) { faceTo(a, camX, camZl); const k2 = smooth(-a.home.z - 6, -a.home.z + 2, ld); a.g.position.x = lerp(a.home.x, Math.sign(a.home.x) * 1.15, k2 * .7); }
          if (a.sit && (a.do === 'stare' || b.event === 'stare' || b.event === 'naked')) a.gaze = tmp.set(camX, 1.5, camZl).clone();
          if (!P.indoor && !a.lying && !P.seats && seg.g.userData.hAt) a.g.position.y = Math.max(seg.g.userData.hAt(a.g.position.x, a.g.position.z), P.shore != null && -a.g.position.z > P.shore - 1 ? -.3 : -99);
          if (a.halo) a.halo.material.opacity = .30 + .08 * Math.sin(t * 2);
          if ((b.event === 'touch' || b.event === 'hug') && a.arrived) { a.pose = b.event === 'hug' ? 'hug' : 'reach'; fx.flash = Math.max(fx.flash, smooth(0, 1.2, a.arrived) * .35 * (1 - smooth(2, 3.5, a.arrived))); fx.flashCol = [1, .92, .8]; if (!a.beat) { blip('beat', .4); a.beat = 1; } }
          if (b.event === 'fight' && a.arrived) { a.pose = 'fight'; if (a.arrived < .4) { fx.shake = .1; fx.red = .6; if (a.arrived - dt <= 0) blip('hit', .8); } }
          if (a === seg.giver && seg.gift && (!a.arrived || a.arrived < 1.2)) a.pose = 'give'; else if (a.pose === 'give') a.pose = null;
          animateActor(a, t, dt, walking);
        });
        // event: hand over (and keep losing it)
        if (seg.gift) {
          const gv = seg.giver, gg = seg.gift, near = tmp.set(0, s.camY + fx.camY - .5, lz - .62);
          if (gv && !(gv.arrived > .5)) { const a = gv.g.rotation.y; gg.position.set(gv.g.position.x + Math.sin(a) * .36, gv.g.position.y + 1.0, gv.g.position.z + Math.cos(a) * .36); gg.rotation.y = a; }
          else if (gv && gv.arrived < 1.7) gg.position.lerp(near, Math.min(1, dt * 3));
          else if (b.after === 'lose_it' || b.event === 'lose_it') { const k = Math.floor((t % 9) / 3); if (!seg.lostAt || seg.lostK !== k) { seg.lostK = k; const lx = rnd(-2.5, 2.5), l2 = lz - rnd(4, 9); seg.lostAt = new THREE.Vector3(P.indoor ? clamp(lx, -P.W + .5, P.W - .5) : lx, .5, l2); } gg.position.lerp(seg.lostAt, Math.min(1, dt * 6)); }
          else gg.position.copy(near);
        }
        // event: chase from behind
        if (seg.chaser) {
          const a = seg.chaser;
          if (!seg.caught) { seg.near = clamp(seg.near + (s.moving ? -.1 : .2) * dt + .02 * dt, 0, 1); if (seg.near >= 1) seg.caught = 0.001; }
          fx.heart = Math.max(fx.heart, seg.near); fx.red = Math.max(fx.red, seg.near * .5); fx.ab = Math.max(fx.ab, seg.near * .01);
          const sl = .8 + seg.near * 7.5; seg.shadow.scale.set(sl * .42, sl, 1); seg.shadow.position.set(.15, .03, lz - sl / 2 + 1.2 - seg.near * .8); seg.shadow.material.opacity = smooth(0, .5, seg.near) * .72;
          seg.stepT = (seg.stepT || 0) - dt; if (seg.near > .05 && seg.stepT <= 0) { blip('step', .2 + seg.near * .8); seg.stepT = lerp(.9, .28, seg.near); }
          if (b.slow) fx.camY += Math.sin(t * 3) * .05;
          const lunge = seg.caught != null ? seg.caught : (toEnd < 3 ? 0.001 : null);
          // when you look back while it is behind you, it is there
          if (lunge == null) { const back = Math.cos(look.yaw) < -.2; a.g.visible = back; if (back) { a.g.position.set(0, 0, lz + lerp(16, 3.2, seg.near)); faceTo(a, 0, lz); animateActor(a, t * 1.6, dt, true); } }
          else {
            seg.caught = (seg.caught || 0) + dt; const e = seg.caught, k = smooth(0, .45, e);
            a.g.visible = true; a.g.position.set(0, 0, lz - lerp(6, .62, k)); faceTo(a, 0, lz); a.pose = 'grab'; animateActor(a, t, dt, k < .9); fx.lockMove = true;
            if (e - dt <= 0) blip('hit', 1);
            fx.shake = Math.max(fx.shake, k * .08); fx.red = Math.max(fx.red, k); if (k > .9) { fx.flash = .8; fx.flashCol = [.42, 0, 0]; }
            if (e > 1.1) { fx.lockMove = false; a.g.visible = false; seg.near = 0; seg.caught = null; if (ci === segs.length - 1) return { wake: wakeMsg || 'It caught you. You wake up gasping.' }; return { jump: -seg.z0 + seg.len + .1 }; }
          }
        }
        // event: falling off the edge
        if (b.event === 'fall') {
          const edge = P.edge || seg.len * .7;
          if (ld > edge && seg.fallT == null) seg.fallT = 0;
          if (seg.fallT != null) {
            seg.fallT += dt; const e = seg.fallT; fx.lockMove = true; fx.camY -= e * e * 9; fx.camZ = smooth(0, 1.2, e) * 5; fx.pitch = -smooth(0, .8, e) * .75; fx.shake = Math.max(fx.shake, .02);
            if (e > 2) fx.dark = Math.max(fx.dark, smooth(2, 2.8, e));
            if (e > 2.9) { fx.lockMove = false; seg.fallT = null; if (ci === segs.length - 1) { fx.flash = 1; fx.flashCol = [1, 1, 1]; return { wake: wakeMsg || 'You jerk awake.' }; } return { jump: -seg.z0 + seg.len + .1 }; }
          }
        }
        // event: flying
        if (b.event === 'fly' || b.event === 'float') {
          const up = b.event === 'fly' ? smooth(seg.len * .12, seg.len * .5, ld) * 15 : smooth(seg.len * .2, seg.len * .6, ld) * (P.indoor ? Math.max(.4, P.H - 2.4) : 3);
          fx.camY += up; fx.pitch = b.event === 'fly' ? -smooth(seg.len * .15, seg.len * .4, ld) * .30 : 0; fx.fogMul = Math.min(fx.fogMul, .6); fx.roll += b.event === 'fly' ? Math.sin(t * .7) * .04 : 0;
          if (s.moving && up > 0) { seg.windT = (seg.windT || 0) - dt; if (seg.windT <= 0) { blip('wind', .2); seg.windT = .5; } }
        }
        if (seg.flock) seg.flock.forEach(m => { const u = m.userData.o; m.visible = b.event !== 'fly' || ld > seg.len * .35; m.position.set(u.ox + Math.sin(t * .7 + u.ph) * 1.5, s.camY + fx.camY + u.oy + (b.event === 'fly' ? 0 : 4), lz + u.oz); m.userData.flap(Math.sin(t * 9 + u.ph) * .6); });
        // event: teeth
        if (seg.teeth) {
          if (ld > 3) { seg.nextT = (seg.nextT || 0) - dt * (s.moving ? 1 : .5); if (seg.nextT <= 0) { for (let k = 0; k < 1 + (Math.random() * 3 | 0); k++) { const m = cast.tooth(); m.position.set(rnd(-.12, .12), s.camY + fx.camY - .3, lz - .5); m.scale.setScalar(rnd(.9, 1.3)); seg.g.add(m); seg.teeth.push({ m, v: new THREE.Vector3(rnd(-.5, .5), rnd(.6, 1.4), rnd(-3.4, -2.2)), w: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), bounced: 0 }); } blip('click', .6); drip(2); fx.red = Math.max(fx.red, .5); seg.nextT = rnd(1, 2); } }
          seg.teeth.forEach(o => { if (o.rest) return; const fl = (P.indoor ? 0 : hAt(o.m.position.x, o.m.position.z)) + .035; o.v.y -= 9.8 * dt; o.m.position.addScaledVector(o.v, dt); o.m.rotation.x += o.w.x * dt; o.m.rotation.y += o.w.y * dt; if (o.m.position.y < fl) { o.m.position.y = fl; o.v.y *= -.35; o.v.x *= .6; o.v.z *= .6; o.bounced++; if (o.bounced === 1) { blip('click', .5); const sp = FX.blood_splatter ? decal(flip('blood_splatter').t, rnd(.35, .6), rnd(.35, .6)) : decal(T.splat, rnd(.15, .4), rnd(.15, .4)); sp.rotation.x = -Math.PI / 2; sp.position.set(o.m.position.x, fl - .02, o.m.position.z); sp.renderOrder = 3; seg.g.add(sp); } if (o.bounced > 3) o.rest = 1; } });
          fx.heart = Math.max(fx.heart, .4);
        }
        // event: fire
        if (seg.embers) { const ep = seg.embers.geometry.attributes.position; for (let k = 0; k < ep.count; k++) { let y = ep.getY(k) + dt * (1.2 + (k % 5) * .3); if (y > 9) y = 0; ep.setY(k, y); ep.setX(k, ep.getX(k) + Math.sin(t * 2 + k) * dt * .3); } ep.needsUpdate = true; seg.smoke.forEach(m => { const u = m.userData; m.position.set(u.x + Math.sin(t * .2 + u.ph) * .8, u.y + Math.sin(t * .3 + u.ph) * .2, u.z); }); if (!b.fireColor) fx.red = Math.max(fx.red, .08); }
        // event: big wave
        if (seg.wave) { const k = smooth(seg.len * .3, seg.len * .85, ld); seg.wave.visible = k > 0 && k < 1; seg.wave.position.set(0, lerp(-3.5, 0, smooth(0, .4, k)), lz - lerp(95, 1.5, k)); seg.actors.forEach(a => { if (a.crowd && !a.sit) faceTo(a, 0, lz - 60); }); if (k >= 1 && !seg.hit) { seg.hit = 1; fx.flash = .9; fx.flashCol = [.75, .88, .95]; fx.shake = .15; blip('hit', .9); } if (k > .3) fx.heart = Math.max(fx.heart, k); }
        if (seg.flood) { const rise = smooth(2, seg.len * .6, ld); seg.flood.position.y = lerp(-.4, 1.05, rise); if (rise > .5) fx.camY -= (rise - .5) * .35; }
        if (seg.fish) seg.fish.forEach(f => { const u = f.userData.o; f.position.set(u.cx + Math.cos(t * u.sp + u.ph) * u.r, u.cy, u.cz + Math.sin(t * u.sp + u.ph) * u.r); f.rotation.y = -(t * u.sp + u.ph) + Math.sin(t * 8 + u.ph) * .18; });
        // event: snake
        if (seg.snake) { const sn = seg.snake, bed = P.bed, on = sn.onBed && bed; sn.move(t, on ? bed.position.x : 0, on ? (bed.userData.top || .6) + .06 : .09, on ? bed.position.z + .3 : -seg.len * .6, b.calm); if (!b.calm && toEnd < seg.len * .25 && !seg.lunged) { seg.lunged = 1; fx.shake = .09; fx.flash = .35; fx.flashCol = [0, 0, 0]; blip('hit', .8); } }
        // event: a door at the end opens (or will not)
        if (seg.door && seg.door.userData.leaf) { const lf = seg.door.userData.leaf, gl = seg.door.userData.glow; if (b.event === 'door_opens') { const k = smooth(seg.len * .55, seg.len * .8, ld); lf.rotation.y = -k * 1.7; gl.material.opacity = k; gl.material.color.copy(seg.look.lamp).multiplyScalar(5); fx.flash = Math.max(fx.flash, k * .25 * smooth(seg.len * .85, seg.len * .95, ld)); fx.flashCol = [1, .95, .85]; } else if (b.event === 'door_closed') { const near = smooth(seg.len * .5, seg.len * .78, ld); lf.rotation.y = -near * .04 * (1 + Math.sin(t * 13)); gl.material.opacity = near * .5 * (.6 + .4 * Math.sin(t * 3)); gl.material.color.copy(seg.look.lamp).multiplyScalar(2.5); if (near > .9) { fx.lockMove = true; seg.hold = (seg.hold || 0) + dt; if (seg.hold > 2.5) { fx.lockMove = false; if (ci === segs.length - 1 && wakeT < 0) wakeT = 0; } } } }
        if (seg.key) { seg.key.position.y = 1.3 + Math.sin(t * 2) * .08; seg.key.rotation.y = t; }
        // event: lost (the same sign, a phone with no map)
        if (b.event === 'lost') { fx.fogMul = Math.max(fx.fogMul, P.indoor ? 1.2 : 1.7); seg.signs.forEach((sg, k) => { sg.position.z = -4 - (((-lz - 4) / 5 | 0) + k) * 5; if (!P.indoor) sg.position.y = hAt(sg.position.x, sg.position.z); }); }
        if (seg.phone) { const k = smooth(seg.len * .3, seg.len * .45, ld) * (1 - smooth(seg.len * .8, seg.len * .9, ld)); seg.phone.visible = k > 0; seg.phone.position.set(.10, s.camY + fx.camY - .26 + (1 - k) * -.3, lz - .42); seg.phone.rotation.x = -.35; }
        if (seg.paper) { const k = smooth(seg.len * .35, seg.len * .5, ld); seg.paper.visible = k > 0; seg.paper.position.set(0, s.camY + fx.camY - .30 - (1 - k) * .45, lz - .62); seg.paper.rotation.x = -.55; if (k > 0 && P.clock) { seg.tick = (seg.tick || 0) - dt; if (seg.tick <= 0) { blip('click', .35); seg.tick = 1; } if (P.clock.userData.hand) P.clock.userData.hand.rotation.z = -t * 2; } }
        if (seg.refl) seg.refl({ t, lz, smile: b.event === 'reflection' && ld > seg.len * .55 });
        if (b.event === 'naked') fx.red = Math.max(fx.red, .14);
        if (b.event === 'earthquake' && ld > seg.len * .3) fx.shake = Math.max(fx.shake, .05);
        if (b.event === 'gasp') { fx.dark = Math.max(fx.dark, .3 + .25 * Math.sin(t * 2)); fx.heart = 1; }
        if (b.event === 'cry') { fx.flashCol = [.5, .6, 1]; fx.flash = Math.max(fx.flash, .06); }
        if (seg.lock) { const e = seg.lockT = (seg.lockT || 0) + (ld > .6 ? dt : 0), k = 1 - smooth(seg.lock, seg.lock + .9, e); if (ld > .6) fx.lockMove = e < seg.lock; fx.pitch = .62 * k; fx.camY -= .78 * k; fx.heart = 1; if (seg.stander) { const st2 = seg.stander; st2.g.position.set(.62, 0, lz - lerp(2.4, .95, smooth(.4, seg.lock, e))); faceTo(st2, 0, lz); st2.pose = 'loom'; animateActor(st2, t, dt, false); } }
        if (seg.auto) { const k = smooth(seg.len * .3, seg.len * .85, ld); this.speed = seg.speed * (1 + k * 2.2); fx.autoMove = ld > seg.len * .3; fx.shake = Math.max(fx.shake, k * .03); fx.heart = Math.max(fx.heart, k); if (toEnd < 2 && !seg.crash) { seg.crash = 1; fx.flash = 1; fx.flashCol = [1, 1, 1]; blip('hit', 1); } } else fx.autoMove = false;
        // end of the dream
        if (d >= L - .5 && wakeT < 0) wakeT = 0;
        if (wakeT >= 0) { fx.lockMove = true; wakeT += dt; fx.flash = Math.max(fx.flash, smooth(0, 1.6, wakeT)); fx.flashCol = s.tone.t > .5 ? [0, 0, 0] : [1, 1, 1]; if (wakeT > 1.8) return { wake: wakeMsg || 'You wake up.' }; }
      }
    };
  }

  const TONE_V = { sunny: 0, dusk: 1 / 3, uncanny: 2 / 3, eerie: 1 };
  /* ---------- Engine state, loop and API ---------- */
  const capEl = q('.dw-cap'), hintEl = q('.dw-hint'), wakeEl = q('.dw-wake'), barEl = q('.dw-bar i'), tagEl = q('.dw-tag'), veilEl = q('.dw-veil'), veilBar = q('.dw-veil b');
  let tone = toneAt(.5), dream = null, spec = null, d = 0, speed = 0, held = false, time = 0, beatIdx = -1, ended = false, beats = [];
  // cur: the stretch you are in. stage: 'files' (waiting for models and pictures), 'build', 'warm' (first pictures, still dark), 'live'
  let cur = null, stage = 'files', stageT = 0, want = 0, firstLive = false, lookKey = '';
  const API = { on: {}, fixedTone: false };
  function setTone(v) {
    tone = toneAt(v); root.style.setProperty('--dw-acc', tone.css); if (cur) applyLook(true);
    if (API.on.tone) API.on.tone(v, STOPS[Math.round(clamp(v, 0, 1) * (STOPS.length - 1))].name);
  }
  function load(sp) {
    spec = sp || spec || {};
    if (cur) { dropSeg(cur); cur = null; }
    if (!spec.script) { const DS = window.DreamScript; const sc = DS ? DS.readText(spec.text || '') : { beats: [{ s: [0, 0], place: 'field', time: 'night', event: 'walk', people: [], things: [] }] }; spec.script = sc; }
    if (!spec.captions) spec.captions = window.DreamScript ? DreamScript.splitSentences(spec.text || '') : [];
    dream = Script(spec);
    d = 0; speed = 0; beatIdx = -1; ended = false; drips = []; held = false; spaceHeld = false; ptrs.clear();
    look.yaw = look.pitch = look.vy = look.vp = 0; look.home = false;
    Object.assign(fx, { shake: 0, red: 0, flash: 0, dark: 0, ab: 0, lockMove: false, camY: 0, camZ: 0, pitch: 0, roll: 0, heart: 0, fogMul: 1, autoMove: false });
    setTone(spec.tone == null ? .4 : typeof spec.tone === 'number' ? spec.tone : (TONE_V[spec.tone] != null ? TONE_V[spec.tone] : .4));
    beats = dream.beats;
    tagEl.textContent = spec.tag || '';
    wakeEl.hidden = true; capEl.classList.remove('on'); barEl.style.width = '0%'; hintEl.hidden = false;
    firstLive = false; veilEl.classList.remove('off'); enter(0);
    if (API.on.load) API.on.load('script', dream, beats);
  }
  // go to stretch i: wait for its files, build it in the dark, warm it up, then let the light in
  function enter(i) { want = i; stage = 'files'; stageT = performance.now(); needFiles(dream.segs[i].b); if (cur) { dropSeg(cur); cur = null; } }
  function stageStep() {
    const s = dream.segs[want]; veilBar.style.width = Math.round(A.progress() * 100) + '%';
    if (stage === 'files') { if (A.pending() && performance.now() - stageT < 25000) return; stage = 'build'; return; }
    if (stage === 'build') { cur = buildBeat(s.b, s.i, s.z0, s.len); scene.add(cur.g); applyLook(true); stage = 'warm'; stageT = 0; return; }
    if (stage === 'warm' && ++stageT > 2) { stage = 'live'; if (!firstLive) { firstLive = true; veilEl.classList.add('off'); } const nx = dream.segs.slice(want + 1); nx.forEach(x => needFiles(x.b)); }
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
    const w = root.clientWidth, h = root.clientHeight; if (!w || !h) return; lastW = w; lastH = h; renderer.setPixelRatio(Math.max(.5, basePR() * prScale));
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio(), W = Math.round(w * pr), H = Math.round(h * pr), sz = (t, s) => t.setSize(Math.max(1, W >> s), Math.max(1, H >> s)); rt.setSize(W, H); ov.width = Math.min(W, 1280); ov.height = Math.round(ov.width * h / w);
    bl.forEach((t, i) => sz(t, i + 1)); bu.forEach((t, i) => sz(t, i + 1)); sz(rays, 2); if (AO) ao.forEach(t => sz(t, 1)); sky3.uH.value = H; motes.userData.u.uH.value = H;
  }

  /* ---------- The light of the stretch you are in ---------- */
  function applyLook(now) {
    const b = cur.b, P = cur.P, when = b.time === 'night' || cur.stars ? 'night' : b.time === 'dusk' ? 'dusk' : 'day', k = lookFor(tone.t, when, b.weather, b.place === 'underwater', b.place), K = A.sky, U = A.U; cur.look = k;
    if (P.look) P.look(k); if (cur.orb === 'sun' && !k.night) k.glow.multiplyScalar(1.4);
    const az = P.az != null ? P.az : k.night ? .40 : .62, el = P.elev != null ? P.elev : k.elev; U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    ['zen', 'hor', 'gnd', 'haze', 'glow', 'cLit', 'cAmb'].forEach(n => K[n].value.copy(k[n])); K.sunCol.value.copy(k.sun); K.cov.value = k.cov; K.night.value = k.night; K.stars.value = k.stars; K.disc.value = k.disc * (cur.orb === 'moon' && k.night ? 1.5 : 1); K.blood.value = k.blood; K.seed.value = cur.i * 7.31 + 2.2; K.hazeK.value = lerp(11, 5, smooth(0, .02, k.fog));
    U.uAtm.value.set(k.atm[0], P.indoor ? (P.open ? 0 : -1) : k.atm[1], k.atm[2], k.atm[3]); U.uFogSun.value.copy(k.fogSun); U.uLeaf.value.copy(k.leaf); U.uWet.value = P.indoor ? 0 : k.wet; U.uSnow.value = P.indoor ? 0 : k.snow; U.uWind.value.z = P.indoor ? 0 : k.wind; U.uSunCol.value.copy(k.sun); A.day.value = k.night ? 0 : when === 'dusk' ? .35 : lerp(1, .5, tone.t);
    scene.fog.color.copy(P.indoor ? (P.air || k.haze.clone().lerp(k.lamp, .5).multiplyScalar(k.night ? .5 : .28)) : k.haze); scene.fog.density = P.indoor ? (P.fog || lerp(.004, .035, smooth(.45, 1, tone.t))) : k.fog; cur.fog0 = scene.fog.density; if (P.indoor) U.uFogSun.value.copy(scene.fog.color);
    const amb = P.indoor ? (P.amb == null ? .34 : P.amb) : 1; hemi.color.copy(k.hs).multiplyScalar(amb); hemi.groundColor.copy(k.hg).multiplyScalar(amb); if (P.indoor) { hemi.color.lerp(k.lamp.clone().multiplyScalar(.30 * amb * (k.night ? 1 : 1.6)), .6); hemi.groundColor.lerp(k.lamp.clone().multiplyScalar(.24 * amb * (k.night ? 1 : 1.6)), .6); } hemi.intensity = 1;
    sun.color.copy(k.sun); sun.visible = !(P.indoor && !P.sunIn); sun.intensity = P.indoor ? P.sunIn || 0 : 1; const r = P.indoor && !P.open ? Math.max(13, P.W + 4) : LOW ? 24 : 34; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 170 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = P.indoor ? .02 : .06; sun.shadow.bias = P.indoor ? -.00012 : -.0005; sun.shadow.radius = 1.5 + k.cov * 2;
    const lit = P.lamps.length > 0 && (P.indoor || k.night > 0 || cur.b.event === 'fire'); bulbs.forEach(p => { p.visible = lit; }); spot.visible = lit && P.indoor && !!P.spots; cur.lit = lit;
    if (P.onLook) P.onLook(k);
    motes.visible = !k.wet && b.place !== 'space'; { const u = motes.userData.u, fire = k.night && !P.indoor && !k.snow && tone.t < .8 && ['field', 'park', 'garden', 'forest', 'river', 'lake'].includes(b.place); u.uK.value.set(fire ? 1 : P.indoor ? .22 : k.night ? .12 : .34, fire ? 1 : 0, 0, 1); u.uCol.value.copy(fire ? lin(tone.t > .5 ? '#c4e08a' : '#f4e27a').multiplyScalar(3.2) : tone.t > .85 ? lin('#ff5a2a').multiplyScalar(1.6) : k.fogSun.clone().multiplyScalar(P.indoor ? 2 : 1)); u.uGrow.value = fire ? .11 : b.place === 'underwater' ? .03 : .014; u.uRise.value = tone.t > .85 ? .22 : fire ? 0 : b.place === 'underwater' ? .05 : -.02; u.uBox.value.set(fire ? 30 : 13, fire ? 3 : 4, fire ? 30 : 13); u.uBase.value = fire ? .15 : 0; motes.geometry.setDrawRange(0, fire ? (LOW ? 60 : 130) : Infinity); }
    const dr = P.petals && !k.wet && !k.snow; petals.visible = !!dr; if (dr) { const u = petals.userData.u; u.cA.value = C(tone.t > .85 ? '#2a2422' : P.petals[0]); u.cB.value = C(tone.t > .85 ? '#4a3a34' : P.petals[1]); u.uLit.value.copy(k.hs).add(k.sun.clone().multiplyScalar(.6)); }
    sky3.uCol.value.copy(k.hor).lerp(k.haze, .5).multiplyScalar(k.night ? 1.5 : 1.15).add(lin('#8fa3bd').multiplyScalar(k.night ? .06 : .12)); sky3.uK.value = b.weather === 'storm' ? .62 : .42; splashes.forEach(sp => sp.material.color.copy(sky3.uCol.value).multiplyScalar(1.3));
    if (now) { A.bakeSky(true); A.bakeSky(true); }
    if (P.indoor) { moveLamps(0, 0, true); scene.updateMatrixWorld(true); motes.visible = false; A.envFromRoom(new THREE.Vector3(0, Math.min(1.8, P.H * .55), cur.z0 + (P.envZ != null ? P.envZ : -cur.len * .5))); motes.visible = !k.wet; } else A.envFromSky();
    const u = post.uniforms; u.sat.value = k.sat; u.con.value = k.con; u.grain.value = k.grain; u.tint.value.set(...k.tint); u.shade.value.set(...k.shade); u.shaftCol.value.copy(k.glow).multiplyScalar(1 / Math.max(.05, k.glow.r, k.glow.g, k.glow.b));
  }
  // the lamps nearest to you are real lights; the others only glow
  const order = [];
  function moveLamps(lz, flick, snap) {
    const P = cur.P, L = P.lamps; if (!cur.lit) return; order.length = 0; L.forEach(l => order.push(l)); const eye = snap ? -cur.len * .4 : lz - 2; order.sort((a, b) => Math.abs(a.z - eye) - Math.abs(b.z - eye));
    const out = cur.lightsOut && -lz > cur.len * .4 ? .01 : 1; let i = 0;
    const strength = l => (l.k == null ? 1.6 : l.k) * out * (l.fire ? .75 + .35 * Math.sin(time * 11 + l.z * 7) * Math.sin(time * 7.3 + l.z) : l.steady ? 1 : Math.random() < flick ? .25 : 1);
    if (spot.visible) { const l = order.find(x => x.spot); if (l) { spot.position.set(l.x, l.y, cur.z0 + l.z); spot.target.position.set(l.x, 0, cur.z0 + l.z - .01); spot.color.copy(l.color || cur.look.lamp); spot.intensity = strength(l) * (l.sk || 1.5); spot.distance = l.sd || 11; spot.angle = l.angle || 1.22; } else spot.intensity = 0; }
    for (const l of order) { if (i > 3) break; const p = bulbs[i++]; p.position.set(l.x, l.y - (l.spot ? .25 : 0), cur.z0 + l.z); p.color.copy(l.color || cur.look.lamp); p.distance = l.dist || 9; p.intensity = strength(l) * (1 - smooth(P.reach || 13, (P.reach || 13) + 6, Math.abs(l.z - eye))) * (l.spot && spot.visible ? .55 : 1); }
    for (; i < 4; i++) bulbs[i].intensity = 0;
  }

  let last = performance.now(), stepPh = 0;
  const sv = new THREE.Vector3(), lx = new THREE.Vector3(), ly = new THREE.Vector3(), aim = new THREE.Vector3(), full = QS.get('q') === 'full';
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now;
    if (!dream || !visible()) return;
    if (root.clientWidth !== lastW || root.clientHeight !== lastH) resize();
    if (stage !== 'live' || !cur) { stageStep(); if (!cur) { post.uniforms.dark.value = 1; blit(post, null); return; } }
    time += dt; A.U.uTime.value = time;
    // keep it smooth: lower the resolution first, then the grass, on slow machines; raise them again when there is room
    if (stage === 'live') { perfT += raw; perfN++; } if (perfT > 1.5 && !full) { const avg = perfT / perfN; if (avg > .024 && prScale > .55) { prScale = Math.max(.55, prScale - (avg > .040 ? .2 : .1)); A.setQuality(prScale < .75 ? .6 : 1); resize(); } else if (avg < .0125 && prScale < 1) { prScale = Math.min(1, prScale + .1); if (prScale > .85) A.setQuality(1); resize(); } perfT = perfN = 0; }
    const live = stage === 'live', moving = (held || fx.autoMove) && !fx.lockMove && !ended && live;
    speed += ((moving ? dream.speed : 0) - speed) * Math.min(1, dt * 3.5);
    if (live) d = Math.min(dream.length + 20, d + speed * dt);
    const at = dream.at(d); if (at !== cur.i) { post.uniforms.dark.value = 1; enter(at); blit(post, null); return; }
    fx.camY = 0; fx.camZ = 0; fx.pitch = 0; fx.roll = 0; fx.fogMul = 1; fx.dark = 0;
    fx.red *= Math.pow(.2, dt); fx.shake *= Math.pow(.1, dt); fx.ab *= Math.pow(.3, dt); fx.flash *= Math.pow(.25, dt); fx.heart *= Math.pow(.5, dt);
    const camZ = -d, r = dream.update({ d, dt, time, tone, moving, speed, camZ, camY: EYE });
    if (!live) fx.dark = 1;
    if (r && r.jump != null) d = r.jump;
    const P = cur.P, k = cur.look, night = k.night, outdoor = !P.indoor, sd = A.U.uSunDir.value;
    if (r && r.wake && !ended) { ended = true; held = false; wakeEl.querySelector('p').textContent = r.wake; wakeEl.hidden = false; if (API.on.wake) API.on.wake(r.wake); }
    // a body behind the camera: steps, sway, breath, a hand-held drift
    const sp = speed / Math.max(1, dream.speed), grounded = fx.camY > 3 || P.dash ? 0 : 1;
    const stepBefore = Math.floor(stepPh / Math.PI); stepPh += dt * speed * 1.95;
    if (Math.floor(stepPh / Math.PI) !== stepBefore && grounded && sp > .3) blip('foot', .12 * sp);
    const bob = (-Math.abs(Math.sin(stepPh)) * .045 + .025) * sp * grounded + Math.sin(time * 1.5) * .008;
    const swayX = Math.sin(stepPh) * .024 * sp * grounded, sh = reduced ? 0 : fx.shake, drift = reduced ? 0 : 1;
    camera.position.set(swayX + rnd(-sh, sh), EYE + fx.camY + bob + rnd(-sh, sh), camZ - fx.camZ);
    lookStep(dt);
    camera.rotation.set(clamp(fx.pitch + look.pitch + (Math.sin(time * .41) * .007 + Math.sin(time * .93) * .003) * drift - sp * .010, -1.52, 1.52), look.yaw + (Math.sin(time * .29) * .012 + Math.sin(time * .67) * .005) * drift, fx.roll + Math.sin(stepPh) * .005 * sp * grounded, 'YXZ');
    const fov = (P.fov || 64) + sp * 2.5 + fx.heart * 5 + (camera.aspect < 1 ? 12 : 0); if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * (live ? Math.min(1, dt * 3) : 1); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    if (P.dash) { P.dash.position.copy(camera.position); P.dash.position.z -= cur.z0; P.dash.rotation.z = fx.roll * .5; }
    A.dome.position.copy(camera.position); A.sky.spin.value = time * .00035; A.sky.px.value = camera.fov * Math.PI / 180 / rt.height * .95; if (A.bakeSky(false) && outdoor) A.envFromSky();
    // sun or moon: the shadow box follows you in whole steps of one shadow pixel, so edges do not crawl
    if (sun.visible) { const c = sun.shadow.camera, fw = P.indoor && !P.open ? 5 : c.right * .62; aim.set(camera.position.x - Math.sin(camera.rotation.y) * fw, 0, camera.position.z - Math.cos(camera.rotation.y) * fw); lx.set(sd.z, 0, -sd.x).normalize(); ly.crossVectors(sd, lx); const tx = 2 * c.right / sun.shadow.mapSize.x, a = aim.dot(lx), b2 = aim.dot(ly); aim.addScaledVector(lx, Math.round(a / tx) * tx - a).addScaledVector(ly, Math.round(b2 / tx) * tx - b2); sun.target.position.copy(aim); sun.position.copy(aim).addScaledVector(sd, 85); }
    moveLamps(camZ - cur.z0, smooth(.6, 1, tone.t) * .05, !live);
    scene.fog.density = cur.fog0 * fx.fogMul;
    const wetNow = k.wet && outdoor; rain.visible = !!wetNow; snowfall.visible = outdoor && cur.b.weather === 'snow'; if (wetNow) makeSplashes(); splashes.forEach(s2 => { s2.visible = !!wetNow; });
    if (cur.b.weather === 'storm' && outdoor && Math.random() < .004) { fx.flash = .5; fx.flashCol = [.85, .9, 1]; blip('hit', .3); }
    let bi = 0; beats.forEach((b, i) => { if (d >= b.at) bi = i; });
    if (bi !== beatIdx && beats[bi] && live) {
      beatIdx = bi; capEl.textContent = beats[bi].cap; capEl.classList.remove('on'); void capEl.offsetWidth; capEl.classList.add('on');
      if (API.on.beat) API.on.beat(bi);
    }
    barEl.style.width = (clamp(d / dream.length, 0, 1) * 100).toFixed(1) + '%';
    audioTone(tone, fx.heart); runFlips();
    const u = post.uniforms;
    u.vig.value = Math.min(1, k.vig + fx.heart * .2); u.time.value = time; u.red.value = fx.red; u.dark.value = fx.dark; u.flash.value = reduced ? fx.flash * .6 : fx.flash; u.flashCol.value.set(...fx.flashCol); u.ab.value = fx.ab;
    u.expo.value = k.expo * (P.expo || 1); u.bloom.value = lerp(.26, .36, tone.t) + night * .10 + (outdoor ? 0 : .05);
    // light shafts from the sun or the moon when it is on screen
    sv.copy(camera.position).addScaledVector(sd, 400).project(camera); const onScr = sv.z < 1 ? 1 - smooth(.9, 1.5, Math.max(Math.abs(sv.x), Math.abs(sv.y))) : 0;
    u.shafts.value = outdoor ? onScr * (night ? .16 : .42) * k.disc * (cur.b.place === 'space' ? 0 : 1) * (P.shafts || 1) : 0; raysM.uniforms.sp.value.set(sv.x * .5 + .5, sv.y * .5 + .5);
    if (P.beforeRender) P.beforeRender({ time, dt, camZ });
    draw();
    drawDrips(dt, tone);
  }
  function draw() {
    const u = post.uniforms; renderer.info.reset();
    renderer.setRenderTarget(rt); renderer.render(scene, camera);
    if (AO) { const n = camera.near, f = camera.far, ty = Math.tan(camera.fov * Math.PI / 360), a = aoM.uniforms, m = aoBlurM.uniforms; a.uNF.value.set(n, f); a.uK.value.set(ty * camera.aspect, ty); a.px.value.set(1 / rt.width, 1 / rt.height); blit(aoM, ao[0]); m.uNF.value.set(n, f); m.tD.value = ao[0].texture; m.px.value.set(1 / ao[0].width, 1 / ao[0].height); blit(aoBlurM, ao[1]); u.uAO.value = cur.P.indoor ? 1 : .8; }
    brightM.uniforms.tD.value = rt.texture; brightM.uniforms.th.value = (HDR ? 1.1 : .8) / post.uniforms.expo.value; brightM.uniforms.px.value.set(1 / rt.width, 1 / rt.height); blit(brightM, bl[0]);
    for (let i = 1; i < 5; i++) { downM.uniforms.tD.value = bl[i - 1].texture; downM.uniforms.px.value.set(1 / bl[i - 1].width, 1 / bl[i - 1].height); blit(downM, bl[i]); }
    for (let i = 3; i >= 0; i--) { const src = i === 3 ? bl[4] : bu[i + 1]; upM.uniforms.tD.value = src.texture; upM.uniforms.tA.value = bl[i].texture; upM.uniforms.px.value.set(1 / src.width, 1 / src.height); blit(upM, bu[i]); }
    if (u.shafts.value > .01) { raysM.uniforms.tD.value = bl[1].texture; blit(raysM, rays); }
    blit(post, null);
  }
  loadFx();
  requestAnimationFrame(frame);
  if (window.__dwinfo === 1) window.__dwinfo = () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures, geo: renderer.info.memory.geometries, prog: renderer.info.programs.length, low: LOW });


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
    // true once the dream is built and on screen
    ready: () => stage === 'live',
    TONE_V, STOPS: STOPS.map(x => x.name)
  });
  window.DreamWalk = API;
})();
