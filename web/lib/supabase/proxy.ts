import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, hasSupabase } from '@/lib/env';

/** Refreshes the sign-in cookie on each request, so people stay signed in. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!hasSupabase) return response;

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        // Keep CDNs from caching a response that carries someone's session.
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, String(value)));
      }
    }
  });

  // Nothing may run between createServerClient and getClaims(), or people get signed out at random.
  await supabase.auth.getClaims();
  return response;
}
