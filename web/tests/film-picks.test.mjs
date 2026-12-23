// Remembered film card choices (supabase/migrations/20261215140000_film_picks.sql) and the answers to the questions
// before a film (20261223090000_film_answers.sql), against a local Supabase only.
//
//   bash tests/local-supabase/start.sh && set -a && source /tmp/onedream-local.env && set +a && npm run test:db
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const URL_ = process.env.SUPABASE_URL;
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
if (!URL_ || !PUB || !SECRET) throw new Error('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.');
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL_)) throw new Error('Refusing to run outside a local Supabase.');

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SECRET, opts);
const anon = createClient(URL_, PUB, opts);
const stamp = Date.now().toString(36);
const users = {};

async function makeUser(tag) {
  const email = `picks-${tag}-${stamp}@example.com`;
  const password = 'dream-pass-' + stamp;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(URL_, PUB, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  await client.from('profiles').update({ consent_at: 'now' }).eq('id', data.user.id);
  const d = await client.from('dreams').insert({
    text: 'I was flying over a city of lanterns ' + tag, lang: 'en', city: 'Kyoto', country: 'Japan', region: 'East Asia',
    lat: 35, lon: 135.7, color: 'gold', symbols: ['flying'], is_public: false
  }).select('id').single();
  if (d.error) throw d.error;
  return { id: data.user.id, client, dream: d.data.id };
}

before(async () => {
  users.a = await makeUser('a');
  users.b = await makeUser('b');
});

// Leave nothing behind for the other tests (they count the dreams they can see).
after(async () => {
  for (const u of Object.values(users)) await admin.auth.admin.deleteUser(u.id);
});

const save = (u, dream, picks) => u.client.rpc('save_film_picks', { p_dream_id: dream, p_picks: picks });
const mine = u => u.client.from('film_picks').select('user_id,dream_id,picks,updated_at').order('updated_at', { ascending: false });

test('a dreamer saves choices for their dream and reads them back; later saves merge', async () => {
  let r = await save(users.a, users.a.dream, { style: 'watercolor', tone: 'dusk', age: '25_34' });
  assert.equal(r.error, null);
  r = await save(users.a, users.a.dream, { tone: 'auto', job: 'farmer' });
  assert.equal(r.error, null);
  const { data, error } = await mine(users.a);
  assert.equal(error, null);
  assert.equal(data.length, 1);
  assert.deepEqual(data[0].picks, { style: 'watercolor', tone: 'auto', age: '25_34', job: 'farmer' });
  assert.equal(data[0].dream_id, users.a.dream);
});

test('nobody else can read them, and visitors cannot either', async () => {
  const other = await mine(users.b);
  assert.deepEqual(other.data, []);
  const visitor = await anon.from('film_picks').select('picks');
  assert.ok(visitor.error || visitor.data.length === 0, 'visitors see nothing');
});

test('only for your own dream: not someone else\'s, not a sample dream', async () => {
  const other = await save(users.b, users.a.dream, { style: 'noir' });
  assert.equal(other.error?.hint, 'not_your_dream');
  const sample = await admin.from('dreams').select('id').eq('is_sample', true).limit(1);
  if (sample.data && sample.data.length) {
    const s = await save(users.a, sample.data[0].id, { style: 'noir' });
    assert.equal(s.error?.hint, 'not_your_dream');
  }
  const visitor = await anon.rpc('save_film_picks', { p_dream_id: users.a.dream, p_picks: { style: 'noir' } });
  assert.ok(visitor.error, 'visitors cannot save');
});

test('unknown keys and values that are not ids are refused', async () => {
  for (const bad of [{ colour: 'red' }, { tone: 'Sunny!' }, { age: 65 }, { style: 'a'.repeat(41) }, {}, ['tone'],
    { people: "x'; drop table dreams; --" }]) {
    const r = await save(users.a, users.a.dream, bad);
    assert.equal(r.error?.hint, 'bad_film_option', JSON.stringify(bad));
  }
  const { data } = await mine(users.a);
  assert.deepEqual(data[0].picks, { style: 'watercolor', tone: 'auto', age: '25_34', job: 'farmer' });
});

test('browsers cannot write the table directly', async () => {
  const ins = await users.b.client.from('film_picks').insert({ user_id: users.b.id, dream_id: users.b.dream, picks: { style: 'noir' } });
  assert.ok(ins.error, 'insert refused');
  const upd = await users.a.client.from('film_picks').update({ picks: { style: 'noir' } }).eq('dream_id', users.a.dream).select();
  assert.ok(upd.error || upd.data.length === 0, 'update refused');
  const { data } = await mine(users.a);
  assert.equal(data[0].picks.style, 'watercolor');
});

const told = [{ id: 'feel', q: 'What was the strongest moment, and what did you feel?', a: 'The empty street. I felt cold.' },
  { id: 'stranger', q: 'Who was “the tall man” to you?', a: '他像我去世的爷爷。' }];
const answer = (u, dream, answers) => u.client.rpc('save_film_answers', { p_dream_id: dream, p_answers: answers });
const answersOf = async u => (await u.client.from('film_picks').select('answers')).data;

test('a dreamer saves answers about their dream and reads them back; the choices stay as they were', async () => {
  assert.equal((await answer(users.a, users.a.dream, told)).error, null);
  const { data } = await users.a.client.from('film_picks').select('picks,answers');
  assert.deepEqual(data[0].answers, told);
  assert.equal(data[0].picks.style, 'watercolor');
  assert.equal((await answer(users.a, users.a.dream, told.slice(0, 1))).error, null);
  assert.deepEqual((await answersOf(users.a))[0].answers, told.slice(0, 1), 'an emptied answer is really gone');
  assert.equal((await save(users.a, users.a.dream, { job: 'farmer' })).error, null);
  assert.deepEqual((await answersOf(users.a))[0].answers, told.slice(0, 1), 'a new choice keeps the answers');
});

test('answers are private: nobody else reads or writes them', async () => {
  assert.deepEqual(await answersOf(users.b), []);
  const visitor = await anon.from('film_picks').select('answers');
  assert.ok(visitor.error || visitor.data.length === 0, 'visitors see nothing');
  assert.equal((await answer(users.b, users.a.dream, told)).error?.hint, 'not_your_dream');
  assert.ok((await anon.rpc('save_film_answers', { p_dream_id: users.a.dream, p_answers: told })).error, 'visitors cannot save');
  const upd = await users.a.client.from('film_picks').update({ answers: [] }).eq('dream_id', users.a.dream).select();
  assert.ok(upd.error || upd.data.length === 0, 'browsers cannot write the column directly');
});

test('too many, too long, doubled or odd answers are refused', async () => {
  const one = told[0];
  for (const bad of [{}, 'x', [one, { ...one, id: 'odd' }, { ...one, id: 'who' }, { ...one, id: 'where' }], [one, one], [{ ...one, a: 'a'.repeat(241) }],
    [{ ...one, q: 'q'.repeat(201) }], [{ ...one, a: '' }], [{ ...one, id: 'Feel!' }], [{ ...one, more: 'x' }], [{ ...one, a: 7 }], [{ id: 'feel' }], ['feel'], [null]]) {
    const r = await answer(users.a, users.a.dream, bad);
    assert.equal(r.error?.hint, 'bad_film_answers', JSON.stringify(bad).slice(0, 80));
  }
  assert.deepEqual((await answersOf(users.a))[0].answers, told.slice(0, 1));
  assert.equal((await answer(users.a, users.a.dream, [{ ...one, a: 'a'.repeat(240) }])).error, null, '240 characters are fine');
  assert.equal((await answer(users.a, users.a.dream, [])).error, null, 'an empty list deletes them all');
});

test('deleting the dream deletes its saved choices and answers', async () => {
  await users.a.client.from('dreams').delete().eq('id', users.a.dream);
  const { data } = await admin.from('film_picks').select('dream_id').eq('user_id', users.a.id);
  assert.deepEqual(data, []);
});
