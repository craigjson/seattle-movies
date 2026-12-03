// CinemaClock: third-party listings, used only where the theater's own site blocks
// automated access (AMC, Regal, Admiral) or posts too few days ahead (Tasveer).
// Ticket links always point at the theater's own site, never CinemaClock.
import * as cheerio from 'cheerio';
import type { Screening } from '../../shared/types.ts';
import { dedupe, makeScreening, type Source } from '../lib/source.ts';
import { inferYear, inRange, localToIso, monthNumber, todayLA } from '../lib/time.ts';
import { theater } from '../theaters.ts';

const BASE = 'https://www.cinemaclock.com';
export const cinemaclockUrl = (slug: string) => `${BASE}/movie-theaters/${slug}`;

const FORMAT_LABELS: Array<[RegExp, string]> = [
  [/subtitle/i, 'subtitled'],
  [/\b3D\b/i, '3D'],
  [/IMAX/i, 'IMAX'],
  [/70\s?mm/i, '70mm'],
  [/35\s?mm/i, '35mm'],
  [/Dolby\s+Cinema/i, 'Dolby Cinema'],
  [/\b4DX\b/i, '4DX'],
  [/ScreenX/i, 'ScreenX'],
  [/\bRPX\b/i, 'RPX'],
];

export function cinemaclockFormats(label: string): string[] {
  return FORMAT_LABELS.filter(([re]) => re.test(label)).map(([, f]) => f);
}

/** `ref` (YYYY-MM-DD) anchors the year, since dates read "Mon Dec 7". */
export function parseCinemaclock(html: string, theaterId: string, pageUrl: string, ref: string): Screening[] {
  const $ = cheerio.load(html);
  const ticketUrl = theater(theaterId).url;
  const out: Screening[] = [];
  $('.showtimeblock.movie').each((_, block) => {
    const $b = $(block);
    const rawTitle = $b.find('h3.movietitle a').first().text().trim();
    if (!rawTitle) return;
    $b.find('.filall').each((_, fil) => {
      const $f = $(fil);
      const formats = cinemaclockFormats($f.find('p.timesalso').text().replace(/\s+/g, ' '));
      $f.find('u').each((_, u) => {
        const dm = /([A-Za-z]{3})\s+(\d{1,2})/.exec($(u).find('.timesdate').text());
        if (!dm) return;
        const date = inferYear(monthNumber(dm[1]!), Number(dm[2]), ref);
        $(u).next('i').find('.tix[data-time]').each((_, t) => {
          const hhmm = $(t).attr('data-time') ?? '';
          if (!/^\d{3,4}$/.test(hhmm)) return;
          const h = Math.floor(Number(hhmm) / 100);
          const m = Number(hhmm) % 100;
          // data-time can run past midnight (e.g. 2430) for late shows.
          const start = h >= 24 ? localToIso(nextDay(date), h - 24, m) : localToIso(date, h, m);
          out.push(makeScreening({
            source: `cinemaclock-${theaterId}`, theaterId, rawTitle, start,
            ticketUrl, sourceUrl: pageUrl, formats,
          }));
        });
      });
    });
  });
  // tix ids are not unique on every page; dedupe on theater + start + film instead.
  return dedupe(out);
}

function nextDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function cinemaclockSource(theaterId: string, slug: string, usuallyBusy: number): Source {
  const url = cinemaclockUrl(slug);
  return {
    id: `cinemaclock-${theaterId}`,
    name: `${theater(theaterId).name} via CinemaClock`,
    url,
    theaterIds: [theaterId],
    secondHand: true,
    usuallyBusy,
    async scrape(range, http) {
      return parseCinemaclock(await http.text(url), theaterId, url, todayLA())
        .filter((s) => inRange(s.start.slice(0, 10), range));
    },
  };
}

export const cinemaclockSources: Source[] = [
  cinemaclockSource('admiral', 'historic-admiral-theater', 20),
  cinemaclockSource('amc-pacific-place', 'amc-pacific-place-11', 50),
  cinemaclockSource('amc-oak-tree', 'amc-loews-oak-tree-6', 30),
  cinemaclockSource('regal-meridian', 'regal-meridian-4dx', 50),
  cinemaclockSource('regal-thornton', 'regal-thornton-place', 50),
  cinemaclockSource('tasveer', 'tasveer-film-center', 5),
];
