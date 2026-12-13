import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { sampleRows } from '@/lib/samples';

// Loads the 1,000 sample dreams into the database (needed for likes, comments and
// links on them, and for Similar Dream search later). Safe to press twice: rows
// that are already there are skipped. Needs a signed-in visitor and the secret key.
export async function POST() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'SUPABASE_SECRET_KEY is not set on the server.' }, { status: 500 });

  const rows = await sampleRows();
  const before = await admin.from('dreams').select('id', { count: 'exact', head: true }).eq('is_sample', true);
  if (before.error) return NextResponse.json({ error: before.error.message }, { status: 500 });
  if ((before.count ?? 0) >= rows.length) return NextResponse.json({ loaded: before.count, added: 0 });

  for (let i = 0; i < rows.length; i += 250) {
    const { error } = await admin.from('dreams').upsert(rows.slice(i, i + 250), { onConflict: 'id', ignoreDuplicates: true });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const after = await admin.from('dreams').select('id', { count: 'exact', head: true }).eq('is_sample', true);
  return NextResponse.json({ loaded: after.count, added: (after.count ?? 0) - (before.count ?? 0) });
}
