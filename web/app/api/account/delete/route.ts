import { NextResponse, type NextRequest } from 'next/server';
import { deleteAccount } from '@/lib/delete-account';
import { hasSupabase } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

// The form on /account/delete posts here. It cannot be undone, so it needs all three: a request from our own
// page, a signed-in person (checked with Supabase, not only the cookie), and the word DELETE typed in.

const back = (request: NextRequest, query: string) =>
  NextResponse.redirect(new URL('/account/delete?' + query, request.url), { status: 303 });

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return new NextResponse('Forbidden', { status: 403 });
  if (!hasSupabase) return back(request, 'error=not_ready');

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(new URL('/login?next=/account/delete', request.url), { status: 303 });

  const form = await request.formData().catch(() => null);
  if (String(form?.get('confirm') ?? '').trim().toUpperCase() !== 'DELETE') return back(request, 'error=confirm');

  const result = await deleteAccount(data.user.id);
  if (result !== 'deleted') return back(request, 'error=' + result);

  await supabase.auth.signOut({ scope: 'local' }); // clears the sign-in cookies; the account itself is gone
  const done = back(request, 'done=1');
  done.headers.set('Clear-Site-Data', '"storage"'); // the unsent dream draft and settings kept in this browser
  return done;
}
