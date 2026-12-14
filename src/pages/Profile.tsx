import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, useAuth } from '../lib/auth';
import { fmtDay } from '../lib/format';
import { usePage } from '../lib/usePage';
import { Panel } from '../ui/Panel';

interface Note { id: string; title: string; body: string; created_at: string; is_read: boolean }
const ROLES = [['student', 'Student'], ['professional', 'Professional'], ['institution', 'College or company'], ['organizer', 'Event organiser']] as const;

export function Profile() {
  usePage({ page: 'profile', chapter: 1, shiftX: 0.28, shiftY: 0.12 });
  const nav = useNavigate();
  const { user, logout } = useAuth();
  const [name, setName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [role, setRole] = useState(user?.role ?? 'student');
  const [org, setOrg] = useState(user?.organizationName ?? '');
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);

  const admin = user?.role === 'admin';
  const dirty = name !== (user?.fullName ?? '') || phone !== (user?.phone ?? '') || role !== user?.role || org !== (user?.organizationName ?? '');

  useEffect(() => {
    if (admin) return;
    api<{ notifications: Note[] }>('/notifications').then((r) => setNotes(r.notifications)).catch(() => undefined);
  }, [admin]);

  const save = async () => {
    setErr('');
    if (name.trim().length < 2) return setErr('Add your name.');
    setBusy(true);
    try {
      const u = await api<typeof user>('/auth/me', { fullName: name.trim(), phone: phone.trim() || undefined, role: admin ? undefined : role, organizationName: org.trim() || undefined }, 'PATCH');
      useAuth.setState({ user: u });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const read = async (n: Note) => {
    setNotes((l) => l.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    api(`/notifications/${n.id}/read`, {}).catch(() => undefined);
  };

  return (
    <Panel>
      <div className="who-row">
        <div className="avatar" aria-hidden>{(user?.fullName ?? '?').slice(0, 1).toUpperCase()}</div>
        <div>
          <h1 id="pg-h">{user?.fullName}</h1>
          <p>{user?.email}{admin ? ' · Admin' : ''}</p>
        </div>
      </div>

      <label htmlFor="pn">Name</label>
      <div className="field"><input id="pn" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} autoComplete="name" /></div>
      <label htmlFor="pp">Mobile <span className="fine-d">(optional)</span></label>
      <div className="field"><span className="pre num">+91</span><input id="pp" inputMode="tel" autoComplete="tel-national" value={phone ?? ''} onChange={(e) => setPhone(e.target.value)} placeholder="98450 12345" /></div>
      {!admin && (
        <>
          <label>I am a</label>
          <div className="chips" role="radiogroup" aria-label="I am a">
            {ROLES.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={role === k} aria-pressed={role === k} className="chip" onClick={() => setRole(k)}>{l}</button>)}
          </div>
        </>
      )}
      {(role === 'institution' || role === 'organizer') && (
        <>
          <label htmlFor="po">Organisation</label>
          <div className="field"><input id="po" value={org} onChange={(e) => setOrg(e.target.value)} autoComplete="organization" /></div>
        </>
      )}
      <p className="err" role="alert">{err}</p>
      <div className="row">
        <button className="btn btn-amber" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : saved ? 'Saved' : 'Save changes'}</button>
        <button className="btn btn-ghost" onClick={() => { logout(); nav(admin ? '/login' : '/'); }}>Log out</button>
      </div>

      {!admin && (
        <>
          <h2 style={{ fontFamily: 'var(--display)', fontSize: 22, margin: '24px 0 10px' }}>Updates</h2>
          {notes.length === 0 ? <div className="empty">Nothing new.</div> : (
            <ul className="list">
              {notes.map((n) => (
                <li key={n.id} className="item pick" role="button" tabIndex={0} onClick={() => read(n)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && read(n)}>
                  <div className="top"><h3 style={{ fontSize: 17 }}>{!n.is_read && <span className="dot" aria-label="Unread" />}{n.title}</h3><span className="fine-d" style={{ margin: 0 }}>{fmtDay(n.created_at)}</span></div>
                  <p>{n.body}</p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}
