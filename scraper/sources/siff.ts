import * as cheerio from 'cheerio';
import type { Screening } from '../../shared/types.ts';
import { absUrl, makeScreening, type Source } from '../lib/source.ts';
import { instantToIso, inRange, rangeDays } from '../lib/time.ts';

const BASE = 'https://www.siff.net';
export const siffDayUrl = (date: string) => `${BASE}/calendar?view=list&date=${date}`;

export function siffVenue(venueName: string): string | null {
  const v = venueName.toLowerCase();
  if (v.startsWith('siff cinema uptown')) return 'siff-uptown';
  if (v.startsWith('siff cinema downtown')) return 'siff-downtown';
  if (v.startsWith('siff film center')) return 'siff-film-center';
  return null;
}

/** "Hungary | 1988 | 116 min. | Béla Tarr" → "Béla Tarr · 1988 · 116 min" */
export function siffInfo(meta: string): string | undefined {
  const parts = meta.split('|').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return undefined;
  const year = parts.find((p) => /^\d{4}$/.test(p));
  const mins = parts.find((p) => /\d+\s*min/.test(p))?.replace(/\.$/, '');
  const director = parts.length >= 4 ? parts[parts.length - 1] : undefined;
  return [director, year, mins].filter(Boolean).join(' · ') || undefined;
}

export function parseSiff(html: string, pageUrl: string): Screening[] {
  const $ = cheerio.load(html);
  const out: Screening[] = [];
  $('.item').each((_, item) => {
    const $item = $(item);
    const link = $item.find('.small-copy h3 a').first();
    const rawTitle = link.text().trim();
    const href = link.attr('href');
    if (!rawTitle || !href) return;
    const filmUrl = absUrl(href, BASE);

    let title = rawTitle;
    const tags: string[] = [];
    // Series: "/programs-and-events/<series>/<film>" with title "Series Name: Film".
    const series = /^\/programs-and-events\/[^/]+\/[^/]+/.test(new URL(filmUrl).pathname);
    const colon = rawTitle.indexOf(': ');
    if (series && colon > 0) {
      tags.push(rawTitle.slice(0, colon).trim());
      title = rawTitle.slice(colon + 2).trim();
    }
    const info = siffInfo($item.find('p.meta').first().text().replace(/\s+/g, ' '));

    $item.find('[data-screening]').each((_, a) => {
      let d: { Showtime?: string; VenueName?: string; EventName?: string };
      try {
        d = JSON.parse($(a).attr('data-screening') ?? '');
      } catch {
        return;
      }
      const ms = /\d+/.exec(d.Showtime ?? '')?.[0];
      const theaterId = siffVenue(d.VenueName ?? '');
      if (!ms || !theaterId) return;
      out.push(makeScreening({
        source: 'siff', theaterId, rawTitle: title, start: instantToIso(Number(ms)),
        ticketUrl: filmUrl, sourceUrl: pageUrl, tags, info,
      }));
    });
  });
  return out;
}

export const siff: Source = {
  id: 'siff',
  name: 'SIFF calendar',
  url: `${BASE}/calendar`,
  theaterIds: ['siff-uptown', 'siff-downtown', 'siff-film-center'],
  usuallyBusy: 30,
  async scrape(range, http) {
    const out: Screening[] = [];
    for (const date of rangeDays(range)) {
      const url = siffDayUrl(date);
      out.push(...parseSiff(await http.text(url), url).filter((s) => inRange(s.start.slice(0, 10), range)));
    }
    return out;
  },
};
