// The website's link between the game (js/store.js, js/app.js) and Supabase.
// js/store.js calls attachStore() when window.OneDreamSite exists; from then on
// the game's Store reads and writes the shared database instead of the browser.
// Row Level Security in the database decides what each visitor can see and do.
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { plainText } from './plain-text';

type Row = Record<string, unknown>;
type GameDream = Row & { id: string; mock?: boolean; likes?: number; count?: number };

export type Account = {
  id: string;
  email: string;
  name: string;
  credits: number;
  consentAt: string | null;
  birthYear: number | null;
  gender: string;
  occupation: string;
};

export type FilmSceneSummary = {
  id: string;
  seconds: number;
  from_dream?: string;
  summary?: string;
};

export type FilmStoryboard = {
  title?: string;
  director_rounds?: number;
  critic_score?: number | null;
  stills_redrawn?: number;
  visual_score?: number | null;
  redraws_used?: number;
  redraws_left?: number;
  /** What waits for a yes: the storyboard alone (only the owner's films, while films are closed) or the pictures. */
  stage?: 'storyboard' | 'pictures';
  /** CNY. most = where drawing the pictures stops for sure; plan_credits = the video uses a plan's Credits, not money. */
  price?: { pictures: number; pictures_most: number; video: number; check: number; plan_credits: boolean };
  coverage?: { item: string; still: string }[];
  scenes?: FilmSceneSummary[];
};

export type Film = {
  id: string;
  dreamId: string;
  userId: string;
  status: 'queued' | 'running' | 'review' | 'done' | 'failed';
  step: string | null;
  tries: number;
  title: string | null;
  tone: string | null;
  /** Film style id from data/film-options.json ('auto' = the dream decides). */
  style: string;
  /** Public-safe 3-act storyboard summary and quality-gate scores shown at Gate 3 before video filming. */
  storyboard: FilmStoryboard | null;
  seconds: number | null;
  videoPath: string | null;
  posterPath: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
};

/** own: you may start films of your own dreams while films are closed (the site's owner, my_films_open()). */
export type FilmSettings = { open: boolean; own: boolean; perUserDailyLimit: number; workerSeenAt: string | null };
/** The whole storyboard of your film, for your eyes only (film_picks.board). */
export type FilmBoard = { title: string; turn: string; scenes: { id: string; seconds: number; picture: string; sound: string; feeling: string }[] };

type GameState = {
  mode: string;
  uid: string | null;
  nick: string | null;
  canWrite: boolean;
  account: Account | null;
  dreams: GameDream[];
  likes: Row[];
  comments: Row[];
  messages: Row[];
  links: Row[];
  films: Film[];
  filmSettings: FilmSettings | null;
  /** Your film card choices per dream (film_picks), newest first: what the card starts from next time. */
  filmPicks: FilmPicks[];
  /** True when the database can keep the answers to the questions before a film: only then does the card ask them. */
  filmAnswersReady: boolean;
  /** The exact places of your own dreams, by dream id. Null: the database can't keep them yet, so nobody is asked. */
  spots: Record<string, Spot> | null;
  /** True when the database can keep a photo of a place: only then does the site ask for one. */
  placePhotosReady: boolean;
};

/** The exact place of a dream in Google Street View (js/spot.js, supabase/migrations/20261224130000_dream_spots.sql).
 *  look (how it looked in the dream), shared and photo are only on your own dreams. pano is null for a place that only has
 *  a photo. photo: true = saved, a Blob = to be saved (20261224190000_place_photos.sql). */
export type Spot = { pano: string | null; heading: number; pitch: number; fov: number; name: string; look?: string; shared?: boolean; photo?: boolean | Blob };

export type FilmPicks = { dreamId: string; picks: Record<string, string>; answers?: FilmAnswer[]; asked?: FilmQuestion[]; at: string };
/** One question the film director (Qwen) asked about this dream: lib/director-questions.ts. */
export type FilmQuestion = { id: string; q: string };
/** One answer about a dream: the question's id (askone to askthree, or one of data/film-options.json), the question as it
 *  was asked, the answer. */
export type FilmAnswer = { id: string; q: string; a: string };

type StoreApi = Record<string, unknown>;
type AttachArgs = { state: GameState; emit: () => void; onStatus?: (status: string, code?: string) => void; api: StoreApi };

const DREAM_COLUMNS =
  'id,user_id,author_name,is_public,text,lang,tone,city,country,region,lat,lon,color,symbols,figures,objects,feelings,weather,signals,times_dreamt,age_range,gender,occupation,script,like_count,created_at,updated_at';
const TABLES = ['dreams', 'likes', 'comments', 'messages', 'links'] as const;
type Table = (typeof TABLES)[number];
const DRAFT_KEY = 'owod.draft';
const FILM_COLUMNS = 'id,dream_id,user_id,status,step,tries,title,tone,style,storyboard,seconds,video_path,poster_path,created_at,updated_at,finished_at';
/** Before supabase/migrations/20261217180000_film_review_gate.sql has run, dream_films has no storyboard column. */
const FILM_COLUMNS_NO_STORYBOARD = FILM_COLUMNS.replace(',storyboard,', ',');
/** Before supabase/migrations/20261214000000_film_options.sql has run, dream_films has no style column. */
const FILM_COLUMNS_OLD = FILM_COLUMNS_NO_STORYBOARD.replace(',style,', ',');
/** Film choices are ids from data/film-options.json: lowercase letters, digits and _. */
const FILM_OPTION = /^[a-z0-9_]{1,40}$/;
/** The dreamer's other film choices (film_jobs.choices, supabase/migrations/20261214190000_film_choices.sql). */
const FILM_CHOICE_KEYS = ['place', 'tone', 'voice', 'age', 'gender', 'job'];
/** Keys a dreamer's saved film card choices may have (film_picks, supabase/migrations/20261215140000_film_picks.sql). */
const FILM_PICK_KEYS = ['style', 'people', ...FILM_CHOICE_KEYS];
/** The same limits as save_film_answers (supabase/migrations/20261223090000_film_answers.sql). */
const MAX_ANSWERS = 3;
const MAX_ANSWER_CHARS = 240;
const MAX_QUESTION_CHARS = 200;
const FILM_BUCKET = 'films';
const PHOTO_BUCKET = 'place-photos';
/** Before supabase/migrations/20261224190000_place_photos.sql has run, dream_spots has no photo column. */
const SPOT_COLUMNS_OLD = 'dream_id,pano,heading,pitch,fov,name,look,shared';
const SPOT_COLUMNS = SPOT_COLUMNS_OLD + ',photo';

/** An error the game can show as it is (the game reads `userMessage`). */
class SiteError extends Error {
  code: string;
  userMessage: string;
  constructor(code: string, userMessage: string) {
    super(userMessage);
    this.code = code;
    this.userMessage = userMessage;
  }
}

const FILM_ERRORS: Record<string, string> = {
  films_closed: 'Dream films are not open yet. Please come back soon.',
  no_dream_credits: 'You have no dreams left to make into films. Get more on the "More dreams" page (/buy).',
  films_user_limit: 'You have made as many films as you can today. Please try again tomorrow.',
  films_busy: 'Many dream films are being made today. Please try again tomorrow.',
  film_gave_up: 'This film did not work after 3 tries. We are looking into it.',
  film_not_found: 'This dream film could not be found. Please reload the page.',
  film_not_in_review: 'This dream film is not waiting for still confirmation right now.',
  redraw_limit_reached: 'You have used both free redraws for this film. Confirm the stills to make the 20-second video.',
  film_review_missing: 'Two-step film confirmation is not ready on the server yet. Please try again in a minute.',
  not_your_dream: 'Only the dreamer can make a film of this dream.',
  bad_film_option: 'Please pick each film choice from its list.',
  film_options_missing: 'Film styles are not ready on the server yet. Please try again later.',
  bad_film_answers: 'One of your answers could not be saved. Please make it a little shorter.'
};

function explain(e: PostgrestError | null): never | void {
  if (!e) return;
  const hint = e.hint || '';
  const film = FILM_ERRORS[hint];
  if (film) throw new SiteError(hint, film);
  if (hint === 'consent_required') throw new SiteError(hint, 'Please tick the consent box before saving a dream.');
  if (hint === 'sign_in' || e.code === 'PGRST301' || e.code === 'PGRST303') throw new SiteError('sign_in', 'Please sign in again.');
  if (e.code === '42501') throw new SiteError('not_allowed', 'You cannot do that on this dream (it may be private now).');
  if (hint === 'sample_dream') throw new SiteError(hint, 'Sample dreams are made-up examples, so there is no dreamer to message.');
  if (e.code === '23503')
    throw new SiteError('samples_missing', 'This sample dream is not in the database yet. The site owner can load the samples at /setup.');
  if (e.code === '23505') return; // already there (double click)
  if (e.code === '23514') throw new SiteError('invalid', 'That is too short or too long. Please check the text.');
  throw new SiteError(e.code || 'error', 'That did not save. Please try again.');
}

const toFilm = (r: Row): Film => ({
  id: r.id as string,
  dreamId: r.dream_id as string,
  userId: r.user_id as string,
  status: r.status as Film['status'],
  step: (r.step as string) || null,
  tries: (r.tries as number) || 0,
  title: (r.title as string) || null,
  tone: (r.tone as string) || null,
  style: (r.style as string) || 'auto',
  storyboard: r.storyboard && typeof r.storyboard === 'object' ? (r.storyboard as FilmStoryboard) : null,
  seconds: (r.seconds as number) || null,
  videoPath: (r.video_path as string) || null,
  posterPath: (r.poster_path as string) || null,
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string,
  finishedAt: (r.finished_at as string) || null
});

const toDream = (r: Row): GameDream => ({
  id: r.id as string,
  text: r.text,
  lang: r.lang,
  tone: r.tone,
  city: r.city,
  country: r.country,
  region: r.region,
  lat: r.lat,
  lon: r.lon,
  color: r.color,
  symbols: r.symbols || [],
  figures: r.figures || [],
  objects: r.objects || [],
  feelings: r.feelings || [],
  weather: r.weather,
  signals: r.signals || [],
  count: (r.times_dreamt as number) || 1,
  age: r.age_range || '',
  gender: r.gender || '',
  job: r.occupation || '',
  script: r.script || undefined,
  authorId: r.user_id,
  author: r.author_name,
  ts: r.created_at,
  lastTs: r.updated_at,
  likes: 0,
  isPublic: Boolean(r.is_public)
});

export function makeSiteBridge(sb: SupabaseClient) {
  let state: GameState | null = null;
  let emit: () => void = () => {};
  const likeTotals = new Map<string, number>();
  const signed = new Map<string, { url: string; until: number }>();
  /** "Same dream" neighbours from the database (collaborative filtering), kept for a minute per dream. */
  const neighborCache = new Map<string, { at: number; map: Map<string, { score: number; people: number }> }>();
  /** Turns false when the database does not have the recommender yet (its migration has not run). */
  let recsReady = true;
  const viewed = new Set<string>();
  let filmTimer: ReturnType<typeof setTimeout> | undefined;
  /** Turns false when the database has no film_picks yet (its migration has not run): the card then starts from
   *  the dream, as before, and nothing is saved. */
  let picksReady = true;
  /** Choices waiting to be saved, per dream (several quick changes become one call). */
  const picksQueue = new Map<string, Record<string, string>>();
  let picksTimer: ReturnType<typeof setTimeout> | undefined;
  /** The key for Google Maps, asked once. */
  let mapsKey: Promise<string> | undefined;
  /** Places that others share with their public dreams, asked once per dream. */
  const sharedSpots = new Map<string, Promise<Spot | null>>();
  const photoUrls = new Map<string, Promise<string>>();
  /** The last save of a dreamer's answers. Each save waits for the one before it, so an older text never wins. */
  let answersSaving: Promise<void> = Promise.resolve();

  function loginUrl(next = '/') {
    return '/login?next=' + encodeURIComponent(next);
  }

  /** Go to the sign-in page, keeping a half-written dream for when they come back. */
  function goLogin(): never {
    try {
      const draft = (document.querySelector('#cText') as HTMLTextAreaElement | null)?.value.trim();
      if (draft) sessionStorage.setItem(DRAFT_KEY, draft);
    } catch {
      /* storage blocked */
    }
    location.href = loginUrl(location.pathname + location.search);
    throw new SiteError('sign_in', 'Please sign in first.');
  }

  function me(): Account {
    if (!state?.account) goLogin();
    return state!.account!;
  }

  async function loadAccount(): Promise<Account | null> {
    const { data } = await sb.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    const [{ data: p, error }, { data: credits }] = await Promise.all([
      sb.from('profiles').select('display_name,birth_year,gender,occupation,consent_at').eq('id', user.id).maybeSingle(),
      sb.rpc('my_dream_credits')
    ]);
    if (error || !p) return null;
    return {
      id: user.id,
      email: user.email || '',
      name: p.display_name,
      credits: typeof credits === 'number' ? credits : 0,
      consentAt: p.consent_at,
      birthYear: p.birth_year,
      gender: p.gender || '',
      occupation: p.occupation || ''
    };
  }

  async function load(table: Table) {
    if (!state) return;
    const s = state;
    if (table === 'dreams') {
      const [{ data, error }, totals] = await Promise.all([
        sb.from('dreams').select(DREAM_COLUMNS).eq('is_sample', false).order('created_at', { ascending: false }).limit(2000),
        sb.from('dreams').select('id,like_count').gt('like_count', 0).limit(10000)
      ]);
      if (error) throw error;
      s.dreams = (data || []).map(toDream);
      likeTotals.clear();
      for (const r of totals.data || []) likeTotals.set(r.id, r.like_count);
    } else if (table === 'likes') {
      if (!s.account) return void (s.likes = []);
      const { data } = await sb.from('likes').select('dream_id').eq('user_id', s.account.id);
      s.likes = (data || []).map(r => ({ id: r.dream_id + '__' + s.uid, dreamId: r.dream_id, uid: s.uid }));
    } else if (table === 'comments') {
      const { data } = await sb.from('comments').select('id,dream_id,user_id,author_name,text,created_at').order('created_at').limit(5000);
      s.comments = (data || []).map(r => ({ id: r.id, dreamId: r.dream_id, text: r.text, author: r.author_name, authorId: r.user_id, ts: r.created_at }));
    } else if (table === 'messages') {
      if (!s.account) return void (s.messages = []);
      const { data } = await sb.from('messages').select('id,to_dream_id,to_user_id,from_user_id,author_name,text,created_at').order('created_at', { ascending: false }).limit(500);
      s.messages = (data || []).map(r => ({ id: r.id, toDreamId: r.to_dream_id, toAuthorId: r.to_user_id, text: r.text, author: r.author_name, authorId: r.from_user_id, ts: r.created_at }));
    } else if (table === 'links') {
      const { data } = await sb.from('links').select('id,from_dream,to_dream,user_id,created_at').limit(5000);
      s.links = (data || []).map(r => ({ id: r.id, from: r.from_dream, to: r.to_dream, authorId: r.user_id, ts: r.created_at }));
    }
  }

  let ownFilms: PromiseLike<boolean> | undefined;

  /** Films and the film settings. While one of your films is being made, look again every 15 seconds. */
  async function loadFilms() {
    if (!state) return;
    const s = state;
    const films = async () => {
      const ask = (cols: string) => sb.from('dream_films').select(cols).order('created_at', { ascending: false }).limit(2000);
      let r = await ask(FILM_COLUMNS);
      if (r.error && r.error.code === '42703') r = await ask(FILM_COLUMNS_NO_STORYBOARD);
      if (r.error && r.error.code === '42703') r = await ask(FILM_COLUMNS_OLD);
      return r;
    };
    // An error (for example 20261223150000_own_films.sql has not run) means no.
    if (s.account && ownFilms === undefined) ownFilms = sb.rpc('my_films_open').then(r => r.data === true);
    const [list, set, own] = await Promise.all([
      films(),
      sb.from('film_settings').select('films_open,per_user_daily_limit,worker_seen_at').maybeSingle(),
      ownFilms || false
    ]);
    if (!list.error) s.films = ((list.data || []) as unknown as Row[]).map(toFilm);
    s.filmSettings = set.data
      ? { open: Boolean(set.data.films_open), own, perUserDailyLimit: set.data.per_user_daily_limit, workerSeenAt: set.data.worker_seen_at }
      : null;
    clearTimeout(filmTimer);
    const busy = s.account && s.films.some(f => f.userId === s.account!.id && (f.status === 'queued' || f.status === 'running'));
    if (busy) filmTimer = setTimeout(() => refreshFilms(), 15000);
  }

  /** Your saved film card choices. Quiet: on any problem the card simply starts from the dream. */
  async function loadFilmPicks() {
    if (!state || !state.account || !picksReady) return;
    const ask = (cols: string) => sb.from('film_picks').select(cols).order('updated_at', { ascending: false }).limit(500);
    let { data, error } = await ask('dream_id,picks,answers,asked,updated_at');
    // 42703: no "asked" column yet (20261223120000_film_questions.sql has not run). The fixed questions still work.
    if (error && error.code === '42703') ({ data, error } = await ask('dream_id,picks,answers,updated_at'));
    state.filmAnswersReady = !error;
    // 42703: no answers column yet (its migration has not run). The choices still work, and no questions are asked.
    if (error && error.code === '42703') ({ data, error } = await ask('dream_id,picks,updated_at'));
    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01') picksReady = false; // table not there yet
      console.warn('OneDream: no saved film choices', error.message);
      return;
    }
    type PicksRow = { dream_id: string; picks: Record<string, string>; answers?: FilmAnswer[]; asked?: FilmQuestion[]; updated_at: string };
    state.filmPicks = ((data || []) as unknown as PicksRow[]).map(r => ({
      dreamId: r.dream_id,
      picks: r.picks || {},
      answers: r.answers || [],
      asked: r.asked || [],
      at: r.updated_at
    }));
  }

  /** The exact places of your own dreams. An error means the migration has not run: then nobody is asked for one. */
  async function loadSpots() {
    if (!state || !state.account) return;
    const read = (columns: string) => sb.from('dream_spots').select(columns).limit(2000).returns<(Spot & { dream_id: string })[]>();
    let { data, error } = await read(SPOT_COLUMNS);
    state.placePhotosReady = !error;
    if (error?.code === '42703') ({ data, error } = await read(SPOT_COLUMNS_OLD));
    if (error) return console.warn('OneDream: no saved places', error.message);
    state.spots = Object.fromEntries((data || []).map(({ dream_id, ...spot }) => [dream_id, spot]));
  }

  /** Takes the photo of a place out of the private storage. Throws when it is still there. */
  async function dropPhoto(dreamId: string) {
    if (!state?.spots?.[dreamId]?.photo) return;
    const { error } = await sb.storage.from(PHOTO_BUCKET).remove([photoPath(dreamId)]);
    if (error) throw new SiteError('photo', 'The photo of the place could not be deleted, so nothing was changed. Please try again.');
    photoUrls.delete(dreamId);
  }
  const photoPath = (dreamId: string) => `${state!.uid}/${dreamId}.jpg`;

  async function savePicksNow() {
    clearTimeout(picksTimer);
    const jobs = [...picksQueue.entries()];
    picksQueue.clear();
    for (const [dreamId, picks] of jobs) {
      const { error } = await sb.rpc('save_film_picks', { p_dream_id: dreamId, p_picks: picks });
      if (error) {
        if (error.code === 'PGRST202') picksReady = false; // the migration has not run yet
        console.warn('OneDream: film choices not saved', error.message);
      }
    }
  }

  /** Remember film card choices for one of your dreams, quietly (no message, no error shown). The state changes at
   *  once, so the card keeps them; the database gets them half a second later (now = with the next savePicksNow). */
  function saveFilmPicks(dreamId: string, picks: Record<string, string>, now = false) {
    if (!state || !state.account) return;
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(picks || {})) if (FILM_PICK_KEYS.includes(k) && FILM_OPTION.test(String(v))) clean[k] = String(v);
    if (!Object.keys(clean).length) return;
    const old = state.filmPicks.find(p => p.dreamId === dreamId);
    const row = { ...old, dreamId, picks: Object.assign({}, old && old.picks, clean), at: new Date().toISOString() };
    state.filmPicks = [row].concat(state.filmPicks.filter(p => p.dreamId !== dreamId));
    if (!picksReady) return;
    picksQueue.set(dreamId, Object.assign({}, picksQueue.get(dreamId), clean));
    clearTimeout(picksTimer);
    if (!now) picksTimer = setTimeout(() => savePicksNow().catch(() => {}), 500);
  }

  /** Keep the dreamer's answers for one of their dreams (all of them at once: a missing one is an emptied one). Unlike
   *  the choices this is not quiet: people write these by hand, so the card says when they are saved and when not. */
  function saveFilmAnswers(dreamId: string, answers: FilmAnswer[]): Promise<void> {
    me();
    const clean = (answers || [])
      .map(x => ({ id: x.id, q: String(x.q).trim().slice(0, MAX_QUESTION_CHARS), a: plainText(String(x.a)).trim().slice(0, MAX_ANSWER_CHARS).trim() }))
      .filter(x => x.a)
      .slice(0, MAX_ANSWERS);
    const s = state!;
    const old = s.filmPicks.find(p => p.dreamId === dreamId);
    const row: FilmPicks = { picks: {}, ...old, dreamId, answers: clean, at: new Date().toISOString() };
    s.filmPicks = [row].concat(s.filmPicks.filter(p => p.dreamId !== dreamId));
    answersSaving = answersSaving
      .catch(() => {})
      .then(async () => {
        const { error } = await sb.rpc('save_film_answers', { p_dream_id: dreamId, p_answers: clean });
        explain(error);
      });
    return answersSaving;
  }

  /** The film director's next question about one of your dreams. True when Qwen asked one (it is in filmPicks now), false
   *  when the page should ask one of its fixed questions: no Qwen key, today's limit, or no usable answer.
   *  `instead` = the text of the director's last question, not answered yet: the new one takes its place. */
  async function nextFilmQuestion(dreamId: string, instead = ''): Promise<boolean> {
    me();
    await answersSaving; // Qwen reads the answers from the database, so the newest one must be there
    const mine = () => state!.filmPicks.find(p => p.dreamId === dreamId);
    const r = await fetch(`/api/dreams/${encodeURIComponent(dreamId)}/question`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ have: (mine()?.asked || []).length, ...(instead && { instead }) })
    }).catch(() => null);
    if (!r) throw new SiteError('network', 'No connection right now. Please try again.');
    if (r.status === 409) throw new SiteError('busy', 'The director is still thinking. Please try again in a few seconds.');
    if (r.status === 401) throw new SiteError('sign_in', 'Please sign in again.');
    const j = (r.ok ? await r.json().catch(() => null) : null) as { asked?: FilmQuestion[] } | null;
    const old = mine();
    const kept = (old?.asked || []).filter(x => x.q !== instead);
    const got = j && Array.isArray(j.asked) ? j.asked : null;
    if (!got && !instead) return false;
    const row: FilmPicks = { picks: {}, at: new Date().toISOString(), ...old, dreamId, asked: got || kept };
    state!.filmPicks = [row].concat(state!.filmPicks.filter(p => p.dreamId !== dreamId));
    return !!got && got.length > kept.length;
  }

  async function refreshFilms(withAccount = false) {
    await loadFilms().catch(e => console.warn('OneDream: could not load films', e));
    if (withAccount && state) state.account = await loadAccount();
    emit();
  }

  async function refresh(...tables: Table[]) {
    await Promise.all(tables.map(t => load(t).catch(e => console.warn('OneDream: could not load ' + t, e))));
    emit();
  }

  async function refreshAccount() {
    if (!state) return;
    state.account = await loadAccount();
    emit();
  }

  // Others' changes arrive live; refetch the table a moment later (several changes become one fetch).
  const timers = new Map<Table, ReturnType<typeof setTimeout>>();
  function later(t: Table) {
    clearTimeout(timers.get(t));
    timers.set(t, setTimeout(() => refresh(t), 400));
  }

  async function attachStore({ state: s, emit: e, onStatus, api }: AttachArgs) {
    state = s;
    emit = e;
    s.mode = 'site';
    s.canWrite = true;
    for (const t of TABLES) s[t] = [];
    s.films = [];
    s.filmSettings = null;
    s.filmPicks = [];
    s.filmAnswersReady = false;
    s.spots = null;
    s.placePhotosReady = false;
    s.account = await loadAccount();
    s.uid = s.account ? s.account.id : 'guest';
    s.nick = s.account ? s.account.name : 'Guest';

    Object.assign(api, {
      likeTotal(d: GameDream) {
        return (d.mock ? d.likes || 0 : 0) + (likeTotals.get(d.id) || 0);
      },
      async addDream(d: Row) {
        me();
        const row = {
          text: d.text,
          lang: d.lang,
          tone: d.tone || null,
          city: d.city,
          country: d.country,
          region: d.region,
          lat: d.lat,
          lon: d.lon,
          color: d.color,
          symbols: d.symbols || [],
          figures: d.figures || [],
          objects: d.objects || [],
          feelings: d.feelings || [],
          weather: d.weather,
          signals: d.signals || [],
          times_dreamt: d.count || 1,
          age_range: d.age || null,
          gender: d.gender || null,
          occupation: d.job || null,
          script: d.script || null,
          is_public: Boolean(d.isPublic)
        };
        const { data, error } = await sb.from('dreams').insert(row).select('id').single();
        explain(error);
        await refresh('dreams');
        return data!.id as string;
      },
      async bumpCount(d: GameDream) {
        me();
        const { error } = await sb.from('dreams').update({ times_dreamt: Math.min(999, (d.count || 1) + 1) }).eq('id', d.id);
        explain(error);
        await refresh('dreams');
      },
      async setPublic(id: string, on: boolean) {
        me();
        const { error } = await sb.from('dreams').update({ is_public: on }).eq('id', id);
        explain(error);
        await refresh('dreams');
      },
      async deleteDream(id: string) {
        me();
        await dropPhoto(id); // first: the database can't delete a file, and without the dream nobody would find it
        const { error } = await sb.from('dreams').delete().eq('id', id);
        explain(error);
        await Promise.all([refresh('dreams', 'comments', 'links', 'likes'), refreshFilms()]);
      },
      async toggleLike(dreamId: string) {
        const a = me();
        const liked = s.likes.some(l => l.dreamId === dreamId);
        const { error } = liked
          ? await sb.from('likes').delete().eq('dream_id', dreamId).eq('user_id', a.id)
          : await sb.from('likes').insert({ dream_id: dreamId });
        explain(error);
        await refresh('likes', 'dreams');
      },
      async comment(dreamId: string, text: string) {
        me();
        const { error } = await sb.from('comments').insert({ dream_id: dreamId, text });
        explain(error);
        await refresh('comments');
      },
      async message(dream: GameDream, text: string) {
        me();
        const { error } = await sb.from('messages').insert({ to_dream_id: dream.id, text });
        explain(error);
        await refresh('messages');
      },
      async connectDreams(fromId: string, toId: string) {
        me();
        const { error } = await sb.from('links').insert({ from_dream: fromId, to_dream: toId });
        explain(error);
        await refresh('links');
      },
      async unlink(id: string) {
        me();
        const { error } = await sb.from('links').delete().eq('id', id);
        explain(error);
        await refresh('links');
      },
      async giveConsent() {
        const a = me();
        const { error } = await sb.from('profiles').update({ consent_at: new Date().toISOString() }).eq('id', a.id);
        explain(error);
        await refreshAccount();
      },
      /** Make a dream into a film: spends 1 dream credit the first time; a failed film is tried again for free
       *  (with the choices it was first made with). style / people / choices: ids from data/film-options.json. */
      async requestFilm(dreamId: string, pick: { style?: string; people?: string; choices?: Record<string, string> } = {}) {
        me();
        const style = pick.style || 'auto';
        const people = pick.people || 'auto';
        const choices: Record<string, string> = {};
        for (const [k, v] of Object.entries(pick.choices || {})) {
          if (!FILM_CHOICE_KEYS.includes(k) || !FILM_OPTION.test(String(v))) throw new SiteError('bad_film_option', FILM_ERRORS.bad_film_option);
          if (v !== 'auto') choices[k] = v;
        }
        if (!FILM_OPTION.test(style) || !FILM_OPTION.test(people)) throw new SiteError('bad_film_option', FILM_ERRORS.bad_film_option);
        const args: Record<string, unknown> = { p_dream_id: dreamId };
        if (style !== 'auto') args.p_style = style;
        if (people !== 'auto') args.p_people = people;
        if (Object.keys(choices).length) args.p_choices = choices;
        // Remember the whole set (auto included) first, so the next film card starts from it.
        saveFilmPicks(dreamId, { style, people, ...(pick.choices || {}) }, true);
        await savePicksNow();
        const { error } = await sb.rpc('request_dream_film', args);
        // PGRST202: the database still has the old function without choices (the film_options migration has not run).
        if (error && error.code === 'PGRST202') throw new SiteError('film_options_missing', FILM_ERRORS.film_options_missing);
        explain(error);
        await refreshFilms(true);
      },
      /** Gate 3: the yes to the next step: the pictures of a storyboard, or the 20 s video of the pictures. No extra credit.
       *  stage = what the page shows; when something else waits by now, nothing starts and the page is drawn again. */
      async confirmFilm(dreamId: string, stage?: string) {
        me();
        const { error } = await sb.rpc('confirm_dream_film', { p_dream_id: dreamId, ...(stage ? { p_stage: stage } : {}) });
        if (error && error.code === 'PGRST202') throw new SiteError('film_review_missing', FILM_ERRORS.film_review_missing);
        explain(error);
        await refreshFilms(true);
      },
      /** Gate 3: redraw storyboard + key stills (up to 2 free redraws per film), optionally with a correction note or updated choices. */
      async redrawFilm(dreamId: string, opts: { note?: string; style?: string; people?: string; choices?: Record<string, string> } = {}) {
        me();
        const args: Record<string, unknown> = { p_dream_id: dreamId, p_note: String(opts.note || '').trim().slice(0, 400) };
        if (opts.style !== undefined) {
          const style = opts.style || 'auto';
          if (!FILM_OPTION.test(style)) throw new SiteError('bad_film_option', FILM_ERRORS.bad_film_option);
          args.p_style = style;
        }
        if (opts.people !== undefined) {
          const people = opts.people || 'auto';
          if (!FILM_OPTION.test(people)) throw new SiteError('bad_film_option', FILM_ERRORS.bad_film_option);
          args.p_people = people;
        }
        if (opts.choices !== undefined) {
          const choices: Record<string, string> = {};
          for (const [k, v] of Object.entries(opts.choices || {})) {
            if (!FILM_CHOICE_KEYS.includes(k) || !FILM_OPTION.test(String(v))) throw new SiteError('bad_film_option', FILM_ERRORS.bad_film_option);
            if (v !== 'auto') choices[k] = v;
          }
          args.p_choices = choices;
        }
        if (opts.style !== undefined || opts.people !== undefined || opts.choices !== undefined) {
          saveFilmPicks(
            dreamId,
            { ...(opts.style ? { style: opts.style } : {}), ...(opts.people ? { people: opts.people } : {}), ...(opts.choices || {}) },
            true
          );
          await savePicksNow();
        }
        const { error } = await sb.rpc('redraw_dream_film', args);
        if (error && error.code === 'PGRST202') throw new SiteError('film_review_missing', FILM_ERRORS.film_review_missing);
        explain(error);
        await refreshFilms(true);
      },
      saveFilmPicks,
      saveFilmAnswers,
      nextFilmQuestion,
      /** The key for Google Maps, or '' where Street View is not offered (no key on the site, or Google's country rules). */
      streetViewKey(): Promise<string> {
        mapsKey ??= fetch('/api/street-view')
          .then(r => (r.ok ? r.json() : { key: '' }))
          .then((j: { key?: string }) => j.key || '')
          .catch(() => '');
        return mapsKey;
      },
      /** Keep the exact place of one of your dreams, with its photo; null takes both away. */
      async saveSpot(dreamId: string, spot: Spot | null) {
        me();
        const { photo, ...place } = spot || {};
        if (photo instanceof Blob) {
          const { error } = await sb.storage.from(PHOTO_BUCKET).upload(photoPath(dreamId), photo, { contentType: 'image/jpeg', cacheControl: '0', upsert: true });
          if (error) throw new SiteError('photo', 'The photo did not save. Please try again, or keep the place without it.');
          photoUrls.delete(dreamId);
        } else if (!photo) await dropPhoto(dreamId);
        const { error } = spot
          ? await sb.from('dream_spots').upsert({ ...place, ...(s.placePhotosReady ? { photo: !!photo } : {}), name: plainText(spot.name).trim(), look: plainText(spot.look || '').trim(), dream_id: dreamId })
          : await sb.from('dream_spots').delete().eq('dream_id', dreamId);
        explain(error);
        await loadSpots();
        emit();
      },
      /** Your own photo of a place, to show it to you. */
      spotPhoto(dreamId: string): Promise<string> {
        let p = photoUrls.get(dreamId);
        if (!p) {
          p = sb.storage.from(PHOTO_BUCKET).download(photoPath(dreamId), {}, { cache: 'no-store' }).then(r => (r.data ? URL.createObjectURL(r.data) : ''));
          photoUrls.set(dreamId, p);
        }
        return p;
      },
      /** The place somebody shares with their public dream, or null. */
      sharedSpot(dreamId: string): Promise<Spot | null> {
        let p = sharedSpots.get(dreamId);
        if (!p) {
          p = Promise.resolve(sb.rpc('dream_spot', { p_dream_id: dreamId })).then(r => (r.data as Spot) || null);
          sharedSpots.set(dreamId, p);
        }
        return p;
      },
      /** The whole storyboard of your own film, or null. */
      async filmBoard(dreamId: string): Promise<FilmBoard | null> {
        const { data } = await sb.from('film_picks').select('board').eq('dream_id', dreamId).maybeSingle();
        return (data?.board as FilmBoard) || null;
      },
      /** Signed links (1 hour) to watch a finished film and see its poster. */
      async filmUrls(f: Film) {
        const out: { video: string | null; poster: string | null } = { video: null, poster: null };
        for (const [k, p] of [['video', f.videoPath], ['poster', f.posterPath]] as const) {
          if (!p) continue;
          const hit = signed.get(p);
          if (hit && hit.until > Date.now()) {
            out[k] = hit.url;
            continue;
          }
          const { data, error } = await sb.storage.from(FILM_BUCKET).createSignedUrl(p, 3600);
          if (error || !data) continue;
          signed.set(p, { url: data.signedUrl, until: Date.now() + 50 * 60000 });
          out[k] = data.signedUrl;
        }
        return out;
      },
      /** Signed links to the key stills (available live once stills finish, and after the film is done). */
      async filmStills(f: Film) {
        try {
          const r = await fetch(`/api/films/${encodeURIComponent(f.id)}/stills`, { credentials: 'same-origin' });
          if (!r.ok) return [];
          const j = (await r.json()) as { stills?: { id: string; url: string }[] };
          return Array.isArray(j.stills) ? j.stills : [];
        } catch {
          return [];
        }
      },
      /** What people do, for "Who has the same dream as you": dream id -> { score, people }. Null when the
       *  database cannot answer (then the list falls back to how alike the dreams are). */
      async sameNeighbors(dreamId: string) {
        if (!recsReady) return null;
        const hit = neighborCache.get(dreamId);
        if (hit && Date.now() - hit.at < 60000) return hit.map;
        const { data, error } = await sb.rpc('same_dream_neighbors', { p_dream_id: dreamId, p_limit: 300 });
        if (error) {
          if (error.code === 'PGRST202') recsReady = false; // the recommender's migration has not run yet
          console.warn('OneDream: no same-dream neighbours', error.message);
          return null;
        }
        const map = new Map<string, { score: number; people: number }>();
        for (const r of (data || []) as { dream_id: string; score: number; people: number }[]) map.set(r.dream_id, { score: r.score, people: r.people });
        neighborCache.set(dreamId, { at: Date.now(), map });
        return map;
      },
      /** Note that a signed-in person opened a dream (once per page visit; the database counts once per 10 minutes). */
      noteView(dreamId: string) {
        if (!state?.account || !recsReady || viewed.has(dreamId)) return;
        viewed.add(dreamId);
        sb.rpc('note_dream_view', { p_dream_id: dreamId }).then(({ error }) => {
          if (error && error.code === 'PGRST202') recsReady = false;
        });
      },
      async saveProfile(p: { birthYear?: number | null; gender?: string; occupation?: string }) {
        const a = me();
        const { error } = await sb
          .from('profiles')
          .update({ birth_year: p.birthYear || null, gender: p.gender || null, occupation: p.occupation || null })
          .eq('id', a.id);
        explain(error);
        await refreshAccount();
      }
    });

    await Promise.all([refresh(...TABLES), refreshFilms(), loadFilmPicks().catch(() => {}), loadSpots().catch(() => {})]);
    // Changes made just before the tab closes or reloads are saved too.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && picksQueue.size) savePicksNow().catch(() => {}); });
    onStatus?.('site');

    // Live updates from other visitors, plus a slow refresh in case the live link drops.
    const channel = sb.channel('onedream-db');
    for (const t of TABLES) channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => later(t));
    let filmLater: ReturnType<typeof setTimeout> | undefined;
    const filmsChanged = () => {
      clearTimeout(filmLater);
      filmLater = setTimeout(() => refreshFilms(true), 400);
    };
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'dream_films' }, filmsChanged);
    // The worker checks in every few minutes; only a change of open/closed needs a new picture.
    channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'film_settings' }, p => {
      const n = p.new as Row;
      if (!state || !n) return;
      const open = Boolean(n.films_open);
      const changed = !state.filmSettings || state.filmSettings.open !== open;
      state.filmSettings = { open, own: Boolean(state.filmSettings?.own), perUserDailyLimit: n.per_user_daily_limit as number, workerSeenAt: (n.worker_seen_at as string) || null };
      if (changed) emit();
    });
    channel.subscribe();
    setInterval(() => {
      if (document.visibilityState === 'visible') {
        refresh(...TABLES);
        refreshFilms();
      }
    }, 120000);
    sb.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') location.reload();
    });
  }

  return {
    kind: 'onedream-site' as const,
    attachStore,
    loginUrl,
    goLogin,
    /** A dream someone was writing before they went to sign in. Read once. */
    takeDraft(): string {
      try {
        const d = sessionStorage.getItem(DRAFT_KEY) || '';
        sessionStorage.removeItem(DRAFT_KEY);
        return d;
      } catch {
        return '';
      }
    }
  };
}
