// Art kit v2 for One World, One Dream: "paper lantern night" style.
// Flat layered shapes, no black outlines, one soft rim light, small dot eyes, limited palette.
(function (root) {
  const PAL = {
    night: '#151a45', deep: '#0b0d2e', dusk: '#2a2f78', haze: '#4b4fa6',
    moon: '#fff1d0', gold: '#ffc857', lantern: '#ffae42', rose: '#f49ac1', coral: '#ff8a6b',
    mint: '#7fe3c9', teal: '#3fb8af', sky: '#8fb8ff', ink: '#231c4a', cream: '#fff8ec', violet: '#7b6cf6', shade: '#1a1240'
  };
  let uid = 0; const id = p => p + (++uid);
  const rad = a => a * Math.PI / 180;

  // ---- Face ----
  function face(cx, cy, expr, k = 1, look = 0) {
    const ex = 5.2 * k, ey = cy, x0 = cx + look;
    const eye = (x) => {
      switch (expr) {
        case 'calm': return `<path d="M${x - 2.2 * k} ${ey} q${2.2 * k} ${2 * k} ${4.4 * k} 0" stroke="${PAL.ink}" stroke-width="${1.3 * k}" fill="none" stroke-linecap="round"/>`;
        case 'scared': return `<ellipse cx="${x}" cy="${ey}" rx="${2.6 * k}" ry="${3.1 * k}" fill="${PAL.cream}"/><circle cx="${x + look * .3}" cy="${ey + .4 * k}" r="${1.1 * k}" fill="${PAL.ink}"/>`;
        case 'amazed': return `<ellipse cx="${x}" cy="${ey}" rx="${1.9 * k}" ry="${2.5 * k}" fill="${PAL.ink}"/><circle cx="${x + .7 * k}" cy="${ey - .9 * k}" r="${.75 * k}" fill="#fff"/><circle cx="${x - .6 * k}" cy="${ey + .8 * k}" r="${.35 * k}" fill="#fff"/>`;
        default: return `<ellipse cx="${x}" cy="${ey}" rx="${1.5 * k}" ry="${2 * k}" fill="${PAL.ink}"/><circle cx="${x + .5 * k}" cy="${ey - .7 * k}" r="${.5 * k}" fill="#fff"/>`;
      }
    };
    const brow = { scared: [-3, -2.5, 3, -4], sad: [-3, -4, 3, -2.5], determined: [-3, -4.2, 3, -3], amazed: [-3, -4.5, 3, -4.5] }[expr];
    const brows = brow ? [-1, 1].map(sd => `<path d="M${x0 + sd * ex + brow[0] * k * .6} ${ey + brow[1] * k * (sd < 0 ? 1 : 1)} L${x0 + sd * ex + brow[2] * k * .6} ${ey + (sd < 0 ? brow[3] : brow[1]) * k}" stroke="${PAL.ink}" stroke-width="${1.1 * k}" stroke-linecap="round" opacity=".8"/>`).join('') : '';
    const mouth = {
      calm: `<path d="M${x0 - 1.8 * k} ${cy + 5 * k} q${1.8 * k} ${1.6 * k} ${3.6 * k} 0" stroke="${PAL.ink}" stroke-width="${1.2 * k}" fill="none" stroke-linecap="round"/>`,
      happy: `<path d="M${x0 - 2.6 * k} ${cy + 4.4 * k} q${2.6 * k} ${3.6 * k} ${5.2 * k} 0z" fill="${PAL.ink}"/>`,
      scared: `<ellipse cx="${x0}" cy="${cy + 5.6 * k}" rx="${1.6 * k}" ry="${2.1 * k}" fill="${PAL.ink}"/>`,
      amazed: `<ellipse cx="${x0}" cy="${cy + 5.4 * k}" rx="${2 * k}" ry="${2.4 * k}" fill="${PAL.ink}"/><ellipse cx="${x0}" cy="${cy + 6.4 * k}" rx="${1.2 * k}" ry="${.9 * k}" fill="${PAL.coral}"/>`,
      sad: `<path d="M${x0 - 2 * k} ${cy + 6 * k} q${2 * k} ${-1.8 * k} ${4 * k} 0" stroke="${PAL.ink}" stroke-width="${1.2 * k}" fill="none" stroke-linecap="round"/>`,
      determined: `<path d="M${x0 - 2 * k} ${cy + 5.2 * k} h${4 * k}" stroke="${PAL.ink}" stroke-width="${1.3 * k}" stroke-linecap="round"/>`
    }[expr] || '';
    const cheeks = `<ellipse cx="${x0 - ex - 1.5 * k}" cy="${cy + 3.2 * k}" rx="${2 * k}" ry="${1.2 * k}" fill="${PAL.rose}" opacity=".45"/><ellipse cx="${x0 + ex + 1.5 * k}" cy="${cy + 3.2 * k}" rx="${2 * k}" ry="${1.2 * k}" fill="${PAL.rose}" opacity=".45"/>`;
    const drop = expr === 'scared' ? `<path d="M${x0 + ex + 5 * k} ${ey - 5 * k} q${-2 * k} ${3 * k} 0 ${4 * k} q${2 * k} ${-1 * k} 0 ${-4 * k}" fill="${PAL.sky}"/>` : '';
    return eye(x0 - ex) + eye(x0 + ex) + brows + cheeks + mouth + drop;
  }

  // ---- The Dreamer: the person having the dream ----
  const POSES = {
    stand: { lL: 5, lR: -5, aL: 14, aR: -14, lean: 0, sq: 1 },
    walk: { lL: 22, lR: -18, aL: -20, aR: 24, lean: 4, sq: 1 },
    run: { lL: 48, lR: -42, aL: -70, aR: 75, lean: 16, sq: 1 },
    crouch: { lL: 38, lR: -38, aL: 40, aR: 30, lean: 8, sq: .82 },
    leap: { lL: -25, lR: -45, aL: 165, aR: 150, lean: 18, sq: 1.08 },
    fly: { lL: -12, lR: -24, aL: 175, aR: 160, lean: 78, sq: 1 },
    catch: { lL: 6, lR: -6, aL: 85, aR: 70, lean: 8, sq: 1 },
    lookup: { lL: 4, lR: -4, aL: 20, aR: -20, lean: -6, sq: 1, tilt: -14 },
    turn: { lL: 14, lR: -14, aL: 50, aR: -50, lean: -4, sq: 1 },
    touch: { lL: 4, lR: -4, aL: 10, aR: 150, lean: 0, sq: 1 },
    sit: { lL: 80, lR: 70, aL: 30, aR: -20, lean: 0, sq: .9 }
  };
  function dreamer(o) {
    o = Object.assign({ x: 0, y: 0, s: 1, pose: 'stand', face: 'calm', skin: '#f2c3a1', pj: PAL.mint, cap: PAL.violet, flip: false, look: 0, glowHands: false }, o);
    const P = Object.assign({}, POSES[o.pose] || POSES.stand, o.over || {});
    const g = id('dr');
    const limb = (hx, hy, a, len, w, col) => { const ex = hx + Math.sin(rad(a)) * len, ey = hy + Math.cos(rad(a)) * len; return [`<path d="M${hx} ${hy} L${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`, ex, ey]; };
    const pjD = shadeHex(o.pj, -.22), skinD = shadeHex(o.skin, -.12);
    const [legL, fxL, fyL] = limb(-4.5, -13, P.lL, 12, 6, pjD), [legR, fxR, fyR] = limb(4.5, -13, P.lR, 12, 6, o.pj);
    const feet = `<ellipse cx="${fxL.toFixed(1)}" cy="${(fyL + 1).toFixed(1)}" rx="4" ry="2.4" fill="${PAL.cream}"/><ellipse cx="${fxR.toFixed(1)}" cy="${(fyR + 1).toFixed(1)}" rx="4" ry="2.4" fill="${PAL.cream}"/>`;
    const [armB, hbx, hby] = limb(-8, -27, P.aL, 12, 5, pjD), [armF, hfx, hfy] = limb(8, -27, P.aR, 12, 5, o.pj);
    const hand = (x, y, c) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.8" fill="${c}"/>` + (o.glowHands ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="${PAL.gold}" opacity=".45"/>` : '');
    const torso = `<path d="M-10 -11 C-12 -24 -8 -32 0 -32 C8 -32 12 -24 10 -11 C9 -7 -9 -7 -10 -11Z" fill="url(#${g}b)"/>` +
      `<circle cx="0" cy="-24" r="1.1" fill="${PAL.cream}" opacity=".8"/><circle cx="0" cy="-18" r="1.1" fill="${PAL.cream}" opacity=".8"/>`;
    const tilt = P.tilt || 0;
    const head = `<g transform="rotate(${tilt} 0 -44)"><circle cx="0" cy="-44" r="14.5" fill="url(#${g}h)"/>` +
      `<path d="M-14 -47 C-14 -62 6 -66 14 -52 C20 -44 26 -38 30 -40" stroke="${o.cap}" stroke-width="0" fill="none"/>` +
      `<path d="M-15 -46 C-15 -60 10 -66 15 -48 C22 -50 27 -44 28 -36 L24 -38 C20 -44 16 -46 12 -46 Z" fill="${o.cap}"/>` +
      `<path d="M-15 -46 C-8 -50 8 -50 15 -48" stroke="${PAL.cream}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>` +
      `<circle cx="28" cy="-35" r="4" fill="${PAL.cream}"/>` +
      face(0, -42, o.face, 1, o.look) + `</g>`;
    const defs = `<defs><linearGradient id="${g}b" x1="0" x2="1"><stop offset="0" stop-color="${o.pj}"/><stop offset=".75" stop-color="${o.pj}"/><stop offset="1" stop-color="${shadeHex(o.pj, .35)}"/></linearGradient>` +
      `<radialGradient id="${g}h" cx="38%" cy="35%" r="70%"><stop offset="0" stop-color="${shadeHex(o.skin, .18)}"/><stop offset=".8" stop-color="${o.skin}"/><stop offset="1" stop-color="${skinD}"/></radialGradient></defs>`;
    const shadow = `<ellipse cx="0" cy="1" rx="${12 * (o.shadow != null ? o.shadow : 1)}" ry="2.6" fill="#000" opacity="${o.shadow === 0 ? 0 : .22}"/>`;
    const body = `<g transform="rotate(${P.lean} 0 -14) scale(1 ${P.sq}) translate(0 ${(1 - P.sq) * 0})">${legL}${legR}${feet}${armB}${hand(hbx, hby, skinD)}${torso}${head}${armF}${hand(hfx, hfy, o.skin)}</g>`;
    return `<g transform="translate(${o.x} ${o.y}) scale(${o.flip ? -o.s : o.s} ${o.s})">${defs}${shadow}${body}</g>`;
  }

  // ---- Shade: the thing that chases you (and turns out to be small) ----
  function shade(o) {
    o = Object.assign({ x: 0, y: 0, s: 1, h: 1, reach: 0, flip: false, kitten: false }, o);
    const g = id('sh');
    const defs = `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3a9a"/><stop offset="1" stop-color="${PAL.shade}"/></linearGradient><radialGradient id="${g}e"><stop offset="0" stop-color="${PAL.gold}"/><stop offset="1" stop-color="${PAL.gold}" stop-opacity="0"/></radialGradient></defs>`;
    if (o.kitten) {
      return `<g transform="translate(${o.x} ${o.y}) scale(${o.flip ? -o.s : o.s} ${o.s})">${defs}<ellipse cx="0" cy="1" rx="12" ry="2.4" fill="#000" opacity=".2"/>
        <path d="M14 -6 C24 -8 24 -22 18 -24" stroke="url(#${g})" stroke-width="4" fill="none" stroke-linecap="round"/>
        <ellipse cx="0" cy="-8" rx="13" ry="9" fill="url(#${g})"/><circle cx="-6" cy="-20" r="9" fill="url(#${g})"/>
        <path d="M-14 -24 L-12 -34 L-6 -27Z M2 -27 L1 -35 L-4 -28Z" fill="#4a3a9a"/>
        <circle cx="-9" cy="-21" r="4" fill="url(#${g}e)"/><circle cx="-3" cy="-21" r="4" fill="url(#${g}e)"/>
        <ellipse cx="-9" cy="-21" rx="1.6" ry="2" fill="${PAL.gold}"/><ellipse cx="-3" cy="-21" rx="1.6" ry="2" fill="${PAL.gold}"/>
        <path d="M-7 -16 q1 1 2 0" stroke="${PAL.gold}" stroke-width=".8" fill="none"/></g>`;
    }
    const H = 70 * o.h, r = o.reach;
    const arm = (sy) => `<path d="M6 ${-H * .62 + sy} C${18 + r * .4} ${-H * .6 + sy} ${26 + r * .8} ${-H * .5 + sy + 6} ${30 + r} ${-H * .45 + sy + 4}" stroke="url(#${g})" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    return `<g transform="translate(${o.x} ${o.y}) scale(${o.flip ? -o.s : o.s} ${o.s})">${defs}
      <ellipse cx="0" cy="1" rx="16" ry="3" fill="#000" opacity=".25"/>
      ${arm(8)}
      <path d="M-16 0 C-22 ${-H * .45} -14 ${-H * .9} 0 ${-H} C14 ${-H * .9} 22 ${-H * .45} 16 0 Q11 -5 6 0 Q1 -5 -4 0 Q-9 -5 -16 0Z" fill="url(#${g})"/>
      ${arm(0)}
      <circle cx="-2" cy="${-H * .78}" r="7" fill="url(#${g}e)" opacity=".8"/><circle cx="8" cy="${-H * .78}" r="7" fill="url(#${g}e)" opacity=".8"/>
      <ellipse cx="-2" cy="${-H * .78}" rx="2.4" ry="3.2" fill="${PAL.gold}"/><ellipse cx="8" cy="${-H * .78}" rx="2.4" ry="3.2" fill="${PAL.gold}"/></g>`;
  }

  // ---- Dreamlings: one small spirit per symbol ----
  function spirit(kind, o) {
    o = Object.assign({ x: 0, y: 0, s: 1, face: 'happy', flip: false }, o);
    const g = id('sp');
    const rim = (c) => `<linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shadeHex(c, .35)}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${shadeHex(c, -.18)}"/></linearGradient>`;
    const glow = `<radialGradient id="${g}g"><stop offset="0" stop-color="${PAL.gold}" stop-opacity=".7"/><stop offset="1" stop-color="${PAL.gold}" stop-opacity="0"/></radialGradient>`;
    const feet = (y, c) => `<ellipse cx="-5" cy="${y}" rx="3.2" ry="2" fill="${c}"/><ellipse cx="5" cy="${y}" rx="3.2" ry="2" fill="${c}"/>`;
    let art = '';
    switch (kind) {
      case 'tooth': art = `<defs>${rim(PAL.cream)}</defs><ellipse cy="1" rx="11" ry="2.4" fill="#000" opacity=".2"/>${feet(-1, '#e9dccb')}<path d="M-12 -30 C-12 -38 -4 -38 0 -35 C4 -38 12 -38 12 -30 C12 -22 9 -16 8 -6 C7 -1 4 -1 3 -6 L1 -12 C0 -14 0 -14 -1 -12 L-3 -6 C-4 -1 -7 -1 -8 -6 C-9 -16 -12 -22 -12 -30Z" fill="url(#${g})"/>` + face(0, -25, o.face, .75); break;
      case 'cloud': art = `<defs>${rim(PAL.cream)}</defs><path d="M-14 -14 C-22 -12 -22 -24 -16 -26 C-22 -34 -10 -36 -14 -30Z" fill="${PAL.rose}" opacity=".9"/><path d="M14 -14 C22 -12 22 -24 16 -26 C22 -34 10 -36 14 -30Z" fill="${PAL.rose}" opacity=".9"/><path d="M-16 -6 C-24 -6 -24 -18 -14 -18 C-14 -28 -2 -30 2 -24 C6 -30 18 -28 16 -18 C24 -18 24 -6 16 -6Z" fill="url(#${g})"/>` + face(0, -14, o.face, .75); break;
      case 'drop': art = `<defs>${rim(PAL.mint)}</defs><ellipse cy="1" rx="10" ry="2.2" fill="#000" opacity=".2"/><path d="M0 -36 C8 -24 13 -18 13 -10 A13 13 0 0 1 -13 -10 C-13 -18 -8 -24 0 -36Z" fill="url(#${g})"/>` + face(0, -11, o.face, .75); break;
      case 'lantern': art = `<defs>${rim(PAL.gold)}${glow}</defs><circle cx="0" cy="-18" r="26" fill="url(#${g}g)"/><path d="M-3 -38 h6 v4 h-6z" fill="${PAL.ink}" opacity=".6"/><path d="M-11 -32 C-14 -24 -14 -12 -11 -6 h22 C14 -12 14 -24 11 -32Z" fill="url(#${g})"/><path d="M-11 -6 C-8 -2 -4 -4 -2 -1 C1 -4 5 -2 8 -4 L11 -6Z" fill="${PAL.lantern}"/>` + face(0, -20, o.face, .75); break;
      case 'snake': art = `<defs>${rim(PAL.gold)}</defs><ellipse cy="1" rx="16" ry="2.4" fill="#000" opacity=".2"/><path d="M-18 -4 C-18 -10 18 -10 18 -4 C18 2 -18 2 -18 -4Z" fill="url(#${g})"/><path d="M-12 -9 C-12 -15 10 -15 10 -9" stroke="${PAL.gold}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M8 -12 C10 -20 4 -24 0 -26" stroke="${PAL.gold}" stroke-width="7" fill="none" stroke-linecap="round"/><ellipse cx="2" cy="-30" rx="9" ry="7.5" fill="url(#${g})"/>` + face(2, -31, 'calm', .65); break;
      case 'moon': art = `<defs>${rim(PAL.moon)}</defs><path d="M6 -44 A22 22 0 1 0 24 -10 A17 17 0 1 1 6 -44Z" fill="url(#${g})"/><path d="M-14 -36 C-12 -48 0 -52 8 -46 C2 -44 -2 -40 -4 -36Z" fill="${PAL.violet}"/><circle cx="-15" cy="-35" r="3.4" fill="${PAL.cream}"/>` + face(-2, -24, 'calm', .8); break;
    }
    return `<g transform="translate(${o.x} ${o.y}) scale(${o.flip ? -o.s : o.s} ${o.s})">${art}</g>`;
  }

  // ---- Backgrounds (320 x 180) ----
  const W = 320, H = 180;
  function sky(top, bot, extra = '') { const g = id('sk'); return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bot}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#${g})"/>${extra}`; }
  function stars(n = 30, seed = 1) { let s = seed * 9301, out = ''; for (let i = 0; i < n; i++) { s = (s * 9301 + 49297) % 233280; const x = s / 233280 * W; s = (s * 9301 + 49297) % 233280; const y = s / 233280 * H * .55; out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(.5 + (i % 3) * .4).toFixed(1)}" fill="${PAL.cream}" opacity="${(.4 + (i % 4) * .15).toFixed(2)}"/>`; } return out; }
  function hall(o = {}) {
    const vx = o.vx != null ? o.vx : 160, vy = 84, doors = [];
    for (let i = 0; i < 6; i++) { const t = 1 - i / 6, w = 26 * t + 4, h = 70 * t + 8, xL = vx - 40 - (160 - 50) * t, xR = vx + 40 + (160 - 50) * t - w; const y = vy - h * .55; doors.push(`<rect x="${xL.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(w / 2).toFixed(1)}" fill="${i % 2 ? '#3a2f7a' : '#433a8c'}"/><circle cx="${(xL + w * .78).toFixed(1)}" cy="${(y + h * .55).toFixed(1)}" r="${(1.6 * t + .4).toFixed(1)}" fill="${PAL.gold}"/>`); doors.push(`<rect x="${xR.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(w / 2).toFixed(1)}" fill="${i % 2 ? '#433a8c' : '#3a2f7a'}"/><circle cx="${(xR + w * .22).toFixed(1)}" cy="${(y + h * .55).toFixed(1)}" r="${(1.6 * t + .4).toFixed(1)}" fill="${PAL.gold}"/>`); }
    const lamps = [0, 1, 2, 3].map(i => { const t = 1 - i / 4, x = vx + (i % 2 ? 1 : -1) * (30 + 60 * t), y = 14 + 10 * (1 - t); return `<circle cx="${x}" cy="${y}" r="${8 * t + 3}" fill="${PAL.lantern}" opacity=".14"/><circle cx="${x}" cy="${y}" r="${3 * t + 1}" fill="${PAL.gold}"/>`; }).join('');
    return sky('#221c5c', '#120f3a') + `<path d="M0 ${H} L${vx - 30} ${vy + 20} L${vx + 30} ${vy + 20} L${W} ${H}Z" fill="#2b2470"/><path d="M${vx - 30} ${vy + 20} L${vx + 30} ${vy + 20} L${vx + 18} ${vy - 4} L${vx - 18} ${vy - 4}Z" fill="#1a1550"/>` +
      `<path d="M${vx - 6} ${H} L${vx - 2} ${vy + 20} L${vx + 2} ${vy + 20} L${vx + 6} ${H}Z" fill="${PAL.lantern}" opacity=".12"/>` + doors.join('') + lamps;
  }
  function bathroom() {
    let tiles = ''; for (let x = 0; x < W; x += 20) for (let y = 0; y < 120; y += 20) tiles += `<rect x="${x + 1}" y="${y + 1}" width="18" height="18" rx="3" fill="${(x + y) % 40 ? '#2d4d7a' : '#2a4772'}"/>`;
    return sky('#22406b', '#1a3157') + tiles + `<rect y="120" width="${W}" height="60" fill="#1a2b4d"/>` +
      `<ellipse cx="160" cy="62" rx="44" ry="52" fill="#c9a46a"/><ellipse cx="160" cy="62" rx="38" ry="46" fill="#9ec9e8"/><path d="M130 34 L150 22 M126 48 L156 26" stroke="#fff" stroke-width="3" opacity=".35" stroke-linecap="round"/>` +
      `<path d="M96 120 h128 a10 10 0 0 1 -10 14 h-108 a10 10 0 0 1 -10 -14z" fill="${PAL.cream}"/><ellipse cx="160" cy="124" rx="40" ry="5" fill="#cfd8e8"/><path d="M160 104 v10" stroke="#b8c2d4" stroke-width="4" stroke-linecap="round"/>`;
  }
  function city(o = {}) {
    const off = o.off || 0, low = o.low || false;
    const layer = (y, col, seed, win) => { let s = seed, out = '', x = -20 - (off * (seed % 3 + 1)) % 40; while (x < W + 20) { s = (s * 9301 + 49297) % 233280; const w = 18 + (s % 22), h = 20 + (s % 50); out += `<rect x="${x.toFixed(1)}" y="${y - h}" width="${w}" height="${h + 80}" fill="${col}"/>`; if (win) for (let wy = y - h + 6; wy < y - 4; wy += 9) for (let wx = x + 4; wx < x + w - 4; wx += 7) { s = (s * 9301 + 49297) % 233280; if (s % 5 === 0) out += `<rect x="${wx.toFixed(1)}" y="${wy}" width="3" height="4" fill="${PAL.gold}" opacity=".85"/>`; } x += w + 2; } return out; };
    return sky('#141a52', '#3b2f7d', stars(40, 3)) + `<circle cx="250" cy="40" r="16" fill="${PAL.moon}"/><circle cx="250" cy="40" r="30" fill="${PAL.moon}" opacity=".12"/>` +
      layer(low ? 150 : 128, '#2a2a6e', 11, false) + layer(low ? 165 : 146, '#211f5a', 7, true) + layer(low ? 182 : 168, '#17153f', 5, true);
  }
  function bedroom(o = {}) {
    return sky('#1c1b4f', '#2a2363') + `<rect x="210" y="22" width="70" height="62" rx="6" fill="#0f1440"/><g opacity=".9">${stars(10, 7).replace(/cx="([\d.]+)"/g, (m, v) => `cx="${(212 + (+v) / W * 66).toFixed(1)}"`).replace(/cy="([\d.]+)"/g, (m, v) => `cy="${(24 + (+v) / 99 * 58).toFixed(1)}"`)}</g><path d="M245 22 v62 M210 53 h70" stroke="#3a3482" stroke-width="3"/><circle cx="262" cy="40" r="7" fill="${PAL.moon}"/>` +
      `<rect y="140" width="${W}" height="40" fill="#231f5a"/><path d="M40 118 h170 a8 8 0 0 1 8 8 v24 h-186 v-24 a8 8 0 0 1 8 -8z" fill="#3d3590"/><rect x="34" y="104" width="16" height="46" rx="4" fill="#2c2670"/><path d="M60 112 h150 v14 h-150z" fill="${PAL.rose}" opacity=".85"/><ellipse cx="72" cy="112" rx="16" ry="7" fill="${PAL.cream}"/>` +
      (o.lamp ? `<circle cx="292" cy="120" r="30" fill="${PAL.lantern}" opacity=".15"/><path d="M286 104 h12 l4 10 h-20z" fill="${PAL.gold}"/><rect x="290" y="114" width="4" height="26" fill="#2c2670"/>` : '');
  }
  function globeLight() { return sky('#0b0d2e', '#151a45', stars(50, 9)) + `<circle cx="160" cy="210" r="140" fill="#1c2370"/><circle cx="160" cy="210" r="140" fill="none" stroke="#6c7cff" stroke-width="3" opacity=".6"/>` + [[120, 96], [150, 84], [196, 92], [176, 104], [132, 112], [210, 110]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === 1 ? 9 : 4}" fill="${i === 1 ? PAL.gold : PAL.cream}" opacity="${i === 1 ? .35 : .5}"/><circle cx="${x}" cy="${y}" r="${i === 1 ? 3.5 : 1.8}" fill="${i === 1 ? PAL.gold : PAL.cream}"/>`).join('') + `<path d="M150 84 Q170 60 196 92 M150 84 Q130 80 120 96" stroke="${PAL.gold}" stroke-width="1.4" fill="none" opacity=".7"/>`; }

  // ---- Storyboard marks ----
  function arrow(x1, y1, x2, y2, bend = 0, col = '#ffffff') {
    const mx = (x1 + x2) / 2 - (y2 - y1) * bend, my = (y1 + y2) / 2 + (x2 - x1) * bend, a = Math.atan2(y2 - my, x2 - mx);
    return `<path d="M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}" stroke="${col}" stroke-width="1.6" fill="none" stroke-dasharray="4 3" opacity=".85"/><path d="M${x2} ${y2} l${(-7 * Math.cos(a - .45)).toFixed(1)} ${(-7 * Math.sin(a - .45)).toFixed(1)} M${x2} ${y2} l${(-7 * Math.cos(a + .45)).toFixed(1)} ${(-7 * Math.sin(a + .45)).toFixed(1)}" stroke="${col}" stroke-width="1.6" opacity=".85"/>`;
  }
  function speed(x, y, n = 4, len = 20, col = '#ffffff') { let o = ''; for (let i = 0; i < n; i++) o += `<path d="M${x} ${y + i * 6} h${-len + i * 3}" stroke="${col}" stroke-width="1.5" stroke-linecap="round" opacity=".55"/>`; return o; }
  function frame(inner, label, vb) { return `<svg viewBox="${vb || `0 0 ${W} ${H}`}" role="img" aria-label="${label || 'Storyboard panel'}">${inner}</svg>`; }

  function shadeHex(h, k) { const n = parseInt(h.slice(1), 16); const f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, '0')).join(''); }

  root.Art = { PAL, POSES, face, dreamer, shade, spirit, hall, bathroom, city, bedroom, globeLight, sky, stars, arrow, speed, frame, W, H };
})(window);
