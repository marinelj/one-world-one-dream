import 'server-only';
import { hasSupabase, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '@/lib/env';

export type SocialProviders = { google: boolean; apple: boolean };

const OFF: SocialProviders = { google: false, apple: false };

/**
 * Which "Continue with ..." buttons to show on /login.
 * A button shows only after its provider is switched on in Supabase (Authentication > Sign In / Providers),
 * so nobody lands on Supabase's "provider is not enabled" error page.
 * Asks Supabase's public settings endpoint, at most once a minute. If Supabase can't be reached,
 * the buttons stay hidden and email sign-in still works.
 */
export async function socialProviders(): Promise<SocialProviders> {
  if (!hasSupabase) return OFF;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000)
    });
    if (!res.ok) return OFF;
    const body = (await res.json()) as { external?: Record<string, unknown> };
    return { google: body.external?.google === true, apple: body.external?.apple === true };
  } catch {
    return OFF;
  }
}
