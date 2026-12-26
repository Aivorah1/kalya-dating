import type { Metadata } from 'next';
import './globals.css';
import './ruby.css';
import type {Viewport} from 'next';

import DirectionalFocus from '@/components/layout/DirectionalFocus';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { AppShell } from '@/components/layout/AppShell';
import { ErrorBoundary } from '@/components/errors/ErrorBoundary';

export const viewport: Viewport = {width:'device-width', initialScale:1, viewportFit:'cover', interactiveWidget:'resizes-content'};

export const metadata: Metadata = {
  title: 'KALYA — Privacy-first dating for adults',
  description:
    'KALYA helps adults discover and communicate with genuine, mutually consenting people without requiring public phone numbers or intrusive biographies.',
  metadataBase: new URL('https://kalya.app'),
  keywords: ['dating', 'adults', 'privacy', 'India', 'connections'],
  robots: { index: false, follow: false }, // Private app, not SEO-driven
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ErrorBoundary>
          <ThemeProvider>
            <DirectionalFocus />
            <AppShell>{children}</AppShell>
          </ThemeProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
