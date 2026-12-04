import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  MapPin,
  Monitor,
  Package,
  PlugZap,
  ShieldCheck,
  Sparkles,
  Users,
  UtensilsCrossed,
  Wifi,
  Wind,
} from 'lucide-react';
import { apiFetch, formatIstDateTime, getNextWeekdayDateStr, istInputToIso } from '../lib/api';
import { AvailabilityResponse, FoodItem, PricingRule, PublishedEvent, RoomInfo, ServiceItem } from '../types';

export function HomePage() {
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [pricing, setPricing] = useState<PricingRule[]>([]);
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [events, setEvents] = useState<PublishedEvent[]>([]);
  const [food, setFood] = useState<FoodItem[]>([]);
  const [shamiana, setShamiana] = useState<ServiceItem[]>([]);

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
        setFood(svcRes.foodItems.slice(0, 2));
        setShamiana(svcRes.shamianaItems.slice(0, 2));
      })
      .catch(console.error);
  }, []);

  return (
    <div className="space-y-20 pb-20">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-white/10 bg-[#131519]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(200,138,75,0.16),transparent_48%)]" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
          <div className="lg:col-span-6 space-y-6 relative z-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-wood-500/40 bg-wood-500/10 px-3.5 py-1.5 text-xs font-medium text-wood-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Jayanagar 4th Block · 1 Dedicated Room · Strictly 48 Seats
            </div>

            <h1 className="font-display text-4xl font-bold tracking-tight text-stone-100 sm:text-5xl lg:text-6xl leading-[1.08]">
              Your Space to <span className="text-wood-400">Learn</span>, Collaborate & Connect.
            </h1>

            <p className="text-base text-stone-300 sm:text-lg leading-relaxed max-w-xl">
              Reserve an individual study seat on weekdays (with optional Karnataka homemade meals), book bulk seats or the full 48-seat room with Shamiana add-ons, or host weekend tech events.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/book-seat"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3.5 text-sm font-semibold text-charcoal-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400 transition"
              >
                <Calendar className="h-4 w-4" />
                Book a Seat (From ₹99/hr)
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/book-room"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#1B1E24] px-5 py-3.5 text-sm font-semibold text-stone-100 hover:border-wood-400/60 transition"
              >
                <Users className="h-4 w-4 text-wood-400" />
                Book the Room
              </Link>
              <Link
                to="/virtual-tour"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#1B1E24] px-4 py-3.5 text-sm font-semibold text-stone-200 hover:border-amber-400/50 transition"
              >
                <Eye className="h-4 w-4 text-amber-400" />
                Virtual Tour
              </Link>
            </div>

            {/* Live capacity snapshot */}
            {availability && (
              <div className="grid grid-cols-3 gap-3 pt-4 max-w-lg">
                <div className="rounded-xl border border-white/10 bg-[#191B20] p-3">
                  <div className="text-xs text-stone-400">Room Capacity</div>
                  <div className="font-display text-2xl font-bold text-stone-100">48</div>
                  <div className="text-[11px] text-stone-500">Single designated space</div>
                </div>
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <div className="text-xs text-emerald-300">Next Slot Free</div>
                  <div className="font-display text-2xl font-bold text-emerald-300">
                    {availability.availableCount}
                  </div>
                  <div className="text-[11px] text-emerald-400/70">10 AM – 1 PM IST</div>
                </div>
                <div className="rounded-xl border border-wood-500/25 bg-wood-500/5 p-3">
                  <div className="text-xs text-wood-300">Day Pass</div>
                  <div className="font-display text-2xl font-bold text-wood-300">₹599</div>
                  <div className="text-[11px] text-stone-400">10 hrs · AC + Wi-Fi</div>
                </div>
              </div>
            )}
          </div>

          {/* Room showcase gallery */}
          <div className="lg:col-span-6 space-y-3 relative z-10">
            <div className="group relative overflow-hidden rounded-2xl border border-white/15 bg-[#1A1C20] shadow-2xl">
              <img
                src="/images/room-hero.jpg"
                alt="Actual photograph of StemUp 48-Seat Learning & Event Space with wooden desks, ergonomic chairs, air conditioning, and front presentation display"
                className="w-full h-[300px] sm:h-[360px] object-cover object-center transition duration-500 group-hover:scale-[1.02]"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0D0E11]/90 via-[#0D0E11]/45 to-transparent p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-amber-300">Actual Facility Photograph</div>
                    <div className="text-xs text-stone-200">
                      48 Ergonomic Seats · Central A/C · Front Display · 2nd Floor, Jayanagar
                    </div>
                  </div>
                  <span className="rounded-full border border-white/15 bg-[#111214]/80 px-2.5 py-1 text-[11px] font-medium text-stone-200 backdrop-blur-sm">
                    1 Room · 48 Seats
                  </span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#1A1C20]">
                <img
                  src="/images/room-workstations.svg"
                  alt="Individual wooden study desk with power & Ethernet"
                  className="h-32 w-full object-cover"
                />
                <div className="px-3 py-2 text-xs text-stone-300">Power & Gigabit Ethernet at all 48 desks</div>
              </div>
              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#1A1C20]">
                <img
                  src="/images/karnataka-food.svg"
                  alt="Karnataka homemade meal pre-order"
                  className="h-32 w-full object-cover"
                />
                <div className="px-3 py-2 text-xs text-stone-300">Optional Ragi Mudde & Anna-Sambar pre-order</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Transparent Pricing & Booking Categories */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-xs font-semibold uppercase tracking-widest text-wood-400">Flexible Formats</span>
            <h2 className="mt-1 font-display text-3xl font-bold text-stone-100">
              One Smart Room, Built for Three Communities
            </h2>
          </div>
          <span className="text-xs text-stone-400">All rates configurable in Admin · Asia/Kolkata (IST)</span>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-[#17191D] p-6 flex flex-col justify-between">
            <div>
              <div className="inline-flex rounded-xl bg-amber-500/15 p-2.5 text-amber-300">
                <Calendar className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-stone-100">Weekday Individual Seats</h3>
              <p className="mt-2 text-sm text-stone-400">
                Mon–Fri · Pick your exact seat out of 48 for 1h, 2h, 3h, Half-day, or Full-day sessions (Food add-ons only).
              </p>
              <div className="mt-4 space-y-2 border-t border-white/5 pt-4 text-xs text-stone-300">
                {pricing
                  .filter((p) => p.booking_category === 'individual')
                  .map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>{p.label}</span>
                      <span className="font-mono font-semibold text-amber-300">₹{p.price_inr}</span>
                    </div>
                  ))}
              </div>
            </div>
            <Link
              to="/book-seat"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 transition"
            >
              Pick Your Seat <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#17191D] p-6 flex flex-col justify-between">
            <div>
              <div className="inline-flex rounded-xl bg-sky-500/15 p-2.5 text-sky-300">
                <Users className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-stone-100">Room &amp; Bulk Reservations</h3>
              <p className="mt-2 text-sm text-stone-400">
                For tutors, coaching centres &amp; teams. Reserve bulk seats or the full 48-seat room with Shamiana &amp; food add-ons.
              </p>
              <div className="mt-4 space-y-2 border-t border-white/5 pt-4 text-xs text-stone-300">
                {pricing
                  .filter((p) => p.booking_category === 'institutional')
                  .map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>{p.label}</span>
                      <span className="font-mono font-semibold text-sky-300">₹{p.price_inr}</span>
                    </div>
                  ))}
                <div className="flex items-center gap-1.5 text-stone-400 pt-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-sky-400" />
                  Includes Shamiana &amp; food add-ons in one request
                </div>
              </div>
            </div>
            <Link
              to="/book-room"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/30 bg-sky-500/15 px-4 py-2.5 text-sm font-semibold text-sky-200 hover:bg-sky-500/25 transition"
            >
              Book the Room <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#17191D] p-6 flex flex-col justify-between">
            <div>
              <div className="inline-flex rounded-xl bg-wood-500/15 p-2.5 text-wood-300">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-stone-100">Weekend Events &amp; Talks</h3>
              <p className="mt-2 text-sm text-stone-400">
                Sat–Sun exclusive 48-seat buyouts for workshops, tech talks, startup meetups, and career seminars.
              </p>
              <div className="mt-4 space-y-2 border-t border-white/5 pt-4 text-xs text-stone-300">
                {pricing
                  .filter((p) => p.booking_category === 'event')
                  .map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>{p.label}</span>
                      <span className="font-mono font-semibold text-wood-300">₹{p.price_inr}</span>
                    </div>
                  ))}
                <div className="flex items-center gap-1.5 text-stone-400 pt-1">
                  <CheckCircle2 className="h-3.5 w-3.5 text-wood-400" />
                  Optional public event listing &amp; attendee passes
                </div>
              </div>
            </div>
            <Link
              to="/events"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl border border-wood-400/30 bg-wood-500/15 px-4 py-2.5 text-sm font-semibold text-wood-200 hover:bg-wood-500/25 transition"
            >
              Explore &amp; Host Events <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Facilities & Amenities */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="rounded-3xl border border-white/10 bg-[#15171B] p-6 sm:p-10">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold uppercase tracking-widest text-wood-400">Infrastructure</span>
            <h2 className="mt-1 font-display text-3xl font-bold text-stone-100">
              Built for Zero-Friction Focus & Presentations
            </h2>
            <p className="mt-2 text-sm text-stone-400">
              {room?.description ?? 'One fully air-conditioned, technology-enabled 48-seat classroom & seminar room.'}
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: Users, title: '48 Individual Desks & Chairs', desc: 'Classroom & seminar arrangement with central aisle' },
              { icon: PlugZap, title: 'Laptop Power at Every Seat', desc: 'Dedicated universal AC + USB power outlets' },
              { icon: Cpu, title: 'Wired Ethernet Connectivity', desc: 'Low-latency wired LAN drops alongside high-speed Wi-Fi' },
              { icon: Wifi, title: 'Dual-ISP Fiber Wi-Fi', desc: 'Reliable bandwidth for workshops & live coding' },
              { icon: Wind, title: 'Fully Air-Conditioned', desc: 'Quiet, comfortable climate control throughout the day' },
              { icon: Monitor, title: 'Front Presentation Display', desc: 'Crisp speaker projection screen + HDMI & wireless cast' },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-[#1A1C21] p-5">
                <Icon className="h-5 w-5 text-wood-400" />
                <h3 className="mt-3 font-display text-base font-semibold text-stone-100">{title}</h3>
                <p className="mt-1 text-xs text-stone-400 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Upcoming Weekend Events + Karnataka Food Split */}
      <section className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#17191D] p-6">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">This Weekend</span>
              <h2 className="font-display text-2xl font-bold text-stone-100">Upcoming Events</h2>
            </div>
            <Link to="/events" className="text-xs font-semibold text-amber-300 hover:underline">
              View All →
            </Link>
          </div>

          <div className="mt-5 space-y-3">
            {events.length === 0 ? (
              <p className="text-sm text-stone-400">No upcoming published events yet. Host yours this weekend!</p>
            ) : (
              events.map((ev) => (
                <div key={ev.booking_id} className="rounded-xl border border-white/10 bg-[#121417] p-4">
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

        <div className="rounded-2xl border border-white/10 bg-[#17191D] p-6">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold uppercase tracking-widest text-emerald-400">Optional Add-Ons</span>
              <h2 className="font-display text-2xl font-bold text-stone-100">Shamiana Store &amp; Homemade Food</h2>
            </div>
            <Link to="/services" className="text-xs font-semibold text-emerald-300 hover:underline">
              Explore Services →
            </Link>
          </div>
          <p className="mt-1 text-xs text-stone-400">
            Add extra podium chairs, flowers, lighting, or freshly prepared Karnataka meals alongside your room booking.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {shamiana.map((item) => (
              <div key={item.id} className="rounded-xl border border-white/10 bg-[#121417] p-4">
                <div className="flex items-start justify-between gap-2">
                  <Package className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span className="font-mono text-xs font-bold text-amber-300">₹{item.price_inr}</span>
                </div>
                <h3 className="mt-2 font-display text-sm font-semibold text-stone-100">{item.name}</h3>
                <p className="mt-1 text-[11px] text-stone-400 line-clamp-2">{item.description}</p>
              </div>
            ))}
            {food.map((item) => (
              <div key={item.id} className="rounded-xl border border-white/10 bg-[#121417] p-4">
                <div className="flex items-start justify-between gap-2">
                  <UtensilsCrossed className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span className="font-mono text-xs font-bold text-amber-300">₹{item.price_inr}</span>
                </div>
                <h3 className="mt-2 font-display text-sm font-semibold text-stone-100">{item.name}</h3>
                <p className="mt-1 text-[11px] text-stone-400 line-clamp-2">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Location & Single-Room Notice */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid gap-6 rounded-3xl border border-white/10 bg-[#17191D] p-6 sm:p-8 lg:grid-cols-12 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-wood-400">
              <MapPin className="h-4 w-4" /> Jayanagar 4th Block, Bengaluru
            </div>
            <h2 className="font-display text-2xl font-bold text-stone-100">
              2nd Floor, Achyuta Nilaya, 705, 34th Cross Road
            </h2>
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
                Booking applies strictly to StemUp’s designated 48-seat room
              </span>
            </div>
          </div>
          <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#111214] p-5 text-xs space-y-2.5 text-stone-300">
            <div className="font-display text-sm font-semibold text-stone-100">Quick Directions & Check-In</div>
            <p>• Enter Achyuta Nilaya (705, 34th Cross Rd) and take stairs/lift to the 2nd Floor.</p>
            <p>• Show your digital StemUp Booking Pass (`PASS-SU-...`) at the designated 48-seat room entrance.</p>
            <p>• Pre-ordered Karnataka homemade food is delivered directly at your chosen serving time.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
