'use client';

import { GoogleLogin } from '@/components/GoogleLogin';
import { AuthPanel } from '@/components/Pearl';
import { PasswordField } from '@/components/PasswordField';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { signUp, api } from '@/lib/supabase';

export default function SignupPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function resend() {
    setCooldown(60);
    try {
      await api('/auth/verify/resend', { method: 'POST', body: JSON.stringify({ email: form.email }) });
      setNotice('Check your inbox and spam folder.');
    } catch {
      setNotice('Could not request another email. Try again later.');
    }
  }

  const [form, setForm] = useState({
    displayName: '',
    email: '',
    password: '',
    dateOfBirth: '',
  });

  const today = new Date();
  today.setUTCFullYear(today.getUTCFullYear() - 18);
  const labelStyle: React.CSSProperties = {
    display: 'block',
    marginBottom: '4px',
    fontSize: '14px',
    fontWeight: 500,
  };
  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '12px 16px',
    borderRadius: '12px',
    border: '1px solid var(--border)',
    background: 'var(--canvas)',
    color: 'var(--text-primary)',
    fontSize: '16px',
  };
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const data = new FormData(e.currentTarget as HTMLFormElement);
    if (data.get('confirm') !== form.password) return setError('Passwords must match.');
    setLoading(true);

    try {
      await signUp(form.email, form.password, form.displayName, form.dateOfBirth, String(data.get('gender')));
      setCooldown(60);
      setSuccess(true);
    } catch (err: any) {
      setError(err.message || 'Could not create account');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <AuthPanel art="mail" label="Email verification">
        <h1>Check your email</h1>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
            We sent a verification link to <strong>{form.email}</strong>. Open it, then log in with your password.
          </p>
          <p role="status">{notice}</p>
          <button disabled={cooldown > 0} onClick={resend} style={{ padding: 12, marginBottom: 12 }}>
            {cooldown ? 'Resend in ' + cooldown + 's' : 'Resend email'}
          </button>
          <button onClick={() => { setSuccess(false); setNotice(''); }} style={{ padding: 12 }}>Change email</button>
          <button
            onClick={() => router.push('/login')}
            style={{
              background: 'var(--primary)',
              color: 'var(--surface)',
              padding: '14px 28px',
              borderRadius: '16px',
              fontWeight: 600,
              fontSize: '16px',
              minHeight: '48px',
            }}
          >
            Go to login
          </button>
        </AuthPanel>
    );
  }

  return (
    <AuthPanel art="hearts" label="" split>
        <h1>Create account</h1>
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', marginBottom: '24px' }}>
          Adults 18+ only. Quick onboarding, no intrusive bio.
        </p>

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
            <label htmlFor="signup-name" style={{ display: 'block', marginBottom: '4px', fontSize: '14px', fontWeight: 500 }}>
              Display name
            </label>
            <input id="signup-name"
              type="text"
              placeholder="Your name"
              minLength={2}
              maxLength={40}
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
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
            <label htmlFor="signup-birth" style={{ display: 'block', marginBottom: '4px', fontSize: '14px', fontWeight: 500 }}>
              Date of birth
            </label>
            <input id="signup-birth"
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              required
              max={today.toISOString().slice(0, 10)}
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
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
              You must be 18 or older.
            </p>
          </div>
          <div>
            <label htmlFor="signup-gender" style={labelStyle}>
              Gender
            </label>
            <select
              id="signup-gender"
              name="gender"
              defaultValue="prefer_not_to_say"
              style={inputStyle}
            >
              <option value="prefer_not_to_say">Prefer not to say</option>
              <option value="female">Woman</option>
              <option value="male">Man</option>
              <option value="non_binary">Non-binary</option>
              <option value="transgender">Transgender</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label htmlFor="signup-email" style={labelStyle}>
              Email
            </label>
            <input
              id="signup-email"
              type="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor="signup-password" style={{ display: 'block', marginBottom: '4px', fontSize: '14px', fontWeight: 500 }}>
              Password
            </label>
            <PasswordField id="signup-password"
              type="password"
              placeholder="Min 8 characters"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
              minLength={8}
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
            <label htmlFor="signup-confirm" style={labelStyle}>
              Confirm password
            </label>
            <PasswordField
              id="signup-confirm"
              type="password"
              name="confirm"
              placeholder="Repeat password"
              autoComplete="new-password"
              required
              style={inputStyle}
            />
          </div>
          <label><input type="checkbox" name="terms" required /> I agree to the <Link target="_blank" href="/policies">terms and privacy notice</Link>.</label>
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
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <p style={{ textAlign: 'center', marginTop: '16px', color: 'var(--text-secondary)', fontSize: '14px' }}>
          Already have an account?{' '}
          <Link href="/login" style={{ color: 'var(--primary)', fontWeight: 600 }}>
            Log in
          </Link>
        </p>
      </AuthPanel>
  );
}
