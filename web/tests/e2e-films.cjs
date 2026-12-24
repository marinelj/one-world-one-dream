// Browser test of dream films against a local Supabase (tests/local-supabase/start.sh) and the fake film worker:
// films closed -> owner opens them -> "Make my dream film" -> in line -> the worker (--fake, no AI) makes it -> it plays.
// The film director's questions come from a pretend Qwen inside this test (port 54500), one at a time.
// Needs the site running (npm run build && npm start) with the local keys in .env.local plus QWEN_API_KEY=sk-test and
// QWEN_BASE_URL=http://127.0.0.1:54500/v1, and python3 and ffmpeg.
//   set -a; source /tmp/onedream-local.env; set +a; BASE=http://localhost:3000 node tests/e2e-films.cjs
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const { execFileSync } = require('child_process');
const assert = require('assert/strict');
const fs = require('fs');
const http = require('http');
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

// The pretend Qwen: remembers what it was told and answers with the next reply in line, after a short wait.
const qwen = { told: [], replies: [], wait: 600 };
const qwenServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; }).on('end', () => {
    const b = JSON.parse(body);
    qwen.told.push({ key: req.headers.authorization, url: req.url, model: b.model, text: b.messages[1].content });
    const q = qwen.replies.shift();
    setTimeout(() => {
      res.writeHead(q ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(q ? JSON.stringify({ choices: [{ message: { content: JSON.stringify(q) } }], usage: { prompt_tokens: 900, completion_tokens: 120 } }) : '{}');
    }, qwen.wait);
  });
});

(async () => {
  await new Promise((ok, no) => qwenServer.on('error', no).listen(54500, '127.0.0.1', ok));
  await settings({ films_open: false, per_user_daily_limit: 2, daily_limit: 10 });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--disable-smooth-scrolling'] });
  const errors = [];
  const mkCtx = async () => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
    c.setDefaultTimeout(60000);
    await c.addInitScript(() => {
      const origRAF = window.requestAnimationFrame;
      window.requestAnimationFrame = cb => setTimeout(() => origRAF(cb), 80);
    });
    return c;
  };
  const ctx = await mkCtx();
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
  await page.waitForFunction(() => window.Store && Store.state.account && document.querySelector('#cColor button'), null, { timeout: 30000 });
  await page.click('.tabs button[data-v=share]');
  await page.fill('#cText', 'A faceless man chased me through a misty forest. Then I found I could fly over the roofs of the town.');
  await page.check('#cConsent');
  await page.click('#post');
  await page.waitForFunction(() => Store.state.dreams.length === 1, null, { timeout: 45000 });
  await page.waitForSelector('#v-dream.on', { timeout: 45000 }); // after posting, the site opens the new dream and its film card
  const id = await page.evaluate(() => Store.state.dreams[0].id);
  await page.waitForSelector('#filmBox', { timeout: 45000 });
  const closed = await page.textContent('#filmBox');
  console.log(' closed:', closed.replace(/\s+/g, ' ').trim());
  assert.match(closed, /Soon you can turn this dream into a 20-second film/);

  step('1b nothing is sent before the tap; then the director reads the dream and asks its first question');
  await page.waitForSelector('#askNext', { timeout: 45000 });
  const labels = () => page.$$eval('#filmAsk label', l => l.map(x => x.textContent));
  const askShot = async n => { await page.$eval('#filmBox', el => el.scrollIntoView({ block: 'start' })); await page.waitForTimeout(300); await page.screenshot({ path: SHOTS + '/' + n, animations: 'disabled', timeout: 8000 }).catch(() => {}); };
  assert.deepEqual(await labels(), []);
  assert.equal(await page.textContent('#askNext'), 'Ask me the first question');
  assert.match(await page.textContent('#filmAsk'), /this dream goes to the AI film director[^.]*Qwen, by Alibaba Cloud/);
  assert.equal(qwen.told.length, 0, 'no dream leaves the site by itself');
  await askShot('films-0a-start.png');
  qwen.replies.push({ brief: 'My idea: the forest is the turn.', question: 'When you left the ground, what did the forest sound like?' });
  await page.$eval('#askNext', b => { b.click(); b.click(); });
  await page.waitForFunction(() => /reading your dream/.test(document.querySelector('#askState').textContent), null, { timeout: 5000 });
  await askShot('films-0b-reading.png');
  await page.waitForSelector('#ask_askone', { timeout: 20000 });
  assert.deepEqual(await labels(), ['Question 1 of 3When you left the ground, what did the forest sound like?']);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'ask_askone', 'ready to type');
  assert.deepEqual([qwen.told.length, qwen.told[0].model, qwen.told[0].key, qwen.told[0].url], [1, 'qwen4-max', 'Bearer sk-test', '/v1/chat/completions'], 'a double tap asks once');
  assert.match(qwen.told[0].text, /A faceless man chased me[^]*Write question 1 of 3/);
  assert.equal(await page.textContent('#askNext'), 'Ask me a different question');
  const askedNow = async () => (await admin.from('film_picks').select('asked').eq('dream_id', id).maybeSingle()).data.asked.map(x => x.id + ': ' + x.q);

  step('1b2 the question does not fit: a different one takes its place, and it is still question 1 of 3');
  qwen.replies.push({ brief: 'My idea: the roofs.', question: 'When you left the ground, what did you see?' });
  await page.$eval('#askNext', b => { b.click(); b.click(); });
  await page.waitForFunction(() => /a different question/.test(document.querySelector('#askState').textContent), null, { timeout: 5000 });
  await page.waitForFunction(() => /what did you see/.test(document.querySelector('#filmAsk').textContent), null, { timeout: 20000 });
  assert.deepEqual(await labels(), ['Question 1 of 3When you left the ground, what did you see?']);
  assert.deepEqual(await askedNow(), ['askone: When you left the ground, what did you see?'], 'the old question is gone from the database too');
  assert.equal(qwen.told.length, 2, 'a double tap asks once');
  assert.match(qwen.told[1].text, /did not want to answer this question: "When you left the ground, what did the forest sound like\?"[^]*Write question 1 of 3/);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'ask_askone', 'ready to type');
  // A late second tab still shows the old question: it can't take away the new one.
  const late = await page.evaluate(async i => (await fetch('/api/dreams/' + i + '/question', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ have: 0, instead: 'When you left the ground, what did the forest sound like?' }) })).json(), id);
  assert.deepEqual(late.asked.map(x => x.q), ['When you left the ground, what did you see?']);
  assert.equal(qwen.told.length, 2);
  await askShot('films-0c-different.png');
  const savedAnswers = async want => {
    for (let i = 0; i < 40; i++) {
      const r = await admin.from('film_picks').select('answers').eq('dream_id', id).maybeSingle();
      const got = ((r.data && r.data.answers) || []).map(x => x.id + ': ' + x.a).sort(); // `want` is in this order too
      if (JSON.stringify(got) === JSON.stringify(want)) return true;
      await page.waitForTimeout(250);
    }
    return false;
  };
  await page.keyboard.type('Flying over the roofs. ');
  assert.equal(await page.textContent('#askNext'), 'Next question');
  // Somebody else's news arrives while you type: the field, the cursor and the text must stay.
  await page.evaluate(() => { window.__field = document.querySelector('#ask_askone'); });
  await page.evaluate(() => document.querySelector('#like').onclick());
  await page.waitForFunction(() => Store.state.likes.length === 1, null, { timeout: 20000 });
  await page.keyboard.type('I felt free <b>at last</b>.');
  assert.equal(await page.evaluate(() => window.__field === document.activeElement && window.__field.isConnected && window.__field.value), 'Flying over the roofs. I felt free <b>at last</b>.');
  assert.ok(await savedAnswers(['askone: Flying over the roofs. I felt free <b>at last</b>.']), 'saved while typing');
  await page.waitForFunction(() => document.querySelector('#filmAskSaved').textContent === 'Saved.', null, { timeout: 10000 });

  step('1c question 2 is made from the answer typed a moment before the tap');
  await page.keyboard.type(' The wind was warm.');
  qwen.replies.push({ brief: 'The dreamer said: free at last, warm wind.', question: 'Where on your body did you feel that warm wind first?' });
  await page.click('#askNext');
  await page.waitForSelector('#ask_asktwo', { timeout: 20000 });
  assert.match(qwen.told[2].text, /Question 1: When you left the ground[^\n]*\nAnswer 1: "Flying over the roofs\. I felt free <b>at last<\/b>\. The wind was warm\."[^]*Your notes so far:\nMy idea: the roofs\.[^]*Write question 2 of 3/);
  await page.click('#v-dream h3'); // leave the field: the waiting news (the like) now shows, and the questions stay
  await page.waitForFunction(() => document.querySelector('#like').getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
  assert.equal((await labels()).length, 2);

  step('1d question 2 is sent back and Qwen does not answer: the site asks one of its own questions in its place');
  await page.click('#askNext'); // no reply in line: 503, twice
  await page.waitForSelector('#ask_odd', { timeout: 30000 });
  assert.equal(qwen.told.length, 5);
  assert.match(qwen.told[4].text, /did not want to answer this question: "Where on your body/);
  assert.equal(await page.$('#ask_asktwo'), null);
  assert.match((await labels())[1], /^Question 2 of 3What felt wrong or strange/);
  assert.match(await page.textContent('#hint_odd'), /^For example/);
  assert.deepEqual(await askedNow(), ['askone: When you left the ground, what did you see?']);

  step('1e one of the site\'s own questions can be sent back too; the director answers again');
  qwen.replies.push({ brief: 'The dreamer said: free at last.', question: 'When you flew over the roofs, what did you feel?' });
  await page.click('#askNext');
  await page.waitForSelector('#ask_asktwo', { timeout: 20000 });
  assert.equal(await page.$('#ask_odd'), null);
  assert.equal((await labels())[1], 'Question 2 of 3When you flew over the roofs, what did you feel?');
  await page.fill('#ask_asktwo', 'Free, and a little afraid.');
  await page.click('#askNext'); // 503, twice
  await page.waitForSelector('#ask_stranger', { timeout: 30000 });
  assert.equal((await labels())[2], 'Question 3 of 3Who was “the faceless man” to you?');
  assert.equal(await page.textContent('#askNext'), 'Ask me a different question', 'also the last one can be sent back');
  await page.fill('#ask_stranger', '他像我的老板。');
  assert.equal(await page.isVisible('#askNext'), false, 'three answers, then no more');
  await page.fill('#ask_askone', '');
  assert.equal(await page.isVisible('#askNext'), false, 'the next question grew out of this one, so it stays');
  await page.fill('#ask_askone', 'Flying over the roofs. I felt free <b>at last</b>. The wind was warm.');
  await page.fill('#ask_asktwo', '');
  assert.equal(await page.textContent('#askNext'), 'Ask me a different question', 'the director\'s last question, emptied again');
  assert.ok(await savedAnswers(['askone: Flying over the roofs. I felt free <b>at last</b>. The wind was warm.', 'stranger: 他像我的老板。']));
  const cut = await page.$$eval('#filmAsk textarea', l => l.filter(t => t.scrollHeight > t.clientHeight + 2).map(t => t.id));
  assert.deepEqual(cut, [], 'no text is cut off in the answer boxes');
  await page.$eval('#filmBox', el => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + '/films-0-questions.png', animations: 'disabled', timeout: 8000 }).catch(() => {});

  step('2 the owner opens films; the dreamer sees the button');
  await settings({ films_open: true });
  await page.reload();
  await page.waitForFunction(i => window.Store && Store.state.account && Store.state.filmSettings && Store.state.filmSettings.open && Store.state.dreams.some(d => d.id === i) && document.querySelector('#cColor button'), id, { timeout: 30000 });
  await page.evaluate(i => { const b = document.createElement('div'); b.dataset.open = i; document.body.appendChild(b); b.click(); }, id);
  await page.waitForSelector('#filmGo', { timeout: 45000 });
  console.log(' offer:', (await page.textContent('#filmBox')).replace(/\s+/g, ' ').trim());
  assert.match(await page.textContent('#filmBox'), /uses 1 dream video \(you have 1\)/i);
  await page.waitForSelector('#filmStyle', { timeout: 45000 });
  assert.equal(await page.$eval('#ask_askone', e => e.value), 'Flying over the roofs. I felt free <b>at last</b>. The wind was warm.', 'the answers are back on another visit');
  assert.equal(await page.$eval('#ask_asktwo', e => e.value), '', 'and so is the question that waits for an answer');
  assert.equal(await page.$eval('#ask_stranger', e => e.value), '他像我的老板。');
  const styles = await page.$$eval('#filmStyle option', o => o.map(x => x.value));
  const people = await page.$$eval('#filmPeople option', o => o.map(x => x.value));
  console.log(' styles:', styles.join(', '), '| people:', people.join(', '));
  assert.equal(styles[0], 'auto');
  assert.equal(await page.$eval('#filmStyle', s => s.value), 'auto', 'auto is picked at first');
  await page.selectOption('#filmStyle', 'painted_fantasy');
  await page.selectOption('#filmPeople', 'east_asia');
  assert.match(await page.textContent('#filmStyleHint'), /hand-painted world/);
  // The other choices start from the dream (its region and language) and can be changed.
  const start = await page.evaluate(() => ['#filmPlace', '#filmVoice'].map(s => document.querySelector(s).value));
  console.log(' choices start from the dream:', start.join(', '));
  assert.ok(start.every(v => v && v !== 'auto'), 'place and language are filled in from the dream');
  await page.selectOption('#filmVoice', 'zh');
  await page.click('#filmChoices details summary');
  await page.selectOption('#filmAge', '45_54');
  await page.$eval('#filmBox', el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  const snap = name => page.screenshot({ path: SHOTS + '/' + name, animations: 'disabled', timeout: 8000 }).catch(() => {});
  await snap('films-1-offer.png');

  step('2b a re-render keeps the choices');
  await page.evaluate(i => { const b = document.createElement('div'); b.dataset.open = i; document.body.appendChild(b); b.click(); }, id);
  await page.waitForSelector('#filmStyle');
  assert.deepEqual(await page.evaluate(() => [document.querySelector('#filmStyle').value, document.querySelector('#filmPeople').value]), ['painted_fantasy', 'east_asia']);
  assert.equal(await page.evaluate(() => document.querySelector('#filmVoice').value), 'zh');

  step('2c the choices are saved quietly: another visit (no device memory) starts from them');
  const openDream = async i => {
    await page.evaluate(x => { const b = document.createElement('div'); b.dataset.open = x; document.body.appendChild(b); b.click(); }, i);
    await page.waitForSelector('#filmStyle', { timeout: 45000 });
  };
  const cardNow = () => page.evaluate(() => ['#filmStyle', '#filmPeople', '#filmPlace', '#filmVoice', '#filmAge']
    .map(s => document.querySelector(s).value));
  const want = { style: 'painted_fantasy', people: 'east_asia', voice: 'zh', age: '45_54' };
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
  await page.waitForFunction(i => window.Store && Store.state.account && Store.state.filmSettings && Store.state.filmSettings.open && Store.state.dreams.some(d => d.id === i) && document.querySelector('#cColor button'), id, { timeout: 30000 });
  await openDream(id);
  const back = await cardNow();
  console.log(' after reload:', back.join(', '));
  assert.deepEqual(back, ['painted_fantasy', 'east_asia', start[0], 'zh', '45_54']);

  step('2d a new dream: choices about the dreamer carry over, choices about the dream start from the dream');
  await page.click('.tabs button[data-v=share]');
  await page.fill('#cText', 'We had a happy picnic on a sunny beach with my family, laughing and swimming in warm water.');
  if (await page.$('#cConsent:not(:checked)')) await page.check('#cConsent');
  await page.click('#post');
  await page.waitForFunction(() => Store.state.dreams.length === 2, null, { timeout: 45000 });
  await page.waitForSelector('#v-dream.on', { timeout: 45000 });
  const id2 = await page.evaluate(i => Store.state.dreams.find(d => d.id !== i).id, id);
  await openDream(id2);
  const fresh = await cardNow();
  console.log(' new dream starts with:', fresh.join(', '));
  assert.deepEqual(fresh.slice(0, 2), ['painted_fantasy', 'east_asia'], 'style and faces carry over');
  assert.equal(fresh[4], '45_54', 'your age carries over');
  assert.notEqual(fresh[3], 'zh', 'the voices come from this dream');
  await openDream(id);

  step('3 make the film: 1 credit spent, in line for Phase 1 (storyboard + 5 key stills)');
  const dialogs = [];
  page.on('dialog', d => dialogs.push(d.message()));
  await page.fill('#ask_asktwo', 'On my hands.'); // typed last, then straight to the button: it must not get lost
  await page.click('#filmGo');
  await page.waitForFunction(() => /being made/.test((document.querySelector('#filmBox') || {}).textContent || ''), null, { timeout: 45000 });
  console.log(' waiting:', (await page.textContent('#filmBox')).replace(/\s+/g, ' ').trim());
  assert.equal(await page.evaluate(() => Store.state.account.credits), 0);
  assert.match(dialogs[0] || '', /Style: 塞尔达\. Faces and people: East Asia\./);
  assert.match(await page.textContent('#filmBox'), /塞尔达/);
  const row = await admin.from('dream_films').select('id,style').eq('dream_id', id).single();
  const job = await admin.from('film_jobs').select('people,choices,phase').eq('film_id', row.data.id).single();
  console.log(' saved:', row.data.style, job.data.people, job.data.phase, JSON.stringify(job.data.choices));
  assert.equal(row.data.style, 'painted_fantasy');
  assert.equal(job.data.people, 'east_asia');
  assert.equal(job.data.phase, 'stills');
  assert.deepEqual(job.data.choices, { place: start[0], voice: 'zh', age: '45_54' }, 'the choices, without the auto ones');
  const all = await admin.from('film_picks').select('picks').eq('dream_id', id).single();
  console.log(' remembered with the film:', JSON.stringify(all.data.picks));
  assert.equal(Object.keys(all.data.picks).length, 7, 'the whole set is remembered when the film is made');
  assert.match(dialogs[0] || '', /Also: [^\n]*中文 \(Chinese\), [^\n]*45/);
  await snap('films-2-in-line.png');

  // The dreamer's own photo of the place (e2e-spot.cjs adds one by hand): the worker fetches it for the drawing.
  const uid = await page.evaluate(() => Store.state.uid);
  await page.evaluate(i => Store.saveSpot(i, { pano: null, heading: 0, pitch: 0, fov: 90, name: 'My old forest', look: '', shared: false, photo: new Blob([new Uint8Array(1234)], { type: 'image/jpeg' }) }), id);

  step('4a worker finishes Phase 1 (5 key stills); Gate 3 review card appears with 5 loaded stills & scene summaries');
  const out1 = worker();
  console.log(' worker phase 1:', out1.trim().split('\n').slice(-2).join(' | '));
  assert.match(out1, /phase stills \(redraw 0\)/);
  assert.match(out1, /style painted_fantasy, people east_asia/);
  assert.match(out1, /5 key stills ready for Gate 3 confirmation/);
  const told = fs.readFileSync(path.join(WORK, row.data.id, 'director-message.txt'), 'utf8');
  assert.match(told, /Film style: Stylised hand-painted 3D adventure look: /);
  assert.match(told, /They call it: "My old forest"\nWhat the dreamer's own photo of the place shows:\n- a test mark from a photo of 1234 bytes\n/);
  assert.equal(fs.existsSync(path.join(WORK, row.data.id, 'place-photo.jpg')), false, 'the film computer keeps no copy of the photo');
  assert.equal((await admin.storage.from('place-photos').list(uid)).data.length, 1);
  assert.match(told, /People in the film look like East Asian people/);
  assert.match(out1, /choices age,place,voice/);
  assert.match(told, /\n- Voices: Every voice in the film is in Chinese/);
  assert.match(told, /\n- askone: When you left the ground[^\n]*Answer: "Flying over the roofs\. I felt free <b>at last<\/b>\. The wind was warm\."/);
  assert.match(told, /\n- asktwo: [^\n]*Answer: "On my hands\."/);
  assert.match(told, /Your own notes from when you read the dream[^\n]*\n<<<\nThe dreamer said: free at last\.\n>>>/);
  assert.match(told, /\n- stranger: Who was “the faceless man” to you\? Answer: "他像我的老板。"/);

  await page.waitForSelector('#filmConfirm', { timeout: 30000 });
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('#filmStills img')];
    return imgs.length === 5 && imgs.every(img => img.complete && img.naturalWidth > 0);
  }, null, { timeout: 45000 });
  assert.equal(await page.$('#filmVid'), null, 'no video element before dreamer confirms stills');
  const reviewCard1 = (await page.textContent('#filmBox')).replace(/\s+/g, ' ').trim();
  console.log(' gate 3 review:', reviewCard1);
  assert.match(reviewCard1, /Check your 5 key stills before filming/);
  assert.match(reviewCard1, /Act 1 \(4 s\):.*Act 2 \(4 s\):.*Act 5 \(4 s\):/);
  assert.match(reviewCard1, /Redraw for free \(2 left\)/);
  assert.match(reviewCard1, /Your answers about the dream \(3 of 3\)/);
  await page.$eval('#filmBox', el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  await snap('films-2b-gate3-review.png');

  step('4b dreamer requests a free Gate 3 redraw with a correction note; worker redraws the stills');
  await page.click('#filmRedrawWrap > summary');
  await page.fill('#filmNote', 'Show misty pine trunks clearly in Act 1 and keep town roofs moonlit.');
  await page.click('#filmRedrawWrap details:has(#filmAsk) > summary');
  await page.fill('#ask_asktwo', '');
  await page.fill('#ask_askone', 'Free, but also a little lonely.');
  await page.$eval('#filmRedrawWrap', el => el.scrollIntoView({ block: 'start' }));
  await snap('films-2c-redraw-answers.png');
  await page.click('#filmRedraw');
  await page.waitForFunction(() => /being made/.test((document.querySelector('#filmBox') || {}).textContent || ''), null, { timeout: 45000 });
  assert.equal(await page.evaluate(() => Store.state.account.credits), 0, 'redraw costs 0 extra credits');

  const outRedraw = worker();
  console.log(' worker redraw 1:', outRedraw.trim().split('\n').slice(-2).join(' | '));
  assert.match(outRedraw, /phase stills \(redraw 1\)/);
  const toldRedraw = fs.readFileSync(path.join(WORK, row.data.id, 'director-message.txt'), 'utf8');
  assert.match(toldRedraw, /Answer: "Free, but also a little lonely\."/);
  assert.doesNotMatch(toldRedraw, /- asktwo: /, 'an emptied answer is gone');
  assert.doesNotMatch(toldRedraw, /warm wind/, 'and so are the notes made from the old answers');
  assert.match(toldRedraw, /Show misty pine trunks clearly in Act 1 and keep town roofs moonlit\./);

  await page.waitForSelector('#filmConfirm', { timeout: 30000 });
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('#filmStills img')];
    return imgs.length === 5 && imgs.every(img => img.complete && img.naturalWidth > 0);
  }, null, { timeout: 45000 });
  assert.match(await page.textContent('#filmBox'), /Redraw for free \(1 left\)/);

  step('4c dreamer clicks Confirm & make 20 s video; worker runs Phase 2 (clips + join) and video plays');
  await page.click('#filmConfirm');
  await page.waitForFunction(() => /Confirmed — in line to film/.test((document.querySelector('#filmBox') || {}).textContent || ''), null, { timeout: 45000 });
  assert.equal(await page.evaluate(() => Store.state.account.credits), 0, 'confirm costs 0 extra credits');

  const out2 = worker();
  console.log(' worker phase 2:', out2.trim().split('\n').slice(-2).join(' | '));
  assert.match(out2, /phase clips/);
  assert.match(out2, /done/);
  await page.waitForSelector('#filmVid', { timeout: 40000 });
  await page.waitForFunction(() => { const v = document.querySelector('#filmVid'); return v && v.readyState >= 1 && v.duration > 0; }, null, { timeout: 45000 });
  const dur = await page.$eval('#filmVid', v => Math.round(v.duration));
  console.log(' video duration:', dur, 's; card:', (await page.textContent('#filmBox')).replace(/\s+/g, ' ').trim());
  assert.ok(dur >= 19 && dur <= 21);
  assert.match(await page.textContent('#filmBox'), /塞尔达 · 20 s/);
  await page.$eval('#filmBox', el => el.scrollIntoView({ block: 'center' }));

  step('5 a re-render keeps the playing video');
  await page.$eval('#filmVid', v => { v.muted = true; return v.play(); });
  await page.waitForFunction(() => { const v = document.querySelector('#filmVid'); return v && !v.paused && v.currentTime > 0; }, null, { timeout: 20000 });
  const t0 = await page.$eval('#filmVid', v => v.currentTime);
  await page.evaluate(() => Store.state.account && window.Store && document.querySelector('#like').click());
  await page.waitForFunction(prev => { const v = document.querySelector('#filmVid'); return v && !v.paused && v.currentTime > prev; }, t0, { timeout: 20000 });
  const t1 = await page.$eval('#filmVid', v => ({ t: v.currentTime, paused: v.paused }));
  console.log(' playing across re-render:', t0.toFixed(2), '->', t1.t.toFixed(2), 'paused', t1.paused);
  assert.ok(t1.t > t0 && !t1.paused);

  step('6 Me tab and the list show it');
  await page.click('.tabs button[data-v=me]');
  await page.waitForTimeout(300);
  const me = (await page.textContent('#v-me')).replace(/\s+/g, ' ');
  console.log(' me:', me.match(/Dream videos left: \d+[^.]*\./)[0]);
  assert.match(me, /Dream videos left: 0/);
  assert.match(me, /▶ film/);

  step('7 a signed-out visitor cannot see the private film');
  await ctx.close();
  const ctx2 = await mkCtx();
  const p2 = await ctx2.newPage();
  await p2.goto(B + '/');
  await p2.waitForFunction(() => window.Store && Store.state.mode === 'site' && Store.state.filmSettings);
  assert.equal(await p2.evaluate(i => Store.state.films.some(f => f.dreamId === i), id), false);

  await settings({ films_open: false });
  fs.rmSync(WORK, { recursive: true, force: true });
  console.log('ERRORS', errors.length ? '\n' + errors.join('\n') : 'none');
  assert.equal(errors.length, 0);
  await browser.close();
  qwenServer.close();
  console.log('PASS films e2e');
})().catch(async e => { console.error('FAILED', e); await settings({ films_open: false }); process.exit(1); });
