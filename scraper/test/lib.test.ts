import { describe, expect, it } from 'vitest';
import { parseRobots, robotsAllows } from '../lib/http.ts';
import { addDays, inferYear, instantToIso, localToIso, naiveLocalToIso, normalizeIso, parseClock, rangeDays } from '../lib/time.ts';
import { cleanTitle, normTitle, titleCase } from '../lib/titles.ts';
import { mergeScreenings } from '../merge.ts';
import { makeScreening } from '../lib/source.ts';

describe('time', () => {
  it('uses PST in winter and PDT in summer', () => {
    expect(localToIso('2026-12-07', 19, 0)).toBe('2026-12-07T19:00:00-08:00');
    expect(localToIso('2026-07-04', 21, 30)).toBe('2026-07-04T21:30:00-07:00');
  });
  it('handles the DST switch days', () => {
    expect(localToIso('2026-03-08', 1, 30)).toBe('2026-03-08T01:30:00-08:00');
    expect(localToIso('2026-03-08', 19, 0)).toBe('2026-03-08T19:00:00-07:00');
    expect(localToIso('2026-11-01', 19, 0)).toBe('2026-11-01T19:00:00-08:00');
  });
  it('converts instants and other offsets to LA wall time', () => {
    expect(instantToIso(1796686200000)).toBe('2026-12-07T15:30:00-08:00');
    expect(normalizeIso('2026-12-03T00:00:00+00:00')).toBe('2026-12-02T16:00:00-08:00');
    expect(naiveLocalToIso('2026-12-07T19:00:00')).toBe('2026-12-07T19:00:00-08:00');
  });
  it('parses clock strings', () => {
    expect(parseClock('7:30 PM')).toEqual({ h: 19, m: 30 });
    expect(parseClock('7pm')).toEqual({ h: 19, m: 0 });
    expect(parseClock('10:30am')).toEqual({ h: 10, m: 30 });
    expect(parseClock('12:00 PM')).toEqual({ h: 12, m: 0 });
    expect(parseClock('12:15am')).toEqual({ h: 0, m: 15 });
    expect(parseClock('4:10', true)).toEqual({ h: 16, m: 10 });
  });
  it('infers the year across New Year', () => {
    expect(inferYear(1, 5, '2026-12-20')).toBe('2027-01-05');
    expect(inferYear(12, 30, '2027-01-02')).toBe('2026-12-30');
    expect(inferYear(12, 7, '2026-12-02')).toBe('2026-12-07');
  });
  it('builds ranges', () => {
    expect(rangeDays({ from: '2026-12-30', to: addDays('2026-12-30', 3) })).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
});

describe('titles', () => {
  it('title-cases shouted titles only', () => {
    expect(titleCase('IT HAPPENED ONE NIGHT')).toBe('It Happened One Night');
    expect(titleCase("BLUEBEARD'S EIGHTH WIFE")).toBe("Bluebeard's Eighth Wife");
    expect(titleCase('GOODBYE, 20TH CENTURY!')).toBe('Goodbye, 20th Century!');
    expect(titleCase('DETECTIVE BUREAU 2-3: GO TO HELL BASTARDS!')).toBe('Detective Bureau 2-3: Go to Hell Bastards!');
    expect(titleCase('Focker-in-Law')).toBe('Focker-in-Law');
  });
  it('moves format suffixes into formats', () => {
    expect(cleanTitle('The Girl with the Dragon Tattoo in 35mm')).toMatchObject({ title: 'The Girl with the Dragon Tattoo', formats: ['35mm'] });
    expect(cleanTitle('Nirvanna the Band the Show the Movie the 35mm print')).toMatchObject({ title: 'Nirvanna the Band the Show the Movie', formats: ['35mm'] });
    expect(cleanTitle('The Host – New 4K Restoration')).toMatchObject({ title: 'The Host', formats: ['4K restoration'] });
  });
  it('strips Tasveer metadata and Q&A suffixes', () => {
    expect(cleanTitle('Josephine (2026, US, English)')).toMatchObject({ title: 'Josephine', tags: [] });
    expect(cleanTitle('Queering India (India, 2026) with post-film Q&A')).toMatchObject({ title: 'Queering India', tags: ['Q&A'] });
  });
  it('matches the same film across spellings', () => {
    expect(normTitle('Focker In-Law')).toBe(normTitle('Focker-in-Law'));
    expect(normTitle('The Apple')).toBe('apple');
    expect(normTitle('Amélie')).toBe('amelie');
    expect(cleanTitle('The Hunger Games: SotR').title).toBe('The Hunger Games: Sunrise on the Reaping');
  });
});

describe('robots', () => {
  const r = parseRobots('User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nCrawl-delay: 10\nDisallow: /graphql\nDisallow: /*/checkout\nAllow: /wp/wp-admin/admin-ajax.php\nDisallow: /wp/wp-admin/');
  it('reads the * group', () => {
    expect(r.crawlDelayMs).toBe(10_000);
    expect(robotsAllows(r, '/movie/josephine/')).toBe(true);
    expect(robotsAllows(r, '/graphql')).toBe(false);
    expect(robotsAllows(r, '/foo/checkout')).toBe(false);
    expect(robotsAllows(r, '/wp/wp-admin/admin-ajax.php')).toBe(true);
    expect(robotsAllows(r, '/wp/wp-admin/x')).toBe(false);
  });
});

describe('merge', () => {
  const base = { theaterId: 'tasveer', ticketUrl: 'x', sourceUrl: 'x' };
  it('drops second-hand rows on days a first-party source covered', () => {
    const rows = [
      makeScreening({ ...base, source: 'tasveer', rawTitle: 'Josephine', start: '2026-12-04T16:55:00-08:00' }),
      makeScreening({ ...base, source: 'cinemaclock-tasveer', rawTitle: 'Josephine', start: '2026-12-04T16:55:00-08:00' }),
      makeScreening({ ...base, source: 'cinemaclock-tasveer', rawTitle: 'Some Other', start: '2026-12-04T19:00:00-08:00' }),
      makeScreening({ ...base, source: 'cinemaclock-tasveer', rawTitle: 'Josephine', start: '2026-12-07T16:55:00-08:00' }),
    ];
    const out = mergeScreenings(rows, new Set(['cinemaclock-tasveer']));
    expect(out.map((r) => `${r.source} ${r.start.slice(0, 10)}`)).toEqual(['tasveer 2026-12-04', 'cinemaclock-tasveer 2026-12-07']);
  });
  it('unions tags when two sources list the same screening', () => {
    const a = makeScreening({ ...base, theaterId: 'siff-film-center', source: 'siff', rawTitle: 'Fargo', start: '2026-12-16T19:15:00-08:00' });
    const b = makeScreening({ ...base, theaterId: 'siff-film-center', source: 'grand-illusion', rawTitle: 'Fargo in 35mm', start: '2026-12-16T19:15:00-08:00', tags: ['Grand Illusion pop-up'] });
    const out = mergeScreenings([a, b], new Set());
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ formats: ['35mm'], tags: ['Grand Illusion pop-up'] });
  });
});
