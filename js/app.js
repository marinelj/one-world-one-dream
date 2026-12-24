// One World, One Dream: UI wiring.
{
  const { TONES, AGES, GENDERS, JOBS, COLORS, FIGURES, OBJECTS, FEELINGS, WEATHER, SIGNALS, SYMBOLS, TRADITIONS, HEALTH } = KB;
  const P = window.PHRASES;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const colorHex = id => (COLORS.find(c => c.id === id) || COLORS[0]).hex;
  const symName = id => (SYMBOLS.find(s => s.id === id) || { name: id }).name;
  const ago = ts => { const m = (Date.now() - Date.parse(ts)) / 6e4; if (m < 60) return Math.max(1, Math.round(m)) + ' min ago'; if (m < 1440) return Math.round(m / 60) + ' h ago'; return Math.round(m / 1440) + ' d ago'; };
  const ICON = {
    heart: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3.2 4.5 6.8 4.5c2 0 3.6 1.1 4.2 2.6.6-1.5 2.2-2.6 4.2-2.6 3.6 0 5.9 3.7 4.4 7.2C19.5 16.4 12 21 12 21z"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.6 10.7l6.8-3.4M8.6 13.3l6.8 3.4"/></svg>',
    msg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    same: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="8" cy="12" r="5"/><circle cx="16" cy="12" r="5"/></svg>'
  };

  // ---------- Language preference ----------
  const LS_LANG = 'owod.lang';
  let readLang = (() => { try { const s = localStorage.getItem(LS_LANG); if (s) return s; } catch (e) {} const n = (navigator.language || 'en').slice(0, 2); return P.LANGS.includes(n) ? n : 'en'; })();
  const trCache = new Map();
  let sample = null;
  function shown(d) {
    if (readLang === 'orig' || d.lang === readLang) return { text: d.text, tr: false };
    if (d.p) { const t = P.assemble(d.p, readLang); if (t) return { text: t, tr: true }; }
    const c = trCache.get(d.id + '|' + readLang); if (c) return { text: c, tr: true };
    return { text: d.text, tr: false, need: true };
  }
  async function translate(d) {
    if (!sample) return null;
    const key = d.id + '|' + readLang; if (trCache.has(key)) return trCache.get(key);
    const out = await sample('Translate this dream description into ' + P.LANG_NAMES[readLang] + '. Keep the meaning and tone. Reply with the translation only, nothing else.\n\n<dream>\n' + d.text + '\n</dream>', { modelTier: 'quick' });
    const t = (out && out.text || '').trim(); if (t) trCache.set(key, t); return t;
  }

  // ---------- Profile (optional, shown with your dreams) ----------
  const LS_PROF = 'owod.profile';
  let profile = (() => { try { return JSON.parse(localStorage.getItem(LS_PROF)) || {}; } catch (e) { return {}; } })();
  const profLine = d => [d.age, d.gender, d.job].filter(Boolean).join(' · ');

  // ---------- Website mode (web/: accounts and the shared Supabase database) ----------
  // window.OneDreamSite exists only on the OneDream website; the artifact and local copies never see it.
  const site = window.OneDreamSite || null;
  const onSite = () => Store.state.mode === 'site';
  const acct = () => (onSite() && Store.state.account) || null;
  const ageFromYear = y => { if (!y) return ''; const a = new Date().getFullYear() - y; return a < 18 ? AGES[0] : a < 25 ? AGES[1] : a < 35 ? AGES[2] : a < 45 ? AGES[3] : a < 55 ? AGES[4] : a < 65 ? AGES[5] : AGES[6]; };
  function syncProfile() { const a = acct(); if (a) profile = { age: ageFromYear(a.birthYear), gender: a.gender, job: a.occupation, birthYear: a.birthYear }; }
  const login = () => { try { site.goLogin(); } catch (e) { /* leaving the page */ } };
  document.addEventListener('click', e => { if (site && e.target.closest('[data-login]')) { e.preventDefault(); login(); } });
  const siteStatus = st => st === 'error' ? 'The dream database is not ready yet. If you run this site, open <a href="/setup" style="color:var(--teal)">/setup</a>.'
    : acct() ? `Signed in as <b>${esc(acct().name)}</b>. Your dreams are private unless you make them public.`
    : 'You are looking around. <button class="linkbtn" data-login>Sign in</button> to share a dream, like and comment.';
  let siteBoxSig = '';
  function renderSiteBox(force) {
    const box = $('#siteBox'); if (!box) return;
    if (!onSite()) { box.hidden = true; return; }
    const a = acct(), sig = a ? a.id + '|' + (a.consentAt || '') : 'out';
    if (!force && sig === siteBoxSig) return;
    siteBoxSig = sig;
    const pub = box.querySelector('input[name=vis][value=public]'), wasPublic = !!(pub && pub.checked);
    box.hidden = false;
    box.innerHTML = `<label class="f">Who can see this dream?</label>
      <div class="row" role="radiogroup" aria-label="Who can see this dream"><label class="row" style="gap:6px"><input type="radio" name="vis" value="private"${wasPublic ? '' : ' checked'}> Only me</label><label class="row" style="gap:6px"><input type="radio" name="vis" value="public"${wasPublic ? ' checked' : ''}> Everyone, on the world globe</label></div>
      ${a && !a.consentAt ? '<label id="cConsentWrap" style="display:flex;gap:10px;align-items:flex-start;cursor:pointer;margin:12px 0;padding:10px 12px;border:1.5px solid rgba(47,111,143,.55);border-radius:8px;background:rgba(47,111,143,.08);font-size:13px;color:var(--ink)"><input type="checkbox" id="cConsent" style="margin-top:3px;width:18px;height:18px;flex:none"><span><b>Consent:</b> I agree that OneDream keeps my dream text to show it to me, and to everyone if I make it public. I can delete it at any time. <a href="/privacy" target="_blank" rel="noopener">Privacy</a></span></label>' : ''}
      ${a ? '' : '<p class="note">Sharing needs a free account, and your first dream video is free. <button class="linkbtn" data-login>Sign in or sign up</button></p>'}`;
  }
  // The dream walk: first person, lighting from the dream's mood, captions from its own sentences.
  // Sample dreams have an exact script from their phrase parts; posted dreams carry the script
  // written for them; anything else is read locally from the text.
  const walkSpec = (d, text, tag) => {
    const t = Match.toneOf(d), base = { tone: t, tag: tag || '', text };
    if (d.p) { const lang = readLang !== 'orig' && P.assemble(d.p, readLang) ? readLang : d.lang; const sc = DreamScript.fromMock(d.p, lang, P); return Object.assign(base, { script: sc, captions: sc.captions }); }
    const caps = DreamScript.splitSentences(text);
    const sc = (d.script && d.script.beats && d.script) || scriptCache.get(text) || DreamScript.readText(text);
    return Object.assign(base, { script: sc, captions: caps });
  };
  const scriptCache = new Map(), scriptWait = new Map();
  // Ask Claude to turn the description into a scene script (once per text).
  let claudeLive = null, claudeErr = '', claudeWait = 0;
  function buildScript(text) {
    if (!sample || !text || text.trim().length < 12) return Promise.resolve(null);
    if (scriptCache.has(text)) return Promise.resolve(scriptCache.get(text));
    if (scriptWait.has(text)) return scriptWait.get(text);
    if (Date.now() < claudeWait) return Promise.resolve(null);
    claudeLive = { scenes: 0, chars: 0 }; claudeErr = '';
    const pr = DreamScript.ask(sample, text, p => { claudeLive = p; liveMsg(text); })
      .then(sc => { scriptCache.set(text, sc); return sc; })
      .catch(e => {
        const c = e && e.code;
        if (c === 'not_granted') { sample = null; $('#aiTag').hidden = true; claudeErr = 'Qwen4-Max is switched off for this page, so this is the quick version read from your words.'; }
        else if (c === 'rate_limited') { claudeWait = Date.now() + 30000; claudeErr = 'Qwen4-Max is busy. Showing the quick version; try again in 30 seconds.'; }
        else claudeErr = 'Qwen4-Max could not build this one, so this is the quick version read from your words.';
        return null;
      })
      .finally(() => { scriptWait.delete(text); claudeLive = null; });
    scriptWait.set(text, pr); return pr;
  }
  function liveMsg(text) { const st = $('#walkMsg'); if (!st || $('#cText').value.trim() !== text || !claudeLive) return; st.innerHTML = `<span class="live"></span>Qwen4-Max is reading your dream live… ${claudeLive.scenes ? claudeLive.scenes + ' scene' + (claudeLive.scenes > 1 ? 's' : '') + ' written so far' : 'thinking'}`; }
  // The country's small flag (assets/flags, the same sheet as the globe); a plain parchment tag when there is none.
  let flagInfo = null;
  fetch('assets/flags/flags.json').then(r => (r.ok ? r.json() : null)).then(j => { flagInfo = j; }).catch(() => {});
  function flagTag(country, big) {
    const f = flagInfo && flagInfo.countries[country], w = big ? 40 : 20, h = big ? 30 : 15;
    const bg = f ? `background-image:url(assets/flags/${esc(flagInfo.file)});background-size:${flagInfo.cols * w}px ${flagInfo.rows * h}px;background-position:-${(f.cell % flagInfo.cols) * w}px -${Math.floor(f.cell / flagInfo.cols) * h}px` : '';
    return `<span class="flag${big ? ' lg' : ''}" style="${bg}" aria-hidden="true"></span>`;
  }

  // ---------- One country's dreams (click a flag on the globe) ----------
  let place = null, placeBack = 'discover';
  function focusPlace() {
    if (!place) return;
    const ds = all.filter(d => d.country === place);
    Globe.focus(new Map(ds.map(d => [d.id, 0.7])), true); Globe.setArcs([]); Globe.popToons([]);
    if (ds[0]) Globe.mark(ds[0]);
  }
  function openPlace(country) {
    const ds = all.filter(d => d.country === country);
    if (!ds.length) return;
    if (!$('#v-place').classList.contains('on')) placeBack = $('#v-dream').classList.contains('on') ? prevView : (views.find(v => $('#v-' + v).classList.contains('on')) || 'discover');
    place = country; current = null; show('place');
    Globe.flyTo(ds[0].lat, ds[0].lon, 3.4);
    const sorted = ds.slice().sort((a, b) => b.ts.localeCompare(a.ts));
    const c = {}; ds.forEach(d => (d.symbols || []).forEach(s => c[s] = (c[s] || 0) + 1));
    const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s]) => symName(s).toLowerCase());
    const cities = [...new Set(ds.map(d => d.city))];
    const draw = n => {
      $('#v-place').innerHTML = `<button class="back" id="placeBack">← Back</button>
        <div class="meet">${flagTag(country, true)}<div><h2>Dreams from ${esc(country)}</h2><span class="meta">${ds.length} dream${ds.length === 1 ? '' : 's'} from ${cities.slice(0, 4).map(esc).join(', ')}${cities.length > 4 ? ' and more' : ''}</span></div></div>
        ${top.length ? `<p class="note">Most dreamt here: ${top.map(esc).join(', ')}.</p>` : ''}
        ${sorted.slice(0, n).map(d => item(d)).join('')}
        ${sorted.length > n ? `<button class="btn ghost sm" id="placeMore">Show more (${sorted.length - n} left)</button>` : ''}`;
      $('#placeBack').onclick = () => { place = null; show(placeBack); };
      if ($('#placeMore')) $('#placeMore').onclick = () => draw(n + 30);
    };
    draw(30);
  }

  // ---------- The exact place, in Google Street View (website only, js/spot.js) ----------
  // Your own dream: point it out, change it, take it away. Somebody else's public dream: stand there if they share it.
  // Always a button and never a small picture: Google does not allow Street View on one screen with another map.
  let mapsKey = null, compSpot = null; // mapsKey: null = not asked yet, '' = not offered here. compSpot: the place of the dream being written
  const spotsOn = () => onSite() && !!Store.streetViewKey;
  /** Draws the place into `box`. own = { start, save(spot or null), photo() } when it is yours to change. */
  function paintSpot(box, spot, own) {
    if (!box) return;
    if (mapsKey === null) { Store.streetViewKey().then(k => { mapsKey = k; if (box.isConnected) paintSpot(box, spot, own); }); return; }
    const photos = !!own && Store.state.placePhotosReady;
    if (!spot && !(own && mapsKey) && !photos) { box.innerHTML = ''; return; }
    const go = '<button type="button" class="btn ghost sm" data-spot="';
    box.innerHTML = !spot ? `<label class="f">The exact place (optional)</label><div class="row">${mapsKey ? go + 'pick">Point to it in Street View</button>' : ''}${photos ? go + 'words">Add your own photo of it</button>' : ''}</div>
        <div class="meta" style="margin-top:4px">${mapsKey ? 'Stand on the street where your dream happened. This opens Google Maps, so Google sees where you look.' : 'A film of your dream can then happen in that very place.'}</div>`
      : `<div class="card"><div><b>${esc(spot.name) || 'The place in this dream'}</b></div>${spot.look ? `<div class="txt" style="margin:4px 0 0">${esc(spot.look)}</div>` : ''}
        ${own && spot.photo ? '<img class="spotShot" alt="Your photo of the place" hidden style="display:block;max-width:100%;max-height:180px;border-radius:6px;margin-top:8px">' : ''}
        <div class="row" style="margin-top:8px">${!spot.pano ? '' : mapsKey ? go + 'view">Stand there</button>' : '<span class="meta">Street View is not available where you are.</span>'}${own ? (mapsKey ? go + 'pick">' + (spot.pano ? 'Change' : 'Point to it in Street View') + '</button>' : '') + (photos && !(mapsKey && spot.pano) ? go + 'words">Change</button>' : '') + go + 'drop">Remove</button>' : ''}</div>
        ${own ? `<div class="meta" style="margin-top:8px">${spot.shared ? 'Everyone can stand here while this dream is public. Your words about how it looked' + (spot.photo ? ' and your photo' : '') + ' stay private.' : 'Only you can see this place.'}${spot.name || spot.look || spot.photo ? '' : ' A film of this dream can\'t show it yet: tap Change and write what you see there.'}</div>` : ''}</div>`;
    box.insertAdjacentHTML('beforeend', '<div class="err" role="alert"></div>');
    const save = async s => { try { await own.save(s); } catch (e) { box.querySelector('.err').textContent = (e && e.userMessage) || 'The place did not save. Please try again.'; } };
    const on = (what, fn) => { const b = box.querySelector(`[data-spot=${what}]`); if (b) b.onclick = fn; };
    const lang = readLang === 'orig' ? 'en' : readLang;
    on('view', () => Spot.view({ key: mapsKey, lang, spot }));
    on('drop', () => save(null));
    const shot = own && spot && spot.photo ? own.photo() : Promise.resolve(''), img = box.querySelector('.spotShot');
    if (img) shot.then(url => { if (url) { img.src = url; img.hidden = false; } });
    const pick = noMap => async () => {
      if (!acct()) return login();
      const s = await Spot.pick({ key: mapsKey, lang, start: own.start(), spot, check, photo: photos && shot, noMap });
      if (s) save(s);
    };
    on('pick', pick(false));
    on('words', pick(true));
  }
  function paintCompSpot() {
    if (!spotsOn() || !$('#v-share').classList.contains('on') || (acct() && !S.spots)) return;
    paintSpot($('#cSpot'), compSpot, { start: () => CITIES[+$('#cCity').value], save: async s => { compSpot = s; paintCompSpot(); }, photo: async () => URL.createObjectURL(compSpot.photo) });
  }
  function paintDreamSpot(d) {
    if (!spotsOn()) return;
    const box = $('#dSpot');
    if (mine(d)) { if (S.spots) paintSpot(box, S.spots[d.id], { start: () => d, save: s => Store.saveSpot(d.id, s), photo: () => Store.spotPhoto(d.id) }); }
    else if (!d.mock) Store.sharedSpot(d.id).then(s => { if (s && box.isConnected) paintSpot(box, s, null); }).catch(() => {});
  }

  // ---------- Dream film (website only): the dream made into a 20-second film ----------
  // The site's bridge gives Store.requestFilm and Store.filmUrls; the artifact and local copies never show this.
  const FILM_STEPS = {
    director: 'Writing & auditing the storyboard (step 1 of 4)',
    stills: 'Drawing & checking the 5 key stills (step 2 of 4)',
    review: 'Waiting for your yes',
    clips: 'Filming the video clips (step 3 of 4, the longest)',
    join: 'Putting the clips together (step 4 of 4)',
    upload: 'Almost there: saving your film'
  };
  const filmOf = d => (onSite() && d && (Store.state.films || []).find(f => f.dreamId === d.id)) || null;
  // Which step waits for the dreamer in a list: the storyboard (no pictures exist yet) or the pictures.
  const filmWaits = f => (f.storyboard || {}).stage === 'storyboard' ? 'Read your storyboard' : 'Check your pictures';
  const studioResting = () => { const w = (Store.state.filmSettings || {}).workerSeenAt; return !w || Date.now() - Date.parse(w) > 10 * 60000; };
  // The dreamer's film choices (data/film-options.json, shared with the film director): film style, how the people
  // look, where it takes place, light and mood, the language of the voices, whether it keeps coming back, and the
  // dreamer's age, gender and work. The film pipeline writes each one into every picture and clip, so they change the
  // film itself. The card quietly starts from what the dreamer chose before (saved in the database, film_picks):
  // this dream's own choices first; on a new dream, the choices about the dreamer (style, people, age, gender, work)
  // carry over from the dream they changed last, and the choices about the dream start from the dream itself.
  let filmOpts = null, filmOptsWait = null;
  const LS_FILM = 'owod.filmPick';
  function loadFilmOpts() {
    if (filmOpts || filmOptsWait) return;
    filmOptsWait = fetch('data/film-options.json').then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => {
      filmOpts = j && Array.isArray(j.styles) && Array.isArray(j.people) ? j : { styles: [], people: [] };
      for (const [, kind] of FILM_CHOICES) if (!Array.isArray(filmOpts[kind])) filmOpts[kind] = [];
      if (current && $('#v-dream').classList.contains('on')) renderDream();
    });
  }
  const filmPick = () => { let p = {}; try { p = JSON.parse(localStorage.getItem(LS_FILM)) || {}; } catch (e) {} return { style: p.style || 'auto', people: p.people || 'auto' }; };
  const optOf = (kind, id) => ((filmOpts || {})[kind] || []).find(o => o.id === id) || null;
  const styleName = id => (id && id !== 'auto' && (optOf('styles', id) || {}).label) || '';
  // [key sent to the server, list in film-options.json, element id, label]
  const FILM_CHOICES = [['place', 'places', 'filmPlace', 'Where it takes place'],
    ['voice', 'voices', 'filmVoice', 'Language of the voices'], ['age', 'ages', 'filmAge', 'Your age'],
    ['gender', 'genders', 'filmGender', 'Your gender'], ['job', 'jobs', 'filmJob', 'Your work']];
  const filmEdits = new Map();  // dream id -> choices changed on the card (kept here too, for when nothing is saved)
  const PERSON_KEYS = ['style', 'people', 'age', 'gender', 'job'];  // about the dreamer, so they carry over
  const savedPicks = () => S.filmPicks || [];
  // What the dreamer chose before for this key: on this dream, else (about the dreamer only) on the dream changed last.
  function savedPick(d, key) {
    const own = savedPicks().find(p => p.dreamId === d.id);
    if (own && own.picks[key]) return own.picks[key];
    if (!PERSON_KEYS.includes(key)) return '';
    const last = savedPicks().find(p => p.picks[key]);
    return last ? last.picks[key] : '';
  }
  function rememberPick(d, picks) {
    if (Store.saveFilmPicks) Store.saveFilmPicks(d.id, picks);
  }
  // The choice this dream starts with: its region and language only (profile age/gender/job stay off unless explicitly set).
  function choiceFromDream(d, key) {
    const kind = (FILM_CHOICES.find(c => c[0] === key) || [])[1];
    if (!kind) return 'auto';
    const v = { place: d.region, voice: d.lang }[key];
    const e = v && (filmOpts[kind] || []).find(o => (o.from || []).includes(v));
    return e ? e.id : 'auto';
  }
  function filmChoiceNow(d, key) {
    const ed = filmEdits.get(d.id) || {}, kind = (FILM_CHOICES.find(c => c[0] === key) || [])[1];
    const saved = savedPick(d, key);
    return ed[key] || (saved && kind && optOf(kind, saved) ? saved : '') || choiceFromDream(d, key);
  }
  // Film style and faces: this dream's choice, else the last one saved, else the last one on this device.
  function filmStyleNow(d, key) {
    const ed = filmEdits.get(d.id) || {}, kind = key === 'style' ? 'styles' : 'people';
    const saved = savedPick(d, key), dev = filmPick()[key];
    return [ed[key], saved, dev].find(v => v && optOf(kind, v)) || 'auto';
  }
  function filmChoices(d) {
    if (!filmOpts) { loadFilmOpts(); return ''; }
    if (!filmOpts.styles.length || !filmOpts.people.length) return '';
    const sel = (id, kind, cur, label) => `<label class="f" for="${id}">${label}</label><select id="${id}">${filmOpts[kind].map(o => `<option value="${esc(o.id)}"${o.id === cur ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select><div class="meta" id="${id}Hint" style="margin-top:4px">${esc((optOf(kind, cur) || filmOpts[kind][0]).hint)}</div>`;
    const ch = ([key, kind, id, label]) => filmOpts[kind].length ? sel(id, kind, optOf(kind, filmChoiceNow(d, key)) ? filmChoiceNow(d, key) : 'auto', label) : '';
    const you = FILM_CHOICES.slice(2).map(([key, kind]) => (optOf(kind, filmChoiceNow(d, key)) || {}).label).filter(l => l && l !== 'Not set');
    return `<div id="filmChoices">${sel('filmStyle', 'styles', filmStyleNow(d, 'style'), 'Film style')}${sel('filmPeople', 'people', filmStyleNow(d, 'people'), 'Faces and people')}
      ${FILM_CHOICES.slice(0, 2).map(ch).join('')}
      <details style="margin-top:12px"><summary class="meta" style="font-size:13px">You in the film${you.length ? ': ' + esc(you.join(' · ')) : ''}</summary>${FILM_CHOICES.slice(2).map(ch).join('')}</details>
      <p class="note">Your dream story always comes first. Style sets the visual look and lighting; region and voices adapt atmosphere and spoken language.</p></div>`;
  }
  function filmChoicesPicked(d) {
    const out = {};
    for (const [key, , id] of FILM_CHOICES) { const el = $('#' + id); out[key] = el ? el.value : filmChoiceNow(d, key); }
    return out;
  }
  // The owner's films while films are closed: 3 steps, and each paid one says its price on the button (20261223150000_own_films.sql).
  const ownFilms = () => { const s = Store.state.filmSettings || {}; return !s.open && !!s.own; };
  const cny = n => (Number(n) || 0).toFixed(2) + ' CNY';
  const videoPrice = p => p.plan_credits ? `about ${cny(p.check)} in money for the check of the film. The video itself uses your plan's Credits (list price ${cny(p.video)}).` : `about ${cny(p.video + p.check)}.`;
  // The questions before a film: what only the dreamer knows, so the film can feel right and not only look right. The
  // film director (Qwen, on the server) asks them one at a time: the first from the dream, the next ones from the last
  // answer. When it can't, the page asks one of its own fixed questions (js/questions.js) instead. Shown on your own
  // dream as soon as it is written, also while films are closed: a dream fades fast.
  // The answers are private and go to the film director only (film_picks.answers).
  const MAX_ASKS = 3;
  const filmTold = new Map();   // dream id -> { question id: text } typed on this page
  const filmFixed = new Map();  // dream id -> ids of the fixed questions this page asked
  const filmRefused = new Map(); // dream id -> ids of the fixed questions the dreamer sent back
  const askWait = new Set();    // dream ids whose next question is on its way
  let askTimer = 0, askDirty = null, renderAfterAsk = false, askLead = '';
  const asksReady = () => !!(S.filmAnswersReady && Store.saveFilmAnswers && filmOpts && window.FilmQuestions);
  const pickOf = d => savedPicks().find(p => p.dreamId === d.id) || {};
  // The questions on the card, in order: answered fixed ones, the director's, then fixed ones asked on this page.
  function filmAsks(d) {
    if (!asksReady()) return [];
    const p = pickOf(d), asked = p.asked || [], fixed = FilmQuestions.forDream(d.text, d.lang, filmOpts.questions);
    const has = (list, id) => list.some(x => x.id === id);
    const old = (p.answers || []).filter(x => !has(asked, x.id)).map(x => ({ id: x.id, q: x.q, hint: (fixed.find(y => y.id === x.id) || {}).hint }));
    const list = old.concat(asked);
    // Not answered yet, or emptied again: the database does not know it, but its field stays while you are on this page.
    const here = fixed.filter(x => !has(list, x.id) && ((filmFixed.get(d.id) || []).includes(x.id) || (filmTold.get(d.id) || {})[x.id] !== undefined));
    return list.concat(here).slice(0, MAX_ASKS);
  }
  function answerNow(d, id) {
    const typed = (filmTold.get(d.id) || {})[id];
    if (typed !== undefined) return typed;
    return ((pickOf(d).answers || []).find(x => x.id === id) || {}).a || '';
  }
  const answersNow = d => filmAsks(d).map(x => ({ id: x.id, q: x.q, a: answerNow(d, x.id).trim() })).filter(x => x.a);
  // A question without an answer that the dreamer can send back, so a new one takes its place: one of the page's own, or
  // the director's last one (its next questions grew out of the earlier ones, so those stay).
  function askOpen(d) {
    const asked = pickOf(d).asked || [];
    return filmAsks(d).filter(x => !answerNow(d, x.id).trim() && !asked.slice(0, -1).some(y => y.id === x.id)).pop() || null;
  }
  const askLabel = d => !filmAsks(d).length ? 'Ask me the first question' : askOpen(d) ? 'Ask me a different question' : 'Next question';
  const askMore = d => filmAsks(d).length < MAX_ASKS || !!askOpen(d);
  // What comes after the last question, so nobody has to guess.
  const askAfter = () => filmHasGo ? 'Next: choose how the film should look, then press the button at the end of this card.'
    : (Store.state.filmSettings || {}).open ? '' : 'There is nothing more to do now: your film director keeps them for the day films open.';
  function filmQuestions(d, lead) {
    if (!asksReady()) return '';
    askLead = lead;
    const asks = filmAsks(d), wait = askWait.has(d.id);
    return `<div id="filmAsk" role="group" aria-labelledby="filmAskT" style="margin-top:12px"><b id="filmAskT">${MAX_ASKS} short questions from your film director</b>
      <p class="meta" style="margin:4px 0 0;font-size:13px">${lead}</p>
      ${asks.map((x, i) => `<label class="f" for="ask_${esc(x.id)}"><span class="meta" style="display:block">Question ${i + 1} of ${MAX_ASKS}</span><span style="color:var(--ink);font-size:15px">${esc(x.q)}</span></label>${x.hint ? `<p class="meta" id="hint_${esc(x.id)}" style="margin:0 0 6px">${esc(x.hint)}</p>` : ''}<textarea id="ask_${esc(x.id)}" data-ask="${esc(x.id)}" maxlength="240" rows="2" style="min-height:66px;field-sizing:content"${x.hint ? ` aria-describedby="hint_${esc(x.id)}"` : ''}>${esc(answerNow(d, x.id))}</textarea>`).join('')}
      <div class="row" style="margin-top:10px${askMore(d) ? '' : ';display:none'}"><button class="btn sm${asks.length ? ' ghost' : ''}" id="askNext"${wait ? ' disabled' : ''}>${askLabel(d)}</button></div>
      <p class="meta" id="askState" role="status" style="margin:6px 0 0;font-size:13px">${wait ? `<span class="live"></span>${!asks.length ? 'The director is reading your dream…' : askOpen(d) ? 'The director is thinking of a different question…' : 'The director is thinking about your answer…'}` : asks.length >= MAX_ASKS ? 'That was the last question. You can still change your answers. ' + askAfter() : ''}</p>
      <p class="note">${asks.length ? '' : 'When you tap the button, this dream goes to the AI film director, and later your answers too: Qwen, by Alibaba Cloud in Beijing. '}Private: nobody else on OneDream sees your answers. <a href="/privacy" target="_blank" rel="noopener">Privacy</a> <b id="filmAskSaved" role="status"></b></p></div>`;
  }
  // Only the questions are drawn again, so everything else you picked or typed on the film card stays as it is.
  function paintQuestions(d) {
    const box = $('#filmAsk'); if (!box || !current || current.id !== d.id) return false;
    box.outerHTML = filmQuestions(d, askLead);
    wireQuestions(d);
    return true;
  }
  async function askNext(d) {
    const before = filmAsks(d), open = askOpen(d);
    if (askWait.has(d.id) || !askMore(d)) return;
    let problem = '';
    askWait.add(d.id); paintQuestions(d);
    try {
      await saveAnswers();
      const fixed = FilmQuestions.forDream(d.text, d.lang, filmOpts.questions);
      const live = !!(open && !fixed.some(x => x.id === open.id)); // one of the director's own: the server takes it back
      const got = Store.nextFilmQuestion ? await Store.nextFilmQuestion(d.id, live ? open.q : '') : false;
      if (open) { // the new question must not start with what was typed and deleted under the old one
        const told = Object.assign({}, filmTold.get(d.id)); delete told[open.id]; filmTold.set(d.id, told);
        if (!live) filmRefused.set(d.id, (filmRefused.get(d.id) || []).concat(open.id));
      }
      if (!got) {
        const no = filmRefused.get(d.id) || [], at = before.length - (open ? 1 : 0);
        const pick = [fixed[at], ...fixed].find(x => x && !no.includes(x.id) && !before.some(y => y.id === x.id));
        if (pick) filmFixed.set(d.id, (filmFixed.get(d.id) || []).concat(pick.id));
        else problem = 'There is no other question right now. You can go on without it.';
      }
      if (open && !live) filmFixed.set(d.id, (filmFixed.get(d.id) || []).filter(id => id !== open.id));
    } catch (e) { problem = (e && e.userMessage) || 'That did not work. Please try again.'; }
    askWait.delete(d.id);
    if (!paintQuestions(d)) return;
    if (problem) { $('#askState').textContent = problem; return; }
    const now = askOpen(d), el = now && !(open && now.q === open.q) && $('#ask_' + now.id);
    if (el) el.focus();
  }
  // Saves what was typed. Throws when it did not work, so a film is never made without the answers on the screen.
  async function saveAnswers() {
    clearTimeout(askTimer);
    const d = askDirty; if (!d) return;
    askDirty = null;
    const say = t => { const el = $('#filmAskSaved'); if (el && current && current.id === d.id) el.textContent = t; };
    try { await Store.saveFilmAnswers(d.id, answersNow(d)); if (!askDirty) say('Saved.'); }
    catch (e) { askDirty = askDirty || d; say('Not saved yet.'); throw e; }
  }
  // A re-render would take the text field away while you type in it, so other people's news waits until you are done.
  const askingNow = () => { const el = document.activeElement; return !!(el && el.dataset && el.dataset.ask); };
  function wireQuestions(d) {
    const box = $('#filmAsk'), next = $('#askNext'); if (!box) return;
    if (next) next.onclick = () => askNext(d);
    box.addEventListener('input', e => {
      if (!e.target.dataset.ask) return;
      if (askDirty && askDirty.id !== d.id) saveAnswers().catch(() => {});
      filmTold.set(d.id, Object.assign({}, filmTold.get(d.id), { [e.target.dataset.ask]: e.target.value }));
      askDirty = d; $('#filmAskSaved').textContent = '';
      const next = $('#askNext'); if (next) { next.textContent = askLabel(d); next.parentElement.style.display = askMore(d) ? '' : 'none'; }
      clearTimeout(askTimer); askTimer = setTimeout(() => saveAnswers().catch(() => {}), 900);
    });
    box.addEventListener('focusout', () => {
      saveAnswers().catch(() => {});
      // Not at once: the field may have lost the focus to a button that is being pressed right now.
      setTimeout(() => { if (renderAfterAsk && !askingNow()) { renderAfterAsk = false; if (current && $('#v-dream').classList.contains('on')) renderDream(); } }, 500);
    });
  }
  let filmTick = 0, filmHasGo = false; // filmHasGo: the card being drawn ends with a start button
  const fmtTimer = sec => {
    const s = Math.max(0, Math.floor(sec || 0)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    const pad = n => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  };
  function filmBox(d) {
    if (!onSite() || !Store.requestFilm) return '';
    loadFilmOpts();
    filmHasGo = false;
    const f = filmOf(d), a = acct(), set = Store.state.filmSettings || {}, own = mine(d);
    const card = inner => `<div class="card" id="filmBox" style="margin-top:10px;border-color:rgba(63,213,200,.45)">${inner}<div id="filmErr" class="err" role="alert"></div></div>`;
    if (f && f.status === 'done') return card(`<video id="filmVid" data-film="${esc(f.id)}" controls playsinline preload="metadata" style="width:100%;aspect-ratio:16/9;border-radius:10px;background:#000;display:block"></video>
      <div class="meta" style="margin-top:6px">Dream film${f.title ? ': <b style="color:var(--ink)">' + esc(f.title) + '</b>' : ''}${styleName(f.style) ? ' · ' + esc(styleName(f.style)) : ''} · ${esc(f.seconds || 20)} s${own && !d.isPublic ? ' · Only you can see it while this dream is private.' : ''}</div>
      <details id="filmStillsWrap" hidden style="margin-top:8px"><summary class="meta" style="font-size:13px;cursor:pointer">Key stills <span id="filmStillsN"></span></summary><div id="filmStills" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px"></div></details>`);
    if (!own) return '';
    if (f && f.status === 'review') {
      const sb = f.storyboard || {}, scenes = Array.isArray(sb.scenes) ? sb.scenes : [], price = ownFilms() && sb.price;
      if (sb.stage === 'storyboard') return card(`<div><b>Your storyboard is ready</b>${f.title ? ' <span class="meta">· ' + esc(f.title) + '</span>' : ''}${styleName(f.style) ? ' <span class="meta">· ' + esc(styleName(f.style)) + '</span>' : ''}</div>
        <p class="note" style="margin:4px 0 8px">Nothing is paid yet. Read it first: the 5 pictures are drawn from these words.</p>
        <div id="filmBoard" style="margin:8px 0;font-size:13px;line-height:1.5">${scenes.map((sc, i) => `<div style="margin:6px 0"><b>Picture ${i + 1} (${esc(sc.seconds || 4)} s):</b> ${esc(sc.from_dream || '')}</div>`).join('')}</div>
        ${price ? `<div class="row" data-primary style="margin-top:10px"><button class="btn sm" id="filmConfirm">Draw the 5 pictures: about ${cny(price.pictures)}</button></div>
        <p class="note" style="margin-top:6px">Paid to Google. If some pictures must be drawn again, it stops at ${cny(price.pictures_most)} at the latest. Then you see the pictures before the video is made.</p>` : ''}
        ${typeof sb.redraws_used === 'number' && sb.redraws_used < 5 ? `<details style="margin-top:8px"><summary class="meta" style="font-size:13px;cursor:pointer">Something off? Get a new storyboard</summary>
          <p class="note" style="margin:6px 0">Change an answer or a choice, then ask again. No money is spent.</p>
          ${filmQuestions(d, 'The new storyboard uses your answers as they are here.')}${filmChoices(d)}
          <div class="row" style="margin-top:8px"><button class="btn sm ghost" id="filmRedraw">Write a new storyboard</button></div></details>` : ''}`);
      const left = price ? 5 - (sb.redraws_used || 0) : typeof sb.redraws_left === 'number' ? sb.redraws_left : 2;
      const rounds = sb.director_rounds || 1, n = scenes.length || 5; // films planned before 22 Dec 2026 have 3 stills
      const gateBits = [`Storyboard checked (${rounds} round${rounds > 1 ? 's' : ''}${sb.critic_score ? ', ' + sb.critic_score + '/5' : ''})`];
      if (sb.visual_score) gateBits.push(`Stills checked (${sb.visual_score}/5)`);
      gateBits.push('No extra dream credit to film');
      return card(`<div><b>Check your ${n} key stills before filming</b>${f.title ? ' <span class="meta">· ' + esc(f.title) + '</span>' : ''}${styleName(f.style) ? ' <span class="meta">· ' + esc(styleName(f.style)) + '</span>' : ''}</div>
        <p class="note" style="margin:4px 0 8px">Inspect the ${n} start frames and scene summaries below. Once you confirm, they animate into your 20-second video.</p>
        <div id="filmStillsWrap" style="margin:8px 0"><div id="filmStills" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px"><span class="meta">Loading ${n} key stills…</span></div></div>
        ${scenes.length ? `<div id="filmScenes" style="margin:8px 0;font-size:13px;line-height:1.45">${scenes.map((sc, idx) => `<div style="margin:4px 0"><b>Act ${idx + 1} (${esc(sc.seconds || 4)} s):</b> ${esc(sc.summary || sc.from_dream || '')}</div>`).join('')}</div>` : ''}
        <div class="meta" style="margin-top:6px">${esc(gateBits.join(' · '))}</div>
        <div class="row" data-primary style="margin-top:10px"><button class="btn sm" id="filmConfirm">Confirm &amp; make 20 s video</button></div>
        ${price ? `<p class="note" style="margin-top:6px">This costs ${videoPrice(price)}</p>` : ''}
        ${left > 0 ? `<details id="filmRedrawWrap" style="margin-top:8px"><summary class="meta" style="font-size:13px;cursor:pointer">Something off in the stills? ${price ? 'Start again from a new storyboard' : `Redraw for free (${left} left)`}</summary>
          <label class="f" for="filmNote">What should change? (optional)</label>
          <textarea id="filmNote" maxlength="400" style="min-height:56px" placeholder="For example: keep the house completely clean in Act 5; show a modern beachfront mansion…"></textarea>
          ${asksReady() ? `<details id="filmAskWrap" style="margin-top:8px"><summary class="meta" style="font-size:13px;cursor:pointer">Your answers about the dream (${answersNow(d).length} of ${MAX_ASKS})</summary>${filmQuestions(d, 'If the feeling is wrong, say more here. The new stills use it.')}</details>` : ''}
          <details style="margin-top:8px"><summary class="meta" style="font-size:13px;cursor:pointer">Change style or choices</summary>${filmChoices(d)}</details>
          <div class="row" style="margin-top:8px"><button class="btn sm ghost" id="filmRedraw">${price ? 'Write a new storyboard' : `Redraw storyboard &amp; stills (${left} free left)`}</button></div>
          ${price ? '<p class="note" style="margin-top:6px">The new storyboard costs no money. New pictures do: you see their price first.</p>' : ''}
        </details>` : `<p class="note" style="margin-top:8px">Both free redraws used on this film. Confirm above to film the 20-second video.</p>`}`);
    }
    if (f && (f.status === 'queued' || f.status === 'running')) return card(`<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap"><span><b>Your dream film is being made</b>${styleName(f.style) ? ' <span class="meta">· ' + esc(styleName(f.style)) + '</span>' : ''}</span><span id="filmTimer" class="meta" style="font-variant-numeric:tabular-nums;font-weight:600;color:var(--ink)"></span></div>
      <p class="meta" style="margin:6px 0"><span class="live"></span>${f.status === 'queued' ? (f.step === 'clips' ? 'Confirmed — in line to film your 20 s video.' : f.step === 'stills' ? 'Confirmed — in line to draw your 5 pictures.' : ownFilms() ? 'In line. The director starts soon.' : 'In line. Building storyboard & 5 key stills soon.') : esc(FILM_STEPS[f.step] || 'Starting…')}</p>
      <div id="filmStillsWrap" hidden style="margin:8px 0 4px"><div class="meta" style="margin-bottom:4px">Key stills confirmed — animating into your 20 s film…</div><div id="filmStills" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px"></div></div>
      <p class="note">${f.step === 'clips' || f.step === 'join' || f.step === 'upload' ? 'Video filming takes about 6–8 minutes.' : ownFilms() ? (f.step === 'stills' ? 'The pictures take about 3 minutes.' : 'The storyboard takes about 4 minutes. Then you read it and see the price of the pictures.') : 'Storyboard & 5 key stills take about 4 minutes; then you check them before video filming starts.'} You can leave this page: updates appear here automatically.${studioResting() ? ' The film studio is resting right now, so it may take longer.' : ''}</p>`);
    if (f && f.status === 'failed') return card(f.tries < 3
      ? '<b>This film did not work out</b><p class="note">Something went wrong while making it. Trying again is free: it does not use another dream video.</p><button class="btn sm" id="filmGo">Try again</button>'
      : '<b>This film did not work out</b><p class="note">It failed 3 times, so we stopped. Your dream video is kept on this dream while we look into it.</p>');
    if (ownFilms()) {
      filmHasGo = true;
      return card(`<b>Make this dream into a film</b><p class="note">A 20-second film of your dream, seen through your own eyes. Films are closed for everybody else.</p>
        <ol class="note" style="margin:6px 0 0;padding-left:20px"><li>The director writes the storyboard. No money is spent.</li><li>You read it and see the price of the 5 pictures.</li><li>You check the pictures and see the price of the video.</li></ol>
        ${filmQuestions(d, 'Only you know this dream. The director asks one question at a time, each one from what you just said. No answer is wrong. Please don\'t guess: if you don\'t remember, ask for a different question. Write in any language.')}${filmChoices(d)}
        <div class="row" style="margin-top:10px"><button class="btn sm" id="filmGo">Start: write my storyboard</button></div>
        <p class="note">This sends the dream, your answers and your choices to Alibaba Cloud. <a href="/privacy" target="_blank" rel="noopener">Privacy</a></p>`);
    }
    if (!set.open) return card('<b>Dream film</b><p class="note">Soon you can turn this dream into a 20-second film, seen through your own eyes. Your first one is free.</p>' + filmQuestions(d, 'Answer them now, while you still remember. The director asks one question at a time, each one from what you just said. No answer is wrong. Please don\'t guess: if you don\'t remember, ask for a different question. Write in any language.'));
    filmHasGo = !!(a && a.credits > 0);
    if (!a || a.credits < 1) return card('<b>Dream film</b><p class="note">You have no dreams left to make into films. <a href="/buy">Get more dreams</a>: 5 for $6.99 or 8 for $9.99.</p>');
    return card(`<b>Make this dream into a film</b><p class="note">A 20-second film of your dream, seen through your own eyes. First we draw &amp; check 5 key stills for you to confirm, then animate the 20 s video. Uses 1 dream video (you have ${esc(a.credits)}).</p><p class="note">To make it, we send this dream's words and your choices to Alibaba Cloud and Google. <a href="/privacy" target="_blank" rel="noopener">Privacy</a></p>${filmQuestions(d, 'Only you know this dream. The director asks one question at a time, each one from what you just said. No answer is wrong. Please don\'t guess: if you don\'t remember, ask for a different question. Write in any language.')}${filmChoices(d)}<div class="row" style="margin-top:10px"><button class="btn sm" id="filmGo">Make my dream film</button></div>`);
  }
  function wireFilm(d, keepVid) {
    clearInterval(filmTick); filmTick = 0;
    wireQuestions(d);
    const f = filmOf(d), go = $('#filmGo'), confBtn = $('#filmConfirm'), redrawBtn = $('#filmRedraw'), vid = $('#filmVid'), stillsBox = $('#filmStills'), stillsWrap = $('#filmStillsWrap'), timerEl = $('#filmTimer');
    if (timerEl && f && (f.status === 'queued' || f.status === 'running')) {
      const t0 = Date.parse(f.createdAt || '') || Date.now();
      const s0 = Date.parse(f.updatedAt || '') || t0;
      const paint = () => {
        if (!document.body.contains(timerEl)) { clearInterval(filmTick); filmTick = 0; return; }
        const total = fmtTimer((Date.now() - t0) / 1000);
        timerEl.textContent = f.status === 'running' && f.step ? `⏱ ${total} · step ${fmtTimer((Date.now() - s0) / 1000)}` : `⏱ ${total}`;
      };
      paint();
      filmTick = setInterval(paint, 1000);
    }
    // A changed choice is kept for this dream and quietly saved, so the card starts from it next time.
    const keep = (key, v) => { filmEdits.set(d.id, Object.assign({}, filmEdits.get(d.id), { [key]: v })); rememberPick(d, { [key]: v }); };
    if (stillsBox && stillsWrap && f && Store.filmStills && (f.status === 'done' || f.status === 'review' || (f.status === 'queued' && f.step === 'clips') || (f.status === 'running' && ['clips', 'join', 'upload'].includes(f.step)))) {
      Store.filmStills(f).then(list => {
        if (!list || !list.length) return;
        stillsBox.innerHTML = list.map((s, idx) => `<a href="${esc(s.url)}" target="_blank" rel="noopener"><img src="${esc(s.url)}" alt="Key still ${idx + 1}" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:6px;display:block;border:1px solid rgba(138,90,59,.35)"></a>`).join('');
        if ($('#filmStillsN')) $('#filmStillsN').textContent = `(${list.length})`;
        stillsWrap.hidden = false;
      }).catch(() => {});
    }
    const board = $('#filmBoard');
    if (board && Store.filmBoard) Store.filmBoard(d.id).then(b => {
      if (!b || !Array.isArray(b.scenes) || !b.scenes.length || !document.body.contains(board)) return;
      board.innerHTML = b.scenes.map((s, i) => `<div style="margin:8px 0"><b>Picture ${i + 1} (${esc(s.seconds || 4)} s)</b> ${esc(s.picture)}${s.sound ? `<div class="meta">You hear: ${esc(s.sound)}</div>` : ''}${s.feeling ? `<div class="meta">You feel: ${esc(s.feeling)}</div>` : ''}</div>`).join('');
    }).catch(() => {});
    if (vid && keepVid && keepVid.dataset.film === vid.dataset.film && keepVid.src) { vid.replaceWith(keepVid); return; }
    if (vid && f) Store.filmUrls(f).then(u => { if (u.poster) vid.poster = u.poster; if (u.video) vid.src = u.video; else $('#filmErr').textContent = 'The film could not be loaded. Please reload the page.'; }).catch(() => {});
    for (const [id, kind, key] of [['filmStyle', 'styles', 'style'], ['filmPeople', 'people', 'people']]) {
      const el = $('#' + id);
      if (el) el.onchange = () => {
        const p = Object.assign(filmPick(), { [key]: el.value });
        try { localStorage.setItem(LS_FILM, JSON.stringify(p)); } catch (x) {}
        keep(key, el.value);
        const h = $('#' + id + 'Hint'), o = optOf(kind, el.value); if (h && o) h.textContent = o.hint;
      };
    }
    for (const [key, kind, id] of FILM_CHOICES) {
      const el = $('#' + id);
      if (el) el.onchange = () => { keep(key, el.value); const h = $('#' + id + 'Hint'), o = optOf(kind, el.value); if (h && o) h.textContent = o.hint; };
    }
    if (confBtn && Store.confirmFilm) confBtn.onclick = async () => {
      confBtn.disabled = true;
      if (redrawBtn) redrawBtn.disabled = true;
      try { await Store.confirmFilm(d.id, (f && f.storyboard || {}).stage); } catch (e) { const el = $('#filmErr'); if (el) el.textContent = (e && e.userMessage) || 'That did not work. Please try again.'; confBtn.disabled = false; if (redrawBtn) redrawBtn.disabled = false; }
    };
    if (redrawBtn && Store.redrawFilm) redrawBtn.onclick = async () => {
      const note = (($('#filmNote') || {}).value || '').trim();
      const opts = { note };
      if ($('#filmStyle')) opts.style = $('#filmStyle').value || 'auto';
      if ($('#filmPeople')) opts.people = $('#filmPeople').value || 'auto';
      if ($('#filmPlace')) opts.choices = filmChoicesPicked(d);
      redrawBtn.disabled = true;
      if (confBtn) confBtn.disabled = true;
      try { await saveAnswers(); await Store.redrawFilm(d.id, opts); } catch (e) { const el = $('#filmErr'); if (el) el.textContent = (e && e.userMessage) || 'That did not work. Please try again.'; redrawBtn.disabled = false; if (confBtn) confBtn.disabled = false; }
    };
    if (go) go.onclick = async () => {
      const a = acct(), retry = f && f.status === 'failed';
      const pick = retry ? {} : { style: ($('#filmStyle') || {}).value || 'auto', people: ($('#filmPeople') || {}).value || 'auto', choices: filmChoicesPicked(d) };
      const named = retry ? [] : FILM_CHOICES.map(([key, kind]) => pick.choices[key] !== 'auto' && (optOf(kind, pick.choices[key]) || {}).label).filter(Boolean);
      const chosen = retry ? '' : `\nStyle: ${(optOf('styles', pick.style) || { label: '梦境自动判断' }).label}. Faces and people: ${(optOf('people', pick.people) || { label: 'Like where I live' }).label}.${named.length ? '\nAlso: ' + named.join(', ') + '.' : ''}`;
      if (!retry && !ownFilms() && !confirm(`Make a 20-second film of this dream?${chosen}\nFirst we draw 5 key stills for you to confirm, then animate the 20 s video. It uses 1 dream video (you have ${a ? a.credits : 0}).`)) return;
      go.disabled = true;
      try { await saveAnswers(); await Store.requestFilm(d.id, pick); } catch (e) { const el = $('#filmErr'); if (el) el.textContent = (e && e.userMessage) || 'That did not work. Please try again.'; go.disabled = false; }
    };
  }

  // ---------- Data ----------
  let mock = [], all = [], byId = new Map(), lastQuery = null, current = null;
  const S = Store.state;
  const likeCount = d => Store.likeTotal ? Store.likeTotal(d) : (d.likes || 0) + S.likes.filter(l => l.dreamId === d.id).length;
  const iLiked = d => S.likes.some(l => l.dreamId === d.id && l.uid === S.uid);
  const mine = d => d.authorId === S.uid;
  const myDreams = () => S.dreams.filter(mine).sort((a, b) => b.ts.localeCompare(a.ts));
  const linksOf = d => S.links.filter(l => l.from === d.id || l.to === d.id);

  function rebuild() {
    const user = S.dreams.filter(d => d && d.text && isFinite(d.lat) && isFinite(d.lon)).map(d => Object.assign({}, d, { mine: mine(d) }));
    all = mock.concat(user);
    byId = new Map(all.map(d => [d.id, d]));
    Globe.setDreams(all, d => colorHex(d.color));
    refreshPulse();
  }

  // ---------- Tabs ----------
  const views = ['discover', 'share', 'same', 'kb', 'health', 'me', 'dream', 'place'];
  let prevView = 'discover';
  function show(v) {
    if (v !== 'dream') prevView = v;
    for (const x of views) $('#v-' + x).classList.toggle('on', x === v);
    document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === v));
    $('#v-' + v).scrollTop = 0;
    if (v === 'share') { renderSiteBox(); paintCompSpot(); }
    if (v === 'me') renderMe();
    if (v === 'kb' && !$('#v-kb').innerHTML) renderKB();
    if (v === 'health' && !$('#v-health').innerHTML) renderHealth();
    if (v === 'discover') runDiscover();
    if (v === 'place') { focusPlace(); return; }
    if (v !== 'dream' && v !== 'same') { Globe.mark(null); Globe.popToons([]); if (v !== 'discover') { Globe.setArcs([]); Globe.focus(null); } }
  }
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => show(b.dataset.v)));

  // ---------- Dream list item ----------
  function item(d, score, extra) {
    const s = shown(d);
    const hs = Match.health(d);
    const sym0 = (d.symbols || [])[0];
    const film = filmOf(d), fst = (film || {}).status;
    const ftag = fst === 'done' ? '<span style="color:var(--teal)">▶ film</span>'
      : d.mine && fst === 'review' ? `<span style="color:var(--gold)">✦ ${filmWaits(film)}</span>`
      : d.mine && (fst === 'queued' || fst === 'running') ? '<span style="color:var(--teal)">⏱ making film</span>' : '';
    return `<div class="card click li" data-open="${esc(d.id)}" tabindex="0" role="button">${sym0 ? Toons.dreamling(sym0, 46, { still: true }) : Toons.avatar(d.author, 46)}<div class="body">
      <div class="meta">${flagTag(d.country)}${esc(d.city)}, ${esc(d.country)} · ${esc(ago(d.ts))} · ${esc(P.LANG_NAMES[d.lang] || d.lang || '')}${score != null ? ` · <span class="score">${Math.round(score * 100)}% same</span>` : ''}${extra || ''}${d.mine ? ' · <b style="color:var(--gold)">yours</b>' : ''}</div>
      <div class="txt">${esc(s.text.length > 220 ? s.text.slice(0, 220) + '…' : s.text)}</div>
      <div class="meta">${(d.symbols || []).map(x => `<span class="chip sym" style="padding:2px 8px;min-height:0">${esc(symName(x))}</span>`).join('')}${(d.count || 1) > 1 ? `<span>dreamt ${esc(d.count)}×</span>` : ''}<span>♥ ${likeCount(d)}</span>${ftag}${hs.length ? '<span style="color:var(--rose)">health note</span>' : ''}</div>
    </div></div>`;
  }
  document.addEventListener('click', e => { const o = e.target.closest('[data-open]'); if (o) openDream(byId.get(o.dataset.open)); const k = e.target.closest('[data-kb]'); if (k) openKB(k.dataset.kb); const h = e.target.closest('[data-health]'); if (h) openHealth(h.dataset.health); });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-open]')) openDream(byId.get(e.target.dataset.open)); });

  // ---------- Discover / search ----------
  const regions = [...new Set()];
  function fillFilters() {
    const rs = [...new Set(mock.map(d => d.region))].sort();
    $('#fRegion').innerHTML = '<option value="">All regions</option>' + rs.map(r => `<option>${esc(r)}</option>`).join('');
    $('#fAge').innerHTML = '<option value="">Any age</option>' + AGES.map(a => `<option>${esc(a)}</option>`).join('');
    $('#fGender').innerHTML = '<option value="">Any gender</option>' + GENDERS.filter(g => g !== 'Prefer not to say').map(a => `<option>${esc(a)}</option>`).join('');
    $('#fJob').innerHTML = '<option value="">Any job</option>' + JOBS.map(a => `<option>${esc(a)}</option>`).join('');
    $('#fLang').innerHTML = '<option value="">All languages</option>' + P.LANGS.map(l => `<option value="${l}">${esc(P.LANG_NAMES[l])}</option>`).join('');
  }
  // The filters stay folded under one quiet "Filters" line, so the dreams below keep the focus.
  // Active filters show as small chips; × on a chip removes that filter.
  const FILTERS = [['fRegion', v => v], ['fLang', v => P.LANG_NAMES[v] || v], ['fAge', v => 'Age ' + v], ['fGender', v => v], ['fJob', v => v]];
  function renderFilterChips() {
    const on = FILTERS.filter(([id]) => $('#' + id).value).map(([id, name]) => [id, name($('#' + id).value), '']);
    if ($('#fRec').checked) on.push(['fRec', 'Recurring', '']);
    // A region read from the words says so on its chip (it used to be a sentence of its own above the list).
    const r = on.find(c => c[0] === 'fRegion');
    if (r && regionHit && regionAuto === $('#fRegion').value) { r[1] += ` · from “${regionHit.raw}”`; r[2] = `Only dreamers in ${regionAuto}, because you wrote “${regionHit.raw}”. Tap × to search everywhere.`; }
    $('#fChips').innerHTML = on.map(([id, label, tip]) => `<span class="fchip"${tip ? ` title="${esc(tip)}"` : ''}>${esc(label)}<button type="button" data-unfilter="${id}" aria-label="Remove filter ${esc(label)}">×</button></span>`).join('');
    $('#fToggle').textContent = on.length ? `Filters · ${on.length}` : 'Filters';
  }
  $('#fToggle').onclick = () => { const p = $('#fPanel'); p.hidden = !p.hidden; $('#fToggle').setAttribute('aria-expanded', String(!p.hidden)); };
  // Removing the region (or all filters) also sets aside a place read from the words,
  // so the region does not jump back on the next key press.
  const skipPlace = () => { const q = $('#q').value.trim(), h = regionHit || (q && window.Places ? Places.pick(q) : null); if (h) regionSkip = h.label; };
  const unfilter = id => { if (id === 'fRegion') skipPlace(); const el = $('#' + id); if (id === 'fRec') el.checked = false; else el.value = ''; el.dispatchEvent(new Event('change')); };
  $('#fChips').addEventListener('click', e => { const b = e.target.closest('[data-unfilter]'); if (b) unfilter(b.dataset.unfilter); });
  $('#fClear').onclick = () => { skipPlace(); FILTERS.forEach(([id]) => { $('#' + id).value = ''; }); $('#fRec').checked = false; $('#fRegion').dispatchEvent(new Event('change')); };
  let qTimer = 0;
  ['#q', '#fRegion', '#fLang', '#fRec', '#fAge', '#fGender', '#fJob'].forEach(s => $(s).addEventListener(s === '#q' ? 'input' : 'change', () => { clearTimeout(qTimer); qTimer = setTimeout(runDiscover, 200); }));
  // A place in the search words sets the region, the way the symbols are read from them:
  // "teeth falling out in Tokyo" searches East Asia. A region picked by hand always wins,
  // and × on its chip sets that place aside until the words change.
  let regionAuto = '', regionHit = null, regionSkip = '';
  $('#fRegion').addEventListener('change', () => { regionAuto = ''; regionHit = null; });
  function autoRegion(q) {
    const sel = $('#fRegion');
    if (!q) regionSkip = '';
    if (sel.value && !regionAuto) return;
    const hit = q ? Places.pick(q) : null;
    const c = hit && hit.city ? CITIES.find(x => x.city === hit.city) : null;
    const r = hit && hit.label !== regionSkip ? (c ? c.region : hit.region) : '';
    const ok = !!r && [...sel.options].some(o => o.value === r);
    sel.value = ok ? r : ''; regionAuto = ok ? r : ''; regionHit = ok ? hit : null;
  }
  function filtered() {
    const r = $('#fRegion').value, l = $('#fLang').value, rec = $('#fRec').checked, a = $('#fAge').value, g = $('#fGender').value, j = $('#fJob').value;
    return all.filter(d => (!r || d.region === r) && (!l || d.lang === l) && (!rec || (d.count || 1) > 1) && (!a || d.age === a) && (!g || d.gender === g) && (!j || d.job === j));
  }
  const TIPS = ['Hi, I\'m Pip, the dream moth! Every little flag on this world holds the dreams of one country. Tap one to peek inside.', 'Psst… type a dream below and I\'ll find everyone who dreamt the same thing.', 'Did you know? Being chased is the most common dream on Earth.', 'Share last night\'s dream and watch the golden threads connect you to the world.', 'Drag the Earth to spin it. Scroll or pinch to zoom in.'];
  let tipI = 0;
  function renderHost() { $('#host').innerHTML = Toons.pip(64) + `<div class="bubble">${esc(TIPS[tipI % TIPS.length])}</div>`; }
  setInterval(() => { tipI++; if ($('#v-discover').classList.contains('on')) renderHost(); }, 9000);
  function runDiscover() {
    const q = $('#q').value.trim(); autoRegion(q); renderFilterChips(); const pool = filtered(); const out = $('#discoverOut');
    let res, head;
    if (q) {
      const t = Match.tag(q); const qd = Object.assign({ id: '_q', text: q }, t);
      res = Match.rank(qd, pool, { min: t.symbols.length ? 0.2 : 0.05, limit: 60 });
      head = `<p class="lead" style="margin-top:14px"><b class="big">${res.length >= 60 ? '60+' : res.length}</b> dreamers had a dream like this${t.symbols.length ? ' (' + t.symbols.map(symName).join(', ') + ')' : ''}.</p>`;
      Globe.focus(new Map(res.map(x => [x.d.id, Math.min(1, x.sc * 1.4)])), true);
      Globe.setArcs([]);
      out.innerHTML = head + (res.length ? res.slice(0, 40).map(x => item(x.d, x.sc)).join('') : '<p class="lead">No match yet. Be the first to share this dream.</p>');
      if (res[0]) Globe.flyTo(res[0].d.lat, res[0].d.lon, 3.6);
    } else {
      const recent = pool.slice().sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 30);
      Globe.focus(pool.length === all.length ? null : new Map(pool.map(d => [d.id, 0.2])), true);
      out.innerHTML = `<h3 style="margin:16px 0 4px">This week on Earth</h3>${weekStats()}<h3 style="margin:16px 0 4px">Latest dreams</h3>` + recent.map(d => item(d)).join('');
    }
  }
  function weekStats() {
    const wk = all.filter(d => Date.now() - Date.parse(d.ts) < 7 * 864e5);
    const c = {}; wk.forEach(d => (d.symbols || []).forEach(s => c[s] = (c[s] || 0) + 1));
    const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const max = top[0] ? top[0][1] : 1;
    return top.map(([s, n]) => `<div data-kb="${esc(s)}" style="cursor:pointer;margin:6px 0;display:flex;gap:8px;align-items:center">${Toons.dreamling(s, 34, { still: true })}<div style="flex:1"><div class="meta" style="justify-content:space-between"><span>${n} people dreamt of <b style="color:var(--ink)">${esc(symName(s).toLowerCase())}</b></span></div><div style="height:6px;border-radius:3px;background:linear-gradient(90deg,var(--teal),var(--gold));width:${(n / max * 100).toFixed(0)}%;opacity:.8"></div></div></div>`).join('');
  }
  function refreshPulse() {
    const day = all.filter(d => Date.now() - Date.parse(d.ts) < 864e5).length;
    const countries = new Set(all.map(d => d.country)).size;
    $('#pulse').innerHTML = `<b>${all.length.toLocaleString()}</b> dreams from <b>${countries}</b> countries · <b>${day}</b> in the last 24 hours. Drag to turn the Earth; click a flag to read the dreams from there.`;
  }

  // ---------- Dream detail ----------
  async function openDream(d) {
    if (!d) return; current = d; show('dream'); markSeen(d);
    Globe.mark(d); Globe.flyTo(d.lat, d.lon, 3.3); Globe.popToons([d]);
    renderDream();
  }
  function renderDream() {
    const d = current; if (!d) return;
    const s = shown(d); const hs = Match.health(d);
    const sim = Match.rank(d, all, { min: 0.3, limit: 6 });
    const links = linksOf(d);
    const cm = S.comments.filter(c => c.dreamId === d.id).sort((a, b) => a.ts.localeCompare(b.ts));
    const mineList = myDreams().filter(x => x.id !== d.id);
    Globe.focus(new Map([[d.id, 1], ...sim.map(x => [x.d.id, 0.5])]), false);
    Globe.setArcs(sim.map(x => [d, x.d, '#2F6F8F', x.sc]).concat(links.map(l => [byId.get(l.from), byId.get(l.to), '#B8862B', 1]).filter(a => a[0] && a[1])));
    const keepVid = $('#filmVid');
    $('#v-dream').innerHTML = `
      <button class="back" id="back">← Back</button>
      ${DreamWalk.slot(walkSpec(d, s.text))}
      <div class="meta" style="margin-top:10px"><span class="who">${Toons.avatar(d.author, 26)}<b style="color:var(--ink)">${esc(d.author || 'Anonymous dreamer')}</b></span>${profLine(d) ? ` · ${esc(profLine(d))}` : ''} · ${esc(d.city)}, ${esc(d.country)} · ${esc(ago(d.ts))}</div>
      <p class="txt" style="font-size:17px" id="dText">${esc(s.text)}</p>
      ${s.tr ? `<details class="note"><summary>Translated from ${esc(P.LANG_NAMES[d.lang] || d.lang)}. Show original</summary><p class="txt" lang="${esc(d.lang)}">${esc(d.text)}</p></details>` : ''}
      ${s.need && readLang !== 'orig' ? `<p class="note" id="trLine">${sample ? 'Translating…' : `Written in ${esc(P.LANG_NAMES[d.lang] || d.lang)}. <a style="color:var(--teal)" href="https://translate.google.com/?sl=auto&tl=${esc(readLang)}&text=${encodeURIComponent(d.text.slice(0, 1500))}&op=translate">Translate</a>`}</p>` : ''}
      <div id="dSpot"></div>
      ${filmBox(d)}
      <div class="row" style="margin:10px 0">
        <button class="iconbtn" id="like" aria-pressed="${iLiked(d)}">${ICON.heart} <span>${likeCount(d)}</span></button>
        <button class="iconbtn" id="sameBtn">${ICON.same} Same dream</button>
        <button class="iconbtn" id="connBtn" title="Connect to one of your dreams">${ICON.link} Connect</button>
        ${!mine(d) && !(onSite() && d.mock) ? `<button class="iconbtn" id="msgBtn">${ICON.msg} Message</button>` : ''}
      </div>
      <div id="connBox" hidden class="card"><label class="f" style="margin-top:0" for="connSel">Connect this dream to one of your dreams</label>
        ${mineList.length ? `<select id="connSel">${mineList.map(x => `<option value="${esc(x.id)}">${esc(shown(x).text.slice(0, 60))}… (${esc(ago(x.ts))})</option>`).join('')}</select><div class="row" style="margin-top:8px"><button class="btn sm" id="connGo">Connect</button></div>` : '<p class="lead">You have not shared a dream yet. Share one first, then connect it here.</p>'}</div>
      <div id="msgBox" hidden class="card"><label class="f" style="margin-top:0" for="msgTxt">Message to ${esc(d.author || 'the dreamer')}</label><textarea id="msgTxt" maxlength="500" style="min-height:70px" placeholder="I had this dream too…"></textarea><div class="row" style="margin-top:8px"><button class="btn sm" id="msgGo">Send</button></div><p class="note">Messages appear in the dreamer's "Me" tab. Be kind; do not share contact details.</p></div>
      <div class="counter" title="How many times the dreamer has had this dream">Dreamt <b>${esc(d.count || 1)}</b> time${(d.count || 1) > 1 ? 's' : ''}${mine(d) ? ' <button class="btn sm ghost" id="again">I had it again +1</button>' : ''}</div>
      ${onSite() && mine(d) ? `<div class="row" style="margin-top:10px"><span class="meta">${d.isPublic ? 'Public: everyone can see it on the globe.' : 'Private: only you can see it.'}</span><button class="btn sm ghost" id="visBtn">${d.isPublic ? 'Make private' : 'Make public'}</button><button class="btn sm ghost" id="delBtn">Delete</button></div>` : ''}
      ${(d.symbols || [])[0] && Toons.DREAMLINGS[d.symbols[0]] ? `<div class="meet">${Toons.dreamling(d.symbols[0], 56)}<div>This dream's Dreamling is <b>${esc(Toons.DREAMLINGS[d.symbols[0]].name)}</b>, ${esc(Toons.DREAMLINGS[d.symbols[0]].line)}.<br><a href="#" data-kb="${esc(d.symbols[0])}" style="color:var(--teal)">What ${esc(symName(d.symbols[0]).toLowerCase())} means around the world</a></div></div>` : ''}
      <h3 style="margin:16px 0 6px">Dream stage</h3>
      <div class="chips">${(d.symbols || []).map(x => `<button class="chip sym" data-kb="${esc(x)}">${esc(symName(x))}</button>`).join('')}${(d.figures || []).map(x => `<span class="chip">${esc(x)}</span>`).join('')}${(d.objects || []).map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>
      <div class="meta" style="margin-top:6px">Feeling: ${esc((d.feelings || []).join(', ') || 'not set')} · Weather: ${esc(d.weather || 'not set')}</div>
      ${hs.length ? `<div class="warn"><b>Health notes</b> (general information, not medical advice)<div class="chips" style="margin-top:6px">${hs.map(h => `<button class="chip health" data-health="${esc(h.id)}">${esc(h.title)}</button>`).join('')}</div></div>` : ''}
      ${links.length ? `<h3 style="margin:16px 0 6px">Connected dreams</h3>${links.map(l => { const o = byId.get(l.from === d.id ? l.to : l.from); return o ? item(o) : ''; }).join('')}` : ''}
      <h3 style="margin:16px 0 6px">Dreamers with a similar dream</h3>
      ${sim.length ? sim.map(x => item(x.d, x.sc)).join('') : '<p class="lead">No close match yet.</p>'}
      <h3 style="margin:16px 0 6px">Comments (${cm.length})</h3>
      ${cm.map(c => `<div class="cmt"><div class="meta"><span class="who">${Toons.avatar(c.author, 22)}<b style="color:var(--ink)">${esc(c.author)}</b></span> · ${esc(ago(c.ts))}</div>${esc(c.text)}</div>`).join('') || '<p class="lead">No comments yet.</p>'}
      ${onSite() && !acct() ? '<button class="btn sm" data-login style="margin-top:8px">Sign in to comment</button>' : S.canWrite ? `<textarea id="cmTxt" maxlength="400" style="min-height:60px;margin-top:8px" placeholder="Say something kind…"></textarea><div class="row" style="margin-top:8px"><button class="btn sm" id="cmGo">Comment as ${esc(S.nick)}</button></div>` : '<p class="note">You can read here, but your access does not allow posting.</p>'}
      <div id="dErr" class="err" role="alert"></div>`;
    wireFilm(d, keepVid);
    paintDreamSpot(d);
    const err = m => { $('#dErr').textContent = m; };
    const guard = fn => async () => { try { await fn(); } catch (e) { err(e && e.userMessage ? e.userMessage : e && e.code === 'quota_exceeded' ? 'The shared space is full right now.' : 'That did not save. Please try again.'); } };
    $('#back').onclick = () => { current = null; show(prevView); };
    $('#like').onclick = guard(async () => { await Store.toggleLike(d.id); });
    $('#sameBtn').onclick = () => showSame(d);
    $('#connBtn').onclick = () => { $('#connBox').hidden = !$('#connBox').hidden; };
    if ($('#connGo')) $('#connGo').onclick = guard(async () => { const to = $('#connSel').value; if (to && !S.links.some(l => (l.from === to && l.to === d.id) || (l.to === to && l.from === d.id))) await Store.connectDreams(to, d.id); });
    if ($('#msgBtn')) $('#msgBtn').onclick = () => { $('#msgBox').hidden = !$('#msgBox').hidden; };
    if ($('#msgGo')) $('#msgGo').onclick = guard(async () => { const t = $('#msgTxt').value.trim(); const bad = check(t); if (bad) return err(bad); if (t) { await Store.message(d, t); $('#msgBox').innerHTML = '<p class="lead">Message sent.</p>'; } });
    if ($('#again')) $('#again').onclick = guard(async () => { await Store.bumpCount(S.dreams.find(x => x.id === d.id)); });
    if ($('#visBtn')) $('#visBtn').onclick = guard(async () => { await Store.setPublic(d.id, !d.isPublic); });
    if ($('#delBtn')) $('#delBtn').onclick = guard(async () => { if (!confirm('Delete this dream for good? Its comments, likes and links go too.')) return; const id = d.id; current = null; await Store.deleteDream(id); show(prevView); });
    if ($('#cmGo')) $('#cmGo').onclick = guard(async () => { const t = $('#cmTxt').value.trim(); const bad = check(t); if (bad) return err(bad); if (t) await Store.comment(d.id, t); });
    if (!d.p && !(d.script && d.script.beats) && sample && !scriptCache.has(s.text)) buildScript(s.text).then(sc => { const el = $('#v-dream .dwslot'); if (sc && current === d && el) DreamWalk.setSlot(el, walkSpec(d, s.text)); });
    if (s.need && sample && readLang !== 'orig') translate(d).then(t => { if (current === d && t) renderDream(); }).catch(() => { const l = $('#trLine'); if (l) l.textContent = 'Translation is not available right now.'; });
  }

  // ---------- Same dream ----------
  // A small recommender (js/recs.js): how alike the dreams are, plus what people do (likes, comments,
  // connections and opened dreams), with a choice of sort. The header counts only the dreams that are alike.
  const LS_SORT = 'owod.sameSort', LS_SEEN = 'owod.seen';
  let sameSort = (() => { try { const v = localStorage.getItem(LS_SORT); if (Recs.SORTS.some(x => x.id === v)) return v; } catch (e) {} return 'best'; })();
  const seen = new Set((() => { try { return JSON.parse(localStorage.getItem(LS_SEEN)) || []; } catch (e) { return []; } })());
  function markSeen(d) {
    if (!d || !d.id || d.id === '_q') return;
    if (Store.noteView && !mine(d)) Store.noteView(d.id);
    seen.delete(d.id); seen.add(d.id);
    try { localStorage.setItem(LS_SEEN, JSON.stringify([...seen].slice(-400))); } catch (e) { /* storage full or blocked */ }
  }
  // What people do: the database answers on the website; elsewhere every like and comment is in the browser.
  function peopleFor(d) {
    if (onSite()) return Store.sameNeighbors ? Store.sameNeighbors(d.id).catch(() => null) : Promise.resolve(null);
    return Promise.resolve(Recs.neighbors(Recs.eventsFrom(S), d.id, S.uid));
  }
  let samePeople = null;
  function whoStats(res) {
    if (res.length < 5) return '';
    const top = key => { const c = {}; res.forEach(x => { const v = x.d[key]; if (v && v !== 'Prefer not to say') c[v] = (c[v] || 0) + 1; }); const e = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return e ? [e[0], Math.round(e[1] / res.length * 100)] : null; };
    const a = top('age'), j = top('job');
    const parts = [a && `${a[1]}% are aged <b style="color:var(--ink)">${esc(a[0])}</b>`, j && `the most common job is <b style="color:var(--ink)">${esc(j[0].toLowerCase())}</b>`].filter(Boolean);
    return parts.length ? `<p class="note">Among them, ${parts.join('; ')}.</p>` : '';
  }
  function showSame(d) {
    lastQuery = d; current = null; samePeople = null;
    const res = Recs.recommend(d, all, { likes: likeCount }).filter(x => x.alike);
    const regionsHit = new Set(res.map(x => x.d.country)).size;
    show('same');
    Globe.mark(d); Globe.flyTo(d.lat, d.lon, 4.6); Globe.popToons([d].concat(Recs.sort(res, 'alike').slice(0, 6).map(x => x.d)));
    const sym = (d.symbols || [])[0];
    const symCount = sym ? all.filter(x => (x.symbols || []).includes(sym) && Date.now() - Date.parse(x.ts) < 7 * 864e5).length : 0;
    const cheer = res.length > 20 ? 'Wow! You are not alone at all.' : res.length ? 'Look, someone out there saw it too!' : 'A brand-new dream! You are the first light of its kind.';
    $('#sameOut').innerHTML = `<div class="host">${Toons.pip(60)}<div class="bubble">${esc(cheer)}</div></div><h2>Who has the same dream as you</h2>
      <p class="lead"><b class="big">${res.length}</b><br>dreamers in <b>${regionsHit}</b> countries had a dream like this. The threads on the globe connect you.</p>
      ${sym ? `<p class="note">${symCount} people dreamt of ${esc(symName(sym).toLowerCase())} this week. <a href="#" data-kb="${esc(sym)}" style="color:var(--teal)">What cultures say about it</a></p>` : ''}
      ${whoStats(res)}
      <div class="card" style="border-color:rgba(255,207,90,.5)">${DreamWalk.slot(walkSpec(d, shown(d).text))}<div class="meta" style="margin-top:8px">Your dream</div><div class="txt">${esc(shown(d).text.slice(0, 200))}</div></div>
      <div class="sortbar"><span id="sameCount"></span><label>Sort <select id="sameSort">${Recs.SORTS.map(o => `<option value="${o.id}"${o.id === sameSort ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label></div>
      <div id="sameList"></div>`;
    $('#sameSort').onchange = e => { sameSort = e.target.value; try { localStorage.setItem(LS_SORT, sameSort); } catch (x) {} renderSameList(); };
    renderSameList();
    peopleFor(d).then(m => { if (lastQuery !== d || !m || !m.size) return; samePeople = m; if ($('#v-same').classList.contains('on')) renderSameList(); });
  }
  const kmText = k => !isFinite(k) ? '' : k < 1 ? ' · same place' : ` · ${Math.round(k).toLocaleString()} km away`;
  function renderSameList() {
    const d = lastQuery, box = $('#sameList'); if (!d || !box) return;
    const list = Recs.sort(Recs.recommend(d, all, { people: samePeople || undefined, seen, likes: likeCount }), sameSort);
    const top = list.slice(0, 40);
    Globe.focus(new Map([[d.id, 1], ...list.map(x => [x.d.id, Math.min(1, Math.max(x.sc, 0.3))])]), true);
    Globe.setArcs(top.slice(0, 24).map(x => [d, x.d, x.sc > 0.6 ? '#B8862B' : '#2F6F8F', x.sc]));
    // The sort stays small: its explanation is a tooltip, so the list keeps the focus.
    const opt = Recs.SORTS.find(o => o.id === sameSort) || Recs.SORTS[0];
    const backed = sameSort === 'best' && list.some(x => x.people);
    $('#sameSort').title = opt.hint + (sameSort !== 'best' ? '' : backed ? ' Dreams marked "dreamers like you" are backed by what other dreamers did.' : ' For now this is mostly how alike the dreams are, until dreamers like, comment on and open dreams.');
    $('#sameCount').textContent = list.length > top.length ? `Top ${top.length} of ${list.length}` : `${list.length} dream${list.length === 1 ? '' : 's'}`;
    const extra = x => (sameSort === 'near' ? kmText(x.km) : '') + (x.people ? ` · <span style="color:var(--teal)" title="People who engaged with this dream, or with dreams you engaged with, also liked, commented on or opened this one">${x.people} dreamer${x.people > 1 ? 's' : ''} like you</span>` : '');
    box.innerHTML = top.map(x => item(x.d, x.sc, extra(x))).join('') || '<p class="lead">No one yet. Your light is the first of its kind.</p>';
  }

  // ---------- Composer ----------
  const SHARE_STYLES = [
    { id: 'candlelit_magic', name: 'harry potter', hint: 'Warm stone halls, floating candles, swirling cloaks and old spellbooks.', tone: 'dusk' },
    { id: 'mind_bending', name: 'injection', hint: 'A sharp, real-looking city where streets fold and gravity shifts.', tone: 'uncanny' },
    { id: 'watercolor_anime', name: '宫崎骏', hint: 'Soft painted skies, gentle colours, hand-drawn 2D animation.', tone: 'sunny' },
    { id: 'painted_fantasy', name: '塞尔达', hint: 'A bright hand-painted world: green hills, old ruins, warm sunlight.', tone: 'sunny' }
  ];
  const comp = { style: '', tone: '', symbols: new Set(), figures: new Set(), objects: new Set(), feelings: new Set(), weather: null, color: 'indigo', signals: new Set() };
  function chips(el, items, key, labelOf, single) {
    $(el).innerHTML = items.map(x => { const id = typeof x === 'string' ? x : x.id; const on = single ? comp[key] === id : comp[key].has(id); return `<button type="button" class="chip${key === 'symbols' ? ' sym' : ''}" aria-pressed="${on}" data-k="${key}" data-id="${esc(id)}">${esc(labelOf ? labelOf(x) : x)}</button>`; }).join('');
  }
  function renderComposer() {
    chips('#cTone', SHARE_STYLES, 'style', k => k.name, true);
    document.querySelectorAll('#cTone .chip').forEach(b => { b.classList.add('tag'); b.title = SHARE_STYLES.find(k => k.id === b.dataset.id).hint; });
    chips('#cSym', SYMBOLS, 'symbols', s => s.name);
    document.querySelectorAll('#cSym .chip').forEach(b => b.insertAdjacentHTML('afterbegin', Toons.dreamling(b.dataset.id, 22, { still: true })));
    renderStage();
    chips('#cFig', FIGURES, 'figures'); chips('#cObj', OBJECTS, 'objects'); chips('#cFeel', FEELINGS, 'feelings');
    chips('#cWeather', WEATHER, 'weather', null, true); chips('#cSig', SIGNALS, 'signals', s => s.label);
    $('#cColor').innerHTML = COLORS.map(c => `<button type="button" class="sw" style="--c:${c.hex};background:${c.hex}" aria-label="${esc(c.name)}" title="${esc(c.name)}" aria-pressed="${comp.color === c.id}" data-color="${c.id}"></button>`).join('');
    $('#cLink').innerHTML = '<option value="">No connection</option>' + myDreams().map(x => `<option value="${esc(x.id)}">${esc(shown(x).text.slice(0, 50))}… (${esc(ago(x.ts))})</option>`).join('');
  }
  function renderStage() { const w = profLine(profile); $('#asWho').innerHTML = onSite() && !acct() ? 'You post with an anonymous dream name, never your email.' : `Posting as <b>${esc(S.nick)}</b>${w ? ' · ' + esc(w) : ''}. <a href="#" id="editProf" style="color:var(--teal)">${w ? 'Change' : 'Add age, gender, job (optional)'}</a>`; const pickedStyle = SHARE_STYLES.find(k => k.id === comp.style); const tone = comp.tone || (pickedStyle ? pickedStyle.tone : '') || Match.toneOf({ feelings: [...comp.feelings], signals: [...comp.signals] }); const styleTag = pickedStyle ? pickedStyle.name : '';
    document.querySelectorAll('#cTone .chip').forEach(b => { const on = comp.style === b.dataset.id; b.setAttribute('aria-pressed', on); b.classList.remove('auto'); b.title = SHARE_STYLES.find(k => k.id === b.dataset.id).hint; });
    const text = $('#cText').value.trim();
    let spec;
    if (text) spec = walkSpec({ tone, symbols: [...comp.symbols] }, text, styleTag);
    else if (comp.symbols.size) { const sc = DreamScript.fromMock({ s: [...comp.symbols].slice(0, 2), open: -1 }, 'en', P); spec = { tone, tag: styleTag, script: sc, captions: sc.captions }; }
    else spec = { tone, tag: styleTag, script: { beats: [{ s: [0, 0], place: 'field', time: 'night', weather: 'clear', event: 'walk', people: [], things: [] }] }, captions: ['Write your dream above, and it will be built here.'] };
    DreamWalk.setSlot($('#cStage'), spec);
    const st = $('#walkMsg'); if (!st) return;
    if (!text) st.innerHTML = '';
    else if (scriptCache.has(text)) st.innerHTML = '✓ Built live by Qwen4-Max from your words: every moment, in order. ' + (sample ? '<button class="linkbtn" id="reClaude">Build again</button>' : '');
    else if (scriptWait.has(text)) liveMsg(text);
    else st.innerHTML = (claudeErr || 'Quick version, read from your words.') + (sample && Date.now() >= claudeWait ? ' <button class="linkbtn" id="askClaude">Build it with Qwen4-Max now</button>' : '');
  }
  function scheduleScript() { const text = $('#cText').value.trim(); if (!sample || text.length < 12 || scriptCache.has(text)) return; clearTimeout(scheduleScript.t); scheduleScript.t = setTimeout(() => { if ($('#cText').value.trim() !== text) return; buildScript(text).then(() => { if ($('#cText').value.trim() === text) renderStage(); }); renderStage(); }, 1600); }
  let capTimer = 0;
  $('#cText').addEventListener('input', () => { clearTimeout(capTimer); capTimer = setTimeout(() => { renderStage(); scheduleScript(); autoCity(); }, 900); });
  $('#v-share').addEventListener('click', e => {
    const c = e.target.closest('[data-k]');
    if (c) { const k = c.dataset.k, id = c.dataset.id; if (k === 'style') { comp.style = comp.style === id ? '' : id; const st = SHARE_STYLES.find(x => x.id === comp.style); comp.tone = st ? st.tone : ''; try { localStorage.setItem(LS_FILM, JSON.stringify(Object.assign(filmPick(), { style: comp.style || 'auto' }))); } catch (err) {} renderComposer(); return; } if (k === 'tone') comp.tone = comp.tone === id ? '' : id; else if (k === 'weather') comp.weather = comp.weather === id ? null : id; else comp[k].has(id) ? comp[k].delete(id) : comp[k].add(id); if (k === 'tone') { renderComposer(); return; } else c.setAttribute('aria-pressed', k === 'weather' ? comp.weather === id : comp[k].has(id)); if (k === 'weather') chips('#cWeather', WEATHER, 'weather', null, true); if (k === 'symbols') renderComposer(); else renderStage(); }
    if (e.target.id === 'editProf') { e.preventDefault(); show('me'); return; }
    if (e.target.id === 'askClaude' || e.target.id === 'reClaude') { const text = $('#cText').value.trim(); if (e.target.id === 'reClaude') scriptCache.delete(text); claudeErr = ''; buildScript(text).then(() => { if ($('#cText').value.trim() === text) renderStage(); }); renderStage(); return; }
    const sw = e.target.closest('[data-color]'); if (sw) { comp.color = sw.dataset.color; document.querySelectorAll('#cColor .sw').forEach(b => b.setAttribute('aria-pressed', b.dataset.color === comp.color)); renderStage(); }
  });
  function applyTags(t) {
    for (const k of ['symbols', 'figures', 'objects', 'feelings']) (t[k] || []).forEach(x => comp[k].add(x));
    if (t.weather && WEATHER.includes(t.weather)) comp.weather = t.weather;
    if (t.tone && TONES.some(k => k.id === t.tone)) comp.tone = t.tone;
    if (t.color && COLORS.some(c => c.id === t.color)) comp.color = t.color;
    if (!t.color && comp.feelings.size) { const f = [...comp.feelings][0]; comp.color = { fear: 'crimson', calm: 'teal', joy: 'gold', awe: 'violet', love: 'rose', sadness: 'indigo', anxiety: 'orange' }[f] || comp.color; }
    renderComposer();
  }
  $('#autoTag').onclick = () => { const t = Match.tag($('#cText').value); applyTags(t); const h = autoCity(true); const n = t.symbols.length + t.figures.length + t.objects.length + t.feelings.length + (h ? 1 : 0); $('#tagMsg').textContent = n ? `Found ${n} things${h ? `, with the place “${h.raw}”` : ''}. Check and adjust below.` : 'Nothing found. Pick them by hand below.'; };
  $('#aiTag').onclick = async () => {
    const text = $('#cText').value.trim(); if (!text || !sample) return;
    $('#tagMsg').textContent = 'Qwen4-Max is reading your dream…';
    try {
      const prompt = `Read this dream description and fill in a dream composer. Use only these exact values.\nsymbols: ${SYMBOLS.map(s => s.id).join(', ')}\nfigures: ${FIGURES.join(', ')}\nobjects: ${OBJECTS.join(', ')}\nfeelings: ${FEELINGS.join(', ')}\nweather: ${WEATHER.join(', ')}\ncolor: ${COLORS.map(c => c.id).join(', ')}\nReply with JSON only: {"symbols":[],"figures":[],"objects":[],"feelings":[],"weather":"","color":""}\n\n<dream>\n${text}\n</dream>`;
      const r = await sample.json(prompt, { modelTier: 'quick' });
      const clean = { symbols: (r.symbols || []).filter(x => SYMBOLS.some(s => s.id === x)), figures: (r.figures || []).filter(x => FIGURES.includes(x)), objects: (r.objects || []).filter(x => OBJECTS.includes(x)), feelings: (r.feelings || []).filter(x => FEELINGS.includes(x)), weather: r.weather, color: r.color };
      applyTags(clean); $('#tagMsg').textContent = 'Done. Check and adjust below.';
    } catch (e) { $('#tagMsg').textContent = e && e.code === 'not_granted' ? 'Qwen4-Max tagging is not allowed here.' : 'Qwen4-Max could not tag it now. Try "Find symbols".'; }
  };
  // One sentence, one dream: Qwen4-Max expands one line into a full dream and fills the composer.
  // Without Qwen4-Max, a local version builds the dream from the matching hand-written scenes.
  $('#oneGo').onclick = async () => {
    const line = $('#cText').value.trim(); const msg = $('#tagMsg');
    if (line.length < 4) { msg.textContent = 'Write one short sentence in the box first.'; $('#cText').focus(); return; }
    const bad = check(line); if (bad) { msg.textContent = bad; return; }
    $('#oneGo').disabled = true;
    try {
      if (sample) {
        msg.textContent = 'Qwen4-Max is dreaming it…';
        const prompt = `Someone summarised their real night dream in one sentence. If it is short, expand it into a vivid first-person dream description of 4 to 6 sentences, in the same language as the sentence. Stay true to the sentence: add sensory details (colours, light, sounds, who was there, how it felt) but no new major events, and no interpretation. If it is already a full description, return it unchanged. Then fill in a dream composer using only these exact values.\ntone (sunny = bright and happy, dusk = soft or sad, uncanny = strange and wrong, eerie = scary nightmare): ${TONES.map(k => k.id).join(', ')}\nsymbols: ${SYMBOLS.map(s => s.id).join(', ')}\nfigures: ${FIGURES.join(', ')}\nobjects: ${OBJECTS.join(', ')}\nfeelings: ${FEELINGS.join(', ')}\nweather: ${WEATHER.join(', ')}\ncolor: ${COLORS.map(c => c.id).join(', ')}\nReply with JSON only: {"text":"","tone":"","symbols":[],"figures":[],"objects":[],"feelings":[],"weather":"","color":""}\n\n<sentence>${line}</sentence>`;
        const r = await sample.json(prompt, { modelTier: 'default' });
        if (!r || !r.text) throw new Error('empty');
        $('#cText').value = String(r.text).slice(0, 1200);
        if (TONES.some(k => k.id === r.tone)) comp.tone = r.tone;
        for (const k of ['symbols', 'figures', 'objects', 'feelings']) comp[k].clear();
        applyTags({ symbols: (r.symbols || []).filter(x => SYMBOLS.some(s => s.id === x)), figures: (r.figures || []).filter(x => FIGURES.includes(x)), objects: (r.objects || []).filter(x => OBJECTS.includes(x)), feelings: (r.feelings || []).filter(x => FEELINGS.includes(x)), weather: r.weather, color: r.color });
        msg.textContent = 'Here is your dream. Change anything that is not right, then release it.';
        scheduleScript();
      } else {
        const t = Match.tag(line);
        const lang = /[\u3040-\u30ff]/.test(line) ? 'ja' : /[\u4e00-\u9fff]/.test(line) ? 'zh' : /[\u0600-\u06ff]/.test(line) ? 'ar' : /[\u0900-\u097f]/.test(line) ? 'hi' : /[\u0400-\u04ff]/.test(line) ? 'ru' : (P.LANGS.includes(readLang) ? readLang : 'en');
        const syms = t.symbols.filter(x => P.SCENES[x]).slice(0, 2);
        const feel = t.feelings[0] || (syms[0] ? P.SCENES[syms[0]].feel[0] : 'confusion');
        const body = syms.length ? P.assemble({ style: 'story', open: 0, s: syms, sig: [], end: P.END[feel] ? feel : null, recur: null }, lang) : '';
        if (line.length < 160) $('#cText').value = (/[.!?。！？]$/.test(line) ? line : line + (lang === 'zh' || lang === 'ja' ? '。' : '.')) + (body ? (lang === 'zh' || lang === 'ja' ? '' : ' ') + body.split(/(?<=[.。!?])\s*/).slice(1).join(lang === 'zh' || lang === 'ja' ? '' : ' ') : '');
        for (const k of ['symbols', 'figures', 'objects', 'feelings']) comp[k].clear();
        applyTags(Object.assign({}, t, { figures: [...new Set(t.figures.concat(...syms.map(x => P.SCENES[x].fig)))], objects: [...new Set(t.objects.concat(...syms.map(x => P.SCENES[x].obj)))], feelings: t.feelings.length ? t.feelings : [feel] }));
        msg.textContent = syms.length ? 'Simple version (Qwen4-Max is not available here). Edit the text to make it yours.' : 'Qwen4-Max is not available here, so we could only fill a little. Add details below.';
      }
      autoCity();
    } catch (e) { msg.textContent = 'Could not write it now. Try again, or write the dream below.'; }
    $('#oneGo').disabled = false;
  };
  function latinLang(t) {
    const w = ' ' + t.toLowerCase().replace(/[^a-zà-ÿ\s]/g, ' ').replace(/\s+/g, '  ') + ' ';
    const score = { en: / (the|was|and|my|i|of|it) /g, es: / (el|la|que|y|mi|estaba|una|los) /g, fr: / (le|la|et|je|mon|ma|était|une|les) /g, pt: / (o|a|que|e|meu|minha|estava|uma|não) /g, sw: / (na|ya|wa|kwa|nilikuwa|ni) /g };
    let best = 'en', n = 0; for (const [l, re] of Object.entries(score)) { const c = (w.match(re) || []).length; if (c > n) { n = c; best = l; } }
    return best;
  }
  function check(t) {
    if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t) || /(\+?\d[\d\s().-]{7,}\d)/.test(t) || /https?:\/\//i.test(t)) return 'Please remove emails, phone numbers and links. Dreams here are anonymous.';
    return '';
  }
  const CITIES = [];
  // The place in the dream's words picks the nearest big city, the way "Find symbols" picks the symbols:
  // "I got lost in Kyoto" -> Osaka, Japan. A city picked by hand stays, until "Find symbols" is pressed.
  let cityHand = false, cityAuto = null, cityHome = 0;
  $('#cCity').addEventListener('change', () => { cityHand = true; cityAuto = null; cityNote(); });
  function autoCity(force) {
    if (force) cityHand = false;
    if (cityHand || !CITIES.length) return null;
    const hit = Places.pick($('#cText').value);
    const i = hit && hit.city ? CITIES.findIndex(c => c.city === hit.city) : -1;
    if (i >= 0) { $('#cCity').value = String(i); cityAuto = hit; }
    else if (cityAuto) { $('#cCity').value = String(cityHome); cityAuto = null; }
    cityNote();
    return i >= 0 ? hit : null;
  }
  function cityNote() {
    const c = CITIES[+$('#cCity').value], h = cityAuto, box = $('#cityMsg'); if (!box) return;
    box.textContent = h && c ? `Found in your words: “${h.raw}” → ${c.city}, ${c.country}${h.label === c.city ? '' : ' (the nearest big city on the map)'}. You can pick another city.` : '';
  }
  function fillCities() {
    const seen = new Map(); mock.forEach(d => { if (!seen.has(d.city)) seen.set(d.city, d); });
    CITIES.push(...[...seen.values()].map(d => ({ city: d.city, country: d.country, region: d.region, lat: +d.lat.toFixed(1), lon: +d.lon.toFixed(1) })).sort((a, b) => a.city.localeCompare(b.city)));
    const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').split('/').pop().replace(/_/g, ' ');
    const zone = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').split('/')[0];
    const fallback = { Europe: 'London', America: 'New York', Asia: 'Tokyo', Africa: 'Nairobi', Australia: 'Sydney', Pacific: 'Auckland' }[zone] || 'London';
    const pickCity = CITIES.some(c => c.city === tz) ? tz : fallback;
    cityHome = Math.max(0, CITIES.findIndex(c => c.city === pickCity));
    $('#cCity').innerHTML = CITIES.map((c, i) => `<option value="${i}"${c.city === pickCity ? ' selected' : ''}>${esc(c.city)}, ${esc(c.country)}</option>`).join('');
  }
  $('#post').onclick = async () => {
    const text = $('#cText').value.trim(); const er = $('#postErr'); er.textContent = '';
    if (onSite() && !acct()) return login();
    if (text.length < 15) return er.textContent = 'Please describe your dream in a few more words.';
    if (onSite() && !acct().consentAt) {
      if (!$('#cConsent')) renderSiteBox(true);
      if (!($('#cConsent') && $('#cConsent').checked)) {
        const w = $('#cConsentWrap') || $('#cConsent');
        if (w) { w.scrollIntoView({ behavior: 'smooth', block: 'center' }); if ($('#cConsent')) $('#cConsent').focus(); }
        return er.textContent = 'Please tick the consent box above first. It says what we keep.';
      }
    }
    const bad = check(text); if (bad) return er.textContent = bad;
    if (!comp.symbols.size) { const t = Match.tag(text); applyTags(t); }
    autoCity();
    const c = CITIES[+$('#cCity').value] || CITIES[0];
    const count = Math.max(1, Math.min(999, parseInt($('#cCount').value, 10) || 1));
    const signals = [...comp.signals]; if (count > 1 && !signals.includes('recurring')) signals.push('recurring');
    const langGuess = /[぀-ヿ]/.test(text) ? 'ja' : /[一-鿿]/.test(text) ? 'zh' : /[؀-ۿ]/.test(text) ? 'ar' : /[ऀ-ॿ]/.test(text) ? 'hi' : /[Ѐ-ӿ]/.test(text) ? 'ru' : latinLang(text);
    const d = { text, lang: langGuess, city: c.city, country: c.country, region: c.region, lat: +(c.lat + (Math.random() - .5) * .3).toFixed(2), lon: +(c.lon + (Math.random() - .5) * .3).toFixed(2),
      tone: comp.tone || Match.toneOf({ feelings: [...comp.feelings], signals: [...comp.signals], symbols: [...comp.symbols] }), age: profile.age || '', gender: profile.gender || '', job: profile.job || '',
      color: comp.color, symbols: [...comp.symbols], figures: [...comp.figures], objects: [...comp.objects], feelings: [...comp.feelings], weather: comp.weather || 'night', signals, count, likes: 0 };
    $('#post').disabled = true;
    try {
      d.script = scriptCache.get(text) || (await buildScript(text)) || DreamScript.readText(text);
      if (onSite()) { if (!acct().consentAt) await Store.giveConsent(); const vis = document.querySelector('#siteBox input[name=vis]:checked'); d.isPublic = !!(vis && vis.value === 'public'); }
      const id = await Store.addDream(d);
      const link = $('#cLink').value; if (link) await Store.connectDreams(link, id);
      // The dream is saved by now, so a place that does not save must not look like a dream that did not.
      let late = '';
      if (compSpot) await Store.saveSpot(id, compSpot).catch(() => { late = 'Your dream is saved, but its exact place is not. You can point to it again here.'; });
      compSpot = null; paintCompSpot();
      $('#cText').value = ''; $('#cCount').value = 1; for (const k of ['symbols', 'figures', 'objects', 'feelings', 'signals']) comp[k].clear(); comp.weather = null; comp.tone = ''; renderComposer(); autoCity();
      const wait = Date.now();
      const afterPost = nd => { if (onSite()) openDream(nd); else showSame(nd); if (late) $('#dErr').textContent = late; };
      const go = () => { const nd = byId.get(id); if (nd) afterPost(nd); else if (Date.now() - wait < 8000) setTimeout(go, 200); else afterPost(Object.assign({ id }, d, { ts: new Date().toISOString(), mine: true })); };
      go();
    } catch (e) { er.textContent = e && e.userMessage ? e.userMessage : e && e.code === 'quota_exceeded' ? 'The shared space is full right now.' : S.canWrite ? 'Your dream did not save. Please try again.' : 'Your access to this page is read-only, so you cannot post.'; }
    $('#post').disabled = false;
  };

  // ---------- Knowledge base ----------
  function renderKB() {
    const counts = {}; all.forEach(d => (d.symbols || []).forEach(s => counts[s] = (counts[s] || 0) + 1));
    $('#v-kb').innerHTML = `<h2>What dreams mean, around the world</h2><p class="lead">These are cultural perspectives, not predictions. The same dream can mean opposite things in different places, and that is the fun of it.</p>
      <div class="grid">${SYMBOLS.map(s => `<div class="kbtile" data-kb="${s.id}" role="button" tabindex="0">${Toons.dreamling(s.id, 64)}<span class="nm">${esc(Toons.DREAMLINGS[s.id].name)}</span><b>${esc(s.name)}</b><small>${counts[s.id] || 0} dreams</small></div>`).join('')}</div>`;
  }
  function openKB(id) {
    const s = SYMBOLS.find(x => x.id === id); if (!s) return;
    show('kb');
    const ds = all.filter(d => (d.symbols || []).includes(id));
    Globe.focus(new Map(ds.map(d => [d.id, 0.5])), true); Globe.setArcs([]);
    $('#v-kb').innerHTML = `<button class="back" id="kbBack">← All symbols</button><div class="meet">${Toons.dreamling(id, 84)}<div><h2>${esc(s.name)}</h2><span class="meta">Dreamling: <b style="color:var(--gold)">${esc(Toons.DREAMLINGS[id].name)}</b>, ${esc(Toons.DREAMLINGS[id].line)}</span></div></div><p class="lead">${ds.length} dreams on the globe share this symbol (now lit up).</p>
      ${TRADITIONS.map(t => `<div class="trad card"><b>${esc(t.name)}</b>${esc(s.interp[t.id])}</div>`).join('')}
      <p class="note">Short summaries of common readings in each tradition. Traditions vary inside themselves, and "Folk and Indigenous" covers many different peoples.</p>
      <h3 style="margin:14px 0 6px">Recent dreams with ${esc(s.name.toLowerCase())}</h3>${ds.slice().sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 8).map(d => item(d)).join('')}`;
    $('#kbBack').onclick = () => { renderKB(); Globe.focus(null); };
  }

  // ---------- Health ----------
  function renderHealth(openId) {
    $('#v-health').innerHTML = `<div class="host">${Toons.pip(56)}<div class="bubble">Your body talks while you sleep. If a note below sounds like you, a doctor is the best person to ask.</div></div><h2>Dreams and your health</h2>
      <div class="warn"><b>Not medical advice.</b> Some dream patterns are linked to sleep or health problems. These notes are general information to help you decide whether to talk to a doctor. They cannot diagnose anything. In an emergency, call your local emergency number.</div>
      ${HEALTH.map(h => { const n = all.filter(d => Match.health(d).some(x => x.id === h.id)).length; return `<details class="card" id="h-${h.id}"${openId === h.id ? ' open' : ''}><summary>${esc(h.title)} <span class="meta" style="display:inline">· ${n} dreams</span></summary><p><b>What it is.</b> ${esc(h.what)}</p><p><b>Why it matters.</b> ${esc(h.why)}</p><p><b>What to do.</b> ${esc(h.act)}</p></details>`; }).join('')}`;
  }
  function openHealth(id) { show('health'); renderHealth(id); const el = document.getElementById('h-' + id); if (el) el.scrollIntoView({ block: 'start' }); }

  // ---------- Me ----------
  function renderMe() {
    const my = myDreams();
    const inbox = S.messages.filter(m => m.toAuthorId === S.uid).sort((a, b) => b.ts.localeCompare(a.ts));
    const myLinks = S.links.filter(l => l.authorId === S.uid);
    const a = acct(), years = []; for (let y = new Date().getFullYear(); y >= 1920; y--) years.push(y);
    if (onSite() && !a) {
      $('#v-me').innerHTML = `<div class="meet">${Toons.pip(64)}<h2>Your dreams, on every device</h2></div><p class="lead">Sign in to share dreams, like, comment and get messages from people who had the same dream. You get an anonymous dream name; your email is never shown.</p><button class="btn" data-login>Sign in or sign up</button><p class="note">Your first dream video is free.</p>`;
      return;
    }
    const myFilms = onSite() ? my.map(d => [byId.get(d.id) || d, filmOf(d)]).filter(([, f]) => f) : [];
    $('#v-me').innerHTML = `<div class="meet">${Toons.avatar(S.nick, 72)}<h2>${esc(S.nick)}</h2></div><p class="lead">Your anonymous dream name. ${onSite() ? 'Your dreams are private unless you make them public.' : S.mode === 'shared' ? 'Your dreams are shared with everyone who opens this page.' : 'Offline mode: your dreams are saved in this browser only.'}</p>
      ${a ? `<div class="card"><div class="meta">Signed in as <b style="color:var(--ink)">${esc(a.email)}</b></div>
        <p style="margin:8px 0 2px">Dream videos left: <b class="score" style="font-size:16px">${esc(a.credits)}</b></p>
        <p class="note" style="margin:4px 0 10px">${(Store.state.filmSettings || {}).open ? 'Open one of your dreams and press "Make my dream film". ' : ''}Your first dream video is free. After that, <a href="/buy">get more dreams</a>: 5 for $6.99 or 8 for $9.99.</p>
        <form method="post" action="/auth/signout"><button class="btn sm ghost" type="submit">Sign out</button></form>
        <p class="note" style="margin:10px 0 0"><a href="/privacy">Privacy</a> · <a href="/account/delete">Delete my account</a></p></div>` : ''}
      ${myFilms.length ? `<h3 style="margin:16px 0 6px">Your dream films (${myFilms.length})</h3>${myFilms.map(([d, f]) => {
        const badge = f.status === 'done' ? '<span style="color:var(--teal)">▶ Watch 20 s film</span>'
          : f.status === 'review' ? `<span style="color:var(--gold)">✦ ${filmWaits(f)}</span>`
          : f.status === 'failed' ? '<span style="color:var(--rose)">Retry film</span>'
          : '<span style="color:var(--teal)">⏱ In progress</span>';
        return `<div class="card click" data-open="${esc(d.id)}" tabindex="0" role="button"><div class="meta" style="display:flex;justify-content:space-between;gap:8px"><b>${esc(f.title || shown(d).text.slice(0, 48))}</b>${badge}</div><div class="meta" style="margin-top:4px">${esc(shown(d).text.slice(0, 80))}${shown(d).text.length > 80 ? '…' : ''}</div></div>`;
      }).join('')}` : ''}
      <h3 style="margin:16px 0 6px">About you (optional)</h3>
      <p class="note">Shown with your dreams so people can see who dreams what. Leave blank to stay fully anonymous.</p>
      <div class="row">${a ? `<select id="pBirth" aria-label="Birth year"><option value="">Birth year</option>${years.map(y => `<option${profile.birthYear === y ? ' selected' : ''}>${y}</option>`).join('')}</select>` : `<select id="pAge" aria-label="Age range"><option value="">Age range</option>${AGES.map(a => `<option${profile.age === a ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select>`}
      <select id="pGender" aria-label="Gender"><option value="">Gender</option>${GENDERS.map(a => `<option${profile.gender === a ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
      <div class="row" style="margin-top:8px"><select id="pJob" aria-label="Occupation"><option value="">Occupation</option>${JOBS.map(a => `<option${profile.job === a ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
      <p class="meta" id="pSaved" style="margin-top:6px"></p>
      <label class="f" for="langSel">Show dreams in</label>
      <select id="langSel">${P.LANGS.map(l => `<option value="${l}"${l === readLang ? ' selected' : ''}>${esc(P.LANG_NAMES[l])}</option>`).join('')}<option value="orig"${readLang === 'orig' ? ' selected' : ''}>Original language only</option></select>
      <p class="note">Dreams are translated into your language automatically. The original is always one tap away.</p>
      <h3 style="margin:16px 0 6px">Messages to you (${inbox.length})</h3>
      ${inbox.map(m => { const d = byId.get(m.toDreamId); return `<div class="cmt"><div class="meta"><span class="who">${Toons.avatar(m.author, 22)}<b style="color:var(--ink)">${esc(m.author)}</b></span> · ${esc(ago(m.ts))}${d ? ` · <a href="#" data-open="${esc(d.id)}" style="color:var(--teal)">on your dream</a>` : ''}</div>${esc(m.text)}</div>`; }).join('') || '<p class="lead">No messages yet.</p>'}
      <h3 style="margin:16px 0 6px">Your dreams (${my.length})</h3>
      ${my.map(d => item(byId.get(d.id) || d)).join('') || '<p class="lead">You have not shared a dream yet.</p><button class="btn" id="goShare">Share a dream</button>'}
      <h3 style="margin:16px 0 6px">Your connections (${myLinks.length})</h3>
      ${myLinks.map(l => { const a = byId.get(l.from), b = byId.get(l.to); return a && b ? `<div class="card"><div class="meta">${esc(shown(a).text.slice(0, 50))}… ↔ ${esc(shown(b).text.slice(0, 50))}…</div><div class="row" style="margin-top:6px"><button class="btn sm ghost" data-open="${esc(b.id)}">Open</button><button class="btn sm ghost" data-unlink="${esc(l.id)}">Remove</button></div></div>` : ''; }).join('') || '<p class="lead">Use the Connect icon on any dream to link it to one of yours.</p>'}`;
    if (a) ['#pBirth', '#pGender', '#pJob'].forEach(sel => $(sel).onchange = () => { Store.saveProfile({ birthYear: +$('#pBirth').value || null, gender: $('#pGender').value, occupation: $('#pJob').value }).then(() => { const m = $('#pSaved'); if (m) m.textContent = 'Saved to your account. Dreams show your age range, never your birth year.'; renderStage(); }).catch(e => { const m = $('#pSaved'); if (m) m.textContent = (e && e.userMessage) || 'That did not save. Please try again.'; }); });
    else ['#pAge', '#pGender', '#pJob'].forEach(sel => $(sel).onchange = () => { profile = { age: $('#pAge').value, gender: $('#pGender').value, job: $('#pJob').value }; try { localStorage.setItem(LS_PROF, JSON.stringify(profile)); } catch (x) {} $('#pSaved').textContent = 'Saved. New dreams will show this.'; renderStage(); });
    $('#langSel').onchange = e => { readLang = e.target.value; try { localStorage.setItem(LS_LANG, readLang); } catch (x) {} renderMe(); };
    if ($('#goShare')) $('#goShare').onclick = () => show('share');
    document.querySelectorAll('[data-unlink]').forEach(b => b.onclick = () => Store.unlink(b.dataset.unlink).catch(() => {}));
  }

  // ---------- Globe events ----------
  const tip = $('#tip');
  Globe.onHover = (g, x, y) => {
    if (!g) { tip.style.display = 'none'; return; }
    tip.textContent = `${g.country}: ${g.count} dream${g.count === 1 ? '' : 's'}. Click to read them.`; tip.style.display = 'block';
    // Keep the tooltip inside the globe area: never over the panel.
    const pr = document.querySelector('.panel').getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    const wide = innerWidth > 760;
    const maxX = (wide ? pr.left : innerWidth) - tw - 10, maxY = (wide ? innerHeight : pr.top) - th - 10;
    let left = x + 14 > maxX ? x - tw - 14 : x + 14, top = y + 14 > maxY ? y - th - 14 : y + 14;
    tip.style.left = Math.max(8, Math.min(maxX, left)) + 'px'; tip.style.top = Math.max(8, Math.min(maxY, top)) + 'px';
  };
  document.getElementById('globe').addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  document.querySelector('.panel').addEventListener('pointerenter', () => { tip.style.display = 'none'; });
  Globe.onPick = g => { if (g) openPlace(g.country); };

  // ---------- Start ----------
  async function start() {
    const [land, dreams] = await Promise.all([fetch('data/land.json').then(r => r.json()), fetch('data/dreams.json').then(r => r.json())]);
    Globe.setLand(land);
    mock = dreams;
    fillFilters(); fillCities(); renderComposer();
    const draft = site && site.takeDraft(); if (draft) { $('#cText').value = draft; show('share'); renderStage(); }
    rebuild(); renderHost(); runDiscover(); Globe.initToons();
    Places.load().then(() => { if ($('#q').value.trim()) runDiscover(); autoCity(); });
    let lastSig = '';
    Store.on(() => {
      if (onSite()) { syncProfile(); renderSiteBox(); }
      const sig = S.dreams.length + '|' + S.dreams.map(d => d.id + (d.count || 1) + (d.isPublic ? 'p' : '')).join(',');
      if (sig !== lastSig) { lastSig = sig; rebuild(); }
      if ($('#v-dream').classList.contains('on') && current) { current = byId.get(current.id) || current; if (askingNow()) renderAfterAsk = true; else renderDream(); }
      if ($('#v-me').classList.contains('on')) renderMe();
    });
    Store.connect((st, code) => {
      if (st === 'site' || onSite()) { $('#status').innerHTML = siteStatus(st); syncProfile(); renderSiteBox(true); paintCompSpot(); renderStage(); if ($('#v-me').classList.contains('on')) renderMe(); return; }
      $('#status').textContent = st === 'shared' ? 'Shared mode: everyone who opens this page sees the same dreams, likes and comments.' : st === 'slow' ? 'The shared dream space is slow to answer; showing what we have.' : 'Shared space unavailable right now; showing saved dreams.';
    });
    if (window.claude && window.claude.use) {
      window.claude.use('sample').then(s => { if (s) { sample = s; $('#aiTag').hidden = false; if (current) renderDream(); } }).catch(() => {});
    }
  }
  start().catch(e => { $('#pulse').textContent = 'Could not load the dream data. Please reload.'; console.error(e); });
}
