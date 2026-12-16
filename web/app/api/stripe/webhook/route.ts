import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { closeCheckoutById, fulfillCheckout, getStripe, PackError, refundPayment, webhookSecret } from '@/lib/stripe';

// Stripe calls this when something happens to a payment. Every call must carry Stripe's signature
// (checked against STRIPE_WEBHOOK_SECRET with the raw body), so nobody else can add dreams.
// The same event can arrive twice, or out of order: the database adds a pack's dreams only once.
//
// Events to send here (Stripe Dashboard > Workbench > Webhooks):
//   checkout.session.completed, checkout.session.async_payment_succeeded   -> add the dreams
//   checkout.session.async_payment_failed, checkout.session.expired         -> close the order
//   charge.refunded                                                        -> take back unspent dreams

export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = webhookSecret();
  if (!stripe || !secret) return new NextResponse('Stripe is not set up on this site.', { status: 503 });

  const body = await request.text();
  const signature = request.headers.get('stripe-signature') || '';
  let event: Stripe.Event;
  try {
    // The async check uses Web Crypto, which works on both Node.js and Cloudflare Workers.
    event = await stripe.webhooks.constructEventAsync(body, signature, secret);
  } catch {
    return new NextResponse('Bad signature.', { status: 400 });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const r = await fulfillCheckout(event.data.object.id);
        console.log(`stripe: ${event.type} ${event.data.object.id} -> ${r.state}${r.state === 'paid' ? ` (+${r.added})` : ''}`);
        break;
      }
      case 'checkout.session.async_payment_failed':
      case 'checkout.session.expired': {
        const r = await closeCheckoutById(event.data.object.id);
        console.log(`stripe: ${event.type} ${event.data.object.id} -> ${r.state}`);
        break;
      }
      case 'charge.refunded': {
        const charge = event.data.object;
        const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
        // Only a full refund takes dreams back; a part refund is the owner's own call.
        if (charge.refunded && pi) {
          const taken = await refundPayment(pi);
          console.log(`stripe: refund ${pi} -> ${taken === null ? 'no pack order' : `took back ${taken}`}`);
        }
        break;
      }
      default:
        break; // Not an event we use.
    }
  } catch (e) {
    // 500 makes Stripe try again later (and shows the failure under Event deliveries).
    const code = e instanceof PackError ? e.code : 'error';
    console.error(`stripe: ${event.type} ${event.id} failed: ${code}`, e instanceof Error ? e.message : e);
    return NextResponse.json({ received: false, error: code }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
