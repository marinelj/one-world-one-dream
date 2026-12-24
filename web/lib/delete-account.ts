import 'server-only';
import { fulfillCheckout, getStripe } from '@/lib/stripe';
import { createAdminClient } from '@/lib/supabase/admin';

export type DeleteResult = 'deleted' | 'payment' | 'not_ready' | 'server';

/** The files a dream film has in the private `films` bucket (dreamclip/worker/worker.py puts them there). */
const FILM_FILES = ['film.mp4', 'poster.jpg', 'still1.jpg', 'still2.jpg', 'still3.jpg', 'still4.jpg', 'still5.jpg'];

/**
 * Closes the payment pages this person left open, so nobody can pay for an account that is gone.
 * Returns false when one of them was already paid or is still being confirmed: then we must not delete yet.
 */
async function closeOpenPayments(admin: NonNullable<ReturnType<typeof createAdminClient>>, userId: string): Promise<boolean> {
  const stripe = getStripe();
  if (!stripe) return true;
  const { data, error } = await admin
    .from('orders')
    .select('provider_ref')
    .eq('user_id', userId)
    .eq('provider', 'stripe')
    .eq('status', 'pending')
    .not('provider_ref', 'is', null)
    .order('created_at', { ascending: false })
    .limit(10);
  if (error) throw error;
  for (const { provider_ref: id } of data ?? []) {
    let session;
    try {
      session = await stripe.checkout.sessions.retrieve(id);
    } catch (e) {
      if ((e as { code?: string }).code === 'resource_missing') continue; // made with another key (test or live)
      throw e;
    }
    if (session.status === 'open') session = await stripe.checkout.sessions.expire(id);
    if (session.status === 'complete') {
      await fulfillCheckout(id); // adds the dreams if it is paid; does nothing if Stripe is still confirming it
      return false;
    }
  }
  return true;
}

/** The photos of places this person added (supabase/migrations/20261224190000_place_photos.sql), all in one folder. */
async function placePhotos(admin: NonNullable<ReturnType<typeof createAdminClient>>, userId: string): Promise<string[]> {
  const paths: string[] = [];
  for (;;) {
    const { data } = await admin.storage.from('place-photos').list(userId, { limit: 1000, offset: paths.length });
    paths.push(...(data ?? []).map(f => `${userId}/${f.name}`));
    if ((data ?? []).length < 1000) return paths;
  }
}

/**
 * Deletes an account and everything that belongs to it. The database does most of it: every table points at the
 * account with "on delete cascade" (dreams, films, likes, comments, messages, links, choices, credits, orders).
 * The film files and the photos of places are removed right after; if that fails, the film worker removes them later
 * (Worker.sweep).
 */
export async function deleteAccount(userId: string): Promise<DeleteResult> {
  const admin = createAdminClient();
  if (!admin) return 'not_ready';
  try {
    if (!(await closeOpenPayments(admin, userId))) return 'payment';

    const { data: films, error: filmsError } = await admin.from('dream_films').select('id').eq('user_id', userId);
    if (filmsError) throw filmsError;
    const photos = await placePhotos(admin, userId);

    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw error;

    const paths = (films ?? []).flatMap(f => FILM_FILES.map(name => `${f.id}/${name}`));
    for (let i = 0; i < paths.length; i += 1000) {
      const { error: filesError } = await admin.storage.from('films').remove(paths.slice(i, i + 1000));
      if (filesError) console.error('delete account: film files left for the worker to remove', filesError.message);
    }
    for (let i = 0; i < photos.length; i += 1000) {
      const { error: filesError } = await admin.storage.from('place-photos').remove(photos.slice(i, i + 1000));
      if (filesError) console.error('delete account: photos of places left for the worker to remove', filesError.message);
    }
    return 'deleted';
  } catch (e) {
    console.error('delete account failed', e instanceof Error ? e.message : e);
    return 'server';
  }
}
