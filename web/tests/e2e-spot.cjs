// Browser test of the exact place in Google Street View (js/spot.js) on a pretend Google: nothing here calls Google.
// Needs the same as e2e.cjs, and the site started with GOOGLE_MAPS_KEY=test-key.
//   set -a; source /tmp/onedream-local.env; set +a; BASE=http://localhost:3000 node tests/e2e-spot.cjs
const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const assert = require('assert/strict');
const fs = require('fs');

const B = process.env.BASE || 'http://localhost:3000';
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(SUPABASE_URL || '')) throw new Error('Local Supabase only (source /tmp/onedream-local.env).');
const SHOTS = process.env.SHOTS || '/tmp/onedream-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const step = s => console.log('STEP', s);

// The parts of Google Maps that js/spot.js uses. A tap at the left edge of the map finds no Street View.
const FAKE_GOOGLE = `(() => {
  class Events { constructor() { this.on = {}; } addListener(n, f) { (this.on[n] ||= []).push(f); } fire(n, e) { (this.on[n] || []).forEach(f => f(e)); } }
  class Pano extends Events {
    setOptions(o) { this.options = o; } setPano(p) { this.pano = p; } getPano() { return this.pano; } setPov(p) { this.pov = p; } getPov() { return this.pov; }
    setZoom(z) { this.zoom = z; } getZoom() { return this.zoom; } getVisible() { return !!this.visible; }
    setVisible(v) { if (v === !!this.visible) return; this.visible = v; this.fire('visible_changed'); }
  }
  class Map extends Events {
    constructor(el, o) { super(); Object.assign(this, o); this.sv = new Pano(); window.fakeMap = this; el.style.background = '#9db7a5';
      el.addEventListener('click', e => this.fire('click', { latLng: { lat: () => this.center.lat, lng: () => this.center.lng, x: e.offsetX } })); }
    getStreetView() { return this.sv; } getZoom() { return this.zoom; } setZoom(z) { this.zoom = z; } panTo() {} fitBounds(b) { this.bounds = b; this.zoom = 17; }
  }
  const libs = {
    maps: { Map }, geocoding: { Geocoder: class { async geocode({ address }) { if (address === 'nowhere') throw Object.assign(new Error('none'), { code: 'ZERO_RESULTS' }); return { results: [{ geometry: { viewport: address } }] }; } } },
    streetView: { StreetViewCoverageLayer: class { setMap(m) { m.blue = true; } }, StreetViewService: class { async getPanorama(q) { window.fakeAsked = q; if (q.location.x < 20) throw new Error('ZERO_RESULTS'); return { data: { location: { pano: 'PANO_school-gate.1' }, tiles: { centerHeading: 40 } } }; } } }
  };
  window.google = { maps: { importLibrary: async n => libs[n] } };
  window[new URL(document.currentScript.src).searchParams.get('callback')]();
})();`;

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--disable-smooth-scrolling'] });
  const errors = [], google = [];
  const visitor = async headers => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
    ctx.setDefaultTimeout(45000);
    await ctx.addInitScript(() => { const o = window.requestAnimationFrame; window.requestAnimationFrame = cb => setTimeout(() => o(cb), 80); });
    await ctx.route(/^https:\/\/[^/]*google[^/]*\/maps\//, r => {
      google.push(r.request().url());
      return /\/api\/js/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', body: FAKE_GOOGLE }) : r.fulfill({ contentType: 'text/html', body: '<body style="background:#789">Street View' });
    });
    if (headers) await ctx.route('**/api/street-view', r => r.continue({ headers: { ...r.request().headers(), ...headers } }));
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror ' + e.message));
    page.on('dialog', d => { errors.push('dialog ' + d.message()); d.accept(); });
    return page;
  };
  const ready = page => page.waitForFunction(() => window.Store && Store.state.mode === 'site' && document.querySelector('#cColor button'), null, { timeout: 30000 });
  const openDream = async (page, id) => {
    await page.goto(B + '/');
    await ready(page);
    await page.waitForFunction(i => Store.state.dreams.some(d => d.id === i), id);
    await page.evaluate(i => { const b = document.createElement('div'); b.dataset.open = i; document.body.appendChild(b); b.click(); }, id);
    await page.waitForSelector('#v-dream.on #dSpot', { state: 'attached' });
  };
  const text = (page, sel) => page.$eval(sel, el => el.innerText.replace(/\s+/g, ' ').trim());
  const spotRow = async id => (await admin.from('dream_spots').select('pano,heading,pitch,fov,name,look,shared').eq('dream_id', id).maybeSingle()).data;

  step('1 sign up; the Share form offers the exact place, and Google hears nothing before the tap');
  const page = await visitor();
  await page.goto(B + '/login?next=/');
  await page.click('button[role=tab]:has-text("Create account")');
  await page.fill('#email', 'spot-e2e-' + Date.now() + '@example.com');
  await page.fill('#password', 'dreamer-pass-1');
  await Promise.all([page.waitForURL(B + '/'), page.click('button[type=submit]')]);
  await ready(page);
  await page.waitForFunction(() => Store.state.spots);
  await page.click('.tabs button[data-v=share]');
  await page.fill('#cText', 'I came back to my old school in Osaka. The street was under water and nobody was there.');
  await page.waitForSelector('#cSpot [data-spot=pick]');
  assert.deepEqual(google, []);

  step('2 find it on the map, stand there, turn, and keep it');
  await page.click('#cSpot [data-spot=pick]');
  await page.waitForFunction(() => /tap a blue line/.test(document.querySelector('#spotSay').textContent));
  assert.equal(google.length, 1);
  assert.equal(new URL(google[0]).searchParams.get('key'), 'test-key');
  const covers = await page.$eval('dialog.spot', el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, innerWidth, innerHeight, getComputedStyle(el).backgroundColor]; });
  assert.deepEqual(covers.slice(0, 4), [0, 0, covers[4], covers[5]], 'the globe and Google\'s map are never on one screen');
  assert.doesNotMatch(covers[6], /rgba/);
  assert.equal(await page.evaluate(() => fakeMap.blue && fakeMap.center.lat.toFixed(0)), '35', 'the map opens at the city found in the words');
  const say = () => page.textContent('#spotSay');
  await page.fill('#spotQ', 'nowhere');
  await page.click('#spotFind button');
  await page.waitForFunction(() => /does not know that place/.test(document.querySelector('#spotSay').textContent));
  await page.fill('#spotQ', 'Osaka school');
  await page.click('#spotFind button');
  await page.waitForFunction(() => fakeMap.bounds === 'Osaka school');
  await page.evaluate(() => { fakeMap.zoom = 5; });
  await page.click('#spotMap', { position: { x: 300, y: 200 } });
  assert.equal(await page.evaluate(() => fakeMap.zoom), 8, 'far away, a tap comes closer');
  await page.evaluate(() => { fakeMap.zoom = 17; });
  await page.click('#spotMap', { position: { x: 5, y: 200 } });
  await page.waitForFunction(() => /no pictures here/.test(document.querySelector('#spotSay').textContent));
  await page.click('#spotMap', { position: { x: 300, y: 200 } });
  await page.waitForSelector('#spotHere');
  assert.match(await say(), /Turn until you see it/);
  await page.evaluate(() => fakeMap.sv.setPov({ heading: -90.04, pitch: 12.34 })); // the dreamer turns
  await page.click('#spotHere');
  await page.click('#spotWords .btn');
  assert.match(await say(), /Without a few words, a film can't show this place/); // told once; the second tap keeps it (step 8)
  await page.fill('#spotName', 'My *old* school');
  await page.fill('#spotLook', 'call me: 555 123 4567');
  await page.click('#spotWords .btn');
  assert.match(await say(), /remove emails, phone numbers/);
  await page.fill('#spotLook', 'The same street, but under water');
  await page.screenshot({ path: SHOTS + '/spot-1-words.png' });
  await page.click('#spotWords .btn');
  await page.waitForSelector('dialog.spot', { state: 'detached' });
  assert.match(await text(page, '#cSpot'), /The same street, but under water[^]*Only you can see this place/);

  step('3 post the dream: its page shows the place, and the database has only the id, the angles and the words');
  await page.check('#cConsent');
  await page.click('#post');
  await page.waitForSelector('#v-dream.on #dSpot .card');
  const id = await page.evaluate(() => Store.state.dreams[0].id);
  assert.deepEqual(await spotRow(id), { pano: 'PANO_school-gate.1', heading: 270, pitch: 12.3, fov: 90, name: 'My old school', look: 'The same street, but under water', shared: false });
  assert.equal(await page.evaluate(() => document.querySelector('#cSpot .card')), null, 'the next dream starts without a place');
  await (await page.$('#dSpot')).screenshot({ path: SHOTS + '/spot-2-card.png' });

  step('4 stand there again');
  await page.click('#dSpot [data-spot=view]');
  const src = new URL(await page.getAttribute('dialog.spot iframe', 'src'));
  assert.equal(src.origin + src.pathname, 'https://www.google.com/maps/embed/v1/streetview');
  assert.deepEqual(['key', 'pano', 'heading', 'pitch', 'fov'].map(k => src.searchParams.get(k)), ['test-key', 'PANO_school-gate.1', '270', '12.3', '90']);
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog.spot', { state: 'detached' });

  step('5 change it: the old place and words are there; share it with a public dream');
  await page.click('#dSpot [data-spot=pick]');
  await page.waitForSelector('#spotHere');
  assert.deepEqual(await page.evaluate(() => [fakeMap.sv.pano, fakeMap.sv.pov.heading, fakeMap.sv.zoom]), ['PANO_school-gate.1', 270, 1]);
  await page.click('#spotHere');
  assert.equal(await page.inputValue('#spotName'), 'My old school');
  await page.check('#spotShare');
  await page.click('#spotWords .btn');
  await page.waitForFunction(() => /Everyone can stand here while this dream is public/.test(document.querySelector('#dSpot').innerText));
  const guest = await visitor();
  await page.click('#visBtn');
  await page.waitForFunction(() => /Public: everyone/.test(document.querySelector('#v-dream').innerText));
  await openDream(guest, id);
  await guest.waitForSelector('#dSpot [data-spot=view]');
  assert.equal(await text(guest, '#dSpot'), 'My old school Stand there', 'no private words, nothing to change');

  step('6 where Google does not allow its maps: no button, the place says why, and the dream works as before');
  assert.deepEqual(await (await fetch(B + '/api/street-view', { headers: { 'cf-ipcountry': 'CN' } })).json(), { key: '' });
  const away = await visitor({ 'cf-ipcountry': 'CN' }), before = google.length;
  await openDream(away, id);
  await away.waitForFunction(() => /not available where you are/.test(document.querySelector('#dSpot').innerText));
  assert.equal(await away.$('#dSpot button'), null);
  await away.click('.tabs button[data-v=share]');
  assert.equal(await text(away, '#cSpot'), '');
  assert.equal(google.length, before);

  step('7 take it away');
  await page.click('#dSpot [data-spot=drop]');
  await page.waitForSelector('#dSpot:not(:has(.card)) [data-spot=pick]');
  assert.equal(await spotRow(id), null);

  step('8 a place without words can be kept, and its card says what the film needs');
  await page.click('#dSpot [data-spot=pick]');
  await page.waitForFunction(() => /tap a blue line/.test(document.querySelector('#spotSay').textContent));
  await page.evaluate(() => { fakeMap.zoom = 17; });
  await page.click('#spotMap', { position: { x: 300, y: 200 } });
  await page.click('#spotHere');
  await page.click('#spotWords .btn');
  assert.match(await say(), /Without a few words/);
  await page.click('#spotWords .btn');
  await page.waitForSelector('#dSpot .card');
  assert.match(await text(page, '#dSpot'), /A film of this dream can't show it yet/);

  const uid = await page.evaluate(() => Store.state.uid);
  await browser.close();
  await admin.auth.admin.deleteUser(uid);
  assert.deepEqual(errors, []);
  console.log('ALL OK');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
