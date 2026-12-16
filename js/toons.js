// Toons: original cute cartoon art for One World, One Dream, drawn as SVG in code.
// Dreamlings: one little character per dream symbol. Stage: an animated cartoon diorama of a dream.
(function () {
  const H = window.KB;
  let uid = 0;
  const hex = id => ((H.COLORS.find(c => c.id === id) || H.COLORS[0]).hex);
  function shade(h, k) { // k<0 darker, k>0 lighter
    const n = parseInt(h.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
    return '#' + [f(r), f(g), f(b)].map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  }
  function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

  // Face: eyes with shine, blinking lids, blush, mouth. mood: happy|calm|scared|sad|wow|sleepy
  function face(cx, cy, s, mood, ink) {
    ink = ink || '#2a2350';
    const ex = 9 * s, ey = cy, r = 4.2 * s;
    const eye = x => mood === 'sleepy' || mood === 'calm'
      ? `<path d="M${x - r} ${ey} q${r} ${r * 1.1} ${2 * r} 0" stroke="${ink}" stroke-width="${1.8 * s}" fill="none" stroke-linecap="round"/>`
      : `<g class="tn-blink" style="transform-origin:${x}px ${ey}px"><ellipse cx="${x}" cy="${ey}" rx="${r}" ry="${r * (mood === 'wow' || mood === 'scared' ? 1.25 : 1.1)}" fill="${ink}"/><circle cx="${x + r * .35}" cy="${ey - r * .4}" r="${r * .38}" fill="#fff"/><circle cx="${x - r * .35}" cy="${ey + r * .35}" r="${r * .16}" fill="#fff"/></g>`;
    const mouths = {
      happy: `<path d="M${cx - 4 * s} ${cy + 7 * s} q${4 * s} ${5 * s} ${8 * s} 0" fill="#ff7a93" stroke="${ink}" stroke-width="${1.4 * s}" stroke-linejoin="round"/>`,
      calm: `<path d="M${cx - 3 * s} ${cy + 7 * s} q${3 * s} ${3 * s} ${6 * s} 0" fill="none" stroke="${ink}" stroke-width="${1.5 * s}" stroke-linecap="round"/>`,
      sleepy: `<ellipse cx="${cx}" cy="${cy + 8 * s}" rx="${2 * s}" ry="${2.4 * s}" fill="${ink}"/>`,
      wow: `<ellipse cx="${cx}" cy="${cy + 8 * s}" rx="${2.6 * s}" ry="${3.4 * s}" fill="${ink}"/>`,
      scared: `<path d="M${cx - 4.5 * s} ${cy + 9 * s} l${1.5 * s} ${-2 * s} l${1.5 * s} ${2 * s} l${1.5 * s} ${-2 * s} l${1.5 * s} ${2 * s} l${1.5 * s} ${-2 * s}" fill="none" stroke="${ink}" stroke-width="${1.4 * s}" stroke-linejoin="round"/>`,
      sad: `<path d="M${cx - 3.5 * s} ${cy + 9 * s} q${3.5 * s} ${-4 * s} ${7 * s} 0" fill="none" stroke="${ink}" stroke-width="${1.5 * s}" stroke-linecap="round"/>`
    };
    const tear = mood === 'sad' ? `<path d="M${cx + ex + 1} ${ey + 5 * s} q${-2 * s} ${4 * s} 0 ${5 * s} q${2 * s} ${-1 * s} 0 ${-5 * s}" fill="#8fd3ff"/>` : '';
    const sweat = mood === 'scared' ? `<path d="M${cx + ex + 7 * s} ${ey - 8 * s} q${-3 * s} ${5 * s} 0 ${6 * s} q${3 * s} ${-1 * s} 0 ${-6 * s}" fill="#8fd3ff"/>` : '';
    return eye(cx - ex) + eye(cx + ex) +
      `<ellipse cx="${cx - ex - 3 * s}" cy="${ey + 6.5 * s}" rx="${3.6 * s}" ry="${2.2 * s}" fill="#ff8fb1" opacity=".55"/><ellipse cx="${cx + ex + 3 * s}" cy="${ey + 6.5 * s}" rx="${3.6 * s}" ry="${2.2 * s}" fill="#ff8fb1" opacity=".55"/>` +
      (mouths[mood] || mouths.happy) + tear + sweat;
  }

  // ---- Dreamlings ----
  const DREAMLINGS = {
    falling: { name: 'Plop', line: 'falls softly, every time', mood: 'wow' },
    flying: { name: 'Puff', line: 'a cloud who learned to fly', mood: 'happy' },
    teeth: { name: 'Chomp', line: 'a wobbly little tooth', mood: 'scared' },
    water: { name: 'Drip', line: 'a drop from grandma\'s river', mood: 'calm' },
    ocean: { name: 'Wavey', line: 'a big wave with a small heart', mood: 'wow' },
    snake: { name: 'Noodle', line: 'a sleepy golden snake', mood: 'sleepy' },
    chase: { name: 'Dash', line: 'always running, never caught', mood: 'scared' },
    deceased: { name: 'Glow', line: 'a gentle visitor with a lantern', mood: 'calm' },
    exam: { name: 'Quizzle', line: 'forgot to study (again)', mood: 'scared' },
    naked: { name: 'Blushy', line: 'oops, where are my clothes?', mood: 'wow' },
    house: { name: 'Nook', line: 'a house with secret rooms', mood: 'happy' },
    baby: { name: 'Bean', line: 'a brand-new beginning', mood: 'sleepy' },
    fire: { name: 'Flicker', line: 'a warm, cold blue flame', mood: 'happy' },
    lost: { name: 'Wander', line: 'can\'t find the way home', mood: 'sad' },
    vehicle: { name: 'Vroom', line: 'the brakes are a bit shy', mood: 'scared' },
    door: { name: 'Knock', line: 'should you open it?', mood: 'calm' },
    mirror: { name: 'Mirra', line: 'smiles one second late', mood: 'wow' }
  };

  function body(sym, c) {
    const d = shade(c, -0.35), l = shade(c, 0.45), g = 'g' + (++uid);
    const grad = `<defs><radialGradient id="${g}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${l}"/><stop offset=".6" stop-color="${c}"/><stop offset="1" stop-color="${d}"/></radialGradient></defs>`;
    const F = `url(#${g})`, st = `stroke="${shade(c, -0.55)}" stroke-width="2.2"`;
    const shadow = '<ellipse cx="50" cy="93" rx="24" ry="4" fill="#000" opacity=".18"/>';
    switch (sym) {
      case 'falling': return grad + shadow + `<path d="M18 26 Q50 -4 82 26 Z" fill="#ffcf5a" ${st}/><path d="M18 26 Q34 18 50 26 Q66 18 82 26" fill="#ff9a4d" ${st}/><path d="M22 27 L42 58 M78 27 L58 58 M50 26 L50 56" stroke="#fff" stroke-width="1.4" opacity=".8"/><circle cx="50" cy="70" r="20" fill="${F}" ${st}/>` + face(50, 66, .8, 'wow');
      case 'flying': return grad + shadow + `<path d="M26 62 q-22 -2 -22 -18 q8 4 12 2 q-6 -6 -4 -12 q10 8 18 14z M74 62 q22 -2 22 -18 q-8 4 -12 2 q6 -6 4 -12 q-10 8 -18 14z" fill="#fff" ${st} class="tn-flap"/><path d="M24 76 a14 14 0 0 1 4 -27 a18 18 0 0 1 34 -6 a14 14 0 0 1 14 33 z" fill="${F}" ${st}/>` + face(50, 58, .85, 'happy');
      case 'teeth': return grad + shadow + `<path d="M26 30 q0 -14 14 -12 q10 3 20 0 q14 -2 14 12 q0 20 -6 34 q-3 18 -8 20 q-5 2 -7 -14 q-1 -6 -3 -6 q-2 0 -3 6 q-2 16 -7 14 q-5 -2 -8 -20 q-6 -14 -6 -34z" fill="#fffdf4" ${st}/><path d="M30 30 q4 -6 10 -7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>` + face(50, 42, .8, 'scared');
      case 'water': return grad + shadow + `<path d="M50 10 Q72 42 74 60 A24 24 0 0 1 26 60 Q28 42 50 10Z" fill="${F}" ${st}/><path d="M36 50 q2 -8 7 -13" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>` + face(50, 62, .8, 'calm');
      case 'ocean': return grad + shadow + `<path d="M14 88 Q14 40 46 24 Q76 12 84 40 Q70 30 60 42 Q80 46 82 88 Z" fill="${F}" ${st}/><path d="M60 42 q8 -4 14 0" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/><circle cx="76" cy="30" r="3" fill="#fff" opacity=".8"/>` + face(42, 60, .85, 'wow');
      case 'snake': return grad + shadow + `<ellipse cx="50" cy="78" rx="30" ry="11" fill="${F}" ${st}/><ellipse cx="50" cy="66" rx="22" ry="9" fill="${F}" ${st}/><path d="M50 58 q-4 -12 4 -20" stroke="${c}" stroke-width="12" fill="none" stroke-linecap="round"/><circle cx="56" cy="34" r="16" fill="${F}" ${st}/><path d="M56 49 l0 6 l-2 3 M56 55 l2 3" stroke="#ff5a7a" stroke-width="1.5" fill="none"/>` + face(56, 30, .7, 'sleepy') + '<text x="74" y="18" font-size="10" fill="#fff" font-family="sans-serif">z</text><text x="80" y="10" font-size="7" fill="#fff" font-family="sans-serif">z</text>';
      case 'chase': return grad + shadow + `<path d="M12 46 h14 M8 56 h16 M14 66 h12" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7"/><ellipse cx="54" cy="52" rx="24" ry="26" fill="${F}" ${st}/><path d="M40 76 l-8 12 h10 M62 76 l8 10 h10" stroke="${shade(c, -0.55)}" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="36" cy="89" rx="7" ry="3.5" fill="#ff5a7a"/><ellipse cx="78" cy="87" rx="7" ry="3.5" fill="#ff5a7a"/>` + face(56, 48, .85, 'scared');
      case 'deceased': return grad + `<ellipse cx="50" cy="14" rx="13" ry="4" fill="none" stroke="#ffcf5a" stroke-width="2.5"/><path d="M24 50 a26 26 0 0 1 52 0 v34 l-6 -6 l-7 7 l-6 -7 l-7 7 l-6 -7 l-7 7 l-7 -7 z" fill="#f4f1ff" opacity=".95" ${st}/><g transform="translate(74 54)"><path d="M0 0 h10 v14 h-10z" fill="#ffcf5a" stroke="#a77b1a" stroke-width="1.5"/><circle cx="5" cy="7" r="3" fill="#fff6c2"/></g>` + face(50, 48, .85, 'calm');
      case 'exam': return grad + shadow + `<rect x="26" y="30" width="48" height="58" rx="6" fill="#fffdf4" ${st}/><path d="M34 70 h32 M34 78 h22" stroke="#c9c3e6" stroke-width="2.5" stroke-linecap="round"/><path d="M22 26 L50 14 L78 26 L50 36 Z" fill="#2a2350"/><path d="M70 30 v12" stroke="#ffcf5a" stroke-width="2"/><circle cx="70" cy="43" r="2.5" fill="#ffcf5a"/><g transform="rotate(30 82 60)"><rect x="78" y="44" width="7" height="30" rx="2" fill="#ffcf5a" stroke="#a77b1a" stroke-width="1.2"/><path d="M78 74 l3.5 7 l3.5 -7z" fill="#ffd9b0"/></g>` + face(50, 50, .75, 'scared');
      case 'naked': return grad + shadow + `<circle cx="50" cy="56" r="28" fill="#ffd6c2" stroke="#c98a72" stroke-width="2.2"/><path d="M44 80 q6 -18 14 0 q-7 6 -14 0z" fill="#7ee081" stroke="#3c8f43" stroke-width="1.5"/><ellipse cx="50" cy="62" rx="20" ry="6" fill="#ff8fb1" opacity=".35"/>` + face(50, 50, .85, 'wow');
      case 'house': return grad + shadow + `<path d="M22 50 L50 22 L78 50 Z" fill="#ff7a93" ${st}/><rect x="28" y="48" width="44" height="40" rx="4" fill="${F}" ${st}/><rect x="60" y="24" width="7" height="14" fill="#ff7a93" ${st}/><path d="M44 88 v-14 a6 6 0 0 1 12 0 v14" fill="#7a4fd1" ${st}/>` + face(50, 60, .7, 'happy');
      case 'baby': return grad + shadow + `<ellipse cx="50" cy="66" rx="26" ry="22" fill="#fff" stroke="#c9c3e6" stroke-width="2"/><circle cx="50" cy="44" r="20" fill="#ffe1cf" stroke="#c98a72" stroke-width="2"/><path d="M46 26 q4 -8 8 0" stroke="#c98a72" stroke-width="2" fill="none"/><path d="M28 60 q22 14 44 0" stroke="${c}" stroke-width="7" fill="none" stroke-linecap="round"/>` + face(50, 42, .7, 'sleepy');
      case 'fire': return grad + shadow + `<path d="M50 8 C60 26 80 34 76 62 A26 26 0 0 1 24 62 C22 46 34 40 36 26 C42 34 44 38 46 40 C46 28 48 18 50 8Z" fill="${F}" ${st}/><path d="M50 50 c6 8 12 10 10 20 a10 10 0 0 1 -20 0 c0 -8 6 -10 10 -20z" fill="#fff" opacity=".55"/>` + face(50, 60, .8, 'happy');
      case 'lost': return grad + shadow + `<ellipse cx="50" cy="58" rx="26" ry="28" fill="${F}" ${st}/><g transform="translate(70 22) rotate(12)"><path d="M0 0 l8 -3 l8 3 l8 -3 v20 l-8 3 l-8 -3 l-8 3z" fill="#fffdf4" stroke="#a77b1a" stroke-width="1.3"/><path d="M4 10 q6 -6 12 2 t8 -4" stroke="#ff5a7a" stroke-width="1.3" fill="none" stroke-dasharray="2 2"/></g><text x="22" y="26" font-size="18" font-weight="700" fill="#fff" font-family="sans-serif">?</text>` + face(50, 54, .85, 'sad');
      case 'vehicle': return grad + shadow + `<path d="M16 72 v-14 q0 -8 8 -8 h8 l8 -14 h22 l10 14 h6 q8 0 8 8 v14 z" fill="${F}" ${st}/><path d="M42 40 h18 l6 10 h-30 z" fill="#cfe9ff" stroke="${shade(c, -0.55)}" stroke-width="1.5"/><circle cx="32" cy="76" r="9" fill="#2a2350"/><circle cx="32" cy="76" r="3.5" fill="#c9c3e6"/><circle cx="70" cy="76" r="9" fill="#2a2350"/><circle cx="70" cy="76" r="3.5" fill="#c9c3e6"/><circle cx="84" cy="60" r="3" fill="#ffcf5a"/>` + face(50, 58, .65, 'scared');
      case 'door': return grad + shadow + `<path d="M28 90 V28 a22 22 0 0 1 44 0 V90 Z" fill="${F}" ${st}/><circle cx="64" cy="64" r="3.5" fill="#ffcf5a" stroke="#a77b1a"/><path d="M36 88 V30 a14 14 0 0 1 28 0 V88" stroke="#fff" stroke-width="1.5" fill="none" opacity=".35"/>` + face(50, 46, .75, 'calm');
      case 'mirror': return grad + shadow + `<rect x="45" y="68" width="10" height="22" rx="4" fill="#ffcf5a" stroke="#a77b1a" stroke-width="1.5"/><ellipse cx="50" cy="42" rx="26" ry="30" fill="#ffcf5a" stroke="#a77b1a" stroke-width="2"/><ellipse cx="50" cy="42" rx="20" ry="24" fill="${F}"/><path d="M38 28 l8 -6 M36 36 l14 -12" stroke="#fff" stroke-width="2.5" opacity=".7" stroke-linecap="round"/>` + face(50, 42, .75, 'wow');
      default: return grad + shadow + `<path d="M50 18 C78 18 84 42 82 60 C80 82 64 90 50 90 C34 90 18 82 18 60 C18 40 24 18 50 18Z" fill="${F}" ${st}/>` + face(50, 54, .9, 'happy');
    }
  }
  const SYMCOLOR = { falling: '#b48cff', flying: '#cfd8ff', teeth: '#fffdf4', water: '#3fd5c8', ocean: '#4f8dff', snake: '#ffcf5a', chase: '#ff9a4d', deceased: '#f4f1ff', exam: '#ffffff', naked: '#ffd6c2', house: '#7ee0c6', baby: '#ffe1cf', fire: '#6cb6ff', lost: '#ff7eb6', vehicle: '#ff5a5a', door: '#b48cff', mirror: '#cfe9ff' };

  function dreamling(sym, size, opts) {
    opts = opts || {};
    const c = opts.color || SYMCOLOR[sym] || '#b48cff';
    return `<svg class="tn ${opts.still ? '' : 'tn-bob'}" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${(DREAMLINGS[sym] || {}).name || 'Dreamling'}">${body(sym, c)}</svg>`;
  }

  // ---- Avatars: a cute critter per anonymous dream name ----
  function avatar(name, size) {
    const h = hash(name || 'anon');
    const hues = ['#ff9ec7', '#9ad7ff', '#ffd27a', '#b9a3ff', '#8ee6c2', '#ffb38a', '#c3e88d', '#ffa3a3'];
    const c = hues[h % hues.length], d = shade(c, -0.4);
    const ears = [
      `<path d="M24 34 L28 10 L44 26Z M76 34 L72 10 L56 26Z" fill="${c}" stroke="${d}" stroke-width="2.5" stroke-linejoin="round"/>`, // cat
      `<ellipse cx="36" cy="16" rx="7" ry="17" fill="${c}" stroke="${d}" stroke-width="2.5"/><ellipse cx="64" cy="16" rx="7" ry="17" fill="${c}" stroke="${d}" stroke-width="2.5"/>`, // bunny
      `<circle cx="27" cy="27" r="10" fill="${c}" stroke="${d}" stroke-width="2.5"/><circle cx="73" cy="27" r="10" fill="${c}" stroke="${d}" stroke-width="2.5"/>`, // bear
      `<path d="M40 22 Q36 6 28 6 M60 22 Q64 6 72 6" stroke="${d}" stroke-width="2.5" fill="none"/><circle cx="28" cy="6" r="4" fill="#ffcf5a"/><circle cx="72" cy="6" r="4" fill="#ffcf5a"/>`, // alien antenna
      `<path d="M50 22 q-2 -14 10 -18 q2 12 -10 18z" fill="#7ee081" stroke="#3c8f43" stroke-width="2"/>` // sprout
    ][(h >> 3) % 5];
    const mood = ['happy', 'calm', 'wow', 'sleepy'][(h >> 7) % 4];
    return `<svg class="tn av" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${ears}<circle cx="50" cy="56" r="36" fill="${c}" stroke="${d}" stroke-width="2.5"/>${face(50, 54, 1, mood)}</svg>`;
  }

  // ---- Pip the dream moth: the guide (a Blender render in assets/ui/pip.png) ----
  const PIP_SRC = 'assets/ui/pip.png?v=2';
  function pip(size) { const w = Math.round(size * 1.35), h = Math.round(w / 1.68); return `<img class="pip" src="${PIP_SRC}" width="${w}" height="${h}" alt="">`; }

  // ---- Snoozy the Moon: the old host, still drawn in night scenes ----
  function snoozy(size, mood) {
    return `<svg class="tn tn-bob" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${snoozyBody(mood)}</svg>`;
  }
  function snoozyBody(mood) {
    return `<defs><radialGradient id="mz" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#fff6c8"/><stop offset="1" stop-color="#ffcf5a"/></radialGradient></defs>
      <path d="M62 8 A42 42 0 1 0 92 66 A34 34 0 1 1 62 8Z" fill="url(#mz)" stroke="#c99a2e" stroke-width="2.5"/>
      <path d="M8 40 q6 -26 34 -30 q-8 8 -6 14 q-18 2 -28 16z" fill="#7a6cff" stroke="#3d2f9e" stroke-width="2"/><circle cx="8" cy="42" r="6" fill="#fff"/>
      ${face(38, 56, .85, mood || 'sleepy', '#6b4a10')}`;
  }

  // ---- Stage: an animated cartoon diorama of a dream ----
  const SKY = { clear: ['#7fb6ff', '#cfe6ff'], fog: ['#8f97b8', '#d6d9e8'], rain: ['#4b5a86', '#8e9bc4'], storm: ['#23264a', '#55507e'], snow: ['#a9b8e6', '#eef2ff'], night: ['#0c1240', '#2b2f78'], 'golden light': ['#ff9a6a', '#ffe0a0'], twilight: ['#3b2a78', '#ff9ac0'] };
  function person(x, y, s, o) {
    // o: {skin, shirt, hair, kind}
    const k = o.kind;
    const skin = o.skin || '#ffd9c2', shirt = o.shirt || '#7a6cff', hair = o.hair || '#4a3020', st = 'stroke="#2a2350" stroke-width="1.6"';
    if (k === 'animal') return `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="0" cy="8" rx="14" ry="10" fill="#ffb38a" ${st}/><circle cx="0" cy="-8" r="11" fill="#ffb38a" ${st}/><path d="M-10 -14 l2 -10 l7 6z M10 -14 l-2 -10 l-7 6z" fill="#ffb38a" ${st}/><path d="M12 10 q12 -4 8 -16" stroke="#2a2350" stroke-width="3" fill="none" stroke-linecap="round"/>${face(0, -9, .45, 'happy')}</g>`;
    if (k === 'shadow figure') return `<g transform="translate(${x} ${y}) scale(${s})" opacity=".92"><path d="M-14 22 q0 -40 14 -40 q14 0 14 40 l-5 -4 l-4 4 l-5 -4 l-5 4 l-4 -4z" fill="#241c4a"/><ellipse cx="-5" cy="-4" rx="2.6" ry="3.4" fill="#ffcf5a"/><ellipse cx="5" cy="-4" rx="2.6" ry="3.4" fill="#ffcf5a"/></g>`;
    if (k === 'baby') return `<g transform="translate(${x} ${y + 8}) scale(${s})"><ellipse cx="0" cy="6" rx="10" ry="8" fill="#fff" ${st}/><circle cx="0" cy="-6" r="8" fill="${skin}" ${st}/>${face(0, -7, .33, 'sleepy')}</g>`;
    if (k === 'crowd') return [-16, 0, 16].map((dx, i) => person(x + dx, y + (i % 2) * 4, s * 0.7, { shirt: ['#ff7eb6', '#3fd5c8', '#ffcf5a'][i], hair: ['#4a3020', '#1d1d2b', '#a0522d'][i] })).join('');
    const small = k === 'child' ? 0.75 : 1;
    const ghost = k === 'deceased relative';
    const old = k === 'old woman' || k === 'old man';
    const hc = old ? '#e7e7f2' : hair;
    let hairSvg = `<path d="M-11 -20 q11 -12 22 0 q-4 -4 -11 -3 q-7 -1 -11 3z" fill="${hc}" ${st}/>`;
    if (k === 'mother' || k === 'old woman' || k === 'partner') hairSvg = `<path d="M-12 -14 q0 -16 12 -16 q12 0 12 16 l2 14 q-4 2 -6 -2 l0 -10 q-8 -2 -16 0 l0 10 q-2 4 -6 2z" fill="${hc}" ${st}/>` + (k === 'old woman' ? `<circle cx="0" cy="-31" r="5" fill="${hc}" ${st}/>` : '');
    if (k === 'old man') hairSvg = `<path d="M-6 -2 q6 8 12 0 q-2 8 -6 8 q-4 0 -6 -8z" fill="${hc}" ${st}/>`;
    let extra = '';
    if (k === 'teacher') extra = `<g fill="none" stroke="#2a2350" stroke-width="1.4"><circle cx="-5" cy="-14" r="4"/><circle cx="5" cy="-14" r="4"/><path d="M-1 -14h2"/></g>`;
    if (k === 'stranger') extra = `<path d="M-14 -24 h28 M-9 -24 v-8 h18 v8" fill="#2a2350" stroke="#2a2350" stroke-width="2"/><text x="12" y="-30" font-size="12" font-weight="700" fill="#fff" font-family="sans-serif">?</text>`;
    if (k === 'myself') extra = `<path d="M0 -44 l2.5 5 l5.5 .8 l-4 3.9 l1 5.5 l-5 -2.6 l-5 2.6 l1 -5.5 l-4 -3.9 l5.5 -.8z" fill="#ffcf5a" stroke="#a77b1a" stroke-width="1"/>`;
    if (k === 'partner') extra = `<path d="M14 -30 c-3 -5 -10 -2 -6 4 l6 5 l6 -5 c4 -6 -3 -9 -6 -4z" fill="#ff5a7a"/>`;
    if (k === 'ex') extra = `<path d="M14 -30 c-3 -5 -10 -2 -6 4 l6 5 l6 -5 c4 -6 -3 -9 -6 -4z" fill="#8a8fa8"/><path d="M14 -30 l-2 4 l3 3 l-2 4" stroke="#fff" stroke-width="1.3" fill="none"/>`;
    if (ghost) extra = `<ellipse cx="0" cy="-32" rx="9" ry="2.6" fill="none" stroke="#ffcf5a" stroke-width="2"/>`;
    if (k === 'father') extra = `<path d="M-5 -6 q5 -3 10 0" stroke="${hc}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    return `<g transform="translate(${x} ${y}) scale(${s * small})" ${ghost ? 'opacity=".7"' : ''}><path d="M-13 24 q0 -20 13 -20 q13 0 13 20z" fill="${ghost ? '#f4f1ff' : shirt}" ${st}/><circle cx="0" cy="-12" r="14" fill="${ghost ? '#f4f1ff' : skin}" ${st}/>${hairSvg}${face(0, -13, .55, o.mood || 'happy')}${extra}</g>`;
  }
  const OBJ = {
    water: (x, y) => `<path d="M${x - 16} ${y} q4 -4 8 0 t8 0 t8 0 t8 0" stroke="#3fd5c8" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M${x - 12} ${y + 6} q4 -4 8 0 t8 0 t8 0" stroke="#3fd5c8" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>`,
    ocean: (x, y) => `<path d="M${x - 20} ${y + 8} q4 -24 22 -22 q10 2 10 10 q-8 -4 -12 2 q12 0 14 10z" fill="#4f8dff" stroke="#2a2350" stroke-width="1.5"/>`,
    door: (x, y) => `<path d="M${x - 9} ${y + 10} v-24 a9 9 0 0 1 18 0 v24z" fill="#ff7a93" stroke="#2a2350" stroke-width="1.5"/><circle cx="${x + 4}" cy="${y}" r="1.6" fill="#ffcf5a"/>`,
    teeth: (x, y) => `<path d="M${x - 7} ${y - 8} q7 -4 14 0 q0 10 -3 16 q-2 4 -3 -2 q-1 -3 -2 0 q-1 6 -3 2 q-3 -6 -3 -16z" fill="#fff" stroke="#2a2350" stroke-width="1.4"/>`,
    stairs: (x, y) => `<path d="M${x - 16} ${y + 10} v-6 h8 v-6 h8 v-6 h8 v-6 h8 v24z" fill="#cfd8ff" stroke="#2a2350" stroke-width="1.4"/>`,
    house: (x, y) => `<path d="M${x - 14} ${y - 2} l14 -12 l14 12z" fill="#ff7a93" stroke="#2a2350" stroke-width="1.4"/><rect x="${x - 11}" y="${y - 2}" width="22" height="16" fill="#ffe0a0" stroke="#2a2350" stroke-width="1.4"/><rect x="${x - 3}" y="${y + 4}" width="6" height="10" fill="#7a4fd1"/>`,
    car: (x, y) => `<path d="M${x - 16} ${y + 6} v-6 q0 -4 4 -4 h4 l4 -6 h10 l4 6 h2 q4 0 4 4 v6z" fill="#ff5a5a" stroke="#2a2350" stroke-width="1.4"/><circle cx="${x - 8}" cy="${y + 7}" r="4" fill="#2a2350"/><circle cx="${x + 8}" cy="${y + 7}" r="4" fill="#2a2350"/>`,
    train: (x, y) => `<rect x="${x - 18}" y="${y - 8}" width="36" height="16" rx="4" fill="#3fd5c8" stroke="#2a2350" stroke-width="1.4"/><rect x="${x - 14}" y="${y - 5}" width="8" height="6" fill="#fff"/><rect x="${x - 3}" y="${y - 5}" width="8" height="6" fill="#fff"/><circle cx="${x - 10}" cy="${y + 9}" r="3" fill="#2a2350"/><circle cx="${x + 10}" cy="${y + 9}" r="3" fill="#2a2350"/>`,
    snake: (x, y) => `<path d="M${x - 16} ${y + 6} q8 -12 16 0 t16 0" stroke="#ffcf5a" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="${x + 17}" cy="${y + 4}" r="5" fill="#ffcf5a" stroke="#2a2350" stroke-width="1.2"/><circle cx="${x + 18}" cy="${y + 3}" r="1" fill="#2a2350"/>`,
    fire: (x, y) => `<path class="tn-flick" d="M${x} ${y - 14} c6 8 12 10 10 18 a10 10 0 0 1 -20 0 c0 -6 4 -8 6 -12 c2 4 3 5 4 6 c0 -4 0 -8 0 -12z" fill="#ff9a4d" stroke="#2a2350" stroke-width="1.3"/>`,
    mirror: (x, y) => `<ellipse cx="${x}" cy="${y - 4}" rx="8" ry="10" fill="#cfe9ff" stroke="#ffcf5a" stroke-width="3"/><rect x="${x - 2}" y="${y + 6}" width="4" height="8" fill="#ffcf5a"/>`,
    bridge: (x, y) => `<path d="M${x - 22} ${y + 8} q22 -22 44 0" stroke="#ff9a4d" stroke-width="4" fill="none"/><path d="M${x - 22} ${y + 8} h44" stroke="#2a2350" stroke-width="2"/>`,
    phone: (x, y) => `<rect x="${x - 6}" y="${y - 10}" width="12" height="20" rx="3" fill="#2a2350"/><rect x="${x - 4}" y="${y - 7}" width="8" height="12" fill="#9ad7ff"/>`,
    money: (x, y) => `<circle cx="${x}" cy="${y}" r="8" fill="#ffcf5a" stroke="#a77b1a" stroke-width="1.5"/><text x="${x - 3}" y="${y + 4}" font-size="10" font-weight="700" fill="#a77b1a" font-family="sans-serif">$</text>`,
    'exam paper': (x, y) => `<rect x="${x - 8}" y="${y - 11}" width="16" height="22" rx="2" fill="#fff" stroke="#2a2350" stroke-width="1.3"/><text x="${x - 4}" y="${y + 5}" font-size="12" font-weight="700" fill="#ff5a5a" font-family="sans-serif">F</text>`,
    key: (x, y) => `<circle cx="${x - 6}" cy="${y}" r="5" fill="none" stroke="#ffcf5a" stroke-width="3"/><path d="M${x - 1} ${y} h12 v4 M${x + 7} ${y} v3" stroke="#ffcf5a" stroke-width="3" fill="none"/>`,
    forest: (x, y) => [-12, 4, 18].map((dx, i) => `<path d="M${x + dx} ${y - 18 + i * 3} l9 18 h-18z" fill="${['#3c8f43', '#5cb85c', '#2e7a3a'][i]}" stroke="#2a2350" stroke-width="1.2"/><rect x="${x + dx - 1.5}" y="${y + i * 3}" width="3" height="5" fill="#8a5a2b"/>`).join(''),
    sky: (x, y) => `<path d="M${x - 14} ${y + 4} a7 7 0 0 1 3 -13 a9 9 0 0 1 17 -2 a7 7 0 0 1 8 15z" fill="#fff" stroke="#c9c3e6" stroke-width="1.2"/>`,
    school: (x, y) => `<rect x="${x - 16}" y="${y - 6}" width="32" height="18" fill="#ffd27a" stroke="#2a2350" stroke-width="1.3"/><path d="M${x - 18} ${y - 6} l18 -10 l18 10z" fill="#ff7a93" stroke="#2a2350" stroke-width="1.3"/><circle cx="${x}" cy="${y - 8}" r="2.5" fill="#fff"/>`,
    elevator: (x, y) => `<rect x="${x - 10}" y="${y - 14}" width="20" height="26" fill="#c9c3e6" stroke="#2a2350" stroke-width="1.3"/><path d="M${x} ${y - 14} v26" stroke="#2a2350"/><path d="M${x - 3} ${y - 18} l3 -3 l3 3" stroke="#ffcf5a" stroke-width="1.5" fill="none"/>`,
    mountain: (x, y) => `<path d="M${x - 24} ${y + 10} l16 -26 l10 12 l8 -8 l14 22z" fill="#8a8fd8" stroke="#2a2350" stroke-width="1.3"/><path d="M${x - 8} ${y - 16} l4 6 l-8 0z" fill="#fff"/>`,
    moon: (x, y) => `<path d="M${x + 2} ${y - 10} a10 10 0 1 0 8 14 a8 8 0 1 1 -8 -14z" fill="#ffe680"/>`,
    flower: (x, y) => [0, 72, 144, 216, 288].map(a => `<circle cx="${x + 5 * Math.cos(a * Math.PI / 180)}" cy="${y - 6 + 5 * Math.sin(a * Math.PI / 180)}" r="4" fill="#ff9ec7"/>`).join('') + `<circle cx="${x}" cy="${y - 6}" r="3" fill="#ffcf5a"/><path d="M${x} ${y - 2} v12" stroke="#3c8f43" stroke-width="2"/>`,
    bed: (x, y) => `<rect x="${x - 18}" y="${y - 2}" width="36" height="9" rx="3" fill="#b9a3ff" stroke="#2a2350" stroke-width="1.3"/><rect x="${x - 16}" y="${y - 7}" width="10" height="6" rx="3" fill="#fff" stroke="#2a2350" stroke-width="1"/><path d="M${x - 18} ${y + 7} v4 M${x + 18} ${y + 7} v4" stroke="#2a2350" stroke-width="2"/>`
  };
  const FIGLOOK = { mother: { shirt: '#ff7eb6' }, father: { shirt: '#4f8dff' }, child: { shirt: '#ffcf5a' }, partner: { shirt: '#ff5a7a' }, friend: { shirt: '#3fd5c8' }, ex: { shirt: '#8a8fa8' }, teacher: { shirt: '#7a4fd1' }, 'old woman': { shirt: '#b48cff' }, 'old man': { shirt: '#7ee081' }, stranger: { shirt: '#2a2350' }, myself: { shirt: '#ff9a4d' } };
  const FEELMOOD = { fear: 'scared', calm: 'calm', awe: 'wow', confusion: 'wow', joy: 'happy', sadness: 'sad', shame: 'wow', anxiety: 'scared', love: 'happy', anger: 'scared', longing: 'calm', relief: 'happy' };

  // d: {symbols, figures, objects, feelings, weather, color}
  function stage(d, opts) {
    opts = opts || {};
    const W = 360, Hh = 220, id = 's' + (++uid);
    const sky = SKY[d.weather] || SKY.night;
    const accent = hex(d.color);
    const mood = FEELMOOD[(d.feelings || [])[0]] || 'happy';
    const sym = (d.symbols || [])[0];
    let fx = '';
    if (d.weather === 'rain' || d.weather === 'storm') for (let i = 0; i < 26; i++) fx += `<path class="tn-rain" style="animation-delay:${(i * 0.13 % 1).toFixed(2)}s" d="M${(i * 41) % W} ${(i * 23) % 120} l-3 9" stroke="#cfe6ff" stroke-width="1.6" opacity=".7"/>`;
    if (d.weather === 'snow') for (let i = 0; i < 24; i++) fx += `<circle class="tn-snow" style="animation-delay:${(i * 0.29 % 3).toFixed(2)}s" cx="${(i * 37) % W}" cy="${(i * 17) % 100}" r="${1.5 + (i % 3)}" fill="#fff"/>`;
    if (d.weather === 'night' || d.weather === 'twilight' || !d.weather) for (let i = 0; i < 22; i++) fx += `<circle class="tn-twinkle" style="animation-delay:${(i * 0.37 % 3).toFixed(2)}s" cx="${(i * 53) % W}" cy="${(i * 29) % 110}" r="${1 + (i % 3) * .5}" fill="#fff"/>`;
    if (d.weather === 'storm') fx += `<path class="tn-bolt" d="M260 10 l-14 34 h10 l-8 26 l22 -36 h-10 l10 -24z" fill="#ffe680"/>`;
    if (d.weather === 'golden light' || d.weather === 'clear') fx += `<circle cx="300" cy="44" r="22" fill="#fff3b0" opacity=".9"/><circle cx="300" cy="44" r="34" fill="#fff3b0" opacity=".25"/>`;
    if (d.weather === 'fog') fx += `<rect class="tn-fog" x="-40" y="120" width="460" height="40" rx="20" fill="#fff" opacity=".35"/><rect class="tn-fog" style="animation-delay:-3s" x="-40" y="150" width="460" height="30" rx="15" fill="#fff" opacity=".3"/>`;
    if (d.weather === 'night' || !d.weather) fx += `<g transform="translate(286 14)">${snoozy(46).replace('<svg', '<svg x="0" y="0"')}</g>`;
    if ((d.tone === 'eerie' || d.kind === 'nightmare')) fx += `<rect width="${W}" height="${Hh}" fill="#3a0a2a" opacity=".45"/><g class="tn-twinkle"><ellipse cx="34" cy="40" rx="5" ry="3" fill="#ff5a5a"/><ellipse cx="50" cy="40" rx="5" ry="3" fill="#ff5a5a"/></g><g class="tn-twinkle" style="animation-delay:1.3s"><ellipse cx="236" cy="28" rx="4" ry="2.5" fill="#ffcf5a"/><ellipse cx="249" cy="28" rx="4" ry="2.5" fill="#ffcf5a"/></g>`;
    if (d.tone === 'sunny') fx += [['#ff5a7a', 0], ['#ffcf5a', 8], ['#7ee081', 16], ['#4f8dff', 24], ['#b48cff', 32]].map(([c, k]) => `<path d="M${30 + k} 200 A${150 - k} ${150 - k} 0 0 1 ${330 - k} 200" stroke="${c}" stroke-width="7" fill="none" opacity=".55"/>`).join('');
    if (d.kind === 'lucid') { for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; fx += `<path class="tn-twinkle" style="animation-delay:${(i * .3).toFixed(1)}s" transform="translate(${180 + Math.cos(a) * 78} ${118 + Math.sin(a) * 60})" d="M0 -6 L1.5 -1.5 L6 0 L1.5 1.5 L0 6 L-1.5 1.5 L-6 0 L-1.5 -1.5Z" fill="#fff6c2"/>`; } }
    const figs = (d.figures || []).slice(0, 4);
    const objs = (d.objects || []).filter(o => OBJ[o]).slice(0, 4);
    const figX = [70, 290, 115, 245];
    const objPos = [[28, 196], [332, 196], [44, 70], [110, 40]];
    const people = figs.map((f, i) => person(figX[i], 176 - (i > 1 ? 10 : 0), i > 1 ? 0.85 : 1, Object.assign({ kind: f, mood: f === 'myself' ? mood : 'happy' }, FIGLOOK[f] || {}))).join('');
    const things = objs.map((o, i) => `<g class="tn-float" style="animation-delay:${i * 0.7}s">${OBJ[o](objPos[i][0], objPos[i][1])}</g>`).join('');
    const hero = sym ? `<g transform="translate(130 70)"><svg x="0" y="0" width="100" height="100" viewBox="0 0 100 100" class="tn-bob" overflow="visible">${body(sym, SYMCOLOR[sym])}</svg></g>` : `<g transform="translate(130 70)"><svg width="100" height="100" viewBox="0 0 100 100" class="tn-bob">${body('', accent)}</svg></g>`;
    return `<svg class="stage" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Cartoon picture of the dream">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
      <radialGradient id="${id}g" cx="50%" cy="60%" r="60%"><stop offset="0" stop-color="${accent}" stop-opacity=".55"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs>
      <rect width="${W}" height="${Hh}" fill="url(#${id})"/><rect width="${W}" height="${Hh}" fill="url(#${id}g)"/>${fx}
      <path d="M0 186 Q90 166 180 180 T360 178 V220 H0Z" fill="${shade(accent, -0.45)}"/><path d="M0 196 Q120 182 220 194 T360 192 V220 H0Z" fill="${shade(accent, -0.6)}"/>
      ${things}${hero}${people}${d.kind === 'lucid' ? '<g transform="translate(214 58)"><rect x="0" y="-16" width="116" height="24" rx="12" fill="#fff6dc"/><path d="M8 6 l-6 10 l14 -8z" fill="#fff6dc"/><text x="58" y="0" text-anchor="middle" font-size="10.5" font-family="sans-serif" fill="#2a2350">I know I&#39;m dreaming!</text></g>' : ''}</svg>`;
  }

  // Render an SVG string to a canvas texture source (for the 3D globe).
  function toImage(svg, px) {
    return new Promise(res => {
      const s = svg.replace(/<svg /, `<svg xmlns="http://www.w3.org/2000/svg" `).replace(/width="\d+" height="\d+"/, `width="${px}" height="${px}"`);
      const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
    });
  }

  window.Toons = { DREAMLINGS, SYMCOLOR, dreamling, avatar, pip, PIP_SRC, snoozy, snoozyBody, stage, toImage, body, person, OBJ };
})();
