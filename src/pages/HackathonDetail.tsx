import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useAuth } from '../lib/auth';
import { fmtRange } from '../lib/format';
import {
  formatDuration,
  formatEventDurationLabel,
  type HackathonDetailResponse,
} from '../lib/hackathon';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';

const PRIORITY_TONE: Record<string, string> = {
  info: 'dim',
  schedule: 'wait',
  deadline: 'wait',
  urgent: 'bad',
};

export function HackathonDetail() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const user = useAuth((s) => s.user);
  usePage({ page: 'events', chapter: 2, shiftX: 0, shiftY: 0, zoom: 1.15, lit: true });

  const [data, setData] = useState<HackathonDetailResponse | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [tickNow, setTickNow] = useState(() => Date.now());

  // Team registration modal state
  const [regOpen, setRegOpen] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [leaderName, setLeaderName] = useState(user?.fullName ?? '');
  const [leaderEmail, setLeaderEmail] = useState(user?.email ?? '');
  const [leaderPhone, setLeaderPhone] = useState(user?.phone ?? '');
  const [members, setMembers] = useState<Array<{ name: string; email: string; phone: string }>>([]);
  const [regBusy, setRegBusy] = useState(false);
  const [regErr, setRegErr] = useState('');

  const load = () => {
    if (!id) return;
    api<HackathonDetailResponse>(`/hackathons/${id}`)
      .then((res) => {
        setData(res);
        if (res.timer?.serverNow) {
          setClockOffsetMs(new Date(res.timer.serverNow).getTime() - Date.now());
        }
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Could not load hackathon.'));
  };

  useEffect(() => {
    load();
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 30_000);
    return () => clearInterval(poll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (user) {
      setLeaderName((v) => v || user.fullName || '');
      setLeaderEmail((v) => v || user.email || '');
      setLeaderPhone((v) => v || user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    const t = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (err && !data) {
    return (
      <Panel cls="wide">
        <h1 id="pg-h">Hackathon</h1>
        <p className="note bad" role="alert">{err}</p>
        <Link to="/events" className="btn btn-ghost btn-sm">← Back to Events</Link>
      </Panel>
    );
  }

  if (!data) {
    return (
      <Panel cls="wide">
        <h1 id="pg-h">Loading hackathon…</h1>
        <p className="sub">Fetching live details and timer.</p>
      </Panel>
    );
  }

  const { hackathon: h, timer, problemStatements, announcements, results, myTeam, canManage } = data;

  // Authoritative server-synced timer calculation
  const serverNowMs = tickNow + clockOffsetMs;
  let liveRemainingSec = timer.remainingSeconds;
  if (timer.status === 'running' && timer.startedAt) {
    const fetchedAtMs = new Date(timer.serverNow).getTime();
    const elapsedSinceFetch = Math.max(0, Math.floor((serverNowMs - fetchedAtMs) / 1000));
    liveRemainingSec = Math.max(0, timer.remainingSeconds - elapsedSinceFetch);
  }
  const deadlineRemSec = timer.submissionDeadline
    ? Math.max(0, Math.floor((new Date(timer.submissionDeadline).getTime() - serverNowMs) / 1000))
    : null;

  const submitTeam = async () => {
    if (!id) return;
    setRegErr('');
    if (teamName.trim().length < 2) return setRegErr('Enter a team name.');
    if (leaderName.trim().length < 2 || !leaderEmail.includes('@') || leaderPhone.trim().length < 8) {
      return setRegErr('Enter valid team leader name, email, and phone.');
    }
    const cleanMembers = members.filter((m) => m.name.trim() && m.email.trim());
    const totalSize = 1 + cleanMembers.length;
    if (totalSize < h.min_team_size || totalSize > h.max_team_size) {
      return setRegErr(`Team size must be between ${h.min_team_size} and ${h.max_team_size} (including leader).`);
    }

    setRegBusy(true);
    try {
      await api(`/hackathons/${id}/teams`, {
        teamName: teamName.trim(),
        leaderName: leaderName.trim(),
        leaderEmail: leaderEmail.trim(),
        leaderPhone: leaderPhone.trim(),
        members: cleanMembers,
      });
      setRegOpen(false);
      setMsg(`Team "${teamName.trim()}" registered successfully!`);
      load();
    } catch (e) {
      setRegErr(e instanceof Error ? e.message : 'Team registration failed.');
    } finally {
      setRegBusy(false);
    }
  };

  return (
    <Panel cls="wide admin">
      <div className="top-line" style={{ marginBottom: 10 }}>
        <Link to="/events" className="linkish">← All events</Link>
        {canManage && (
          <Link to={`/hackathons/${h.id}/manage`} className="btn btn-amber btn-sm">
            Organizer dashboard
          </Link>
        )}
      </div>

      {h.banner_url ? (
        <img src={h.banner_url} alt={`${h.event_name} banner`} className="hack-banner" />
      ) : (
        <div className="hack-banner hack-banner-fallback">
          <div className="pill-row" style={{ justifyContent: 'flex-start', marginBottom: 8 }}>
            <span className="pill wait">Hackathon</span>
            <span className="pill">{h.theme_category}</span>
            <span className="pill" style={{ textTransform: 'capitalize' }}>{h.mode}</span>
          </div>
          <h2>{h.event_name}</h2>
        </div>
      )}

      <div className="top-line" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 id="pg-h" style={{ margin: '0 0 6px' }}>{h.event_name}</h1>
          <div className="pill-row" style={{ justifyContent: 'flex-start' }}>
            <span className="pill wait">Hackathon</span>
            <span className="pill">{h.theme_category}</span>
            <span className="pill" style={{ textTransform: 'capitalize' }}>{h.mode}</span>
            <span className={`pill ${h.registrationOpen ? 'ok' : 'bad'}`}>
              {h.registrationOpen ? 'Registration open' : h.registrationClosedReason ?? 'Registration closed'}
            </span>
          </div>
        </div>
        {myTeam ? (
          <span className={`pill ${myTeam.status === 'approved' ? 'ok' : 'wait'}`}>
            Registered: {myTeam.team_name} ({myTeam.status})
          </span>
        ) : h.registrationOpen ? (
          h.registration_mode === 'external' && h.external_registration_url ? (
            <a
              href={h.external_registration_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-amber"
            >
              Register externally ↗
            </a>
          ) : (
            <button
              type="button"
              className="btn btn-amber"
              onClick={() => {
                if (!user) return nav(`/login?next=${encodeURIComponent(`/hackathons/${h.id}`)}`);
                setRegErr('');
                setRegOpen(true);
              }}
            >
              Register team
            </button>
          )
        ) : null}
      </div>

      {msg && <p className="note ok-note" role="status" style={{ marginTop: 10 }}>{msg}</p>}
      {err && <p className="note bad" role="alert" style={{ marginTop: 10 }}>{err}</p>}

      {(timer.status !== 'not_started' || timer.submissionDeadline) && (
        <div className="hack-timer-box">
          <div>
            <span className="pill wait" style={{ marginBottom: 4, display: 'inline-flex' }}>
              Timer: {timer.status.replace('_', ' ')}
            </span>
            <div className="hack-timer-clock num">{formatDuration(liveRemainingSec)}</div>
          </div>
          {deadlineRemSec !== null && (
            <div style={{ textAlign: 'right' }}>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>Submission deadline</span>
              <div className="num" style={{ fontSize: 18, color: 'var(--bone)' }}>
                {deadlineRemSec > 0 ? formatDuration(deadlineRemSec) : 'Closed'}
              </div>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                {new Date(timer.submissionDeadline!).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              </span>
            </div>
          )}
        </div>
      )}

      <div className="hack-stats">
        <div className="hack-stat">
          <b>{h.prize_pool || 'TBD'}</b>
          <span>Prize pool</span>
        </div>
        <div className="hack-stat">
          <b>{h.min_team_size}–{h.max_team_size}</b>
          <span>Team size</span>
        </div>
        <div className="hack-stat">
          <b>{h.registeredTeamsCount ?? 0}/{h.max_teams}</b>
          <span>Teams registered</span>
        </div>
        <div className="hack-stat">
          <b>{formatEventDurationLabel(h.start_at, h.end_at)}</b>
          <span>Duration</span>
        </div>
      </div>

      <div className="review-box" style={{ marginTop: 12 }}>
        <div className="review-row"><span>Schedule</span><strong>{fmtRange(h.start_at, h.end_at)}</strong></div>
        <div className="review-row"><span>Mode / Venue</span><strong>{h.mode.toUpperCase()} · {h.venue_details || 'StemUp Jayanagar'}</strong></div>
        <div className="review-row">
          <span>Registration deadline</span>
          <strong className="num">
            {new Date(h.registration_deadline).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
          </strong>
        </div>
        <div className="review-row"><span>Organizer</span><strong>{h.organizer_name}</strong></div>
        <div className="review-row">
          <span>Contact</span>
          <strong>
            <a href={`mailto:${h.organizer_email}`}>{h.organizer_email}</a> · <a href={`tel:${h.organizer_phone}`} className="num">{h.organizer_phone}</a>
          </strong>
        </div>
      </div>

      <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '14px 0 6px' }}>About</h2>
      <p style={{ whiteSpace: 'pre-line', marginTop: 0 }}>{h.description}</p>

      {h.rules_regulations && (
        <>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '14px 0 6px' }}>Rules &amp; regulations</h2>
          <div className="policy-box">
            <p style={{ whiteSpace: 'pre-line' }}>{h.rules_regulations}</p>
          </div>
        </>
      )}

      {results.length > 0 && h.results_published && (
        <div style={{ marginTop: 18 }}>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 8px' }}>Winners &amp; results</h2>
          <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {results.map((r) => (
              <div key={r.id} className="hack-winner-card">
                <span className="pill wait" style={{ width: 'fit-content' }}>{r.rank_label}</span>
                <strong style={{ fontFamily: 'var(--display)', fontSize: 20 }}>{r.team_name}</strong>
                {r.prize && <span className="num" style={{ color: '#0b4a3b', fontSize: 14 }}>{r.prize}</span>}
                {r.project_summary && <p style={{ margin: '4px 0 0', fontSize: 13 }}>{r.project_summary}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ marginTop: 18 }}>
        <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 8px' }}>Problem statements</h2>
        {problemStatements.length === 0 ? (
          <div className="empty">Problem statements haven't been published yet. Check back soon.</div>
        ) : (
          <ul className="list">
            {problemStatements.map((ps) => (
              <li key={ps.id} className="item">
                <div className="top">
                  <h3 style={{ fontSize: 18 }}>{ps.title}</h3>
                  <div className="pill-row">
                    <span className="pill">{ps.category}</span>
                    {!ps.is_published && <span className="pill dim">Hidden (draft)</span>}
                  </div>
                </div>
                <p style={{ whiteSpace: 'pre-line', margin: '4px 0' }}>{ps.description}</p>
                {ps.pdf_url && (
                  <div className="acts">
                    <a href={ps.pdf_url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
                      Download PDF ({ps.pdf_filename || 'brief.pdf'})
                    </a>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ marginTop: 18 }}>
        <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '0 0 8px' }}>Announcements</h2>
        {announcements.length === 0 ? (
          <div className="empty">No announcements yet.</div>
        ) : (
          <ul className="list">
            {announcements.map((a) => (
              <li key={a.id} className="item">
                <div className="top">
                  <h3 style={{ fontSize: 17 }}>{a.title}</h3>
                  <span className={`pill ${PRIORITY_TONE[a.priority] ?? 'dim'}`} style={{ textTransform: 'capitalize' }}>
                    {a.priority}
                  </span>
                </div>
                <p style={{ whiteSpace: 'pre-line', margin: '4px 0' }}>{a.message}</p>
                <span className="fine-d" style={{ margin: 0 }}>
                  {new Date(a.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {regOpen &&
        createPortal(
          <div className="scrim-full" role="dialog" aria-modal="true" aria-label="Register hackathon team" onClick={() => !regBusy && setRegOpen(false)}>
            <div className="card modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="top-line" style={{ marginBottom: 8 }}>
                <h2 style={{ fontFamily: 'var(--display)', margin: 0 }}>Register team</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRegOpen(false)}>✕</button>
              </div>
              <p className="fine-d" style={{ marginTop: 0 }}>
                Team size: {h.min_team_size}–{h.max_team_size} members (including leader) · {h.availableTeamSlots ?? Math.max(0, h.max_teams - (h.registeredTeamsCount ?? 0))} slots left
              </p>

              <label htmlFor="tm-name">Team name</label>
              <div className="field">
                <input id="tm-name" value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Quantum Coders" />
              </div>

              <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div>
                  <label htmlFor="tl-name">Leader name</label>
                  <div className="field">
                    <input id="tl-name" value={leaderName} onChange={(e) => setLeaderName(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label htmlFor="tl-phone">Leader phone</label>
                  <div className="field">
                    <input id="tl-phone" value={leaderPhone} onChange={(e) => setLeaderPhone(e.target.value)} />
                  </div>
                </div>
              </div>
              <label htmlFor="tl-email">Leader email</label>
              <div className="field">
                <input id="tl-email" type="email" value={leaderEmail} onChange={(e) => setLeaderEmail(e.target.value)} />
              </div>

              {h.max_team_size > 1 && (
                <div className="bulk-row" style={{ marginTop: 12 }}>
                  <div className="top-line">
                    <strong style={{ fontSize: 14 }}>Team members ({members.length} added)</strong>
                    {1 + members.length < h.max_team_size && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setMembers((m) => [...m, { name: '', email: '', phone: '' }])}
                      >
                        + Add member
                      </button>
                    )}
                  </div>
                  {members.map((m, i) => (
                    <div key={i} className="member-row" style={{ marginTop: 8 }}>
                      <div className="field">
                        <input
                          placeholder="Name"
                          value={m.name}
                          onChange={(e) => setMembers((l) => l.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)))}
                          style={{ minHeight: 38, fontSize: 14 }}
                        />
                      </div>
                      <div className="field">
                        <input
                          type="email"
                          placeholder="Email"
                          value={m.email}
                          onChange={(e) => setMembers((l) => l.map((x, idx) => (idx === i ? { ...x, email: e.target.value } : x)))}
                          style={{ minHeight: 38, fontSize: 14 }}
                        />
                      </div>
                      <button type="button" className="linkish" onClick={() => setMembers((l) => l.filter((_, idx) => idx !== i))}>
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {regErr && <p className="err" role="alert" style={{ minHeight: 0, margin: '8px 0 0' }}>{regErr}</p>}
              <div className="acts" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost btn-sm" disabled={regBusy} onClick={() => setRegOpen(false)}>Cancel</button>
                <button type="button" className="btn btn-amber btn-sm" disabled={regBusy} onClick={() => void submitTeam()}>
                  {regBusy ? 'Registering…' : 'Submit registration'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </Panel>
  );
}
