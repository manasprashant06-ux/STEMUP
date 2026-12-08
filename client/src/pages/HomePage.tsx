import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Coffee,
  Cpu,
  Eye,
  Flower2,
  GraduationCap,
  Laptop,
  LampCeiling,
  Presentation,
  MapPin,
  Monitor,
  Armchair,
  PlugZap,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  UtensilsCrossed,
  Video,
  Wifi,
  Wind,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatIstDateTime, getNextWeekdayDateStr, istInputToIso } from '../lib/api';
import { foodGroup } from '../lib/services';
import { AvailabilityResponse, FoodItem, PricingRule, PublishedEvent, RoomInfo, ServiceItem } from '../types';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function minPrice(items: Array<{ price_inr: number }>): number | null {
  return items.length > 0 ? Math.min(...items.map((i) => i.price_inr)) : null;
}

export function HomePage() {
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [pricing, setPricing] = useState<PricingRule[]>([]);
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [events, setEvents] = useState<PublishedEvent[]>([]);
  const [food, setFood] = useState<FoodItem[]>([]);
  const [eventServices, setEventServices] = useState<ServiceItem[]>([]);

  useEffect(() => {
    const nextWeekday = getNextWeekdayDateStr();
    Promise.all([
      apiFetch<{ room: RoomInfo; pricingRules: PricingRule[] }>('/room'),
      apiFetch<AvailabilityResponse>(
        `/room/availability?startAt=${encodeURIComponent(istInputToIso(nextWeekday, '10:00'))}&endAt=${encodeURIComponent(istInputToIso(nextWeekday, '13:00'))}`
      ),
      apiFetch<{ events: PublishedEvent[] }>('/events'),
      apiFetch<{ shamianaItems: ServiceItem[]; foodItems: FoodItem[] }>('/services/catalog'),
    ])
      .then(([roomRes, availRes, evRes, svcRes]) => {
        setRoom(roomRes.room);
        setPricing(roomRes.pricingRules);
        setAvailability(availRes);
        setEvents(evRes.events);
        setFood(svcRes.foodItems);
        setEventServices(svcRes.shamianaItems);
      })
      .catch(console.error);
  }, []);

  const priceOf = (durationType: string, fallback: number) =>
    pricing.find((p) => p.duration_type === durationType)?.price_inr ?? fallback;
  const seatHourly = priceOf('1h', 99);
  const seatDayPass = priceOf('full_day', 599);
  const fullRoomHourly = priceOf('full_room_hour', 2900);

  const serviceTiles = [
    {
      icon: LampCeiling,
      title: 'Lighting',
      desc: 'Stage spotlights, warm LED and backdrop lights for talks and photos.',
      from: minPrice(eventServices.filter((s) => s.category === 'lighting')),
      tone: 'text-amber-400',
    },
    {
      icon: Armchair,
      title: 'Special Event Chairs',
      desc: 'Chief guest and podium chairs, plus covers and sashes for audience chairs.',
      from: minPrice(eventServices.filter((s) => s.category === 'seating')),
      tone: 'text-amber-400',
    },
    {
      icon: Flower2,
      title: 'Flowers',
      desc: 'Podium and stage arrangements, entrance garlands, and welcome bouquets.',
      from: minPrice(eventServices.filter((s) => s.category === 'decor')),
      tone: 'text-amber-400',
    },
    {
      icon: Presentation,
      title: 'Smart Board',
      desc: 'Rent an interactive smart board for presentations, teaching, and demos.',
      from: minPrice(eventServices.filter((s) => s.category === 'audio_visual')),
      tone: 'text-amber-400',
    },
    {
      icon: UtensilsCrossed,
      title: 'Veg Lunch',
      desc: 'Pure veg, home-style Karnataka lunch: Bisi Bele Bath, Ragi Mudde, Puliyogare.',
      from: minPrice(food.filter((f) => foodGroup(f.category) === 'lunch')),
      tone: 'text-emerald-400',
    },
    {
      icon: Coffee,
      title: 'Hi-Tea',
      desc: 'Masala chai or filter coffee with Maddur vada and snacks, served on time.',
      from: minPrice(food.filter((f) => foodGroup(f.category) === 'hi_tea')),
      tone: 'text-emerald-400',
    },
  ];

  return (
    <div className="space-y-20 pb-20">
      {/* Hero: event booking first */}
      <section className="relative overflow-hidden border-b border-white/10 bg-[#131415]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(200,138,75,0.16),transparent_48%)]" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
          <div className="lg:col-span-6 space-y-6 relative z-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-wood-500/40 bg-wood-500/10 px-3.5 py-1.5 text-xs font-medium text-wood-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Jayanagar 4th Block · 48-Seat Event &amp; Learning Room
            </div>

            <h1 className="font-display text-4xl font-bold tracking-tight text-stone-100 sm:text-5xl lg:text-6xl leading-[1.08]">
              Host Your Next <span className="text-wood-400">Event</span> in the Heart of Jayanagar.
            </h1>

            <p className="text-base text-stone-300 sm:text-lg leading-relaxed max-w-xl">
              Workshops, seminars, trainings, tech talks, and meetups for up to 48 people. A ready room with a display,
              A/C, Wi-Fi, and power at every seat. Add lighting, special chairs, flowers, a smart board, a veg lunch, and hi-tea, and
              we set it all up for you.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/book-room"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3.5 text-sm font-semibold text-charcoal-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400 transition"
              >
                <Users className="h-4 w-4" />
                Book the Room for Your Event
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/events?tab=host"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#1E2022] px-5 py-3.5 text-sm font-semibold text-stone-100 hover:border-wood-400/60 transition"
              >
                <Sparkles className="h-4 w-4 text-wood-400" />
                Host a Weekend Event
              </Link>
            </div>

            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-400">
              <span>
                Just need a desk?{' '}
                <Link to="/book-seat" className="font-semibold text-amber-300 hover:underline">
                  Book a seat from {inr(seatHourly)}/hr →
                </Link>
              </span>
              <Link to="/virtual-tour" className="inline-flex items-center gap-1.5 font-semibold text-stone-300 hover:text-white">
                <Eye className="h-4 w-4 text-amber-400" /> Virtual Tour
              </Link>
            </p>

            {/* Quick facts */}
            <div className="grid grid-cols-3 gap-3 pt-2 max-w-lg">
              <div className="rounded-xl border border-white/10 bg-[#1E2022] p-3">
                <div className="text-xs text-stone-400">Event Capacity</div>
                <div className="font-display text-2xl font-bold text-stone-100">48</div>
                <div className="text-[11px] text-stone-500">Seats, classroom style</div>
              </div>
              <div className="rounded-xl border border-wood-500/25 bg-wood-500/5 p-3">
                <div className="text-xs text-wood-300">Full Room</div>
                <div className="font-display text-2xl font-bold text-wood-300">{inr(fullRoomHourly)}</div>
                <div className="text-[11px] text-stone-400">per hour, weekdays</div>
              </div>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                <div className="text-xs text-emerald-300">Seats Free</div>
                <div className="font-display text-2xl font-bold text-emerald-300">
                  {availability ? availability.availableCount : '—'}
                </div>
                <div className="text-[11px] text-emerald-400/70">Next weekday, 10 AM–1 PM</div>
              </div>
            </div>
          </div>

          {/* Room showcase */}
          <div className="lg:col-span-6 space-y-3 relative z-10">
            <div className="group relative overflow-hidden rounded-2xl border border-white/15 bg-[#1E2022] shadow-2xl">
              <img
                src="/images/room-hero.jpg"
                alt="LocalHost's 48-seat room: wooden desks in rows of three on each side of a centre aisle, ergonomic chairs, air conditioning, and a front display"
                className="w-full h-[300px] sm:h-[360px] object-cover object-center transition duration-500 group-hover:scale-[1.02]"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0C0D]/90 via-[#0B0C0D]/45 to-transparent p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-amber-300">Actual Room Photograph</div>
                    <div className="text-xs text-stone-200">
                      8 rows · 3 seats either side of the aisle · Front display · Central A/C
                    </div>
                  </div>
                  <span className="rounded-full border border-white/15 bg-[#101112]/80 px-2.5 py-1 text-[11px] font-medium text-stone-200 backdrop-blur-sm">
                    1 Room · 48 Seats
                  </span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#1E2022]">
                <img
                  src="/images/room-workstations.svg"
                  alt="Wooden desk with power and Ethernet at every seat"
                  className="h-32 w-full object-cover"
                />
                <div className="px-3 py-2 text-xs text-stone-300">Power &amp; Ethernet at all 48 seats</div>
              </div>
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#1E2022]">
                <img src="/images/karnataka-food.svg" alt="Pure veg lunch and hi-tea for events" className="h-32 w-full object-cover" />
                <div className="px-3 py-2 text-xs text-stone-300">Veg lunch &amp; hi-tea for your guests</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Booking formats: events first, seats second */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-xs font-semibold uppercase tracking-widest text-wood-400">Ways to Book</span>
            <h2 className="mt-1 font-display text-3xl font-bold text-stone-100">Built for Events, Open for Everyday Work</h2>
          </div>
          <span className="text-xs text-stone-400">All prices in INR · Asia/Kolkata (IST)</span>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-amber-500/40 bg-[#1E2022] p-6 flex flex-col justify-between ring-1 ring-amber-500/20">
            <div>
              <div className="flex items-center justify-between">
                <div className="inline-flex rounded-xl bg-amber-500/15 p-2.5 text-amber-300">
                  <Users className="h-5 w-5" />
                </div>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">Most booked</span>
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-stone-100">Events &amp; Full-Room Bookings</h3>
              <p className="mt-2 text-sm text-stone-400">
                Workshops, seminars, trainings, and classes. Take all 48 seats or a block of seats, once or every week,
                with lighting, chairs, flowers, a smart board, lunch, and hi-tea in the same request.
              </p>
              <div className="mt-4 space-y-2 border-t border-white/5 pt-4 text-xs text-stone-300">
                {pricing
                  .filter((p) => p.booking_category === 'institutional')
                  .map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>{p.label}</span>
                      <span className="font-mono font-semibold text-amber-300">{inr(p.price_inr)}</span>
                    </div>
                  ))}
              </div>
            </div>
            <Link
              to="/book-room"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 transition"
            >
              Book the Room <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 flex flex-col justify-between">
            <div>
              <div className="inline-flex rounded-xl bg-wood-500/15 p-2.5 text-wood-300">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-stone-100">Weekend Events &amp; Talks</h3>
              <p className="mt-2 text-sm text-stone-400">
                Sat–Sun exclusive use of the room for tech talks, startup meetups, hackathons, and career seminars, with
                an optional public listing and attendee passes.
              </p>
              <div className="mt-4 space-y-2 border-t border-white/5 pt-4 text-xs text-stone-300">
                {pricing
                  .filter((p) => p.booking_category === 'event')
                  .map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>{p.label}</span>
                      <span className="font-mono font-semibold text-wood-300">{inr(p.price_inr)}</span>
                    </div>
                  ))}
              </div>
            </div>
            <Link
              to="/events?tab=host"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl border border-wood-400/30 bg-wood-500/15 px-4 py-2.5 text-sm font-semibold text-wood-200 hover:bg-wood-500/25 transition"
            >
              Host a Weekend Event <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6 flex flex-col justify-between">
            <div>
              <div className="inline-flex rounded-xl bg-sky-500/15 p-2.5 text-sky-300">
                <Calendar className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-stone-100">Single Seats (Mon–Fri)</h3>
              <p className="mt-2 text-sm text-stone-400">
                For students and working professionals: pick your exact desk for an hour, half a day, or the full day.
                Add a veg lunch or hi-tea if you like.
              </p>
              <div className="mt-4 space-y-2 border-t border-white/5 pt-4 text-xs text-stone-300">
                {pricing
                  .filter((p) => p.booking_category === 'individual')
                  .map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>{p.label}</span>
                      <span className="font-mono font-semibold text-sky-300">{inr(p.price_inr)}</span>
                    </div>
                  ))}
              </div>
            </div>
            <Link
              to="/book-seat"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/30 bg-sky-500/15 px-4 py-2.5 text-sm font-semibold text-sky-200 hover:bg-sky-500/25 transition"
            >
              Pick Your Seat <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Event services */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="rounded-3xl border border-white/10 bg-[#171819] p-6 sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">Event Services</span>
              <h2 className="mt-1 font-display text-3xl font-bold text-stone-100">Everything Your Event Needs, Under One Booking</h2>
              <p className="mt-2 text-sm text-stone-400">
                No running around for vendors. Pick what you need while booking the room, and it is ready before your guests
                arrive.
              </p>
            </div>
            <Link
              to="/services"
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-sm font-semibold text-amber-200 hover:bg-amber-500/20 transition"
            >
              See All Services &amp; Prices <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {serviceTiles.map(({ icon: Icon, title, desc, from, tone }) => (
              <div key={title} className="flex flex-col rounded-2xl border border-white/10 bg-[#1E2022] p-5">
                <Icon className={`h-5 w-5 ${tone}`} />
                <h3 className="mt-3 font-display text-base font-semibold text-stone-100">{title}</h3>
                <p className="mt-1 flex-1 text-xs text-stone-400 leading-relaxed">{desc}</p>
                {from !== null && <div className="mt-3 font-mono text-xs font-semibold text-amber-300">from {inr(from)}</div>}
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-stone-500">All food is 100% vegetarian.</p>
        </div>
      </section>

      {/* Single seats for students & professionals (second priority) */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5 space-y-4">
            <span className="text-xs font-semibold uppercase tracking-widest text-sky-400">For Students &amp; Working Professionals</span>
            <h2 className="font-display text-3xl font-bold text-stone-100">Cafés Aren't Built for Long Hours. This Room Is.</h2>
            <p className="text-sm text-stone-300 leading-relaxed">
              Need a place to sit down and get real work done? Book a desk in our quiet, air-conditioned room for as long as
              you need. It's affordable, comfortable, and made for focus.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { icon: Laptop, title: 'Work on your projects', desc: 'College projects, side projects, or client work' },
                { icon: Video, title: 'Attend online sessions', desc: 'Classes, webinars, and interviews on stable wired internet' },
                { icon: Trophy, title: 'Hackathons & team work', desc: 'Book seats together: each desk seats a team of three' },
                { icon: GraduationCap, title: 'Study for exams', desc: 'A calm desk for GATE, CAT, UPSC, or semester prep' },
              ].map(({ icon: Icon, title, desc }) => (
                <div key={title} className="rounded-xl border border-white/10 bg-[#171819] p-4">
                  <Icon className="h-4 w-4 text-sky-400" />
                  <div className="mt-2 text-sm font-semibold text-stone-100">{title}</div>
                  <div className="mt-0.5 text-xs text-stone-400">{desc}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-4">
                <div className="font-display text-sm font-bold text-rose-200">Working from a café</div>
                <ul className="mt-3 space-y-2 text-xs text-stone-300">
                  {[
                    'Keep ordering to hold your table',
                    'Noise, music, and crowds',
                    'Hunting for a free power socket',
                    'Patchy shared Wi-Fi for calls',
                    'Awkward to stay for 6+ hours',
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2">
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
                <div className="font-display text-sm font-bold text-emerald-200">A desk at LocalHost</div>
                <ul className="mt-3 space-y-2 text-xs text-stone-300">
                  {[
                    `Pay only for your seat: from ${inr(seatHourly)}/hr`,
                    'Quiet, air-conditioned room',
                    'Power and Ethernet at every seat',
                    'Fast Wi-Fi for calls and classes',
                    `Stay all day: ${inr(seatDayPass)} day pass`,
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-4">
              <p className="text-xs text-stone-400">Mon–Fri, 7 AM – 10 PM · Veg lunch &amp; hi-tea available to order</p>
              <Link
                to="/book-seat"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-400/30 bg-sky-500/15 px-4 py-2.5 text-sm font-semibold text-sky-200 hover:bg-sky-500/25 transition"
              >
                Book a Seat <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Facilities & Amenities */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="rounded-3xl border border-white/10 bg-[#171819] p-6 sm:p-10">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold uppercase tracking-widest text-wood-400">Infrastructure</span>
            <h2 className="mt-1 font-display text-3xl font-bold text-stone-100">Ready for Presentations, Built for Focus</h2>
            <p className="mt-2 text-sm text-stone-400">
              {room?.description ?? 'One fully air-conditioned, technology-enabled 48-seat event and learning room.'}
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: Users, title: '48 Seats in 8 Rows', desc: 'Wooden desks with 3 seats on each side of a centre aisle' },
              { icon: Monitor, title: 'Front Presentation Display', desc: 'Large screen at the front with HDMI and wireless cast' },
              { icon: PlugZap, title: 'Laptop Power at Every Seat', desc: 'Dedicated universal AC + USB power outlets' },
              { icon: Cpu, title: 'Wired Ethernet Connectivity', desc: 'Low-latency wired LAN alongside high-speed Wi-Fi' },
              { icon: Wifi, title: 'Dual-ISP Fiber Wi-Fi', desc: 'Reliable bandwidth for workshops and live coding' },
              { icon: Wind, title: 'Fully Air-Conditioned', desc: 'Quiet, comfortable climate control throughout the day' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-[#1E2022] p-5">
                <Icon className="h-5 w-5 text-wood-400" />
                <h3 className="mt-3 font-display text-base font-semibold text-stone-100">{title}</h3>
                <p className="mt-1 text-xs text-stone-400 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Upcoming events */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="rounded-card border border-white/[0.08] bg-[#171819] shadow-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">At LocalHost</span>
              <h2 className="font-display text-2xl font-bold text-stone-100">Upcoming Events</h2>
            </div>
            <div className="flex items-center gap-4">
              <Link to="/events?tab=host" className="text-xs font-semibold text-wood-300 hover:underline">
                Host your own →
              </Link>
              <Link to="/events" className="text-xs font-semibold text-amber-300 hover:underline">
                View all →
              </Link>
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {events.length === 0 ? (
              <p className="text-sm text-stone-400">No upcoming published events yet. Host yours this weekend!</p>
            ) : (
              events.map((ev) => (
                <div key={ev.booking_id} className="rounded-xl border border-white/10 bg-[#131415] p-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-wood-300">
                    <span className="rounded-full bg-wood-500/15 px-2.5 py-0.5 font-medium">{ev.category}</span>
                    <span>{ev.public_capacity - ev.registered_count} spots left</span>
                  </div>
                  <h3 className="mt-2 font-display text-base font-semibold text-stone-100">{ev.event_name}</h3>
                  <p className="mt-1 text-xs text-stone-400 line-clamp-2">{ev.description}</p>
                  <div className="mt-3 flex items-center justify-between text-xs text-stone-400">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-amber-400" />
                      {formatIstDateTime(ev.start_at)}
                    </span>
                    <Link to="/events" className="font-semibold text-amber-300 hover:underline">
                      {ev.ticket_price_inr === 0 ? 'Free RSVP' : `₹${ev.ticket_price_inr} Pass`}
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Location & Single-Room Notice */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid gap-6 rounded-3xl border border-white/10 bg-[#171819] p-6 sm:p-8 lg:grid-cols-12 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-wood-400">
              <MapPin className="h-4 w-4" /> Jayanagar 4th Block, Bengaluru
            </div>
            <h2 className="font-display text-2xl font-bold text-stone-100">2nd Floor, Achyuta Nilaya, 705, 34th Cross Road</h2>
            <p className="text-sm text-stone-300">
              4th Block, Jayanagar, Bengaluru, Karnataka – 560011. Walking distance from Jayanagar Metro Station and major bus corridors.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="https://maps.google.com/?q=705+34th+Cross+Rd+4th+Block+Jayanagar+Bengaluru+560011"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-stone-100 hover:bg-white/15 transition"
              >
                <MapPin className="h-3.5 w-3.5 text-amber-400" />
                Open in Google Maps
              </a>
              <span className="inline-flex items-center gap-1.5 text-xs text-stone-400">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Booking applies strictly to LocalHost’s designated 48-seat room
              </span>
            </div>
          </div>
          <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#101112] p-5 text-xs space-y-2.5 text-stone-300">
            <div className="font-display text-sm font-semibold text-stone-100">Quick Directions &amp; Check-In</div>
            <p>• Enter Achyuta Nilaya (705, 34th Cross Rd) and take the stairs or lift to the 2nd Floor.</p>
            <p>• Show your digital LocalHost Booking Pass (PASS-SU-...) at the room entrance.</p>
            <p>• Event services are set up before your start time; veg lunch and hi-tea are served at your chosen time.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
