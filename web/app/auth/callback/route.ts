import { NextResponse, type NextRequest } from 'next/server';
import { safeNext } from '@/lib/next-path';
import { createClient } from '@/lib/supabase/server';

// Where the email links land (sign-up confirmation and "email me a link").
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'));
  const err = url.searchParams.get('error_description');
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
    return NextResponse.redirect(new URL('/login?error=' + encodeURIComponent('That link did not work (' + error.message + '). Open it on the same device and browser where you asked for it, or sign in with your password.'), url.origin));
  }
  return NextResponse.redirect(new URL('/login?error=' + encodeURIComponent(err || 'That link is not complete. Please ask for a new one.'), url.origin));
}
