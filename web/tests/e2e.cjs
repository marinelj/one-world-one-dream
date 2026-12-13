// Browser test of the website against a local Supabase (see tests/local-supabase/start.sh):
// visit, sign up, post a dream, private/public, sample dreams, likes, comments, sign out, game pages.
// Needs Playwright (npx playwright install chromium) and the site running: npm run build && npm start.
//   BASE=http://localhost:3000 node tests/e2e.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const SHOTS = process.env.SHOTS || '/tmp/onedream-shots';
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const B = process.env.BASE || 'http://localhost:3000';
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  const mk = async () => { const c = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); p.on('pageerror', e => errors.push('pageerror ' + p.url() + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/realtime|websocket|WebSocket/i.test(m.text())) errors.push('console ' + p.url() + ' ' + m.text()); }); return [c, p]; };
  const [ctx, page] = await mk();
  const step = s => console.log('STEP', s);

  step('1 globe loads signed out');
  await page.goto(B + '/');
  await page.waitForFunction(() => window.Store && Store.state.mode === 'site', null, { timeout: 30000 });
  console.log(' status:', (await page.textContent('#status')).trim());
  console.log(' mock dreams on globe ok:', await page.evaluate(() => document.querySelector('#pulse').textContent.slice(0, 80)));
  await page.screenshot({ path: SHOTS + '/1-globe-signed-out.png' });

  step('2 share while signed out -> login with draft kept');
  await page.click('.tabs button[data-v=share]');
  const DREAM = 'I was walking on a beach at night and the sea turned into glowing ink. My grandmother waved from a small boat.';
  await page.fill('#cText', DREAM);
  console.log(' site box:', (await page.textContent('#siteBox')).replace(/\s+/g, ' ').trim().slice(0, 160));
  await Promise.all([page.waitForURL(/\/login/), page.click('#post')]);
  console.log(' at', page.url());

  step('3 create account');
  const email = 'e2e-' + Date.now() + '@example.com';
  await page.click('button[role=tab]:has-text("Create account")');
  await page.fill('#email', email); await page.fill('#password', 'dreamer-pass-1');
  await page.screenshot({ path: SHOTS + '/3-signup.png' });
  await Promise.all([page.waitForURL(B + '/'), page.click('button[type=submit]')]);
  await page.waitForFunction(() => window.Store && Store.state.mode === 'site' && Store.state.account, null, { timeout: 30000 });
  console.log(' draft restored:', (await page.inputValue('#cText')) === DREAM, 'share tab on:', await page.isVisible('#v-share'));
  console.log(' status:', (await page.textContent('#status')).trim());
  console.log(' account:', JSON.stringify(await page.evaluate(() => { const a = Store.state.account; return { name: a.name, credits: a.credits, consent: a.consentAt }; })));

  step('4 post without consent -> error, then with consent, public');
  await page.click('#post');
  await page.waitForTimeout(500);
  console.log(' error:', await page.textContent('#postErr'));
  await page.check('#cConsent');
  await page.check('#siteBox input[value=public]');
  await page.screenshot({ path: SHOTS + '/4-share-consent.png' });
  await page.click('#post');
  await page.waitForFunction(() => Store.state.dreams.length === 1, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const mine = await page.evaluate(() => Store.state.dreams[0]);
  console.log(' saved dream:', JSON.stringify({ id: mine.id, isPublic: mine.isPublic, author: mine.author, city: mine.city, age: mine.age }));
  console.log(' view:', await page.evaluate(() => document.querySelector('.view.on').id));
  await page.screenshot({ path: SHOTS + '/5-after-post.png' });

  step('5 Me tab');
  await page.click('.tabs button[data-v=me]');
  await page.waitForTimeout(300);
  console.log(' me:', (await page.textContent('#v-me')).replace(/\s+/g, ' ').slice(0, 300));
  await page.selectOption('#pBirth', '1994');
  await page.waitForTimeout(1200);
  console.log(' saved msg:', await page.textContent('#pSaved'), '| birthYear', await page.evaluate(() => Store.state.account.birthYear));
  await page.screenshot({ path: SHOTS + '/6-me.png' });

  step('6 second visitor (signed out) sees the public dream');
  const [ctx2, p2] = await mk();
  await p2.goto(B + '/');
  await p2.waitForFunction(() => window.Store && Store.state.mode === 'site', null, { timeout: 30000 });
  await p2.waitForTimeout(800);
  console.log(' visitor sees:', await p2.evaluate(id => Store.state.dreams.map(d => d.id).includes(id), mine.id));

  step('7 owner makes it private -> visitor no longer sees it after reload');
  await page.evaluate(id => { const el = document.querySelector('[data-open="' + id + '"]'); if (el) el.click(); }, mine.id);
  await page.waitForSelector('#visBtn', { timeout: 5000 });
  console.log(' owner controls:', (await page.textContent('#visBtn')), '|', await page.textContent('#v-dream .row .meta'));
  await page.click('#visBtn');
  await page.waitForFunction(() => Store.state.dreams[0] && Store.state.dreams[0].isPublic === false, null, { timeout: 10000 });
  await p2.reload(); await p2.waitForFunction(() => window.Store && Store.likeTotal && /looking around/.test(document.querySelector('#status').textContent), null, { timeout: 30000 });
  console.log(' visitor sees after private:', await p2.evaluate(id => Store.state.dreams.map(d => d.id).includes(id), mine.id));

  step('8 setup page seeds samples');
  await page.goto(B + '/setup');
  await page.screenshot({ path: SHOTS + '/7-setup-before.png', fullPage: true });
  const seedBtn = await page.$('button:has-text("Load the 1,000 sample dreams")');
  if (seedBtn) { await seedBtn.click(); await page.waitForSelector('.msg', { timeout: 60000 }); console.log(' seed:', await page.textContent('.msg')); }
  await page.reload();
  console.log(' checks:', (await page.$$eval('.checks li', ls => ls.map(l => l.className + ':' + l.querySelector('b').textContent))).join(' | '));
  await page.screenshot({ path: SHOTS + '/8-setup-after.png', fullPage: true });

  step('9 like a sample dream, count goes up for the visitor too');
  await page.goto(B + '/');
  await page.waitForFunction(() => window.Store && Store.state.mode === 'site' && Store.state.account, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { document.querySelector('[data-open="m0001"]') ? document.querySelector('[data-open="m0001"]').click() : null; });
  let opened = await page.$('#like');
  if (!opened) { await page.evaluate(() => { const b = document.createElement('div'); b.dataset.open = 'm0001'; document.body.appendChild(b); b.click(); }); }
  await page.waitForSelector('#like', { timeout: 5000 });
  const before = await page.textContent('#like span');
  await page.click('#like');
  await page.waitForFunction(b => document.querySelector('#like span') && document.querySelector('#like span').textContent !== b, before, { timeout: 10000 });
  console.log(' like count:', before, '->', await page.textContent('#like span'), 'pressed', await page.getAttribute('#like', 'aria-pressed'));
  await p2.reload(); await p2.waitForFunction(() => window.Store && Store.likeTotal && /looking around/.test(document.querySelector('#status').textContent), null, { timeout: 30000 });
  console.log(' visitor total for m0001:', await p2.evaluate(() => Store.likeTotal({ id: 'm0001', mock: true, likes: 51 })));

  step('10 comment and message rules');
  await page.fill('#cmTxt', 'I dream of this every winter.');
  await page.click('#cmGo');
  await page.waitForFunction(() => Store.state.comments.length > 0, null, { timeout: 10000 });
  console.log(' comments:', await page.evaluate(() => Store.state.comments.map(c => c.author + ': ' + c.text)));
  console.log(' message button on sample dream:', !!(await page.$('#msgBtn')));
  await page.screenshot({ path: SHOTS + '/9-sample-dream.png' });

  step('11 visitor sees a sign-in button instead of the comment box');
  await p2.reload(); await p2.waitForFunction(() => window.Store && Store.likeTotal && /looking around/.test(document.querySelector('#status').textContent), null, { timeout: 30000 });
  await p2.evaluate(() => { const b = document.createElement('div'); b.dataset.open = 'm0001'; document.body.appendChild(b); b.click(); });
  await p2.waitForSelector('#like');
  console.log(' visitor comment area:', await p2.$eval('#v-dream', el => !!el.querySelector('[data-login]') && !el.querySelector('#cmTxt')));
  console.log(' visitor sees comment:', await p2.evaluate(() => Store.state.comments.map(c => c.text)));

  step('12 sign out');
  await page.click('.tabs button[data-v=me]');
  await Promise.all([page.waitForURL(B + '/'), page.click('form[action="/auth/signout"] button')]);
  await page.waitForFunction(() => window.Store && Store.state.mode === 'site', null, { timeout: 30000 });
  console.log(' after sign out account:', await page.evaluate(() => Store.state.account), 'status:', (await page.textContent('#status')).trim().slice(0, 60));

  step('13 other game pages');
  for (const path of ['/walk', '/cliff', '/street']) {
    const [c3, p3] = await mk();
    await p3.goto(B + path);
    await p3.waitForTimeout(6000);
    const canvas = await p3.$('canvas');
    console.log(' ', path, 'canvas:', !!canvas, 'title:', await p3.title());
    await p3.screenshot({ path: SHOTS + '/page' + path.replace('/', '-') + '.png' });
    await c3.close();
  }
  console.log('ERRORS', errors.length ? '\n' + errors.join('\n') : 'none');
  await browser.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
