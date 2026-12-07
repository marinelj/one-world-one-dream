// Dream objects that have no built-in model ("a sewing machine").
// 1. A real model from the growing library (assets/library.json, made every night by Antigravity), loaded only when a dream needs it.
// 2. Otherwise a stand-in shape that Claude draws once per object. It is kept in the shared db collection `objects`,
//    so only the first dreamer pays for the Claude call, and the nightly job knows what to model next.
(function () {
  const slug = n => String(n || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const base = document.currentScript && document.currentScript.src ? new URL('../assets/', document.currentScript.src).href : 'assets/';
  const LSK = 'owod.objects.v1', mem = new Map(), counted = new Set();
  let sample = null, db = null, libP = null, local = {};
  try { local = JSON.parse(localStorage.getItem(LSK)) || {}; } catch (e) { local = {}; }
  if (window.claude && typeof window.claude.use === 'function') {
    window.claude.use('sample').then(s => { sample = s; }).catch(() => {});
    window.claude.use('db').then(d => { db = d; }).catch(() => {});
  }
  const library = () => libP || (libP = fetch(base + 'library.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => (j && Array.isArray(j.objects) ? j.objects : [])));

  const SHAPES = ['box', 'cylinder', 'sphere', 'cone', 'torus'];
  function recipePrompt(name, h) {
    return `Design a simple 3D stand-in for "${name}" (about ${h} m tall) for a first-person dream game. Build it from 6 to 20 primitive shapes so it is clearly recognisable.
Units are metres, at real size. The origin is at the bottom centre on the ground (y = 0 is the floor) and the front faces +z.
Shapes and their "size": box [width, height, depth]; cylinder [radius, height]; sphere [radius]; cone [radius, height]; torus [radius, tube].
"pos" is the shape's centre [x, y, z]. "rot" is [x, y, z] in degrees. "color" is a CSS hex colour. "metal" and "rough" go from 0 to 1.
Reply with JSON only: {"parts":[{"shape":"box","size":[0.4,0.2,0.2],"pos":[0,0.1,0],"rot":[0,0,0],"color":"#c8c8c8","metal":0.1,"rough":0.6}]}`;
  }
  function cleanRecipe(r) {
    if (!r || !Array.isArray(r.parts)) return null;
    const num = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d; };
    const vec = (v, n, a, b, d) => Array.from({ length: n }, (_, i) => num(Array.isArray(v) ? v[i] : undefined, a, b, d));
    const parts = r.parts.slice(0, 24).filter(p => p && SHAPES.includes(p.shape)).map(p => ({
      shape: p.shape, size: vec(p.size, 3, .005, 20, .1), pos: vec(p.pos, 3, -20, 40, 0), rot: vec(p.rot, 3, -360, 360, 0),
      color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#b8b8b8', metal: num(p.metal, 0, 1, .1), rough: num(p.rough, 0, 1, .6)
    }));
    return parts.length ? { parts } : null;
  }
  // -> Promise of {glb, height} | {recipe, height} | null
  function resolve(name, height) {
    const id = slug(name); if (!id) return Promise.resolve(null);
    if (mem.has(id)) return mem.get(id);
    const p = (async () => {
      const lib = await library();
      const hit = lib.find(o => o.id === id || (o.aliases || []).some(a => slug(a) === id));
      if (hit && hit.file) return { glb: (window.DW_MODELS && window.DW_MODELS['dream/' + hit.id]) || base + hit.file, height: hit.height || height };
      let doc = null;
      if (db) { try { const s = await db.collection('objects').doc(id).get(); const ex = typeof s.exists === 'function' ? s.exists() : s.exists; if (ex) doc = s.data(); } catch (e) { /* offline or no access */ } }
      if (!doc && local[id]) doc = local[id];
      const rec = doc && cleanRecipe(doc.recipe);
      if (rec) {
        if (db && doc && !counted.has(id)) { counted.add(id); db.collection('objects').doc(id).update({ count: (doc.count || 1) + 1, lastSeen: new Date().toISOString() }).catch(() => {}); }
        return { recipe: rec, height: doc.height || height };
      }
      if (!sample) return null;
      let made = null;
      try { made = cleanRecipe(await sample.json(recipePrompt(name, height), { modelTier: 'default' })); } catch (e) { mem.delete(id); return null; }
      if (!made) { mem.delete(id); return null; }
      const now = new Date().toISOString(), row = { name: String(name).slice(0, 60), height, recipe: made, count: 1, firstSeen: now, lastSeen: now, status: 'stand-in' };
      local[id] = row; try { localStorage.setItem(LSK, JSON.stringify(local)); } catch (e) { /* storage full */ }
      if (db) db.collection('objects').doc(id).set(row).catch(() => {});
      return { recipe: made, height };
    })();
    mem.set(id, p); return p;
  }
  window.DreamObjects = { resolve, slug, cleanRecipe, recipePrompt };
  if (typeof module !== 'undefined') module.exports = window.DreamObjects;
})();
