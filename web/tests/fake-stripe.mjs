// A tiny stand-in for the Stripe API, for local tests only (no keys, no network, no money).
// It speaks just what the site uses: create and read Checkout Sessions. It also serves a fake
// payment page at /pay/<session id> with "Pay" and "Cancel", and /test/... helpers for tests.
//   node tests/fake-stripe.mjs   (port 12111; the site needs STRIPE_API_BASE=http://127.0.0.1:12111 and a sk_test_ key)
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.FAKE_STRIPE_PORT || 12111);
const sessions = new Map();
const byIdem = new Map();
const rid = p => p + '_test_' + crypto.randomBytes(12).toString('hex');

function form(body) {
  const out = {};
  for (const [k, v] of new URLSearchParams(body)) out[k] = v;
  return out;
}
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
const notFound = (res, id) => send(res, 404, { error: { type: 'invalid_request_error', code: 'resource_missing', message: `No such checkout.session: '${id}'` } });

function pay(s) {
  s.status = 'complete';
  s.payment_status = 'paid';
  s.payment_intent = rid('pi');
}

http.createServer((req, res) => {
  let body = '';
  req.on('data', c => (body += c));
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const auth = req.headers.authorization || '';
    if (url.pathname.startsWith('/v1/') && !/^Bearer sk_test_/.test(auth)) return send(res, 401, { error: { type: 'invalid_request_error', message: 'Bad key' } });

    if (req.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
      const idem = req.headers['idempotency-key'];
      if (idem && byIdem.has(idem)) return send(res, 200, sessions.get(byIdem.get(idem)));
      const f = form(body);
      const id = rid('cs');
      const qty = Number(f['line_items[0][quantity]'] || 1);
      const s = {
        id, object: 'checkout.session', mode: f.mode, status: 'open', payment_status: 'unpaid', livemode: false,
        client_reference_id: f.client_reference_id || null,
        metadata: { order_id: f['metadata[order_id]'], pack: f['metadata[pack]'] },
        amount_total: Number(f['line_items[0][price_data][unit_amount]']) * qty,
        currency: f['line_items[0][price_data][currency]'],
        customer_email: f.customer_email || null,
        product: f['line_items[0][price_data][product_data][name]'],
        expires_at: Number(f.expires_at || 0),
        payment_intent: null,
        success_url: f.success_url, cancel_url: f.cancel_url,
        url: `http://127.0.0.1:${PORT}/pay/${id}`
      };
      sessions.set(id, s);
      if (idem) byIdem.set(idem, id);
      return send(res, 200, s);
    }
    let m = url.pathname.match(/^\/v1\/checkout\/sessions\/([^/]+)$/);
    if (req.method === 'GET' && m) return sessions.has(m[1]) ? send(res, 200, sessions.get(m[1])) : notFound(res, m[1]);
    m = url.pathname.match(/^\/v1\/checkout\/sessions\/([^/]+)\/expire$/);
    if (req.method === 'POST' && m) {
      const s = sessions.get(m[1]);
      if (!s) return notFound(res, m[1]);
      if (s.status !== 'open') return send(res, 400, { error: { type: 'invalid_request_error', message: 'Only open sessions can be expired.' } });
      s.status = 'expired';
      return send(res, 200, s);
    }

    // The fake payment page.
    m = url.pathname.match(/^\/pay\/([^/]+)$/);
    if (m) {
      const s = sessions.get(m[1]);
      if (!s) return notFound(res, m[1]);
      if (req.method === 'POST') {
        const f = form(body);
        if (f.action === 'pay') pay(s);
        const to = f.action === 'pay' ? s.success_url.replace('{CHECKOUT_SESSION_ID}', s.id) : s.cancel_url;
        res.writeHead(303, { location: to });
        return res.end();
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><title>Fake Stripe</title><h1>Fake Stripe (test)</h1><p id="what">${s.product}: ${(s.amount_total / 100).toFixed(2)} ${s.currency.toUpperCase()}</p>
        <form method="post"><button name="action" value="pay" id="pay">Pay</button> <button name="action" value="cancel" id="cancel">Cancel</button></form>`);
    }

    // Test helpers: pay without coming back to the site, expire, read.
    m = url.pathname.match(/^\/test\/(pay|expire|fail)\/([^/]+)$/);
    if (m && req.method === 'POST') {
      const s = sessions.get(m[2]);
      if (!s) return notFound(res, m[2]);
      if (m[1] === 'pay') pay(s);
      if (m[1] === 'expire') s.status = 'expired';
      if (m[1] === 'fail') s.status = 'complete';
      return send(res, 200, s);
    }
    if (url.pathname === '/test/sessions') return send(res, 200, [...sessions.values()]);
    send(res, 404, { error: { type: 'invalid_request_error', message: 'Not in the fake: ' + req.method + ' ' + url.pathname } });
  });
}).listen(PORT, '127.0.0.1', () => console.log('fake Stripe on ' + PORT));
