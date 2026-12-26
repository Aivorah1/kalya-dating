'use client';

import { AuthPanel } from '@/components/Pearl';
import { useState } from 'react';
import Link from 'next/link';
import { resetPassword } from '@/lib/supabase';

export default function ForgotPasswordPage() {
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await resetPassword(email);
      setSent(true);
    } catch (err: any) {
      setError(err.message || 'Could not send reset link');
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <AuthPanel art="mail" label="Account recovery">
        <h1>Check your email</h1>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
            If that email exists, a reset link has been sent.
          </p>
          <Link
            href="/login"
            style={{
              background: 'var(--primary)',
              color: 'var(--surface)',
              padding: '14px 28px',
              borderRadius: '16px',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Back to login
          </Link>
        </AuthPanel>
    );
  }

  return (
    <AuthPanel art="lock" label="Account recovery">
        <h1>Forgot password</h1>
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', marginBottom: '24px' }}>
          Enter your email and we&apos;ll send a reset link.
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

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label htmlFor="forgot-password-email" style={{ display: 'block', marginBottom: '4px', fontSize: '14px', fontWeight: 500 }}>
              Email
            </label>
            <input id="forgot-password-email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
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
            {loading ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
        <p style={{ textAlign: 'center', marginTop: '16px' }}>
          <Link href="/login" style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>
            ← Back to login
          </Link>
        </p>
      </AuthPanel>
  );
}
