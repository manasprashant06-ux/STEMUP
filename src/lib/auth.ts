import { create } from 'zustand';
import { MOCK, mockApi, mockLogout } from './mock';

/** Same token key as the main StemUp app, so one login works across both. */
const TOKEN_KEY = 'stemup_auth_token';
const API = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';

export interface AuthUser {
  id?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  role?: string;
  organizationName?: string | null;
}
export interface AuthConfig {
  googleEnabled?: boolean;
  googleClientId?: string | null;
  demoGoogleEnabled?: boolean;
  demoMode?: boolean;
}
export class ServerDown extends Error {}
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function read(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
function write(t: string | null) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode: stay logged in for this tab only */
  }
}

export async function api<T>(path: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
  if (MOCK) {
    if (path.startsWith('/auth/me') || path.startsWith('/auth/google') || path.startsWith('/auth/login')) {
      // keep the token key in step with the mock session
    }
    return (await mockApi(path, body, method)) as T;
  }
  const token = read();
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Can't reach the LocalHost server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // The dev proxy answers 500 with no body when the backend isn't running.
    if (!data && res.status >= 500) throw new ServerDown("Can't reach the LocalHost server. Start the backend (npm run dev:server) and try again.");
    throw new ApiError(
      data?.error?.message ?? `Something went wrong (${res.status}).`,
      res.status,
      data?.error?.code ?? 'REQUEST_FAILED'
    );
  }
  return data as T;
}

interface AuthState {
  user: AuthUser | null;
  ready: boolean;
  config: AuthConfig | null;
  serverDown: boolean;
  init: () => Promise<void>;
  google: (credential: string) => Promise<AuthUser>;
  googleDemo: () => Promise<AuthUser>;
  loginEmail: (email: string, password: string) => Promise<AuthUser>;
  registerEmail: (input: { fullName: string; email: string; password: string; phone?: string; role?: string; organizationName?: string }) => Promise<AuthUser>;
  logout: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  ready: false,
  config: null,
  serverDown: false,
  init: async () => {
    api<AuthConfig>('/auth/config')
      .then((config) => set({ config, serverDown: false }))
      .catch((e) => set({ serverDown: e instanceof ServerDown }));
    if (!read()) return set({ ready: true });
    try {
      set({ user: await api<AuthUser>('/auth/me'), ready: true });
    } catch (e) {
      // Keep the token if the server is just down; drop it only when the server rejects it.
      if (!(e instanceof ServerDown)) write(null);
      set({ user: null, ready: true });
    }
  },
  google: async (credential) => {
    const r = await api<{ token: string; user: AuthUser }>('/auth/google', { credential });
    write(r.token);
    set({ user: r.user });
    return r.user;
  },
  googleDemo: async () => {
    const r = await api<{ token: string; user: AuthUser }>('/auth/google', {
      demoProfile: { email: 'demo.user@gmail.com', fullName: 'Demo User' },
    });
    write(r.token);
    set({ user: r.user });
    return r.user;
  },
  loginEmail: async (email, password) => {
    const r = await api<{ token: string; user: AuthUser }>('/auth/login', { email, password });
    write(r.token);
    set({ user: r.user });
    return r.user;
  },
  registerEmail: async (input) => {
    const r = await api<{ token: string; user: AuthUser }>('/auth/register', input);
    write(r.token);
    set({ user: r.user });
    return r.user;
  },
  logout: () => {
    write(null);
    if (MOCK) mockLogout();
    set({ user: null });
  },
}));
