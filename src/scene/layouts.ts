export const N = 48;
export const COLS = 6;
export const PITCH_X = 1.35;
export const PITCH_Z = 1.4;
export const AISLE = 1.2;
/** Seat used for the "plug in" close-up (row 3, col 2). */
export const FOCUS_SEAT = 20;
/** Seats marked taken (populated dynamically on /book and /admin). */
export const TAKEN = new Set<number>();
/** Swap in the real booked seats (desk indices 0-47) from the server. */
export function setTaken(ids: Iterable<number>) {
  TAKEN.clear();
  for (const i of ids) TAKEN.add(i);
}
export function resetTaken() {
  TAKEN.clear();
}
/** Server seat (row A-H, column 1-6) to desk index in the 3D room, and back. */
export const seatIndex = (rowLabel: string, col: number) => (rowLabel.toUpperCase().charCodeAt(0) - 65) * COLS + (col - 1);

export interface Target {
  x: number;
  z: number;
  rot: number;
  deskS: number;
  lapS: number;
}

export function colX(c: number): number {
  return c < 3 ? -(AISLE / 2 + 0.55 + (2 - c) * PITCH_X) : AISLE / 2 + 0.55 + (c - 3) * PITCH_X;
}

export function buildLayouts(): { grid: Target[] } {
  const grid: Target[] = [];
  for (let i = 0; i < N; i++) {
    const row = Math.floor(i / COLS);
    const col = i % COLS;
    grid.push({ x: colX(col), z: -4.9 + row * PITCH_Z, rot: 0, deskS: 1, lapS: 1 });
  }
  return { grid };
}
