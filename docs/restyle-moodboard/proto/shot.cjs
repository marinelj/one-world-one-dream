const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const [,, out, globeImg, w, h, dpr] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +w || 1280, height: +h || 760 }, deviceScaleFactor: +dpr || 1 });
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('http://localhost:8765/index.html', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  await p.addStyleTag({ content: fs.readFileSync('/tmp/proto/painted.css', 'utf8') });
  const moth = '<img src="data:image/png;base64,' + fs.readFileSync('/tmp/paint/moth-avatar.png').toString('base64') + '" width="72" height="72" alt="" style="border-radius:50%;border:2px solid #8A5A3B;box-shadow:0 2px 0 rgba(138,90,59,.35);flex:none">';
  const g = globeImg && globeImg !== '-' ? { globe: 'data:image/png;base64,' + fs.readFileSync('/tmp/paint/globe-cutout.png').toString('base64'), bg: 'data:image/jpeg;base64,' + fs.readFileSync('/tmp/paint/bg-wash.jpg').toString('base64') } : '';
  await p.evaluate(({ moth, g }) => {
    const host = document.getElementById('host');
    if (host) { const s = host.querySelector('svg'); if (s) s.outerHTML = moth; const bub = host.querySelector('.bubble'); if (bub) bub.textContent = "Hi, I'm Pip, the dream moth! Every lantern on this world is a dream. Tap one to peek inside."; }
    const c = document.getElementById('globe'); c.style.visibility = 'hidden';
    if (g) { document.body.style.setProperty('background', 'url(' + g.bg + ') center/cover', 'important'); const i = document.createElement('img'); i.src = g.globe; const vw = innerWidth, vh = innerHeight, D = vw < 760 ? vw * 0.92 : Math.min(vh * 0.8, (vw - 460) * 0.95); const gx = vw < 760 ? vw / 2 : (vw - 450) / 2 + 10, gy = vw < 760 ? vh * 0.27 : vh * 0.56; i.style.cssText = 'position:fixed;z-index:0;width:' + D + 'px;height:' + D + 'px;left:' + (gx - D / 2) + 'px;top:' + (gy - D / 2) + 'px'; document.body.prepend(i); }
  }, { moth, g });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out });
  await b.close();
})();
