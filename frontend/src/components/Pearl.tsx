import type { ReactNode } from 'react';

export function Jewel({ art }: { art: string }) {
  return <span aria-hidden className="jewel" style={{ backgroundImage: 'url(/ruby/' + art + '.webp)' }} />;
}

export function Banner({ art, label, children }: { art: string; label: string; children: ReactNode }) {
  return (
    <header className="banner">
      <div>
        <span className="eyebrow">{label}</span>
        {children}
      </div>
      <Jewel art={art} />
    </header>
  );
}

export function AuthPanel({
  art,
  label,
  split,
  children,
}: {
  art: string;
  label: string;
  split?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={split ? 'gate split-gate' : 'gate'}>
      {split && (
        <aside>
          <Jewel art={art} />
          <h2>
            Good things take <em>their time.</em>
          </h2>
          <p>A little space to meet someone, on your terms.</p>
        </aside>
      )}
      <section className="pearl">
        <Jewel art={art} />
        {label && <span className="eyebrow">{label}</span>}
        {children}
      </section>
    </div>
  );
}
