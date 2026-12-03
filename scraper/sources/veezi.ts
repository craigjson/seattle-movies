import * as cheerio from 'cheerio';
import type { Screening } from '../../shared/types.ts';
import { makeScreening, type Source } from '../lib/source.ts';
import { inRange, normalizeIso } from '../lib/time.ts';

interface VeeziEvent { '@type'?: string; startDate?: string; name?: string; url?: string }

const FORMAT_ATTRS = /^(35mm|70mm|3d|imax|subtitled|open caption(?:ed)?)$/i;
const SKIP_ATTRS = /selling fast|sold out|few tickets/i;

/** Veezi session listing: JSON-LD for times + session attributes ("Retro") from the HTML. */
export function parseVeezi(html: string, pageUrl: string, theaterId: string, source: string): Screening[] {
  const $ = cheerio.load(html);

  const attrs = new Map<string, string[]>();
  $('ul.session-times li').each((_, li) => {
    const href = $(li).find('a').attr('href');
    if (!href) return;
    const list = $(li).find('.screen-attribute').map((_, s) => $(s).text().trim()).get().filter(Boolean);
    attrs.set(href, list);
  });

  const events: VeeziEvent[] = [];
  $('script[type="application/ld+json"]').each((_, s) => {
    try {
      const data = JSON.parse($(s).text());
      for (const e of Array.isArray(data) ? data : [data]) if (e?.startDate && e?.name) events.push(e);
    } catch { /* ignore malformed blocks */ }
  });

  return events.map((e) => {
    const extra = attrs.get(e.url ?? '') ?? [];
    return makeScreening({
      source, theaterId, rawTitle: e.name!, start: normalizeIso(e.startDate!),
      ticketUrl: e.url ?? pageUrl, sourceUrl: pageUrl,
      formats: extra.filter((a) => FORMAT_ATTRS.test(a)),
      tags: extra.filter((a) => !FORMAT_ATTRS.test(a) && !SKIP_ATTRS.test(a)),
      note: extra.some((a) => /sold out/i.test(a)) ? 'Sold out' : undefined,
    });
  });
}

const MAJESTIC = 'https://ticketing.useast.veezi.com/sessions/qnxpcc571jey8whdwrczs2c7g8';

export const majesticBay: Source = {
  id: 'majestic-bay',
  name: 'Majestic Bay (Veezi)',
  url: MAJESTIC,
  theaterIds: ['majestic-bay'],
  usuallyBusy: 20,
  async scrape(range, http) {
    return parseVeezi(await http.text(MAJESTIC), MAJESTIC, 'majestic-bay', 'majestic-bay')
      .filter((s) => inRange(s.start.slice(0, 10), range));
  },
};
