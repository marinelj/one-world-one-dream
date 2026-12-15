// Browser test of dream films against a local Supabase (tests/local-supabase/start.sh) and the fake film worker:
// films closed -> owner opens them -> "Make my dream film" -> in line -> the worker (--fake, no AI) makes it -> it plays.
// Needs the site running (npm run build && npm start) with the local keys in .env.local, plus python3 and ffmpeg.
//   set -a; source /tmp/onedream-local.env; set +a; BASE=http://localhost:3000 node tests/e2e-films.cjs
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
const settings = v => admin.from('film_settings').update(v).eq('id', true);
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'films-e2e-'));
const worker = (...a) => execFileSync('python3', [path.resolve(__dirname, '../../dreamclip/worker/worker.py'), '--fake', '--once', '--work', WORK, '--daily-cap-cny', '1000', ...a],
  { env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, encoding: 'utf8', timeout: 120000 });
const step = s => console.log('STEP', s);

(async () => {
  await settings({ films_open: false, per_user_daily_limit: 2, daily_limit: 10 });
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/realtime|websocket/i.test(m.text())) errors.push('console ' + m.text()); });
  page.on('dialog', d => { console.log(' dialog:', d.message().replace(/\n/g, ' / ')); d.accept(); });

  step('1 sign up and post a private dream');
  await page.goto(B + '/login?next=/');
  const email = 'films-e2e-' + Date.now() + '@example.com';
  await page.click('button[role=tab]:has-text("Create account")');
  await page.fill('#email', email);
  await page.fill('#password', 'dreamer-pass-1');
  await Promise.all([page.waitForURL(B + '/'), page.click('button[type=submit]')]);
  await page.waitForFunction(() => window.Store && Store.state.account, null, { timeout: 30000 });
  await page.click('.tabs button[data-v=share]');
  await page.fill('#cText', 'A faceless man chased me through a misty forest. Then I found I could fly over the roofs of the town.');
  await page.check('#cConsent');
  await page.click('#post');
  await page.waitForFunction(() => Store.state.dreams.length === 1, null, { timeout: 20000 });
  await page.waitForSelector('#v-same.on', { timeout: 20000 }); // after posting, the site shows who dreamt the same
  const id = await page.evaluate(() => Store.state.dreams[0].id);
  await page.evaluate(i => { const b = document.createElement('div'); b.dataset.open = i; document.body.appendChild(b); b.click(); }, id);
  await page.waitForSelector('#filmBox', { timeout: 10000 });
  const closed = await page.textContent('#filmBox');
  console.log(' closed:', closed.replace(/\s+/g, ' ').trim());
  assert.match(closed, /Soon you can turn this dream into a 20-second film/);

  step('2 the owner opens films; the dreamer sees the button');
  await settings({ films_open: true });
  await page.reload();
  await page.waitForFunction(() => window.Store && Store.state.account && Store.state.filmSettings && Store.state.filmSettings.open, null, { timeout: 30000 });
  await page.evaluate(i => { const b = document.createElement('div'); b.dataset.open = i; document.body.appendChild(b); b.click(); }, id);
  await page.waitForSelector('#filmGo', { timeout: 10000 });
  console.log(' offer:', (await page.textContent('#filmBox')).replace(/\s+/g, ' ').trim());
  assert.match(await page.textContent('#filmBox'), /uses 1 dream video \(you have 1\)/);
  await page.waitForSelector('#filmStyle', { timeout: 10000 });
  const styles = await page.$$eval('#filmStyle option', o => o.map(x => x.value));
  const people = await page.$$eval('#filmPeople option', o => o.map(x => x.value));
  console.log(' styles:', styles.join(', '), '| people:', people.join(', '));
  assert.equal(styles[0], 'auto');
  assert.equal(await page.$eval('#filmStyle', s => s.value), 'auto', 'auto is picked at first');
  await page.selectOption('#filmStyle', 'painted_fantasy');
  await page.selectOption('#filmPeople', 'east_asia');
  assert.match(await page.textContent('#filmStyleHint'), /hand-painted world/);
  // The other choices start from the dream (its region, tone and language) and can be changed.
  const start = await page.evaluate(() => ['#filmPlace', '#filmTone', '#filmVoice'].map(s => document.querySelector(s).value));
  console.log(' choices start from the dream:', start.join(', '));
  assert.ok(start.every(v => v && v !== 'auto'), 'place, tone and language are filled in from the dream');
  await page.selectOption('#filmTone', 'eerie');
  await page.selectOption('#filmVoice', 'zh');
  await page.check('#filmRecur');
  await page.click('#filmChoices details summary');
  await page.selectOption('#filmAge', '45_54');
  assert.match(await page.textContent('#filmToneHint'), /nightmare/i);
  await page.$eval('#filmBox', el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + '/films-1-offer.png' });

  step('2b a re-render keeps the choices');
  await page.evaluate(i => { const b = document.createElement('div'); b.dataset.open = i; document.body.appendChild(b); b.click(); }, id);
  await page.waitForSelector('#filmStyle');
  assert.deepEqual(await page.evaluate(() => [document.querySelector('#filmStyle').value, document.querySelector('#filmPeople').value]), ['painted_fantasy', 'east_asia']);
  assert.deepEqual(await page.evaluate(() => [document.querySelector('#filmTone').value, document.querySelector('#filmVoice').value, document.querySelector('#filmRecur').checked]), ['eerie', 'zh', true]);

  step('2c the choices are saved quietly: another visit (no device memory) starts from them');
  const openDream = async i => {
    await page.evaluate(x => { const b = document.createElement('div'); b.dataset.open = x; document.body.appendChild(b); b.click(); }, i);
    await page.waitForSelector('#filmStyle', { timeout: 10000 });
  };
  const cardNow = () => page.evaluate(() => ['#filmStyle', '#filmPeople', '#filmPlace', '#filmTone', '#filmVoice', '#filmAge']
    .map(s => document.querySelector(s).value).concat([document.querySelector('#filmRecur').checked]));
  const want = { style: 'painted_fantasy', people: 'east_asia', tone: 'eerie', voice: 'zh', recurring: 'recurring', age: '45_54' };
  let saved = null;
  for (let i = 0; i < 40 && !saved; i++) {
    const r = await admin.from('film_picks').select('picks').eq('dream_id', id).maybeSingle();
    if (r.data && Object.entries(want).every(([k, v]) => r.data.picks[k] === v)) saved = r.data.picks;
    else await page.waitForTimeout(250);
  }
  console.log(' saved quietly:', JSON.stringify(saved));
  assert.ok(saved, 'each change reached film_picks');
  assert.equal(await page.$('#filmErr:not(:empty)'), null, 'no message about saving');
  await page.evaluate(() => localStorage.removeItem('owod.filmPick'));
  await page.reload();
  await page.waitForFunction(() => window.Store && Store.state.account && Store.state.filmSettings && Store.state.filmSettings.open, null, { timeout: 30000 });
  await openDream(id);
  const back = await cardNow();
  console.log(' after reload:', back.join(', '));
  assert.deepEqual(back, ['painted_fantasy', 'east_asia', start[0], 'eerie', 'zh', '45_54', true]);

  step('2d a new dream: choices about the dreamer carry over, choices about the dream start from the dream');
  await page.click('.tabs button[data-v=share]');
  await page.fill('#cText', 'We had a happy picnic on a sunny beach with my family, laughing and swimming in warm water.');
  if (await page.$('#cConsent:not(:checked)')) await page.check('#cConsent');
  await page.click('#post');
  await page.waitForFunction(() => Store.state.dreams.length === 2, null, { timeout: 20000 });
  await page.waitForSelector('#v-same.on', { timeout: 20000 });
  const id2 = await page.evaluate(i => Store.state.dreams.find(d => d.id !== i).id, id);
  await openDream(id2);
  const fresh = await cardNow();
  console.log(' new dream starts with:', fresh.join(', '));
  assert.deepEqual(fresh.slice(0, 2), ['painted_fantasy', 'east_asia'], 'style and faces carry over');
  assert.equal(fresh[5], '45_54', 'your age carries over');
  assert.notEqual(fresh[3], 'eerie', 'light and mood come from this dream');
  assert.notEqual(fresh[4], 'zh', 'the voices come from this dream');
  assert.equal(fresh[6], false, 'not recurring: this dream was dreamt once');
  await openDream(id);

  step('3 make the film: 1 credit spent, in line, with the choices');
  const dialogs = [];
  page.on('dialog', d => dialogs.push(d.message()));
  await page.click('#filmGo');
  await page.waitForFunction(() => /being made/.test((document.querySelector('#filmBox') || {}).textContent || ''), null, { timeout: 10000 });
  console.log(' waiting:', (await page.textContent('#filmBox')).replace(/\s+/g, ' ').trim());
  assert.equal(await page.evaluate(() => Store.state.account.credits), 0);
  assert.match(dialogs[0] || '', /Style: Painted fantasy adventure\. Faces and people: East Asia\./);
  assert.match(await page.textContent('#filmBox'), /Painted fantasy adventure/);
  const row = await admin.from('dream_films').select('id,style').eq('dream_id', id).single();
  const job = await admin.from('film_jobs').select('people,choices').eq('film_id', row.data.id).single();
  console.log(' saved:', row.data.style, job.data.people, JSON.stringify(job.data.choices));
  assert.equal(row.data.style, 'painted_fantasy');
  assert.equal(job.data.people, 'east_asia');
  assert.deepEqual(job.data.choices, { place: start[0], tone: 'eerie', voice: 'zh', recurring: 'recurring', age: '45_54' }, 'the choices, without the auto ones');
  const all = await admin.from('film_picks').select('picks').eq('dream_id', id).single();
  console.log(' remembered with the film:', JSON.stringify(all.data.picks));
  assert.equal(Object.keys(all.data.picks).length, 9, 'the whole set is remembered when the film is made');
  assert.match(dialogs[0] || '', /Also: [^\n]*Eerie, 中文 \(Chinese\), [^\n]*45/);
  await page.screenshot({ path: SHOTS + '/films-2-in-line.png' });

  step('4 the worker makes it (fake, no AI); the page shows it without a reload');
  const out = worker();
  console.log(' worker:', out.trim().split('\n').slice(-2).join(' | '));
  assert.match(out, /style painted_fantasy, people east_asia/);
  const told = fs.readFileSync(path.join(WORK, row.data.id, 'director-message.txt'), 'utf8');
  assert.match(told, /Film style: Painted fantasy adventure: /);
  assert.match(told, /People in the film look like East Asian people/);
  assert.match(out, /choices age,place,recurring,tone,voice/);
  assert.match(told, /\n- Light and mood: Nightmare: [^\n]*\n- Voices: Every voice in the film is in Chinese/);
  await page.waitForSelector('#filmVid', { timeout: 40000 });
  await page.waitForFunction(() => { const v = document.querySelector('#filmVid'); return v && v.readyState >= 1 && v.duration > 0; }, null, { timeout: 20000 });
  const dur = await page.$eval('#filmVid', v => Math.round(v.duration));
  console.log(' video duration:', dur, 's; card:', (await page.textContent('#filmBox')).replace(/\s+/g, ' ').trim());
  assert.ok(dur >= 19 && dur <= 21);
  assert.match(await page.textContent('#filmBox'), /Painted fantasy adventure · 20 s/);
  await page.$eval('#filmBox', el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(800);
  await page.screenshot({ path: SHOTS + '/films-3-done.png' });

  step('5 a re-render keeps the playing video');
  await page.$eval('#filmVid', v => { v.muted = true; return v.play(); });
  await page.waitForTimeout(500);
  const t0 = await page.$eval('#filmVid', v => v.currentTime);
  await page.evaluate(() => Store.state.account && window.Store && document.querySelector('#like').click());
  await page.waitForTimeout(1500);
  const t1 = await page.$eval('#filmVid', v => ({ t: v.currentTime, paused: v.paused }));
  console.log(' playing across re-render:', t0.toFixed(1), '->', t1.t.toFixed(1), 'paused', t1.paused);
  assert.ok(t1.t > t0 && !t1.paused);

  step('6 Me tab and the list show it');
  await page.click('.tabs button[data-v=me]');
  await page.waitForTimeout(300);
  const me = (await page.textContent('#v-me')).replace(/\s+/g, ' ');
  console.log(' me:', me.match(/Dream videos left: \d+[^.]*\./)[0]);
  assert.match(me, /Dream videos left: 0/);
  assert.match(me, /▶ film/);

  step('7 a signed-out visitor cannot see the private film');
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await p2.goto(B + '/');
  await p2.waitForFunction(() => window.Store && Store.state.mode === 'site' && Store.state.filmSettings, null, { timeout: 30000 });
  assert.equal(await p2.evaluate(i => Store.state.films.some(f => f.dreamId === i), id), false);

  await settings({ films_open: false });
  fs.rmSync(WORK, { recursive: true, force: true });
  console.log('ERRORS', errors.length ? '\n' + errors.join('\n') : 'none');
  assert.equal(errors.length, 0);
  await browser.close();
  console.log('PASS films e2e');
})().catch(async e => { console.error('FAILED', e); await settings({ films_open: false }); process.exit(1); });
