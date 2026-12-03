import type { Screening } from '../../shared/types.ts';
import { makeScreening, type Source } from '../lib/source.ts';
import { addDays, inRange, naiveLocalToIso } from '../lib/time.ts';

const BASE = 'https://www.landmarktheatres.com';
const API = `${BASE}/api/gatsby-source-boxofficeapi`;

interface Showtime {
  startsAt: string;
  tags?: string[];
  isExpired?: boolean;
  data?: { ticketing?: Array<{ urls?: string[]; type?: string }> };
}
type ScheduleResponse = Record<string, { schedule?: Record<string, Record<string, Showtime[]>> }>;
interface Movie { id: string; title: string }

export function landmarkScheduleUrl(theaterCode: string, from: string, to: string): string {
  const q = new URLSearchParams({
    from: `${from}T03:00:00`,
    to: `${addDays(to, 1)}T03:00:00`,
    theaters: JSON.stringify({ id: theaterCode, timeZone: 'America/Los_Angeles' }),
  });
  return `${API}/schedule?${q}`;
}

export const landmarkMoviesUrl = (ids: string[]) =>
  `${API}/movies?basic=true&${ids.map((i) => `ids=${encodeURIComponent(i)}`).join('&')}`;

export function landmarkMovieIds(sched: ScheduleResponse, code: string): string[] {
  return Object.keys(sched[code]?.schedule ?? {});
}

function formatsFromTags(tags: string[]): string[] {
  const out: string[] = [];
  for (const t of tags) {
    if (/IMAX/i.test(t)) out.push('IMAX');
    else if (/\b3D\b/i.test(t)) out.push('3D');
    else if (/70mm/i.test(t)) out.push('70mm');
    else if (/35mm/i.test(t)) out.push('35mm');
    else if (/Subtitle/i.test(t)) out.push('subtitled');
  }
  return out;
}

export function parseLandmark(
  sched: ScheduleResponse, movies: Movie[], code: string, theaterId: string, sourceUrl: string,
): Screening[] {
  const titles = new Map(movies.map((m) => [String(m.id), m.title]));
  const out: Screening[] = [];
  for (const [movieId, byDate] of Object.entries(sched[code]?.schedule ?? {})) {
    const title = titles.get(movieId);
    if (!title) continue;
    for (const shows of Object.values(byDate)) {
      for (const st of shows) {
        const ticket = st.data?.ticketing?.find((t) => t.type === 'DESKTOP')?.urls?.[0]
          ?? st.data?.ticketing?.[0]?.urls?.[0] ?? sourceUrl;
        out.push(makeScreening({
          source: 'crest', theaterId, rawTitle: title, start: naiveLocalToIso(st.startsAt),
          ticketUrl: ticket, sourceUrl, formats: formatsFromTags(st.tags ?? []),
        }));
      }
    }
  }
  return out;
}

const CREST_CODE = 'X00MT';
const CREST_PAGE = `${BASE}/our-locations/x00mt-landmark-crest-cinema-center-shoreline/`;

export const crest: Source = {
  id: 'crest',
  name: 'Landmark Crest (Landmark Theatres)',
  url: CREST_PAGE,
  theaterIds: ['crest'],
  usuallyBusy: 20,
  async scrape(range, http) {
    const sched = await http.json<ScheduleResponse>(landmarkScheduleUrl(CREST_CODE, range.from, range.to));
    const ids = landmarkMovieIds(sched, CREST_CODE);
    if (!ids.length) return [];
    const movies = await http.json<Movie[]>(landmarkMoviesUrl(ids));
    return parseLandmark(sched, movies, CREST_CODE, 'crest', CREST_PAGE)
      .filter((s) => inRange(s.start.slice(0, 10), range));
  },
};
