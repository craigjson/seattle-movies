import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Screening, Theater } from '../../shared/types.ts';
import {
  dayFromHash, defaultDay, filterRows, formatClock, groupByFilm, matchesTerms, searchTerms, todayInSeattle,
} from '../lib.ts';

const DAYS = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08',
  '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'];

describe('days', () => {
  it('defaults to the next Monday', () => {
    expect(defaultDay(DAYS, '2026-12-02')).toBe('2026-12-07');
    expect(defaultDay(DAYS, '2026-12-07')).toBe('2026-12-07'); // it's Monday: tonight
    expect(defaultDay(DAYS, '2026-12-08')).toBe('2026-12-14');
    expect(defaultDay(DAYS, '2026-12-15')).toBe('2026-12-15'); // no Monday left: first remaining day
  });
  it('reads shareable hashes', () => {
    expect(dayFromHash('#2026-12-14', DAYS)).toBe('2026-12-14');
    expect(dayFromHash('#2027-01-01', DAYS)).toBeUndefined();
    expect(dayFromHash('#nonsense', DAYS)).toBeUndefined();
  });
  it('knows the date in Seattle, not UTC', () => {
    expect(todayInSeattle(new Date('2026-12-08T06:30:00Z'))).toBe('2026-12-07'); // 10:30 pm Monday in Seattle
  });
  it('formats clock times', () => {
    expect(formatClock('2026-12-07T19:05:00-08:00')).toEqual({ time: '7:05', ap: 'pm' });
    expect(formatClock('2026-12-07T00:15:00-08:00')).toEqual({ time: '12:15', ap: 'am' });
    expect(formatClock('2026-12-07T12:00:00-08:00')).toEqual({ time: '12:00', ap: 'pm' });
  });
});

describe('search', () => {
  it('ignores filler words', () => {
    expect(searchTerms('Beacon Cinema')).toEqual(['beacon']);
    expect(searchTerms('the Crest theater')).toEqual(['crest']);
    expect(searchTerms('SIFF Film Center')).toEqual(['siff']);
  });
  it('matches word starts, accent-insensitive', () => {
    expect(matchesTerms(['beacon'], 'Blindfold Cinema The Beacon Columbia City')).toBe(true);
    expect(matchesTerms(['bela'], 'Damnation Béla Tarr')).toBe(true);
    expect(matchesTerms(['eacon'], 'The Beacon')).toBe(false);
    expect(matchesTerms(['hunger', 'games'], 'The Hunger Games: Sunrise on the Reaping')).toBe(true);
  });
});

describe('on the real Dec 7 data', () => {
  const root = path.resolve(import.meta.dirname, '../..');
  // Uses the committed data snapshot when present.
  let screenings: Screening[] = [];
  let theaters = new Map<string, Theater>();
  try {
    const meta = JSON.parse(readFileSync(path.join(root, 'data/meta.json'), 'utf8'));
    theaters = new Map(meta.theaters.map((t: Theater) => [t.id, t]));
    screenings = JSON.parse(readFileSync(path.join(root, 'data/days/2026-12-07.json'), 'utf8')).screenings;
  } catch { /* data not scraped yet */ }

  it.skipIf(!screenings.length)('“Beacon Cinema” finds The Beacon', () => {
    const rows = filterRows(screenings, theaters, { eve: true, kind: 'all', q: 'Beacon Cinema' });
    expect(new Set(rows.map((r) => r.theaterId))).toEqual(new Set(['beacon']));
  });
  it.skipIf(!screenings.length)('groups one film across theaters by normalized title', () => {
    const rows = filterRows(screenings, theaters, { eve: false, kind: 'all', q: '' });
    const films = groupByFilm(rows, 'wide');
    const focker = films.find((f) => f.key === 'focker in law')!;
    expect(focker.places.map((p) => p.theater.id)).toEqual(expect.arrayContaining(['crest', 'amc-pacific-place']));
    expect(focker.title).toBe('Focker-in-Law');
  });
  it.skipIf(!screenings.length)('after-5 filter drops matinees', () => {
    const rows = filterRows(screenings, theaters, { eve: true, kind: 'rep', q: '' });
    expect(rows.every((r) => r.start.slice(11, 16) >= '17:00')).toBe(true);
    expect(rows.every((r) => r.theater.kind === 'rep')).toBe(true);
  });
});
