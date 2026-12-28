'use client';

import { Icon } from '@/components/Icon';
import { IncomingCall } from '@/components/IncomingCall';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTheme } from '@/components/providers/ThemeProvider';

const NAV_ITEMS = [
  { href: '/overview', label: 'Overview' },
  { href: '/connect', label: 'Connect' },
  { href: '/chats', label: 'Chats' },
  { href: '/ai', label: 'AI' },
  { href: '/subscription', label: 'Subscription' },
  { href: '/profile', label: 'Profile' },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const { theme, toggleTheme } = useTheme();
  const isPublic = [
    '/',
    '/policies',
    '/signup',
    '/login',
    '/auth/verify',
    '/auth/google',
    '/auth/reset',
    '/forgot-password',
  ].includes(normalizedPath);
  const thread = normalizedPath.startsWith('/chats/');
  const protectedPage = !isPublic && normalizedPath !== '/subscription';
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted && protectedPage) window.location.reload();
    };
    update();
    window.addEventListener('pageshow', restore);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [protectedPage]);
  const [identity, setIdentity] = useState<string | null>();
  const [logoutError, setLogoutError] = useState(false);
  useEffect(() => {
    // Keep one subscription across public pages and member navigation.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) setIdentity(session.user.id);
      else if (event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') setIdentity(null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (protectedPage && identity === null) window.location.replace('/login');
  }, [identity, protectedPage]);

  async function logout() {
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      window.location.replace('/login');
    } catch {
      setLogoutError(true);
    }
  }

  const home = normalizedPath === '/';
  const router = useRouter();
  useEffect(() => {
    if (home && identity) router.replace('/overview');
  }, [home, identity, router]);
  const staff = ['/operations', '/moderation'].includes(normalizedPath);
  const member = !!identity && (protectedPage || home || normalizedPath === '/policies' || normalizedPath === '/subscription');
  const publicNav = !protectedPage && !member;
  const active = normalizedPath.startsWith('/discover/')
    ? '/connect'
    : ['/notifications', '/safety'].includes(normalizedPath)
      ? '/profile'
      : '/' + normalizedPath.split('/')[1];
  const links = (mobile: boolean) =>
    NAV_ITEMS.map((item) => (
      <Link key={item.href} href={item.href} aria-current={active === item.href ? 'page' : undefined}>
        {mobile && <Icon name={item.label} />}
        {mobile && item.label === 'Subscription' ? 'Plans' : item.label}
      </Link>
    ));
  return (
    <div className="shell" data-page={normalizedPath}>
      {offline && (
        <p role="status" style={{ padding: 12, textAlign: 'center' }}>
          You’re offline. Reconnect to refresh KALYA.
        </p>
      )}
      <header className={'mast' + (thread ? ' desktop-nav' : '')}>
        <div>
          <Link className="brand" href={member ? (normalizedPath === '/onboarding' ? '/onboarding' : '/overview') : '/'}>
            <svg
              width="44"
              height="34"
              viewBox="0 0 48 36"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="2.7"
            >
              <path d="M24 25 16 33 4 20C-6 8 10-4 19 5L32 18 16 33M24 10l5-5C39-4 54 8 44 20L32 33 16 18l8-8" />
            </svg>
            KALYA
          </Link>
          <nav className="desktop-nav primary-links" aria-label="Main">
            {staff ? (
              <span className="eyebrow">Staff workspace</span>
            ) : publicNav ? (
              <>
                {home ? <a href="#how">How it works</a> : <Link href="/#how">How it works</Link>}
                {home ? <a href="#safety">Safety</a> : <Link href="/policies">Safety</Link>}
                {home ? <a href="#plans">Plans</a> : <Link href="/subscription">Plans</Link>}
              </>
            ) : (
              links(false)
            )}
          </nav>
          <div className="tools">
            <button onClick={toggleTheme} aria-label="Toggle theme">
              <Icon name={theme === 'light' ? 'moon' : 'sun'} />
            </button>
            {staff ? (
              <Link href={normalizedPath === '/operations' ? '/moderation' : '/profile'}>Back</Link>
            ) : publicNav ? (
              normalizedPath === '/login' ? (
                <Link className="outline" href="/signup">
                  Create account
                </Link>
              ) : (
                <>
                  <Link className="outline" href="/login">
                    Log in
                  </Link>
                  {home && (
                    <Link className="ruby desktop-nav" href="/signup">
                      Join KALYA
                    </Link>
                  )}
                </>
              )
            ) : (
              <Link aria-label="Notifications" href="/notifications">
                <Icon name="bell" />
              </Link>
            )}
            {member && (
              <button aria-label={logoutError ? 'Retry logout' : 'Log out'} onClick={logout}>{logoutError ? 'Retry logout' : 'Log out'}</button>
            )}
          </div>
        </div>
      </header>
      {member && identity && !thread && <IncomingCall key={`call-${identity}`} owner={identity} />}
      <main key={protectedPage || normalizedPath === '/subscription' ? `main-${identity ?? 'anon'}` : 'main-public'}>
        {(protectedPage && !identity) || (home && identity) ? (
          <p className="checking" role="status">
            Checking session…
          </p>
        ) : (
          children
        )}
      </main>
      {member && !thread && (
        <nav className="mobile-nav" aria-label="Primary">
          {links(true)}
        </nav>
      )}
    </div>
  );
}
