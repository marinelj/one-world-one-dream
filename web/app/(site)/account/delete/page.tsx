import { hasSupabase } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Delete my account · One World, One Dream', robots: { index: false } };

const ERRORS: Record<string, string> = {
  confirm: 'Please type DELETE in the box first. Nothing was deleted.',
  payment: 'A payment of yours is still being confirmed, so nothing was deleted. Please try again in a few minutes.',
  not_ready: 'This is not ready on the server yet. Nothing was deleted.',
  server: 'Something went wrong on our side. Please try again in a few minutes.'
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export default async function DeleteAccountPage({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  const sp = await searchParams;
  let email: string | null = null;
  let dreams = 0;
  let films = 0;
  let credits = 0;

  if (hasSupabase && !sp.done) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const id = data?.claims?.sub as string | undefined;
    if (id) {
      email = (data?.claims?.email as string | undefined) || 'your account';
      const [d, f, c] = await Promise.all([
        supabase.from('dreams').select('id', { count: 'exact', head: true }).eq('user_id', id),
        supabase.from('dream_films').select('id', { count: 'exact', head: true }).eq('user_id', id),
        supabase.rpc('my_dream_credits')
      ]);
      dreams = d.count ?? 0;
      films = f.count ?? 0;
      credits = typeof c.data === 'number' ? c.data : 0;
    }
  }

  const error = sp.error ? ERRORS[sp.error] ?? ERRORS.server : null;

  return (
    <main className="site">
      <a className="brand" href="/">One World, <b>One Dream</b></a>
      {sp.done ? (
        <>
          <h1>Your account is deleted</h1>
          <p className="lead">Your dreams, films, comments and messages are gone. Thank you for dreaming with us.</p>
        </>
      ) : !email ? (
        <>
          <h1>Delete my account</h1>
          <p className="lead">Please sign in first, so we know which account is yours.</p>
          <a className="btn" href="/login?next=/account/delete">Sign in</a>
        </>
      ) : (
        <>
          <h1>Delete my account</h1>
          <p className="lead">You are signed in as <b>{email}</b>.</p>
          <div className="card">
            <p style={{ marginTop: 0 }}>This deletes, for good:</p>
            <ul className="plain">
              <li>your account and your dream name</li>
              <li>{plural(dreams, 'dream')} and {plural(films, 'dream film')}</li>
              <li>your likes, comments, messages and connections</li>
              {credits > 0 ? <li><b>{plural(credits, 'dream video')} you have not used yet</b></li> : null}
            </ul>
            <p className="note">We cannot bring any of it back. If you bought dreams, Stripe keeps its own record of the payment.</p>
            {error ? <p className="msg err" role="alert">{error}</p> : null}
            <form method="post" action="/api/account/delete">
              <label htmlFor="confirm">Type DELETE to confirm</label>
              <input id="confirm" name="confirm" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} required />
              <button className="btn full danger" type="submit">Delete my account</button>
            </form>
          </div>
        </>
      )}
      <p className="note"><a href="/">Back to the globe</a></p>
    </main>
  );
}
