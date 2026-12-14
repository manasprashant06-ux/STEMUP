import { Link } from 'react-router-dom';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';

export function NotFound() {
  usePage({ page: 'notfound', chapter: 2, shiftX: 0.2, shiftY: 0.2, zoom: 1.28 });
  return (
    <Panel>
      <h1 id="pg-h">That desk doesn't exist.</h1>
      <p className="sub">The page you wanted isn't here. The room is, though.</p>
      <div className="row">
        <Link className="btn btn-amber" to="/">Back to the room</Link>
        <Link className="btn btn-ghost" to="/book">Book a seat</Link>
      </div>
    </Panel>
  );
}
