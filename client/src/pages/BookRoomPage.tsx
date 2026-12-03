import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CalendarCheck, CheckCircle2, AlertTriangle, Users, Repeat } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getNextWeekdayDateStr } from '../lib/api';

const WEEKDAYS = [
  { dow: 1, label: 'Mon' },
  { dow: 2, label: 'Tue' },
  { dow: 3, label: 'Wed' },
  { dow: 4, label: 'Thu' },
  { dow: 5, label: 'Fri' },
];

interface ConflictReport {
  totalOccurrences: number;
  availableOccurrences: number;
  conflictingOccurrences: number;
  occurrences: Array<{
    date: string;
    available: boolean;
    availableSeats: number;
    conflictReason: string | null;
  }>;
}

export function BookRoomPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const defaultStart = getNextWeekdayDateStr();

  const [organizationName, setOrganizationName] = useState('Koders Academy Jayanagar');
  const [title, setTitle] = useState('Full-Stack TypeScript Cohort');
  const [isFullRoom, setIsFullRoom] = useState(false);
  const [seatCount, setSeatCount] = useState(20);
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultStart);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [notes, setNotes] = useState('Need front presentation screen + wired Ethernet for instructor.');
  const [skipConflicts, setSkipConflicts] = useState(false);

  const [report, setReport] = useState<ConflictReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const toggleDay = (dow: number) => {
    setDaysOfWeek((prev) => (prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow].sort()));
  };

  const handleCheckConflicts = async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await apiFetch<ConflictReport>('/institutional/check-conflicts', {
        method: 'POST',
        body: JSON.stringify({
          startDate,
          endDate,
          startTime,
          endTime,
          daysOfWeek: startDate === endDate ? [new Date(`${startDate}T10:00:00+05:30`).getDay()] : daysOfWeek,
          seatCount: isFullRoom ? 48 : seatCount,
          isFullRoom,
        }),
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conflict check failed');
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      if (!user) {
        setError('Please sign in (or create an institution account) to submit a booking request.');
        navigate('/profile');
        return;
      }
      const effectiveDays =
        startDate === endDate ? [new Date(`${startDate}T10:00:00+05:30`).getDay()] : daysOfWeek;

      const res = await apiFetch<{ occurrencesCount: number; estimatedTotalInr: number }>('/institutional/requests', {
        method: 'POST',
        body: JSON.stringify({
          organizationName,
          title,
          startDate,
          endDate,
          startTime,
          endTime,
          daysOfWeek: effectiveDays,
          seatCount: isFullRoom ? 48 : seatCount,
          isFullRoom,
          notes,
          skipConflictingDates: skipConflicts,
        }),
      });
      setSuccessMsg(
        `Submitted ${res.occurrencesCount} session(s) for Admin review & quotation (Estimated ₹${res.estimatedTotalInr}). Check My Bookings for approval status.`
      );
      setReport(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8">
        <span className="text-xs font-semibold uppercase tracking-widest text-sky-400">
          Institutional, Coaching & Full-Room Reservations
        </span>
        <h1 className="mt-1 font-display text-3xl font-bold text-stone-100">
          Book the Room or Bulk Seats
        </h1>
        <p className="mt-1 text-sm text-stone-400">
          Reserve multiple seats or exclusively lock all 48 seats — single sessions or recurring weekly classes (e.g., Mon/Wed/Fri 9–12 for 4 weeks).
        </p>
      </div>

      {successMsg && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-sm text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
          <div>{successMsg}</div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-white/10 bg-[#17191D] p-6 lg:col-span-7">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                <Building2 className="h-3.5 w-3.5 text-sky-400" /> Institution / Tutor Name
              </label>
              <input
                required
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-stone-400">Course / Batch Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          {/* Bulk vs Full Room Toggle */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setIsFullRoom(false)}
              className={`rounded-xl border p-4 text-left transition ${
                !isFullRoom
                  ? 'border-sky-400 bg-sky-500/15 text-sky-100'
                  : 'border-white/10 bg-[#111214] text-stone-300'
              }`}
            >
              <Users className="h-5 w-5 text-sky-400" />
              <div className="mt-2 font-display text-sm font-bold">Bulk Seat Block</div>
              <div className="text-xs text-stone-400">Reserve 2–47 seats; remaining seats stay open</div>
            </button>

            <button
              type="button"
              onClick={() => setIsFullRoom(true)}
              className={`rounded-xl border p-4 text-left transition ${
                isFullRoom
                  ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                  : 'border-white/10 bg-[#111214] text-stone-300'
              }`}
            >
              <Building2 className="h-5 w-5 text-amber-400" />
              <div className="mt-2 font-display text-sm font-bold">Full 48-Seat Room</div>
              <div className="text-xs text-stone-400">Exclusive privacy; blocks all 48 seats</div>
            </button>
          </div>

          {!isFullRoom && (
            <div>
              <label className="text-xs font-medium text-stone-400">
                Required Seats: <strong className="text-sky-300">{seatCount} / 48</strong>
              </label>
              <input
                type="range"
                min={2}
                max={47}
                value={seatCount}
                onChange={(e) => setSeatCount(Number(e.target.value))}
                className="mt-2 w-full accent-sky-400"
              />
            </div>
          )}

          {/* Date Range & Recurrence */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-stone-400">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (e.target.value > endDate) setEndDate(e.target.value);
                }}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-stone-400">End Date (same day for single booking)</label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          {endDate > startDate && (
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                <Repeat className="h-3.5 w-3.5 text-sky-400" /> Recurring Days (Mon–Fri)
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {WEEKDAYS.map((d) => (
                  <button
                    key={d.dow}
                    type="button"
                    onClick={() => toggleDay(d.dow)}
                    className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold ${
                      daysOfWeek.includes(d.dow)
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-white/10 bg-[#111214] text-stone-400'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-stone-400">Start Time (IST)</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-stone-400">End Time (IST)</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-stone-400">Custom Requirements / Pricing Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#111214] px-3 py-2 text-sm text-stone-100"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleCheckConflicts}
              disabled={checking}
              className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-stone-200 hover:bg-white/10"
            >
              {checking ? 'Checking Dates...' : 'Check Per-Date Availability'}
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-sky-500 px-5 py-3 text-sm font-semibold text-charcoal-950 hover:bg-sky-400 transition"
            >
              {submitting ? 'Submitting...' : 'Submit for Admin Quotation & Approval'}
            </button>
          </div>
        </form>

        {/* Per-Date Conflict Checker Panel */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-white/10 bg-[#17191D] p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-stone-100">
              <CalendarCheck className="h-5 w-5 text-sky-400" />
              Recurring Schedule Conflict Preview
            </h2>
            <p className="mt-1 text-xs text-stone-400">
              Every occurrence date is validated against the 48-seat room calendar and admin blackouts before submission.
            </p>

            {!report ? (
              <div className="mt-6 rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-stone-400">
                Click <strong>Check Per-Date Availability</strong> to inspect each date in your schedule.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-emerald-300">{report.availableOccurrences} clear</span>
                  <span className="text-rose-300">{report.conflictingOccurrences} conflict(s)</span>
                </div>

                {report.conflictingOccurrences > 0 && (
                  <label className="flex items-center gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-200">
                    <input
                      type="checkbox"
                      checked={skipConflicts}
                      onChange={(e) => setSkipConflicts(e.target.checked)}
                    />
                    Skip conflicting dates and submit only available sessions
                  </label>
                )}

                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {report.occurrences.map((occ) => (
                    <div
                      key={occ.date}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                        occ.available
                          ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-200'
                          : 'border-rose-500/25 bg-rose-500/5 text-rose-200'
                      }`}
                    >
                      <span className="font-mono">{occ.date}</span>
                      <span>{occ.available ? `${occ.availableSeats} seats open` : occ.conflictReason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
