// Places: read where a dream happened from its plain text, the way "Find symbols" reads its symbols.
// "I got lost in Kyoto" -> Kyoto -> the nearest big city on the map (Osaka, Japan, East Asia).
// Free and local: the names live in data/places.json (built by scripts/build-places.mjs from
// Natural Earth, public domain), about 1,300 cities, countries, regions and landmarks in the site's
// 10 languages. No network call and no AI call when it reads.
(function () {
  let D = null, wait = null;

  // One spelling for matching: no accents or Arabic vowel marks, lower case, words split by single spaces.
  // The build script uses this same function, so names and text always meet in the same form.
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  // Chinese and Japanese have no spaces between words, so those runs are searched inside.
  const CJK = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\u30fc\\u3005\\u30fb\\u00b7';
  const TOKEN = new RegExp(`[${CJK}]+|(?:(?![${CJK}])[\\p{L}\\p{M}\\p{N}])+`, 'gu');
  const isCJK = new RegExp(`^[${CJK}]`, 'u');
  const KANA = /[\p{sc=Katakana}\u30fc]/u;

  // A name that is also an everyday word ("turkey", "lima", "Jordan" the friend) only counts with a capital
  // letter and after a place word such as "in", "to", "en", "à", "в", "في" (or before "में", "に", "で").
  const CUE_BEFORE = new Set(('in at to from near into onto toward towards around across through over outside inside visit visited visiting reached leaving ' +
    'en a al desde hacia por cerca au aux vers depuis dans pres em no na nos nas ao para pra perto ' +
    'в во на из до к ко около через по katika kwenda kutoka huko nchini mjini jijini في الى إلى من نحو قرب').split(' ').map(norm));
  const SKIP = new Set('the a an la el los las le les l o os as de del do da dos das d'.split(' '));
  const CUE_AFTER = new Set('में से तक को पर'.split(' ').map(norm));
  const CJK_BEFORE = '在去到从從回往于於至';
  const CJK_AFTER = /^(市|に|で|へ|から|の街|の町)/;
  // 日本人, 中国菜, 意大利面, 日本語: a person, a dish or a language, not a place.
  const CJK_NOT_PLACE = /^(人|菜|料理|面|麺|语|語|话|話|式|刀|车|車|产|製|制|风味|口音|队|隊|电影|映画|字|小异|装|洋|藤)/;
  // Names that start with an article are plain words in small letters: los ángeles = the angels, la paz = the peace.
  const ARTICLE = new Set(['los', 'las', 'la', 'el', 'le', 'les', 'l', 'al']);

  function use(data) {
    D = data;
    D.names = {};
    D.places.forEach((p, i) => String(p[4] || '').split('|').forEach(k => { if (k && D.names[k] == null) D.names[k] = i; }));
    D.ambigSet = new Set(D.ambig || []);
    const keys = Object.keys(D.names);
    D.maxWords = Math.max(1, ...keys.filter(k => !isCJK.test(k)).map(k => k.split(' ').length));
    D.maxCJK = Math.max(2, ...keys.filter(k => isCJK.test(k)).map(k => k.length));
    return D;
  }
  function load(url) {
    if (!wait) wait = fetch(url || 'data/places.json').then(r => (r.ok ? r.json() : null)).then(j => (j ? use(j) : null)).catch(() => null);
    return wait;
  }

  function tokenize(text) {
    const out = [];
    for (const m of String(text).matchAll(TOKEN)) {
      const cjk = isCJK.test(m[0]);
      out.push({ raw: m[0], at: m.index, cjk, n: cjk ? norm(m[0]).replace(/ /g, '') : norm(m[0]) });
    }
    return out;
  }
  // Arabic joins "in", "to", "and" to the next word: بباريس = in Paris, للقاهرة = to Cairo.
  function variants(t) {
    const v = [{ n: t.n, cue: false }];
    if (!/^[\u0600-\u06ff]/.test(t.n) || t.n.length < 4) return v;
    if (t.n.startsWith('لل')) v.push({ n: 'ال' + t.n.slice(2), cue: true, cut: true });
    for (const p of ['وب', 'ول', 'فب', 'فل', 'ب', 'ل', 'و', 'ف']) if (t.n.startsWith(p)) v.push({ n: t.n.slice(p.length), cue: /[بل]/.test(p), cut: true });
    return v;
  }
  // Russian changes the end of a name: в Москве, из Парижа, в Китае. Try the dictionary forms.
  const RU_END = ['ою', 'ои', 'ью', 'еи', 'ем', 'ом', 'ы', 'и', 'е', 'у', 'ю', 'я', 'а'];
  function ruBases(w) {
    const out = [];
    if (!/[\u0430-\u044f]$/.test(w) || w.length < 4) return out;
    for (const e of RU_END) if (w.endsWith(e)) { const st = w.slice(0, -e.length); if (st.length >= 2) out.push(st, st + 'а', st + 'я', st + 'ь', st + 'и'); }
    return out;
  }
  function lookup(words) {
    const k = words.join(' ');
    if (D.names[k] != null) return k;
    for (const b of ruBases(words[words.length - 1])) { const k2 = words.slice(0, -1).concat(b).join(' '); if (D.names[k2] != null) return k2; }
    return null;
  }
  const upper = c => c !== c.toLowerCase();
  function cueBefore(toks, i) {
    for (let j = i - 1, skipped = 0; j >= 0 && skipped <= 2; j--) {
      if (CUE_BEFORE.has(toks[j].n)) return true;
      if (!SKIP.has(toks[j].n)) return false;
      skipped++;
    }
    return false;
  }
  const place = idx => { const p = D.places[idx]; return { label: p[0], target: p[1], kind: p[2], cc: p[3] || '' }; };

  // Every place named in the text, in the order written.
  // Each hit: { at, raw, label, target, kind, cc }. kind c = city or landmark, n = country, r = region;
  // target is the nearest big city on the site's map (for c and n) or the region name (for r).
  function find(text) {
    if (!D || !text) return [];
    const toks = tokenize(text), out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.cjk) { scanCJK(t, out); continue; }
      let hit = null;
      for (const v of variants(t)) {
        for (let k = Math.min(D.maxWords, toks.length - i); k >= 1; k--) {
          const rest = toks.slice(i + 1, i + k);
          if (rest.some(x => x.cjk)) continue;
          const key = lookup([v.n].concat(rest.map(x => x.n)));
          // A joined letter cut off a short word leaves almost anything (بابًا, a door, is not ب + ابا), so cut words need 4 letters, or a country.
          if (key && v.cut && key.length < 4 && D.places[D.names[key]][2] !== 'n') continue;
          if (key) { hit = { k, key, idx: D.names[key], cue: v.cue }; break; }
        }
        if (hit) break;
      }
      if (!hit) continue;
      const last = toks[i + hit.k - 1], end = last.at + last.raw.length;
      // Written with a capital (Turkey, not turkey), unless the script has no capitals.
      const c0 = t.raw[0], cased = c0.toLowerCase() === c0.toUpperCase() || upper(c0);
      if (hit.k > 1 && ARTICLE.has(t.n) && !cased) continue;
      if (D.ambigSet.has(hit.key)) {
        const cue = hit.cue || cueBefore(toks, i) || (toks[i + hit.k] && CUE_AFTER.has(toks[i + hit.k].n));
        const possessive = /^['’]s\b/.test(text.slice(end));
        if (!cased || !cue || possessive) continue;
      }
      out.push(Object.assign({ at: t.at, raw: text.slice(t.at, end) }, place(hit.idx)));
      i += hit.k - 1;
    }
    return out.sort((a, b) => a.at - b.at);

    function scanCJK(t, out) {
      const s = t.n;
      for (let p = 0; p < s.length;) {
        let found = 0;
        for (let L = Math.min(D.maxCJK, s.length - p); L >= 2; L--) {
          const key = s.substr(p, L), idx = D.names[key];
          if (idx == null) continue;
          // Katakana names must stand alone: パリ is Paris, パリパリ is crunchy.
          if (KANA.test(key[0]) && KANA.test(s[p - 1] || '')) continue;
          if (KANA.test(key[key.length - 1]) && KANA.test(s[p + L] || '')) continue;
          if (CJK_NOT_PLACE.test(s.slice(p + L))) continue;
          if (D.ambigSet.has(key) && !(CJK_BEFORE.includes(s[p - 1] || '') || CJK_AFTER.test(s.slice(p + L)))) continue;
          out.push(Object.assign({ at: t.at + p, raw: key }, place(idx)));
          found = L; break;
        }
        p += found || 1;
      }
    }
  }

  // The one place to use: the first city or country named; a country gives way to a later city in it
  // ("in Japan, in Kyoto" -> Kyoto). Regions are kept apart, for the region search.
  // Returns { label, raw, city, region, kind } or null. city is '' when only a region is named.
  function pick(text) {
    const hits = find(text);
    if (!hits.length) return null;
    const spots = hits.filter(h => h.kind !== 'r');
    let best = spots[0] || null;
    if (best && best.kind === 'n') best = spots.find(h => h.kind === 'c' && h.cc && h.cc === best.cc) || best;
    const reg = hits.find(h => h.kind === 'r');
    if (best) return { label: best.label, raw: best.raw, city: best.target, region: '', kind: best.kind };
    return { label: reg.label, raw: reg.raw, city: '', region: reg.target, kind: 'r' };
  }

  window.Places = { norm, use, load, find, pick, ready: () => !!D };
})();
