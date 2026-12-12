'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Mode = 'signin' | 'signup' | 'link';

// Supabase's error texts, in plainer words.
function plain(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'The email or password is wrong.';
  if (m.includes('email not confirmed')) return 'Please open the link in the email we sent you first, then sign in.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'This email already has an account. Sign in instead.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries just now. Please wait a little and try again.';
  if (m.includes('password') && m.includes('6')) return 'Please use a password of at least 6 characters.';
  if (m.includes('not authorized') || m.includes('not allowed')) return 'This email cannot get sign-in emails yet. Sign up with a password instead, or ask the site owner.';
  return message;
}

export default function LoginForm({ next, error }: { next: string; error: string | null }) {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(error ? { ok: false, text: plain(error) } : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const back = `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        location.href = next;
        return;
      }
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: back } });
        if (error) throw error;
        if (data.session) {
          location.href = next;
          return;
        }
        setMsg({ ok: true, text: `Almost done: we sent a link to ${email}. Open it on this device to finish signing up.` });
      } else {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: back } });
        if (error) throw error;
        setMsg({ ok: true, text: `We sent a sign-in link to ${email}. Open it on this device.` });
      }
    } catch (err) {
      setMsg({ ok: false, text: plain(err instanceof Error ? err.message : String(err)) });
    }
    setBusy(false);
  }

  const tab = (m: Mode, label: string) => (
    <button type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setMsg(null); }}>
      {label}
    </button>
  );

  return (
    <form className="card" onSubmit={submit}>
      <div className="tabs" role="tablist">
        {tab('signin', 'Sign in')}
        {tab('signup', 'Create account')}
        {tab('link', 'Email me a link')}
      </div>
      <label htmlFor="email">Email</label>
      <input id="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
      {mode !== 'link' && (
        <>
          <label htmlFor="password">Password{mode === 'signup' ? ' (at least 6 characters)' : ''}</label>
          <input id="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={6} value={password} onChange={e => setPassword(e.target.value)} />
        </>
      )}
      <button className="btn full" type="submit" disabled={busy}>
        {busy ? 'One moment…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create my account' : 'Send me a link'}
      </button>
      {msg && <div className={'msg ' + (msg.ok ? 'ok' : 'err')} role={msg.ok ? 'status' : 'alert'}>{msg.text}</div>}
      {mode === 'signup' && <p className="note">We keep a hash of your password, never the password itself.</p>}
    </form>
  );
}
