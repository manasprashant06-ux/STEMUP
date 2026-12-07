import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Cpu,
  Eye,
  MapPin,
  Monitor,
  Package,
  PlayCircle,
  PlugZap,
  Sparkles,
  Users,
  UtensilsCrossed,
} from 'lucide-react';

interface TourStop {
  id: string;
  title: string;
  subtitle: string;
  zoneLabel: string;
  image: string;
  hotspotX: string;
  hotspotY: string;
  description: string;
  highlights: string[];
  ctaLabel: string;
  ctaTo: string;
}

const TOUR_STOPS: TourStop[] = [
  {
    id: 'podium',
    title: 'Speaker Podium, Display & Stage Zone',
    subtitle: 'Front stage area for instructors, keynote speakers & VIP guests',
    zoneLabel: 'Front Stage',
    image: '/images/room-hero.jpg',
    hotspotX: '63%',
    hotspotY: '43%',
    description:
      'Equipped with a crisp front presentation screen, HDMI + wireless casting, and spacious dais clearance. Dress this zone for your event via Services with special chairs for chief guests, fresh flowers, and stage lighting.',
    highlights: [
      '4K front presentation display with HDMI & wireless cast',
      'Room for extra VIP guest chairs beside the speaker podium',
      'Supports fresh floral arrangements & warm stage spotlights',
    ],
    ctaLabel: 'Explore Event Services',
    ctaTo: '/services',
  },
  {
    id: 'hall',
    title: 'Main 48-Seat Event & Seminar Hall',
    subtitle: '8 rows of desks, 3 seats on each side of the centre aisle (Rows A–H)',
    zoneLabel: '48-Seat Grid',
    image: '/images/room-hero.jpg',
    hotspotX: '48%',
    hotspotY: '68%',
    description:
      'One dedicated, centrally air-conditioned room arranged into Front Focus (Rows A–C), Center Collab (Rows D–F), and Rear Quiet (Rows G–H). Book the whole room for your event, or bulk blocks of 2–47 seats.',
    highlights: [
      '48 ergonomic chairs and wide wooden study desks',
      'Centre aisle with 3 seats per desk on each side',
      'Exclusive single-room guarantee with zero walk-in overlap',
    ],
    ctaLabel: 'Book the Room for Your Event',
    ctaTo: '/book-room',
  },
  {
    id: 'workstations',
    title: 'Power Outlets & Gigabit Ethernet Desks',
    subtitle: 'Zero-friction tech setup at all 48 desks',
    zoneLabel: 'Desk Tech',
    image: '/images/room-workstations.svg',
    hotspotX: '34%',
    hotspotY: '56%',
    description:
      'Every desk includes universal AC + USB power and wired Ethernet drops backed by dual-ISP fiber Wi-Fi—ideal for coding bootcamps, hackathons, and hands-on workshops.',
    highlights: [
      'Universal AC + USB power socket at every seat',
      'Dedicated wired LAN connectivity + Dual-ISP Wi-Fi',
      'Quiet climate-controlled A/C across the full hall',
    ],
    ctaLabel: 'Reserve for a Cohort or Workshop',
    ctaTo: '/book-room',
  },
  {
    id: 'services',
    title: 'Event Services: Lighting, Chairs, Flowers & Food',
    subtitle: 'Everything your event needs, set up before guests arrive',
    zoneLabel: 'Services & Dining',
    image: '/images/karnataka-food.svg',
    hotspotX: '78%',
    hotspotY: '58%',
    description:
      'Turn any room booking into a complete event: add stage lighting, special chairs for chief guests, fresh flowers, a smart board, a pure veg lunch, and hi-tea served at your chosen time.',
    highlights: [
      'Stage lighting, special event chairs & fresh flowers',
      'Pure veg lunch (Bisi Bele Bath, Ragi Mudde, Puliyogare) & hi-tea',
      'Served warm without reducing the 48-seat room capacity',
    ],
    ctaLabel: 'Browse Event Services',
    ctaTo: '/services',
  },
  {
    id: 'entrance',
    title: '2nd Floor Entrance & Check-In (Jayanagar)',
    subtitle: 'Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar',
    zoneLabel: 'Arrival & Access',
    image: '/images/room-hero.jpg',
    hotspotX: '20%',
    hotspotY: '52%',
    description:
      'Conveniently located near Jayanagar Metro Station. Take the stairs or lift to the 2nd Floor and present your digital LOCAL HOST Pass (PASS-SU-...) at the designated 48-seat hall entrance.',
    highlights: [
      'Mon–Fri: 07:00 AM – 10:00 PM (Room & Bulk Bookings)',
      'Sat–Sun: 08:00 AM – 10:00 PM (Weekend Events)',
      'Clear digital pass & invoice tracking under My Bookings',
    ],
    ctaLabel: 'View My Bookings & Passes',
    ctaTo: '/my-bookings',
  },
];

export function VirtualTourPage() {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = TOUR_STOPS[activeIndex];

  const prevStop = () => setActiveIndex((i) => (i - 1 + TOUR_STOPS.length) % TOUR_STOPS.length);
  const nextStop = () => setActiveIndex((i) => (i + 1) % TOUR_STOPS.length);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 space-y-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-amber-400">
            <Eye className="h-3.5 w-3.5" /> Interactive Room &amp; Platform Walkthrough
          </span>
          <h1 className="mt-1 font-display text-3xl font-bold text-stone-100 sm:text-4xl">
            LOCAL HOST Virtual Tour &amp; Navigation Guide
          </h1>
          <p className="mt-1 text-sm text-stone-400 max-w-2xl">
            Watch the walkthrough video of our 48-seat Jayanagar room, then click any zone on the photo below to explore the podium, seating, event setup options, and jump straight to what you need.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={prevStop}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#171638] px-3.5 py-2 text-xs font-semibold text-stone-200 hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Prev Zone
          </button>
          <span className="font-mono text-xs text-stone-400 px-2">
            {activeIndex + 1} / {TOUR_STOPS.length}
          </span>
          <button
            onClick={nextStop}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-charcoal-950 hover:bg-amber-400"
          >
            Next Zone <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Room Tour Video */}
      <section aria-labelledby="room-tour-video" className="grid gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8 overflow-hidden rounded-3xl border border-white/15 bg-black">
          <video
            className="aspect-video w-full bg-black"
            aria-label="Video walkthrough of the LOCAL HOST 48-seat room"
            controls
            playsInline
            preload="metadata"
            poster="/images/room-hero.jpg"
          >
            <source src="/videos/room-tour.mp4" type="video/mp4" />
            Your browser can't play this video.{' '}
            <a href="/videos/room-tour.mp4" className="underline">
              Download the room tour
            </a>{' '}
            instead.
          </video>
        </div>

        <div className="lg:col-span-4 flex flex-col justify-between rounded-3xl border border-white/10 bg-[#171638] p-6 space-y-5">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
              <PlayCircle className="h-3.5 w-3.5" /> Video Walkthrough
            </span>
            <h2 id="room-tour-video" className="font-display text-2xl font-bold text-stone-100">
              See the Room Before You Book
            </h2>
            <p className="text-sm text-stone-300 leading-relaxed">
              A 30-second walk through the actual room you'll be booking: 8 rows of wooden desks with 3 seats on each
              side of the centre aisle, the front display, and the air-conditioned, wood-panelled hall.
            </p>
            <ul className="space-y-2 pt-1 text-xs text-stone-300">
              {[
                '48 seats laid out for workshops, seminars & classes',
                'Front display for presentations and online sessions',
                'Power, Ethernet & Wi-Fi at every seat',
              ].map((h) => (
                <li key={h} className="flex items-start gap-2 rounded-xl bg-[#11112B] p-2.5 border border-white/5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>

          <Link
            to="/book-room"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 transition"
          >
            Book the Room for Your Event <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Interactive Hotspot Visual + Active Stop Details */}
      <div className="space-y-1">
        <h2 className="font-display text-xl font-bold text-stone-100">Explore the Room Zone by Zone</h2>
        <p className="text-xs text-stone-400">Click a pin on the photo to see what each part of the room offers.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 relative overflow-hidden rounded-3xl border border-white/15 bg-[#151433]">
          <img
            src={current.image}
            alt={current.title}
            className="h-[340px] sm:h-[420px] w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D22]/85 via-transparent to-[#0D0D22]/30" />

          {/* Interactive Hotspots */}
          {TOUR_STOPS.map((stop, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={stop.id}
                onClick={() => setActiveIndex(idx)}
                style={{ left: stop.hotspotX, top: stop.hotspotY }}
                className={`-translate-x-1/2 -translate-y-1/2 absolute flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold shadow-lg transition backdrop-blur-md ${
                  isActive
                    ? 'bg-amber-500 text-charcoal-950 ring-4 ring-amber-400/30 scale-105 z-20'
                    : 'bg-[#11112B]/85 text-stone-200 border border-white/20 hover:bg-amber-500/80 hover:text-charcoal-950 z-10'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${isActive ? 'bg-charcoal-950' : 'bg-amber-400'}`} />
                {stop.zoneLabel}
              </button>
            );
          })}

          <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-200">
            <span className="rounded-full bg-[#11112B]/80 px-3 py-1 border border-white/15 backdrop-blur-sm">
              Viewing: <strong className="text-amber-300">{current.zoneLabel}</strong>
            </span>
            <span className="rounded-full bg-[#11112B]/80 px-3 py-1 border border-white/15 backdrop-blur-sm">
              Click any pin to explore
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between rounded-3xl border border-white/10 bg-[#171638] p-6 space-y-5">
          <div className="space-y-3">
            <span className="inline-block rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
              Stop {activeIndex + 1}: {current.zoneLabel}
            </span>
            <h2 className="font-display text-2xl font-bold text-stone-100">{current.title}</h2>
            <p className="text-xs font-medium text-wood-300">{current.subtitle}</p>
            <p className="text-sm text-stone-300 leading-relaxed">{current.description}</p>

            <ul className="space-y-2 pt-2 text-xs text-stone-300">
              {current.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2 rounded-xl bg-[#11112B] p-2.5 border border-white/5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>

          <Link
            to={current.ctaTo}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-charcoal-950 hover:bg-amber-400 transition"
          >
            {current.ctaLabel} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Tour Zone Selector Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {TOUR_STOPS.map((stop, idx) => (
          <button
            key={stop.id}
            onClick={() => setActiveIndex(idx)}
            className={`rounded-2xl border p-4 text-left transition ${
              idx === activeIndex
                ? 'border-amber-400 bg-amber-500/15'
                : 'border-white/10 bg-[#171638] hover:border-white/25'
            }`}
          >
            <div className="text-[11px] font-mono text-amber-300">0{idx + 1} · {stop.zoneLabel}</div>
            <div className="mt-1 font-display text-sm font-bold text-stone-100">{stop.title}</div>
          </button>
        ))}
      </div>

      {/* View-Only 48-Seat Room Blueprint + Quick App Navigation */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#171638] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-bold text-stone-100">Room Blueprint (48-Seat Layout)</h3>
              <p className="text-xs text-stone-400">Visual reference of our classroom &amp; seminar arrangement</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1 text-xs text-stone-300">
              <Monitor className="h-3.5 w-3.5 text-amber-400" /> Podium &amp; Display at Front
            </span>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 py-2 text-center text-xs font-semibold text-amber-200">
            FRONT PODIUM · PRESENTATION DISPLAY · GUEST CHAIRS &amp; FLORAL ZONE
          </div>

          <div className="space-y-2">
            {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((row) => (
              <div key={row} className="grid grid-cols-8 items-center gap-1.5 text-center text-[11px] font-mono">
                <span className="text-stone-400 font-semibold">{row}</span>
                {[1, 2, 3].map((col) => (
                  <div key={col} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 py-1.5 text-emerald-200">
                    {row}{col}
                  </div>
                ))}
                <span className="text-[10px] text-stone-500">aisle</span>
                {[4, 5, 6].map((col) => (
                  <div key={col} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 py-1.5 text-emerald-200">
                    {row}{col}
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400 pt-1">
            <span className="flex items-center gap-1.5"><PlugZap className="h-3.5 w-3.5 text-amber-400" /> Power at every desk</span>
            <span className="flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5 text-sky-400" /> Wired Ethernet + Dual-ISP Wi-Fi</span>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-3xl border border-white/10 bg-[#171638] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-amber-400" />
            <h3 className="font-display text-lg font-bold text-stone-100">Where Would You Like to Go?</h3>
          </div>
          <p className="text-xs text-stone-400">Jump straight to any workflow across the platform:</p>

          <div className="space-y-2.5">
            {[
              { to: '/book-room', icon: Users, title: 'Book the Room for an Event', desc: 'Workshops, seminars, classes & meetups: the full 48-seat room or bulk seats' },
              { to: '/events', icon: Sparkles, title: 'Host a Weekend Event', desc: 'Browse Sat/Sun events or request the hall for your meetup' },
              { to: '/services', icon: Package, title: 'Event Services', desc: 'Lighting, chairs, flowers, smart board, veg lunch & hi-tea' },
              { to: '/book-seat', icon: Eye, title: 'Book a Seat', desc: 'Work, study or attend online sessions (veg lunch & hi-tea add-ons)' },
              { to: '/my-bookings', icon: UtensilsCrossed, title: 'My Bookings & Passes', desc: 'View status, complete payment, or download pass codes' },
            ].map(({ to, icon: Icon, title, desc }) => (
              <Link
                key={title}
                to={to}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#11112B] p-3.5 hover:border-amber-400/50 transition"
              >
                <div className="flex items-start gap-3">
                  <Icon className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-stone-100">{title}</div>
                    <div className="text-[11px] text-stone-400">{desc}</div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-stone-400 shrink-0" />
              </Link>
            ))}
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#11112B] p-3 text-[11px] text-stone-400">
            <MapPin className="h-4 w-4 text-wood-400 shrink-0 mt-0.5" />
            <span>2nd Floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar, Bengaluru – 560011</span>
          </div>
        </div>
      </div>
    </div>
  );
}
