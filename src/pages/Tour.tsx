import { ADDRESS, MAPS_URL } from '../lib/data';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';

export function Tour() {
  usePage({ page: 'tour', chapter: 0 });

  return (
    <Panel cls="tour" label="tour-h">
      <h1 id="tour-h" className="tour-video-title">A look inside LocalHost</h1>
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
      <a className="btn btn-amber wide" href={MAPS_URL} target="_blank" rel="noreferrer" title={ADDRESS}>
        Open in Maps
      </a>
    </Panel>
  );
}
