// Unit tests for the "same dream" recommender in the browser (js/recs.js), run on the 1,000 sample
// dreams. No database needed:  npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ctx = vm.createContext({ console });
ctx.window = ctx;
for (const f of ['js/kb.js', 'js/match.js', 'js/recs.js']) vm.runInContext(fs.readFileSync(path.join(repo, f), 'utf8'), ctx, { filename: f });
const { Recs, Match } = ctx;
const samples = JSON.parse(fs.readFileSync(path.join(repo, 'data/dreams.json'), 'utf8'));
const byId = new Map(samples.map(d => [d.id, d]));

test('the neighbour maths matches the database test: two people beat one, never the dream itself', () => {
  const ev = [['b', 'fall', 1], ['b', 'teeth', 1], ['c', 'fall', 1], ['c', 'teeth', 1], ['c', 'fly', 2], ['d', 'fall', 1], ['d', 'sea', 0.5]];
  const n = Recs.neighbors(ev, 'fall', null);
  assert.deepEqual([...n.entries()].sort((a, b) => b[1].score - a[1].score)[0][0], 'teeth');
  assert.equal(n.get('teeth').people, 2);
  assert.equal(n.get('fly').people, 1);
  assert.ok(!n.has('fall'));
  // a liked "fly": c is the link, so "teeth" gains for a; d's own actions are not evidence for d.
  const forA = Recs.neighbors(ev.concat([['a', 'fly', 1]]), 'fall', 'a');
  assert.ok(forA.get('teeth').score > n.get('teeth').score);
  assert.ok(!Recs.neighbors(ev, 'fall', 'd').has('sea'));
});

test('the Store state becomes weighted events', () => {
  const ev = Recs.eventsFrom({
    dreams: [{ id: 'x', authorId: 'u1' }], likes: [{ uid: 'u2', dreamId: 'x' }], comments: [{ authorId: 'u3', dreamId: 'x' }],
    messages: [{ authorId: 'u4', toDreamId: 'x' }], links: [{ authorId: 'u1', from: 'x', to: 'y' }]
  });
  assert.deepEqual(Array.from(ev, e => e.join(':')), ['u1:x:3', 'u2:x:1', 'u3:x:2', 'u4:x:2', 'u1:x:3', 'u1:y:3']);
});

test('with no behaviour, best match falls back to how alike the dreams are', () => {
  const q = samples.find(d => (d.symbols || []).includes('teeth'));
  const res = Recs.recommend(q, samples, { now: Date.parse('2026-12-14T00:00:00Z') });
  assert.ok(res.length > 10, 'sample dreams have plenty of alike dreams');
  assert.ok(res.every(x => x.alike && x.sc >= 0.25 && x.people === 0));
  const best = Recs.sort(res, 'best').slice(0, 10), alike = Recs.sort(res, 'alike').slice(0, 10);
  assert.ok(best[0].sc >= alike[9].sc, 'the top match is still a very alike dream');
  assert.ok(best.every(x => (x.d.symbols || []).some(y => q.symbols.includes(y))), 'each top match shares a symbol');
  assert.ok(best.slice(0, 3).every(x => q.symbols.every(y => x.d.symbols.includes(y))), 'the top 3 share every symbol');
});

test('people can lift a dream that is only a little alike into the list', () => {
  const q = samples[0];
  const far = samples.find(d => d !== q && Match.similarity(q, d) >= 0.12 && Match.similarity(q, d) < 0.25);
  const without = Recs.recommend(q, samples);
  assert.ok(!without.some(x => x.d === far));
  const people = new Map([[far.id, { score: 1, people: 3 }]]);
  const withPeople = Recs.sort(Recs.recommend(q, samples, { people }), 'best');
  const hit = withPeople.find(x => x.d === far);
  assert.ok(hit && !hit.alike && hit.people === 3);
  const lone = new Map([[far.id, { score: 1, people: 1 }]]);
  assert.ok(!Recs.recommend(q, samples, { people: lone }).some(x => x.d === far), 'one person is not enough to add an unlike dream');
});

test('every sort orders the list the way its name says', () => {
  const q = byId.get('m0001');
  const res = Recs.recommend(q, samples, { min: 0.15 });
  const check = (by, ok) => { const s = Recs.sort(res, by); for (let i = 1; i < s.length; i++) assert.ok(ok(s[i - 1], s[i]), `${by} at ${i}`); };
  check('best', (a, b) => a.rec >= b.rec);
  check('alike', (a, b) => a.sc >= b.sc);
  check('new', (a, b) => a.d.ts >= b.d.ts);
  check('liked', (a, b) => a.likes >= b.likes);
  check('near', (a, b) => a.km <= b.km);
  check('often', (a, b) => (a.d.count || 1) >= (b.d.count || 1));
  assert.deepEqual(Array.from(Recs.SORTS, s => s.id), ['best', 'alike', 'new', 'liked', 'near', 'often']);
});

test('distance and the "seen" nudge', () => {
  assert.ok(Math.abs(Recs.km({ lat: 51.51, lon: -0.13 }, { lat: 48.86, lon: 2.35 }) - 343) < 5, 'London to Paris is about 343 km');
  const q = byId.get('m0001');
  const now = Date.parse('2026-12-14T00:00:00Z');
  const top = Recs.sort(Recs.recommend(q, samples, { now }), 'best')[0];
  const again = Recs.recommend(q, samples, { now, seen: new Set([top.d.id]) }).find(x => x.d === top.d);
  assert.ok(Math.abs(again.rec - top.rec * 0.85) < 1e-9);
});
