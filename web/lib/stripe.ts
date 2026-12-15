import 'server-only';
import Stripe from 'stripe';
import { createAdminClient } from '@/lib/supabase/admin';

// Stripe, server only. Two settings in Vercel (never NEXT_PUBLIC_):
//   STRIPE_SECRET_KEY      sk_test_... while testing (no real money), sk_live_... to sell for real
//   STRIPE_WEBHOOK_SECRET  whsec_... from the webhook destination in the Stripe Dashboard

export type StripeMode = 'off' | 'test' | 'live';

export function stripeMode(): StripeMode {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (/^(sk|rk)_live_/.test(key)) return 'live';
  if (/^(sk|rk)_test_/.test(key)) return 'test';
  return 'off';
}

export function webhookSecret(): string {
  return process.env.STRIPE_WEBHOOK_SECRET || '';
}

let client: Stripe | null = null;

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (stripeMode() === 'off') return null;
  if (!client) {
    // STRIPE_API_BASE points the server at a fake Stripe for the automated tests. It only works with a test key.
    const base = stripeMode() === 'test' && process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
    client = new Stripe(key, {
      appInfo: { name: 'OneDream dream packs' },
      maxNetworkRetries: 2,
      ...(base ? { host: base.hostname, port: base.port, protocol: base.protocol.replace(':', '') as 'http' | 'https' } : {})
    });
  }
  return client;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FulfillResult =
  | { state: 'paid'; added: number; orderId: string }
  | { state: 'refunded'; orderId: string }
  | { state: 'unpaid'; orderId: string }
  | { state: 'failed'; orderId: string }
  | { state: 'not_ours' };

/** A database error worth a retry (Stripe retries the webhook when we answer 500). */
export class PackError extends Error {
  constructor(public code: string, message?: string) {
    super(message || code);
  }
}

/**
 * Adds a paid pack's dreams. Safe to call many times, also at the same time, for the same session:
 * the database adds them once. Always asks Stripe for the session itself, so it never trusts
 * what a browser or a webhook body says about the payment.
 */
export async function fulfillCheckout(sessionId: string): Promise<FulfillResult> {
  const stripe = getStripe();
  const admin = createAdminClient();
  if (!stripe || !admin) throw new PackError('not_configured', 'Stripe or the Supabase secret key is not set.');
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return { state: 'not_ours' };

  const s = await stripe.checkout.sessions.retrieve(sessionId);
  const orderId = s.client_reference_id || s.metadata?.order_id || '';
  if (s.mode !== 'payment' || !UUID.test(orderId) || !s.metadata?.pack) return { state: 'not_ours' };

  if (s.payment_status !== 'paid') {
    // Still open, or waiting for a slow payment method. Close the order only when Stripe says it is over.
    if (s.status === 'expired') return closeCheckout(s);
    return { state: 'unpaid', orderId };
  }

  const paymentRef = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null;
  const { data, error } = await admin.rpc('fulfill_dream_pack', {
    p_order_id: orderId,
    p_session_id: s.id,
    p_amount_minor: s.amount_total,
    p_currency: s.currency,
    p_livemode: s.livemode,
    p_payment_ref: paymentRef
  });
  if (error) {
    if (error.hint === 'order_not_found') return { state: 'not_ours' };
    throw new PackError(error.hint || 'db_error', error.message);
  }
  const r = data as { status: string; added: number };
  return r.status === 'refunded' ? { state: 'refunded', orderId } : { state: 'paid', added: r.added, orderId };
}

/** The session expired or its slow payment failed: mark the order failed (only if it is still pending). */
export async function closeCheckout(s: Stripe.Checkout.Session): Promise<FulfillResult> {
  const admin = createAdminClient();
  const orderId = s.client_reference_id || s.metadata?.order_id || '';
  if (!admin) throw new PackError('not_configured');
  if (!UUID.test(orderId)) return { state: 'not_ours' };
  const { data, error } = await admin.rpc('fail_dream_pack', { p_order_id: orderId, p_session_id: s.id });
  if (error) throw new PackError('db_error', error.message);
  if (data === 'failed') return { state: 'failed', orderId };
  if (data === 'paid') return { state: 'paid', added: 0, orderId };
  if (data === 'refunded') return { state: 'refunded', orderId };
  return { state: 'not_ours' }; // no such order, or it belongs to another session
}

/** Asks Stripe for the session, then closes its order if it was not paid. */
export async function closeCheckoutById(sessionId: string): Promise<FulfillResult> {
  const stripe = getStripe();
  if (!stripe) throw new PackError('not_configured');
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return { state: 'not_ours' };
  const s = await stripe.checkout.sessions.retrieve(sessionId);
  if (s.payment_status === 'paid') return fulfillCheckout(s.id);
  return closeCheckout(s);
}

/** A payment was fully refunded in Stripe: take back the dreams of that pack that are not spent yet. */
export async function refundPayment(paymentRef: string): Promise<number | null> {
  const admin = createAdminClient();
  if (!admin) throw new PackError('not_configured');
  const { data, error } = await admin.rpc('refund_dream_pack', { p_payment_ref: paymentRef });
  if (error) throw new PackError('db_error', error.message);
  return data as number | null;
}
