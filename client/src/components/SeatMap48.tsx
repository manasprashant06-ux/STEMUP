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
      <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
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
      <div className="mt-1 h-1.5 rounded-full bg-gradient-to-r from-wood-600/70 via-wood-500/70 to-wood-600/70" aria-hidden="true" />
    </div>
  );

  return (
    <div className="rounded-2xl border border-white/10 bg-[#17191D] p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-stone-100">
            Interactive 48-Seat Room Map
          </h3>
          <p className="text-xs text-stone-400">
            8 rows of desks · 3 seats on each side of the centre aisle · power, Ethernet and Wi-Fi at every seat.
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

      <div className="mx-auto max-w-2xl space-y-2.5 overflow-x-auto pb-2">
        {rows.map((row) => {
          const rowSeats = seats.filter((s) => s.rowLabel === row).sort((a, b) => a.colNumber - b.colNumber);
          const leftDesk = rowSeats.filter((s) => s.colNumber <= 3);
          const rightDesk = rowSeats.filter((s) => s.colNumber >= 4);

          return (
            <div key={row} className="flex min-w-[300px] items-start gap-2 sm:gap-3">
              <div className="w-5 shrink-0 pt-2.5 text-right sm:w-24 sm:pt-1.5">
                <span className="font-mono text-xs font-semibold text-stone-300">
                  <span className="sm:hidden">{row}</span>
                  <span className="hidden sm:inline">Row {row}</span>
                </span>
                <div className="hidden text-[10px] text-stone-500 sm:block">{zoneLabel(row)}</div>
              </div>

              {renderDesk(leftDesk)}

              {/* Centre aisle */}
              <div className="flex w-5 shrink-0 self-stretch items-center justify-center sm:w-10" aria-hidden="true">
                <div className="h-full w-2.5 rounded sm:w-4 bg-[repeating-linear-gradient(180deg,rgba(225,29,72,0.35)_0_6px,rgba(120,113,108,0.25)_6px_12px)]" />
              </div>

              {renderDesk(rightDesk)}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3 text-[11px] text-stone-400">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1"><PlugZap className="h-3.5 w-3.5 text-amber-400" /> Power at all 48 desks</span>
          <span className="flex items-center gap-1"><Wifi className="h-3.5 w-3.5 text-sky-400" /> Ethernet + Dual-ISP Wi-Fi</span>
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
