import * as cheerio from 'cheerio';
import type { Screening } from '../../shared/types.ts';
import { makeScreening, type Source } from '../lib/source.ts';
import { inRange, normalizeIso } from '../lib/time.ts';

const BASE = 'https://filmcenter.tasveer.org';

/** Sitemap → film page URLs. */
export function parseTasveerSitemap(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+\/movie\/[^<\s]+)\s*<\/loc>/g)].map((m) => m[1]!);
}

type Node = Record<string, unknown>;

function* walk(x: unknown): Generator<Node> {
  if (Array.isArray(x)) for (const y of x) yield* walk(y);
  else if (x && typeof x === 'object') {
    yield x as Node;
    for (const v of Object.values(x)) if (v && typeof v === 'object') yield* walk(v);
  }
}

/** Server-rendered film page → its ScreeningEvents (JSON-LD). */
export function parseTasveerMovie(html: string, pageUrl: string): Screening[] {
  const $ = cheerio.load(html);
  const out: Screening[] = [];
  const seen = new Set<string>();
  $('script[type="application/ld+json"]').each((_, s) => {
    let data: unknown;
    try { data = JSON.parse($(s).text()); } catch { return; }
    for (const n of walk(data)) {
      if (n['@type'] !== 'ScreeningEvent' || typeof n.startDate !== 'string' || typeof n.name !== 'string') continue;
      const key = `${n.startDate}|${n.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(makeScreening({
        source: 'tasveer', theaterId: 'tasveer', rawTitle: n.name, start: normalizeIso(n.startDate),
        ticketUrl: typeof n.url === 'string' ? n.url : pageUrl, sourceUrl: pageUrl,
      }));
    }
  });
  return out;
}

export const tasveer: Source = {
  id: 'tasveer',
  name: 'Tasveer Film Center film pages',
  url: `${BASE}/home`,
  theaterIds: ['tasveer'],
  usuallyBusy: 5,
  async scrape(range, http) {
    const pages = parseTasveerSitemap(await http.text(`${BASE}/sitemap.xml`));
    const out: Screening[] = [];
    for (const url of pages) out.push(...parseTasveerMovie(await http.text(url), url));
    return out.filter((s) => inRange(s.start.slice(0, 10), range));
  },
};
