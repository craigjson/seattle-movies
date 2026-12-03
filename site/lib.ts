// Pure helpers for the site (no DOM), unit-tested in site/test.
import type { Screening, Theater, TheaterKind } from '../shared/types.ts';

export const CUTOFF_MIN = 17 * 60;

/** Minutes after local midnight, read from the ISO wall time ("2026-12-07T19:30:00-08:00"). */
export const minutesOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));

export function todayInSeattle(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Days still in the future (or today), in order. */
export const upcoming = (days: string[], today: string) => days.filter((d) => d >= today).sort();

/** Default day: the first Monday from today on (today if it's Monday), else the first day available. */
export function defaultDay(days: string[], today: string): string | undefined {
  const list = upcoming(days, today);
  return list.find((d) => weekday(d) === 1) ?? list[0];
}

/** Parse "#2026-12-14" into a date if it's one of the available days. */
export function dayFromHash(hash: string, days: string[]): string | undefined {
  const m = /^#?(\d{4}-\d{2}-\d{2})$/.exec(hash.trim());
  return m && days.includes(m[1]!) ? m[1] : undefined;
}

export function formatClock(iso: string): { time: string; ap: 'am' | 'pm' } {
  let h = Number(iso.slice(11, 13));
  const m = iso.slice(14, 16);
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return { time: `${h}:${m}`, ap };
}

// ---------- search ----------

/** Words that say nothing about which film or theater you mean. */
const FILLER = new Set([
  'the', 'a', 'an', 'at', 'in', 'of', 'and', '&',
  'cinema', 'cinemas', 'theater', 'theaters', 'theatre', 'theatres', 'movie', 'movies',
  'film', 'films', 'center', 'centre', 'showtimes', 'showtime', 'house',
]);

export const fold = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function searchTerms(q: string): string[] {
  return fold(q).split(' ').filter((w) => w && !FILLER.has(w));
}

/** Every remaining term must appear as the start of some word in the haystack. */
export function matchesTerms(terms: string[], haystack: string): boolean {
  if (!terms.length) return true;
  const words = ` ${fold(haystack)}`;
  return terms.every((t) => words.includes(` ${t}`));
}

export function haystackFor(s: Screening, t: Theater): string {
  return [s.title, t.name, t.hood, ...s.tags, ...s.formats].join(' ');
}

// ---------- filtering & grouping ----------

export interface Filters { eve: boolean; kind: 'all' | TheaterKind; q: string }

export interface Row extends Screening { theater: Theater }

export function filterRows(screenings: Screening[], theaters: Map<string, Theater>, f: Filters): Row[] {
  const terms = searchTerms(f.q);
  const out: Row[] = [];
  for (const s of screenings) {
    const theater = theaters.get(s.theaterId);
    if (!theater) continue;
    if (f.eve && minutesOf(s.start) < CUTOFF_MIN) continue;
    if (f.kind !== 'all' && theater.kind !== f.kind) continue;
    if (!matchesTerms(terms, haystackFor(s, theater))) continue;
    out.push({ ...s, theater });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export interface TheaterGroup { theater: Theater; rows: Row[]; secondHand: boolean }
export interface FilmGroup {
  key: string;
  title: string;
  info?: string;
  tags: string[];
  first: number;
  places: TheaterGroup[];
}

const isSecondHand = (r: Screening) => r.source.startsWith('cinemaclock');

/** Most common display title wins; first-party spellings break ties. */
function pickTitle(rows: Row[]): string {
  const score = new Map<string, number>();
  for (const r of rows) score.set(r.title, (score.get(r.title) ?? 0) + (isSecondHand(r) ? 1 : 1.5));
  return [...score.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
}

function byTheater(rows: Row[]): TheaterGroup[] {
  const m = new Map<string, TheaterGroup>();
  for (const r of rows) {
    const g = m.get(r.theaterId) ?? { theater: r.theater, rows: [], secondHand: false };
    g.rows.push(r);
    m.set(r.theaterId, g);
  }
  for (const g of m.values()) g.secondHand = g.rows.every(isSecondHand);
  return [...m.values()].sort((a, b) => a.rows[0]!.start.localeCompare(b.rows[0]!.start) || a.theater.name.localeCompare(b.theater.name));
}

export type SortKey = 'az' | 'early' | 'wide';

const sortTitle = (t: string) => t.replace(/^(the|a|an)\s+/i, '');

export function groupByFilm(rows: Row[], sort: SortKey): FilmGroup[] {
  const m = new Map<string, Row[]>();
  for (const r of rows) m.set(r.normTitle, [...(m.get(r.normTitle) ?? []), r]);
  const films: FilmGroup[] = [...m.entries()].map(([key, list]) => ({
    key,
    title: pickTitle(list),
    info: list.find((r) => r.info)?.info,
    tags: [...new Set(list.flatMap((r) => r.tags))],
    first: Math.min(...list.map((r) => minutesOf(r.start))),
    places: byTheater(list),
  }));
  const az = (a: FilmGroup, b: FilmGroup) => sortTitle(a.title).localeCompare(sortTitle(b.title));
  const cmp: Record<SortKey, (a: FilmGroup, b: FilmGroup) => number> = {
    az,
    early: (a, b) => a.first - b.first || az(a, b),
    wide: (a, b) => b.places.length - a.places.length || az(a, b),
  };
  return films.sort(cmp[sort]);
}

export interface TheaterFilms { title: string; key: string; tags: string[]; rows: Row[] }

export function filmsAtTheater(rows: Row[]): TheaterFilms[] {
  const m = new Map<string, Row[]>();
  for (const r of rows) m.set(r.normTitle, [...(m.get(r.normTitle) ?? []), r]);
  return [...m.entries()]
    .map(([key, list]) => ({ key, title: pickTitle(list), tags: [...new Set(list.flatMap((r) => r.tags))], rows: list }))
    .sort((a, b) => a.rows[0]!.start.localeCompare(b.rows[0]!.start) || a.title.localeCompare(b.title));
}

/** "2 hours ago", "yesterday", "3 days ago" */
export function relativeTime(iso: string, now = new Date()): string {
  const mins = Math.round((now.getTime() - Date.parse(iso)) / 60_000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
