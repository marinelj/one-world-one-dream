// Browser test of "Continue with Google / Apple" on /login, against the local Supabase (tests/local-supabase/start.sh),
// which switches Google and Apple on with fake client ids and runs a pretend provider (fake-idp.mjs).
//  1. Both buttons show, in the painted card (screenshots, desktop and phone).
//  2. Google and Apple buttons send the browser to accounts.google.com / appleid.apple.com with the right client id
//     and Supabase's callback address (stopped there: the real sites need real ids).
//  3. Full round trip through the real Google button, with the provider swapped for the pretend one on the way:
//     provider -> Supabase -> /auth/callback -> signed in, with a dream name and the free dream credit.
//  4. Cancel on the provider's page -> back on /login with a plain message.
//   BASE=http://localhost:3000 node tests/e2e-social.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const SHOTS = process.env.SHOTS || '/tmp/onedream-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const B = process.env.BASE || 'http://localhost:3000';
const AUTH = 'http://127.0.0.1:54321/auth/v1';
let failed = 0;
const check = (ok, what) => { console.log((ok ? ' ok   ' : ' FAIL ') + what); if (!ok) failed++; };

(async () => {
  // The pretend provider lives at host.docker.internal (so Supabase Auth in Docker can reach it); the browser maps it home.
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP host.docker.internal 127.0.0.1'] });
  const errors = [];
  const mk = async (opts = {}) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts });
    const p = await c.newPage();
    p.on('pageerror', e => errors.push('pageerror ' + p.url() + ' ' + e.message));
    return [c, p];
  };

  console.log('STEP 1 buttons show');
  {
    const [c, p] = await mk({ deviceScaleFactor: 2 });
    await p.goto(B + '/login');
    check(await p.isVisible('.sso.google'), 'Google button visible');
    check(await p.isVisible('.sso.apple'), 'Apple button visible');
    check((await p.textContent('.or')).trim() === 'or use your email', 'divider text');
    await p.screenshot({ path: SHOTS + '/social-login-desktop.png', fullPage: true });
    await c.close();
    const [c2, p2] = await mk({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await p2.goto(B + '/login');
    await p2.screenshot({ path: SHOTS + '/social-login-phone.png', fullPage: true });
    await c2.close();
  }

  console.log('STEP 2 first hop to Google and Apple');
  for (const [btn, host, clientId] of [['.sso.google', 'accounts.google.com', 'local-test-google'], ['.sso.apple', 'appleid.apple.com', 'local.test.apple']]) {
    const [c, p] = await mk();
    // Supabase answers with a redirect to the provider; a redirect can't be routed, so stop the provider page itself.
    await p.route(`https://${host}/**`, r => r.fulfill({ status: 200, contentType: 'text/html', body: 'provider page' }));
    await p.goto(B + '/login?next=/walk');
    const [req] = await Promise.all([p.waitForRequest(r => r.url().startsWith(`https://${host}/`), { timeout: 15000 }), p.click(btn)]);
    const u = new URL(req.url());
    check(u.searchParams.get('client_id') === clientId, `${host}: client_id=${u.searchParams.get('client_id')}`);
    check(u.searchParams.get('redirect_uri') === AUTH + '/callback', `${host}: redirect_uri=${u.searchParams.get('redirect_uri')}`);
    if (host === 'accounts.google.com') check(u.searchParams.get('prompt') === 'select_account', 'Google asks which account');
    const verifier = (await c.cookies()).find(k => k.name.endsWith('-code-verifier'));
    check(Boolean(verifier), 'one-time code verifier cookie kept for /auth/callback');
    await c.close();
  }

  console.log('STEP 3 full round trip (Google button, pretend provider)');
  {
    const [c, p] = await mk();
    await p.route(`${AUTH}/authorize?*`, r => {
      const u = new URL(r.request().url());
      if (u.searchParams.get('provider') !== 'google') return r.continue();
      u.searchParams.set('provider', 'keycloak');
      u.searchParams.delete('prompt');
      return r.continue({ url: u.toString() });
    });
    await p.goto(B + '/login?next=/');
    await Promise.all([p.waitForURL(B + '/', { timeout: 30000 }), p.click('.sso.google')]);
    await p.waitForFunction(() => window.Store && Store.state.mode === 'site' && Store.state.account, null, { timeout: 30000 });
    const a = await p.evaluate(() => { const x = Store.state.account; return { email: x.email, name: x.name, credits: x.credits }; });
    console.log(' account:', JSON.stringify(a));
    check(a.email === (process.env.FAKE_IDP_EMAIL || 'oauth-dreamer@example.com'), 'signed in with the provider email');
    check(Boolean(a.name) && Number(a.credits) === 1, 'dream name and 1 free dream credit');
    await p.goto(B + '/login');
    check((await p.textContent('h1')).includes('You are signed in'), '/login says you are signed in');
    check(!(await p.isVisible('.sso.google')), 'no sign-in buttons once signed in');
    await c.close();
  }

  console.log('STEP 4 cancel on the provider page');
  {
    const [c, p] = await mk();
    await p.goto(`${B}/auth/callback?next=%2Fwalk&via=apple&error=access_denied&error_description=user_cancelled_authorize`);
    await p.waitForURL(/\/login\?/);
    const msg = (await p.textContent('.msg.err')).trim();
    check(msg === 'Sign-in was cancelled. You can try again.', 'cancel message: ' + msg);
    check(new URL(p.url()).searchParams.get('next') === '/walk', 'keeps where to go after sign-in');
    await c.close();
  }

  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failed ? `${failed} check(s) FAILED` : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
