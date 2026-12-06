// Auto-tagging and "same dream" similarity.
(function () {
  const { SYMBOLS, FIGURES, OBJECTS, FEELINGS, HEALTH } = window.KB;

  // Find symbols (any language) and simple English figures/objects/feelings in free text.
  // The tone is the dream's tag. Older dreams carry a type (nightmare, lucid, vivid, regular): map it,
  // otherwise read it from feelings and signals. With soft = true, return '' when nothing points anywhere.
  function toneOf(d, soft) {
    if (d.tone) return d.tone;
    const k = d.kind, f = d.feelings || [], sg = d.signals || [];
    if (k === 'nightmare' || sg.includes('paralysis') || sg.includes('breath')) return 'eerie';
    if (f.includes('fear') || f.includes('anger')) return 'eerie';
    if (f.includes('anxiety') || f.includes('confusion') || f.includes('shame')) return 'uncanny';
    if (f.includes('sadness') || f.includes('longing')) return 'dusk';
    if (k === 'lucid' || f.includes('joy') || f.includes('love') || f.includes('awe') || f.includes('calm') || f.includes('relief')) return 'sunny';
    if (k === 'vivid') return 'dusk';
    return soft ? '' : 'dusk';
  }
  function tag(text) {
    const t = ' ' + text.toLowerCase().replace(/\b(falling|fell|fall|fallen) out\b/g, 'loose') + ' ';
    const has = w => /[a-z]/.test(w) ? new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')).test(t) : t.includes(w);
    const pos = w => { if (/[a-z]/.test(w)) { const m = new RegExp('(^|[^a-z])' + w.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')).exec(t); return m ? m.index : -1; } return t.indexOf(w); };
    const symbolsAt = SYMBOLS.map(s => ({ id: s.id, at: Math.min(...s.kw.map(pos).map(i => i < 0 ? 1e9 : i)) })).filter(x => x.at < 1e9).sort((a, b) => a.at - b.at);
    // "My teeth fell out" is a teeth dream, not a falling dream.
    const th = symbolsAt.find(x => x.id === 'teeth'), fa = symbolsAt.find(x => x.id === 'falling');
    const symbols = symbolsAt.filter(x => !(x.id === 'falling' && th && Math.abs(th.at - fa.at) < 25)).map(x => x.id);
    const figures = FIGURES.filter(f => has(f) || (f === 'mother' && /\b(mom|mum|mama)\b|妈|madre|mère|mãe|أمي|माँ|мама/.test(t)) || (f === 'father' && /\b(dad|papa)\b|爸|padre|père|pai|أبي|पिता|папа/.test(t)) || (f === 'deceased relative' && symbols.includes('deceased')));
    const objects = OBJECTS.filter(o => has(o));
    const feelings = FEELINGS.filter(f => has(f) || (f === 'fear' && /\b(scared|afraid|terrified|panic)\b|害怕|怕|miedo|peur|medo|خوف|डर|страх/.test(t)) || (f === 'joy' && /\b(happy|free)\b|开心|feliz|heureux/.test(t)) || (f === 'calm' && /\b(peaceful|quiet)\b|平静|tranquil|calme/.test(t)));
    const lucidOrNight = /lucid|knew (that )?i was dreaming|reali[sz]ed (that )?i was dreaming|清醒梦|知道自己在做梦|sabía que estaba soñando|je savais que je rêvais|sabia que estava sonhando|明晰夢|夢だと気づ|осознанн|знал, что сплю/.test(t) ? 'lucid'
      : /nightmare|噩梦|恶梦|pesadilla|cauchemar|pesadelo|كابوس|दुःस्वप्न|बुरा सपना|悪夢|кошмар|ndoto mbaya|terrif|screaming/.test(t) ? 'nightmare'
      : /vivid|so real|felt real|很真实|特别真实|muy real|si réel|tão real|リアル|как наяву/.test(t) ? 'vivid' : '';
    const tone = lucidOrNight === 'nightmare' ? 'eerie' : toneOf({ feelings, symbols, kind: lucidOrNight }, true);
    return { symbols, figures, objects, feelings, tone };
  }

  // Word tokens for text similarity; CJK uses character pairs.
  const STOP = new Set('the and was were with that this then there they them have had into from when what just like very about your mine were been would could i my me a an of to in on at it is as but so for not no'.split(' '));
  function tokens(text) {
    const s = (text || '').toLowerCase();
    const out = new Set();
    for (const w of s.split(/[^\p{L}\p{N}]+/u)) if (w.length > 3 && !STOP.has(w) && !/[぀-鿿]/.test(w)) out.add(w.slice(0, 7));
    const cjk = s.replace(/[^぀-鿿]/g, '');
    for (let i = 0; i < cjk.length - 1; i++) out.add(cjk.slice(i, i + 2));
    return out;
  }
  const jac = (a, b) => { if (!a.size && !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };
  const set = a => new Set(a || []);

  function features(d) {
    if (!d._f) Object.defineProperty(d, '_f', { value: { sym: set(d.symbols), fig: set((d.figures || []).filter(f => f !== 'myself')), obj: set(d.objects), feel: set(d.feelings), sig: set((d.signals || []).filter(s => s !== 'recurring')), tok: tokens(d.text) }, enumerable: false });
    return d._f;
  }

  // Score 0..1. Symbols matter most; words help within the same language.
  function similarity(a, b) {
    const A = features(a), B = features(b);
    const sym = jac(A.sym, B.sym);
    const s = 0.55 * sym + 0.12 * jac(A.feel, B.feel) + 0.08 * jac(A.obj, B.obj) + 0.07 * jac(A.fig, B.fig) + 0.06 * jac(A.sig, B.sig) + 0.12 * Math.min(1, jac(A.tok, B.tok) * 3);
    return Math.min(1, s * (a.weather && a.weather === b.weather ? 1.04 : 1) * (toneOf(a) === toneOf(b) ? 1.05 : 1));
  }

  function rank(query, list, opts = {}) {
    const res = [];
    for (const d of list) {
      if (d === query || d.id === query.id) continue;
      const sc = similarity(query, d);
      if (sc >= (opts.min || 0.18)) res.push({ d, sc });
    }
    res.sort((x, y) => y.sc - x.sc);
    return opts.limit ? res.slice(0, opts.limit) : res;
  }

  // Which health notes this dream touches. A note needs at least one body signal or the combination it names.
  function health(d) {
    const sig = set(d.signals), sym = set(d.symbols), fig = set(d.figures), feel = set(d.feelings);
    return HEALTH.filter(h => {
      const m = h.match;
      if (!m.signals && !m.symbols) return false;
      const sigHit = (m.signals || []).some(x => sig.has(x));
      if (h.id === 'ptsd') return sig.has('recurring') && feel.has('fear') && (d.count || 1) >= 3;
      if (h.id === 'mood') return sig.has('recurring') && feel.has('sadness');
      if (h.id === 'paralysis') return sig.has('paralysis');
      return sigHit;
    });
  }

  window.Match = { tag, similarity, rank, health, tokens, toneOf };
})();
