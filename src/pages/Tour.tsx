import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ADDRESS, MAPS_URL } from '../lib/data';
import { live } from '../lib/store';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';

const STOPS = [
  { ch: 0, title: 'The whole room', text: '48 desks on one floor in Jayanagar, with a red aisle down the middle. Everyone gets the same desk, chair and light.' },
  { ch: 1, title: 'Your desk', text: 'A wide desk, a laptop stand, and an Ethernet port at every seat. Plug in and the line lights up.' },
  { ch: 2, title: 'From above', text: 'Eight rows of six. Row A faces the front. Dark desks are taken, amber ones are yours to pick.' },
  { ch: 0, title: 'Find us', text: '2nd Floor, Achyuta Nilaya, 34th Cross Road, 4th Block, Jayanagar, Bengaluru. Open daily, quiet hours all day.' },
];

export function Tour() {
  const [i, setI] = useState(0);
  const [play, setPlay] = useState(false);
  usePage({ page: 'tour', chapter: STOPS[i].ch });

  // Autoplay steps through the stops; off by default and never under reduced motion.
  useEffect(() => {
    if (!play || live.reduced) return;
    const t = setInterval(() => setI((x) => (x + 1) % STOPS.length), 6000);
    return () => clearInterval(t);
  }, [play]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((x) => Math.min(STOPS.length - 1, x + 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const s = STOPS[i];
  return (
    <Panel cls="tour" label="tour-h">
      <h2 className="tour-video-title">A look inside LocalHost</h2>
      <video
        className="tour-video"
        controls
        playsInline
        preload="metadata"
        aria-label="Video tour of the LocalHost room"
      >
        <source src="/media/room-tour-web-1080p.mp4" type="video/mp4" />
        Your browser does not support video playback.
      </video>
      <p className="fine-d" style={{ margin: '0 0 4px' }}>Stop {i + 1} of {STOPS.length}</p>
      <h1 id="tour-h" aria-live="polite">{s.title}</h1>
      <p className="sub" style={{ marginBottom: 6 }}>{s.text}</p>
      <div className="tour-bar">
        <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Previous stop">Back</button>
        <div className="dots" role="group" aria-label="Tour stops">
          {STOPS.map((x, k) => <button key={x.title} aria-label={x.title} aria-current={k === i} onClick={() => setI(k)} />)}
        </div>
        {i < STOPS.length - 1 ? (
          <button className="btn btn-amber btn-sm" onClick={() => setI(i + 1)}>Next</button>
        ) : (
          <Link className="btn btn-amber btn-sm" to="/book">Book a desk</Link>
        )}
      </div>
      <div className="row split" style={{ marginTop: 10 }}>
        <button className="linkish" aria-pressed={play} onClick={() => setPlay(!play)}>{play ? 'Pause tour' : 'Autoplay'}</button>
        <a className="linkish" href={MAPS_URL} target="_blank" rel="noreferrer" title={ADDRESS}>Open in Maps</a>
      </div>
    </Panel>
  );
}
