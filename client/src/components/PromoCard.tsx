import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

/** Small hand-drawn calendar mark — inline SVG, no external assets. */
function CalendarMark() {
  return (
    <svg viewBox="0 0 96 88" className="h-[68px] w-[76px]" role="img" aria-label="Calendar with a confirmed date">
      <defs>
        <linearGradient id="pc-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2B2D2F" />
          <stop offset="1" stopColor="#1B1C1E" />
        </linearGradient>
      </defs>
      {/* rings */}
      <rect x="26" y="4" width="8" height="18" rx="4" fill="#FFD000" />
      <rect x="58" y="4" width="8" height="18" rx="4" fill="#FFD000" />
      {/* body, slightly tilted for character */}
      <g transform="rotate(-5 46 46)">
        <rect x="10" y="13" width="72" height="62" rx="12" fill="url(#pc-body)" stroke="#FFD000" strokeWidth="2" />
        <path d="M10 33h72" stroke="#FFD000" strokeWidth="2" opacity="0.55" />
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3].map((c) => {
            const hot = r === 1 && c === 2;
            return (
              <rect
                key={`${r}-${c}`}
                x={19 + c * 15}
                y={40 + r * 11}
                width="10"
                height="7"
                rx="2"
                fill={hot ? '#FFD000' : '#FFD000'}
                opacity={hot ? 1 : 0.28}
              />
            );
          }),
        )}
      </g>
      {/* confirmed badge */}
      <circle cx="74" cy="64" r="13" fill="#FFD000" />
      <path d="M68 64.5l4.2 4.2L80 60.5" fill="none" stroke="#101112" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface PromoCardProps {
  className?: string;
  onNavigate?: () => void;
}

export function PromoCard({ className = '', onNavigate }: PromoCardProps) {
  return (
    <div
      className={`relative overflow-hidden rounded-[20px] border border-white/[0.09] bg-gradient-to-b from-[#1D1E20] to-[#141516] p-4 ${className}`}
    >
      {/* restrained warm wash in the lower corner */}
      <div
        className="pointer-events-none absolute -bottom-16 -right-12 h-40 w-40 rounded-full bg-amber-500/[0.10] blur-3xl"
        aria-hidden="true"
      />
      <div className="relative">
        <CalendarMark />
        <h3 className="mt-2 font-display text-[17px] font-semibold leading-tight text-stone-50">Plan an Event?</h3>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-stone-400">
          Host workshops, seminars and team events in our 48-seat room.
        </p>
        <Link
          to="/book-room"
          onClick={onNavigate}
          className="group mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2.5 text-[13px] font-semibold text-charcoal-950 shadow-cta hover:bg-amber-400"
        >
          Book the Room
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}
