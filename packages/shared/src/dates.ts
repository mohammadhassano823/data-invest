// Calendar dates are plain "YYYY-MM-DD" strings (Malaysia calendar day).
// The start day is not counted (working decision, section 1).

export type DateStr = string;

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(d: DateStr): [number, number, number] {
  const m = RE.exec(d);
  if (!m) throw new Error(`Invalid date: ${d}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function fmt(y: number, m: number, day: number): DateStr {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDate(d: DateStr): boolean {
  const m = RE.exec(d);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const day = Number(m[3]);
  return mo >= 1 && mo <= 12 && day >= 1 && day <= daysInMonth(y, mo);
}

export function addDays(d: DateStr, days: number): DateStr {
  const [y, m, day] = parts(d);
  const t = new Date(Date.UTC(y, m - 1, day + days));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Same day of a later month, or the last day if that date does not exist. */
export function addMonths(d: DateStr, months: number): DateStr {
  const [y, m, day] = parts(d);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(day, daysInMonth(ny, nm)));
}

/** Whole days from a to b (b - a). */
export function diffDays(a: DateStr, b: DateStr): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Today's date in Malaysia time (UTC+8, no daylight saving). */
export function todayMY(now: Date = new Date()): DateStr {
  const t = new Date(now.getTime() + 8 * 3_600_000);
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Display format: 15 Dec 2026 */
export function formatDate(d: DateStr): string {
  const [y, m, day] = parts(d);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${names[m - 1]} ${y}`;
}
