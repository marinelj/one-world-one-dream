// Tests for the "same dream" recommender in the database
// (supabase/migrations/20261214180000_same_dream_recs.sql). Like db.test.mjs they make test
// accounts and dreams, so they refuse to run against anything but a local Supabase.
//
//   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_PUBLISHABLE_KEY=... SUPABASE_SECRET_KEY=... npm run test:db
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const URL_ = process.env.SUPABASE_URL;
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
if (!URL_ || !PUB || !SECRET) throw new Error('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.');
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL_) && process.env.ALLOW_REMOTE !== '1') throw new Error('Refusing to run outside a local Supabase.');

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SECRET, opts);
const anon = createClient(URL_, PUB, opts);
const stamp = Date.now().toString(36);
const users = {};
const S = {}; // sample dream ids by name

async function makeUser(tag) {
  const email = `recs-${tag}-${stamp}@example.com`;
  const password = 'dream-pass-' + stamp;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(URL_, PUB, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  await client.from('profiles').update({ consent_at: 'now' }).eq('id', data.user.id);
  return { id: data.user.id, client };
}

const dream = (text, extra = {}) => ({
  text, lang: 'en', tone: 'eerie', city: 'Lisbon', country: 'Portugal', region: 'Europe', lat: 38.7, lon: -9.1,
  color: 'indigo', symbols: ['falling'], feelings: ['fear'], weather: 'night', ...extra
});

const ok = r => { assert.equal(r.error, null, r.error && r.error.message); return r.data; };
const neighbors = async (client, id) => new Map(ok(await client.rpc('same_dream_neighbors', { p_dream_id: id })).map(r => [r.dream_id, r]));

before(async () => {
  for (const name of ['fall', 'teeth', 'fly', 'sea', 'lonely']) {
    S[name] = `mrecs-${name}-${stamp}`;
    ok(await admin.from('dreams').insert({ id: S[name], is_sample: true, is_public: true, author_name: 'Sample Owl 12', ...dream(`A sample dream about ${name}, long enough to save.`) }));
  }
  for (const t of ['a', 'b', 'c', 'd']) users[t] = await makeUser(t);
});

after(async () => {
  await admin.from('dreams').delete().in('id', Object.values(S));
  for (const u of Object.values(users)) await admin.auth.admin.deleteUser(u.id);
});

test('with no behaviour yet there are no neighbours (the browser falls back to how alike dreams are)', async () => {
  const n = await neighbors(anon, S.fall);
  assert.equal(n.size, 0);
});

test('people who engaged with a dream point to the other dreams they engaged with', async () => {
  // b and c both like "fall" and "teeth"; c also comments on "fly"; d likes "fall" and opens "sea".
  ok(await users.b.client.from('likes').insert([{ dream_id: S.fall }, { dream_id: S.teeth }]));
  ok(await users.c.client.from('likes').insert([{ dream_id: S.fall }, { dream_id: S.teeth }]));
  ok(await users.c.client.from('comments').insert({ dream_id: S.fly, text: 'Me too!' }));
  ok(await users.d.client.from('likes').insert({ dream_id: S.fall }));
  ok(await users.d.client.rpc('note_dream_view', { p_dream_id: S.sea }));

  const n = await neighbors(anon, S.fall);
  assert.deepEqual([...n.keys()].slice(0, 1), [S.teeth], 'two people back "teeth", so it comes first');
  assert.equal(n.get(S.teeth).people, 2);
  assert.equal(n.get(S.fly).people, 1);
  assert.equal(n.get(S.sea).people, 1);
  assert.ok(n.get(S.teeth).score > n.get(S.fly).score);
  assert.ok(!n.has(S.fall), 'never the dream itself');
  assert.ok(!n.has(S.lonely), 'nobody touched "lonely"');
});

test('the list is personal: what you engaged with adds to the score, and your own actions are not evidence', async () => {
  const before_ = await neighbors(users.a.client, S.fall);
  // a likes "fly": c (who commented on "fly") also liked "teeth", so "teeth" gains for a.
  ok(await users.a.client.from('likes').insert({ dream_id: S.fly }));
  const after_ = await neighbors(users.a.client, S.fall);
  assert.ok(after_.get(S.teeth).score > before_.get(S.teeth).score);
  // d's own like of "fall" is not evidence for d: d sees only what b and c did.
  const forD = await neighbors(users.d.client, S.fall);
  assert.ok(!forD.has(S.sea), 'd opened "sea" but nobody else did');
});

test('private dreams stay out, and nobody can ask about a dream they cannot see', async () => {
  // b writes a private dream, which counts as b engaging with it.
  const priv = ok(await users.b.client.from('dreams').insert(dream('My private dream about a red door in the sea.')).select('id').single());
  const forA = await neighbors(users.a.client, S.fall);
  assert.ok(!forA.has(priv.id), 'a private dream is never recommended to others');
  const ask = await neighbors(users.a.client, priv.id);
  assert.equal(ask.size, 0, 'no answer about a dream a cannot see');
  await users.b.client.from('dreams').delete().eq('id', priv.id);
});

test('dream views: counted once per 10 minutes, private, written only by the function', async () => {
  ok(await users.a.client.rpc('note_dream_view', { p_dream_id: S.sea }));
  ok(await users.a.client.rpc('note_dream_view', { p_dream_id: S.sea }));
  const mine = ok(await users.a.client.from('dream_views').select('dream_id,views'));
  assert.deepEqual(mine, [{ dream_id: S.sea, views: 1 }]);
  const bSees = ok(await users.b.client.from('dream_views').select('dream_id'));
  assert.deepEqual(bSees, []);
  const direct = await users.a.client.from('dream_views').insert({ user_id: users.a.id, dream_id: S.teeth });
  assert.ok(direct.error, 'no direct writes');
  const anonView = await anon.rpc('note_dream_view', { p_dream_id: S.sea });
  assert.ok(anonView.error, 'visitors who are not signed in are not tracked');
});
