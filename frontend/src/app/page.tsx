'use client';

import { useContext } from 'react';
import { MemberContext } from '@/components/layout/AppShell';
import Link from 'next/link';
import { HeartScene } from '@/components/HeartScene';
import { Icon } from '@/components/Icon';

export default function HomePage() {
  const member = useContext(MemberContext);
  return (
    <div className="landing">
      <section className="hero">
        <div className="intro">
          <span className="eyebrow">Intentional dating</span>
          <h1>
            Meet someone
            <br />
            <em>at your own pace.</em>
          </h1>
          <p>
            Discover people privately.{' '}
            <span className="wide-copy">Start a conversation only when you both say yes.</span>
            <span className="short-copy">
              <br />
              Chat only when you both say yes.
            </span>
          </p>
        </div>
        <HeartScene />
        <div className="actions">
          <Link className="ruby" href={member ? '/connect' : '/signup'}>
            {member ? 'Connect' : 'Create account'} <span aria-hidden>→</span>
          </Link>
          <a className="outline" href="#how">
            How it works
          </a>
          <p>
            <Icon name="shield" /> Privacy-first &nbsp;•&nbsp; Adults 18+
          </p>
        </div>
      </section>
      <section id="how">
        <h2>How it works</h2>
        {[
          ['person', 'Create a profile', 'Join with a few details and choose who you want to meet.'],
          ['request', 'Send a request', 'Reach out with a respectful introduction.'],
          ['chat', 'Chat together', 'Start chatting after mutual acceptance.'],
        ].map(([art, title, body]) => (
          <div key={art}>
            <span className="jewel" style={{ backgroundImage: 'url(/ruby/' + art + '.webp)' }} />
            <h3>{title}</h3>
            <p>{body}</p>
          </div>
        ))}
      </section>
      <footer>
        <p>
          Discovery shows member profiles. AI is optional and labeled. A suggested reply is sent only when you
          choose to send it.
        </p>
        <Link href={member ? '/connect' : '/signup'}>{member ? 'Connect' : 'Get started'}</Link> · <Link href="/policies">Safety details</Link> ·{' '}
        <Link href="/subscription">Compare plans</Link> · <Link href="/policies">Terms and privacy</Link>
      </footer>
    </div>
  );
}
