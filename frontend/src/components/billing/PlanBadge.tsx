'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiAuthed } from '@/lib/supabase';

const PLAN_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  free: { bg: 'var(--secondary-surface)', text: 'var(--text-secondary)', label: 'Free' },
  elite: { bg: 'var(--primary)', text: 'var(--surface)', label: 'Elite' },
  premium: { bg: 'var(--primary)', text: 'var(--surface)', label: 'Premium' },
};

export function PlanBadge({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const [plan, setPlan] = useState<string>('free');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await (
        await import('@/lib/supabase')
      ).supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        try {
          const ent: any = await apiAuthed('/billing/entitlements', token);
          if (!cancelled) setPlan(ent.plan || 'free');
        } catch {
          if (!cancelled) setPlan('free');
        }
      } else {
        if (!cancelled) setPlan('free');
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <span
        style={{
          display: 'inline-block',
          padding: size === 'md' ? '4px 10px' : '2px 8px',
          borderRadius: '10px',
          fontSize: size === 'md' ? '12px' : '11px',
          background: 'var(--secondary-surface)',
          color: 'var(--text-secondary)',
        }}
      >
        …
      </span>
    );
  }

  const style = PLAN_STYLES[plan] || PLAN_STYLES.free;

  return (
    <Link
      href="/subscription"
      title="Manage subscription"
      style={{
        display: 'inline-block',
        padding: size === 'md' ? '4px 10px' : '2px 8px',
        borderRadius: '10px',
        fontSize: size === 'md' ? '12px' : '11px',
        fontWeight: 600,
        background: style.bg,
        color: style.text,
        textDecoration: 'none',
      }}
    >
      {plan === 'free' ? 'Free' : `${style.label} ✦`}
    </Link>
  );
}
