import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, secretKey } from '@/lib/env';

/** Supabase with the secret key: skips Row Level Security. Server only, and only for setup jobs. */
export function createAdminClient() {
  const key = secretKey();
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
