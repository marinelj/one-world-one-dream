import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { safeNext } from '@/lib/next-path';
import { createClient } from '@/lib/supabase/server';

// For email templates that link to {{ .SiteURL }}/auth/confirm?token_hash=...&type=...
// This works even when the link is opened in another browser.
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const token_hash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const next = safeNext(url.searchParams.get('next'));
  if (token_hash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
    return NextResponse.redirect(new URL('/login?error=' + encodeURIComponent(error.message), url.origin));
  }
  return NextResponse.redirect(new URL('/login?error=' + encodeURIComponent('That link is not complete. Please ask for a new one.'), url.origin));
}
