import type { Screening } from '../shared/types.ts';

/**
 * Combine rows from all sources:
 * - same id (same theater, start, film) → one row, tags and formats unioned, first-party wins;
 * - second-hand rows are dropped for any theater-day a first-party source covered.
 */
export function mergeScreenings(rows: Screening[], secondHandSources: Set<string>): Screening[] {
  const firstPartyDays = new Set<string>();
  for (const r of rows) {
    if (!secondHandSources.has(r.source)) firstPartyDays.add(`${r.theaterId}|${r.start.slice(0, 10)}`);
  }
  const kept = rows.filter((r) =>
    !secondHandSources.has(r.source) || !firstPartyDays.has(`${r.theaterId}|${r.start.slice(0, 10)}`));

  // First-party rows first so they win on conflicts.
  kept.sort((a, b) => Number(secondHandSources.has(a.source)) - Number(secondHandSources.has(b.source)));
  const byId = new Map<string, Screening>();
  for (const r of kept) {
    const prev = byId.get(r.id);
    if (!prev) {
      byId.set(r.id, { ...r, formats: [...r.formats], tags: [...r.tags] });
      continue;
    }
    prev.formats = [...new Set([...prev.formats, ...r.formats])];
    prev.tags = [...new Set([...prev.tags, ...r.tags])];
    prev.info ??= r.info;
    prev.note ??= r.note;
  }
  return [...byId.values()].sort((a, b) =>
    a.start.localeCompare(b.start) || a.theaterId.localeCompare(b.theaterId) || a.title.localeCompare(b.title));
}
