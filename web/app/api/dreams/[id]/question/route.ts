import { NextResponse, type NextRequest } from 'next/server';
import { askQwen, isPlanKey, qwenAccess, type Asked, type Told } from '@/lib/director-questions';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

// The next question of the film director about one of your own dreams (lib/director-questions.ts). The film card calls
// this only when the dreamer taps the button, so no dream is ever sent to Qwen without that tap.
//
// Body: { have: how many of the director's questions the page shows, instead?: the text of its last question }. With
// `instead`, that question is taken away and the new one takes its place, so a question that does not fit never uses up
// one of the 3. Only the last question can go, and only while it has no answer.
//
// QWEN_API_KEY is a Worker secret. Without it every dreamer gets the fixed questions ({ fixed: true }). With a personal
// plan key, so does everybody who is not in the table film_question_dreamers.

type Started =
  | { state: 'ask'; call: number; text: string; asked: Asked[]; answers: Told[]; brief: string | null }
  | { state: 'have' | 'done' | 'busy' | 'limit'; asked: Asked[] };

const say = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const from = request.headers.get('origin');
  if (from && from !== request.nextUrl.origin) return say({ error: 'forbidden' }, 403);
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  let have = Math.max(0, Math.min(3, Math.trunc(Number(body?.have)) || 0));
  const instead = typeof body?.instead === 'string' ? body.instead : '';

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) return say({ error: 'sign_in' }, 401);

  const admin = createAdminClient();
  const access = qwenAccess(process.env);
  if (!admin || !access) return say({ fixed: true });

  let refused = '';
  if (instead) {
    const mine = { user_id: userId, dream_id: id };
    const { data: row } = await admin.from('film_picks').select('asked, answers').match(mine).maybeSingle<{ asked: Asked[]; answers: Told[] }>();
    const last = row?.asked[row.asked.length - 1];
    // The question's own text is compared, so a second tap or another tab can't take away the new question.
    if (row && last && last.q === instead && !row.answers.some(x => x.id === last.id)) {
      const { error } = await admin.from('film_picks').update({ asked: row.asked.slice(0, -1) }).match(mine);
      if (error) console.error('question: could not take one back', error.code, error.message);
      else { refused = last.q; have = row.asked.length - 1; }
    }
  }

  const { data, error } = await admin.rpc('start_film_question', { p_user: userId, p_dream_id: id, p_have: have, p_plan: isPlanKey(access.key) });
  if (error) {
    if (error.hint === 'not_your_dream') return say({ error: 'not_your_dream' }, 404);
    console.error('question: could not start', error.code, error.message); // PGRST202: its migration has not run yet
    return say({ fixed: true });
  }
  const s = data as Started;
  if (s.state === 'busy') return say({ error: 'busy' }, 409);
  if (s.state === 'limit') return say({ fixed: true });
  if (s.state !== 'ask') return say({ asked: s.asked });

  const got = await askQwen({ ...s, refused }, access, m => console.warn('question:', m));
  const saved = await admin.rpc('save_film_question', {
    p_user: userId, p_dream_id: id, p_call: s.call, p_question: got.question || null, p_brief: got.brief || null,
    p_answers: s.answers, p_cny: Number(got.cny.toFixed(4))
  });
  if (saved.error) console.error('question: could not save', saved.error.code, saved.error.message);
  return got.question && !saved.error ? say({ asked: saved.data as Asked[] }) : say({ fixed: true });
}
