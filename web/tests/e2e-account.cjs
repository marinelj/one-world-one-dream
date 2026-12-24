// Browser test of "Delete my account" against a local Supabase (tests/local-supabase/start.sh) and a fake Stripe
// (tests/fake-stripe.mjs). It checks: the link on the Me tab, the page signed out, the DELETE word, a request from
// another site, an open payment page (closed first) and a paid one (nothing deleted until the dreams are added), and
// that the account, its dreams, its film files and its sign-in are really gone while other people's dreams stay.
// Needs the site running with the same settings as e2e-packs.cjs:
//   set -a; source /tmp/onedream-local.env; set +a; BASE=http://localhost:3000 node tests/e2e-account.cjs
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const assert = require('assert/strict');
const fs = require('fs');

const B = process.env.BASE || 'http://localhost:3000';
const FAKE = process.env.FAKE_STRIPE || 'http://127.0.0.1:12111';
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(SUPABASE_URL || '')) throw new Error('Local Supabase only (source /tmp/onedream-local.env).');
const SHOTS = process.env.SHOTS || '/tmp/onedream-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const step = s => console.log('STEP', s);
const must = r => { if (r.error) throw r.error; return r.data; };
const stamp = Date.now().toString(36);
const password = 'dream-pass-' + stamp;

async function person(tag, text) {
  const email = `gone-${tag}-${stamp}@example.com`;
  const id = must(await admin.auth.admin.createUser({ email, password, email_confirm: true })).user.id;
  const dream = must(await admin.from('dreams').insert({ user_id: id, author_name: tag, text, lang: 'en', is_public: true }).select('id').single()).id;
  return { id, email, dream };
}
const gone = async id => Boolean((await admin.auth.admin.getUserById(id)).error);

(async () => {
  const me = await person('a', 'I was swimming in a glass sea and the fish were reading my letters.');
  const other = await person('b', 'A small door in my kitchen opened to a snowy station at night.');
  must(await admin.from('comments').insert({ dream_id: other.dream, user_id: me.id, author_name: 'a', text: 'I know that station.' }).select());
  const film = must(await admin.from('dream_films').insert({ dream_id: me.dream, user_id: me.id, status: 'done' }).select('id').single()).id;
  for (const f of ['film.mp4', 'poster.jpg', 'still1.jpg', 'still5.jpg'])
    must(await admin.storage.from('films').upload(`${film}/${f}`, Buffer.from('x'), { contentType: f.endsWith('mp4') ? 'video/mp4' : 'image/jpeg' }));
  for (const u of [me, other]) must(await admin.storage.from('place-photos').upload(`${u.id}/${u.dream}.jpg`, Buffer.from('x'), { contentType: 'image/jpeg' }));
  await admin.from('film_settings').update({ films_open: false }).eq('id', true);

  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror ' + e.message));

  step('1 signed out: asks to sign in, and the server deletes nothing');
  await page.goto(B + '/account/delete');
  assert.match(await page.textContent('main'), /sign in first/i);
  const anon = await fetch(B + '/api/account/delete', { method: 'POST', redirect: 'manual', headers: { origin: B }, body: new URLSearchParams({ confirm: 'DELETE' }) });
  assert.match(anon.headers.get('location') || '', /\/login\?next=/);

  step('2 sign in, and find the link on the Me tab');
  await page.goto(B + '/login?next=/');
  await page.fill('input[type=email]', me.email);
  await page.fill('input[type=password]', password);
  await page.click('form button[type=submit]');
  await page.waitForFunction(() => window.Store && Store.state.mode === 'site' && Store.state.account, null, { timeout: 30000 });
  await page.click('.tabs button[data-v=me]');
  await page.waitForSelector('#v-me a[href="/account/delete"]');
  await page.screenshot({ path: SHOTS + '/account-me-tab.png' });
  await page.evaluate(() => localStorage.setItem('owod.draft', 'my secret dream'));
  await page.click('#v-me a[href="/account/delete"]');
  await page.waitForURL('**/account/delete');
  const text = await page.textContent('main');
  assert.match(text, new RegExp(me.email));
  assert.match(text, /1 dream and 1 dream film/);
  assert.match(text, /1 dream video you have not used yet/);
  await page.screenshot({ path: SHOTS + '/account-delete.png', fullPage: true });

  step('3 a wrong word, and a request from another site, delete nothing');
  await page.fill('#confirm', 'yes');
  await page.click('.btn.danger');
  await page.waitForURL('**error=confirm');
  assert.match(await page.textContent('[role=alert]'), /type DELETE/);
  const evil = await ctx.request.post(B + '/api/account/delete', { form: { confirm: 'DELETE' }, headers: { origin: 'https://evil.example' }, maxRedirects: 0 });
  assert.equal(evil.status(), 403);
  const noOrigin = await ctx.request.post(B + '/api/account/delete', { form: { confirm: 'DELETE' }, maxRedirects: 0 });
  assert.equal(noOrigin.status(), 403);
  assert.equal(await gone(me.id), false);

  step('4 a paid payment page: the dreams are added and nothing is deleted yet');
  const buy = async () => {
    await page.goto(B + '/buy');
    await page.click('form:has(input[value=dreams_5]) button, button[value=dreams_5]');
    await page.waitForURL(FAKE + '/pay/**');
    return new URL(page.url()).pathname.split('/').pop();
  };
  const del = async () => { await page.goto(B + '/account/delete'); await page.fill('#confirm', 'delete'); await page.click('.btn.danger'); await page.waitForURL(/error=|done=/); };
  await fetch(`${FAKE}/test/pay/${await buy()}`, { method: 'POST' });
  await del();
  assert.match(page.url(), /error=payment/);
  assert.equal(await gone(me.id), false);
  await page.goto(B + '/account/delete');
  assert.match(await page.textContent('main'), /6 dream videos you have not used yet/);

  step('5 an open payment page is closed, then everything is deleted');
  const open = await buy();
  await del();
  assert.match(page.url(), /done=1/);
  assert.match(await page.textContent('h1'), /Your account is deleted/);
  await page.screenshot({ path: SHOTS + '/account-deleted.png', fullPage: true });
  assert.equal((await fetch(FAKE + '/test/sessions').then(r => r.json())).find(s => s.id === open).status, 'expired');
  assert.equal(await gone(me.id), true);
  for (const [table, col] of [['profiles', 'id'], ['dreams', 'user_id'], ['dream_films', 'user_id'], ['comments', 'user_id'], ['orders', 'user_id'], ['credit_ledger', 'user_id']])
    assert.deepEqual(must(await admin.from(table).select('*').eq(col, me.id)), [], table);
  assert.deepEqual(must(await admin.storage.from('films').list(film)), []);
  assert.deepEqual(must(await admin.storage.from('place-photos').list(me.id)), []);
  assert.equal(must(await admin.storage.from('place-photos').list(other.id)).length, 1);
  await admin.storage.from('place-photos').remove([`${other.id}/${other.dream}.jpg`]);
  assert.equal(must(await admin.from('dreams').select('id').eq('id', other.dream)).length, 1, 'other people keep their dreams');

  step('6 signed out, and the draft kept in this browser is gone');
  assert.deepEqual((await ctx.cookies()).filter(c => c.name.includes('auth-token') && c.value), []);
  await page.goto(B + '/account/delete');
  assert.match(await page.textContent('main'), /sign in first/i);
  assert.equal(await page.evaluate(() => localStorage.getItem('owod.draft')), null);

  await admin.auth.admin.deleteUser(other.id);
  await browser.close();
  assert.deepEqual(errors, []);
  console.log('PASS account e2e');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
