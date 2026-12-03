import * as cheerio from 'cheerio';
import type { Screening } from '../../shared/types.ts';
import { makeScreening, type Source } from '../lib/source.ts';
import { inRange, localToIso, monthNumber, parseClock, ymd } from '../lib/time.ts';

const BASE = 'https://grandillusioncinema.org';
export const giMonthUrl = (yyyyMm: string) => `${BASE}/calendar/?month=${yyyyMm}`;
export const giFilmUrl = (id: string) => `${BASE}/?p=${id}`;

/** Partner venues, matched against the "Screening location:" text. */
const VENUES: Array<[RegExp, string]> = [
  [/siff film center/i, 'siff-film-center'],
  [/siff cinema uptown|\buptown\b/i, 'siff-uptown'],
  [/siff cinema downtown/i, 'siff-downtown'],
  [/northwest film forum|\bnwff\b/i, 'nwff'],
  [/\bbeacon\b/i, 'beacon'],
  [/tasveer|ark lodge/i, 'tasveer'],
  [/majestic bay/i, 'majestic-bay'],
];

export function giVenue(location: string): string | null {
  for (const [re, id] of VENUES) if (re.test(location)) return id;
  return null;
}

/** Month grid → film IDs with the dates they appear on. */
export function parseGiMonth(html: string): Map<string, string[]> {
  const $ = cheerio.load(html);
  const films = new Map<string, string[]>();
  $('li.day').each((_, li) => {
    const full = $(li).find('.date-display--day__full').text().trim(); // "Monday, December 7, 2026"
    const m = /([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/.exec(full);
    if (!m) return;
    const date = ymd(Number(m[3]), monthNumber(m[1]!), Number(m[2]));
    $(li).find('button.film[data-filmid]').each((_, b) => {
      const id = $(b).attr('data-filmid')!;
      films.set(id, [...(films.get(id) ?? []), date]);
    });
  });
  return films;
}

/** Film page → screenings, filed under the partner venue. */
export function parseGiFilm(html: string, pageUrl: string): Screening[] {
  const $ = cheerio.load(html);
  const card = $('.film-card').first();
  const rawTitle = card.find('.film-card--title').text().trim();
  const filmUrl = card.find('.film-card--title a').attr('href') ?? pageUrl;
  const infoLines = card.find('.film-card--film-info > div').map((_, d) => $(d).text().replace(/\s+/g, ' ').trim()).get();
  // ["David Fincher · 2011", "158min · 35mm"]
  const formats: string[] = [];
  const infoBits: string[] = [];
  for (const line of infoLines) {
    for (const bit of line.split('·').map((b) => b.trim()).filter(Boolean)) {
      if (/^(35|70|16)\s?mm$/i.test(bit)) formats.push(bit.replace(/\s/g, '').toLowerCase());
      else if (/^dcp$|^digital$/i.test(bit)) continue;
      else infoBits.push(bit.replace(/^(\d+)\s*min$/i, '$1 min'));
    }
  }
  const ticket = card.find('.film-card--buy-tickets a').attr('href') ?? filmUrl;
  const location = card.find('.film-card--screenings p').filter((_, p) => /screening location/i.test($(p).text()))
    .first().text().replace(/^\s*screening location:\s*/i, '').replace(/\s+/g, ' ').trim();
  const venueId = giVenue(location);

  const out: Screening[] = [];
  card.find('li.screening').each((_, li) => {
    // "Monday, Dec 7, 2026, 7:00pm"
    const m = /([A-Za-z]{3,})\.?\s+(\d{1,2}),\s+(\d{4}),\s+(.+)$/.exec($(li).text().trim());
    if (!m) return;
    const date = ymd(Number(m[3]), monthNumber(m[1]!), Number(m[2]));
    const { h, m: min } = parseClock(m[4]!);
    out.push(makeScreening({
      source: 'grand-illusion',
      theaterId: venueId ?? 'grand-illusion',
      rawTitle, start: localToIso(date, h, min),
      ticketUrl: ticket, sourceUrl: filmUrl,
      formats, tags: ['Grand Illusion pop-up'],
      info: infoBits.join(' · ') || undefined,
      note: venueId ? undefined : location ? `At ${location.split(/[–—(]/)[0]!.trim()}` : undefined,
    }));
  });
  return out;
}

export const grandIllusion: Source = {
  id: 'grand-illusion',
  name: 'Grand Illusion calendar',
  url: `${BASE}/calendar/`,
  theaterIds: ['grand-illusion'],
  usuallyBusy: 3,
  async scrape(range, http) {
    const months = [...new Set([range.from.slice(0, 7), range.to.slice(0, 7)])];
    const ids = new Set<string>();
    for (const mo of months) {
      for (const [id, dates] of parseGiMonth(await http.text(giMonthUrl(mo)))) {
        if (dates.some((d) => inRange(d, range))) ids.add(id);
      }
    }
    const out: Screening[] = [];
    for (const id of ids) {
      out.push(...parseGiFilm(await http.text(giFilmUrl(id)), giFilmUrl(id)));
    }
    return out.filter((s) => inRange(s.start.slice(0, 10), range));
  },
};
