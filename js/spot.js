// The exact place of a dream: the dreamer finds it on Google's map, stands there in Street View, turns to what they
// saw and says "This is the place". Only the OneDream website uses this (js/app.js, Store.streetViewKey).
//
// Google's rules that shape it (Maps Platform terms, read 24 December 2026):
// * Street View and another map may not be on one screen, and our globe is a map. So both windows here cover the
//   whole page, and a dream page shows a button, never a small Street View picture.
// * Only the panorama id may be kept. No picture, no address, no coordinates leave this file.
// * No AI may learn from the pictures and nothing may be made from them. The film director gets the dreamer's words.
//
// The film can also use a photo that the dreamer took. It is made small in this browser, which also takes out what a phone
// hides in a photo, such as where it was taken (`small`). Then it goes to a private place (Store.saveSpot).
//
// Money: one map load for each time somebody picks (10,000 a month are free). Street View inside Google's own map
// (map.getStreetView()) and looking at a saved place (Maps Embed API) are free. `new StreetViewPanorama()` is not.
(function () {
  const TERMS = '<a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener">Google Maps terms</a> · <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google privacy</a>';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CSS = `.spot{position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:var(--paper);color:var(--ink);overflow:hidden}
.spot[open]{display:grid;grid-template-rows:auto minmax(200px,1fr) auto}
.spot-top{display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid rgba(138,90,59,.45)}
.spot-top h2{font-size:22px;flex:1 1 auto;outline:none}
.spot-top form{display:flex;gap:8px;flex:1 1 300px;order:1}
.spot-x{order:2;background:none;border:0;color:var(--ink);font-size:28px;line-height:1;width:44px;height:44px;cursor:pointer}
@media(max-width:760px){.spot-x{order:0}}
.spot-view{position:relative;background:#DDE3DC}
.spot-view>div,.spot-view>iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.spot-bar{padding:0 14px calc(10px + env(safe-area-inset-bottom));border-top:1px solid rgba(138,90,59,.45);max-height:52dvh;overflow-y:auto}
.spot-bar p{margin:0 0 8px;font-size:14px}
.spot-bar .meta a{color:var(--teal)}
.spot-words{max-width:640px}
.spot-words textarea{min-height:62px}
.spot label.spot-tick{gap:8px;margin:12px 0;font-size:14px;flex-wrap:nowrap;align-items:flex-start}
.spot-bar #spotSay{position:sticky;top:0;z-index:1;margin:0;padding:10px 0 8px;background:var(--paper)}
.spot-tick input{flex:none;margin-top:3px}
.spot-shot{display:block;max-width:100%;max-height:150px;border-radius:6px;margin:0 0 8px}
.spot.nomap{overflow-y:auto}
.spot.nomap[open]{grid-template-rows:auto auto;align-content:start}
.spot.nomap .spot-bar{max-height:none;overflow:visible;border-top:0}
.spot [hidden]{display:none}`;

  function open(html) {
    if (!document.getElementById('spotCss')) document.head.insertAdjacentHTML('beforeend', `<style id="spotCss">${CSS}</style>`);
    const box = document.createElement('dialog');
    box.className = 'spot';
    box.setAttribute('aria-labelledby', 'spotT');
    box.innerHTML = html;
    document.body.appendChild(box);
    box.querySelector('.spot-x').onclick = () => box.close();
    box.addEventListener('close', () => box.remove());
    box.showModal();
    return box;
  }

  // ---------- Google's map, loaded only when somebody asks for it ----------
  let wait = null, refused = false;
  function loadMaps(key, lang) {
    if (!wait) wait = new Promise((ok, no) => {
      const timer = setTimeout(() => no(new Error('timeout')), 20000);
      window.gm_authFailure = () => { refused = true; document.dispatchEvent(new Event('spot-refused')); };
      window.oneDreamMapsReady = () => { clearTimeout(timer); ok(Promise.all(['maps', 'streetView', 'geocoding'].map(l => google.maps.importLibrary(l)))); };
      const s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({ key, language: lang, v: 'quarterly', loading: 'async', auth_referrer_policy: 'origin', callback: 'oneDreamMapsReady' });
      s.onerror = () => { clearTimeout(timer); no(new Error('blocked')); };
      document.head.appendChild(s);
    }).catch(e => { wait = null; throw e; });
    return wait;
  }

  const round = n => Math.round(n * 10) / 10;
  // Google's map counts zoom steps, its embedded Street View counts degrees: 1 step = half as many degrees.
  const fovOf = zoom => round(Math.min(100, Math.max(10, 180 / 2 ** (zoom || 0))));
  const zoomOf = fov => Math.log2(180 / fov);

  /** The photo as a JPEG of at most 1280 pixels, drawn again, so nothing that was hidden in the file comes along. */
  async function small(file) {
    const img = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(img.width, img.height));
    if (Math.min(img.width, img.height) < 300) throw new Error('small');
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) }), g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('jpeg')), 'image/jpeg', .85));
  }

  /** Lets the dreamer choose a place. Resolves with { pano, heading, pitch, fov, name, look, shared, photo }, or null when
   *  they close the window. start: { lat, lon } where the map opens. spot: the place chosen before, to change it.
   *  check(text): a message when the words can't be used. photo: false = the site can't keep photos, else a promise of the
   *  address of the photo chosen before, or ''. noMap: only the words and the photo, without Google. */
  function pick({ key, lang, start, spot, check, photo = false, noMap = false }) {
    return new Promise(done => {
      const old = spot || {};
      const box = open(`<div class="spot-top"><h2 id="spotT" tabindex="-1" autofocus>Where did it happen?</h2>
          <form id="spotFind"><input type="search" id="spotQ" aria-label="Find a place on the map" placeholder="A street, a school, a city…" autocomplete="off"><button class="btn sm">Find</button></form>
          <button type="button" class="spot-x" aria-label="Close">×</button></div>
        ${noMap ? '' : '<div class="spot-view"><div id="spotMap"></div></div>'}
        <div class="spot-bar">
          <p id="spotSay" role="status">${noMap ? '' : 'Opening Google Maps…'}</p>
          <div class="row" id="spotStreet" hidden><button type="button" class="btn" id="spotHere">This is the place</button><button type="button" class="btn ghost" id="spotMapBack">Back to the map</button></div>
          <form id="spotWords" class="spot-words" hidden>
            <label class="f" for="spotName" style="margin-top:0">What is this place, and in which city? (optional)</label><input type="text" id="spotName" maxlength="80" placeholder="The long stairs of Montmartre, Paris" value="${esc(old.name)}">
            <label class="f" for="spotLook">What do you see there, and what was different in your dream? (optional)</label><textarea id="spotLook" maxlength="240" rows="3" placeholder="Steep stone stairs, old street lamps, tall houses with green shutters. In my dream all of it was under water.">${esc(old.look)}</textarea>
            ${photo ? `<label class="f" for="spotFile">Your own photo of this place (optional)</label>
            <input type="file" id="spotFile" accept="image/jpeg,image/png,image/webp" hidden><img id="spotShot" class="spot-shot" alt="Your photo of the place" hidden>
            <div class="row"><button type="button" class="btn ghost sm" id="spotAdd">Choose a photo</button><button type="button" class="btn ghost sm" id="spotNoShot" hidden>Remove the photo</button></div>
            <p class="meta" style="margin:6px 0 0">Your film is drawn after it. Only you can see it, we take out where it was taken, and it is deleted with the dream. No pictures from a map or a website, please.</p>
            <label class="row spot-tick" id="spotOkRow" hidden><input type="checkbox" id="spotOk"><span>I took this photo, and nobody can be recognised in it. When I ask for a film, it may go to Google (Gemini), which draws the pictures.</span></label>` : ''}
            <label class="row spot-tick"${noMap ? ' hidden' : ''}><input type="checkbox" id="spotShare"${old.shared ? ' checked' : ''}><span>When this dream is public, let everyone stand here too. Leave it off for a home.</span></label>
            <div class="row"${noMap ? ' style="margin-top:12px"' : ''}><button class="btn">Keep this place</button><button type="button" class="btn ghost" id="spotTurn"${noMap ? ' hidden' : ''}>Look around again</button></div>
          </form>
          ${noMap ? '' : `<p class="meta" style="margin:8px 0 0">${TERMS}</p>`}
        </div>`);
      if (noMap) box.classList.add('nomap');
      const $ = id => box.querySelector('#' + id), say = t => { $('spotSay').textContent = t; };
      let result = null, pano = null, map = null, told = false, shot = old.photo || false; // shot: true = the saved photo, a Blob = a new one
      box.addEventListener('close', () => { document.removeEventListener('spot-refused', onRefused); done(result); });
      const onRefused = () => say('Google Maps does not accept this site right now. Please try again later.');
      document.addEventListener('spot-refused', onRefused);

      const MAP = 'Zoom in to your place, then tap a blue line to stand on that street.';
      function step(name) { // map | street | words
        $('spotStreet').hidden = name !== 'street';
        $('spotWords').hidden = name !== 'words';
        $('spotFind').hidden = name === 'words';
        say(name === 'map' ? MAP : name === 'street' ? 'Walk with the arrows. Turn until you see it the way you dreamt it.' : 'Your film is drawn from these words' + (photo ? ' and your photo' : '') + (noMap ? '' : ', because Google does not let us use its pictures') + '. Write what makes you recognise this place.');
      }
      function paintShot(url) {
        $('spotShot').hidden = !url;
        if (url) $('spotShot').src = url;
        $('spotNoShot').hidden = !shot;
        $('spotAdd').textContent = shot ? 'Choose another photo' : 'Choose a photo';
        $('spotOkRow').hidden = !(shot instanceof Blob);
        $('spotOk').checked = false;
      }
      if (photo) {
        paintShot('');
        if (shot) photo.then(url => { if (shot === old.photo) { paintShot(url); $('spotOk').checked = shot instanceof Blob; } });
        $('spotAdd').onclick = () => $('spotFile').click();
        $('spotNoShot').onclick = () => { shot = false; paintShot(''); $('spotAdd').focus(); };
        $('spotFile').onchange = async e => {
          const file = e.target.files[0];
          e.target.value = '';
          if (!file) return;
          try {
            shot = await small(file);
            paintShot(URL.createObjectURL(shot));
            say('Please read and tick the line under your photo.');
          } catch (x) { say(x.message === 'small' ? 'This photo is too small. Please choose a bigger one.' : 'This photo can\'t be opened. Please choose a JPEG or PNG picture.'); }
        };
      }
      const keep = where => {
        const name = $('spotName').value.trim(), look = $('spotLook').value.trim(), bad = check ? check(name) || check(look) : '';
        if (bad) return say(bad);
        if (shot instanceof Blob && !$('spotOk').checked) { $('spotOk').focus(); return say('Please tick the line under your photo, or remove the photo.'); }
        if (noMap && !old.pano && !shot) { $('spotAdd').focus(); return say('Without Street View this place needs your photo.'); }
        if (!name && !look && !shot && !told) { told = true; $('spotLook').focus(); return say('Without a few words' + (photo ? ' or a photo' : '') + ', a film can\'t show this place. Write what you see there, or press "Keep this place" again.'); }
        result = { ...where(), name, look, shared: $('spotShare').checked, photo: shot };
        box.close();
      };
      if (noMap) {
        step('words');
        $('spotWords').onsubmit = e => { e.preventDefault(); keep(() => ({ pano: old.pano || null, heading: old.heading || 0, pitch: old.pitch || 0, fov: old.fov || 90 })); };
        return;
      }
      function stand(id, pov, zoom) {
        pano.setPano(id);
        pano.setPov(pov);
        pano.setZoom(zoom);
        pano.setVisible(true);
      }

      loadMaps(key, lang).then(([{ Map, StreetViewCoverageLayer }, sv, geo]) => {
        if (!box.open) return;
        const at = start || { lat: 30, lon: 10 };
        map = new Map($('spotMap'), { center: { lat: at.lat, lng: at.lon }, zoom: start ? 15 : 2, clickableIcons: false, mapTypeControl: false, fullscreenControl: false, gestureHandling: 'greedy' });
        new (StreetViewCoverageLayer || sv.StreetViewCoverageLayer || google.maps.StreetViewCoverageLayer)().setMap(map);
        pano = map.getStreetView(); // Google's own Street View of this map, also opened by its little yellow person
        pano.setOptions({ fullscreenControl: false, motionTracking: false, motionTrackingControl: false, enableCloseButton: false });
        pano.addListener('visible_changed', () => step(pano.getVisible() ? 'street' : 'map'));
        step('map');
        if (old.pano) stand(old.pano, { heading: old.heading, pitch: old.pitch }, zoomOf(old.fov));

        const service = new sv.StreetViewService();
        map.addListener('click', async e => {
          const zoom = map.getZoom();
          // From far away the blue lines hide the streets: a tap brings the map closer first.
          if (zoom < 14) { map.panTo(e.latLng); map.setZoom(Math.min(zoom + 3, 15)); return; }
          // As far around the finger as 40 pixels on this map, so a tap next to the line works too.
          const radius = Math.max(50, Math.round(40 * 156543 * Math.cos(e.latLng.lat() * Math.PI / 180) / 2 ** zoom));
          const near = sources => service.getPanorama({ location: e.latLng, radius, preference: 'nearest', sources });
          try {
            // Google's own street pictures first; then what people added, such as the inside of a shop or a view from a roof.
            const { data } = await near(['google', 'outdoor']).catch(() => near(['default']));
            stand(data.location.pano, { heading: data.tiles.centerHeading || 0, pitch: 0 }, 1);
          } catch (x) { say('Google has no pictures here. Try a blue line close by.'); }
        });

        const geocoder = new geo.Geocoder();
        $('spotFind').onsubmit = async e => {
          e.preventDefault();
          const address = $('spotQ').value.trim();
          if (!address) return;
          say('Looking for it…');
          try {
            const { results } = await geocoder.geocode({ address });
            pano.setVisible(false);
            map.fitBounds(results[0].geometry.viewport);
            say(MAP);
          } catch (x) { say(x && x.code === 'ZERO_RESULTS' ? 'Google does not know that place. Try its city or a street nearby.' : 'The search does not work right now. You can still move the map.'); }
        };
        $('spotMapBack').onclick = () => pano.setVisible(false);
        $('spotHere').onclick = () => { step('words'); $('spotName').focus(); };
        $('spotTurn').onclick = () => step('street');
        $('spotWords').onsubmit = e => {
          e.preventDefault();
          const pov = pano.getPov();
          keep(() => ({ pano: pano.getPano(), heading: round(((pov.heading % 360) + 360) % 360) % 360, pitch: round(Math.max(-90, Math.min(90, pov.pitch))), fov: fovOf(pano.getZoom()) }));
        };
        if (refused) onRefused();
      }).catch(e => { console.warn('OneDream: Google Maps did not open', e); say('Google Maps can\'t be reached from here. You can add the place later, on your dream\'s own page.'); });
      $('spotFind').onsubmit = e => e.preventDefault(); // until the map is there
    });
  }

  /** Shows a saved place in Street View, on the whole screen. */
  function view({ key, lang, spot }) {
    const q = new URLSearchParams({ key, pano: spot.pano, heading: spot.heading, pitch: spot.pitch, fov: spot.fov, language: lang });
    open(`<div class="spot-top"><h2 id="spotT">${esc(spot.name) || 'The place in this dream'}</h2><button type="button" class="spot-x" aria-label="Close">×</button></div>
      <div class="spot-view"><iframe title="Google Street View" src="https://www.google.com/maps/embed/v1/streetview?${esc(q)}" referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen"></iframe></div>
      <div class="spot-bar"><p class="meta" style="margin:10px 0 0">Drag to look around, tap the arrows to walk. ${TERMS}</p></div>`);
  }

  window.Spot = { pick, view };
})();
