import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/auth';
import { fmtRange } from '../lib/format';
import {
  formatDuration,
  uploadHackathonFile,
  type HackathonDashboardResponse,
  type HackathonProblemStatement,
} from '../lib/hackathon';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';

const TABS = [
  ['overview', 'Overview'],
  ['teams', 'Teams'],
  ['problems', 'Problem Statements'],
  ['timer', 'Timer'],
  ['announcements', 'Announcements'],
  ['results', 'Results'],
] as const;

type DashTab = (typeof TABS)[number][0];

export function HackathonDashboard() {
  const { id } = useParams<{ id: string }>();
  usePage({ page: 'events', chapter: 2, shiftX: 0, shiftY: 0, zoom: 1.15, lit: false });

  const [tab, setTab] = useState<DashTab>('overview');
  const [data, setData] = useState<HackathonDashboardResponse | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [tickNow, setTickNow] = useState(() => Date.now());

  // Problem statement form
  const [editingProblemId, setEditingProblemId] = useState<string | null>(null);
  const [psTitle, setPsTitle] = useState('');
  const [psCat, setPsCat] = useState('');
  const [psDesc, setPsDesc] = useState('');
  const [psPdfUrl, setPsPdfUrl] = useState<string | null>(null);
  const [psPdfName, setPsPdfName] = useState<string | null>(null);
  const [psPub, setPsPub] = useState(false);

  // Timer form
  const [durHours, setDurHours] = useState(24);
  const [subDeadline, setSubDeadline] = useState('');

  // Announcement form
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [annPriority, setAnnPriority] = useState<'info' | 'schedule' | 'deadline' | 'urgent'>('info');

  // Result form
  const [resTeamId, setResTeamId] = useState('');
  const [resTeamName, setResTeamName] = useState('');
  const [resRankLabel, setResRankLabel] = useState('Winner');
  const [resRankOrder, setResRankOrder] = useState(1);
  const [resPrize, setResPrize] = useState('');
  const [resSummary, setResSummary] = useState('');

  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg((cur) => (cur === t ? '' : cur)), 3500);
  };

  const load = () => {
    if (!id) return;
    api<HackathonDashboardResponse>(`/hackathons/${id}/dashboard`)
      .then((res) => {
        setData(res);
        setErr('');
        if (res.timer?.serverNow) {
          setClockOffsetMs(new Date(res.timer.serverNow).getTime() - Date.now());
        }
        if (res.timer?.submissionDeadline && !subDeadline) {
          const dt = new Date(res.timer.submissionDeadline);
          setSubDeadline(dt.toISOString().slice(0, 16));
        }
        if (!psCat && res.hackathon.theme_category) {
          setPsCat(res.hackathon.theme_category);
        }
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Unable to load dashboard.'));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const t = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (err && !data) {
    return (
      <Panel cls="wide">
        <h1 id="pg-h">Organizer Dashboard</h1>
        <p className="note bad" role="alert">{err}</p>
        <Link to="/events?tab=bookings" className="btn btn-ghost btn-sm">← Back to Events</Link>
      </Panel>
    );
  }

  if (!data) {
    return (
      <Panel cls="wide">
        <h1 id="pg-h">Loading dashboard…</h1>
      </Panel>
    );
  }

  const { hackathon: h, teams, problemStatements, announcements, results, timer } = data;
  const serverNowMs = tickNow + clockOffsetMs;
  let liveRemainingSec = timer.remainingSeconds;
  if (timer.status === 'running' && timer.startedAt) {
    const elapsed = Math.max(0, Math.floor((serverNowMs - new Date(timer.serverNow).getTime()) / 1000));
    liveRemainingSec = Math.max(0, timer.remainingSeconds - elapsed);
  }

  const setTeamStatus = async (teamId: string, status: 'approved' | 'rejected') => {
    try {
      await api(`/hackathons/${h.id}/teams/${teamId}`, { status }, 'PATCH');
      flash(`Team marked ${status}.`);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update team.');
    }
  };

  const removeTeam = async (teamId: string) => {
    try {
      await api(`/hackathons/${h.id}/teams/${teamId}`, {}, 'DELETE');
      flash('Team removed.');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not remove team.');
    }
  };

  const exportCsv = async () => {
    const token = localStorage.getItem('stemup_auth_token');
    const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';
    const res = await fetch(`${apiBase}/hackathons/${h.id}/teams/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setErr('Failed to export CSV.');
      return;
    }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hackathon-teams-${h.booking_code}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const saveProblem = async () => {
    setErr('');
    if (psTitle.trim().length < 2 || psDesc.trim().length < 5) {
      return setErr('Enter a title and description for the problem statement.');
    }
    try {
      const payload = {
        title: psTitle.trim(),
        category: psCat.trim() || h.theme_category,
        description: psDesc.trim(),
        pdfUrl: psPdfUrl,
        pdfFilename: psPdfName,
        isPublished: psPub,
      };
      if (editingProblemId) {
        await api(`/hackathons/${h.id}/problems/${editingProblemId}`, payload, 'PATCH');
        flash('Problem statement updated.');
      } else {
        await api(`/hackathons/${h.id}/problems`, payload);
        flash('Problem statement added.');
      }
      setEditingProblemId(null);
      setPsTitle('');
      setPsDesc('');
      setPsPdfUrl(null);
      setPsPdfName(null);
      setPsPub(false);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save problem statement.');
    }
  };

  const editProblem = (ps: HackathonProblemStatement) => {
    setEditingProblemId(ps.id);
    setPsTitle(ps.title);
    setPsCat(ps.category);
    setPsDesc(ps.description);
    setPsPdfUrl(ps.pdf_url);
    setPsPdfName(ps.pdf_filename);
    setPsPub(ps.is_published);
  };

  const toggleProblemPublish = async (ps: HackathonProblemStatement) => {
    try {
      await api(`/hackathons/${h.id}/problems/${ps.id}`, { isPublished: !ps.is_published }, 'PATCH');
      flash(ps.is_published ? 'Problem statement hidden.' : 'Problem statement published.');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update visibility.');
    }
  };

  const deleteProblem = async (problemId: string) => {
    try {
      await api(`/hackathons/${h.id}/problems/${problemId}`, {}, 'DELETE');
      flash('Problem statement deleted.');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not delete problem statement.');
    }
  };

  const timerAction = async (action: 'start' | 'pause' | 'resume' | 'reset' | 'configure') => {
    setErr('');
    try {
      await api(`/hackathons/${h.id}/timer`, {
        action,
        durationSeconds: Math.max(60, Math.round(durHours * 3600)),
        ...(action === 'configure' ? { submissionDeadline: subDeadline ? `${subDeadline}:00+05:30` : null } : {}),
      });
      flash(`Timer ${action === 'configure' ? 'updated' : `${action}ed`}.`);
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Timer action failed.');
    }
  };

  const postAnnouncement = async () => {
    setErr('');
    if (annTitle.trim().length < 2 || annMsg.trim().length < 4) {
      return setErr('Enter announcement title and message.');
    }
    try {
      await api(`/hackathons/${h.id}/announcements`, {
        title: annTitle.trim(),
        message: annMsg.trim(),
        priority: annPriority,
      });
      setAnnTitle('');
      setAnnMsg('');
      flash('Announcement published and participants notified.');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not publish announcement.');
    }
  };

  const addResult = async () => {
    setErr('');
    if (!resTeamName.trim() || !resRankLabel.trim()) {
      return setErr('Enter team name and rank label.');
    }
    try {
      await api(`/hackathons/${h.id}/results`, {
        teamId: resTeamId || null,
        teamName: resTeamName.trim(),
        rankLabel: resRankLabel.trim(),
        rankOrder: resRankOrder,
        prize: resPrize.trim() || null,
        projectSummary: resSummary.trim() || null,
      });
      setResTeamId('');
      setResTeamName('');
      setResPrize('');
      setResSummary('');
      flash('Result added.');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not add result.');
    }
  };

  const toggleResultsPublish = async () => {
    try {
      await api(`/hackathons/${h.id}/results/publish`, { published: !h.results_published });
      flash(h.results_published ? 'Results hidden from public page.' : 'Final results published and teams notified!');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update results status.');
    }
  };

  return (
    <Panel cls="wide admin">
      <div className="top-line" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
        <div>
          <span className="fine-d num" style={{ margin: 0 }}>{h.booking_code} · Organizer dashboard</span>
          <h1 id="pg-h" style={{ margin: 0 }}>{h.event_name}</h1>
        </div>
        <div className="acts">
          <Link to="/admin" className="btn btn-ghost btn-sm">← Admin</Link>
          <Link to={`/hackathons/${h.id}`} className="btn btn-ghost btn-sm">Public page ↗</Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={load}>Refresh</button>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {l}
            {k === 'teams' ? ` (${teams.length})` : ''}
          </button>
        ))}
      </div>

      {err && <p className="note bad" role="alert" style={{ marginBottom: 10 }}>{err}</p>}
      {msg && <p className="note ok-note" role="status" style={{ marginBottom: 10 }}>{msg}</p>}

      {tab === 'overview' && (
        <>
          <div className="hack-stats">
            <div className="hack-stat"><b>{h.registeredTeamsCount ?? 0}</b><span>Registered teams</span></div>
            <div className="hack-stat"><b>{h.totalParticipantsCount ?? 0}</b><span>Total participants</span></div>
            <div className="hack-stat"><b>{h.availableTeamSlots ?? 0}</b><span>Available slots</span></div>
            <div className="hack-stat"><b style={{ textTransform: 'capitalize' }}>{h.status.replace('_', ' ')}</b><span>Event status</span></div>
          </div>

          <div className="review-box">
            <div className="review-row"><span>Theme</span><strong>{h.theme_category}</strong></div>
            <div className="review-row"><span>Mode / Venue</span><strong>{h.mode.toUpperCase()} · {h.venue_details}</strong></div>
            <div className="review-row"><span>Schedule</span><strong>{fmtRange(h.start_at, h.end_at)}</strong></div>
            <div className="review-row"><span>Registration</span><strong>{h.registrationOpen ? 'Open' : h.registrationClosedReason ?? 'Closed'} ({h.registration_mode})</strong></div>
            <div className="review-row"><span>Team size</span><strong>{h.min_team_size}–{h.max_team_size} members</strong></div>
            <div className="review-row"><span>Prize pool</span><strong>{h.prize_pool || 'Not specified'}</strong></div>
            <div className="review-row"><span>Results</span><strong>{h.results_published ? 'Published' : 'Draft / Hidden'}</strong></div>
          </div>
        </>
      )}

      {tab === 'teams' && (
        <>
          <div className="top-line" style={{ marginBottom: 10 }}>
            <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: 0 }}>
              Registered teams ({teams.length}/{h.max_teams})
            </h2>
            <button type="button" className="btn btn-amber btn-sm" onClick={() => void exportCsv()}>
              Export CSV
            </button>
          </div>
          {teams.length === 0 ? (
            <div className="empty">No teams registered yet.</div>
          ) : (
            <ul className="list">
              {teams.map((t) => (
                <li key={t.id} className="item">
                  <div className="top">
                    <div>
                      <h3 style={{ fontSize: 18 }}>{t.team_name}</h3>
                      <span className="fine-d" style={{ margin: 0 }}>
                        Leader: <strong>{t.leader_name}</strong> · {t.leader_email} · <span className="num">{t.leader_phone}</span>
                      </span>
                    </div>
                    <div className="pill-row">
                      <span className="pill">{t.team_size} member{t.team_size === 1 ? '' : 's'}</span>
                      <span className={`pill ${t.status === 'approved' ? 'ok' : t.status === 'rejected' ? 'bad' : 'wait'}`}>
                        {t.status}
                      </span>
                    </div>
                  </div>
                  <div className="fine-d" style={{ margin: '4px 0' }}>
                    Members: {t.members.map((m) => `${m.name}${m.role === 'leader' ? ' (Leader)' : ''} (${m.email})`).join(', ')}
                  </div>
                  <div className="acts">
                    {t.status !== 'approved' && (
                      <button type="button" className="btn btn-amber btn-sm" onClick={() => void setTeamStatus(t.id, 'approved')}>
                        Approve
                      </button>
                    )}
                    {t.status !== 'rejected' && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void setTeamStatus(t.id, 'rejected')}>
                        Reject
                      </button>
                    )}
                    <button type="button" className="linkish" onClick={() => void removeTeam(t.id)}>
                      Remove team
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'problems' && (
        <>
          <div className="bulk-row" style={{ marginTop: 0, marginBottom: 14 }}>
            <h2 style={{ fontFamily: 'var(--display)', fontSize: 18, margin: '0 0 8px' }}>
              {editingProblemId ? 'Edit problem statement' : 'Add problem statement'}
            </h2>
            <div className="two" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
              <div>
                <label htmlFor="ps-t" style={{ marginTop: 0 }}>Title</label>
                <div className="field"><input id="ps-t" value={psTitle} onChange={(e) => setPsTitle(e.target.value)} /></div>
              </div>
              <div>
                <label htmlFor="ps-c" style={{ marginTop: 0 }}>Category</label>
                <div className="field"><input id="ps-c" value={psCat} onChange={(e) => setPsCat(e.target.value)} /></div>
              </div>
            </div>
            <label htmlFor="ps-d">Description</label>
            <div className="field"><textarea id="ps-d" value={psDesc} onChange={(e) => setPsDesc(e.target.value)} /></div>
            <div className="acts" style={{ marginTop: 8 }}>
              <input
                type="file"
                accept="application/pdf"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const up = await uploadHackathonFile(f, 'problem_pdf');
                    setPsPdfUrl(up.url);
                    setPsPdfName(up.filename);
                  } catch (ex) {
                    setErr(ex instanceof Error ? ex.message : 'PDF upload failed');
                  }
                }}
              />
              {psPdfName && <span className="pill ok">{psPdfName}</span>}
              <label className="check-row" style={{ margin: '0 !important' as never }}>
                <input type="checkbox" checked={psPub} onChange={(e) => setPsPub(e.target.checked)} />
                Publish immediately
              </label>
            </div>
            <div className="acts" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-amber btn-sm" onClick={() => void saveProblem()}>
                {editingProblemId ? 'Update statement' : 'Add statement'}
              </button>
              {editingProblemId && (
                <button type="button" className="linkish" onClick={() => { setEditingProblemId(null); setPsTitle(''); setPsDesc(''); setPsPdfUrl(null); setPsPdfName(null); }}>
                  Cancel edit
                </button>
              )}
            </div>
          </div>

          {problemStatements.length === 0 ? (
            <div className="empty">No problem statements added yet.</div>
          ) : (
            <ul className="list">
              {problemStatements.map((ps) => (
                <li key={ps.id} className="item">
                  <div className="top">
                    <h3 style={{ fontSize: 18 }}>{ps.title}</h3>
                    <div className="pill-row">
                      <span className="pill">{ps.category}</span>
                      <span className={`pill ${ps.is_published ? 'ok' : 'dim'}`}>
                        {ps.is_published ? 'Published' : 'Hidden'}
                      </span>
                    </div>
                  </div>
                  <p style={{ whiteSpace: 'pre-line', margin: '4px 0' }}>{ps.description}</p>
                  <div className="acts">
                    {ps.pdf_url && (
                      <a href={ps.pdf_url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
                        PDF: {ps.pdf_filename || 'document.pdf'}
                      </a>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void toggleProblemPublish(ps)}>
                      {ps.is_published ? 'Hide' : 'Publish'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => editProblem(ps)}>
                      Edit
                    </button>
                    <button type="button" className="linkish" onClick={() => void deleteProblem(ps.id)}>
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'timer' && (
        <>
          <div className="hack-timer-box">
            <div>
              <span className="pill wait" style={{ marginBottom: 4, display: 'inline-flex' }}>
                Status: {timer.status.replace('_', ' ')}
              </span>
              <div className="hack-timer-clock num">{formatDuration(liveRemainingSec)}</div>
            </div>
            <div className="acts">
              {(timer.status === 'not_started' || timer.status === 'ended') && (
                <button type="button" className="btn btn-amber btn-sm" onClick={() => void timerAction('start')}>
                  Start timer
                </button>
              )}
              {timer.status === 'running' && (
                <button type="button" className="btn btn-amber btn-sm" onClick={() => void timerAction('pause')}>
                  Pause
                </button>
              )}
              {timer.status === 'paused' && (
                <button type="button" className="btn btn-amber btn-sm" onClick={() => void timerAction('resume')}>
                  Resume
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void timerAction('reset')}>
                Reset
              </button>
            </div>
          </div>

          <div className="bulk-row">
            <div className="two" style={{ gridTemplateColumns: '1fr 1.5fr' }}>
              <div>
                <label htmlFor="tm-dur" style={{ marginTop: 0 }}>Duration (hours)</label>
                <div className="field">
                  <input id="tm-dur" type="number" min={1} max={168} value={durHours} onChange={(e) => setDurHours(Math.max(1, Number(e.target.value) || 1))} />
                </div>
              </div>
              <div>
                <label htmlFor="tm-dl" style={{ marginTop: 0 }}>Submission deadline (IST)</label>
                <div className="field">
                  <input id="tm-dl" type="datetime-local" value={subDeadline} onChange={(e) => setSubDeadline(e.target.value)} style={{ fontSize: 14 }} />
                </div>
              </div>
            </div>
            <p className="fine-d">
              Timer state is stored on the server so all participants and devices see the exact same countdown.
            </p>
            <button type="button" className="btn btn-amber btn-sm" style={{ marginTop: 8 }} onClick={() => void timerAction('configure')}>
              Save timer &amp; deadline settings
            </button>
          </div>
        </>
      )}

      {tab === 'announcements' && (
        <>
          <div className="bulk-row" style={{ marginTop: 0, marginBottom: 14 }}>
            <h2 style={{ fontFamily: 'var(--display)', fontSize: 18, margin: '0 0 8px' }}>Publish announcement</h2>
            <div className="two" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
              <div>
                <label htmlFor="an-t" style={{ marginTop: 0 }}>Title</label>
                <div className="field"><input id="an-t" value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Submission deadline extended!" /></div>
              </div>
              <div>
                <label htmlFor="an-p" style={{ marginTop: 0 }}>Type</label>
                <div className="field">
                  <select id="an-p" value={annPriority} onChange={(e) => setAnnPriority(e.target.value as typeof annPriority)}>
                    <option value="info">General info</option>
                    <option value="schedule">Schedule change</option>
                    <option value="deadline">Submission deadline</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>
            </div>
            <label htmlFor="an-m">Message</label>
            <div className="field"><textarea id="an-m" value={annMsg} onChange={(e) => setAnnMsg(e.target.value)} /></div>
            <button type="button" className="btn btn-amber btn-sm" style={{ marginTop: 8 }} onClick={() => void postAnnouncement()}>
              Publish &amp; notify teams
            </button>
          </div>

          {announcements.length === 0 ? (
            <div className="empty">No announcements published yet.</div>
          ) : (
            <ul className="list">
              {announcements.map((a) => (
                <li key={a.id} className="item">
                  <div className="top">
                    <h3 style={{ fontSize: 17 }}>{a.title}</h3>
                    <span className="pill">{a.priority}</span>
                  </div>
                  <p style={{ whiteSpace: 'pre-line', margin: '4px 0' }}>{a.message}</p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'results' && (
        <>
          <div className="top-line" style={{ marginBottom: 10 }}>
            <h2 style={{ fontFamily: 'var(--display)', fontSize: 20, margin: 0 }}>Final results</h2>
            <button type="button" className="btn btn-amber btn-sm" onClick={() => void toggleResultsPublish()}>
              {h.results_published ? 'Unpublish results' : 'Publish final results'}
            </button>
          </div>

          <div className="bulk-row" style={{ marginTop: 0, marginBottom: 14 }}>
            <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div>
                <label htmlFor="rs-pick" style={{ marginTop: 0 }}>Select registered team</label>
                <div className="field">
                  <select
                    id="rs-pick"
                    value={resTeamId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setResTeamId(val);
                      const found = teams.find((t) => t.id === val);
                      if (found) setResTeamName(found.team_name);
                    }}
                  >
                    <option value="">Custom / manual team name</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>{t.team_name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="rs-name" style={{ marginTop: 0 }}>Team name</label>
                <div className="field"><input id="rs-name" value={resTeamName} onChange={(e) => setResTeamName(e.target.value)} /></div>
              </div>
            </div>
            <div className="two" style={{ gridTemplateColumns: '1fr 0.5fr 1fr' }}>
              <div>
                <label htmlFor="rs-rank">Rank label</label>
                <div className="field"><input id="rs-rank" value={resRankLabel} onChange={(e) => setResRankLabel(e.target.value)} placeholder="Winner / 1st Runner-up" /></div>
              </div>
              <div>
                <label htmlFor="rs-ord">Order</label>
                <div className="field"><input id="rs-ord" type="number" min={1} value={resRankOrder} onChange={(e) => setResRankOrder(Math.max(1, Number(e.target.value) || 1))} /></div>
              </div>
              <div>
                <label htmlFor="rs-prz">Prize</label>
                <div className="field"><input id="rs-prz" value={resPrize} onChange={(e) => setResPrize(e.target.value)} placeholder="₹50,000" /></div>
              </div>
            </div>
            <label htmlFor="rs-sum">Project summary <span className="fine-d">(optional)</span></label>
            <div className="field"><input id="rs-sum" value={resSummary} onChange={(e) => setResSummary(e.target.value)} /></div>
            <button type="button" className="btn btn-amber btn-sm" style={{ marginTop: 8 }} onClick={() => void addResult()}>
              Add winner / runner-up
            </button>
          </div>

          {results.length === 0 ? (
            <div className="empty">No results added yet.</div>
          ) : (
            <ul className="list">
              {results.map((r) => (
                <li key={r.id} className="item">
                  <div className="top">
                    <div>
                      <span className="pill wait" style={{ marginRight: 6 }}>{r.rank_label}</span>
                      <strong>{r.team_name}</strong>
                      {r.prize && <span className="num" style={{ marginLeft: 8 }}>{r.prize}</span>}
                    </div>
                    <button
                      type="button"
                      className="linkish"
                      onClick={async () => {
                        await api(`/hackathons/${h.id}/results/${r.id}`, {}, 'DELETE');
                        load();
                      }}
                    >
                      Remove
                    </button>
                  </div>
                  {r.project_summary && <p style={{ margin: '4px 0 0' }}>{r.project_summary}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}
