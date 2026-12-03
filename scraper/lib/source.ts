import { createHash } from 'node:crypto';
import type { Screening } from '../../shared/types.ts';
import type { Http } from './http.ts';
import type { DateRange } from './time.ts';
import { cleanTitle } from './titles.ts';

export interface Source {
  id: string;
  name: string;
  /** Public page for this source (shown in the site footer). */
  url: string;
  theaterIds: string[];
  /** Third-party listing. Its rows only fill theater-days that no first-party source covered. */
  secondHand?: boolean;
  /** Below this many screenings in a 14-day window, zero results count as suspicious. */
  usuallyBusy?: number;
  scrape(range: DateRange, http: Http): Promise<Screening[]>;
}

export function screeningId(theaterId: string, start: string, normTitle: string): string {
  return createHash('sha1').update(`${theaterId}|${start}|${normTitle}`).digest('hex').slice(0, 12);
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

export interface ScreeningInput {
  source: string;
  theaterId: string;
  rawTitle: string;
  start: string;
  ticketUrl: string;
  sourceUrl: string;
  formats?: string[];
  tags?: string[];
  info?: string;
  note?: string;
  /** Use this display title instead of the cleaned raw title. */
  titleOverride?: string;
}

export function makeScreening(x: ScreeningInput): Screening {
  const cleaned = cleanTitle(x.titleOverride ?? x.rawTitle);
  const s: Screening = {
    id: screeningId(x.theaterId, x.start, cleaned.normTitle),
    theaterId: x.theaterId,
    title: cleaned.title,
    normTitle: cleaned.normTitle,
    start: x.start,
    formats: uniq([...cleaned.formats, ...(x.formats ?? [])]),
    tags: uniq([...(x.tags ?? []), ...cleaned.tags]),
    ticketUrl: x.ticketUrl,
    sourceUrl: x.sourceUrl,
    source: x.source,
  };
  if (x.info) s.info = x.info;
  if (x.note) s.note = x.note;
  return s;
}

/** Drop exact duplicates (same id), keeping the first. */
export function dedupe(list: Screening[]): Screening[] {
  const seen = new Set<string>();
  return list.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}

export const absUrl = (href: string, base: string) => new URL(href, base).toString();
