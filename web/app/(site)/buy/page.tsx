import { hasSupabase } from '@/lib/env';
import { FREE_DREAMS, PACKS } from '@/lib/packs';
import { fulfillCheckout, stripeMode } from '@/lib/stripe';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'More dreams · One World, One Dream' };

const ERRORS: Record<string, string> = {
  not_ready: 'Buying dreams is not open yet. Please come back soon.',
  bad_pack: 'Please pick one of the packs below.',
  closed: 'Packs open together with dream films. Please come back soon.',
  test_closed: 'Test buying is closed while dream films are open. Real buying opens soon.',
  busy: 'You started several payments in the last hour. Please finish one, or try again later.',
  stripe: 'The payment page could not open. Nothing was charged. Please try again.',
  server: 'Something went wrong on our side. Nothing was charged. Please try again.'
};

type Order = { pack: string; dreams: number; amount_minor: number; currency: string; status: string; created_at: string; provider_ref: string | null; livemode: boolean | null };

const money = (o: Pick<Order, 'amount_minor' | 'currency'>) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: o.currency.toUpperCase() }).format(o.amount_minor / 100);

// The shop page: your dreams left, the packs, and the thank-you after Stripe sends you back here.
export default async function BuyPage({ searchParams }: { searchParams: Promise<{ session_id?: string; canceled?: string; error?: string }> }) {
  const sp = await searchParams;
  const mode = stripeMode();
  let signedIn = false;
  let credits = 0;
  let filmsOpen = false;
  let orders: Order[] = [];
  let thanks: Order | null = null;
  let checkFailed = false;

  if (hasSupabase) {
    const supabase = await createClient();
    const { data: claims } = await supabase.auth.getClaims();
    signedIn = Boolean(claims?.claims?.sub);

    // Back from Stripe: add the dreams now if the webhook has not done it yet (both are safe together).
    if (signedIn && sp.session_id && mode !== 'off') {
      try {
        await fulfillCheckout(sp.session_id);
      } catch (e) {
        checkFailed = true;
        console.error('buy: could not check the payment', e instanceof Error ? e.message : e);
      }
    }

    const [{ data: fs }, bal, list] = await Promise.all([
      supabase.from('film_settings').select('films_open').maybeSingle(),
      signedIn ? supabase.rpc('my_dream_credits') : Promise.resolve({ data: 0 }),
      signedIn
        ? supabase.from('orders').select('pack,dreams,amount_minor,currency,status,created_at,provider_ref,livemode').in('status', ['paid', 'refunded', 'pending']).order('created_at', { ascending: false }).limit(10)
        : Promise.resolve({ data: [] as Order[] })
    ]);
    filmsOpen = Boolean(fs?.films_open);
    credits = typeof bal.data === 'number' ? bal.data : 0;
    orders = (list.data as Order[] | null) ?? [];
    if (sp.session_id) thanks = orders.find(o => o.provider_ref === sp.session_id) ?? null;
    orders = orders.filter(o => o.status !== 'pending');
  }

  // Test mode gives free dreams (card 4242), so it only sells while films are closed: a test dream
  // must never pay for a real film. Live mode sells only while films are open.
  const canBuy = (mode === 'test' && !filmsOpen) || (mode === 'live' && filmsOpen);
  const error = sp.error ? ERRORS[sp.error] ?? ERRORS.server : null;

  return (
    <main className="site wide">
      {thanks && thanks.status === 'pending' ? <meta httpEquiv="refresh" content="3" /> : null}
      <a className="brand" href="/">One World, <b>One Dream</b></a>
      <h1>More dreams</h1>
      <p className="lead">Each dream becomes a 20-second film, seen through your own eyes. Your first one is free. Dreams you buy never expire.</p>

      {mode === 'test' ? (
        <p className="msg test" role="note"><b>Test mode.</b> No real money moves. On Stripe&apos;s page, pay with card <code>4242 4242 4242 4242</code>, any future date, any 3 numbers.</p>
      ) : null}

      {thanks && thanks.status === 'paid' ? (
        <p className="msg ok" role="status"><b>Thank you!</b> {thanks.dreams} dreams were added. You now have <b>{credits}</b>.</p>
      ) : thanks && thanks.status === 'pending' ? (
        <p className="msg" role="status">{checkFailed ? 'We could not check your payment just now.' : 'Stripe is still confirming your payment.'} This page checks again in a few seconds. If you paid, your dreams will arrive.</p>
      ) : null}
      {sp.canceled ? <p className="msg" role="status">Payment canceled. Nothing was charged.</p> : null}
      {error ? <p className="msg err" role="alert">{error}</p> : null}

      {signedIn ? <p className="balance">Dreams left: <b>{credits}</b></p> : null}

      <div className="packs">
        <div className="card pack">
          <h2>{FREE_DREAMS} dream</h2>
          <p className="price">Free</p>
          <p className="note">For everyone who makes an account.</p>
          <div className="act">{signedIn ? <p className="note"><b>Already yours.</b></p> : <a className="btn full" href="/login?next=/buy">Sign up</a>}</div>
        </div>
        {PACKS.map(p => (
          <div key={p.id} className={'card pack' + (p.dreams === 8 ? ' best' : '')}>
            <h2>{p.dreams} dreams</h2>
            <p className="price">{p.price}</p>
            <p className="note">{p.note}</p>
            <div className="act">
              {!signedIn ? (
                <a className="btn full" href="/login?next=/buy">Sign in to buy</a>
              ) : (
                <form method="post" action="/api/checkout">
                  <input type="hidden" name="pack" value={p.id} />
                  <button className="btn full" type="submit" disabled={!canBuy}>Buy {p.dreams} dreams</button>
                </form>
              )}
            </div>
          </div>
        ))}
      </div>

      {!canBuy ? <p className="note">{mode === 'live' ? 'Packs open together with dream films.' : mode === 'test' ? 'Test buying is closed while dream films are open. Real buying opens soon.' : 'Buying dreams opens soon.'}</p> : null}
      {canBuy && !filmsOpen ? <p className="note">Dream films are not open yet. Dreams you buy wait in your account until they are.</p> : null}
      <p className="note">Payments go through Stripe. Pay by card, and where Stripe offers it, Alipay or WeChat Pay. We never see your card number.</p>

      {orders.length ? (
        <>
          <h2>Your purchases</h2>
          <ul className="orders">
            {orders.map(o => (
              <li key={o.created_at}>
                {new Date(o.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}: {o.dreams} dreams, {money(o)}
                {o.status === 'refunded' ? ' (refunded)' : ''}{o.livemode === false ? ' (test)' : ''}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="note"><a href="/">Back to the globe</a></p>
    </main>
  );
}
