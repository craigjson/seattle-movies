// Parser tests against real responses saved on Wed Dec 2, 2026 (see SOURCES.md).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Screening } from '../../shared/types.ts';
import { parseBeacon } from '../sources/beacon.ts';
import { parseCinemaclock } from '../sources/cinemaclock.ts';
import { giVenue, parseGiFilm, parseGiMonth } from '../sources/grand-illusion.ts';
import { parseLandmark } from '../sources/landmark.ts';
import { parseNwff } from '../sources/nwff.ts';
import { parsePacsci } from '../sources/pacsci.ts';
import { parseSiff, siffInfo } from '../sources/siff.ts';
import { parseTasveerMovie, parseTasveerSitemap } from '../sources/tasveer.ts';
import { parseVeezi } from '../sources/veezi.ts';

const FIX = path.resolve(import.meta.dirname, '../../fixtures');
const read = (p: string) => readFileSync(path.join(FIX, p), 'utf8');
const json = (p: string) => JSON.parse(read(p));
const REF = '2026-12-02';

/** "HH:MM Title @theater" lines for one day, sorted, for readable assertions. */
const day = (rows: Screening[], date: string) =>
  rows.filter((r) => r.start.startsWith(date))
    .map((r) => `${r.start.slice(11, 16)} ${r.title} @${r.theaterId}`)
    .sort();

const allValid = (rows: Screening[]) => {
  for (const r of rows) {
    expect(r.start).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00-0[78]:00$/);
    expect(r.id).toMatch(/^[0-9a-f]{12}$/);
    expect(r.ticketUrl).toMatch(/^https:\/\//);
    expect(r.title.trim()).toBe(r.title);
    expect(r.normTitle).toMatch(/^[a-z0-9 ]+$/);
  }
};

describe('SIFF', () => {
  const rows = parseSiff(read('siff/calendar-2026-12-07.html'), 'https://www.siff.net/calendar?view=list&date=2026-12-07');
  it('reads every Monday screening with its venue', () => {
    allValid(rows);
    expect(day(rows, '2026-12-07')).toEqual([
      '15:30 Paper Tiger @siff-uptown',
      '15:45 Minotaur @siff-uptown',
      '16:00 Elsinore @siff-downtown',
      '16:15 Club Kid @siff-uptown',
      '18:30 Damnation @siff-uptown',
      '19:00 Elsinore @siff-downtown',
      '19:15 Minotaur @siff-uptown',
      '19:30 Wild Horse Nine @siff-uptown',
    ]);
  });
  it('splits series names into tags and builds film info', () => {
    const d = rows.find((r) => r.title === 'Damnation')!;
    expect(d.tags).toEqual(['SIFF Movie Club']);
    expect(d.info).toBe('Béla Tarr · 1988 · 116 min');
    expect(d.ticketUrl).toBe('https://www.siff.net/programs-and-events/siff-movie-club/damnation');
    expect(siffInfo('USA | 2026 | 114 min. | James Gray')).toBe('James Gray · 2026 · 114 min');
  });
});

describe('NWFF', () => {
  const rows = parseNwff(read('nwff/calendar-2026-12-07.html'), 'x');
  it('reads the week and Monday', () => {
    allValid(rows);
    expect(rows.length).toBeGreaterThanOrEqual(15);
    expect(day(rows, '2026-12-07')).toEqual(['19:00 The Apple @nwff', '19:30 Tokyo Godfathers @nwff']);
    expect(rows.find((r) => r.title === 'The Apple')!.ticketUrl).toBe('https://nwfilmforum.org/films/the-apple/');
  });
  it('splits the SFCS series prefix', () => {
    const m = rows.find((r) => r.title === 'Moonlight');
    expect(m?.tags).toContain('SFCS at 10');
  });
});

describe('Beacon', () => {
  const rows = parseBeacon(read('beacon/calendar.html'), REF);
  it('reads across the year boundary, skipping rentals', () => {
    allValid(rows);
    expect(rows.some((r) => /rent the beacon/i.test(r.title))).toBe(false);
    expect(rows.some((r) => r.start.startsWith('2027-01'))).toBe(true);
    expect(day(rows, '2026-12-07')).toEqual(['16:30 It Happened One Night @beacon', '19:30 Blindfold Cinema @beacon']);
  });
  it('renames the secret series and tags it free', () => {
    const b = rows.find((r) => r.title === 'Blindfold Cinema')!;
    expect(b.tags).toEqual(expect.arrayContaining(['Free', 'Secret film']));
  });
  it('turns "X PRESENTS Y" into a presenter tag', () => {
    const w = rows.find((r) => r.title === 'Walker')!;
    expect(w.tags).toContain('Seattle Against War');
    expect(w.start).toBe('2026-12-11T19:00:00-08:00');
  });
});

describe('Grand Illusion', () => {
  it('maps month grid film IDs to dates', () => {
    const m = parseGiMonth(read('grand-illusion/calendar-2026-12.html'));
    expect(m.get('7324')).toEqual(['2026-12-07', '2026-12-09']);
  });
  it('files film-page screenings under the host venue', () => {
    const rows = parseGiFilm(read('grand-illusion/film-7324.html'), 'x');
    allValid(rows);
    expect(rows.map((r) => r.start)).toEqual(['2026-12-07T19:00:00-08:00', '2026-12-09T19:00:00-08:00']);
    expect(rows[0]).toMatchObject({
      theaterId: 'siff-film-center', title: 'The Girl with the Dragon Tattoo',
      formats: ['35mm'], tags: ['Grand Illusion pop-up'], info: 'David Fincher · 2011 · 158 min',
    });
    expect(rows[0]!.ticketUrl).toMatch(/agileticketing\.net/);
  });
  it('knows partner venues', () => {
    expect(giVenue('SIFF Film Center – 167 Republican St, Seattle')).toBe('siff-film-center');
    expect(giVenue('Somewhere New, 123 Main St')).toBeNull();
  });
});

describe('Majestic Bay (Veezi)', () => {
  const rows = parseVeezi(read('majestic-bay/sessions.html'), 'x', 'majestic-bay', 'majestic-bay');
  it('reads about a month of sessions', () => {
    allValid(rows);
    expect(rows).toHaveLength(94);
    expect(day(rows, '2026-12-07')).toEqual([
      '15:30 The Hunger Games: Sunrise on the Reaping @majestic-bay',
      '15:45 Wildwood @majestic-bay',
      '16:00 Hexed @majestic-bay',
      '18:45 You Can See Everything @majestic-bay',
      '19:00 The Hunger Games: Sunrise on the Reaping @majestic-bay',
      '19:15 Hexed @majestic-bay',
    ]);
  });
  it('picks up session attributes as tags, but not "selling fast"', () => {
    const st = rows.find((r) => r.title === 'Star Trek: First Contact')!;
    expect(st.tags).toEqual(['Retro']);
  });
});

describe('Tasveer', () => {
  it('lists film pages from the sitemap', () => {
    const urls = parseTasveerSitemap(read('tasveer/sitemap.xml'));
    expect(urls).toHaveLength(12);
    expect(urls).toContain('https://filmcenter.tasveer.org/movie/josephine/');
  });
  it('reads JSON-LD screenings and cleans titles', () => {
    const rows = parseTasveerMovie(read('tasveer/movie-josephine.html'), 'https://filmcenter.tasveer.org/movie/josephine/');
    allValid(rows);
    expect(rows.map((r) => `${r.start} ${r.title}`)).toEqual([
      '2026-12-04T16:55:00-08:00 Josephine',
      '2026-12-04T19:20:00-08:00 Josephine',
    ]);
    expect(rows[0]!.ticketUrl).toBe('https://filmcenter.tasveer.org/checkout/showing/josephine/4438591/');
  });
});

describe('Crest (Landmark)', () => {
  const rows = parseLandmark(json('crest/schedule-2026-12-07.json'), json('crest/movies.json'), 'X00MT', 'crest', 'x');
  it('joins schedule and titles', () => {
    allValid(rows);
    expect(rows).toHaveLength(12);
    expect(day(rows, '2026-12-07').filter((l) => l >= '17')).toEqual([
      '19:00 La Bola Negra @crest',
      '19:10 Wild Horse Nine @crest',
      '19:20 Focker In-Law @crest',
      '19:30 Ray Gunn @crest',
    ]);
    expect(rows[0]!.ticketUrl).toMatch(/^https:\/\/booking\.landmarktheatres\.com\//);
  });
});

describe('Pacific Science Center', () => {
  const rows = parsePacsci(json('pacsci/productionseasons-imax.json'));
  it('reads IMAX performances with expanded titles', () => {
    allValid(rows);
    expect(rows.every((r) => r.formats.includes('IMAX'))).toBe(true);
    expect(day(rows, '2026-12-03')).toEqual([
      '12:45 Blue Whales: Return of the Giants @pacsci-imax',
      '14:15 Deep Sky @pacsci-imax',
      '16:00 The Hunger Games: Sunrise on the Reaping @pacsci-imax',
      '19:15 The Hunger Games: Sunrise on the Reaping @pacsci-imax',
    ]);
    expect(day(rows, '2026-12-07')).toEqual([]); // closed Mondays
  });
});

describe('CinemaClock', () => {
  it('reads AMC Pacific Place with formats, linking tickets to AMC', () => {
    const rows = parseCinemaclock(read('cinemaclock/amc-pacific-place-11.html'), 'amc-pacific-place', 'x', REF);
    allValid(rows);
    const mon = rows.filter((r) => r.start.startsWith('2026-12-07'));
    expect(mon).toHaveLength(25);
    expect(mon.find((r) => r.title === 'Elsinore' && r.start.includes('T16:10'))!.formats).toEqual(['subtitled']);
    expect(mon.find((r) => r.title === 'Hexed' && r.start.includes('T21:45'))!.formats).toEqual(['3D']);
    expect(rows.every((r) => r.ticketUrl.startsWith('https://www.amctheatres.com/'))).toBe(true);
  });
  it('reads Tasveer even though showtime ids repeat', () => {
    const rows = parseCinemaclock(read('cinemaclock/tasveer-film-center.html'), 'tasveer', 'x', REF);
    expect(rows).toHaveLength(42);
    expect(day(rows, '2026-12-07')).toEqual([
      '16:25 Wild Horse Nine @tasveer', '16:55 Josephine @tasveer',
      '19:05 Wild Horse Nine @tasveer', '19:20 Josephine @tasveer',
    ]);
  });
  it('reads Admiral and Regal Thornton Place', () => {
    const adm = parseCinemaclock(read('cinemaclock/historic-admiral-theater.html'), 'admiral', 'x', REF);
    expect(day(adm, '2026-12-07')).toHaveLength(8);
    const reg = parseCinemaclock(read('cinemaclock/regal-thornton-place.html'), 'regal-thornton', 'x', REF);
    expect(day(reg, '2026-12-07')).toHaveLength(23);
    expect(reg.some((r) => r.formats.includes('RPX'))).toBe(true);
  });
});
