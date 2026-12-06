// Game-day calendar. The close of game day D is 16:00 America/New_York on D (13:00 on NYSE early closes),
// converted to UTC with the runtime's IANA tzdata, so US/EU DST mismatch weeks come out right by construction.
// Weekends and NYSE holidays are Crypto Days: stocks are off, the close is still 16:00 NY.
import cal from "./nyse.json" with { type: "json" };

export const CALENDAR_VERSION = cal.version;
const TZ = cal.timezone;
const HOLIDAYS = cal.holidays as Record<string, string>;
const EARLY = cal.earlyCloses as Record<string, string>;

export class CalendarOutOfRangeError extends Error {}

export interface Session {
  /** YYYY-MM-DD, New York calendar date. */
  day: string;
  kind: "regular" | "early_close" | "crypto_day";
  reason: string | null;
  /** UTC epoch ms of the close. */
  closeAt: number;
  closeUtc: string;
  closeNewYork: string;
  closeParis: string;
  calendarVersion: string;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function parts(t: number, timeZone: string) {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" });
    fmtCache.set(timeZone, f);
  }
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(t))) o[p.type] = p.value;
  return o;
}

/** Offset of timeZone at instant t, in ms (local - UTC). */
function offsetMs(t: number, timeZone: string) {
  const p = parts(t, timeZone);
  return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) - Math.floor(t / 1000) * 1000;
}

/** UTC instant of a wall-clock time in timeZone. Close times (13:00/16:00) never fall in a DST gap. */
export function zonedToUtc(day: string, hhmm: string, timeZone = TZ): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const [hh, mm] = hhmm.split(":").map(Number) as [number, number];
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  const first = naive - offsetMs(naive, timeZone);
  return naive - offsetMs(first, timeZone);
}

export function localDate(t: number, timeZone = TZ): string {
  const p = parts(t, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

const localHm = (t: number, timeZone: string) => {
  const p = parts(t, timeZone);
  return `${p.hour}:${p.minute}`;
};

function assertInRange(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new RangeError(`bad day "${day}"`);
  if (!cal.years.includes(Number(day.slice(0, 4)))) throw new CalendarOutOfRangeError(`${day} is outside calendar ${cal.version} (${cal.years.join(", ")}): update src/calendar/nyse.json`);
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function session(day: string): Session {
  assertInRange(day);
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  let kind: Session["kind"] = "regular";
  let reason: string | null = null;
  if (dow === 0 || dow === 6) [kind, reason] = ["crypto_day", "weekend"];
  else if (HOLIDAYS[day]) [kind, reason] = ["crypto_day", `NYSE holiday: ${HOLIDAYS[day]}`];
  else if (EARLY[day]) [kind, reason] = ["early_close", `NYSE early close: ${EARLY[day]}`];
  const closeAt = zonedToUtc(day, kind === "early_close" ? cal.earlyClose : cal.regularClose);
  return {
    day,
    kind,
    reason,
    closeAt,
    closeUtc: new Date(closeAt).toISOString(),
    closeNewYork: localHm(closeAt, TZ),
    closeParis: localHm(closeAt, "Europe/Paris"),
    calendarVersion: cal.version,
  };
}

/** The game day an instant belongs to: the first close strictly after t. */
export function gameDayAt(t: number): Session {
  const today = session(localDate(t));
  return t < today.closeAt ? today : session(addDays(today.day, 1));
}

/** Session that was open just before `day` closed: bets for `day` open at the previous day's close. */
export function opensAt(day: string): number {
  return session(addDays(day, -1)).closeAt;
}

export const isStockTradable = (s: Session) => s.kind !== "crypto_day";
