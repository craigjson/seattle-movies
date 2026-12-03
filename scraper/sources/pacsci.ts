import type { Screening } from '../../shared/types.ts';
import { makeScreening, type Source } from '../lib/source.ts';
import { inRange, normalizeIso } from '../lib/time.ts';

const HOST = 'https://my.pacificsciencecenter.org';
const API = `${HOST}/api/products/productionseasons`;
const PAGE = `${HOST}/events?k=imax`;

interface Performance {
  iso8601DateString?: string;
  performanceTitle?: string;
  actionUrl?: string;
  isPerformanceVisible?: boolean;
  performanceStatusMessage?: string;
}
interface Production { productionTitle?: string; performances?: Performance[] }
interface Response { productions?: Production[] }

export const pacsciBody = (from: string, to: string) =>
  JSON.stringify({ keywords: ['IMAX'], startDate: `${from}T00:00`, endDate: `${to}T23:59` });

export function parsePacsci(data: Response): Screening[] {
  const out: Screening[] = [];
  for (const prod of data.productions ?? []) {
    for (const p of prod.performances ?? []) {
      if (p.isPerformanceVisible === false || !p.iso8601DateString) continue;
      const title = p.performanceTitle || prod.productionTitle;
      if (!title) continue;
      out.push(makeScreening({
        source: 'pacsci', theaterId: 'pacsci-imax', rawTitle: title,
        start: normalizeIso(p.iso8601DateString),
        ticketUrl: p.actionUrl ?? PAGE, sourceUrl: PAGE, formats: ['IMAX'],
        note: /sold out/i.test(p.performanceStatusMessage ?? '') ? 'Sold out' : undefined,
      }));
    }
  }
  return out;
}

export const pacsci: Source = {
  id: 'pacsci',
  name: 'Pacific Science Center IMAX',
  url: PAGE,
  theaterIds: ['pacsci-imax'],
  usuallyBusy: 10,
  async scrape(range, http) {
    const data = await http.json<Response>(API, {
      method: 'POST',
      body: pacsciBody(range.from, range.to),
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', Referer: PAGE },
    });
    return parsePacsci(data).filter((s) => inRange(s.start.slice(0, 10), range));
  },
};
