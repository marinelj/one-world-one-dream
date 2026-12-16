'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Mode = 'signin' | 'signup' | 'link';
type Social = 'google' | 'apple';

// Supabase's error texts, in plainer words.
function plain(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'The email or password is wrong.';
  if (m.includes('email not confirmed')) return 'Please open the link in the email we sent you first, then sign in.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'This email already has an account. Sign in instead.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries just now. Please wait a little and try again.';
  if (m.includes('password') && m.includes('6')) return 'Please use a password of at least 6 characters.';
  if (m.includes('not authorized') || m.includes('not allowed')) return 'This email cannot get sign-in emails yet. Sign up with a password instead, or ask the site owner.';
  if (m.includes('cancel') || m.includes('access_denied') || m.includes('access denied')) return 'Sign-in was cancelled. You can try again.';
  if (m.includes('provider is not enabled')) return 'This way to sign in is switched off right now. Please use your email.';
  return message;
}

// Official marks: Apple and Google ask sites to show their own logo and colours on these buttons.
const AppleMark = () => (
  <svg aria-hidden="true" viewBox="0 0 17 20" width="17" height="20"><path fill="currentColor" d="M14.06 10.62c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.19-1.73-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.1 8.79.73 1.06 1.6 2.25 2.75 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.67-2.14.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.31-.89-2.32-3.54zM11.86 4.15c.61-.74 1.02-1.76.91-2.79-.88.04-1.94.59-2.57 1.32-.56.65-1.06 1.69-.93 2.69.98.08 1.98-.5 2.59-1.22z"/></svg>
);
const GoogleMark = () => (
  <svg aria-hidden="true" viewBox="0 0 48 48" width="20" height="20"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
);

export default function LoginForm({ next, error, providers }: { next: string; error: string | null; providers: { google: boolean; apple: boolean } }) {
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

  // Apple / Google: Supabase sends the person to Apple or Google, then back to /auth/callback with a one-time code.
  async function social(provider: Social) {
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const back = `${location.origin}/auth/callback?next=${encodeURIComponent(next)}&via=${provider}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      // Google: always ask which Google account, so a shared computer doesn't pick the wrong one.
      options: { redirectTo: back, queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined }
    });
    if (error) {
      setMsg({ ok: false, text: plain(error.message) });
      setBusy(false);
    }
    // On success the browser is already on its way to Apple or Google.
  }

  const tab = (m: Mode, label: string) => (
    <button type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setMsg(null); }}>
      {label}
    </button>
  );

  return (
    <form className="card" onSubmit={submit}>
      {(providers.apple || providers.google) && (
        <div className="social">
          {providers.apple && (
            <button type="button" className="sso apple" disabled={busy} onClick={() => social('apple')}>
              <AppleMark /><span>Continue with Apple</span>
            </button>
          )}
          {providers.google && (
            <button type="button" className="sso google" disabled={busy} onClick={() => social('google')}>
              <GoogleMark /><span>Continue with Google</span>
            </button>
          )}
          <div className="or" role="separator"><span>or use your email</span></div>
        </div>
      )}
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
