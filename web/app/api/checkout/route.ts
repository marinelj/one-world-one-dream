import { NextResponse, type NextRequest } from 'next/server';
import { findPack } from '@/lib/packs';
import { getStripe, stripeMode } from '@/lib/stripe';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

// "Buy" on /buy posts here with a pack id. We make a pending order, then a Stripe Checkout
// Session for exactly that order, and send the buyer to Stripe's payment page.
// The price comes from lib/packs.ts, never from the browser.

const back = (request: NextRequest, query: string) => NextResponse.redirect(new URL('/buy?' + query, request.url), { status: 303 });

export async function POST(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const from = request.headers.get('origin');
  if (from && from !== origin) return new NextResponse('Forbidden', { status: 403 });

  const stripe = getStripe();
  const admin = createAdminClient();
  if (!stripe || !admin) return back(request, 'error=not_ready');

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  const email = claims?.claims?.email as string | undefined;
  if (!userId) return NextResponse.redirect(new URL('/login?next=/buy', request.url), { status: 303 });

  const form = await request.formData().catch(() => null);
  const pack = findPack(form?.get('pack'));
  if (!pack) return back(request, 'error=bad_pack');

  // Selling for real only makes sense once dreams can be made into films. And test mode (free
  // dreams with card 4242) only while films are closed, so a test dream can never pay for a real film.
  const { data: fs } = await admin.from('film_settings').select('films_open').maybeSingle();
  const filmsOpen = Boolean(fs?.films_open);
  if (stripeMode() === 'live' && !filmsOpen) return back(request, 'error=closed');
  if (stripeMode() === 'test' && filmsOpen) return back(request, 'error=test_closed');

  // Someone pressing Buy again and again: at most 5 unfinished orders an hour.
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from('orders').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'pending').gte('created_at', hourAgo);
  if ((count ?? 0) >= 5) return back(request, 'error=busy');

  const { data: order, error } = await admin
    .from('orders')
    .insert({ user_id: userId, pack: pack.id, dreams: pack.dreams, amount_minor: pack.amountMinor, currency: pack.currency, provider: 'stripe', status: 'pending' })
    .select('id')
    .single();
  if (error || !order) {
    console.error('checkout: could not make the order', error?.message);
    return back(request, 'error=server');
  }

  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: pack.currency,
              unit_amount: pack.amountMinor,
              product_data: {
                name: `${pack.dreams} dreams · One World, One Dream`,
                description: `${pack.dreams} more of your dreams made into 20-second films. They never expire.`
              }
            }
          }
        ],
        client_reference_id: order.id,
        metadata: { order_id: order.id, pack: pack.id },
        payment_intent_data: { metadata: { order_id: order.id, pack: pack.id } },
        ...(email ? { customer_email: email } : {}),
        submit_type: 'pay',
        locale: 'auto',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        success_url: `${origin}/buy?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/buy?canceled=1`
      },
      { idempotencyKey: `dream-pack-${order.id}` }
    );
    const { error: refError } = await admin.from('orders').update({ provider_ref: session.id, livemode: session.livemode }).eq('id', order.id);
    if (refError || !session.url) throw new Error(refError?.message || 'Stripe gave no payment page.');
    return NextResponse.redirect(session.url, { status: 303 });
  } catch (e) {
    console.error('checkout: Stripe session failed', e instanceof Error ? e.message : e);
    await admin.from('orders').update({ status: 'failed' }).eq('id', order.id);
    return back(request, 'error=stripe');
  }
}
