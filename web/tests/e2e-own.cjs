// Browser test of the owner's start button while films are closed for everybody else (20261223150000_own_films.sql):
// answers -> "Start" -> storyboard with the price of the pictures -> pictures with the price of the video -> film.
// The film worker runs with --fake (no AI). Needs the same as e2e-films.cjs, but no pretend Qwen.
//   set -a; source /tmp/onedream-local.env; set +a; BASE=http://localhost:3000 node tests/e2e-own.cjs
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const { execFileSync } = require('child_process');
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const B = process.env.BASE || 'http://localhost:3000';
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(SUPABASE_URL || '')) throw new Error('Local Supabase only (source /tmp/onedream-local.env).');
const SHOTS = process.env.SHOTS || '/tmp/onedream-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'own-e2e-'));
const step = s => console.log('STEP', s);

(async () => {
  await admin.from('film_settings').update({ films_open: false, per_user_daily_limit: 2, daily_limit: 10 }).eq('id', true);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--disable-smooth-scrolling'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
  ctx.setDefaultTimeout(60000);
  await ctx.addInitScript(() => { const o = window.requestAnimationFrame; window.requestAnimationFrame = cb => setTimeout(() => o(cb), 80); });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push('pageerror ' + e.message));
  page.on('dialog', d => { errors.push('dialog ' + d.message()); d.accept(); });
  const shot = async n => { await page.$eval('#filmBox', el => el.scrollIntoView({ block: 'start' })); await page.waitForTimeout(300); await (await page.$('#filmBox')).screenshot({ path: SHOTS + '/' + n, animations: 'disabled', timeout: 8000 }).catch(() => {}); };
  const card = () => page.$eval('#filmBox', el => el.innerText.replace(/\s+/g, ' ').trim());

  step('1 sign up and post a dream; without being the owner there is no start button');
  await page.goto(B + '/login?next=/');
  const email = 'own-e2e-' + Date.now() + '@example.com';
  await page.click('button[role=tab]:has-text("Create account")');
  await page.fill('#email', email);
  await page.fill('#password', 'dreamer-pass-1');
  await Promise.all([page.waitForURL(B + '/'), page.click('button[type=submit]')]);
  await page.waitForFunction(() => window.Store && Store.state.account && document.querySelector('#cColor button'), null, { timeout: 30000 });
  await page.click('.tabs button[data-v=share]');
  await page.fill('#cText', 'I hid in a tall tree while an army marched below. The tree bent slowly and put me down on the ground.');
  await page.check('#cConsent');
  await page.click('#post');
  await page.waitForSelector('#v-dream.on #filmBox', { timeout: 45000 });
  const { id, uid } = await page.evaluate(() => ({ id: Store.state.dreams[0].id, uid: Store.state.uid }));
  assert.match(await card(), /Soon you can turn this dream/);
  assert.equal(await page.$('#filmGo'), null);
  const asked = [1, 2, 3].map((n, i) => ({ id: ['askone', 'asktwo', 'askthree'][i], q: 'Question number ' + n + ', please?' }));
  assert.equal((await admin.from('film_picks').upsert({ user_id: uid, dream_id: id, asked, answers: [] })).error, null);
  const open = async () => {
    await page.reload();
    await page.waitForFunction(i => window.Store && Store.state.account && Store.state.filmSettings && Store.state.dreams.some(d => d.id === i) && document.querySelector('#cColor button'), id, { timeout: 30000 });
    await page.evaluate(i => { const b = document.createElement('div'); b.dataset.open = i; document.body.appendChild(b); b.click(); }, id);
    await page.waitForSelector('#askState', { timeout: 45000 });
  };
  await open();
  assert.match(await page.textContent('#askState'), /That was the last question\.[^]*nothing more to do now/, 'a visitor learns what comes next');

  // The lists say which step waits. Then the dream is opened again.
  const waits = async label => {
    await page.click('.tabs button[data-v=me]');
    await page.waitForFunction(t => document.querySelector('#v-me').innerText.includes(t), '✦ ' + label, { timeout: 20000 });
    assert.doesNotMatch(await page.$eval('#v-me', el => el.innerText), /key stills/);
    await page.evaluate(i => document.querySelector('#v-me [data-open="' + i + '"]').click(), id);
    await page.waitForSelector('#filmConfirm');
  };

  step('2 the owner sees the 3 steps, all film options and the start button');
  assert.equal((await admin.from('film_question_dreamers').insert({ user_id: uid })).error, null);
  await open();
  await page.waitForSelector('#filmGo');
  await page.waitForSelector('#filmPlace');
  assert.match(await page.textContent('#askState'), /That was the last question\.[^]*press the button at the end/);
  await page.fill('#ask_askone', '*I felt* **nothing** in my hands.');
  await page.selectOption('#filmStyle', 'watercolor_anime');
  await page.selectOption('#filmPeople', 'japan');
  await page.selectOption('#filmPlace', 'japan');
  await page.selectOption('#filmVoice', 'ja');
  await shot('own-1-start.png');
  await page.click('#filmGo');
  await page.waitForFunction(() => /The storyboard takes about 4 minutes/.test(document.querySelector('#filmBox').innerText), null, { timeout: 20000 });
  const job = async () => (await admin.from('film_jobs').select('phase,people,choices,film_id').eq('film_id', (await admin.from('dream_films').select('id').eq('dream_id', id).single()).data.id).single()).data;
  const j = await job();
  assert.deepEqual([j.phase, j.people, j.choices.place, j.choices.voice], ['storyboard', 'japan', 'japan', 'ja']);
  assert.equal((await admin.from('film_picks').select('answers').eq('dream_id', id).single()).data.answers[0].a, 'I felt nothing in my hands.', 'pasted stars are not saved');
  const worker = () => execFileSync('python3', [path.resolve(__dirname, '../../dreamclip/worker/worker.py'), '--fake', '--once', '--work', WORK, '--daily-cap-cny', '1000', '--only-dreamer', uid],
    { env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, encoding: 'utf8', timeout: 120000 });

  step('3 the storyboard, with the price of the pictures on the button');
  worker();
  await page.waitForFunction(() => /Your storyboard is ready/.test(document.querySelector('#filmBox').innerText), null, { timeout: 40000 });
  await page.waitForFunction(() => /You feel: quiet dread/.test(document.querySelector('#filmBoard').innerText), null, { timeout: 20000 });
  console.log(' board:', await card());
  assert.equal(await page.textContent('#filmConfirm'), 'Draw the 5 pictures: about 2.48 CNY');
  assert.match(await card(), /Nothing is paid yet[^]*stops at 5\.20 CNY at the latest/);
  await shot('own-2-storyboard.png');
  await waits('Read your storyboard');
  await page.click('#filmConfirm');
  await page.waitForFunction(() => /in line to draw your 5 pictures/.test(document.querySelector('#filmBox').innerText), null, { timeout: 20000 });

  step('4 the pictures, with the price of the video');
  worker();
  await page.waitForFunction(() => /Check your 5 key stills/.test(document.querySelector('#filmBox').innerText), null, { timeout: 40000 });
  await page.waitForFunction(() => document.querySelectorAll('#filmStills img').length === 5, null, { timeout: 20000 });
  assert.match(await card(), /This costs about 6\.20 CNY\./);
  assert.doesNotMatch(await card(), /for free/, 'an owner pays for new pictures, so the card does not call them free');
  await shot('own-3-pictures.png');
  await waits('Check your pictures');
  await page.click('#filmConfirm');
  await page.waitForFunction(() => /in line to film/.test(document.querySelector('#filmBox').innerText), null, { timeout: 20000 });
  worker();
  await page.waitForSelector('#filmVid', { timeout: 40000 });

  await admin.auth.admin.deleteUser(uid);
  await admin.from('cost_ledger').delete().like('detail', '%(fake)');
  await browser.close();
  fs.rmSync(WORK, { recursive: true, force: true });
  console.log('ERRORS', errors.length ? errors : 'none');
  assert.deepEqual(errors, []);
  console.log('PASS own e2e');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
