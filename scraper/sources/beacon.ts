import * as cheerio from 'cheerio';
import type { Screening } from '../../shared/types.ts';
import { absUrl, makeScreening, type Source } from '../lib/source.ts';
import { inferYear, inRange, localToIso, monthNumber, parseClock, todayLA } from '../lib/time.ts';
import { titleCase } from '../lib/titles.ts';

const BASE = 'https://thebeacon.film';
const URL_ = `${BASE}/calendar`;

/** `ref` (YYYY-MM-DD) anchors the year, since the page shows month names only. */
export function parseBeacon(html: string, ref: string): Screening[] {
  const $ = cheerio.load(html);
  const out: Screening[] = [];
  $('section.cal-month').each((_, sec) => {
    const month = monthNumber($(sec).find('h2').first().text());
    $(sec).find('.cal-grid .cal-cell').not('.cal-cell-empty').each((_, cell) => {
      const day = Number($(cell).find('.cal-date').first().text().trim());
      if (!day) return;
      const date = inferYear(month, day, ref);
      $(cell).find('.cal-entry').each((_, entry) => {
        const $e = $(entry);
        if ($e.hasClass('cal-entry-rental')) return; // private rentals
        const a = $e.find('a.cal-movie').first();
        const href = a.attr('href') ?? '';
        let raw = a.text().trim();
        const time = $e.find('.cal-time').first().text().trim();
        if (!raw || !time) return;
        const { h, m } = parseClock(time);
        const tags: string[] = [];
        let note: string | undefined;
        let titleOverride: string | undefined;

        if (/\/calendar\/movie\/blindfold\b/.test(href)) {
          titleOverride = 'Blindfold Cinema';
          tags.push('Secret film');
          note = 'Title revealed at showtime';
        }
        const presents = /^(.+?)\s+PRESENTS:?\s+(.+)$/i.exec(raw);
        if (presents) {
          tags.push(titleCase(presents[1]!));
          raw = presents[2]!;
        }
        if ($e.find('.cal-free').length) tags.push('Free');
        if ($e.hasClass('sold-out')) note = note ? `${note} · Sold out` : 'Sold out';

        const ticket = $e.find('a.cal-ticket').attr('href');
        out.push(makeScreening({
          source: 'beacon', theaterId: 'beacon', rawTitle: raw, titleOverride,
          start: localToIso(date, h, m),
          ticketUrl: absUrl(ticket ?? href ?? '/calendar', BASE),
          sourceUrl: URL_, tags, note,
        }));
      });
    });
  });
  return out;
}

export const beacon: Source = {
  id: 'beacon',
  name: 'The Beacon calendar',
  url: URL_,
  theaterIds: ['beacon'],
  usuallyBusy: 10,
  async scrape(range, http) {
    return parseBeacon(await http.text(URL_), todayLA()).filter((s) => inRange(s.start.slice(0, 10), range));
  },
};
