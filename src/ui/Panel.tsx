import { ReactNode } from 'react';

/** The cream card every page shows over the 3D room. cls: wide | left | tour | full. */
export function Panel({ cls = '', children, label = 'pg-h' }: { cls?: string; children: ReactNode; label?: string }) {
  return (
    <main className={`login book ${cls}`}>
      <section className="card" aria-labelledby={label} data-lenis-prevent>
        {children}
      </section>
    </main>
  );
}
