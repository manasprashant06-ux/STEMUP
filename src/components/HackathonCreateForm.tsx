import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useAuth } from '../lib/auth';
import { HACKATHON_THEMES, uploadHackathonFile } from '../lib/hackathon';
import { todayIST } from '../lib/format';

interface DraftProblem {
  title: string;
  category: string;
  description: string;
  pdfUrl?: string;
  pdfFilename?: string;
  isPublished: boolean;
}

function defaultDateTimeLocal(daysAhead: number, hour: number): string {
  const base = new Date(`${todayIST()}T12:00:00+05:30`);
  base.setUTCDate(base.getUTCDate() + daysAhead);
  const y = base.getUTCFullYear();
  const m = String(base.getUTCMonth() + 1).padStart(2, '0');
  const d = String(base.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}T${String(hour).padStart(2, '0')}:00`;
}

export function HackathonCreateForm({ onCreated }: { onCreated: () => void }) {
  const user = useAuth((s) => s.user);
  const [name, setName] = useState('');
  const [theme, setTheme] = useState('AI/ML');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [bannerUploading, setBannerUploading] = useState(false);
  const [startAt, setStartAt] = useState(() => defaultDateTimeLocal(7, 10));
  const [endAt, setEndAt] = useState(() => defaultDateTimeLocal(8, 10));
  const [mode, setMode] = useState<'online' | 'offline' | 'hybrid'>('hybrid');
  const [venueDetails, setVenueDetails] = useState('StemUp Jayanagar, 48-seat floor');
  const [regMode, setRegMode] = useState<'internal' | 'external'>('internal');
  const [externalUrl, setExternalUrl] = useState('');
  const [minTeamSize, setMinTeamSize] = useState(1);
  const [maxTeamSize, setMaxTeamSize] = useState(4);
  const [maxTeams, setMaxTeams] = useState(12);
  const [regDeadline, setRegDeadline] = useState(() => defaultDateTimeLocal(6, 20));
  const [prizePool, setPrizePool] = useState('');
  const [rules, setRules] = useState('');
  const [orgName, setOrgName] = useState(user?.organizationName || user?.fullName || '');
  const [orgPhone, setOrgPhone] = useState(user?.phone || '');
  const [orgEmail, setOrgEmail] = useState(user?.email || '');
  const [problems, setProblems] = useState<DraftProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [created, setCreated] = useState<{ id: string; code: string } | null>(null);

  const handleBannerSelect = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    setBannerUploading(true);
    try {
      const res = await uploadHackathonFile(file, 'banner');
      setBannerUrl(res.url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Banner upload failed');
    } finally {
      setBannerUploading(false);
    }
  };

  const handleProblemPdf = async (idx: number, file: File | undefined) => {
    if (!file) return;
    setErr('');
    try {
      const res = await uploadHackathonFile(file, 'problem_pdf');
      setProblems((list) =>
        list.map((p, i) => (i === idx ? { ...p, pdfUrl: res.url, pdfFilename: res.filename } : p)),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'PDF upload failed');
    }
  };

  const addDraftProblem = () => {
    setProblems((list) => [
      ...list,
      { title: '', category: theme, description: '', isPublished: false },
    ]);
  };

  const submit = async () => {
    setErr('');
    if (name.trim().length < 3) return setErr('Enter a hackathon name (at least 3 characters).');
    if (description.trim().length < 10) return setErr('Add a description (at least 10 characters).');
    if (!startAt || !endAt || new Date(endAt) <= new Date(startAt)) {
      return setErr('End date/time must be after start date/time.');
    }
    if (!regDeadline) return setErr('Set a registration deadline.');
    if (minTeamSize < 1 || maxTeamSize < minTeamSize) {
      return setErr('Max team size must be >= min team size.');
    }
    if (regMode === 'external' && !externalUrl.trim()) {
      return setErr('Provide an external registration URL or select internal team registration.');
    }
    if (orgName.trim().length < 2 || orgPhone.trim().length < 8 || !orgEmail.includes('@')) {
      return setErr('Complete organizer name, phone (8+ digits), and valid email.');
    }

    const validProblems = problems.filter((p) => p.title.trim().length >= 2 && p.description.trim().length >= 5);

    setBusy(true);
    try {
      const r = await api<{ id: string; booking_code: string }>('/hackathons', {
        name: name.trim(),
        bannerUrl: bannerUrl || null,
        description: description.trim(),
        themeCategory: theme,
        startAt: `${startAt}:00+05:30`,
        endAt: `${endAt}:00+05:30`,
        mode,
        venueDetails: venueDetails.trim() || undefined,
        registrationMode: regMode,
        externalRegistrationUrl: regMode === 'external' ? externalUrl.trim() : undefined,
        minTeamSize,
        maxTeamSize,
        maxTeams,
        registrationDeadline: `${regDeadline}:00+05:30`,
        prizePool: prizePool.trim() || undefined,
        rulesRegulations: rules.trim() || undefined,
        organizerName: orgName.trim(),
        organizerPhone: orgPhone.trim(),
        organizerEmail: orgEmail.trim(),
        isPublished: true,
        problemStatements: validProblems,
      });
      setCreated({ id: r.id, code: r.booking_code });
      onCreated();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create hackathon.');
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <div className="ticket" aria-live="polite">
        <div className="conf-pills">
          <span className="pill ok">Confirmed &amp; Live</span>
          <span className="pill wait">Hackathon</span>
        </div>
        <h2 style={{ fontFamily: 'var(--display)', margin: '0 0 8px' }}>Hackathon published.</h2>
        <p className="sub">
          Your hackathon (<strong className="num">{created.code}</strong>) is live and ready. Open the management
          dashboard to add problem statements, start the timer, review teams, post announcements, and publish winners.
        </p>
        <div className="row" style={{ justifyContent: 'flex-start' }}>
          <Link className="btn btn-amber" to={`/hackathons/${created.id}/manage`}>
            Open management dashboard
          </Link>
          <Link className="btn btn-ghost" to={`/hackathons/${created.id}`}>
            View public page
          </Link>
          <button type="button" className="linkish" onClick={() => { setCreated(null); setName(''); setDescription(''); }}>
            Host another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <label htmlFor="hk-name">Hackathon name</label>
      <div className="field">
        <input id="hk-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Bengaluru AI Buildathon 2026" />
      </div>

      <label htmlFor="hk-banner">Banner image <span className="fine-d">(PNG/JPG/WebP, max 4 MB)</span></label>
      <div className="field" style={{ padding: '8px 12px', alignItems: 'center' }}>
        <input
          id="hk-banner"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => void handleBannerSelect(e.target.files?.[0])}
          style={{ minHeight: 'auto', fontSize: 14 }}
        />
      </div>
      {bannerUploading && <p className="fine-d">Uploading banner…</p>}
      {bannerUrl && (
        <img src={bannerUrl} alt="Hackathon banner preview" className="hack-banner" style={{ maxHeight: 150, marginTop: 4 }} />
      )}

      <label>Theme / category</label>
      <div className="chips" role="radiogroup" aria-label="Theme category">
        {HACKATHON_THEMES.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={theme === t}
            aria-pressed={theme === t}
            className="chip"
            onClick={() => setTheme(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <label htmlFor="hk-desc">Description</label>
      <div className="field">
        <textarea
          id="hk-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Tracks, judging criteria, schedule highlights, who should participate…"
        />
      </div>

      <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div>
          <label htmlFor="hk-start">Start date &amp; time (IST)</label>
          <div className="field">
            <input id="hk-start" type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} style={{ fontSize: 14 }} />
          </div>
        </div>
        <div>
          <label htmlFor="hk-end">End date &amp; time (IST)</label>
          <div className="field">
            <input id="hk-end" type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} style={{ fontSize: 14 }} />
          </div>
        </div>
      </div>

      <label>Mode</label>
      <div className="seg three" role="radiogroup" aria-label="Hackathon mode">
        {(['online', 'offline', 'hybrid'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            className={mode === m ? 'on' : ''}
            onClick={() => {
              setMode(m);
              if (m === 'online') setVenueDetails('Online');
              else if (venueDetails === 'Online') setVenueDetails('StemUp Jayanagar, 48-seat floor');
            }}
            style={{ textTransform: 'capitalize' }}
          >
            {m}
          </button>
        ))}
      </div>
      {mode === 'online' && (
        <p className="fine-d">Online hackathons do not block physical seats and require no room rental fee.</p>
      )}

      <label htmlFor="hk-venue">Venue details</label>
      <div className="field">
        <input id="hk-venue" value={venueDetails} onChange={(e) => setVenueDetails(e.target.value)} placeholder="Address or meeting link instructions" />
      </div>

      <label>Registration method</label>
      <div className="seg" role="radiogroup" aria-label="Registration method">
        <button type="button" role="radio" aria-checked={regMode === 'internal'} className={regMode === 'internal' ? 'on' : ''} onClick={() => setRegMode('internal')}>
          STEMUP Team Registration
        </button>
        <button type="button" role="radio" aria-checked={regMode === 'external'} className={regMode === 'external' ? 'on' : ''} onClick={() => setRegMode('external')}>
          External Link
        </button>
      </div>

      {regMode === 'external' && (
        <>
          <label htmlFor="hk-ext">External registration URL</label>
          <div className="field">
            <input id="hk-ext" type="url" value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} placeholder="https://devfolio.co/..." />
          </div>
        </>
      )}

      <div className="two" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div>
          <label htmlFor="hk-min">Min team</label>
          <div className="field">
            <input id="hk-min" type="number" min={1} max={20} value={minTeamSize} onChange={(e) => setMinTeamSize(Math.max(1, Number(e.target.value) || 1))} />
          </div>
        </div>
        <div>
          <label htmlFor="hk-max">Max team</label>
          <div className="field">
            <input id="hk-max" type="number" min={minTeamSize} max={20} value={maxTeamSize} onChange={(e) => setMaxTeamSize(Math.max(minTeamSize, Number(e.target.value) || minTeamSize))} />
          </div>
        </div>
        <div>
          <label htmlFor="hk-teams">Max teams</label>
          <div className="field">
            <input id="hk-teams" type="number" min={1} max={500} value={maxTeams} onChange={(e) => setMaxTeams(Math.max(1, Number(e.target.value) || 1))} />
          </div>
        </div>
      </div>

      <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div>
          <label htmlFor="hk-dl">Registration deadline (IST)</label>
          <div className="field">
            <input id="hk-dl" type="datetime-local" value={regDeadline} onChange={(e) => setRegDeadline(e.target.value)} style={{ fontSize: 14 }} />
          </div>
        </div>
        <div>
          <label htmlFor="hk-prize">Prize pool</label>
          <div className="field">
            <input id="hk-prize" value={prizePool} onChange={(e) => setPrizePool(e.target.value)} placeholder="₹1,00,000 + Swag" />
          </div>
        </div>
      </div>

      <label htmlFor="hk-rules">Rules &amp; regulations <span className="fine-d">(optional)</span></label>
      <div className="field">
        <textarea id="hk-rules" value={rules} onChange={(e) => setRules(e.target.value)} placeholder="Eligibility, IP ownership, code of conduct, submission rules…" />
      </div>

      <div className="bulk-row" style={{ marginTop: 10 }}>
        <div className="top-line">
          <strong style={{ fontSize: 14 }}>Problem statements <span className="fine-d">(optional — can also add later)</span></strong>
          <button type="button" className="btn btn-ghost btn-sm" onClick={addDraftProblem}>
            + Add statement
          </button>
        </div>
        {problems.map((p, idx) => (
          <div key={idx} className="reg-box" style={{ display: 'grid', gap: 6 }}>
            <div className="two" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
              <div className="field">
                <input
                  placeholder="Problem title"
                  value={p.title}
                  onChange={(e) => setProblems((l) => l.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))}
                  style={{ minHeight: 38, fontSize: 14 }}
                />
              </div>
              <div className="field">
                <input
                  placeholder="Category"
                  value={p.category}
                  onChange={(e) => setProblems((l) => l.map((x, i) => (i === idx ? { ...x, category: e.target.value } : x)))}
                  style={{ minHeight: 38, fontSize: 14 }}
                />
              </div>
            </div>
            <div className="field">
              <textarea
                placeholder="Describe the challenge and expected deliverable…"
                value={p.description}
                onChange={(e) => setProblems((l) => l.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                style={{ minHeight: 62, fontSize: 14 }}
              />
            </div>
            <div className="acts">
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => void handleProblemPdf(idx, e.target.files?.[0])}
                style={{ fontSize: 12, maxWidth: 220 }}
              />
              {p.pdfFilename && <span className="pill ok">{p.pdfFilename}</span>}
              <label className="check-row" style={{ margin: '0 !important' as never }}>
                <input
                  type="checkbox"
                  checked={p.isPublished}
                  onChange={(e) => setProblems((l) => l.map((x, i) => (i === idx ? { ...x, isPublished: e.target.checked } : x)))}
                />
                Publish
              </label>
              <button type="button" className="linkish" onClick={() => setProblems((l) => l.filter((_, i) => i !== idx))}>
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="two" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div>
          <label htmlFor="hk-on">Organizer name</label>
          <div className="field">
            <input id="hk-on" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="hk-op">Organizer phone</label>
          <div className="field">
            <input id="hk-op" inputMode="tel" value={orgPhone} onChange={(e) => setOrgPhone(e.target.value)} />
          </div>
        </div>
      </div>

      <label htmlFor="hk-oe">Organizer email</label>
      <div className="field">
        <input id="hk-oe" type="email" value={orgEmail} onChange={(e) => setOrgEmail(e.target.value)} />
      </div>

      <p className="err" role="alert">{err}</p>
      <button type="button" className="btn btn-amber btn-lg wide" disabled={busy || bannerUploading} onClick={() => void submit()}>
        {busy ? 'Publishing hackathon…' : 'Create & publish hackathon'}
      </button>
    </div>
  );
}
