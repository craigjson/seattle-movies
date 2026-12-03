// Time helpers pinned to America/Los_Angeles, independent of the machine's timezone.

export const TZ = 'America/Los_Angeles';

const offsetFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' });
const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Offset of LA at a given instant, as "-08:00" / "-07:00". */
export function laOffset(instant: Date): string {
  const name = offsetFmt.formatToParts(instant).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-08:00';
  const m = /GMT([+-]\d{2}):?(\d{2})?/.exec(name);
  return m ? `${m[1]}:${m[2] ?? '00'}` : '+00:00';
}

const offsetMinutes = (off: string) => {
  const sign = off.startsWith('-') ? -1 : 1;
  const [h, m] = off.slice(1).split(':').map(Number);
  return sign * ((h ?? 0) * 60 + (m ?? 0));
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Local LA wall time → ISO 8601 with the correct offset (handles DST). */
export function localToIso(date: string, hour: number, minute: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad date: ${date}`);
  if (!(hour >= 0 && hour < 24 && minute >= 0 && minute < 60)) throw new Error(`Bad time: ${hour}:${minute}`);
  const naive = Date.parse(`${date}T${pad(hour)}:${pad(minute)}:00Z`);
  // Guess with the offset at the naive instant, then correct once (enough for DST edges).
  let off = laOffset(new Date(naive));
  off = laOffset(new Date(naive - offsetMinutes(off) * 60_000));
  return `${date}T${pad(hour)}:${pad(minute)}:00${off}`;
}

/** Instant → ISO 8601 in LA wall time with offset. */
export function instantToIso(instant: Date | number): string {
  const d = typeof instant === 'number' ? new Date(instant) : instant;
  if (Number.isNaN(d.getTime())) throw new Error('Bad instant');
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00${laOffset(d)}`;
}

/** Normalize any ISO string with an offset (or Z) into LA wall time with offset. */
export function normalizeIso(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) throw new Error(`Bad ISO: ${iso}`);
  return instantToIso(t);
}

/** "YYYY-MM-DDTHH:MM[:SS]" without offset, read as LA local time. */
export function naiveLocalToIso(s: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(s);
  if (!m) throw new Error(`Bad local datetime: ${s}`);
  return localToIso(m[1]!, Number(m[2]), Number(m[3]));
}

export const isoDate = (iso: string) => iso.slice(0, 10);

export function todayLA(now = new Date()): string {
  return instantToIso(now).slice(0, 10);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayOfWeek(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export interface DateRange { from: string; to: string } // inclusive YYYY-MM-DD

export function rangeDays(r: DateRange): string[] {
  const out: string[] = [];
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) out.push(d);
  return out;
}

export const inRange = (date: string, r: DateRange) => date >= r.from && date <= r.to;

/**
 * Parse clock text: "7:30 PM", "7pm", "7:00pm", "10:30am", "19:30".
 * `defaultPm` handles listings that only mark am explicitly ("4:10" means 4:10 pm).
 */
export function parseClock(text: string, defaultPm = false): { h: number; m: number } {
  const m = /(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?\s*m?\.?/i.exec(text.trim());
  if (!m) throw new Error(`Bad clock: ${text}`);
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = m[3]?.toLowerCase();
  if (ap === 'p' && h < 12) h += 12;
  else if (ap === 'a' && h === 12) h = 0;
  else if (!ap && defaultPm && h < 12) h += 12;
  if (h > 23 || min > 59) throw new Error(`Bad clock: ${text}`);
  return { h, m: min };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "December" / "Dec" → 1..12 */
export function monthNumber(name: string): number {
  const i = MONTHS.indexOf(name.trim().slice(0, 3).toLowerCase());
  if (i < 0) throw new Error(`Bad month: ${name}`);
  return i + 1;
}

export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/**
 * Listings that omit the year ("Mon Dec 7"): pick the year that puts the date
 * nearest to `ref` (handles Dec → Jan rollover).
 */
export function inferYear(month: number, day: number, ref: string): string {
  const refY = Number(ref.slice(0, 4));
  const candidates = [refY - 1, refY, refY + 1].map((y) => ymd(y, month, day));
  const refT = Date.parse(ref);
  return candidates.reduce((best, c) =>
    Math.abs(Date.parse(c) - refT) < Math.abs(Date.parse(best) - refT) ? c : best);
}
