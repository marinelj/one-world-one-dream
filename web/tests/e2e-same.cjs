// Browser test of "Who has the same dream as you" (sorting + recommendations) against a local Supabase.
// It loads the sample dreams, makes 3 test dreamers who like the same dreams, then checks the list in the
// browser: the sort menu, the "dreamers like you" label, the nearest sort, and that opening a dream is noted.
// Needs the local Supabase (tests/local-supabase/start.sh) and the site: npm run build && npm start.
//   source /tmp/onedream-local.env && BASE=http://localhost:3000 node tests/e2e-same.cjs
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SHOTS = process.env.SHOTS || '/tmp/onedream-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const URL_ = process.env.SUPABASE_URL, PUB = process.env.SUPABASE_PUBLISHABLE_KEY, SECRET = process.env.SUPABASE_SECRET_KEY;
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL_ || '')) throw new Error('Local Supabase only.');
const repo = path.resolve(__dirname, '../..');
const ctx = vm.createContext({ console }); ctx.window = ctx;
for (const f of ['js/kb.js', 'js/match.js', 'js/recs.js']) vm.runInContext(fs.readFileSync(path.join(repo, f), 'utf8'), ctx);
const samples = JSON.parse(fs.readFileSync(path.join(repo, 'data/dreams.json'), 'utf8'));
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SECRET, opts);
const fail = m => { console.error('FAIL', m); process.exitCode = 1; };
const ok = (c, m) => { if (c) console.log(' ok', m); else fail(m); };

(async () => {
  const B = process.env.BASE || 'http://localhost:3000';
  const stamp = Date.now().toString(36);

  // 1. Sample dreams in the database (as /setup does), and the dream we ask about.
  const rows = samples.map(s => ({ id: s.id, user_id: null, author_name: s.author, is_sample: true, is_public: true, text: s.text, lang: s.lang, tone: s.tone, city: s.city, country: s.country, region: s.region, lat: s.lat, lon: s.lon, color: s.color, symbols: s.symbols, figures: s.figures, objects: s.objects, feelings: s.feelings, weather: s.weather, signals: s.signals, times_dreamt: s.count, age_range: s.age || null, gender: s.gender || null, occupation: s.job || null, phrase: s.p, base_likes: s.likes, created_at: s.ts }));
  for (let i = 0; i < rows.length; i += 250) { const r = await admin.from('dreams').upsert(rows.slice(i, i + 250), { onConflict: 'id', ignoreDuplicates: true }); if (r.error) throw r.error; }
  const q = samples.find(d => d.id === 'm0029');
  // A dream only a little alike (not in the list on looks alone), which 3 dreamers like together with q.
  const lift = samples.find(d => d !== q && ctx.Match.similarity(q, d) >= 0.12 && ctx.Match.similarity(q, d) < 0.2);
  console.log('ask about', q.id, q.symbols, '| lift', lift.id, lift.symbols, ctx.Match.similarity(q, lift).toFixed(2));

  // 2. Three test dreamers like q and the little-alike dream.
  const made = [];
  for (const t of ['b', 'c', 'd']) {
    const email = `same-${t}-${stamp}@example.com`, password = 'dream-pass-' + stamp;
    const u = await admin.auth.admin.createUser({ email, password, email_confirm: true }); if (u.error) throw u.error;
    const c = createClient(URL_, PUB, opts); await c.auth.signInWithPassword({ email, password });
    for (const id of [q.id, lift.id]) { const r = await c.from('likes').insert({ dream_id: id }); if (r.error) throw r.error; }
    made.push({ id: u.data.user.id, email, password });
  }

  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  const c1 = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  const page = await c1.newPage();
  page.on('pageerror', e => errors.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/realtime|websocket/i.test(m.text())) errors.push('console ' + m.text()); });
  const openDream = id => page.evaluate(i => { const a = document.createElement('a'); a.dataset.open = i; document.body.append(a); a.click(); a.remove(); }, id);

  console.log('STEP 1 signed out: same dream list with sorting');
  await page.goto(B + '/');
  await page.waitForFunction(() => window.Store && Store.state.mode === 'site' && window.Recs, null, { timeout: 30000 });
  await openDream(q.id);
  await page.click('#sameBtn');
  await page.waitForSelector('#sameSort');
  const options = await page.$$eval('#sameSort option', o => o.map(x => x.textContent));
  ok(options.join('|') === 'Best match|Most alike|Newest|Most liked|Nearest|Dreamt most often', 'sort menu: ' + options.join(', '));
  await page.waitForFunction(id => document.querySelector(`#sameList [data-open="${id}"]`), lift.id, { timeout: 10000 }).catch(() => {});
  const liftRow = await page.$(`#sameList [data-open="${lift.id}"]`);
  ok(liftRow, 'the dream 3 dreamers liked joins the list');
  ok(liftRow && /3 dreamers like you/.test(await liftRow.textContent()), 'it says "3 dreamers like you"');
  const tip = await page.getAttribute('#sameSort', 'title');
  console.log(' tooltip:', tip, '| count:', await page.textContent('#sameCount'));
  ok(/backed by what other dreamers did/.test(tip), 'the tooltip says some are backed by people');
  const box = await page.locator('#sameSort').boundingBox();
  ok(box && box.height <= 30, 'the sort control is small (' + (box && Math.round(box.height)) + ' px high)');
  const firstIds = await page.$$eval('#sameList [data-open]', e => e.slice(0, 5).map(x => x.dataset.open));
  console.log(' best match top 5:', firstIds.join(', '));
  await page.screenshot({ path: SHOTS + '/same-1-best.png' });
  await page.locator('#sameSort').scrollIntoViewIfNeeded();
  await page.screenshot({ path: SHOTS + '/same-2-best-list.png' });

  console.log('STEP 2 nearest to this dream');
  await page.selectOption('#sameSort', 'near');
  const kms = await page.$$eval('#sameList .meta:first-child', e => e.map(x => (x.textContent.match(/([\d,]+) km away|same place/) || [''])[0]));
  const nums = kms.map(k => (k === 'same place' ? 0 : +k.replace(/[^\d]/g, '')));
  ok(nums.length > 5 && nums.every((n, i) => i === 0 || n >= nums[i - 1]), 'distances go up: ' + kms.slice(0, 5).join(', '));
  await page.screenshot({ path: SHOTS + '/same-3-near.png' });

  console.log('STEP 3 the choice is remembered, and other sorts work');
  for (const by of ['new', 'liked', 'often', 'alike']) {
    await page.selectOption('#sameSort', by);
    ok((await page.$$('#sameList [data-open]')).length > 5, by + ' lists dreams');
  }
  await page.reload();
  await page.waitForFunction(() => window.Store && Store.state.mode === 'site', null, { timeout: 30000 });
  await openDream(q.id); await page.click('#sameBtn');
  ok(await page.inputValue('#sameSort') === 'alike', 'the last sort is kept on this device');

  console.log('STEP 4 signed in: opening a dream is noted for recommendations');
  const u = made[0];
  await page.goto(B + '/login');
  await page.fill('#email', u.email); await page.fill('#password', u.password);
  await Promise.all([page.waitForURL(B + '/'), page.click('button[type=submit]')]);
  await page.waitForFunction(() => window.Store && Store.state.account, null, { timeout: 30000 });
  const target = samples.find(d => d.id === 'm0100');
  await openDream(target.id);
  await page.waitForTimeout(1500);
  const v = await admin.from('dream_views').select('dream_id,views').eq('user_id', u.id);
  ok(v.data && v.data.some(r => r.dream_id === target.id), 'dream_views has the opened dream');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  for (const m of made) await admin.auth.admin.deleteUser(m.id);
  console.log(process.exitCode ? 'SOME CHECKS FAILED' : 'ALL CHECKS PASSED');
})().catch(e => { console.error(e); process.exit(1); });
