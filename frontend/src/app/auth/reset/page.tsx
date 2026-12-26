'use client';

import { AuthPanel } from '@/components/Pearl';
import { PasswordField } from '@/components/PasswordField';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabase, updatePassword, hasRecoverySession } from '@/lib/supabase';

export default function ResetPassword() {
  const [state, setState] = useState<'checking' | 'invalid' | 'ready' | 'saving' | 'done'>('checking');
  const [error, setError] = useState('');

  useEffect(() => {
    const params = `${window.location.search}${window.location.hash}`;
    const hasToken = /(?:access_token|token_hash|code)=|type=recovery/.test(params);
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'PASSWORD_RECOVERY' || hasRecoverySession(session.user.id))) {
        setState('ready');
      } else if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
        setState(old => old === 'saving' || old === 'done' ? old : 'invalid');
      }
    });
    if (!hasToken) {
      // The client may have consumed the recovery fragment before hydration.
      void supabase.auth.getSession().then(({data:{session}}) => {
        setState(session && hasRecoverySession(session.user.id) ? 'ready' : 'invalid');
      });
      return () => data.subscription.unsubscribe();
    }
    const timer = setTimeout(() => setState(old => old === 'checking' ? 'invalid' : old), 5000);
    return () => {
      clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== 'ready') return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password'));
    if (password !== form.get('confirmation')) {
      setError('The two passwords must match.');
      return;
    }
    setState('saving');
    setError('');
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session || !hasRecoverySession(data.session.user.id)) {
        setState('invalid');
        return;
      }
      await updatePassword(password);
      const { error } = await supabase.auth.signOut();
      if (error) await supabase.auth.signOut({ scope: 'local' });
      setState('done');
    } catch {
      setError('Could not change the password. Try a different password or request another link.');
      setState('ready');
    }
  }

  const input = {
    display: 'block', width: '100%', padding: 14, marginTop: 6, fontSize: 16,
    background: 'var(--canvas)', color: 'inherit', border: '1px solid var(--border)', borderRadius: 12,
  };
  return (
    <AuthPanel art="time" label="Password reset">
      <h1>{state === 'invalid' ? 'Link expired or invalid' : 'Reset password'}</h1>
      {state === 'checking' && <p role="status">Checking your link…</p>}
      {state === 'invalid' && (
        <p>
          This link is invalid or expired. <Link className="ruby" href="/forgot-password">Request a new link</Link>{' '}
          <Link href="/login">Back to login</Link>
        </p>
      )}
      {state === 'done' && <p>Password updated. <Link href="/login">Log in again</Link></p>}
      {(state === 'ready' || state === 'saving') && (
        <form onSubmit={submit} style={{ display: 'grid', gap: 18 }}>
          <label>New password (at least 8 characters)
            <PasswordField name="password" type="password" autoComplete="new-password" required minLength={8} style={input} />
          </label>
          <label>Confirm password
            <PasswordField name="confirmation" type="password" autoComplete="new-password" required minLength={8} style={input} />
          </label>
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={state === 'saving'} style={{ ...input, background: 'var(--primary)', color: 'var(--canvas)' }}>
            {state === 'saving' ? 'Saving…' : 'Update password'}
          </button>
        </form>
      )}
    </AuthPanel>
  );
}
