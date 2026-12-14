import { useStore } from '../lib/store';

/** CSS-3D loader: sixteen desks rise in a wave while the real room loads. */
export function Boot() {
  const ready = useStore((s) => s.ready);
  return (
    <div className={`boot ${ready ? 'done' : ''}`} role="status" aria-label="Loading the room" aria-hidden={ready}>
      <div className="boot-stage" aria-hidden>
        <div className="boot-grid">
          {Array.from({ length: 16 }, (_, i) => (
            <i key={i} className="bd" style={{ '--i': (i % 4) + Math.floor(i / 4) } as React.CSSProperties}>
              <b className="t" />
              <b className="r" />
              <b className="f" />
            </i>
          ))}
        </div>
      </div>
      <p>Setting up the room…</p>
    </div>
  );
}
