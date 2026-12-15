// Browser test of dream packs against a local Supabase (tests/local-supabase/start.sh) and a fake Stripe
// (tests/fake-stripe.mjs). No real Stripe, no keys, no money. It checks: the shop page, Buy -> Stripe's page ->
// Pay -> thank-you with the dreams added; the webhook alone (buyer closed the tab), sent 3 times at once;
// bad signatures; cancel and expiry; a full refund; the links from the game; and test mode closing while films are open.
// Needs the site running with STRIPE_SECRET_KEY=sk_test_fake, STRIPE_WEBHOOK_SECRET=whsec_test_e2e,
// STRIPE_API_BASE=http://127.0.0.1:12111 and the local Supabase keys:
//   set -a; source /tmp/onedream-local.env; set +a; BASE=http://localhost:3000 node tests/e2e-packs.cjs
const { chromium, devices } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const Stripe = require('stripe');
const assert = require('assert/strict');
const fs = require('fs');

const B = process.env.BASE || 'http://localhost:3000';
const FAKE = process.env.FAKE_STRIPE || 'http://127.0.0.1:12111';
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET || 'whsec_test_e2e';
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(SUPABASE_URL || '')) throw new Error('Local Supabase only (source /tmp/onedream-local.env).');
const SHOTS = process.env.SHOTS || '/tmp/onedream-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const stripe = new Stripe('sk_test_signing_only');
const step = s => console.log('STEP', s);

let evtN = 0;
async function webhook(type, object, { secret = WHSEC, signature } = {}) {
  const payload = JSON.stringify({ id: 'evt_test_' + Date.now() + '_' + ++evtN, object: 'event', type, livemode: false, created: Math.floor(Date.now() / 1000), data: { object } });
  const header = signature ?? stripe.webhooks.generateTestHeaderString({ payload, secret });
  const r = await fetch(B + '/api/stripe/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': header }, body: payload });
  return { status: r.status, body: await r.text() };
}
const fake = (path, method = 'POST') => fetch(FAKE + path, { method }).then(r => r.json());
const sessionOf = url => new URL(url).pathname.split('/').pop();

(async () => {
  await admin.from('film_settings').update({ films_open: false }).eq('id', true);
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/realtime|websocket/i.test(m.text())) errors.push('console ' + m.text()); });

  step('1 the shop, signed out');
  await page.goto(B + '/buy');
  const out = await page.textContent('main');
  assert.match(out, /Test mode/);
  assert.match(out, /1 dream.*Free/s);
  assert.match(out, /5 dreams.*\$6\.99/s);
  assert.match(out, /8 dreams.*\$9\.99/s);
  assert.equal(await page.locator('a:has-text("Sign in to buy")').count(), 2);
  const r0 = await fetch(B + '/api/checkout', { method: 'POST', body: new URLSearchParams({ pack: 'dreams_5' }), redirect: 'manual' });
  assert.equal(r0.status, 303);
  assert.match(r0.headers.get('location'), /\/login\?next=\/buy/);

  step('2 sign up; 1 free dream');
  await page.goto(B + '/login?next=/buy');
  const email = 'packs-e2e-' + Date.now() + '@example.com';
  await page.click('button[role=tab]:has-text("Create account")');
  await page.fill('#email', email);
  await page.fill('#password', 'dreamer-pass-1');
  await Promise.all([page.waitForURL(B + '/buy'), page.click('button[type=submit]')]);
  await page.waitForSelector('.balance');
  assert.match(await page.textContent('.balance'), /Dreams left: 1/);
  assert.match(await page.textContent('main'), /Already yours/);
  assert.match(await page.textContent('main'), /Dream films are not open yet\. Dreams you buy wait/);
  await page.screenshot({ path: SHOTS + '/packs-1-shop.png', fullPage: true });
  const u = (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find(x => x.email === email);

  step('3 buy 5: Stripe page, pay, thank-you (the page adds the dreams before any webhook)');
  await Promise.all([page.waitForURL(/127\.0\.0\.1:12111\/pay\//), page.click('button:has-text("Buy 5 dreams")')]);
  const cs5 = sessionOf(page.url());
  assert.match(await page.textContent('#what'), /5 dreams · One World, One Dream: 6\.99 USD/);
  const { data: o5 } = await admin.from('orders').select('*').eq('provider_ref', cs5).single();
  assert.equal(o5.status, 'pending');
  assert.equal(o5.user_id, u.id);
  assert.deepEqual([o5.pack, o5.dreams, o5.amount_minor, o5.currency], ['dreams_5', 5, 699, 'usd']);
  const s5 = (await fake('/test/sessions', 'GET')).find(s => s.id === cs5);
  assert.equal(s5.customer_email, email);
  assert.equal(s5.client_reference_id, o5.id);
  await Promise.all([page.waitForURL(/\/buy\?session_id=/), page.click('#pay')]);
  assert.match(await page.textContent('.msg.ok'), /Thank you! 5 dreams were added\. You now have 6\./);
  await page.screenshot({ path: SHOTS + '/packs-2-thanks.png', fullPage: true });
  let w = await webhook('checkout.session.completed', { id: cs5, object: 'checkout.session' });
  assert.equal(w.status, 200, w.body);
  const credits = async () => (await admin.from('credit_ledger').select('delta').eq('user_id', u.id)).data.reduce((a, r) => a + r.delta, 0);
  assert.equal(await credits(), 6, 'the late webhook adds nothing more');
  await page.reload();
  assert.match(await page.textContent('.msg.ok'), /You now have 6/);

  step('4 buy 8 and close the tab: only the webhook adds them, even sent 3 times at once');
  await Promise.all([page.waitForURL(/127\.0\.0\.1:12111\/pay\//), page.click('button:has-text("Buy 8 dreams")')]);
  const cs8 = sessionOf(page.url());
  await page.goto(B + '/buy');
  const paid8 = await fake('/test/pay/' + cs8);
  assert.equal(await credits(), 6);
  const many = await Promise.all([1, 2, 3].map(() => webhook('checkout.session.completed', { id: cs8, object: 'checkout.session' })));
  assert.deepEqual(many.map(x => x.status), [200, 200, 200]);
  assert.equal(await credits(), 14);
  const { data: rows8 } = await admin.from('credit_ledger').select('delta,reason,orders!inner(provider_ref)').eq('orders.provider_ref', cs8);
  assert.deepEqual(rows8.map(r => [r.delta, r.reason]), [[8, 'pack']]);

  step('5 fake webhooks are refused');
  const before5 = await credits();
  w = await webhook('checkout.session.completed', { id: cs8, object: 'checkout.session' }, { secret: 'whsec_wrong' });
  assert.equal(w.status, 400);
  w = await webhook('checkout.session.completed', { id: cs8, object: 'checkout.session' }, { signature: '' });
  assert.equal(w.status, 400);
  w = await webhook('checkout.session.completed', { id: cs8, object: 'checkout.session' }, { signature: 't=1,v1=00' });
  assert.equal(w.status, 400);
  assert.equal(await credits(), before5);

  step('6 cancel, then Stripe says the session expired: order closed, nothing added');
  await page.goto(B + '/buy');
  await Promise.all([page.waitForURL(/127\.0\.0\.1:12111\/pay\//), page.click('button:has-text("Buy 5 dreams")')]);
  const csX = sessionOf(page.url());
  await Promise.all([page.waitForURL(/\/buy\?canceled=1/), page.click('#cancel')]);
  assert.match(await page.textContent('main'), /Payment canceled\. Nothing was charged\./);
  w = await webhook('checkout.session.completed', { id: csX, object: 'checkout.session' });
  assert.equal(w.status, 200, 'an unpaid session is fine, it just adds nothing');
  await fake('/test/expire/' + csX);
  w = await webhook('checkout.session.expired', { id: csX, object: 'checkout.session' });
  assert.equal(w.status, 200);
  assert.equal((await admin.from('orders').select('status').eq('provider_ref', csX).single()).data.status, 'failed');
  assert.equal(await credits(), before5);

  step('7 refunds: a part refund keeps the dreams, a full refund takes the unspent ones back');
  w = await webhook('charge.refunded', { id: 'ch_test_1', object: 'charge', payment_intent: paid8.payment_intent, refunded: false, amount_refunded: 100 });
  assert.equal(w.status, 200);
  assert.equal(await credits(), 14);
  w = await webhook('charge.refunded', { id: 'ch_test_1', object: 'charge', payment_intent: paid8.payment_intent, refunded: true, amount_refunded: 999 });
  assert.equal(w.status, 200);
  assert.equal(await credits(), 6);
  w = await webhook('charge.refunded', { id: 'ch_test_1', object: 'charge', payment_intent: paid8.payment_intent, refunded: true, amount_refunded: 999 });
  assert.equal(await credits(), 6, 'the same refund twice takes nothing more');
  await page.goto(B + '/buy');
  const hist = await page.textContent('.orders');
  assert.match(hist, /8 dreams, \$9\.99 \(refunded\) \(test\)/);
  assert.match(hist, /5 dreams, \$6\.99 \(test\)/);
  assert.match(await page.textContent('.balance'), /Dreams left: 6/);

  step('8 the checkout route checks its input');
  const cookie = (await ctx.cookies()).map(c => `${c.name}=${c.value}`).join('; ');
  let r = await fetch(B + '/api/checkout', { method: 'POST', headers: { cookie }, body: new URLSearchParams({ pack: 'dreams_1000' }), redirect: 'manual' });
  assert.match(r.headers.get('location'), /error=bad_pack/);
  r = await fetch(B + '/api/checkout', { method: 'POST', headers: { cookie, origin: 'https://evil.example' }, body: new URLSearchParams({ pack: 'dreams_5' }), redirect: 'manual' });
  assert.equal(r.status, 403);
  await page.goto(B + '/buy?error=bad_pack');
  assert.match(await page.textContent('.msg.err'), /Please pick one of the packs/);

  step('9 the game links to the shop; /setup shows Stripe in test mode');
  await page.goto(B + '/');
  await page.waitForFunction(() => window.Store && Store.state.account, null, { timeout: 30000 });
  await page.click('.tabs button[data-v=me]');
  await page.waitForSelector('#v-me a[href="/buy"]');
  assert.match(await page.textContent('#v-me'), /5 for \$6\.99 or 8 for \$9\.99/);
  await page.goto(B + '/setup');
  assert.match(await page.textContent('main'), /Stripe is connected in test mode/);
  assert.match(await page.textContent('main'), /The Stripe webhook secret is set/);

  step('9b test mode closes while films are open (a free test dream must never pay for a real film)');
  await admin.from('film_settings').update({ films_open: true }).eq('id', true);
  try {
    await page.goto(B + '/buy');
    assert.equal(await page.locator('button:has-text("Buy 5 dreams")').isDisabled(), true);
    assert.match(await page.textContent('main'), /Test buying is closed while dream films are open/);
    r = await fetch(B + '/api/checkout', { method: 'POST', headers: { cookie }, body: new URLSearchParams({ pack: 'dreams_5' }), redirect: 'manual' });
    assert.equal(r.status, 303);
    assert.match(r.headers.get('location'), /error=test_closed/);
    await page.goto(B + '/setup');
    assert.match(await page.textContent('main'), /Stripe is in test mode, so buying is closed while films are open/);
  } finally {
    await admin.from('film_settings').update({ films_open: false }).eq('id', true);
  }

  step('10 phone');
  const phone = await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState() });
  const pp = await phone.newPage();
  await pp.goto(B + '/buy');
  await pp.waitForSelector('.packs');
  await pp.screenshot({ path: SHOTS + '/packs-3-phone.png', fullPage: true });

  assert.deepEqual(errors, []);
  await browser.close();
  await admin.auth.admin.deleteUser(u.id);
  console.log('ALL PACK CHECKS PASSED');
})().catch(e => { console.error(e); process.exit(1); });
