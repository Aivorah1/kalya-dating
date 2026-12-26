'use client';

import { Jewel } from '@/components/Pearl';
import { Component, ErrorInfo, ReactNode } from 'react';
import Link from 'next/link';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('KALYA ErrorBoundary caught:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',

          }}
        >
          <div
            style={{
              background: 'var(--panel)',boxShadow:'var(--shadow)',
              border: '1px solid var(--border)',
              borderRadius: '24px',
              padding: '32px',
              maxWidth: '480px',
              textAlign: 'center',
            }}
          >
            <div className="state"><Jewel art="shield"/></div><h1 style={{ fontFamily: 'var(--font-display)', color: 'var(--danger)', marginBottom: '16px' }}>
              Something went wrong
            </h1>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
              We hit an unexpected error. Your data is safe. Please try again.
            </p>
            <div style={{ display: 'flex',flexWrap:'wrap', gap: '12px', justifyContent: 'center' }}>
              <button
                onClick={() => window.location.reload()}
                style={{
                  background: 'var(--cta)',
                  color: 'var(--surface)',
                  padding: '12px 24px',
                  borderRadius: '999px',
                  fontWeight: 600,
                }}
              >
                Reload
              </button>
              <Link
                href="/"
                style={{
                  border: '2px solid var(--primary)',
                  color: 'var(--primary)',
                  padding: '10px 22px',
                  borderRadius: '999px',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Go home
              </Link>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
