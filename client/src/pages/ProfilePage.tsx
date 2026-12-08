import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  LogOut,
  Mail,
  PhoneCall,
  Save,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { DemoRole, PublicRole, useAuth } from '../context/AuthContext';
import { apiFetch, formatIstDateTime } from '../lib/api';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: {
            client_id: string;
            callback: (resp: { credential: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function ProfilePage() {
  const navigate = useNavigate();
  const {
    user,
    loading: authLoading,
    authConfig,
    loginWithEmail,
    registerWithEmail,
    requestOtp,
    verifyOtp,
    loginWithGoogle,
    linkPhoneWithOtp,
    updateProfile,
    quickDemoLogin,
    logout,
  } = useAuth();

  // Send an administrator to the dashboard right after signing in on this page
  // (not when an already signed-in admin opens their profile).
  const wasSignedOut = useRef(false);
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      wasSignedOut.current = true;
    } else if (user.role === 'admin' && wasSignedOut.current) {
      wasSignedOut.current = false;
      navigate('/admin');
    }
  }, [authLoading, user, navigate]);

  const [authTab, setAuthTab] = useState<'otp' | 'email' | 'register'>('otp');

  // Phone OTP Signup / Sign-in state
  const [phone, setPhone] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpIsNewUser, setOtpIsNewUser] = useState(false);
  const [otp, setOtp] = useState('');
  const [demoOtpHint, setDemoOtpHint] = useState<string | null>(null);
  const [otpFullName, setOtpFullName] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpRole, setOtpRole] = useState<PublicRole>('student');
  const [otpOrgName, setOtpOrgName] = useState('');

  // Google Sign-In state
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const [showDevGoogle, setShowDevGoogle] = useState(false);
  const [googleRole, setGoogleRole] = useState<PublicRole>('student');
  const [devGoogleName, setDevGoogleName] = useState('');
  const [devGoogleEmail, setDevGoogleEmail] = useState('');

  // Email login/register state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<PublicRole>('student');
  const [orgName, setOrgName] = useState('');

  // Logged-in profile edit & phone link state
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editOrg, setEditOrg] = useState('');
  const [editRole, setEditRole] = useState<PublicRole>('student');
  const [profileSaved, setProfileSaved] = useState<string | null>(null);

  const [linkPhone, setLinkPhone] = useState('');
  const [linkOtpSent, setLinkOtpSent] = useState(false);
  const [linkOtp, setLinkOtp] = useState('');
  const [linkOtpHint, setLinkOtpHint] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setEditName(user.fullName);
      setEditEmail(user.email ?? '');
      setEditOrg(user.organizationName ?? '');
      if (user.role !== 'admin') {
        setEditRole(user.role);
      }
      apiFetch<{ notifications: NotificationRow[] }>('/notifications')
        .then((res) => setNotifications(res.notifications))
        .catch(console.error);
    }
  }, [user]);

  // Initialize official Google Identity Services button if GOOGLE_CLIENT_ID is configured
  useEffect(() => {
    if (user || !authConfig?.googleEnabled || !authConfig.googleClientId) return;
    let cancelled = false;

    const tryInitGoogle = () => {
      if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) return false;
      window.google.accounts.id.initialize({
        client_id: authConfig.googleClientId!,
        callback: async (response) => {
          setError(null);
          setBusy(true);
          try {
            await loginWithGoogle({ credential: response.credential, role: googleRole });
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google Sign-In failed');
          } finally {
            setBusy(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 360,
        text: 'continue_with',
        shape: 'pill',
      });
      return true;
    };

    if (!tryInitGoogle()) {
      const timer = setInterval(() => {
        if (tryInitGoogle()) clearInterval(timer);
      }, 300);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }
    return () => {
      cancelled = true;
    };
  }, [user, authConfig, googleRole, loginWithGoogle]);

  const handleOtpRequest = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await requestOtp(phone, 'auth');
      setNormalizedPhone(res.normalizedPhone);
      setOtpIsNewUser(res.isNewUser);
      setDemoOtpHint(res.demoOtp ?? null);
      if (res.demoOtp) setOtp(res.demoOtp);
      setOtpSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleOtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSent) {
      await handleOtpRequest();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await verifyOtp({
        phone: normalizedPhone || phone,
        otp,
        ...(otpIsNewUser
          ? {
              fullName: otpFullName,
              email: otpEmail || undefined,
              role: otpRole,
              organizationName: otpOrgName || undefined,
            }
          : {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDevGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await loginWithGoogle({
        demoProfile: { email: devGoogleEmail, fullName: devGoogleName },
        role: googleRole,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google signup failed');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDevGoogle = async (name: string, gmail: string, presetRole: PublicRole) => {
    setError(null);
    setBusy(true);
    try {
      await loginWithGoogle({
        demoProfile: { email: gmail, fullName: name },
        role: presetRole,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await registerWithEmail({ fullName, email, phone, password, role, organizationName: orgName });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setProfileSaved(null);
    setBusy(true);
    try {
      await updateProfile({
        fullName: editName,
        email: editEmail || undefined,
        organizationName: editOrg,
        ...(user?.role !== 'admin' ? { role: editRole } : {}),
      });
      setProfileSaved('Profile details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkPhoneRequest = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await requestOtp(linkPhone, 'phone_link');
      setLinkPhone(res.normalizedPhone);
      setLinkOtpHint(res.demoOtp ?? null);
      if (res.demoOtp) setLinkOtp(res.demoOtp);
      setLinkOtpSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send verification OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkPhoneVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkOtpSent) {
      await handleLinkPhoneRequest();
      return;
    }
    setError(null);
    setProfileSaved(null);
    setBusy(true);
    try {
      await linkPhoneWithOtp(linkPhone, linkOtp);
      setLinkOtpSent(false);
      setProfileSaved('Mobile number verified and linked to your account.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Phone linking failed');
    } finally {
      setBusy(false);
    }
  };

  if (user) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6">
          <div className="flex items-center gap-4">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName}
                className="h-14 w-14 rounded-2xl border border-white/15 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl wood-gradient font-display text-2xl font-bold text-charcoal-950">
                {user.fullName.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="font-display text-2xl font-bold text-stone-100">{user.fullName}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-400">
                <span>{user.email ?? user.phone}</span>
                <span className="rounded bg-amber-500/15 px-2 py-0.5 font-semibold uppercase text-amber-300">
                  {user.role}
                </span>
                {user.authProvider && (
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] capitalize text-stone-300">
                    via {user.authProvider}
                  </span>
                )}
                {user.phoneVerified && (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Phone Verified
                  </span>
                )}
                {user.emailVerified && (
                  <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-300">
                    <CheckCircle2 className="h-3 w-3" /> Email Verified
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={logout}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-stone-200 hover:bg-white/10"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
        )}
        {profileSaved && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            {profileSaved}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Edit profile details */}
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-7 rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-stone-100">Account Profile</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs text-stone-400">Full Name</label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                />
              </div>
              <div>
                <label className="text-xs text-stone-400">Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="Add email address"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                />
              </div>
              {user.role !== 'admin' && (
                <div>
                  <label className="text-xs text-stone-400">Account Type</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as PublicRole)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                  >
                    <option value="student">College Student</option>
                    <option value="professional">Young Professional</option>
                    <option value="institution">Tutor / Educational Institution</option>
                    <option value="organizer">Weekend Event Organizer</option>
                  </select>
                </div>
              )}
              <div>
                <label className="text-xs text-stone-400">College / Organization</label>
                <input
                  value={editOrg}
                  onChange={(e) => setEditOrg(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-charcoal-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <Save className="h-4 w-4" /> Save Profile Changes
            </button>
          </form>

          {/* Link / Verify Mobile Number */}
          <div className="lg:col-span-5 rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 space-y-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-stone-100">
              <PhoneCall className="h-5 w-5 text-wood-400" />
              Mobile Number Verification
            </h2>
            {user.phone && user.phoneVerified ? (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs space-y-1">
                <div className="font-semibold text-emerald-300">Verified Mobile Linked</div>
                <div className="font-mono text-sm text-stone-100">{user.phone}</div>
                <p className="text-stone-400 pt-1">
                  Booking confirmations and gate passes (`PASS-SU-...`) are linked to this mobile number.
                </p>
              </div>
            ) : (
              <form onSubmit={handleLinkPhoneVerify} className="space-y-3">
                <p className="text-xs text-stone-400">
                  Link & verify a mobile number for quick OTP sign-in and booking alerts.
                </p>
                <input
                  value={linkPhone}
                  onChange={(e) => setLinkPhone(e.target.value)}
                  placeholder="+91 98450 00000"
                  className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                />
                {!linkOtpSent ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleLinkPhoneRequest}
                    className="w-full rounded-xl border border-amber-400/40 bg-amber-500/15 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Send Verification OTP
                  </button>
                ) : (
                  <>
                    <input
                      value={linkOtp}
                      onChange={(e) => setLinkOtp(e.target.value)}
                      placeholder={linkOtpHint ? `OTP (Demo: ${linkOtpHint})` : '6-digit OTP'}
                      className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 font-mono text-sm text-stone-100"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-semibold text-charcoal-950"
                    >
                      Verify & Link Mobile
                    </button>
                  </>
                )}
              </form>
            )}
          </div>
        </div>

        <div className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-stone-100 mb-4">
            <Bell className="h-5 w-5 text-amber-400" />
            Notifications & Booking Updates
          </h2>
          {notifications.length === 0 ? (
            <p className="text-sm text-stone-400">No notifications yet.</p>
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => (
                <div key={n.id} className="rounded-xl border border-white/10 bg-[#101112] p-4">
                  <div className="flex justify-between text-xs text-stone-400">
                    <span className="font-semibold text-stone-200">{n.title}</span>
                    <span>{formatIstDateTime(n.created_at)}</span>
                  </div>
                  <p className="mt-1 text-xs text-stone-400">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 grid gap-8 lg:grid-cols-12">
      <div className="lg:col-span-7 rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 space-y-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-stone-100">Sign Up or Sign In to LocalHost</h1>
          <p className="mt-1 text-xs text-stone-400">
            Continue instantly with Google or your mobile number to book seats, institutional blocks, or weekend events.
          </p>
        </div>

        {/* Google Sign-Up / Sign-In Section */}
        <div className="rounded-2xl border border-white/10 bg-[#131415] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-stone-200">Quick Sign-Up with Google</span>
            <select
              value={googleRole}
              onChange={(e) => setGoogleRole(e.target.value as PublicRole)}
              aria-label="Account role for new Google signup"
              className="rounded-lg border border-white/10 bg-[#1E2022] px-2.5 py-1 text-[11px] text-stone-200"
            >
              <option value="student">Role: Student</option>
              <option value="professional">Role: Professional</option>
              <option value="institution">Role: Institution / Tutor</option>
              <option value="organizer">Role: Event Organizer</option>
            </select>
          </div>

          {authConfig?.googleEnabled && authConfig.googleClientId ? (
            <div ref={googleBtnRef} className="min-h-[42px] flex items-center justify-center" />
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowDevGoogle((v) => !v)}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white px-4 py-2.5 text-sm font-semibold text-stone-900 hover:bg-stone-100 transition disabled:opacity-60"
              >
                <GoogleIcon />
                Continue with Google
              </button>

              {showDevGoogle && (
                <div className="rounded-xl border border-wood-500/30 bg-[#1E2022] p-3.5 space-y-3">
                  <div className="flex items-center justify-between text-[11px] text-wood-300">
                    <span>Google OAuth Dev Simulator</span>
                    <span className="text-stone-400">Set GOOGLE_CLIENT_ID for live Google popup</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleQuickDevGoogle('Aarav Sharma', 'aarav.sharma@gmail.com', googleRole)}
                      className="rounded-lg border border-white/10 bg-[#101112] px-3 py-2 text-left text-xs text-stone-200 hover:border-amber-400/50"
                    >
                      <div className="font-semibold">Aarav Sharma</div>
                      <div className="text-[11px] text-stone-400">aarav.sharma@gmail.com</div>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleQuickDevGoogle('Meera Nair', 'meera.nair@gmail.com', googleRole)}
                      className="rounded-lg border border-white/10 bg-[#101112] px-3 py-2 text-left text-xs text-stone-200 hover:border-amber-400/50"
                    >
                      <div className="font-semibold">Meera Nair</div>
                      <div className="text-[11px] text-stone-400">meera.nair@gmail.com</div>
                    </button>
                  </div>
                  <form onSubmit={handleDevGoogleSubmit} className="grid gap-2 sm:grid-cols-2">
                    <input
                      required
                      placeholder="Your Full Name"
                      value={devGoogleName}
                      onChange={(e) => setDevGoogleName(e.target.value)}
                      className="rounded-lg border border-white/10 bg-[#101112] px-3 py-2 text-xs text-stone-100"
                    />
                    <input
                      required
                      type="email"
                      placeholder="yourname@gmail.com"
                      value={devGoogleEmail}
                      onChange={(e) => setDevGoogleEmail(e.target.value)}
                      className="rounded-lg border border-white/10 bg-[#101112] px-3 py-2 text-xs text-stone-100"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="sm:col-span-2 rounded-lg bg-amber-500 py-2 text-xs font-semibold text-charcoal-950 hover:bg-amber-400"
                    >
                      Sign Up / Sign In as Google User
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-stone-500">
          <div className="h-px flex-1 bg-white/10" />
          <span>or continue with Phone / Email</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <div className="flex gap-2 rounded-xl bg-[#101112] p-1">
          {[
            { id: 'otp', label: 'Phone Number + OTP', icon: Smartphone },
            { id: 'email', label: 'Email Sign In', icon: Mail },
            { id: 'register', label: 'Email Sign Up', icon: UserCheck },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setError(null);
                setAuthTab(id as 'otp' | 'email' | 'register');
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                authTab === id ? 'bg-amber-500 text-charcoal-950' : 'text-stone-300 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
        )}

        {authTab === 'otp' && (
          <form onSubmit={handleOtpVerify} className="space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs text-stone-400">Mobile Number (10-digit or +91...)</label>
                {otpSent && (
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtp('');
                      setError(null);
                    }}
                    className="text-[11px] text-amber-300 hover:underline"
                  >
                    Change number
                  </button>
                )}
              </div>
              <input
                required
                disabled={otpSent}
                placeholder="e.g. 9845011111 or +919845055555"
                value={otpSent ? normalizedPhone : phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2.5 text-sm text-stone-100 disabled:opacity-70"
              />
            </div>

            {!otpSent ? (
              <button
                type="button"
                disabled={busy || !phone.trim()}
                onClick={handleOtpRequest}
                className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 disabled:opacity-60"
              >
                {busy ? 'Sending OTP...' : 'Send 6-Digit OTP'}
              </button>
            ) : (
              <div className="space-y-3">
                {otpIsNewUser ? (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-3">
                    <div className="text-xs font-semibold text-amber-300">
                      New mobile number — complete your LocalHost sign-up
                    </div>
                    <input
                      required
                      placeholder="Full Name *"
                      value={otpFullName}
                      onChange={(e) => setOtpFullName(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                    />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <select
                        value={otpRole}
                        onChange={(e) => setOtpRole(e.target.value as PublicRole)}
                        className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                      >
                        <option value="student">College Student</option>
                        <option value="professional">Young Professional</option>
                        <option value="institution">Tutor / Institution</option>
                        <option value="organizer">Event Organizer</option>
                      </select>
                      <input
                        placeholder="College / Organization (Optional)"
                        value={otpOrgName}
                        onChange={(e) => setOtpOrgName(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                      />
                    </div>
                    <input
                      type="email"
                      placeholder="Email for invoices (Optional)"
                      value={otpEmail}
                      onChange={(e) => setOtpEmail(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-300">
                    Existing account found for {normalizedPhone}. Enter your OTP to sign in.
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-stone-400">
                      6-Digit OTP {demoOtpHint ? `(Demo OTP: ${demoOtpHint})` : ''}
                    </label>
                    <button
                      type="button"
                      onClick={handleOtpRequest}
                      className="text-[11px] text-wood-300 hover:underline"
                    >
                      Resend OTP
                    </button>
                  </div>
                  <input
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2.5 font-mono text-sm tracking-widest text-stone-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  {otpIsNewUser ? 'Verify OTP & Create Account' : 'Verify OTP & Sign In'}
                </button>
              </div>
            )}
          </form>
        )}

        {authTab === 'email' && (
          <form onSubmit={handleEmailLogin} className="space-y-4">
            <input
              required
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2.5 text-sm text-stone-100"
            />
            <input
              required
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2.5 text-sm text-stone-100"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400"
            >
              Sign In
            </button>
          </form>
        )}

        {authTab === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3">
            <input
              required
              placeholder="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
            <input
              required
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
            <input
              placeholder="Mobile Number (e.g. 9845011111)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as PublicRole)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            >
              <option value="student">College Student</option>
              <option value="professional">Young Professional</option>
              <option value="institution">Tutor / Educational Institution</option>
              <option value="organizer">Weekend Event Organizer</option>
            </select>
            <input
              placeholder="College / Institution / Organization (Optional)"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
            <input
              required
              type="password"
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-amber-500 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400"
            >
              Create LocalHost Account
            </button>
          </form>
        )}
      </div>

      {authConfig?.demoMode && (
      <div className="lg:col-span-5 rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 space-y-3 h-fit">
        <div className="flex items-center gap-2 font-display text-lg font-bold text-stone-100">
          <ShieldCheck className="h-5 w-5 text-wood-400" />
          Instant Role Demo Access
        </div>
        <p className="text-xs text-stone-400">
          Demo mode is on for this server. Explore LocalHost as a sample Student, Professional, Institution Coordinator or Event Organizer:
        </p>
        <div className="space-y-2 pt-2">
          {[
            { role: 'student', label: 'Ananya Rao · College Student' },
            { role: 'professional', label: 'Rohan Kulkarni · Young Professional' },
            { role: 'institution', label: 'Koders Academy · Institution' },
            { role: 'organizer', label: 'Bengaluru Tech Circle · Organizer' },
          ].map((item) => (
            <button
              key={item.role}
              onClick={() => quickDemoLogin(item.role as DemoRole).catch(() => undefined)}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-4 py-2.5 text-left text-xs font-medium text-stone-200 hover:border-amber-400/50 transition"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      )}
    </div>
  );
}
