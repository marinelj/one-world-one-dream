// Dream films (supabase/migrations/20261213000000_dream_films.sql + dreamclip/worker/worker.py), against a local
// Supabase only. The worker runs with --fake: ffmpeg makes a test film, no AI is called and nothing is billed.
//
//   bash tests/local-supabase/start.sh && set -a && source /tmp/onedream-local.env && set +a && npm run test:db
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    p_choices: { place: 'latin_america', tone: 'dusk', voice: 'es', age: '65_plus', gender: 'woman', job: 'auto' } });
  assert.equal(r.error, null);
  assert.equal(r.data.status, 'queued');
  assert.equal(r.data.user_id, users.a.id);
  assert.equal(r.data.style, 'painted_fantasy');
  assert.equal(r.data.people, undefined, 'how people look is not on the film row browsers read');
  assert.equal(r.data.choices, undefined, 'nor the other choices (age, gender, work)');
  users.a.film = r.data.id;
  const job = await admin.from('film_jobs').select('people,choices').eq('film_id', users.a.film).single();
  assert.equal(job.data.people, 'east_asia', 'kept in the server-only table');
  assert.deepEqual(job.data.choices, { place: 'latin_america', tone: 'dusk', voice: 'es', age: '65_plus', gender: 'woman' },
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

test('Gate 3 two-step workflow: Phase 1 stops at 5 stills for review, supports up to 2 free redraws with notes, and films video only after confirmation', async () => {
  // Phase 1: storyboard + 5 key stills only (pauses at status='review' before spending 6 CNY on HappyWan video)
  const out1 = await runWorker();
  assert.match(out1, /5 key stills ready for Gate 3 confirmation/);
  const { data: rev1 } = await users.a.client.from('dream_films').select('*').eq('id', users.a.film).single();
  assert.equal(rev1.status, 'review');
  assert.equal(rev1.step, 'review');
  assert.equal(rev1.video_path, null, 'no video made before dreamer confirms');
  assert.equal(rev1.storyboard?.scenes?.length, 5);
  assert.equal(rev1.storyboard?.redraws_used, 0);
  assert.equal(rev1.storyboard?.redraws_left, 2);

  const told1 = readFileSync(path.join(work, users.a.film, 'director-message.txt'), 'utf8');
  assert.match(told1, /^Film style: Stylised hand-painted 3D adventure look: /, 'the director gets the style');
  assert.match(told1, /\nPeople in the film look like East Asian people, as in China, Japan, Korea or Mongolia\.\n/, '...and the people');
  assert.match(told1, /\nThe dreamer's choices \(rule 9c\)[^\n]*\n- Where: The dream takes place in Latin America: [^\n]*\n- Light and mood: Wistful and quiet[^\n]*\n- Voices: Every voice in the film is in Spanish[^\n]*\n- Age: The dreamer is 65 or older[^\n]*\n- Gender: The dreamer's gender is woman[^\n]*\nDream:/,
    '...and the other choices, in order, with nothing for "auto"');

  const phase1Costs = await admin.from('cost_ledger').select('service,cny').eq('film_id', users.a.film);
  assert.deepEqual([...new Set(phase1Costs.data.map(r => r.service))].sort(), ['director', 'stills'], 'zero clips billed before Gate 3 confirmation');
  assert.equal(Math.round(phase1Costs.data.reduce((s, r) => s + Number(r.cny), 0) * 100) / 100, 2.6);

  // Worker leaves 'review' films untouched until the dreamer confirms or requests a redraw
  const idleOut = await runWorker();
  assert.match(idleOut, /no film in line/);

  // Only the dreamer can redraw or confirm
  const otherRedraw = await users.b.client.rpc('redraw_dream_film', { p_dream_id: users.a.dream, p_note: 'hijack' });
  assert.equal(otherRedraw.error?.hint, 'not_your_dream');
  const otherConfirm = await users.b.client.rpc('confirm_dream_film', { p_dream_id: users.a.dream });
  assert.equal(otherConfirm.error?.hint, 'not_your_dream');

  // The dreamer answers the questions after seeing the stills: the redraw uses them, and nobody else ever sees them.
  const answers = [{ id: 'feel', q: 'What was the strongest moment, and what did you feel?', a: 'The forest was empty. I felt abandoned.' },
    { id: 'person', q: 'Was somebody important in the dream? Who were they to you?', a: 'Mi primo Ernesto, que ya no me habla.' }];
  assert.equal((await users.a.client.rpc('save_film_answers', { p_dream_id: users.a.dream, p_answers: answers })).error, null);

  // Redraw 1 (free, with dreamer note + updated style) -> re-queues Phase 1 -> pauses in 'review' with redraws_left=1
  const rd1 = await users.a.client.rpc('redraw_dream_film', {
    p_dream_id: users.a.dream,
    p_note: 'Keep the pine trees dense and clear in Act 1.',
    p_style: 'watercolor_anime'
  });
  assert.equal(rd1.error, null);
  assert.equal(rd1.data.status, 'queued');
  assert.equal(rd1.data.style, 'watercolor_anime');
  const { data: creditsAfterRedraw } = await users.a.client.rpc('my_dream_credits');
  assert.equal(creditsAfterRedraw, 0, 'redraw uses no extra credit');

  const outRedraw1 = await runWorker();
  assert.match(outRedraw1, /phase stills \(redraw 1\)/);
  assert.match(outRedraw1, /5 key stills ready for Gate 3 confirmation/);
  const told2 = readFileSync(path.join(work, users.a.film, 'director-message.txt'), 'utf8');
  assert.match(told2, /Film style: Hand-drawn 2D watercolour anime look:/);
  assert.match(told2, /Dreamer's revision note \(must honour while staying true to the dream\):\nKeep the pine trees dense and clear in Act 1\./);

  assert.match(told2, /\nThe dreamer's answers \(rule 9e\)[^\n]*\n- feel: What was the strongest moment[^\n]* Answer: "The forest was empty\. I felt abandoned\."[^\n]*\n- person: [^\n]*Ernesto/);
  assert.doesNotMatch(told1, /rule 9e/, 'without answers the director is told nothing about them');
  assert.match(outRedraw1, /the dreamer answered: feel, person/);
  assert.doesNotMatch(outRedraw1, /abandoned|Ernesto/, 'the worker log names the questions, never the words');
  const { data: rev2 } = await users.a.client.from('dream_films').select('*').eq('id', users.a.film).single();
  assert.doesNotMatch(JSON.stringify(rev2), /abandoned|Ernesto|quiet dread|felt/, 'nothing from the answers is on the row visitors can read');
  assert.ok(rev2.storyboard.scenes.every(s => s.from_dream && !s.summary), 'the acts are told in the words of the dream only');
  assert.ok(rev1.storyboard.scenes.every(s => s.summary), 'without answers the acts keep their descriptions');
  const { data: planned } = await admin.from('film_jobs').select('plan').eq('film_id', users.a.film).single();
  assert.deepEqual(planned.plan.felt.map(f => f.answer), ['feel', 'person'], 'the server keeps what each answer became');

  // Redraw 2 (free) -> uses second free redraw -> 3rd redraw is refused with redraw_limit_reached
  const rd2 = await users.a.client.rpc('redraw_dream_film', {
    p_dream_id: users.a.dream,
    p_note: 'Switch back to painted adventure look.',
    p_style: 'painted_fantasy'
  });
  assert.equal(rd2.error, null);
  await runWorker();
  const { data: rev3 } = await users.a.client.from('dream_films').select('status,style,storyboard').eq('id', users.a.film).single();
  assert.equal(rev3.status, 'review');
  assert.equal(rev3.style, 'painted_fantasy');
  assert.equal(rev3.storyboard?.redraws_used, 2);
  assert.equal(rev3.storyboard?.redraws_left, 0);
  const rd3 = await users.a.client.rpc('redraw_dream_film', { p_dream_id: users.a.dream, p_note: 'one more' });
  assert.equal(rd3.error?.hint, 'redraw_limit_reached');

  // Gate 3 Confirmation -> queues Phase 2 ('clips') with 0 extra credits -> worker animates & uploads 20 s MP4
  const conf = await users.a.client.rpc('confirm_dream_film', { p_dream_id: users.a.dream });
  assert.equal(conf.error, null);
  assert.equal(conf.data.status, 'queued');
  assert.equal(conf.data.step, 'clips');

  const out2 = await runWorker();
  assert.match(out2, /phase clips/);
  assert.match(out2, /done/);
  const { data: f } = await users.a.client.from('dream_films').select('*').eq('id', users.a.film).single();
  assert.equal(f.status, 'done');
  assert.equal(f.seconds, 20);
  assert.equal(f.tries, 1);
  assert.equal(f.video_path, users.a.film + '/film.mp4');
  assert.equal(f.poster_path, users.a.film + '/poster.jpg');
  assert.match(f.title, /^Test film/);
  assert.equal(f.style, 'painted_fantasy');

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
  assert.equal(Math.round(total * 100) / 100, 13.8, '3 stills passes (3 x 2.6 CNY) + 1 confirmed video pass (6.0 CNY)');
  assert.deepEqual([...new Set(costs.data.map(r => r.service))].sort(), ['clips', 'director', 'stills']);
  const s = await anon.from('film_settings').select('worker_seen_at').single();
  assert.ok(s.data.worker_seen_at, 'the worker checks in');
});

test('the daily cost cap stops new films before they start', async () => {
  const r = await users.b.client.rpc('request_dream_film', { p_dream_id: users.b.dream });
  assert.equal(r.error, null);
  assert.equal(r.data.style, 'auto', 'no choice = auto (older pages still work)');
  const job = await admin.from('film_jobs').select('people,choices,phase').eq('film_id', r.data.id).single();
  assert.equal(job.data.people, 'auto');
  assert.equal(job.data.phase, 'stills');
  assert.deepEqual(job.data.choices, {});
  const out = await runWorker('--daily-cap-cny', '15');
  assert.match(out, /daily cap reached/);
  const { data: f } = await admin.from('dream_films').select('status').eq('id', r.data.id).single();
  assert.equal(f.status, 'queued', 'still waiting, nothing spent');
  users.b.film = r.data.id;
});

test('a worker for one dreamer never takes another dreamer\'s film', async () => {
  const out = await runWorker('--daily-cap-cny', '1000', '--only-dreamer', users.a.id);
  assert.match(out, /no film in line/, 'it does not even take it');
  const { data: f } = await admin.from('dream_films').select('status,step,tries').eq('id', users.b.film).single();
  assert.deepEqual(f, { status: 'queued', step: null, tries: 0 }, 'back in line, no try used');
  assert.equal(existsSync(path.join(work, users.b.film)), false, 'nothing was started');
});

test('with films closed for visitors, the worker still films one named dream of its own dreamer, step by step', async () => {
  await settings({ films_open: false });
  const own = (dream, ...args) => runWorker('--daily-cap-cny', '1000', '--only-dreamer', users.a.id, '--dream', dream, ...args);
  const film = async () => (await admin.from('dream_films').select('id,status,style,tries,storyboard,video_path').eq('dream_id', users.a.third).single()).data;
  users.a.third = await postDream(users.a, 'I walked on the roof of the sea and it held me.');
  const { data: credits } = await users.a.client.rpc('my_dream_credits');

  await assert.rejects(own(users.b.dream), /not a dream of this account/);
  assert.equal((await admin.from('dream_films').select('status').eq('id', users.b.film).single()).data.status, 'queued');
  await assert.rejects(own(users.a.third, '--confirm'), /no pictures yet/);
  await assert.rejects(own(users.a.third, '--style', 'nonsense'), /unknown styles/);
  assert.equal(await film(), null, 'nothing was put in line');

  await own(users.a.third, '--style', 'watercolor_anime');
  let f = await film();
  assert.deepEqual([f.status, f.style, f.tries, f.video_path], ['review', 'watercolor_anime', 1, null], 'pictures only, no video yet');
  await assert.rejects(own(users.a.third), /waiting for the dreamer/);
  await own(users.a.third, '--redraw', 'make the sea darker');
  f = await film();
  assert.deepEqual([f.status, f.storyboard.redraws_left], ['review', 1]);
  assert.match(readFileSync(path.join(work, f.id, 'director-message.txt'), 'utf8'), /make the sea darker/);
  await own(users.a.third, '--confirm');
  f = await film();
  assert.equal(f.status, 'done');
  assert.ok(f.video_path);
  await assert.rejects(own(users.a.third, '--confirm'), /is done/);
  assert.equal((await users.a.client.rpc('my_dream_credits')).data, credits, 'no dream credit is spent');
  await settings({ films_open: true });
});

test('the start button of the owner: storyboard, the yes to the price, pictures, the yes to the video', async () => {
  await settings({ films_open: false });
  const go = (...args) => runWorker('--daily-cap-cny', '1000', '--only-dreamer', users.a.id, ...args);
  const me = users.a.client;
  const film = async () => (await me.from('dream_films').select('id,status,step,style,tries,storyboard,video_path').eq('dream_id', users.a.fourth).single()).data;
  const services = async id => [...new Set((await admin.from('cost_ledger').select('service').eq('film_id', id)).data.map(r => r.service))].sort();
  users.a.fourth = await postDream(users.a, 'I hid in a tall tree and it bent down to the ground.');
  await me.from('film_picks').select('board').limit(1);
  assert.equal((await me.rpc('save_film_answers', { p_dream_id: users.a.fourth, p_answers: [{ id: 'feel', q: 'What did you feel?', a: '*I wanted* to be **invisible**.' }] })).error, null);
  const { data: credits } = await me.rpc('my_dream_credits');

  assert.equal((await me.rpc('my_films_open')).data, false);
  assert.ok((await anon.rpc('my_films_open')).error, 'visitors can\'t even ask');
  assert.ok((await me.rpc('is_film_owner', { p_user: users.b.id })).error, 'nobody can look up who the owner is');
  assert.equal((await me.rpc('request_dream_film', { p_dream_id: users.a.fourth })).error?.hint, 'films_closed');
  assert.equal((await admin.from('film_question_dreamers').insert({ user_id: users.a.id })).error, null);
  assert.equal((await me.rpc('my_films_open')).data, true);
  assert.equal((await users.b.client.rpc('my_films_open')).data, false);
  assert.equal((await users.b.client.rpc('request_dream_film', { p_dream_id: users.b.dream })).error?.hint, 'films_closed', 'closed for everybody else');

  await settings({ per_user_daily_limit: 10 });
  const asked = await me.rpc('request_dream_film', { p_dream_id: users.a.fourth, p_style: 'watercolor_anime', p_people: 'japan', p_choices: { place: 'japan', voice: 'ja' } });
  assert.equal(asked.error, null);
  assert.match(await go(), /the storyboard waits for the dreamer's yes/);
  let f = await film();
  assert.deepEqual([f.status, f.style, f.storyboard.stage], ['review', 'watercolor_anime', 'storyboard']);
  assert.deepEqual(f.storyboard.price, { pictures: 2.48, pictures_most: 5.2, video: 6, check: 0.2, plan_credits: false });
  assert.deepEqual(await services(f.id), ['director'], 'no picture is paid before the yes');
  assert.equal(existsSync(path.join(work, f.id, 'stills', 'still1.jpg')), false);
  const told = readFileSync(path.join(work, f.id, 'director-message.txt'), 'utf8');
  assert.match(told, /takes place in Japan/);
  assert.match(told, /Answer: "I wanted to be invisible\."/, 'the stars of a pasted answer are gone');
  assert.doesNotMatch(told, /Havana/, 'the chosen place wins over where the dreamer lives');
  assert.doesNotMatch(JSON.stringify(f), /quiet dread|invisible/, 'the row others can read tells nothing from the answers');
  const board = async who => (await who.from('film_picks').select('board').eq('dream_id', users.a.fourth).maybeSingle()).data;
  assert.equal((await board(me)).board.scenes.length, 5);
  assert.match(JSON.stringify((await board(me)).board), /quiet dread/, 'the dreamer reads the whole storyboard');
  assert.equal(await board(users.b.client), null);
  assert.match(await go(), /no film in line/, 'it waits');

  // A new storyboard, with a yes from an old page in between.
  assert.equal((await me.rpc('redraw_dream_film', { p_dream_id: users.a.fourth, p_note: 'more wind' })).error, null);
  assert.equal((await me.rpc('confirm_dream_film', { p_dream_id: users.a.fourth, p_stage: 'storyboard' })).data.step, null, 'it is not waiting for a yes now');
  await go();
  f = await film();
  assert.deepEqual([f.status, f.storyboard.stage, f.storyboard.redraws_used], ['review', 'storyboard', 1]);
  assert.match(readFileSync(path.join(work, f.id, 'director-message.txt'), 'utf8'), /more wind/);
  assert.deepEqual(await services(f.id), ['director']);

  assert.equal((await me.rpc('confirm_dream_film', { p_dream_id: users.a.fourth, p_stage: 'pictures' })).data.status, 'review', 'a yes to something else starts nothing');
  assert.equal((await users.b.client.rpc('confirm_dream_film', { p_dream_id: users.a.fourth, p_stage: 'storyboard' })).error?.hint, 'films_closed');
  // The work folder is lost before the pictures: they are still drawn from the storyboard that got the yes.
  const plan = (await admin.from('film_jobs').select('plan').eq('film_id', f.id).single()).data.plan;
  rmSync(path.join(work, f.id), { recursive: true, force: true });
  const yes = await me.rpc('confirm_dream_film', { p_dream_id: users.a.fourth, p_stage: 'storyboard' });
  assert.deepEqual([yes.data.status, yes.data.step], ['queued', 'stills']);
  await go();
  f = await film();
  assert.deepEqual([f.status, f.storyboard.stage, f.video_path], ['review', 'pictures', null]);
  assert.deepEqual(await services(f.id), ['director', 'stills'], 'no video before the second yes');
  assert.equal(existsSync(path.join(work, f.id, 'director-message.txt')), false, 'the director was not asked again');
  assert.deepEqual((await admin.from('film_jobs').select('plan').eq('film_id', f.id).single()).data.plan, plan);

  assert.equal((await me.rpc('confirm_dream_film', { p_dream_id: users.a.fourth, p_stage: 'storyboard' })).data.status, 'review', 'the old button (pictures) can\'t start the video');
  assert.equal((await me.rpc('confirm_dream_film', { p_dream_id: users.a.fourth, p_stage: 'pictures' })).data.step, 'clips');
  await go();
  f = await film();
  assert.equal(f.status, 'done');
  assert.ok(f.video_path);
  assert.equal((await me.rpc('my_dream_credits')).data, credits, 'no dream credit is spent');
  await admin.from('film_question_dreamers').delete().eq('user_id', users.a.id);
  await settings({ films_open: true, per_user_daily_limit: 2 });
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
  // The dream's words also sit in the worker's own folder. A folder made for another database is not ours to delete.
  assert.ok(existsSync(path.join(work, users.a.film, 'state.json')));
  const other = path.join(work, '11111111-2222-4333-8444-555555555555');
  mkdirSync(other);
  writeFileSync(path.join(other, 'state.json'), '{}');
  writeFileSync(path.join(other, 'database.txt'), 'https://another.supabase.co\n');
  await settings({ films_open: true });
  const out = await runWorker('--daily-cap-cny', '1000');
  assert.match(out, /removed 1 film/);
  const files = await admin.storage.from('films').list(users.a.film);
  assert.deepEqual(files.data, []);
  assert.match(out, /removed 1 work folder/);
  assert.equal(existsSync(path.join(work, users.a.film)), false);
  assert.ok(existsSync(path.join(other, 'state.json')));
});
