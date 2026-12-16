import { NextResponse, type NextRequest } from 'next/server';
import { safeNext } from '@/lib/next-path';
import { createClient } from '@/lib/supabase/server';

// Where people land after the email links (sign-up confirmation, "email me a link")
// and after "Continue with Apple / Google" (via=apple or via=google).
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'));
  const social = url.searchParams.get('via') === 'apple' ? 'Apple' : url.searchParams.get('via') === 'google' ? 'Google' : null;
  const err = url.searchParams.get('error_description') || url.searchParams.get('error');
  const back = (text: string) => NextResponse.redirect(new URL('/login?error=' + encodeURIComponent(text) + '&next=' + encodeURIComponent(next), url.origin));
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
    return back(
      social
        ? `Signing in with ${social} did not finish (${error.message}). Please try again in this browser.`
        : 'That link did not work (' + error.message + '). Open it on the same device and browser where you asked for it, or sign in with your password.'
    );
  }
  if (err) return back(social ? `${social} did not sign you in: ${err}` : err);
  return back('That link is not complete. Please ask for a new one.');
}
