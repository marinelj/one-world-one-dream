import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 5 key stills; a film made before 22 December 2026 has only the first 3. */
const STILL_NAMES = ['still1.jpg', 'still2.jpg', 'still3.jpg', 'still4.jpg', 'still5.jpg'] as const;

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!UUID.test(id)) return NextResponse.json({ stills: [] }, { status: 400 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ stills: [] }, { status: 503 });

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;

  const { data: film } = await admin
    .from('dream_films')
    .select('id, status, dream_id')
    .eq('id', id)
    .maybeSingle();
  if (!film) return NextResponse.json({ stills: [] }, { status: 404 });

  const { data: dream } = await admin
    .from('dreams')
    .select('user_id, is_public')
    .eq('id', film.dream_id)
    .maybeSingle();
  if (!dream) return NextResponse.json({ stills: [] }, { status: 404 });

  const isOwner = Boolean(userId && dream.user_id === userId);
  const canView = film.status === 'done' ? Boolean(dream.is_public || isOwner) : isOwner;
  if (!canView) return NextResponse.json({ stills: [] }, { status: 403 });

  const { data: listed } = await admin.storage.from('films').list(id, { limit: 20 });
  const present = new Set((listed ?? []).map(item => item.name));

  const stills: { id: string; url: string }[] = [];
  for (const name of STILL_NAMES) {
    if (!present.has(name)) continue;
    const { data, error } = await admin.storage.from('films').createSignedUrl(`${id}/${name}`, 3600);
    if (!error && data?.signedUrl) {
      stills.push({ id: name.replace('.jpg', ''), url: data.signedUrl });
    }
  }

  return NextResponse.json({ stills }, { headers: { 'Cache-Control': 'no-store' } });
}
