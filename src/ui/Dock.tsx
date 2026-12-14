import { useMemo } from 'react';
import { DURATIONS, bookingHref, inr, nextWeekday } from '../lib/data';
import { useStore } from '../lib/store';
import { SmartLink } from './SmartLink';

export function Dock() {
  const selected = useStore((s) => s.selected);
  const durKey = useStore((s) => s.durKey);
  const setDur = useStore((s) => s.setDur);
  const clear = useStore((s) => s.clear);
  const day = useMemo(nextWeekday, []);
  const dur = DURATIONS.find((d) => d.key === durKey) ?? DURATIONS[1];
  const n = selected.length;
  const total = n * dur.price;

  return (
    <section className={`dock ${n > 0 ? 'has' : ''}`} aria-label="Your booking" aria-live="polite">
      <div className="dock-main">
        {n === 0 ? (
          <p className="dock-hint">
            <span className="pulse" aria-hidden /> Tap a desk in the room to start. Seats from {inr(99)}/hr.
          </p>
        ) : (
          <>
            <div className="dock-row">
              <button type="button" className="dock-count" onClick={clear} aria-label={`${n} seats selected. Clear selection`}>
                <strong>{n}</strong> {n === 1 ? 'seat' : 'seats'} <span aria-hidden>×</span>
              </button>
              <div className="seg" role="radiogroup" aria-label="How long">
                {DURATIONS.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    role="radio"
                    aria-checked={d.key === dur.key}
                    className={d.key === dur.key ? 'on' : ''}
                    onClick={() => setDur(d.key)}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <span className="dock-day">{day.label}, 10 AM</span>
            </div>
            <SmartLink className="btn btn-amber dock-cta" href={bookingHref('seat', { date: day.value, dur: dur.key })}>
              Book {n} {n === 1 ? 'seat' : 'seats'} · <span className="num">{inr(total)}</span>
            </SmartLink>
          </>
        )}
      </div>
    </section>
  );
}
