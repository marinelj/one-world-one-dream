// Database rules for dream packs (supabase/migrations/20261214190000_dream_packs.sql).
// Local Supabase only (tests/local-supabase/start.sh), like db.test.mjs.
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
let user;
let n = 0;

async function makeUser() {
  const email = `packs-${stamp}@example.com`;
  const password = 'dream-pass-' + stamp;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(URL_, PUB, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { id: data.user.id, client };
}

async function makeOrder(extra = {}) {
  const session = `cs_test_${stamp}_${++n}`;
  const { data, error } = await admin
    .from('orders')
    .insert({ user_id: user.id, pack: 'dreams_5', dreams: 5, amount_minor: 699, currency: 'usd', provider: 'stripe', provider_ref: session, ...extra })
    .select('id')
    .single();
  if (error) throw error;
  return { id: data.id, session };
}

const fulfill = (o, extra = {}) =>
  admin.rpc('fulfill_dream_pack', { p_order_id: o.id, p_session_id: o.session, p_amount_minor: 699, p_currency: 'usd', p_livemode: false, p_payment_ref: 'pi_' + o.session, ...extra });
const balance = async () => (await user.client.rpc('my_dream_credits')).data;

before(async () => {
  user = await makeUser();
});

after(async () => {
  await admin.auth.admin.deleteUser(user.id);
});

test('browsers cannot make orders or call the pack functions', async () => {
  const o = await makeOrder();
  for (const c of [user.client, anon]) {
    assert.ok((await c.from('orders').insert({ user_id: user.id, pack: 'dreams_8', dreams: 8, amount_minor: 0, currency: 'usd' })).error);
    assert.ok((await c.from('orders').update({ status: 'paid' }).eq('id', o.id).select()).data?.length !== 1);
    assert.ok((await c.rpc('fulfill_dream_pack', { p_order_id: o.id, p_session_id: o.session, p_amount_minor: 699, p_currency: 'usd', p_livemode: false, p_payment_ref: 'pi_x' })).error);
    assert.ok((await c.rpc('fail_dream_pack', { p_order_id: o.id, p_session_id: o.session })).error);
    assert.ok((await c.rpc('refund_dream_pack', { p_payment_ref: 'pi_x' })).error);
  }
  const { data } = await admin.from('orders').select('status').eq('id', o.id).single();
  assert.equal(data.status, 'pending');
  assert.equal(await balance(), 1, 'only the free dream');
  // The buyer can read their own order (for the thank-you page).
  const mine = await user.client.from('orders').select('id,status').eq('id', o.id);
  assert.equal(mine.data.length, 1);
  await admin.from('orders').delete().eq('id', o.id);
});

test('a paid pack adds its dreams once, even when Stripe and the thank-you page call 6 times at once', async () => {
  const o = await makeOrder();
  const results = await Promise.all(Array.from({ length: 6 }, () => fulfill(o)));
  for (const r of results) assert.equal(r.error, null);
  const added = results.map(r => r.data.added).reduce((a, b) => a + b, 0);
  assert.equal(added, 5);
  assert.equal(await balance(), 6, '1 free + 5 bought');
  const { data: rows } = await admin.from('credit_ledger').select('delta,reason').eq('order_id', o.id);
  assert.deepEqual(rows, [{ delta: 5, reason: 'pack' }]);
  const { data: order } = await admin.from('orders').select('status,livemode,payment_ref,paid_at').eq('id', o.id).single();
  assert.equal(order.status, 'paid');
  assert.equal(order.livemode, false);
  assert.equal(order.payment_ref, 'pi_' + o.session);
  assert.ok(order.paid_at);
  const again = await fulfill(o);
  assert.deepEqual(again.data, { status: 'paid', added: 0 });
});

test('a wrong session, amount or currency adds nothing', async () => {
  const o = await makeOrder();
  const before_ = await balance();
  assert.equal((await fulfill(o, { p_session_id: 'cs_test_someone_else' })).error?.hint, 'order_session_mismatch');
  assert.equal((await fulfill(o, { p_amount_minor: 1 })).error?.hint, 'order_amount_mismatch');
  assert.equal((await fulfill(o, { p_currency: 'eur' })).error?.hint, 'order_amount_mismatch');
  assert.equal((await fulfill({ id: '00000000-0000-4000-8000-000000000000', session: o.session })).error?.hint, 'order_not_found');
  assert.equal(await balance(), before_);
  const { data } = await admin.from('orders').select('status').eq('id', o.id).single();
  assert.equal(data.status, 'pending');
});

test('an expired session closes a pending order, never a paid one', async () => {
  const o = await makeOrder();
  assert.equal((await admin.rpc('fail_dream_pack', { p_order_id: o.id, p_session_id: 'cs_test_other' })).data, 'pending', 'another session cannot close it');
  assert.equal((await admin.rpc('fail_dream_pack', { p_order_id: o.id, p_session_id: o.session })).data, 'failed');
  const paid = await makeOrder();
  await fulfill(paid);
  assert.equal((await admin.rpc('fail_dream_pack', { p_order_id: paid.id, p_session_id: paid.session })).data, 'paid');
  assert.equal((await admin.rpc('fail_dream_pack', { p_order_id: '00000000-0000-4000-8000-000000000000', p_session_id: 'cs_x' })).data, null);
});

test('a full refund takes back only the dreams still unspent, once', async () => {
  // Start clean: give this user exactly 1 free + one 8-pack, then spend 6.
  await admin.from('credit_ledger').delete().eq('user_id', user.id).neq('reason', 'signup_free');
  const o = await makeOrder({ pack: 'dreams_8', dreams: 8, amount_minor: 999 });
  await fulfill(o, { p_amount_minor: 999 });
  assert.equal(await balance(), 9);
  await admin.from('credit_ledger').insert({ user_id: user.id, delta: -6, reason: 'admin', note: 'test: 6 films made' });
  assert.equal(await balance(), 3);

  assert.equal((await admin.rpc('refund_dream_pack', { p_payment_ref: 'pi_' + o.session })).data, 3, 'only 3 were left');
  assert.equal(await balance(), 0, 'never below 0');
  assert.equal((await admin.rpc('refund_dream_pack', { p_payment_ref: 'pi_' + o.session })).data, 0, 'a second refund event takes nothing');
  assert.equal(await balance(), 0);
  const { data } = await admin.from('orders').select('status,refunded_at').eq('id', o.id).single();
  assert.equal(data.status, 'refunded');
  assert.ok(data.refunded_at);
  assert.deepEqual((await fulfill(o, { p_amount_minor: 999 })).data, { status: 'refunded', added: 0 }, 'a late "paid" event cannot add them again');
  assert.equal((await admin.rpc('refund_dream_pack', { p_payment_ref: 'pi_nobody' })).data, null);
});
