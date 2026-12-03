import * as cheerio from 'cheerio';
import type { Screening } from '../../shared/types.ts';
import { absUrl, dedupe, makeScreening, type Source } from '../lib/source.ts';
import { addDays, dayOfWeek, inRange, naiveLocalToIso } from '../lib/time.ts';

const BASE = 'https://nwfilmforum.org';
export const nwffWeekUrl = (date: string) => `${BASE}/calendar/?start=${date}`;

export function parseNwff(html: string, pageUrl: string): Screening[] {
  const $ = cheerio.load(html);
  const out: Screening[] = [];
  $('.calendar__item').each((_, el) => {
    const $el = $(el);
    const cls = $el.attr('class') ?? '';
    const type = /calendar__item--(\w+)/.exec(cls)?.[1] ?? 'film';
    if (type === 'workshop') return; // classes, not screenings
    const start = $el.find('meta[itemprop="startDate"]').attr('content');
    const link = $el.find('a.calendar__item__link').first();
    const rawTitle = link.text().trim();
    const href = link.attr('href');
    if (!start || !rawTitle || !href) return;
    const tags: string[] = [];
    if (type === 'event') tags.push('Event');
    let title = rawTitle;
    // Series prefix, e.g. "SFCS at 10: Moonlight".
    const series = /^(SFCS at 10|Unstreamable|Evergreens|Trauma Bond|Moving History|Open Arthouse|Wednesday Trans Film|Animation Domination|Mourning Sickness|Waste Not|Truth to Fiction|The Disabled List):\s+(.+)$/i.exec(rawTitle);
    if (series) {
      tags.push(series[1]!);
      title = series[2]!;
    }
    const url = absUrl(href, BASE);
    out.push(makeScreening({
      source: 'nwff', theaterId: 'nwff', rawTitle: title, start: naiveLocalToIso(start),
      ticketUrl: url, sourceUrl: pageUrl, tags,
    }));
  });
  return out;
}

export const nwff: Source = {
  id: 'nwff',
  name: 'Northwest Film Forum calendar',
  url: `${BASE}/calendar/`,
  theaterIds: ['nwff'],
  usuallyBusy: 10,
  async scrape(range, http) {
    const out: Screening[] = [];
    // Pages are Sun–Sat weeks; step from the Sunday on or before range start.
    let week = addDays(range.from, -dayOfWeek(range.from));
    while (week <= range.to) {
      const url = nwffWeekUrl(week);
      out.push(...parseNwff(await http.text(url), url));
      week = addDays(week, 7);
    }
    return dedupe(out.filter((s) => inRange(s.start.slice(0, 10), range)));
  },
};
