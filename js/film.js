// Dream film: an animated cartoon that acts out a dream.
// Toons.film(d, caption) returns a placeholder; a MutationObserver mounts it and one loop animates every film on the page.
(function () {
  const T = window.Toons, KB = window.KB;
  const W = 360, H = 220, GROUND = 186;
  const SKY = { clear: ['#7fb6ff', '#cfe6ff'], fog: ['#8f97b8', '#d6d9e8'], rain: ['#4b5a86', '#8e9bc4'], storm: ['#23264a', '#55507e'], snow: ['#a9b8e6', '#eef2ff'], night: ['#0c1240', '#2b2f78'], 'golden light': ['#ff9a6a', '#ffe0a0'], twilight: ['#3b2a78', '#ff9ac0'] };
  const hex = id => ((KB.COLORS.find(c => c.id === id) || KB.COLORS[0]).hex);
  const FIGLOOK = { mother: { shirt: '#ff7eb6' }, father: { shirt: '#4f8dff' }, child: { shirt: '#ffcf5a' }, partner: { shirt: '#ff5a7a' }, friend: { shirt: '#3fd5c8' }, ex: { shirt: '#8a8fa8' }, teacher: { shirt: '#7a4fd1' }, 'old woman': { shirt: '#b48cff' }, 'old man': { shirt: '#7ee081' }, stranger: { shirt: '#2a2350' }, myself: { shirt: '#ff9a4d' } };
  const FEELMOOD = { fear: 'scared', calm: 'calm', awe: 'wow', confusion: 'wow', joy: 'happy', sadness: 'sad', shame: 'wow', anxiety: 'scared', love: 'happy', anger: 'scared', longing: 'calm', relief: 'happy' };
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = new Map(); let nid = 0;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shade = (h, k) => { const n = parseInt(h.slice(1), 16); const f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, '0')).join(''); };
  const ease = p => p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;

  function film(d, caption) {
    const id = 'f' + (++nid);
    store.set(id, { d: JSON.parse(JSON.stringify({ symbols: d.symbols || [], figures: d.figures || [], objects: d.objects || [], feelings: d.feelings || [], weather: d.weather, color: d.color, kind: d.kind })), caption: caption || '' });
    return `<div class="film" data-film="${id}"></div>`;
  }

  // Where the hero (the Dreamling) is at time t. Returns feet position, rotation, scale, flip.
  const ACT = {
    falling: t => { const p = (t % 3.2) / 3.2; if (p < .72) { const q = p / .72; return { x: 180 + Math.sin(t * 3) * 22, y: -10 + q * q * (GROUND - 4 + 10), r: Math.sin(t * 3) * 12, s: .9 }; } const q = (p - .72) / .28; return { x: 180 + Math.sin(.72 * 3.2 * 3) * 0, y: GROUND - 4, r: 0, s: .9, sy: 1 - .25 * Math.sin(Math.min(1, q * 3) * Math.PI), land: q < .08 }; },
    flying: t => ({ x: 180 + 125 * Math.sin(t * .8), y: 92 + 26 * Math.sin(t * 1.6), r: Math.cos(t * .8) * 14, s: .85, fx: Math.cos(t * .8) >= 0 ? 1 : -1 }),
    teeth: t => ({ x: 180, y: GROUND - 2 - Math.abs(Math.sin(t * 4)) * 10, r: Math.sin(t * 22) * 5, s: .85 }),
    water: t => ({ x: 180, y: GROUND - 14 + Math.sin(t * 2) * 6, r: Math.sin(t * 1.5) * 5, s: .85 }),
    ocean: t => { const p = (Math.sin(t * .9) + 1) / 2; return { x: 330 - p * 170, y: GROUND + 4, r: -p * 8, s: .8 + p * .7 }; },
    snake: t => { const x = 40 + ((t * 38) % 300); return { x, y: GROUND, r: Math.sin(t * 6) * 6, s: .8, fx: 1 }; },
    chase: t => { const x = ((t * 72) % 470) - 50; return { x, y: GROUND - Math.abs(Math.sin(t * 11)) * 8, r: 8, s: .75, fx: 1 }; },
    deceased: t => ({ x: 180 + Math.sin(t * .7) * 30, y: 140 + Math.sin(t * 1.3) * 10, r: Math.sin(t * .9) * 6, s: .85 }),
    exam: t => ({ x: 180, y: GROUND, r: Math.sin(t * 16) * 4, s: .85 }),
    naked: t => ({ x: 180 + Math.sin(t * 5) * 3, y: GROUND - Math.abs(Math.sin(t * 2.5)) * 5, r: 0, s: .85 }),
    house: t => ({ x: 180, y: GROUND + 2, r: 0, s: .95 + Math.sin(t * 2) * .03 }),
    baby: t => ({ x: 180, y: GROUND, r: Math.sin(t * 1.6) * 12, s: .85 }),
    fire: t => ({ x: 180, y: GROUND, r: Math.sin(t * 3) * 3, s: .9 + Math.sin(t * 9) * .04, sy: 1 + Math.sin(t * 7) * .06 }),
    lost: t => ({ x: 180 + Math.sin(t * .9) * 95, y: GROUND - Math.abs(Math.sin(t * 5)) * 4, r: Math.sin(t * 5) * 4, s: .8, fx: Math.cos(t * .9) >= 0 ? 1 : -1 }),
    vehicle: t => ({ x: ((t * 115) % 540) - 90, y: GROUND + 2 + Math.sin(t * 30) * 1.2, r: Math.sin(t * 18) * 2.5, s: .85, fx: 1 }),
    door: t => ({ x: 180, y: GROUND, r: 0, s: .95, sx: .75 + .25 * Math.cos(Math.min(1, (t % 4) / 1.2) * Math.PI * 2) }),
    mirror: t => ({ x: 180, y: GROUND - 6 + Math.sin(t * 1.4) * 4, r: Math.sin(t * 1.2) * 7, s: .85 }),
    '': t => ({ x: 180, y: GROUND - Math.abs(Math.sin(t * 2)) * 8, r: 0, s: .85 })
  };

  // Particles each act emits.
  function emit(f, sym, t, dt, h) {
    const P = f.parts, r = Math.random;
    const every = (sec, fn) => { f.acc[sym] = (f.acc[sym] || 0) + dt; if (f.acc[sym] > sec) { f.acc[sym] = 0; fn(); } };
    if (sym === 'falling' && h.land) every(.2, () => { for (let i = 0; i < 6; i++) P.push({ k: 'dust', x: h.x, y: GROUND, vx: (r() - .5) * 60, vy: -r() * 20, life: .7 }); });
    if (sym === 'flying') every(.12, () => P.push({ k: 'sparkle', x: h.x - 20 * (h.fx || 1), y: h.y - 30, vx: 0, vy: 8, life: 1 }));
    if (sym === 'teeth') every(.9, () => P.push({ k: 'tooth', x: h.x + (r() - .5) * 20, y: h.y - 40, vx: (r() - .5) * 50, vy: -60, g: 260, life: 1.4, rot: r() * 360 }));
    if (sym === 'water') every(.8, () => P.push({ k: 'ripple', x: h.x, y: GROUND + 4, vx: 0, vy: 0, life: 1.6 }));
    if (sym === 'ocean') every(.15, () => P.push({ k: 'spray', x: h.x - 20 + r() * 30, y: GROUND - 60 * h.s, vx: -20 - r() * 40, vy: -30, g: 120, life: .9 }));
    if (sym === 'snake' || sym === 'baby') every(1.1, () => P.push({ k: 'z', x: h.x + 18, y: h.y - 70, vx: 8, vy: -18, life: 2 }));
    if (sym === 'chase') every(.12, () => P.push({ k: 'dust', x: h.x - 20, y: GROUND, vx: -30, vy: -10, life: .5 }));
    if (sym === 'deceased') every(.9, () => P.push({ k: 'heart', x: h.x + (r() - .5) * 30, y: h.y - 70, vx: 0, vy: -20, life: 2 }));
    if (sym === 'exam') every(.5, () => P.push({ k: 'paper', x: 160 + r() * 40, y: 120, vx: (r() - .5) * 120, vy: -60, g: 120, life: 1.6, rot: r() * 360 }));
    if (sym === 'naked') every(1.4, () => P.push({ k: 'excl', x: 280 + r() * 30, y: 120, vx: 0, vy: -10, life: 1 }));
    if (sym === 'fire') every(.12, () => P.push({ k: 'spark', x: h.x + (r() - .5) * 30, y: GROUND - 60, vx: (r() - .5) * 20, vy: -40 - r() * 30, life: 1.1 }));
    if (sym === 'lost') every(1.2, () => P.push({ k: 'q', x: h.x + 14, y: h.y - 85, vx: 0, vy: -14, life: 1.3 }));
    if (sym === 'vehicle') every(.06, () => P.push({ k: 'skid', x: h.x - 30, y: GROUND + 6, vx: 0, vy: 0, life: .6 }));
    if (sym === 'door' || sym === 'mirror' || sym === 'house') every(.35, () => P.push({ k: 'sparkle', x: h.x + (r() - .5) * 70, y: h.y - 30 - r() * 60, vx: 0, vy: -6, life: 1.2 }));
  }
  function drawPart(p) {
    const a = Math.max(0, Math.min(1, p.life * 2)).toFixed(2);
    switch (p.k) {
      case 'dust': return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(4 + (1 - p.life) * 6).toFixed(1)}" fill="#fff" opacity="${(a * .4).toFixed(2)}"/>`;
      case 'sparkle': return `<path transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${(.5 + p.life * .5).toFixed(2)})" d="M0 -6 L1.5 -1.5 L6 0 L1.5 1.5 L0 6 L-1.5 1.5 L-6 0 L-1.5 -1.5Z" fill="#fff6c2" opacity="${a}"/>`;
      case 'tooth': return `<path transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.rot.toFixed(0)})" d="M-5 -6 q5 -3 10 0 q0 8 -2 12 q-1 3 -2 -1 q-1 -2 -2 0 q-1 4 -2 1 q-2 -4 -2 -12z" fill="#fff" stroke="#2a2350" stroke-width="1" opacity="${a}"/>`;
      case 'ripple': return `<ellipse cx="${p.x}" cy="${p.y}" rx="${(10 + (1.6 - p.life) * 40).toFixed(1)}" ry="${(3 + (1.6 - p.life) * 8).toFixed(1)}" fill="none" stroke="#bff6ff" stroke-width="2" opacity="${(p.life / 1.6).toFixed(2)}"/>`;
      case 'spray': return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="#dff3ff" opacity="${a}"/>`;
      case 'z': return `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" font-size="${(10 + (2 - p.life) * 4).toFixed(1)}" font-weight="700" fill="#fff" font-family="sans-serif" opacity="${a}">z</text>`;
      case 'heart': return `<path transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})" d="M0 4 c-3 -3 -9 -6 -6 -10 c2 -3 5 -1 6 1 c1 -2 4 -4 6 -1 c3 4 -3 7 -6 10z" fill="#ff7eb6" opacity="${a}"/>`;
      case 'paper': return `<rect transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.rot.toFixed(0)})" x="-6" y="-8" width="12" height="16" fill="#fff" stroke="#2a2350" stroke-width="1" opacity="${a}"/>`;
      case 'excl': return `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" font-size="20" font-weight="800" fill="#ffcf5a" font-family="sans-serif" opacity="${a}">!</text>`;
      case 'spark': return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.2" fill="#ffcf5a" opacity="${a}"/>`;
      case 'q': return `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" font-size="18" font-weight="800" fill="#fff" font-family="sans-serif" opacity="${a}">?</text>`;
      case 'skid': return `<path d="M${p.x.toFixed(1)} ${p.y} h-14" stroke="#2a2350" stroke-width="2" opacity="${(p.life * .8).toFixed(2)}"/>`;
    }
    return '';
  }

  function mount(el) {
    const cfg = store.get(el.dataset.film); if (!cfg) return;
    store.delete(el.dataset.film);
    const d = cfg.d, sky = SKY[d.weather] || SKY.night, accent = hex(d.color);
    const syms = d.symbols.length ? d.symbols.slice(0, 3) : [''];
    const mood = FEELMOOD[d.feelings[0]] || 'happy';
    const g = 'fg' + Math.random().toString(36).slice(2, 7);
    const figs = d.figures.slice(0, 4), objs = d.objects.filter(o => OBJ_OK(o)).slice(0, 4);
    const isNight = !d.weather || d.weather === 'night' || d.weather === 'twilight';
    const stars = isNight ? Array.from({ length: 24 }, (_, i) => `<circle data-tw="${i}" cx="${(i * 53) % W}" cy="${(i * 29) % 110}" r="${1 + (i % 3) * .5}" fill="#fff"/>`).join('') : '';
    const sun = d.weather === 'golden light' || d.weather === 'clear' ? '<g data-sun><circle cx="300" cy="44" r="34" fill="#fff3b0" opacity=".25"/><circle cx="300" cy="44" r="22" fill="#fff3b0" opacity=".95"/></g>' : '';
    const rainbow = d.kind === 'vivid' ? [['#ff5a7a', 0], ['#ffcf5a', 8], ['#7ee081', 16], ['#4f8dff', 24], ['#b48cff', 32]].map(([c, k]) => `<path d="M${30 + k} 200 A${150 - k} ${150 - k} 0 0 1 ${330 - k} 200" stroke="${c}" stroke-width="7" fill="none" opacity=".5"/>`).join('') : '';
    const moon = isNight ? `<g data-moon transform="translate(292 10)"><g transform="scale(.5)">${T.snoozyBody ? T.snoozyBody() : ''}</g></g>` : '';
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Animated cartoon of the dream">
      <defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
      <radialGradient id="${g}r" cx="50%" cy="60%" r="60%"><stop offset="0" stop-color="${accent}" stop-opacity=".5"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs>
      <g data-cam>
      <rect x="-20" y="-20" width="${W + 40}" height="${H + 40}" fill="url(#${g})"/><rect x="-20" y="-20" width="${W + 40}" height="${H + 40}" fill="url(#${g}r)"/>
      ${stars}${sun}${rainbow}${moon}
      <g data-clouds>${[0, 1, 2].map(i => `<path data-cl="${i}" d="M-14 4 a7 7 0 0 1 3 -13 a9 9 0 0 1 17 -2 a7 7 0 0 1 8 15z" fill="#fff" opacity="${isNight ? .18 : .7}"/>`).join('')}</g>
      <g data-hill1><path d="M-40 ${GROUND} Q50 ${GROUND - 20} 140 ${GROUND - 6} T320 ${GROUND - 8} T500 ${GROUND - 6} V240 H-40Z" fill="${shade(accent, -0.45)}"/></g>
      <g data-hill2><path d="M-40 196 Q80 182 200 194 T440 192 V240 H-40Z" fill="${shade(accent, -0.6)}"/></g>
      <g data-water></g>
      <g data-objs>${objs.map((o, i) => `<g data-o="${i}" data-name="${esc(o)}">${T.OBJ[o](0, 0)}</g>`).join('')}</g>
      <g data-people>${figs.map((f, i) => `<g data-p="${i}" data-kind="${esc(f)}">${T.person(0, -22, i > 1 ? .85 : 1, Object.assign({ kind: f, mood: f === 'myself' ? mood : 'happy' }, FIGLOOK[f] || {}))}</g>`).join('')}</g>
      <g data-hero></g>
      <g data-fx></g>
      <g data-weather></g>
      ${d.kind === 'nightmare' ? `<rect x="-20" y="-20" width="${W + 40}" height="${H + 40}" fill="#3a0a2a" opacity=".4" pointer-events="none"/><g data-eyes><ellipse cx="34" cy="40" rx="5" ry="3" fill="#ff5a5a"/><ellipse cx="50" cy="40" rx="5" ry="3" fill="#ff5a5a"/></g>` : ''}
      ${d.kind === 'lucid' ? '<g data-lucid transform="translate(214 58)"><rect x="0" y="-16" width="116" height="24" rx="12" fill="#fff6dc"/><path d="M8 6 l-6 10 l14 -8z" fill="#fff6dc"/><text x="58" y="0" text-anchor="middle" font-size="10.5" font-family="sans-serif" fill="#2a2350">I know I&#39;m dreaming!</text></g>' : ''}
      <rect data-flash x="-20" y="-20" width="${W + 40}" height="${H + 40}" fill="#fff" opacity="0" pointer-events="none"/>
      </g></svg>
      <div class="cap" aria-live="off"></div>
      <button class="filmbtn" type="button" aria-label="Pause">❚❚</button>`;
    const q = s => el.querySelector(s);
    const f = {
      el, d, syms, t: reduce ? 2 : 0, playing: !reduce, parts: [], acc: {}, heroSym: null,
      cam: q('[data-cam]'), hero: q('[data-hero]'), fx: q('[data-fx]'), weather: q('[data-weather]'), water: q('[data-water]'), flash: q('[data-flash]'),
      clouds: [...el.querySelectorAll('[data-cl]')], stars: [...el.querySelectorAll('[data-tw]')], objs: [...el.querySelectorAll('[data-o]')], people: [...el.querySelectorAll('[data-p]')],
      hill1: q('[data-hill1]'), hill2: q('[data-hill2]'), eyes: q('[data-eyes]'), lucid: q('[data-lucid]'), moon: q('[data-moon]'), cap: q('.cap'), btn: q('.filmbtn'),
      sentences: (cfg.caption || '').split(/(?<=[.!?。！？])\s*/).map(s => s.trim()).filter(Boolean).slice(0, 8), capI: -1
    };
    f.btn.onclick = () => { f.playing = !f.playing; f.btn.textContent = f.playing ? '❚❚' : '▶'; f.btn.setAttribute('aria-label', f.playing ? 'Pause' : 'Play'); };
    if (reduce) { f.btn.hidden = true; }
    films.add(f); frame(f, 0);
    if (!raf && !reduce) raf = requestAnimationFrame(loop);
  }
  const OBJ_OK = o => T.OBJ && T.OBJ[o];

  const films = new Set(); let raf = 0, last = 0;
  function loop(now) {
    const dt = Math.min(.05, last ? (now - last) / 1000 : .016); last = now;
    for (const f of films) {
      if (!f.el.isConnected) { films.delete(f); continue; }
      if (f.playing) { f.t += dt; frame(f, dt); }
    }
    raf = films.size ? requestAnimationFrame(loop) : 0; if (!raf) last = 0;
  }

  const SCENE = 6; // seconds per symbol scene
  function frame(f, dt) {
    const t = f.t, d = f.d;
    const si = Math.floor(t / SCENE) % f.syms.length, sym = f.syms[si];
    const local = t % SCENE;
    if (f.heroSym !== sym) {
      f.heroSym = sym;
      const c = (T.SYMCOLOR && T.SYMCOLOR[sym]) || hex(d.color);
      f.hero.innerHTML = `<g data-hb><g transform="translate(-50 -92)">${T.body(sym, c)}</g></g>`;
      f.hb = f.hero.firstChild;
      if (t > .1) for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; f.parts.push({ k: 'sparkle', x: 180 + Math.cos(a) * 10, y: 130 + Math.sin(a) * 10, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, life: .8 }); }
    }
    const h = (ACT[sym] || ACT[''])(t);
    // Pop in at the start of each scene.
    const pop = f.syms.length > 1 && local < .45 ? Math.sin(local / .45 * Math.PI / 2) * (1 + .2 * Math.sin(local / .45 * Math.PI)) : 1;
    const s = h.s * pop, sx = (h.sx || 1) * (h.fx || 1), sy = h.sy || 1;
    f.hb.setAttribute('transform', `translate(${h.x.toFixed(1)} ${h.y.toFixed(1)}) rotate(${(h.r || 0).toFixed(1)}) scale(${(s * sx).toFixed(3)} ${(s * sy).toFixed(3)})`);

    // People act along.
    const hero = h;
    f.people.forEach((p, i) => {
      const kind = p.dataset.kind; const baseX = [70, 290, 115, 245][i]; let x = baseX, y = GROUND - (i > 1 ? 8 : 0), r = 0, sc = 1, op = 1;
      const hop = Math.abs(Math.sin(t * 2.2 + i * 1.3));
      y -= hop * 3; r = Math.sin(t * 1.8 + i) * 3;
      if (kind === 'myself') {
        if (sym === 'chase') { x = hero.x + 52; y = GROUND - Math.abs(Math.sin(t * 11 + 1)) * 8; r = 10; }
        else if (sym === 'ocean') { const p2 = (Math.sin(t * .9) + 1) / 2; x = 140 - p2 * 90; y = GROUND - Math.abs(Math.sin(t * 9)) * 6; r = -8; }
        else if (sym === 'flying') { y = GROUND - Math.abs(Math.sin(t * 3)) * 22; r = Math.sin(t * 6) * 10; }
        else if (sym === 'lost') { r = Math.sin(t * 3) * 12; }
        else if (sym === 'deceased') { x = baseX + Math.min(40, local * 12); }
      }
      if (kind === 'shadow figure') { if (sym === 'chase') { x = hero.x - 70; y = GROUND - Math.abs(Math.sin(t * 9)) * 5; } else { x = baseX + Math.sin(t * .6) * 30; op = .45 + .45 * Math.sin(t * 1.1); } }
      if (kind === 'crowd' && sym === 'naked') { sc = Math.cos(t * 1.2) > 0 ? 1 : -1; }
      if (kind === 'deceased relative') { y -= 10 + Math.sin(t * 1.3) * 6; op = .75; }
      if (kind === 'animal') { x = baseX + Math.sin(t * .7 + i) * 25; }
      if (kind === 'baby') { r = Math.sin(t * 1.6) * 10; }
      p.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(1)}) scale(${sc} 1)`);
      p.setAttribute('opacity', op.toFixed(2));
    });

    // Objects float, drive and drift.
    const OP = [[28, 194], [332, 194], [44, 70], [110, 40]];
    f.objs.forEach((o, i) => {
      const n = o.dataset.name; let [x, y] = OP[i]; let r = Math.sin(t * 1.3 + i) * 6;
      y += Math.sin(t * 1.6 + i * 1.7) * 5;
      if (n === 'car' || n === 'train') { x = ((t * (n === 'train' ? 60 : 90) + i * 120) % 460) - 50; y = GROUND + 2; r = 0; }
      if (n === 'sky') { x = ((t * 14 + i * 90) % 420) - 30; r = 0; }
      if (n === 'moon') r = Math.sin(t * .8) * 10;
      if (n === 'key' || n === 'money') r = t * 90 % 360;
      if (n === 'phone') r = Math.sin(t * 25) * (Math.sin(t * 2) > .6 ? 12 : 0);
      if (n === 'fire') { const k = 1 + Math.sin(t * 9) * .08; o.setAttribute('transform', `translate(${x} ${y}) scale(${k} ${2 - k})`); return; }
      o.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(1)})`);
    });

    // Sky, clouds, parallax hills, gentle camera.
    f.clouds.forEach((c, i) => c.setAttribute('transform', `translate(${(((t * (8 + i * 4)) + i * 140) % 420 - 30).toFixed(1)} ${(30 + i * 22).toFixed(1)}) scale(${1.2 + i * .3})`));
    f.stars.forEach((s, i) => s.setAttribute('opacity', (.35 + .65 * Math.abs(Math.sin(t * 1.3 + i * 1.7))).toFixed(2)));
    f.hill1.setAttribute('transform', `translate(${(-((t * 6) % 180)).toFixed(1)} 0)`);
    f.hill2.setAttribute('transform', `translate(${(Math.sin(t * .4) * 6).toFixed(1)} 0)`);
    const z = 1.03 + .03 * Math.sin(t * .35);
    f.cam.setAttribute('transform', `translate(180 110) scale(${z.toFixed(3)}) translate(${(-180 + Math.sin(t * .27) * 6).toFixed(1)} -110)`);
    if (f.moon) f.moon.setAttribute('transform', `translate(292 ${(10 + Math.sin(t * 1.1) * 4).toFixed(1)})`);
    if (f.eyes) f.eyes.setAttribute('opacity', (Math.sin(t * 2.1) > -.2 ? 1 : 0).toString());
    if (f.lucid) f.lucid.setAttribute('opacity', (.6 + .4 * Math.sin(t * 2)).toFixed(2));

    // Rising water for water/ocean scenes.
    if (sym === 'water' || sym === 'ocean') { const lv = GROUND + 6 - (sym === 'water' ? 10 + 8 * Math.sin(t * .8) : 14 + 10 * Math.sin(t * .9)); let path = `M-20 ${H + 20} V${lv}`; for (let x = -20; x <= W + 20; x += 20) path += ` Q${x + 10} ${(lv - 4 * Math.sin(t * 3 + x * .05)).toFixed(1)} ${x + 20} ${lv.toFixed(1)}`; f.water.innerHTML = `<path d="${path} V${H + 20}Z" fill="#4f8dff" opacity=".45"/>`; } else f.water.innerHTML = '';

    // Weather.
    let wx = '';
    if (d.weather === 'rain' || d.weather === 'storm') for (let i = 0; i < 34; i++) { const x = (i * 41 + t * 30) % (W + 20) - 10, y = ((i * 37) + t * 260) % (H + 20) - 10; wx += `<path d="M${x.toFixed(1)} ${y.toFixed(1)} l-3 9" stroke="#cfe6ff" stroke-width="1.6" opacity=".7"/>`; }
    if (d.weather === 'snow') for (let i = 0; i < 30; i++) { const x = ((i * 37) + Math.sin(t + i) * 10 + t * 8) % W, y = ((i * 23) + t * 30) % (H + 10); wx += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${1.5 + (i % 3)}" fill="#fff" opacity=".9"/>`; }
    if (d.weather === 'fog') wx = [0, 1].map(i => `<rect x="${(-60 + Math.sin(t * .3 + i * 2) * 50).toFixed(1)}" y="${120 + i * 32}" width="480" height="36" rx="18" fill="#fff" opacity=".3"/>`).join('');
    f.weather.innerHTML = wx;
    const storm = d.weather === 'storm' && (t % 4.2) > 3.9;
    f.flash.setAttribute('opacity', storm ? '.55' : '0');

    // Particles.
    if (dt) emit(f, sym, t, dt, h);
    f.parts = f.parts.filter(p => (p.life -= dt) > 0);
    for (const p of f.parts) { p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.rot != null) p.rot += 200 * dt; }
    f.fx.innerHTML = f.parts.map(drawPart).join('');

    // Captions: the dream's own sentences, one at a time.
    if (f.sentences.length) { const ci = Math.floor(t / 3.6) % f.sentences.length; if (ci !== f.capI) { f.capI = ci; f.cap.textContent = f.sentences[ci]; f.cap.classList.remove('in'); void f.cap.offsetWidth; f.cap.classList.add('in'); } }
  }

  new MutationObserver(() => { document.querySelectorAll('.film[data-film]:not([data-on])').forEach(el => { el.dataset.on = '1'; mount(el); }); }).observe(document.documentElement, { childList: true, subtree: true });

  T.film = film;
})();
