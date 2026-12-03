import { Monitor, PlugZap, Wifi, Lock } from 'lucide-react';
import { SeatAvailabilityItem } from '../types';

interface SeatMap48Props {
  seats: SeatAvailabilityItem[];
  selectedSeatIds: number[];
  onToggleSeat: (seatId: number) => void;
  isFullRoomBlocked: boolean;
  blockReason?: string | null;
  readOnly?: boolean;
}

export function SeatMap48({
  seats,
  selectedSeatIds,
  onToggleSeat,
  isFullRoomBlocked,
  blockReason,
  readOnly = false,
}: SeatMap48Props) {
  const selectedSet = new Set(selectedSeatIds);
  const rows = ['A', 'B', 'C', 'D', 'E', 'F'];

  const zoneLabel = (row: string) => {
    if (row === 'A' || row === 'B') return 'Front Focus';
    if (row === 'C' || row === 'D') return 'Center Collab';
    return 'Rear Quiet';
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#17191D] p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-stone-100">
            Interactive 48-Seat Classroom & Seminar Map
          </h3>
          <p className="text-xs text-stone-400">
            Every desk includes AC power outlet, wired Ethernet port, and Wi-Fi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-emerald-500/20 ring-1 ring-emerald-400/60" /> Available
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-amber-500 ring-1 ring-amber-300" /> Selected
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-rose-500/25 ring-1 ring-rose-500/50" /> Occupied
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-sky-500/25 ring-1 ring-sky-400/50" /> Institutional
          </span>
        </div>
      </div>

      {/* Front Presentation Screen */}
      <div className="mx-auto mb-6 max-w-md rounded-xl border border-wood-500/40 bg-[#101216] py-2.5 px-4 text-center shadow-inner">
        <div className="flex items-center justify-center gap-2 text-xs font-medium text-wood-300">
          <Monitor className="h-4 w-4" />
          FRONT PRESENTATION DISPLAY & SPEAKER PODIUM
        </div>
      </div>

      {isFullRoomBlocked && (
        <div className="mb-5 flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <Lock className="h-4 w-4 shrink-0" />
          <span>{blockReason ?? 'Entire 48-seat room is unavailable for this window'}</span>
        </div>
      )}

      <div className="space-y-2.5 overflow-x-auto pb-2">
        {rows.map((row) => {
          const rowSeats = seats.filter((s) => s.rowLabel === row).sort((a, b) => a.colNumber - b.colNumber);
          const leftHalf = rowSeats.filter((s) => s.colNumber <= 4);
          const rightHalf = rowSeats.filter((s) => s.colNumber >= 5);

          return (
            <div key={row} className="flex min-w-[540px] items-center gap-3">
              <div className="w-24 shrink-0 text-right">
                <span className="font-mono text-xs font-semibold text-stone-300">Row {row}</span>
                <div className="text-[10px] text-stone-500">{zoneLabel(row)}</div>
              </div>

              <div className="grid flex-1 grid-cols-4 gap-2">
                {leftHalf.map((seat) => (
                  <SeatButton
                    key={seat.id}
                    seat={seat}
                    selected={selectedSet.has(seat.id)}
                    readOnly={readOnly}
                    onClick={() => onToggleSeat(seat.id)}
                  />
                ))}
              </div>

              <div className="w-6 shrink-0 text-center text-[10px] uppercase tracking-widest text-stone-600">
                |
              </div>

              <div className="grid flex-1 grid-cols-4 gap-2">
                {rightHalf.map((seat) => (
                  <SeatButton
                    key={seat.id}
                    seat={seat}
                    selected={selectedSet.has(seat.id)}
                    readOnly={readOnly}
                    onClick={() => onToggleSeat(seat.id)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3 text-[11px] text-stone-400">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1"><PlugZap className="h-3.5 w-3.5 text-amber-400" /> Power at all 48 desks</span>
          <span className="flex items-center gap-1"><Wifi className="h-3.5 w-3.5 text-sky-400" /> Ethernet + Dual-ISP Wi-Fi</span>
        </div>
        <span>Center walkway separates Columns 1–4 & 5–8</span>
      </div>
    </div>
  );
}

function SeatButton({
  seat,
  selected,
  readOnly,
  onClick,
}: {
  seat: SeatAvailabilityItem;
  selected: boolean;
  readOnly: boolean;
  onClick: () => void;
}) {
  const isAvailable = seat.status === 'available';

  let cls =
    'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:border-wood-400 hover:bg-wood-500/20 cursor-pointer';
  if (selected) {
    cls = 'border-amber-300 bg-amber-500 text-charcoal-950 font-bold shadow-md shadow-amber-500/25 cursor-pointer';
  } else if (seat.status === 'institutional') {
    cls = 'border-sky-500/30 bg-sky-500/15 text-sky-300/70 cursor-not-allowed';
  } else if (!isAvailable) {
    cls = 'border-rose-500/25 bg-rose-500/10 text-rose-300/50 cursor-not-allowed';
  }

  return (
    <button
      type="button"
      disabled={!isAvailable || readOnly}
      onClick={onClick}
      aria-label={`Seat ${seat.seatCode}, ${seat.zone.replace('_', ' ')}, ${selected ? 'selected' : seat.status}`}
      aria-pressed={selected}
      title={`Seat ${seat.seatCode} (${seat.zone.replace('_', ' ')}) — ${seat.status}`}
      className={`group relative flex h-10 items-center justify-center rounded-lg border font-mono text-xs transition ${cls}`}
    >
      <span>{seat.seatCode}</span>
    </button>
  );
}
