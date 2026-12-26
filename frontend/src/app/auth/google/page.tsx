'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AuthPanel } from '@/components/Pearl';
import { apiAuthed, supabase } from '@/lib/supabase';

export default function GoogleCallback() {
  const started = useRef(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function login() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      window.history.replaceState(window.history.state, '', '/auth/google');
      if (params.has('error')) throw new Error();
      if (params.get('start') === '1') {
        const result = await supabase.auth.signInWithOAuth({
          provider: 'google', options: { redirectTo: window.location.origin + '/auth/google' },
        });
        if (result.error) throw result.error;
        return;
      }
      if (!code) throw new Error();
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error || !data.session) throw new Error();
      const steps = await apiAuthed<{completed:boolean}[]>('/onboarding/status', data.session.access_token);
      window.location.replace(steps.every(step => step.completed) ? '/overview' : '/onboarding');
    }
    login().catch(() => setError('Google sign-in could not finish. Please try again or use email.'));
  }, []);
  return <AuthPanel art="lock" label="Sign in">
    <h1>Continue with Google</h1>
    {error ? <p role="alert">{error}</p> : <p role="status">Connecting…</p>}
    <Link href="/login">Back to login</Link>
  </AuthPanel>;
}
