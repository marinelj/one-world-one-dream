import { socialProviders } from '@/lib/auth-providers';
import { hasSupabase } from '@/lib/env';
import { safeNext } from '@/lib/next-path';
import { createClient } from '@/lib/supabase/server';
import LoginForm from './LoginForm';

export const metadata = { title: 'Sign in · One World, One Dream' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  let email: string | null = null;
  if (hasSupabase) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    email = (data?.claims?.email as string | undefined) ?? null;
  }
  const providers = email ? { google: false, apple: false } : await socialProviders();
  return (
    <main className="site">
      <a className="brand" href="/">One World, <b>One Dream</b></a>
      {!hasSupabase ? (
        <>
          <h1>Sign-in is not set up yet</h1>
          <p className="lead">The site has no Supabase settings. The game still works, but dreams stay in this browser. If you run this site, open <a href="/setup">/setup</a>.</p>
        </>
      ) : email ? (
        <>
          <h1>You are signed in</h1>
          <p className="lead">Signed in as <b>{email}</b>.</p>
          <div className="card">
            <a className="btn" href={next}>Go to the globe</a>
            <form method="post" action="/auth/signout" style={{ display: 'inline', marginLeft: 8 }}>
              <button className="btn ghost" type="submit">Sign out</button>
            </form>
          </div>
        </>
      ) : (
        <>
          <h1>Your dreams, on every device</h1>
          <p className="lead">Share dreams, like, comment, and hear from people who had the same dream. You get an anonymous dream name; your email is never shown. Your first dream video is free.</p>
          <LoginForm next={next} error={sp.error ?? null} providers={providers} />
        </>
      )}
      <p className="note"><a href="/">Back to the globe</a> · <a href="/privacy">Privacy</a></p>
    </main>
  );
}
