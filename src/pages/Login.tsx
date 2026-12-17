import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, type AuthUser } from '../lib/auth';
import { live, useStore } from '../lib/store';
import { BOOKING_URL } from '../lib/data';
import { FOCUS_SEAT } from '../scene/layouts';
import { LoadingButton } from '../ui/LoadingButton';

interface GoogleId {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

function loadGoogle(): Promise<void> {
  if (window.google) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => rej(new Error("Couldn't load Google sign-in. Check your connection."));
    document.head.appendChild(s);
  });
}

export function Login() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { user, config, serverDown, google, googleDemo, loginEmail, registerEmail, logout } = useAuth();
  const [useEmail, setUseEmail] = useState(false);
  const [signup, setSignup] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'student' | 'professional' | 'institution' | 'organizer'>('student');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const btn = useRef<HTMLDivElement>(null);

  // Where to go after logging in. Only same-site paths.
  const raw = params.get('next') ?? '/';
  const next = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';

  // The camera sits at the focus desk while you log in.
  useEffect(() => {
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event('resize')); // drop the home page's chapter keys
    live.chapter = 1;
    live.page = 'login';
    return () => {
      live.page = 'home';
      if (!next.startsWith('/book')) useStore.getState().clear();
    };
  }, [next]);

  const finish = (loggedUser?: AuthUser) => {
    setDone(true);
    const current = loggedUser ?? useAuth.getState().user;
    const target = current?.role === 'admin' ? '/admin' : next;
    // Light up the desk you "sat down" at for customer accounts.
    const st = useStore.getState();
    if (current?.role !== 'admin' && !target.startsWith('/book') && !st.selected.includes(FOCUS_SEAT)) st.toggle(FOCUS_SEAT);
    setTimeout(
      () => {
        if (BOOKING_URL && /^\/(my|profile)/.test(target)) window.location.assign(BOOKING_URL + target);
        else nav(target, { replace: true });
      },
      live.reduced ? 400 : 1000,
    );
  };

  const run = async (fn: () => Promise<AuthUser>) => {
    setErr('');
    setBusy(true);
    try {
      const u = await fn();
      finish(u);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // Google's own button, rendered once the server tells us its client ID.
  const clientId = config?.googleEnabled ? config.googleClientId : null;
  useEffect(() => {
    if (!clientId || user) return;
    let dead = false;
    loadGoogle()
      .then(() => {
        if (dead || !btn.current || !window.google) return;
        window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => run(() => google(r.credential)) });
        window.google.accounts.id.renderButton(btn.current, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: 320 });
      })
      .catch((e) => setErr(e.message));
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, user]);

  const first = user?.fullName?.trim().split(/\s+/)[0];

  if (done) {
    return (
      <main className="login">
        <section className="card done" aria-live="polite">
          <h1>You're in{first ? `, ${first}` : ''}.</h1>
          <p className="sub">{user?.role === 'admin' ? 'Opening admin dashboard…' : 'Pulling up your desk…'}</p>
        </section>
      </main>
    );
  }

  if (user) {
    const isAdmin = user.role === 'admin';
    return (
      <main className="login">
        <section className="card" aria-labelledby="l-h">
          <h1 id="l-h">You're in{first ? `, ${first}` : ''}.</h1>
          <p className="sub">{isAdmin ? 'Admin console is ready.' : 'Your desk is saved. Pick a time and go.'}</p>
          <div className="row">
            <Link className="btn btn-amber btn-lg" to={isAdmin ? '/admin' : next}>
              {isAdmin ? 'Open admin dashboard' : 'Keep going'}
            </Link>
            <button type="button" className="btn btn-ghost" onClick={logout}>Switch account</button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="login">
      <section className="card" aria-labelledby="l-h">
        <h1 id="l-h">Take your seat.</h1>
        <p className="sub">
          Log in with Google to book a <mark className="hl-light">peaceful study desk</mark>, <mark className="hl-light">class</mark>, or <mark className="hl-light">weekend event</mark>.
        </p>

        {serverDown && (
          <p className="err solid" role="alert">
            Can't reach the LocalHost server. Start the backend with <code>npm run dev:server</code> and refresh.
          </p>
        )}

        {clientId && <div ref={btn} className="gbtn" aria-label="Continue with Google" />}

        {!clientId && config?.demoGoogleEnabled && (
          <LoadingButton loading={busy} loadingLabel="Logging in…" onClick={() => run(googleDemo)}>
            Continue with Google (test)
          </LoadingButton>
        )}

        {config && !clientId && !config.demoGoogleEnabled && (
          <p className="err solid" role="alert">
            Google sign-in isn't set up on the server yet. Add <code>GOOGLE_CLIENT_ID</code> to the server's <code>.env</code>.
          </p>
        )}

        {!useEmail ? (
          <button type="button" className="linkish center" onClick={() => setUseEmail(true)}>Admin or email account? Log in or sign up</button>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!email.includes('@') || !pw) return setErr('Enter your email and password.');
              if (signup) {
                if (fullName.trim().length < 2) return setErr('Enter your full name.');
                if (pw.length < 6) return setErr('Password must be at least 6 characters.');
                run(() => registerEmail({ fullName: fullName.trim(), email: email.trim(), password: pw, phone: phone.trim() || undefined, role }));
              } else {
                run(() => loginEmail(email.trim(), pw));
              }
            }}
          >
            <div className="seg" role="tablist" aria-label="Email auth mode" style={{ marginTop: 10 }}>
              <button type="button" role="tab" aria-selected={!signup} className={!signup ? 'on' : ''} onClick={() => { setSignup(false); setErr(''); }}>Log in</button>
              <button type="button" role="tab" aria-selected={signup} className={signup ? 'on' : ''} onClick={() => { setSignup(true); setErr(''); }}>Sign up</button>
            </div>
            {signup && (
              <>
                <label htmlFor="fn">Full name</label>
                <div className="field">
                  <input id="fn" autoComplete="name" value={fullName} onChange={(e) => { setFullName(e.target.value); setErr(''); }} placeholder="Your name" />
                </div>
                <label htmlFor="ph">Mobile <span className="fine-d">(optional)</span></label>
                <div className="field">
                  <span className="pre num">+91</span>
                  <input id="ph" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98450 12345" />
                </div>
                <label>I am a</label>
                <div className="chips" role="radiogroup" aria-label="Role">
                  {([['student', 'Student'], ['professional', 'Professional'], ['institution', 'Organisation'], ['organizer', 'Organizer']] as const).map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={role === k} aria-pressed={role === k} className="chip" onClick={() => setRole(k)}>{l}</button>
                  ))}
                </div>
              </>
            )}
            <label htmlFor="em">Email</label>
            <div className="field">
              <input id="em" type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); }} autoFocus />
            </div>
            <label htmlFor="pw">Password</label>
            <div className="field">
              <input id="pw" type={showPw ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'} value={pw} onChange={(e) => { setPw(e.target.value); setErr(''); }} />
              <button type="button" className="linkish suf" onClick={() => setShowPw(!showPw)} aria-pressed={showPw}>{showPw ? 'Hide' : 'Show'}</button>
            </div>
            <p className="err" role="alert">{err}</p>
            <LoadingButton type="submit" loading={busy} loadingLabel={signup ? 'Creating account…' : 'Logging in…'}>
              {signup ? 'Create account' : 'Log in'}
            </LoadingButton>
          </form>
        )}

        {!useEmail && <p className="err" role="alert">{err}</p>}
        <p className="fine-d">
          <Link to="/" className="linkish">Back to the room</Link>
        </p>
      </section>
    </main>
  );
}
