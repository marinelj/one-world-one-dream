// Dream films (supabase/migrations/20261213000000_dream_films.sql + dreamclip/worker/worker.py), against a local
// Supabase only. The worker runs with --fake: ffmpeg makes a test film, no AI is called and nothing is billed.
//
//   bash tests/local-supabase/start.sh && set -a && source /tmp/onedream-local.env && set +a && npm run test:db
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const URL_ = process.env.SUPABASE_URL;
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
if (!URL_ || !PUB || !SECRET) throw new Error('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.');
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL_)) throw new Error('Refusing to run outside a local Supabase.');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.resolve(HERE, '../../dreamclip/worker/worker.py');
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SECRET, opts);
const anon = createClient(URL_, PUB, opts);
const stamp = Date.now().toString(36);
const users = {};
let work;

async function makeUser(tag) {
  const email = `film-${tag}-${stamp}@example.com`;
  const password = 'dream-pass-' + stamp;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(URL_, PUB, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  await client.from('profiles').update({ consent_at: 'now' }).eq('id', data.user.id);
  return { id: data.user.id, client };
}

async function postDream(u, text, extra = {}) {
  const { data, error } = await u.client.from('dreams').insert({
    text, lang: 'es', tone: 'eerie', city: 'Havana', country: 'Cuba', region: 'Caribbean', lat: 23.1, lon: -82.4,
    color: 'indigo', symbols: ['chase'], feelings: ['fear'], weather: 'night', ...extra
  }).select('id').single();
  if (error) throw error;
  return data.id;
}

const settings = values => admin.from('film_settings').update(values).eq('id', true);

function runWorker(...args) {
  return new Promise((resolve, reject) => {
    execFile('python3', [WORKER, '--fake', '--once', '--work', work, '--poll', '1', ...args],
      { env: { ...process.env, SUPABASE_URL: URL_, SUPABASE_SECRET_KEY: SECRET, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, timeout: 120000 },
      (err, stdout, stderr) => (err ? reject(new Error(stderr || stdout || String(err))) : resolve(stdout)));
  });
}

before(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'films-'));
  users.a = await makeUser('a');
  users.b = await makeUser('b');
  users.a.dream = await postDream(users.a, 'Alguien sin cara me perseguía por un bosque. Luego descubrí que podía volar.');
  users.a.second = await postDream(users.a, 'Estaba en una biblioteca vacía y los libros respiraban despacio.');
  users.b.dream = await postDream(users.b, 'I was on a train that never stopped, and the sea came in through the windows.');
  await settings({ films_open: false, daily_limit: 10, per_user_daily_limit: 2 });
});

after(async () => {
  await settings({ films_open: false, daily_limit: 10, per_user_daily_limit: 2, worker_seen_at: null, worker_note: null });
  for (const u of Object.values(users)) await admin.auth.admin.deleteUser(u.id);
  await admin.from('cost_ledger').delete().like('detail', '%(fake)');
  rmSync(work, { recursive: true, force: true });
});

test('films are closed until the owner opens them, and no credit is spent', async () => {
  const r = await users.a.client.rpc('request_dream_film', { p_dream_id: users.a.dream });
  assert.equal(r.error?.hint, 'films_closed');
  const { data: credits } = await users.a.client.rpc('my_dream_credits');
  assert.equal(credits, 1);
  const s = await anon.from('film_settings').select('films_open').single();
  assert.equal(s.data.films_open, false, 'everyone can read whether films are open');
});

test('only the dreamer can ask for a film of a dream', async () => {
  await settings({ films_open: true });
  const other = await users.b.client.rpc('request_dream_film', { p_dream_id: users.a.dream });
  assert.equal(other.error?.hint, 'not_your_dream');
  const visitor = await anon.rpc('request_dream_film', { p_dream_id: users.a.dream });
  assert.ok(visitor.error, 'visitors who are not signed in cannot ask');
});

test('a film choice that is not an id is refused, and no credit is spent', async () => {
  for (const bad of [{ p_style: 'Film Noir!' }, { p_people: "x'; drop table dreams; --" }, { p_style: 'a'.repeat(41) },
    { p_choices: { colour: 'red' } }, { p_choices: { tone: 'Sunny!' } }, { p_choices: { age: 65 } }, { p_choices: ['tone'] }]) {
    const r = await users.a.client.rpc('request_dream_film', { p_dream_id: users.a.dream, ...bad });
    assert.equal(r.error?.hint, 'bad_film_option', JSON.stringify(bad));
  }
  const { data: credits } = await users.a.client.rpc('my_dream_credits');
  assert.equal(credits, 1);
});

test('asking spends 1 credit once and puts the film in line, with the chosen style and people', async () => {
  const r = await users.a.client.rpc('request_dream_film', { p_dream_id: users.a.dream, p_style: 'painted_fantasy', p_people: 'east_asia',
    p_choices: { place: 'latin_america', tone: 'dusk', voice: 'es', recurring: 'recurring', age: '65_plus', gender: 'woman', job: 'auto' } });
  assert.equal(r.error, null);
  assert.equal(r.data.status, 'queued');
  assert.equal(r.data.user_id, users.a.id);
  assert.equal(r.data.style, 'painted_fantasy');
  assert.equal(r.data.people, undefined, 'how people look is not on the film row browsers read');
  assert.equal(r.data.choices, undefined, 'nor the other choices (age, gender, work)');
  users.a.film = r.data.id;
  const job = await admin.from('film_jobs').select('people,choices').eq('film_id', users.a.film).single();
  assert.equal(job.data.people, 'east_asia', 'kept in the server-only table');
  assert.deepEqual(job.data.choices, { place: 'latin_america', tone: 'dusk', voice: 'es', recurring: 'recurring', age: '65_plus', gender: 'woman' },
    'the other choices too, without the auto ones');
  const peek = await users.a.client.from('film_jobs').select('choices');
  assert.deepEqual(peek.data || [], [], 'browsers cannot read film_jobs');
  const again = await users.a.client.rpc('request_dream_film', { p_dream_id: users.a.dream, p_style: 'candlelit_magic' });
  assert.equal(again.data.id, users.a.film, 'asking twice gives the same film');
  assert.equal(again.data.style, 'painted_fantasy', 'and keeps the first choice');
  const { data: credits } = await users.a.client.rpc('my_dream_credits');
  assert.equal(credits, 0, 'charged once');
  const empty = await users.a.client.rpc('request_dream_film', { p_dream_id: users.a.second });
  assert.equal(empty.error?.hint, 'no_dream_credits');
  const none = await admin.from('dream_films').select('id').eq('dream_id', users.a.second);
  assert.deepEqual(none.data, [], 'no film without a credit');
});

test('browsers cannot write films or read costs and worker details', async () => {
  const ins = await users.a.client.from('dream_films').insert({ dream_id: users.a.second, user_id: users.a.id });
  assert.ok(ins.error);
  const upd = await users.a.client.from('dream_films').update({ status: 'done', video_path: 'x/film.mp4' }).eq('id', users.a.film).select('id');
  assert.ok(upd.error || upd.data.length === 0);
  for (const t of ['film_jobs', 'cost_ledger']) {
    const r = await users.a.client.from(t).select('*');
    assert.ok(r.error || r.data.length === 0, t + ' is server only');
  }
  const set = await users.a.client.from('film_settings').update({ films_open: false }).eq('id', true).select('id');
  assert.ok(set.error || set.data.length === 0);
  const claim = await users.a.client.rpc('claim_dream_film', { p_worker: 'me' });
  assert.ok(claim.error, 'only the worker can take films');
  const priv = await users.b.client.from('dream_films').select('id').eq('id', users.a.film);
  assert.deepEqual(priv.data, [], 'a film of a private dream is hidden from others');
});

test('per-person daily limit', async () => {
  await admin.from('credit_ledger').insert({ user_id: users.b.id, delta: 5, reason: 'admin', note: 'test' });
  await settings({ per_user_daily_limit: 0 });
  const r = await users.b.client.rpc('request_dream_film', { p_dream_id: users.b.dream });
  assert.equal(r.error?.hint, 'films_user_limit');
  await settings({ per_user_daily_limit: 2 });
});

test('the worker makes the film, stores it privately and records the costs', async () => {
  const out = await runWorker();
  assert.match(out, /done/);
  const { data: f } = await users.a.client.from('dream_films').select('*').eq('id', users.a.film).single();
  assert.equal(f.status, 'done');
  assert.equal(f.seconds, 20);
  assert.equal(f.tries, 1);
  assert.equal(f.video_path, users.a.film + '/film.mp4');
  assert.equal(f.poster_path, users.a.film + '/poster.jpg');
  assert.match(f.title, /^Test film/);
  assert.equal(f.style, 'painted_fantasy');
  const told = readFileSync(path.join(work, users.a.film, 'director-message.txt'), 'utf8');
  assert.match(told, /^The dreamer lives in Havana, Cuba\.\nFilm style: Painted fantasy adventure: /, 'the director gets the style');
  assert.match(told, /\nPeople in the film look like East Asian people, as in China, Japan, Korea or Mongolia\.\n/, '...and the people');
  assert.match(told, /\nThe dreamer's choices \(rule 9c\)[^\n]*\n- Where: The dream takes place in Latin America: [^\n]*\n- Light and mood: Wistful and quiet[^\n]*\n- Voices: Every voice in the film is in Spanish[^\n]*\n- Recurring dream: [^\n]*\n- Age: The dreamer is an older person[^\n]*\n- Gender: The dreamer is a woman[^\n]*\nDream:/,
    '...and the other choices, in order, with nothing for "auto"');

  const signed = await users.a.client.storage.from('films').createSignedUrl(f.video_path, 600);
  assert.equal(signed.error, null);
  const res = await fetch(signed.data.signedUrl);
  assert.equal(res.status, 200);
  const buf = Buffer.from(await res.arrayBuffer());
  assert.ok(buf.length > 10000 && buf.subarray(4, 8).toString() === 'ftyp', 'a real mp4');

  const other = await users.b.client.storage.from('films').createSignedUrl(f.video_path, 600);
  assert.ok(other.error, 'others cannot watch the film of a private dream');
  await users.a.client.from('dreams').update({ is_public: true }).eq('id', users.a.dream);
  const pub = await anon.storage.from('films').createSignedUrl(f.video_path, 600);
  assert.equal(pub.error, null, 'everyone can watch the film of a public dream');

  const costs = await admin.from('cost_ledger').select('service,cny').eq('film_id', users.a.film);
  const total = costs.data.reduce((s, r) => s + Number(r.cny), 0);
  assert.equal(Math.round(total * 100) / 100, 7.6);
  assert.deepEqual([...new Set(costs.data.map(r => r.service))].sort(), ['clips', 'director', 'stills']);
  const s = await anon.from('film_settings').select('worker_seen_at').single();
  assert.ok(s.data.worker_seen_at, 'the worker checks in');
});

test('the daily cost cap stops new films before they start', async () => {
  const r = await users.b.client.rpc('request_dream_film', { p_dream_id: users.b.dream });
  assert.equal(r.error, null);
  assert.equal(r.data.style, 'auto', 'no choice = auto (older pages still work)');
  const job = await admin.from('film_jobs').select('people,choices').eq('film_id', r.data.id).single();
  assert.equal(job.data.people, 'auto');
  assert.deepEqual(job.data.choices, {});
  const out = await runWorker('--daily-cap-cny', '10');
  assert.match(out, /daily cap reached/);
  const { data: f } = await admin.from('dream_films').select('status').eq('id', r.data.id).single();
  assert.equal(f.status, 'queued', 'still waiting, nothing spent');
  users.b.film = r.data.id;
});

test('a failed film can be tried again for free, up to 3 tries', async () => {
  await admin.from('dream_films').update({ status: 'failed', tries: 1 }).eq('id', users.b.film);
  const { data: before } = await users.b.client.rpc('my_dream_credits');
  const again = await users.b.client.rpc('request_dream_film', { p_dream_id: users.b.dream });
  assert.equal(again.data.status, 'queued');
  const { data: afterRetry } = await users.b.client.rpc('my_dream_credits');
  assert.equal(afterRetry, before, 'trying again is free');
  await admin.from('dream_films').update({ status: 'failed', tries: 3 }).eq('id', users.b.film);
  const gaveUp = await users.b.client.rpc('request_dream_film', { p_dream_id: users.b.dream });
  assert.equal(gaveUp.error?.hint, 'film_gave_up');
});

test('deleting a dream deletes its film, and the worker removes the stored files', async () => {
  await users.a.client.from('dreams').delete().eq('id', users.a.dream);
  const row = await admin.from('dream_films').select('id').eq('id', users.a.film);
  assert.deepEqual(row.data, []);
  await settings({ films_open: true });
  const out = await runWorker('--daily-cap-cny', '1000');
  assert.match(out, /removed 1 film/);
  const files = await admin.storage.from('films').list(users.a.film);
  assert.deepEqual(files.data, []);
});
