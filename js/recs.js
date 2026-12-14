// "Who has the same dream as you" as a small recommender, and the ways to sort it.
//
// Best match = what the dreams say + what people do:
//   0.60 x how alike the two dreams are (Match.similarity)
// + 0.25 x collaborative filtering: people who liked, commented on, connected or opened this dream
//          (and the dreams you engaged with) also did that to these dreams, trusted more as more people back it
// + 0.10 x likes (log scale)  + 0.05 x freshness (a month-long fade)
// Dreams you already opened drop a little. The weights are a first guess, to tune with real traffic.
// With no behaviour yet (the sample dreams, a new site) the people part is empty, so the list falls back
// to how alike the dreams are, nudged by likes. On the website the database works out the people part
// (same_dream_neighbors, supabase/migrations/20261214180000_same_dream_recs.sql); in the artifact and
// local copies, where every like and comment is in the browser, neighbors() below does the same maths.
(function () {
  const SORTS = [
    { id: 'best', label: 'Best match for you', hint: 'How alike the dreams are, plus what dreamers like you liked, commented on and opened.' },
    { id: 'alike', label: 'Most alike', hint: 'Only how alike the dreams are: shared symbols, feelings, things and words.' },
    { id: 'new', label: 'Newest', hint: 'The latest dreams first.' },
    { id: 'liked', label: 'Most liked', hint: 'The dreams with the most likes first.' },
    { id: 'near', label: 'Nearest to this dream', hint: 'Dreamers closest to where this dream was dreamt first.' },
    { id: 'often', label: 'Dreamt most often', hint: 'Recurring dreams first: the ones dreamt again and again.' }
  ];
  const W = { alike: 0.6, people: 0.25, liked: 0.1, fresh: 0.05 };
  // Engagement weights, the same as the database's: own dream 3, connection 3, comment 2, message 2,
  // like 1, opened 0.5 to 1. One person's weight on one dream is capped at 4.
  const EV = { own: 3, link: 3, comment: 2, message: 2, like: 1 };
  const CAP = 4;

  // Everything people did, as [person, dream, weight], from the Store's state (artifact and local copies).
  function eventsFrom(state, views) {
    const out = [];
    for (const d of state.dreams || []) if (d.authorId) out.push([d.authorId, d.id, EV.own]);
    for (const l of state.likes || []) out.push([l.uid, l.dreamId, EV.like]);
    for (const c of state.comments || []) out.push([c.authorId, c.dreamId, EV.comment]);
    for (const m of state.messages || []) out.push([m.authorId, m.toDreamId, EV.message]);
    for (const k of state.links || []) { out.push([k.authorId, k.from, EV.link]); out.push([k.authorId, k.to, EV.link]); }
    for (const [u, d, n] of views || []) out.push([u, d, Math.min(1, 0.4 + 0.1 * n)]);
    return out.filter(e => e[0] && e[1]);
  }

  // Item-to-item collaborative filtering: score(c) = sum over seeds s of weight(s) x cosine(s, c),
  // the cosine taken over other people (never you). Seeds: this dream (1) and up to 50 of yours (0.5).
  // Returns Map(dreamId -> { score, people }).
  function neighbors(events, dreamId, uid) {
    const byUser = new Map(), byDream = new Map();
    const add = (m, k1, k2, w) => { let x = m.get(k1); if (!x) m.set(k1, x = new Map()); x.set(k2, Math.min(CAP, (x.get(k2) || 0) + w)); };
    for (const [u, d, w] of events) add(byUser, u, d, w);
    for (const [u, ds] of byUser) for (const [d, w] of ds) add(byDream, d, u, w);
    const norm = new Map();
    const normOf = d => { if (!norm.has(d)) { let s = 0; for (const [u, w] of byDream.get(d) || []) if (u !== uid) s += w * w; norm.set(d, Math.sqrt(s)); } return norm.get(d); };
    const seeds = [[dreamId, 1]];
    const mine = [...(byUser.get(uid) || new Map())].filter(([d]) => d !== dreamId).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 50);
    for (const [d] of mine) seeds.push([d, 0.5]);
    const out = new Map();
    for (const [seed, s] of seeds) {
      const ns = normOf(seed); if (!ns) continue;
      for (const [u, w1] of byDream.get(seed) || []) {
        if (u === uid) continue;
        for (const [c, w2] of byUser.get(u)) {
          if (c === seed || c === dreamId) continue;
          const nc = normOf(c); if (!nc) continue;
          let x = out.get(c); if (!x) out.set(c, x = { score: 0, who: new Set() });
          x.score += s * w1 * w2 / (ns * nc); x.who.add(u);
        }
      }
    }
    return new Map([...out].map(([c, x]) => [c, { score: x.score, people: x.who.size }]));
  }

  const rad = x => x * Math.PI / 180;
  function km(a, b) {
    if (!isFinite(a.lat) || !isFinite(a.lon) || !isFinite(b.lat) || !isFinite(b.lon)) return Infinity;
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // The candidate list for one dream: alike dreams (similarity >= min), plus dreams at least 2 other
  // people back that are a little alike. Each entry: { d, sc, cf, people, likes, km, rec }.
  function recommend(query, list, o = {}) {
    const min = o.min == null ? 0.25 : o.min, people = o.people || new Map(), seen = o.seen || new Set();
    const likesOf = o.likes || (d => d.likes || 0), now = o.now || Date.now();
    const res = [];
    let maxCf = 0, maxLikes = 1;
    for (const v of people.values()) if (v.score > maxCf) maxCf = v.score;
    for (const d of list) {
      if (d === query || d.id === query.id) continue;
      const sc = Match.similarity(query, d), p = people.get(d.id);
      if (sc < min && !(p && p.people >= 2 && sc >= 0.12)) continue;
      const likes = likesOf(d); if (likes > maxLikes) maxLikes = likes;
      res.push({ d, sc, cf: p ? p.score : 0, people: p ? p.people : 0, likes, km: km(query, d), alike: sc >= min });
    }
    for (const x of res) {
      const trust = x.people / (x.people + 2); // 1 person 0.33, 2 people 0.5, 6 people 0.75
      const days = Math.max(0, (now - Date.parse(x.d.ts)) / 864e5) || 0;
      x.rec = W.alike * x.sc + W.people * (maxCf ? x.cf / maxCf : 0) * trust + W.liked * Math.log1p(x.likes) / Math.log1p(maxLikes) + W.fresh * Math.exp(-days / 30);
      if (seen.has(x.d.id)) x.rec *= 0.85;
    }
    return res;
  }

  const ORDER = {
    best: (a, b) => b.rec - a.rec,
    alike: (a, b) => b.sc - a.sc,
    new: (a, b) => String(b.d.ts || '').localeCompare(String(a.d.ts || '')) || b.rec - a.rec,
    liked: (a, b) => b.likes - a.likes || b.rec - a.rec,
    near: (a, b) => a.km - b.km || b.rec - a.rec,
    often: (a, b) => (b.d.count || 1) - (a.d.count || 1) || b.rec - a.rec
  };
  const sort = (res, by) => res.slice().sort(ORDER[by] || ORDER.best);

  window.Recs = { SORTS, W, eventsFrom, neighbors, recommend, sort, km };
})();
