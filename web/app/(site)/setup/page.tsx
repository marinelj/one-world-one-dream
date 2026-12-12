import { headers } from 'next/headers';
import { hasSupabase, secretKey, SUPABASE_URL } from '@/lib/env';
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
