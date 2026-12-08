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
  // Matches the physical room: 8 rows of desks, 3 seats either side of the centre aisle.
  const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  const zoneLabel = (row: string) => {
    if ('ABC'.includes(row)) return 'Front Focus';
    if ('DEF'.includes(row)) return 'Center Collab';
    return 'Rear Quiet';
  };

  const renderDesk = (deskSeats: SeatAvailabilityItem[]) => (
    <div className="flex-1">
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {deskSeats.map((seat) => (
          <SeatButton
            key={seat.id}
            seat={seat}
            selected={selectedSet.has(seat.id)}
            readOnly={readOnly}
            onClick={() => onToggleSeat(seat.id)}
          />
        ))}
      </div>
      {/* Shared wooden desk for the three seats */}
      <div className="mx-1 mt-1.5 h-[3px] rounded-full bg-gradient-to-r from-transparent via-white/15 to-transparent" aria-hidden="true" />
    </div>
  );

  return (
    <div className="rounded-card border border-white/[0.08] bg-gradient-to-b from-[#1A1B1D] to-[#151617] p-4 shadow-card sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-[17px] font-semibold text-stone-50">
            Interactive 48-Seat Room Map
          </h3>
          <p className="mt-0.5 text-xs text-stone-500">
            8 rows of desks · 3 seats on each side of the centre aisle · power, Ethernet and Wi-Fi at every seat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-stone-300">
          <span className="flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded-[5px] border border-emerald-400/60 bg-emerald-400/15" /> Available
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded-[5px] border border-amber-300 bg-amber-500" /> Selected
          </span>
          <span className="flex items-center gap-1.5">
            <span className="seat-hatch h-3.5 w-3.5 rounded-[5px] border border-rose-400/50 bg-rose-500/20" /> Reserved
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded-[5px] border border-dashed border-stone-400/60 bg-white/[0.06]" /> Institutional
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded-[5px] border border-white/10 bg-stone-700/60" /> Unavailable
          </span>
        </div>
      </div>

      {/* Front Presentation Screen */}
      <div className="mx-auto mb-7 max-w-md rounded-full border border-amber-500/50 bg-amber-500/[0.06] px-4 py-2 text-center">
        <div className="flex items-center justify-center gap-2 text-[11px] font-semibold tracking-wide text-amber-300">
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

      <div className="mx-auto max-w-2xl space-y-3 overflow-x-auto pb-2">
        {rows.map((row) => {
          const rowSeats = seats.filter((s) => s.rowLabel === row).sort((a, b) => a.colNumber - b.colNumber);
          const leftDesk = rowSeats.filter((s) => s.colNumber <= 3);
          const rightDesk = rowSeats.filter((s) => s.colNumber >= 4);

          return (
            <div key={row} className="flex min-w-[300px] items-start gap-2 sm:gap-3">
              <div className="w-5 shrink-0 pt-2.5 text-right sm:w-24 sm:pt-1.5">
                <span className="font-mono text-xs font-semibold text-stone-100">
                  <span className="sm:hidden">{row}</span>
                  <span className="hidden sm:inline">Row {row}</span>
                </span>
                <div className="hidden text-[10px] text-stone-500 sm:block">{zoneLabel(row)}</div>
              </div>

              {renderDesk(leftDesk)}

              {/* Centre aisle */}
              <div className="flex w-5 shrink-0 self-stretch items-center justify-center sm:w-10" aria-hidden="true">
                <div className="h-full w-1 rounded-full bg-[repeating-linear-gradient(180deg,rgba(233,229,220,0.22)_0_5px,transparent_5px_11px)] sm:w-1.5" />
              </div>

              {renderDesk(rightDesk)}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-4 text-[11px] text-stone-500">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1"><PlugZap className="h-3.5 w-3.5 text-amber-500" /> Power at all 48 desks</span>
          <span className="flex items-center gap-1"><Wifi className="h-3.5 w-3.5 text-amber-500" /> Ethernet + Dual-ISP Wi-Fi</span>
        </div>
        <span>Centre aisle separates seats 1–3 and 4–6 in every row</span>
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
    'border-emerald-400/45 bg-emerald-400/[0.18] text-emerald-50 cursor-pointer hover:-translate-y-px hover:border-amber-400 hover:bg-amber-500/20 hover:text-amber-100';
  if (selected) {
    cls =
      'border-amber-300 bg-amber-500 text-charcoal-950 font-bold shadow-cta ring-2 ring-amber-500/30 cursor-pointer hover:bg-amber-400';
  } else if (seat.status === 'institutional') {
    cls = 'border-dashed border-stone-400/40 bg-white/[0.05] text-stone-400 cursor-not-allowed';
  } else if (seat.status === 'booked') {
    cls = 'seat-hatch border-rose-400/35 bg-rose-500/[0.14] text-rose-200/60 cursor-not-allowed';
  } else if (!isAvailable) {
    cls = 'border-white/10 bg-stone-700/40 text-stone-500 cursor-not-allowed';
  }

  return (
    <button
      type="button"
      disabled={!isAvailable || readOnly}
      onClick={onClick}
      aria-label={`Seat ${seat.seatCode}, ${seat.zone.replace('_', ' ')}, ${selected ? 'selected' : seat.status}`}
      aria-pressed={selected}
      title={`Seat ${seat.seatCode} (${seat.zone.replace('_', ' ')}) — ${seat.status}`}
      className={`group relative flex h-10 items-center justify-center rounded-[10px] border font-mono text-xs transition ${cls}`}
    >
      <span>{seat.seatCode}</span>
    </button>
  );
}
