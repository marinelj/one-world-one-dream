import { type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // Skip static files (Next's own, the game's js, data, assets and fonts) and Stripe's webhook, which has no sign-in.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|js/|data/|assets/|fonts/|api/stripe/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|glb|mp4|json|woff2)$).*)']
};
