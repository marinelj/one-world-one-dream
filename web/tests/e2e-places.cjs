// Browser test: the place in a dream's plain text fills "Nearest big city" (Share) and the region (search),
// the way "Find symbols" fills the symbols. Serves the game folder itself, so it needs no database:
//   node tests/e2e-places.cjs            (pictures go to $SHOTS, default /tmp/onedream-shots)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const SHOTS = process.env.SHOTS || '/tmp/onedream-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const repo = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.css': 'text/css' };
const fail = m => { console.error('FAIL', m); process.exitCode = 1; };
const ok = (c, m) => { if (c) console.log(' ok', m); else fail(m); };

(async () => {
  const server = http.createServer((req, res) => {
    const file = path.join(repo, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    if (!file.startsWith(repo) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }).listen(0);
  const B = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, timezoneId: 'America/Los_Angeles' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(B + '/');
    await page.waitForFunction(() => window.Places && window.Places.ready() && document.querySelectorAll('#cCity option').length > 100, null, { timeout: 30000 });
    const region = () => page.$eval('#fRegion', s => s.value);
    const typeQ = async t => { await page.fill('#q', t); await page.waitForTimeout(500); };

    // 1. Search: the place sets the region; its chip says why, and × on it searches everywhere.
    await typeQ('my teeth fell out in Kyoto');
    ok(await region() === 'East Asia', 'Kyoto in the search sets East Asia');
    ok((await page.textContent('#fChips')).includes('East Asia · from “Kyoto”'), 'the region chip names the word it read');
    ok((await page.getAttribute('#fChips .fchip', 'title')).includes('because you wrote “Kyoto”'), 'and its tooltip says why');
    await page.locator('#v-discover').screenshot({ path: path.join(SHOTS, 'places-search.png') });
    await page.click('#fChips [data-unfilter="fRegion"]'); await page.waitForTimeout(400);
    ok(await region() === '', '× on the chip clears it (search everywhere)');
    await typeQ('my teeth fell out in Kyoto at night');
    ok(await region() === '', 'and it stays cleared for the same place');
    await typeQ('lost in Paris');
    ok(await region() === 'Europe', 'a new place sets its region again');
    await typeQ('lost in a dark forest');
    ok(await region() === '', 'no place: back to all regions');
    // The filters stay folded under one small "Filters" line; a region read from the words shows as a chip.
    ok(await page.$eval('#fPanel', p => p.hidden), 'the filter boxes start folded');
    ok(await page.textContent('#fToggle') === 'Filters', 'no filter on: the line just says Filters');
    await typeQ('lost in Paris');
    ok((await page.textContent('#fChips')).includes('Europe') && await page.textContent('#fToggle') === 'Filters · 1', 'the region shows as a chip: ' + await page.textContent('#fChips'));
    await page.click('#fChips [data-unfilter="fRegion"]'); await page.waitForTimeout(400);
    ok(await region() === '' && await page.textContent('#fChips') === '', '× on the chip removes the region');
    await typeQ('lost in Paris ');
    ok(await region() === '', 'and it stays removed for the same place');
    await typeQ('lost in a dark forest');
    await page.click('#fToggle');
    ok(!(await page.$eval('#fPanel', p => p.hidden)), 'Filters opens the boxes');
    await page.selectOption('#fRegion', 'Oceania');
    await typeQ('我在东京迷路了');
    ok(await region() === 'Oceania', 'a region picked by hand wins');
    await page.check('#fRec'); await page.waitForTimeout(400);
    ok((await page.textContent('#fChips')).includes('Recurring') && await page.textContent('#fToggle') === 'Filters · 2', 'two filters, two chips');
    await page.click('#fClear'); await page.waitForTimeout(400);
    ok(await region() === '' && !(await page.isChecked('#fRec')) && await page.textContent('#fToggle') === 'Filters', 'Clear filters clears them all');
    await typeQ('我在东京迷路了 ');
    ok(await region() === '', 'and the place in the words stays set aside');
    await typeQ(''); await typeQ('我在东京迷路了');
    ok(await region() === 'East Asia', 'Chinese text: 东京 sets East Asia');
    await typeQ('I ate turkey with my family');
    ok(await region() === '', '"turkey" in small letters is not a place');

    // 2. Share: the dream's words pick the nearest big city.
    await page.click('nav.tabs [data-v="share"]');
    const city = () => page.$eval('#cCity', s => s.options[s.selectedIndex].textContent);
    const home = await city();
    ok(home === 'Los Angeles, USA', 'starts at the city of the time zone: ' + home);
    await page.fill('#cText', 'I got lost in Kyoto and the streets kept changing. My teeth fell out.');
    await page.waitForTimeout(1300);
    ok(await city() === 'Osaka, Japan', 'Kyoto picks Osaka, Japan (nearest big city on the map)');
    ok((await page.textContent('#cityMsg')).includes('“Kyoto” → Osaka, Japan (the nearest big city on the map)'), 'the note says so');
    await page.locator('#cCity').scrollIntoViewIfNeeded();
    await page.locator('#v-share').screenshot({ path: path.join(SHOTS, 'places-share.png') });
    await page.fill('#cText', 'I got lost in a forest and the streets kept changing.');
    await page.waitForTimeout(1300);
    ok(await city() === home && (await page.textContent('#cityMsg')) === '', 'place taken out of the words: back to the home city');
    await page.fill('#cText', 'Мне снилось, что я в Нью-Йорке и шел снег.');
    await page.waitForTimeout(1300);
    ok(await city() === 'New York, USA', 'Russian: в Нью-Йорке picks New York');
    await page.selectOption('#cCity', { label: 'Lisbon, Portugal' });
    await page.fill('#cText', 'I was walking in Paris at night and my teeth fell out.');
    await page.waitForTimeout(1300);
    ok(await city() === 'Lisbon, Portugal', 'a city picked by hand stays while typing');
    await page.click('#autoTag');
    ok(await city() === 'Paris, France', '"Find symbols" reads the place too');
    ok((await page.textContent('#tagMsg')).includes('with the place “Paris”'), 'and says so: ' + await page.textContent('#tagMsg'));
    ok(!errors.length, 'no page errors ' + errors.join(' | '));
  } finally {
    await browser.close(); server.close();
  }
})().catch(e => { fail(e.stack || e.message); });
