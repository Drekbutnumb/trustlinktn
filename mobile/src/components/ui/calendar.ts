/**
 * Days as `YYYY-MM-DD` strings and moments as `YYYY-MM-DDTHH:MM` strings (the website's
 * `<input type="date">` and `<input type="datetime-local">` values), for the date sheet: pure,
 * tested where they are used (claim/__tests__/data.test.ts, dashboard/__tests__/dates.test.ts).
 * Both forms compare as plain strings, so a bound is a string too.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** A day moved by `days` (negative goes back). */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** A day as a Date at noon UTC, so it formats as the same day in Tunis. */
export function dayDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** The days of a month for the date sheet, weeks starting on Monday, blanks as `null`. */
export function monthGrid(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d += 1) {
    cells.push(new Date(Date.UTC(year, month, d)).toISOString().slice(0, 10));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** The month before or after (`{ year, month }`, month 0..11). */
export function shiftMonth(
  year: number,
  month: number,
  by: number,
): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month + by, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

/* ---------------------------------------------------------------- bounds */

/**
 * A day that can be picked between `min` and `max` (both kept, either may be missing). A bound with
 * a time (`YYYY-MM-DDTHH:MM`) counts here by its day only: the time is the time sheet's business.
 */
export function dayInRange(iso: string, min?: string | null, max?: string | null): boolean {
  const lo = min ? min.slice(0, 10) : null;
  const hi = max ? max.slice(0, 10) : null;
  return (!lo || iso >= lo) && (!hi || iso <= hi);
}

/** Whether the month `by` away from the one shown still has a day between `min` and `max`. */
export function monthOpen(
  year: number,
  month: number,
  by: number,
  min?: string | null,
  max?: string | null,
): boolean {
  const there = shiftMonth(year, month, by);
  const after = shiftMonth(year, month, by + 1);
  const first = `${there.year}-${pad(there.month + 1)}-01`;
  const last = addDays(`${after.year}-${pad(after.month + 1)}-01`, -1);
  const lo = min ? min.slice(0, 10) : null;
  const hi = max ? max.slice(0, 10) : null;
  return (!hi || first <= hi) && (!lo || last >= lo);
}

/* ---------------------------------------------------------------- times */

/** The 24 hours of the time sheet. */
export const HOURS: readonly number[] = Array.from({ length: 24 }, (_, h) => h);

/** The minutes the time sheet offers (`step` 15 gives 0, 15, 30, 45); a step is 1 to 60. */
export function minuteSlots(step: number): number[] {
  const s = Math.min(60, Math.max(1, Math.floor(step) || 1));
  return Array.from({ length: Math.ceil(60 / s) }, (_, i) => i * s);
}

/** A day at an hour and minute, as `YYYY-MM-DDTHH:MM` (the website's datetime-local value). */
export function withTime(day: string, hour: number, minute: number): string {
  return `${day}T${pad(hour)}:${pad(minute)}`;
}

/** "14:30". */
export function clockOf(hour: number, minute: number): string {
  return `${pad(hour)}:${pad(minute)}`;
}

/**
 * The parts of `YYYY-MM-DD`, `YYYY-MM-DDTHH:MM` or `YYYY-MM-DD HH:MM` (hour and minute are null
 * without a time); null for anything else, or for a day or time that does not exist.
 */
export function splitDateTime(
  value: string | null | undefined,
): { day: string; hour: number | null; minute: number | null } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec((value ?? "").trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (addDays(day, 0) !== day) return null;
  if (m[4] === undefined) return { day, hour: null, minute: null };
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  if (hour > 23 || minute > 59) return null;
  return { day, hour, minute };
}

/**
 * Whether a day at `hour:minute` lies between `min` and `max` (both kept). A bound that is only a
 * day leaves every time of that day open.
 */
export function slotOpen(
  day: string,
  hour: number,
  minute: number,
  min?: string | null,
  max?: string | null,
): boolean {
  const at = withTime(day, hour, minute);
  const lo = min ? (min.length > 10 ? withTimeOf(min) : `${min.slice(0, 10)}T00:00`) : null;
  const hi = max ? (max.length > 10 ? withTimeOf(max) : `${max.slice(0, 10)}T23:59`) : null;
  return (!lo || at >= lo) && (!hi || at <= hi);
}

/** Whether an hour of a day still has an open minute (of the sheet's `step`). */
export function hourOpen(
  day: string,
  hour: number,
  step: number,
  min?: string | null,
  max?: string | null,
): boolean {
  return minuteSlots(step).some((m) => slotOpen(day, hour, m, min, max));
}

/**
 * A day of the sheet that can be picked: between `min` and `max`, and with a time sheet (`step`
 * minutes), only when that day still has an open time (today late at night may have none left).
 */
export function dayOpen(
  iso: string,
  min?: string | null,
  max?: string | null,
  step?: number,
): boolean {
  if (!dayInRange(iso, min, max)) return false;
  if (step === undefined) return true;
  const edge = iso === min?.slice(0, 10) || iso === max?.slice(0, 10);
  return !edge || HOURS.some((h) => hourOpen(iso, h, step, min, max));
}

/** A bound with a time written either way ("2026-10-20 14:30") as `YYYY-MM-DDTHH:MM`. */
function withTimeOf(value: string): string {
  return `${value.slice(0, 10)}T${value.slice(11, 16)}`;
}

/* ---------------------------------------------------------------- the phone's clock */

/** The phone's day of a moment (local time), as `YYYY-MM-DD`. */
export function localDay(at: Date): string {
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** The phone's day and time of a moment (local time), as `YYYY-MM-DDTHH:MM`. */
export function localDateTime(at: Date): string {
  return withTime(localDay(at), at.getHours(), at.getMinutes());
}
