'use client';

import { GoogleLogin } from '@/components/GoogleLogin';
import { AuthPanel } from '@/components/Pearl';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { signIn, apiAuthed, api } from '@/lib/supabase';

export default function LoginPage() {
  const router = useRouter();
  const [verification, setVerification] = useState('');
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('verification');
    if (result) {
      setVerification(result);
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [statement,setStatement]=useState('');
  const [appealNotice,setAppealNotice]=useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({
    email: '',
    password: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const { session } = await signIn(form.email, form.password);
      if (!session) throw new Error();
      const steps = await apiAuthed<{ step: string; completed: boolean }[]>('/onboarding/status', session.access_token)
        .catch(() => null);
      if (!steps) {
        setError('Unable to check account status. Please try again.');
        return;
      }
      const complete = steps.every(s => s.completed);
      router.replace(complete ? '/overview' : '/onboarding');
    } catch (err: any) {
      setError('Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPanel art="lock" label="Welcome back" split>
        <h1>Log in</h1>
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', marginBottom: '24px' }}>
          {verification === 'complete' ? 'Email verified. Log in to continue.' : 'Pick up where you left off.'}
        </p>

        {verification === 'expired' && <div role="alert">
          This link expired or was already used. Try logging in, or enter your email below to request another link.
          <button type="button" disabled={loading || !form.email.trim()} onClick={async () => {
            setLoading(true);
            setError('');
            try {
              await api('/auth/verify/resend', { method: 'POST', body: JSON.stringify({email: form.email.trim()}) });
              setVerification('sent');
            } catch { setError('Could not request a link. Try again later.'); }
            finally { setLoading(false); }
          }}>Resend verification email</button>
        </div>}
        {verification === 'sent' && <p role="status">Check your inbox for a new link.</p>}
        {error && (
          <div role="alert"
            style={{
              background: 'var(--danger)',
              color: 'var(--surface)',
              padding: '12px 16px',
              borderRadius: '12px',
              marginBottom: '16px',
              fontSize: '14px',
            }}
          >
            {error}
          </div>
        )}

        <GoogleLogin />
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label htmlFor="login-email" style={{ display: 'block', marginBottom: '4px', fontSize: '14px', fontWeight: 500 }}>
              Email
            </label>
            <input id="login-email"
              type="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
              style={{
                width: '100%',
                padding: '12px 16px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                background: 'var(--canvas)',
                color: 'var(--text-primary)',
                fontSize: '16px',
              }}
            />
          </div>
          <div>
            <label htmlFor="login-password" style={{ display: 'block', marginBottom: '4px', fontSize: '14px', fontWeight: 500 }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input id="login-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Your password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  paddingRight: '48px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  background: 'var(--canvas)',
                  color: 'var(--text-primary)',
                  fontSize: '16px',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  fontSize: '14px',
                  cursor: 'pointer',
                }}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <Link href="/forgot-password">Forgot password?</Link>
          <button
            type="submit"
            disabled={loading}
            style={{
              background: 'var(--primary)',
              color: 'var(--surface)',
              padding: '16px',
              borderRadius: '16px',
              fontWeight: 600,
              fontSize: '16px',
              minHeight: '48px',
              opacity: loading ? 0.6 : 1,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? 'Logging in…' : 'Log in'}
          </button>
        </form>
        <details style={{marginTop:16}}>
          <summary>Appeal an account suspension</summary>
          <p>Enter your email and password above, then explain why the decision should be reviewed. Leave out private contact details. You can submit once per suspension.</p>
          <form onSubmit={async event=>{
            event.preventDefault();
            if(loading)return;
            setLoading(true);
            setAppealNotice('');
            setError('');
            try{
              await api('/auth/suspension-appeal',{method:'POST',body:JSON.stringify({...form,statement:statement.trim()})});
              setStatement('');
              setAppealNotice('Appeal submitted for independent review. Try signing in again after the review.');
            }catch{
              setAppealNotice('Could not submit. Check your credentials and whether this suspension has already been appealed.');
            }finally{
              setLoading(false);
              setForm(previous=>({...previous,password:''}));
            }
          }}>
            <label htmlFor="appeal-statement">Reason for review</label>
            <textarea id="appeal-statement" required minLength={10} maxLength={1000} rows={4}
              style={{width:'100%'}} value={statement} onChange={e=>setStatement(e.target.value)}/>
            <button className="ruby" disabled={loading||!form.email||!form.password||statement.trim().length<10}>Submit appeal</button>
            <p role="status">{appealNotice}</p>
          </form>
        </details>
        <p style={{ textAlign: 'center', marginTop: '16px', color: 'var(--text-secondary)', fontSize: '14px' }}>
          New here?{' '}
          <Link href="/signup" style={{ color: 'var(--primary)', fontWeight: 600 }}>
            Create account
          </Link>
        </p>

      </AuthPanel>
  );
}
