// The website's link between the game (js/store.js, js/app.js) and Supabase.
// js/store.js calls attachStore() when window.OneDreamSite exists; from then on
// the game's Store reads and writes the shared database instead of the browser.
// Row Level Security in the database decides what each visitor can see and do.
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';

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
};

type StoreApi = Record<string, unknown>;
type AttachArgs = { state: GameState; emit: () => void; onStatus?: (status: string, code?: string) => void; api: StoreApi };

const DREAM_COLUMNS =
  'id,user_id,author_name,is_public,text,lang,tone,city,country,region,lat,lon,color,symbols,figures,objects,feelings,weather,signals,times_dreamt,age_range,gender,occupation,script,like_count,created_at,updated_at';
const TABLES = ['dreams', 'likes', 'comments', 'messages', 'links'] as const;
type Table = (typeof TABLES)[number];
const DRAFT_KEY = 'owod.draft';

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

function explain(e: PostgrestError | null): never | void {
  if (!e) return;
  const hint = e.hint || '';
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
        const { error } = await sb.from('dreams').delete().eq('id', id);
        explain(error);
        await refresh('dreams', 'comments', 'links', 'likes');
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

    await refresh(...TABLES);
    onStatus?.('site');

    // Live updates from other visitors, plus a slow refresh in case the live link drops.
    const channel = sb.channel('onedream-db');
    for (const t of TABLES) channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => later(t));
    channel.subscribe();
    setInterval(() => {
      if (document.visibilityState === 'visible') refresh(...TABLES);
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
