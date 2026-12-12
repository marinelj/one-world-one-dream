// Supabase settings. NEXT_PUBLIC_* values are built into the browser code, so
// they must be written out in full here (Next.js replaces them at build time).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

/** True when the site can talk to Supabase. Without it the game still runs, saving to this browser only. */
export const hasSupabase = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

/** Server only. Never import this value into a client component. */
export function secretKey(): string {
  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}
