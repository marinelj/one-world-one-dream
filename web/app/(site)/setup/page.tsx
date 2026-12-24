import { headers } from 'next/headers';
import { socialProviders } from '@/lib/auth-providers';
import { hasSupabase, secretKey, SUPABASE_URL } from '@/lib/env';
import { qwenAccess } from '@/lib/director-questions';
import { stripeMode, webhookSecret } from '@/lib/stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import SeedButton from './SeedButton';

export const metadata = { title: 'Setup · One World, One Dream', robots: { index: false } };
export const dynamic = 'force-dynamic';

type Check = { state: 'yes' | 'no' | 'wait'; title: string; detail: React.ReactNode };

// A checklist for whoever runs the site: what is set up, and what to do next.
// It shows only yes/no, never a key.
export default async function SetupPage() {
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`;
  const checks: Check[] = [];
  let signedIn: string | null = null;
  let samples = 0;
  let tablesOk = false;

  checks.push(
    hasSupabase
      ? { state: 'yes', title: 'Supabase address and public key are set', detail: <code>{SUPABASE_URL}</code> }
      : { state: 'no', title: 'Supabase address and public key are missing', detail: <>Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> in Vercel, then redeploy.</> }
  );

  if (hasSupabase) {
    const supabase = await createClient();
    const [{ data: claims }, count] = await Promise.all([
      supabase.auth.getClaims(),
      supabase.from('dreams').select('id', { count: 'exact', head: true }).eq('is_sample', true)
    ]);
    signedIn = (claims?.claims?.email as string | undefined) ?? null;
    tablesOk = !count.error;
    samples = count.count ?? 0;
    checks.push(
      tablesOk
        ? { state: 'yes', title: 'The dream database is ready', detail: 'Tables and safety rules are in place.' }
        : { state: 'no', title: 'The dream database is not set up', detail: <>In Supabase, open SQL Editor, paste <code>supabase/migrations/20261212000000_foundation.sql</code> and press Run. ({count.error?.message})</> }
    );
  }

  checks.push(
    secretKey()
      ? { state: 'yes', title: 'The secret key is set (server only)', detail: 'Used here to load the sample dreams.' }
      : { state: 'wait', title: 'The secret key is not set', detail: <>Add <code>SUPABASE_SECRET_KEY</code> in Vercel to load the sample dreams. Never put it in a <code>NEXT_PUBLIC_</code> variable.</> }
  );

  checks.push({
    state: 'wait',
    title: 'Sign-in links come back to this address',
    detail: <>In Supabase, open Authentication, then URL Configuration. Set Site URL to <code>{origin}</code> and add <code>{origin}/**</code> to Redirect URLs. This page cannot check it for you.</>
  });

  // Optional: "Continue with Google / Apple" on /login. Each button shows by itself once switched on in Supabase.
  if (hasSupabase) {
    const social = await socialProviders();
    checks.push(
      social.google
        ? { state: 'yes', title: 'Sign in with Google is on', detail: 'The Google button shows on the sign-in page.' }
        : { state: 'wait', title: 'Sign in with Google is off (optional)', detail: <>Follow section H of <code>docs/OWNER-STEPS.md</code>: make a Google sign-in client, then switch Google on in Supabase, Authentication, Sign In / Providers.</> },
      social.apple
        ? { state: 'yes', title: 'Sign in with Apple is on', detail: 'The Apple button shows on the sign-in page. Its secret ends after 6 months: make a new one before then.' }
        : { state: 'wait', title: 'Sign in with Apple is off (optional)', detail: <>Needs the Apple Developer Program (99 USD a year). Steps: section I of <code>docs/OWNER-STEPS.md</code>.</> }
    );
  }

  checks.push(
    signedIn
      ? { state: 'yes', title: 'You are signed in', detail: signedIn }
      : { state: 'wait', title: 'Make your own account', detail: <><a href="/login?next=/setup">Sign up here</a>, then come back to this page.</> }
  );

  const sampleCheck: Check =
    samples >= 1000
      ? { state: 'yes', title: 'The 1,000 sample dreams are in the database', detail: 'People can like, comment on and connect to them.' }
      : { state: 'wait', title: `Sample dreams in the database: ${samples} of 1,000`, detail: signedIn && tablesOk && secretKey() ? 'Press the button below once.' : 'Needs the database, the secret key and your account first.' };
  checks.push(sampleCheck);

  // Dream films (phase 3): the table, the film worker on the Mac Studio, and the owner's switch.
  let filmsOpen = false;
  if (hasSupabase && tablesOk) {
    const supabase = await createClient();
    const { data: fs, error: fsError } = await supabase.from('film_settings').select('films_open,worker_seen_at,worker_note').maybeSingle();
    if (fsError || !fs) {
      checks.push({ state: 'wait', title: 'Dream films are not set up yet', detail: <>In Supabase, open SQL Editor, paste <code>supabase/migrations/20261213000000_dream_films.sql</code> and press Run.</> });
    } else {
      filmsOpen = Boolean(fs.films_open);
      // The film choices (style, faces and people) need the third SQL file.
      const { error: styleError } = await supabase.from('dream_films').select('style').limit(1);
      if (styleError) {
        checks.push({ state: 'wait', title: 'Film choices are not set up yet', detail: <>In Supabase, open SQL Editor, paste <code>supabase/migrations/20261214000000_film_options.sql</code> and press Run.</> });
      }
      const seenMin = fs.worker_seen_at ? Math.round((Date.now() - Date.parse(fs.worker_seen_at)) / 60000) : null;
      checks.push(
        seenMin !== null && seenMin <= 10
          ? { state: 'yes', title: 'The film worker is running', detail: <>Last check-in {seenMin} min ago: {fs.worker_note}</> }
          : { state: 'wait', title: seenMin === null ? 'The film worker has never checked in' : `The film worker last checked in ${seenMin} min ago`, detail: <>Start it on the computer that holds the AI keys: see <code>dreamclip/worker/README.md</code>.</> }
      );
      checks.push(
        fs.films_open
          ? { state: 'yes', title: 'Dream films are open', detail: 'People can spend a dream credit to make a film. Each film costs you about 9 CNY in AI calls.' }
          : { state: 'wait', title: 'Dream films are closed', detail: <>When the worker runs and you are ready to pay for AI calls (about 9 CNY per film), open Supabase, Table Editor, <code>film_settings</code>, and set <code>films_open</code> to true.</> }
      );
    }
  }

  // The film director's live questions (lib/director-questions.ts).
  checks.push(
    qwenAccess(process.env)
      ? { state: 'yes', title: 'The film director has its key', detail: 'It can ask its own questions about a dream, one at a time.' }
      : { state: 'wait', title: 'The film director has no key yet', detail: <>Dreamers get the fixed questions. Add the secret <code>QWEN_API_KEY</code> in Cloudflare: <code>docs/OWNER-STEPS.md</code>, step 5c.</> }
  );

  // The exact place of a dream in Google Street View (js/spot.js).
  if (hasSupabase && tablesOk) {
    const { error: spotError } = await createAdminClient()?.from('dream_spots').select('dream_id', { head: true }).limit(1) ?? { error: null };
    const key = Boolean(process.env.GOOGLE_MAPS_KEY);
    checks.push(
      key && !spotError
        ? { state: 'yes', title: 'Street View is on', detail: 'Dreamers can point to the exact place of a dream. Visitors in countries where Google does not allow its maps, such as mainland China, do not see the button.' }
        : { state: 'wait', title: 'Street View is off (optional)', detail: <>{spotError ? <>Run <code>supabase/migrations/20261224130000_dream_spots.sql</code> in the Supabase SQL Editor. </> : null}{key ? null : <>Add <code>GOOGLE_MAPS_KEY</code> in Cloudflare. </>}Steps: <code>docs/OWNER-STEPS.md</code>, part L.</> }
    );
  }

  // The dreamer's own photo of that place.
  if (hasSupabase && tablesOk) {
    const { error: photoError } = await createAdminClient()?.from('dream_spots').select('photo', { head: true }).limit(1) ?? { error: null };
    checks.push(
      photoError
        ? { state: 'wait', title: 'Photos of places are off (optional)', detail: <>Run <code>supabase/migrations/20261224190000_place_photos.sql</code> in the Supabase SQL Editor.</> }
        : { state: 'yes', title: 'Photos of places are on', detail: 'Dreamers can add their own photo of the place of a dream, and the film is drawn after it.' }
    );
  }

  // Dream packs (Stripe): the 4th SQL file, the two keys, and test or live mode.
  if (hasSupabase && tablesOk) {
    const supabase = await createClient();
    const { error: packError } = await supabase.from('orders').select('amount_minor').limit(1);
    if (packError) {
      checks.push({ state: 'wait', title: 'Dream packs are not set up in the database', detail: <>In Supabase, open SQL Editor, paste <code>supabase/migrations/20261215160000_dream_packs.sql</code> and press Run.</> });
    }
  }
  const mode = stripeMode();
  checks.push(
    mode === 'off'
      ? { state: 'wait', title: 'Stripe is not connected', detail: <>To sell dream packs, add <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code> in Vercel. Steps: <code>docs/OWNER-STEPS.md</code>, part J.</> }
      : mode === 'test' && filmsOpen
        ? { state: 'wait', title: 'Stripe is in test mode, so buying is closed while films are open', detail: <>Test dreams are free (card 4242), so they must never pay for real films. To sell, switch to live keys: <code>docs/OWNER-STEPS.md</code>, step 43.</> }
      : mode === 'test'
        ? { state: 'yes', title: 'Stripe is connected in test mode', detail: <>No real money. Try a purchase on <a href="/buy">/buy</a> with card 4242 4242 4242 4242. Test buying closes by itself when films open.</> }
        : { state: 'yes', title: 'Stripe is connected in live mode', detail: 'Real payments. Packs can be bought while dream films are open.' }
  );
  if (mode !== 'off') {
    checks.push(
      webhookSecret()
        ? { state: 'yes', title: 'The Stripe webhook secret is set', detail: <>Stripe sends paid orders to <code>{origin}/api/stripe/webhook</code>. Check its deliveries in Stripe, Workbench, Webhooks.</> }
        : { state: 'no', title: 'The Stripe webhook secret is missing', detail: <>Without it, dreams are only added when the buyer comes back to the site. Add <code>STRIPE_WEBHOOK_SECRET</code> (starts with <code>whsec_</code>) in Vercel.</> }
    );
  }

  return (
    <main className="site wide">
      <a className="brand" href="/">One World, <b>One Dream</b></a>
      <h1>Site setup</h1>
      <p className="lead">A checklist for whoever runs this site. Green means done.</p>
      <div className="card">
        <ul className="checks">
          {checks.map(c => (
            <li key={c.title} className={c.state}>
              <span className="mark" aria-label={c.state === 'yes' ? 'done' : c.state === 'no' ? 'problem' : 'to do'}>{c.state === 'yes' ? '✓' : c.state === 'no' ? '!' : '•'}</span>
              <div><b>{c.title}</b><span>{c.detail}</span></div>
            </li>
          ))}
        </ul>
        {samples < 1000 && signedIn && tablesOk && secretKey() ? <SeedButton /> : null}
      </div>
      <p className="note"><a href="/">Back to the globe</a></p>
    </main>
  );
}
