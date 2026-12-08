import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Calendar, CheckCircle2, Sparkles, Ticket, Users, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatIstDateTime, getNextSaturdayDateStr, istInputToIso } from '../lib/api';
import { PublishedEvent } from '../types';

const EVENT_CATEGORIES = [
  'Technology Talk',
  'Workshop',
  'Seminar',
  'Guest Lecture',
  'Career Guidance Session',
  'Startup & Entrepreneurship',
  'Networking Event',
  'Community Meetup',
];

export function EventsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<'discover' | 'host'>(searchParams.get('tab') === 'host' ? 'host' : 'discover');
  const [events, setEvents] = useState<PublishedEvent[]>([]);
  const [rsvpEvent, setRsvpEvent] = useState<PublishedEvent | null>(null);
  const [rsvpForm, setRsvpForm] = useState({ name: '', email: '', phone: '' });
  const [ticketResult, setTicketResult] = useState<{ ticketCode: string; eventName: string } | null>(null);

  // Host form state
  const [satDate, setSatDate] = useState(() => getNextSaturdayDateStr());
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('14:00');
  const [eventName, setEventName] = useState('');
  const [category, setCategory] = useState(EVENT_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [organizerName, setOrganizerName] = useState('Jayanagar Founders Forum');
  const [organizerPhone, setOrganizerPhone] = useState('+919845044444');
  const [organizerEmail, setOrganizerEmail] = useState('events@blrcircle.org');
  const [expectedAudience, setExpectedAudience] = useState(40);
  const [seatingRequirements, setSeatingRequirements] = useState('48-seat seminar rows');
  const [technicalRequirements, setTechnicalRequirements] = useState('4K screen, HDMI, 2 wireless mics, Wi-Fi');
  const [foodRequirements, setFoodRequirements] = useState('Maddur Vada & Filter Coffee break');
  const [hostMsg, setHostMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = () => {
    apiFetch<{ events: PublishedEvent[] }>('/events')
      .then((res) => setEvents(res.events))
      .catch(console.error);
  };

  useEffect(() => {
    loadEvents();
  }, []);

  const handleRsvp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rsvpEvent) return;
    setError(null);
    try {
      const res = await apiFetch<{ ticketCode: string; eventName: string }>(
        `/events/${rsvpEvent.booking_id}/register`,
        {
          method: 'POST',
          body: JSON.stringify({
            attendeeName: rsvpForm.name,
            attendeeEmail: rsvpForm.email,
            attendeePhone: rsvpForm.phone,
          }),
        }
      );
      setTicketResult(res);
      setRsvpEvent(null);
      loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    }
  };

  const handleHostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setHostMsg(null);
    try {
      if (!user) {
        setError('Please sign in (or create an organizer account) to request the room for an event.');
        navigate('/profile');
        return;
      }
      const created = await apiFetch<{ booking_code: string }>('/events/requests', {
        method: 'POST',
        body: JSON.stringify({
          eventName,
          category,
          description,
          organizerName,
          organizerPhone,
          organizerEmail,
          expectedAudience,
          startAt: istInputToIso(satDate, startTime),
          endAt: istInputToIso(satDate, endTime),
          seatingRequirements,
          technicalRequirements,
          foodRequirements,
        }),
      });
      setHostMsg(
        `Event rental request ${created.booking_code} submitted! Admin will review room availability & deposit pricing.`
      );
      setEventName('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit event request');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-widest text-wood-400">
            Saturday & Sunday · 48-Seat Event Venue
          </span>
          <h1 className="mt-1 font-display text-3xl font-bold text-stone-100">Weekend Events & Community</h1>
          <p className="mt-1 text-sm text-stone-400">
            Discover tech talks and workshops at LocalHost Jayanagar, or request the 48-seat room for your own weekend event.
          </p>
        </div>

        <div className="flex rounded-xl border border-white/10 bg-[#171819] p-1">
          <button
            onClick={() => setTab('discover')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
              tab === 'discover' ? 'bg-amber-500 text-charcoal-950' : 'text-stone-300'
            }`}
          >
            Upcoming Events ({events.length})
          </button>
          <button
            onClick={() => setTab('host')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
              tab === 'host' ? 'bg-amber-500 text-charcoal-950' : 'text-stone-300'
            }`}
          >
            Host a Weekend Event
          </button>
        </div>
      </div>

      {ticketResult && (
        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-sm text-emerald-200">
          <Ticket className="h-6 w-6 text-emerald-400 shrink-0" />
          <div>
            <strong>Registration Confirmed for {ticketResult.eventName}!</strong> Your attendee pass code is{' '}
            <span className="font-mono text-amber-300">{ticketResult.ticketCode}</span>.
          </div>
        </div>
      )}

      {tab === 'discover' ? (
        <div className="grid gap-6 md:grid-cols-2">
          {events.map((ev) => {
            const spotsLeft = Math.max(0, ev.public_capacity - ev.registered_count);
            return (
              <div key={ev.booking_id} className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 font-medium text-stone-200">
                      {ev.category}
                    </span>
                    <span className="font-mono text-emerald-300">{spotsLeft} / {ev.public_capacity} spots left</span>
                  </div>
                  <h2 className="mt-3 font-display text-xl font-semibold text-stone-50">{ev.event_name}</h2>
                  <p className="mt-2 text-sm text-stone-400 leading-relaxed">{ev.description}</p>

                  <div className="mt-4 space-y-1.5 rounded-xl bg-[#101112] p-3.5 text-xs text-stone-300">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 text-amber-400" />
                      <span>{formatIstDateTime(ev.start_at)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Users className="h-3.5 w-3.5 text-sky-400" />
                      <span>Hosted by {ev.organizer_name}</span>
                    </div>
                    {ev.food_requirements && (
                      <div className="text-stone-400">Refreshments: {ev.food_requirements}</div>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4">
                  <div className="font-display text-lg font-semibold text-stone-50">
                    {ev.ticket_price_inr === 0 ? 'Free Entry' : `₹${ev.ticket_price_inr}`}
                  </div>
                  <button
                    disabled={spotsLeft === 0}
                    onClick={() => {
                      setRsvpEvent(ev);
                      setRsvpForm({
                        name: user?.fullName ?? '',
                        email: user?.email ?? '',
                        phone: user?.phone ?? '',
                      });
                    }}
                    className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-charcoal-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {spotsLeft === 0 ? 'Sold Out' : 'Register Seat'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <form onSubmit={handleHostSubmit} className="mx-auto max-w-3xl rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 space-y-5">
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <Sparkles className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-xl font-bold text-stone-100">Request Weekend Room Rental (48 Seats)</h2>
          </div>

          {hostMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>{hostMsg}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs text-stone-400">Event Name</label>
              <input
                required
                placeholder="e.g. Bengaluru TypeScript & AI Systems Day"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs text-stone-400">Event Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              >
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs text-stone-400">Event Description</label>
            <textarea
              required
              rows={3}
              placeholder="Share agenda, speakers, and learning outcomes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="text-xs text-stone-400">Weekend Date (Sat/Sun)</label>
              <input
                type="date"
                value={satDate}
                onChange={(e) => setSatDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs text-stone-400">Start Time</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs text-stone-400">End Time</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="text-xs text-stone-400">Organizer Name</label>
              <input
                required
                value={organizerName}
                onChange={(e) => setOrganizerName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs text-stone-400">Phone</label>
              <input
                required
                value={organizerPhone}
                onChange={(e) => setOrganizerPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs text-stone-400">Expected Audience (max 48)</label>
              <input
                type="number"
                min={1}
                max={48}
                value={expectedAudience}
                onChange={(e) => setExpectedAudience(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs text-stone-400">Technical Requirements</label>
              <input
                value={technicalRequirements}
                onChange={(e) => setTechnicalRequirements(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
            <div>
              <label className="text-xs text-stone-400">Veg Lunch / Hi-Tea Requirements</label>
              <input
                value={foodRequirements}
                onChange={(e) => setFoodRequirements(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-amber-500 py-3.5 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 transition"
          >
            Submit Weekend Event Request
          </button>
        </form>
      )}

      {rsvpEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form onSubmit={handleRsvp} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#1E2022] p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-stone-100">Register: {rsvpEvent.event_name}</h3>
            <input
              required
              placeholder="Full Name"
              value={rsvpForm.name}
              onChange={(e) => setRsvpForm({ ...rsvpForm, name: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
            <input
              required
              type="email"
              placeholder="Email"
              value={rsvpForm.email}
              onChange={(e) => setRsvpForm({ ...rsvpForm, email: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
            <input
              required
              placeholder="Mobile Number"
              value={rsvpForm.phone}
              onChange={(e) => setRsvpForm({ ...rsvpForm, phone: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#101112] px-3 py-2 text-sm text-stone-100"
            />
            {error && <p className="text-xs text-rose-300">{error}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRsvpEvent(null)}
                className="flex-1 rounded-xl border border-white/15 py-2.5 text-xs font-semibold text-stone-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-xl bg-amber-500 py-2.5 text-xs font-semibold text-charcoal-950"
              >
                Confirm Pass
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
