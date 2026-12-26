import { createElement } from 'react';
import Script from 'next/script';

export function HeartScene() {
  return (
    <div className="sculpture" aria-hidden="true">
      {createElement('kalya-hearts')}
      <Script src="/ruby/live-hearts.js" strategy="afterInteractive" />
    </div>
  );
}
