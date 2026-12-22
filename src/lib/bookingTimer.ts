import { create } from 'zustand';
import { api } from './auth';
import type { MockBooking } from './mock';

export interface TimerToast {
  id: string;
  title: string;
  message: string;
  tone: 'info' | 'warn' | 'bad' | 'ok';
}

interface BookingTimerState {
  activeBookings: MockBooking[];
  /** serverNowMs - clientNowMs, updated on every backend sync to prevent clock skew */
  clockOffsetMs: number;
  loading: boolean;
  expanded: boolean;
  toasts: TimerToast[];
  /** Deduplicate client-side toast/browser alerts per `${bookingId}:${stage}` */
  notifiedStages: Record<string, boolean>;
  setExpanded: (v: boolean) => void;
  toggleExpanded: () => void;
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<TimerToast, 'id'>) => void;
  clear: () => void;
  sync: () => Promise<void>;
  checkIn: (bookingId: string) => Promise<MockBooking>;
  checkOut: (bookingId: string) => Promise<MockBooking>;
  extend: (bookingId: string, additionalMinutes: number) => Promise<MockBooking>;
  evaluateThresholds: (nowMs?: number) => void;
}

const ALERT_STORAGE_KEY = 'stemup_timer_alerts_v1';

function loadNotified(): Record<string, boolean> {
  try {
    const raw = sessionStorage.getItem(ALERT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function saveNotified(map: Record<string, boolean>) {
  try {
    sessionStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage errors */
  }
}

function fireBrowserNotification(title: string, body: string) {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, tag: title });
    }
  } catch {
    /* ignore unsupported browser notification APIs */
  }
}

export function formatCountdown(remainingMs: number): string {
  const overdue = remainingMs < 0;
  const totalSec = Math.floor(Math.abs(remainingMs) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const core = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return overdue ? `-${core}` : core;
}

export const useBookingTimer = create<BookingTimerState>((set, get) => ({
  activeBookings: [],
  clockOffsetMs: 0,
  loading: false,
  expanded: false,
  toasts: [],
  notifiedStages: loadNotified(),

  setExpanded: (v) => set({ expanded: v }),
  toggleExpanded: () => set((s) => ({ expanded: !s.expanded })),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...toast, id }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 8000);
  },

  clear: () => set({ activeBookings: [], expanded: false, toasts: [] }),

  sync: async () => {
    try {
      const res = await api<{ serverNow?: string; bookings: MockBooking[] }>('/bookings/active');
      const offset = res.serverNow ? new Date(res.serverNow).getTime() - Date.now() : get().clockOffsetMs;
      const list = res.bookings ?? [];
      set({
        activeBookings: list,
        clockOffsetMs: Number.isFinite(offset) ? offset : 0,
        expanded: list.length === 0 ? false : get().expanded,
      });
      get().evaluateThresholds();
    } catch {
      // Silent fail on background poll (e.g., offline or logged out)
    }
  },

  checkIn: async (bookingId) => {
    set({ loading: true });
    try {
      const updated = await api<MockBooking & { serverNow?: string }>(`/bookings/${bookingId}/check-in`, {});
      const offset = updated.serverNow ? new Date(updated.serverNow).getTime() - Date.now() : get().clockOffsetMs;
      set((s) => ({
        loading: false,
        clockOffsetMs: Number.isFinite(offset) ? offset : s.clockOffsetMs,
        activeBookings: [updated, ...s.activeBookings.filter((b) => b.id !== updated.id)].sort((a, b) =>
          a.end_at.localeCompare(b.end_at),
        ),
      }));
      get().pushToast({
        title: `Checked in · ${updated.booking_code}`,
        message: 'Timer started. Counting down to your scheduled end time.',
        tone: 'ok',
      });
      return updated;
    } catch (e) {
      set({ loading: false });
      throw e;
    }
  },

  checkOut: async (bookingId) => {
    set({ loading: true });
    try {
      const updated = await api<MockBooking & { serverNow?: string }>(`/bookings/${bookingId}/check-out`, {});
      set((s) => {
        const remaining = s.activeBookings.filter((b) => b.id !== bookingId);
        return {
          loading: false,
          activeBookings: remaining,
          expanded: remaining.length === 0 ? false : s.expanded,
        };
      });
      get().pushToast({
        title: `Checked out · ${updated.booking_code}`,
        message:
          updated.actual_usage_minutes != null
            ? `Session completed (${updated.actual_usage_minutes} min recorded).`
            : 'Session completed.',
        tone: 'ok',
      });
      return updated;
    } catch (e) {
      set({ loading: false });
      throw e;
    }
  },

  extend: async (bookingId, additionalMinutes) => {
    set({ loading: true });
    try {
      const updated = await api<MockBooking & { serverNow?: string; addedMinutes?: number }>(
        `/bookings/${bookingId}/extend`,
        { additionalMinutes },
      );
      const offset = updated.serverNow ? new Date(updated.serverNow).getTime() - Date.now() : get().clockOffsetMs;
      // Clear local alert dedupe keys for this booking so updated schedule notifies accurately
      const nextNotified = { ...get().notifiedStages };
      for (const k of Object.keys(nextNotified)) {
        if (k.startsWith(`${bookingId}:`)) delete nextNotified[k];
      }
      saveNotified(nextNotified);
      set((s) => ({
        loading: false,
        clockOffsetMs: Number.isFinite(offset) ? offset : s.clockOffsetMs,
        notifiedStages: nextNotified,
        activeBookings: s.activeBookings
          .map((b) => (b.id === updated.id ? updated : b))
          .sort((a, b) => a.end_at.localeCompare(b.end_at)),
      }));
      get().pushToast({
        title: `Extended · ${updated.booking_code}`,
        message: `Added ${updated.addedMinutes ?? additionalMinutes} min. Timer and reminders updated.`,
        tone: 'info',
      });
      return updated;
    } catch (e) {
      set({ loading: false });
      throw e;
    }
  },

  evaluateThresholds: (nowInput) => {
    const state = get();
    if (state.activeBookings.length === 0) return;
    const nowMs = (nowInput ?? Date.now()) + state.clockOffsetMs;
    let changed = false;
    const nextNotified = { ...state.notifiedStages };

    for (const b of state.activeBookings) {
      const endMs = new Date(b.end_at).getTime();
      const remMin = (endMs - nowMs) / 60_000;
      const extSuffix = `ext${b.extended_count ?? 0}`;

      const k10 = `${b.id}:10:${extSuffix}`;
      const k5 = `${b.id}:5:${extSuffix}`;
      const k0 = `${b.id}:0:${extSuffix}`;

      if (remMin <= 0 && !nextNotified[k0]) {
        nextNotified[k0] = true;
        changed = true;
        const msg = 'Your booking time has ended. Please check out.';
        state.pushToast({ title: `Booking Ended · ${b.booking_code}`, message: msg, tone: 'bad' });
        fireBrowserNotification(`Booking Ended · ${b.booking_code}`, msg);
      } else if (remMin > 0 && remMin <= 5 && !nextNotified[k5]) {
        nextNotified[k5] = true;
        changed = true;
        const msg = 'Your booking ends in 5 minutes.';
        state.pushToast({ title: `5 Minutes Left · ${b.booking_code}`, message: msg, tone: 'warn' });
        fireBrowserNotification(`5 Minutes Left · ${b.booking_code}`, msg);
      } else if (remMin > 5 && remMin <= 10 && !nextNotified[k10]) {
        nextNotified[k10] = true;
        changed = true;
        const msg = 'Your booking ends in 10 minutes.';
        state.pushToast({ title: `10 Minutes Left · ${b.booking_code}`, message: msg, tone: 'info' });
        fireBrowserNotification(`10 Minutes Left · ${b.booking_code}`, msg);
      }
    }

    if (changed) {
      saveNotified(nextNotified);
      set({ notifiedStages: nextNotified });
    }
  },
}));
