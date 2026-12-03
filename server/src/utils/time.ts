const IST_OFFSET_MS = 330 * 60 * 1000;

export function parseIstDateTime(dateStr: string, timeStr: string): Date {
  const normalizedTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  return new Date(`${dateStr}T${normalizedTime}+05:30`);
}

export function getIstDateParts(date: Date): {
  dateStr: string;
  timeStr: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  minutesOfDay: number;
} {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const hours = String(ist.getUTCHours()).padStart(2, '0');
  const mins = String(ist.getUTCMinutes()).padStart(2, '0');
  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hours}:${mins}`,
    dayOfWeek: ist.getUTCDay(),
    minutesOfDay: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  };
}

export function timeStringToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + days);
  return getIstDateParts(d).dateStr;
}

export function getUpcomingIstDate(daysFromToday: number, targetDow?: number): string {
  const nowParts = getIstDateParts(new Date());
  let candidate = addDaysToDateStr(nowParts.dateStr, daysFromToday);
  if (targetDow === undefined) return candidate;
  for (let i = 0; i < 14; i++) {
    const check = parseIstDateTime(candidate, '10:00');
    if (getIstDateParts(check).dayOfWeek === targetDow) {
      return candidate;
    }
    candidate = addDaysToDateStr(candidate, 1);
  }
  return candidate;
}

export function enumerateRecurringDates(
  startDate: string,
  endDate: string,
  daysOfWeek: number[]
): string[] {
  const dates: string[] = [];
  const allowed = new Set(daysOfWeek);
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 366) {
    const dt = parseIstDateTime(cursor, '10:00');
    if (allowed.has(getIstDateParts(dt).dayOfWeek)) {
      dates.push(cursor);
    }
    cursor = addDaysToDateStr(cursor, 1);
    guard++;
  }
  return dates;
}
