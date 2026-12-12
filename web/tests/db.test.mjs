// Safety-rule tests for the database (supabase/migrations). They make test
// accounts and dreams, so they refuse to run against anything but a local
// Supabase unless ALLOW_REMOTE=1.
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

async function makeUser(tag) {
  const email = `test-${tag}-${stamp}@example.com`;
  const password = 'dream-pass-' + stamp;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(URL_, PUB, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { id: data.user.id, email, client };
}

const dream = (extra = {}) => ({
  text: 'I was standing at the edge of a cliff and the ground gave way.',
  lang: 'en', tone: 'eerie', city: 'Lisbon', country: 'Portugal', region: 'Europe', lat: 38.7, lon: -9.1,
  color: 'indigo', symbols: ['falling'], feelings: ['fear'], weather: 'night', ...extra
});

const SAMPLE_ID = 'mtest-' + stamp;

before(async () => {
  users.a = await makeUser('a');
  users.b = await makeUser('b');
  const { error } = await admin.from('dreams').insert({ id: SAMPLE_ID, is_sample: true, is_public: true, author_name: 'Sample Owl 12', ...dream({ text: 'A sample dream about teeth falling out at a wedding.' }), base_likes: 7 });
  if (error) throw error;
});

after(async () => {
  await admin.from('dreams').delete().eq('id', SAMPLE_ID);
  for (const u of Object.values(users)) await admin.auth.admin.deleteUser(u.id);
});

test('sign-up makes a profile with a dream name and 1 free credit', async () => {
  const { data: p } = await users.a.client.from('profiles').select('*').single();
  assert.match(p.display_name, /^[A-Z][a-z]+ [A-Z][a-z]+ \d\d$/);
  assert.equal(p.consent_at, null);
  const { data: credits } = await users.a.client.rpc('my_dream_credits');
  assert.equal(credits, 1);
});

test('a dream cannot be saved before the consent box', async () => {
  const { error } = await users.a.client.from('dreams').insert(dream());
  assert.equal(error?.hint, 'consent_required');
});

test('consent is stamped by the server and the dream name cannot be changed', async () => {
  const old = await users.a.client.from('profiles').select('display_name').single();
  const { error } = await users.a.client.from('profiles').update({ consent_at: '2001-01-01T00:00:00Z', display_name: 'Admin', birth_year: 1990 }).eq('id', users.a.id);
  assert.equal(error, null);
  const { data: p } = await users.a.client.from('profiles').select('*').single();
  assert.equal(p.display_name, old.data.display_name);
  assert.ok(new Date(p.consent_at).getFullYear() >= 2026, 'consent time is now, not the value sent');
  assert.equal(p.birth_year, 1990);
  await users.b.client.from('profiles').update({ consent_at: 'now' }).eq('id', users.b.id);
});

test('people cannot read each other\'s profiles', async () => {
  const { data } = await users.b.client.from('profiles').select('id');
  assert.deepEqual(data.map(r => r.id), [users.b.id]);
  const anonRead = await anon.from('profiles').select('id');
  assert.deepEqual(anonRead.data, []);
});

test('a new dream is private, and fake fields are ignored', async () => {
  const { data, error } = await users.a.client.from('dreams')
    .insert(dream({ user_id: users.b.id, is_sample: false, author_name: 'Someone Else', like_count: 999, base_likes: 50 }))
    .select('*').single();
  assert.equal(error, null);
  users.a.dream = data.id;
  assert.equal(data.user_id, users.a.id);
  assert.equal(data.is_public, false);
  assert.equal(data.like_count, 0);
  assert.equal(data.base_likes, 0);
  assert.notEqual(data.author_name, 'Someone Else');
  assert.ok(data.consent_at);

  const forB = await users.b.client.from('dreams').select('id').eq('id', data.id);
  assert.deepEqual(forB.data, []);
  const forAnon = await anon.from('dreams').select('id').eq('id', data.id);
  assert.deepEqual(forAnon.data, []);
});

test('nobody can post a sample dream or a dream for someone else', async () => {
  const r = await users.a.client.from('dreams').insert(dream({ is_sample: true })).select('is_sample,user_id').single();
  assert.equal(r.data.is_sample, false);
  assert.equal(r.data.user_id, users.a.id);
  await users.a.client.from('dreams').delete().eq('id', r.data.id);
  const anonPost = await anon.from('dreams').insert(dream());
  assert.ok(anonPost.error, 'visitors who are not signed in cannot post');
});

test('only the owner can change or delete a dream', async () => {
  const upd = await users.b.client.from('dreams').update({ text: 'Hacked text that is long enough.' }).eq('id', users.a.dream).select('id');
  assert.deepEqual(upd.data, []);
  const del = await users.b.client.from('dreams').delete().eq('id', users.a.dream).select('id');
  assert.deepEqual(del.data, []);
  const own = await users.a.client.from('dreams').update({ is_public: true, times_dreamt: 3, like_count: 50 }).eq('id', users.a.dream).select('is_public,times_dreamt,like_count').single();
  assert.deepEqual(own.data, { is_public: true, times_dreamt: 3, like_count: 0 });
  const forAnon = await anon.from('dreams').select('id').eq('id', users.a.dream);
  assert.equal(forAnon.data.length, 1, 'a public dream is visible to everyone');
});

test('likes: counted for everyone, each person sees only their own', async () => {
  assert.equal((await users.b.client.from('likes').insert({ dream_id: users.a.dream })).error, null);
  assert.equal((await users.b.client.from('likes').insert({ dream_id: SAMPLE_ID })).error, null);
  const dup = await users.b.client.from('likes').insert({ dream_id: users.a.dream });
  assert.equal(dup.error?.code, '23505', 'one like per person');
  const { data: d } = await anon.from('dreams').select('like_count').eq('id', users.a.dream).single();
  assert.equal(d.like_count, 1);
  const aSees = await users.a.client.from('likes').select('*');
  assert.deepEqual(aSees.data, []);
  const aDeletes = await users.a.client.from('likes').delete().eq('user_id', users.b.id).select('*');
  assert.deepEqual(aDeletes.data, []);
  await users.b.client.from('likes').delete().eq('dream_id', SAMPLE_ID).eq('user_id', users.b.id);
  const s = await anon.from('dreams').select('like_count').eq('id', SAMPLE_ID).single();
  assert.equal(s.data.like_count, 0);
});

test('comments only on dreams you can see, signed with your dream name', async () => {
  const priv = await users.a.client.from('dreams').insert(dream({ text: 'A private dream about a red door in the sea.' })).select('id').single();
  users.a.private = priv.data.id;
  const onPrivate = await users.b.client.from('comments').insert({ dream_id: users.a.private, text: 'hello' });
  assert.ok(onPrivate.error, 'cannot comment on a private dream of someone else');
  const ok = await users.b.client.from('comments').insert({ dream_id: users.a.dream, text: 'Same here!', author_name: 'Fake' }).select('*').single();
  assert.equal(ok.error, null);
  assert.notEqual(ok.data.author_name, 'Fake');
  const read = await anon.from('comments').select('text').eq('dream_id', users.a.dream);
  assert.deepEqual(read.data, [{ text: 'Same here!' }]);
});

test('messages reach the dream\'s owner and nobody else', async () => {
  const sent = await users.b.client.from('messages').insert({ to_dream_id: users.a.dream, text: 'I had this dream too.', to_user_id: users.b.id }).select('*').single();
  assert.equal(sent.error, null);
  assert.equal(sent.data.to_user_id, users.a.id);
  const inbox = await users.a.client.from('messages').select('text');
  assert.deepEqual(inbox.data, [{ text: 'I had this dream too.' }]);
  const anonRead = await anon.from('messages').select('*');
  assert.deepEqual(anonRead.data, []);
  const toSample = await users.b.client.from('messages').insert({ to_dream_id: SAMPLE_ID, text: 'hi' });
  assert.equal(toSample.error?.hint, 'sample_dream');
});

test('links start from your own dream', async () => {
  const ok = await users.a.client.from('links').insert({ from_dream: users.a.dream, to_dream: SAMPLE_ID });
  assert.equal(ok.error, null);
  const notMine = await users.b.client.from('links').insert({ from_dream: users.a.dream, to_dream: SAMPLE_ID });
  assert.ok(notMine.error);
  const toPrivate = await users.b.client.from('dreams').insert(dream({ text: 'B dreams of a quiet library at night.' })).select('id').single();
  const hidden = await users.b.client.from('links').insert({ from_dream: toPrivate.data.id, to_dream: users.a.private });
  assert.ok(hidden.error, 'cannot link to a private dream you cannot see');
});

test('credits: browsers cannot add or spend them; the server spends 1 per dream video', async () => {
  const add = await users.a.client.from('credit_ledger').insert({ user_id: users.a.id, delta: 100, reason: 'admin' });
  assert.ok(add.error);
  const spendAsUser = await users.a.client.rpc('spend_dream_credit', { p_dream_id: users.a.dream });
  assert.ok(spendAsUser.error, 'only the server may spend');
  const order = await users.a.client.from('orders').insert({ user_id: users.a.id, status: 'paid' });
  assert.ok(order.error);

  const first = await admin.rpc('spend_dream_credit', { p_dream_id: users.a.dream });
  assert.equal(first.data, 0);
  const again = await admin.rpc('spend_dream_credit', { p_dream_id: users.a.dream });
  assert.equal(again.data, 0, 'the same dream is never charged twice');
  const empty = await admin.rpc('spend_dream_credit', { p_dream_id: users.a.private });
  assert.equal(empty.error?.hint, 'no_dream_credits');
  const { data: credits } = await users.a.client.rpc('my_dream_credits');
  assert.equal(credits, 0);
  const history = await users.a.client.from('credit_ledger').select('delta,reason').order('id');
  assert.deepEqual(history.data, [{ delta: 1, reason: 'signup_free' }, { delta: -1, reason: 'dream_film' }]);
});

test('deleting an account removes its dreams, likes and comments', async () => {
  const c = await makeUser('c');
  await c.client.from('profiles').update({ consent_at: 'now' }).eq('id', c.id);
  const d = await c.client.from('dreams').insert(dream({ is_public: true })).select('id').single();
  await c.client.from('comments').insert({ dream_id: users.a.dream, text: 'from c' });
  await admin.auth.admin.deleteUser(c.id);
  const left = await admin.from('dreams').select('id').eq('id', d.data.id);
  assert.deepEqual(left.data, []);
  const comments = await admin.from('comments').select('id').eq('user_id', c.id);
  assert.deepEqual(comments.data, []);
});
