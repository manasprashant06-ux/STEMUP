import { MapPin, Clock, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#0D0D22] text-stone-400">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4 sm:px-6">
        <div>
          <div className="font-display text-lg font-bold text-stone-100">
            LOCAL <span className="text-wood-400">HOST</span>
          </div>
          <p className="mt-2 text-sm text-stone-400 leading-relaxed">
            A 48-seat event and learning room in Jayanagar for workshops, seminars, meetups, and classes, plus affordable weekday desks for students and working professionals.
          </p>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-200">Designated Facility</h4>
          <p className="mt-3 flex items-start gap-2 text-sm">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-wood-400" />
            <span>2nd Floor, Achyuta Nilaya, 705, 34th Cross Road, 4th Block, Jayanagar, Bengaluru, Karnataka – 560011</span>
          </p>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-200">Operating Schedule (IST)</h4>
          <div className="mt-3 space-y-1.5 text-sm">
            <p className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-400" />
              <span>Mon–Fri: 07:00 AM – 10:00 PM (Seats & Institutional)</span>
            </p>
            <p className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-sky-400" />
              <span>Sat–Sun: 08:00 AM – 10:00 PM (Weekend Events)</span>
            </p>
          </div>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-200">Booking Scope</h4>
          <div className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-stone-300">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              Single-Room Policy
            </div>
            <p className="mt-1">
              Bookings grant access exclusively to LOCAL HOST’s designated 48-seat classroom/event room, not private internal office rooms.
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs">
            <Link to="/book-room" className="text-wood-300 hover:underline">Book the Room</Link>
            <Link to="/events" className="text-wood-300 hover:underline">Events</Link>
            <Link to="/services" className="text-wood-300 hover:underline">Event Services</Link>
            <Link to="/book-seat" className="text-wood-300 hover:underline">Book a Seat</Link>
            <Link to="/virtual-tour" className="text-wood-300 hover:underline">Virtual Tour</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
