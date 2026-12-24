// The exact places of dreams and their photos (supabase/migrations/20261224130000_dream_spots.sql and
// 20261224190000_place_photos.sql), against a local Supabase only.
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
const SPOT = { pano: 'CAoSF0NJSE0wb2dLRUlDQWdJRHEzZFdnb3dF', heading: 228.7, pitch: -4.5, fov: 90, name: 'My school', look: 'under water', shared: false };
let a, b;

async function makeUser(tag) {
  const email = `spots-${tag}-${stamp}@example.com`, password = 'dream-pass-' + stamp;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(URL_, PUB, opts);
  assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
  await client.from('profiles').update({ consent_at: 'now' }).eq('id', data.user.id);
  const d = await client.from('dreams').insert({ text: 'I stood in front of my old school ' + tag, lang: 'en', city: 'Kyoto', country: 'Japan', region: 'East Asia', lat: 35, lon: 135.7, color: 'gold', is_public: false }).select('id').single();
  if (d.error) throw d.error;
  return { id: data.user.id, client, dream: d.data.id };
}
const keep = (u, dream, spot) => u.client.from('dream_spots').upsert({ dream_id: dream, ...spot });
const rows = async who => (await who.from('dream_spots').select('*')).data;
const shared = async (who, dream) => (await who.rpc('dream_spot', { p_dream_id: dream })).data;

before(async () => { [a, b] = await Promise.all([makeUser('a'), makeUser('b')]); });
after(async () => { for (const u of [a, b]) if (u) await admin.auth.admin.deleteUser(u.id); });

test('a dreamer keeps, changes and removes the place of their own dream', async () => {
  assert.equal((await keep(a, a.dream, SPOT)).error, null);
  assert.equal((await keep(a, a.dream, { ...SPOT, name: 'The gate' })).error, null);
  const [row, ...more] = await rows(a.client);
  assert.equal(more.length, 0);
  assert.deepEqual([row.pano, row.heading, row.pitch, row.name, row.look, row.user_id], [SPOT.pano, 228.7, -4.5, 'The gate', 'under water', a.id]);
});

test('nobody else reads or writes it', async () => {
  assert.deepEqual(await rows(b.client), []);
  assert.ok((await anon.from('dream_spots').select('*')).error, 'a visitor cannot even ask');
  assert.ok((await keep(b, a.dream, SPOT)).error, 'not on the dream of somebody else');
  assert.ok((await keep(a, a.dream, { ...SPOT, user_id: b.id })).error, 'not in the name of somebody else');
  assert.ok((await keep(a, b.dream, SPOT)).error);
  await b.client.from('dream_spots').delete().eq('dream_id', a.dream);
  assert.equal((await rows(a.client)).length, 1);
});

test('others stand there only when the dream is public and the dreamer shares the place, and never read how it looked', async () => {
  const pub = on => a.client.from('dreams').update({ is_public: on }).eq('id', a.dream);
  const share = on => a.client.from('dream_spots').update({ shared: on }).eq('dream_id', a.dream);
  assert.equal(await shared(anon, a.dream), null);
  await pub(true);
  assert.equal(await shared(anon, a.dream), null, 'public dream, place not shared');
  await share(true);
  for (const who of [anon, b.client]) assert.deepEqual(await shared(who, a.dream), { pano: SPOT.pano, heading: 228.7, pitch: -4.5, fov: 90, name: 'The gate' });
  assert.deepEqual(await rows(b.client), [], 'the table stays closed');
  await pub(false);
  assert.equal(await shared(anon, a.dream), null, 'shared place, private dream');
});

test('only real panorama ids, angles and short words are kept', async () => {
  for (const bad of [{ pano: 'x" onload="alert(1)' }, { pano: 'short' }, { heading: 360 }, { pitch: 91 }, { fov: 5 }, { name: 'n'.repeat(81) }, { look: 'l'.repeat(241) }])
    assert.equal((await keep(a, a.dream, { ...SPOT, ...bad })).error?.code, '23514', JSON.stringify(bad));
});

const JPEG = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
const photos = who => who.storage.from('place-photos');
const put = (who, path, file = JPEG, opts = {}) => photos(who).upload(path, file, { contentType: 'image/jpeg', upsert: true, ...opts });
const stored = async u => ((await admin.storage.from('place-photos').list(u.id)).data || []).map(f => f.name);

test('a dreamer adds, opens, changes and removes a photo of the place, and nobody else can', async () => {
  const path = `${a.id}/${a.dream}.jpg`;
  assert.equal((await put(a.client, path)).error, null);
  assert.equal((await put(a.client, path)).error, null, 'another photo takes its place');
  assert.deepEqual(await stored(a), [a.dream + '.jpg']);
  assert.equal((await photos(a.client).download(path)).data.size, 4);
  await a.client.from('dreams').update({ is_public: true }).eq('id', a.dream);
  await a.client.from('dream_spots').update({ shared: true, photo: true }).eq('dream_id', a.dream);
  assert.equal(Object.hasOwn(await shared(anon, a.dream), 'photo'), false);
  for (const who of [b.client, anon]) {
    assert.ok((await photos(who).download(path)).error, 'also when the dream is public and the place is shared');
    assert.ok((await photos(who).createSignedUrl(path, 60)).error);
    assert.ok((await put(who, path)).error);
    await photos(who).remove([path]);
  }
  assert.equal((await fetch(`${URL_}/storage/v1/object/public/place-photos/${path}`)).ok, false);
  assert.deepEqual(await stored(a), [a.dream + '.jpg']);
  assert.equal((await photos(a.client).remove([path])).error, null);
  assert.deepEqual(await stored(a), []);
});

test('one small JPEG for each of your own dreams, and nothing else', async () => {
  for (const path of [`${a.id}/${b.dream}.jpg`, `${b.id}/${b.dream}.jpg`, `${a.id}/more/${a.dream}.jpg`, `${a.id}/${a.dream}.png`, `${a.id}/x.jpg`, `${a.dream}.jpg`])
    assert.ok((await put(a.client, path)).error, path);
  const path = `${a.id}/${a.dream}.jpg`;
  assert.ok((await put(a.client, path, new Blob(['<svg/>'], { type: 'image/svg+xml' }), { contentType: 'image/svg+xml' })).error);
  assert.ok((await put(a.client, path, new Blob([new Uint8Array(2097153)], { type: 'image/jpeg' }))).error, 'more than 2 MB');
  assert.deepEqual(await stored(a), []);
});

test('a place with a photo needs no Street View, and is not shared', async () => {
  const kitchen = { pano: null, name: 'The kitchen', look: '', shared: true };
  assert.equal((await keep(b, b.dream, { ...kitchen, photo: false })).error?.code, '23514', 'neither');
  assert.equal((await keep(b, b.dream, { ...kitchen, photo: true })).error, null);
  await b.client.from('dreams').update({ is_public: true }).eq('id', b.dream);
  assert.equal(await shared(anon, b.dream), null);
});

test('the place goes with the dream', async () => {
  await a.client.from('dreams').delete().eq('id', a.dream);
  assert.deepEqual((await admin.from('dream_spots').select('dream_id').eq('dream_id', a.dream)).data, []);
});
