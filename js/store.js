// Store: shared mode uses the artifact database (all visitors see the same dreams, likes,
// comments, messages and connections). Site mode is the OneDream website (accounts + Supabase).
// Anywhere else it falls back to this browser only.
(function () {
  const LS = 'owod.v1';
  const listeners = new Set();
  const state = { mode: 'local', uid: null, nick: null, dreams: [], likes: [], comments: [], messages: [], links: [], canWrite: true };
  let db = null;

  function load() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
  function save() {
    if (state.mode !== 'local') return;
    try { localStorage.setItem(LS, JSON.stringify({ uid: state.uid, nick: state.nick, dreams: state.dreams, likes: state.likes, comments: state.comments, messages: state.messages, links: state.links })); } catch (e) { /* storage full or blocked */ }
  }
  const emit = () => listeners.forEach(f => f(state));
  const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  const ADJ = ['Quiet', 'Blue', 'Silver', 'Night', 'Paper', 'Velvet', 'Hidden', 'Soft', 'Wandering', 'Lunar', 'Salt', 'Amber'];
  const NOUN = ['Heron', 'Moth', 'Lantern', 'Fox', 'Comet', 'Willow', 'Owl', 'Pebble', 'Crane', 'Koi', 'Sparrow', 'Tide'];
  const saved = load();
  state.uid = saved.uid || 'local-' + rid();
  state.nick = saved.nick || ADJ[Math.floor(Math.random() * ADJ.length)] + ' ' + NOUN[Math.floor(Math.random() * NOUN.length)] + ' ' + (10 + Math.floor(Math.random() * 90));
  for (const k of ['dreams', 'likes', 'comments', 'messages', 'links']) state[k] = saved[k] || [];
  save();

  async function connect(onStatus) {
    // On the OneDream website (web/), accounts and the shared database come from Supabase:
    // the site's bridge takes over this Store (see web/lib/site-bridge.ts).
    const site = window.OneDreamSite;
    if (site && typeof site.attachStore === 'function') {
      try { await site.attachStore({ state, emit, onStatus, api: window.Store }); }
      catch (e) { console.error(e); onStatus && onStatus('error'); }
      return;
    }
    if (!window.claude || typeof window.claude.use !== 'function') return;
    try {
      db = await window.claude.use('db');
      const user = await window.claude.use('user');
      if (!db) return;
      const id = user && await user.id();
      if (id) state.uid = 'u-' + id;
      if (user && user.can) { const w = await user.can('data.write'); if (w === false) state.canWrite = false; }
      state.mode = 'shared';
      for (const k of ['dreams', 'likes', 'comments', 'messages', 'links']) state[k] = [];
      let first = 0;
      const timer = setTimeout(() => onStatus && onStatus('slow'), 10000);
      for (const k of ['dreams', 'likes', 'comments', 'messages', 'links']) {
        db.collection(k).onSnapshot(snap => {
          state[k] = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
          if (!snap.metadata.fromCache && ++first >= 1) clearTimeout(timer);
          emit();
        }, e => { onStatus && onStatus('error', e && e.code); });
      }
      onStatus && onStatus('shared');
      emit();
    } catch (e) { db = null; state.mode = 'local'; }
  }

  async function put(coll, id, data) {
    const row = Object.assign({ id }, data);
    if (db) {
      try { await db.collection(coll).doc(id).set(data); }
      catch (e) {
        if (e && e.code === 'invalid_argument') state.canWrite = false;
        throw e;
      }
    } else { const arr = state[coll]; const i = arr.findIndex(r => r.id === id); if (i >= 0) arr[i] = row; else arr.push(row); save(); emit(); }
  }
  async function del(coll, id) {
    if (db) await db.collection(coll).doc(id).delete();
    else { state[coll] = state[coll].filter(r => r.id !== id); save(); emit(); }
  }

  window.Store = {
    state, connect, on: f => { listeners.add(f); f(state); },
    async addDream(d) { const id = 'd' + rid(); await put('dreams', id, Object.assign({}, d, { authorId: state.uid, author: state.nick, ts: new Date().toISOString() })); return id; },
    async bumpCount(d) { await put('dreams', d.id, Object.assign({}, strip(d), { count: (d.count || 1) + 1, lastTs: new Date().toISOString() })); },
    async toggleLike(dreamId) {
      const id = (dreamId + '__' + state.uid).replace(/[^\w.~:@+-]/g, '_');
      if (state.likes.some(l => l.id === id)) await del('likes', id); else await put('likes', id, { dreamId, uid: state.uid });
    },
    async comment(dreamId, text) { await put('comments', 'c' + rid(), { dreamId, text, author: state.nick, authorId: state.uid, ts: new Date().toISOString() }); },
    async message(dream, text) { await put('messages', 'm' + rid(), { toDreamId: dream.id, toAuthorId: dream.authorId, text, author: state.nick, authorId: state.uid, ts: new Date().toISOString() }); },
    async connectDreams(fromId, toId) { await put('links', 'l' + rid(), { from: fromId, to: toId, authorId: state.uid, ts: new Date().toISOString() }); },
    async unlink(id) { await del('links', id); }
  };
  function strip(d) { const o = Object.assign({}, d); delete o.id; delete o._v; delete o._i; return o; }
})();
