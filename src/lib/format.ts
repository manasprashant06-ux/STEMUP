const TZ = 'Asia/Kolkata';
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: TZ, hour: 'numeric', minute: iso.slice(14, 16) === '00' ? undefined : '2-digit', hour12: true }).replace(' ', ' ').toUpperCase();
export const fmtRange = (a: string, b: string) => `${fmtDay(a)}, ${fmtTime(a)} to ${fmtTime(b)}`;
export const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const istIso = (date: string, hhmm: string) => `${date}T${hhmm}:00+05:30`;
export const ampm = (t: string) => {
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
};
export const hhmm = (h: number) => `${String(h).padStart(2, '0')}:00`;
