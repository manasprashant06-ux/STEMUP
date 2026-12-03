import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../lib/api';
import { AuthConfig, User } from '../types';

export type PublicRole = 'student' | 'professional' | 'institution' | 'organizer';

export interface OtpRequestResult {
  normalizedPhone: string;
  isNewUser: boolean;
  expiresAt: string;
  demoOtp?: string;
  message: string;
}

interface AuthContextValue {
  user: User | null;
  authConfig: AuthConfig | null;
  loading: boolean;
  loginWithEmail: (email: string, password: string) => Promise<User>;
  registerWithEmail: (payload: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    role: PublicRole;
    organizationName?: string;
  }) => Promise<User>;
  requestOtp: (phone: string, purpose?: 'auth' | 'signup' | 'login' | 'phone_link') => Promise<OtpRequestResult>;
  verifyOtp: (payload: {
    phone: string;
    otp: string;
    fullName?: string;
    email?: string;
    role?: PublicRole;
    organizationName?: string;
  }) => Promise<{ user: User; isNewUser: boolean }>;
  loginWithGoogle: (payload: {
    credential?: string;
    demoProfile?: { email: string; fullName: string; avatarUrl?: string };
    role?: PublicRole;
    organizationName?: string;
    phone?: string;
  }) => Promise<{ user: User; isNewUser: boolean }>;
  linkPhoneWithOtp: (phone: string, otp: string) => Promise<User>;
  updateProfile: (payload: {
    fullName?: string;
    email?: string;
    organizationName?: string;
    role?: PublicRole;
  }) => Promise<User>;
  quickDemoLogin: (role: DemoRole) => Promise<User>;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Demo accounts exist only when the server seeds demo data (DEMO_MODE=true). The administrator
// account is intentionally NOT listed: admins always sign in with their own credentials.
export type DemoRole = 'student' | 'professional' | 'institution' | 'organizer';
const DEMO_CREDENTIALS: Record<DemoRole, { email: string; password: string }> = {
  student: { email: 'ananya@student.in', password: 'StemUp@2026' },
  professional: { email: 'rohan@dev.in', password: 'StemUp@2026' },
  institution: { email: 'coordinator@koders.edu', password: 'StemUp@2026' },
  organizer: { email: 'events@blrcircle.org', password: 'StemUp@2026' },
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    if (!getStoredToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<User>('/auth/me');
      setUser(me);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiFetch<AuthConfig>('/auth/config')
      .then(setAuthConfig)
      .catch(() => undefined);
    refreshUser();
  }, []);

  const loginWithEmail = async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const registerWithEmail = async (payload: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    role: PublicRole;
    organizationName?: string;
  }) => {
    const res = await apiFetch<{ token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const requestOtp = async (phone: string, purpose?: 'auth' | 'signup' | 'login' | 'phone_link') => {
    return apiFetch<OtpRequestResult>('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone, purpose }),
    });
  };

  const verifyOtp = async (payload: {
    phone: string;
    otp: string;
    fullName?: string;
    email?: string;
    role?: PublicRole;
    organizationName?: string;
  }) => {
    const res = await apiFetch<{ token: string; user: User; isNewUser: boolean }>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return { user: res.user, isNewUser: res.isNewUser };
  };

  const loginWithGoogle = async (payload: {
    credential?: string;
    demoProfile?: { email: string; fullName: string; avatarUrl?: string };
    role?: PublicRole;
    organizationName?: string;
    phone?: string;
  }) => {
    const res = await apiFetch<{ token: string; user: User; isNewUser: boolean }>('/auth/google', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return { user: res.user, isNewUser: res.isNewUser };
  };

  const linkPhoneWithOtp = async (phone: string, otp: string) => {
    const res = await apiFetch<{ user: User }>('/auth/phone/link', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    });
    setUser(res.user);
    return res.user;
  };

  const updateProfile = async (payload: {
    fullName?: string;
    email?: string;
    organizationName?: string;
    role?: PublicRole;
  }) => {
    const updated = await apiFetch<User>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    setUser(updated);
    return updated;
  };

  const quickDemoLogin = async (role: DemoRole) => {
    if (!authConfig?.demoMode) {
      throw new Error('Demo accounts are not available on this server.');
    }
    const cred = DEMO_CREDENTIALS[role];
    return loginWithEmail(cred.email, cred.password);
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authConfig,
        loading,
        loginWithEmail,
        registerWithEmail,
        requestOtp,
        verifyOtp,
        loginWithGoogle,
        linkPhoneWithOtp,
        updateProfile,
        quickDemoLogin,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
