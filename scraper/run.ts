// npm run scrape [-- --only=siff,nwff] [--strict]
// Scrapes every source for today + 13 days, writes data/days/*.json and data/meta.json.
// A failing source keeps its previous rows and is marked "error". A usually-busy source that
// suddenly returns nothing keeps its previous rows and is marked "empty". Both are listed in
// .scrape-report.md; with --strict the process exits 1 when there is anything to report.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DayFile, Meta, Screening, SourceMeta } from '../shared/types.ts';
import { Http } from './lib/http.ts';
import type { Source } from './lib/source.ts';
import { addDays, type DateRange, inRange, rangeDays, todayLA } from './lib/time.ts';
import { mergeScreenings } from './merge.ts';
import { SOURCES } from './sources/index.ts';
import { THEATERS } from './theaters.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'data');
const DAYS = path.join(DATA, 'days');
const DAYS_AHEAD = 14;

async function readJson<T>(file: string): Promise<T | null> {
  try { return JSON.parse(await readFile(file, 'utf8')) as T; } catch { return null; }
}

async function previousRows(): Promise<Screening[]> {
  const files = await readdir(DAYS).catch(() => [] as string[]);
  const rows: Screening[] = [];
  for (const f of files.filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x))) {
    rows.push(...((await readJson<DayFile>(path.join(DAYS, f)))?.screenings ?? []));
  }
  return rows;
}

interface Outcome { source: Source; rows: Screening[]; meta: SourceMeta; alert?: string }

async function runSource(src: Source, range: DateRange, http: Http, prevRows: Screening[], prevMeta?: SourceMeta): Promise<Outcome> {
  const now = new Date().toISOString();
  const prevMine = prevRows.filter((r) => r.source === src.id && inRange(r.start.slice(0, 10), range));
  const base = { id: src.id, name: src.name, url: src.url, theaterIds: src.theaterIds, lastRun: now, ...(src.secondHand ? { secondHand: true } : {}) };
  const t0 = Date.now();
  try {
    const rows = await src.scrape(range, http);
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (rows.length === 0) {
      const wasBusy = (prevMeta?.count ?? 0) >= Math.max(1, Math.floor((src.usuallyBusy ?? 0) / 2));
      console.log(`  ${src.id}: 0 screenings (${secs}s)${wasBusy ? ' ⚠ usually busy, keeping previous data' : ''}`);
      return {
        source: src,
        rows: wasBusy ? prevMine : [],
        meta: { ...base, status: 'empty', lastSuccess: prevMeta?.lastSuccess ?? null, count: wasBusy ? prevMine.length : 0 },
        alert: wasBusy ? `**${src.name}** returned 0 screenings (previous run: ${prevMeta?.count}). Kept previous data.` : undefined,
      };
    }
    console.log(`  ${src.id}: ${rows.length} screenings (${secs}s)`);
    return { source: src, rows, meta: { ...base, status: 'ok', lastSuccess: now, count: rows.length } };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(`  ${src.id}: ERROR ${msg} — keeping ${prevMine.length} previous rows`);
    return {
      source: src,
      rows: prevMine,
      meta: { ...base, status: 'error', lastSuccess: prevMeta?.lastSuccess ?? null, count: prevMine.length, error: msg.slice(0, 300) },
      alert: `**${src.name}** failed: \`${msg.slice(0, 300)}\`. Kept ${prevMine.length} previous screenings.`,
    };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',');
  const strict = args.includes('--strict');
  const today = process.env.SCRAPE_TODAY ?? todayLA();
  const range: DateRange = { from: today, to: addDays(today, DAYS_AHEAD - 1) };
  console.log(`Scraping ${range.from} → ${range.to}`);

  const prevMeta = await readJson<Meta>(path.join(DATA, 'meta.json'));
  const prevRows = await previousRows();
  const http = new Http();
  const selected = only ? SOURCES.filter((s) => only.includes(s.id)) : SOURCES;

  const outcomes = await Promise.all(SOURCES.map((src) => {
    const pm = prevMeta?.sources.find((s) => s.id === src.id);
    if (!selected.includes(src)) {
      // Not run this time: carry forward previous rows and status untouched.
      const rows = prevRows.filter((r) => r.source === src.id && inRange(r.start.slice(0, 10), range));
      const meta: SourceMeta = pm ?? { id: src.id, name: src.name, url: src.url, theaterIds: src.theaterIds, status: 'error', lastRun: '', lastSuccess: null, count: 0, error: 'never run' };
      return Promise.resolve<Outcome>({ source: src, rows, meta });
    }
    return runSource(src, range, http, prevRows, pm);
  }));

  const secondHand = new Set(SOURCES.filter((s) => s.secondHand).map((s) => s.id));
  const merged = mergeScreenings(outcomes.flatMap((o) => o.rows), secondHand);

  await mkdir(DAYS, { recursive: true });
  const generatedAt = new Date().toISOString();
  const days = rangeDays(range);
  for (const date of days) {
    const file: DayFile = { date, generatedAt, screenings: merged.filter((s) => s.start.slice(0, 10) === date) };
    await writeFile(path.join(DAYS, `${date}.json`), JSON.stringify(file, null, 1) + '\n');
  }
  // Drop day files that have fallen out of the window.
  for (const f of await readdir(DAYS)) {
    const d = f.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}\.json$/.test(f) && !days.includes(d)) await rm(path.join(DAYS, f));
  }

  const meta: Meta = { generatedAt, days, theaters: THEATERS, sources: outcomes.map((o) => o.meta) };
  await writeFile(path.join(DATA, 'meta.json'), JSON.stringify(meta, null, 1) + '\n');

  const alerts = outcomes.map((o) => o.alert).filter(Boolean) as string[];
  const report = [
    `# Scrape report ${generatedAt}`, '',
    `Range ${range.from} → ${range.to}; ${merged.length} screenings after merge.`, '',
    ...(alerts.length ? ['## Problems', '', ...alerts.map((a) => `- ${a}`), ''] : ['No problems.', '']),
    '## Sources', '', '| source | status | count |', '|---|---|---|',
    ...outcomes.map((o) => `| ${o.meta.id} | ${o.meta.status} | ${o.meta.count} |`),
  ].join('\n');
  await writeFile(path.join(ROOT, '.scrape-report.md'), report + '\n');

  console.log(`\nWrote ${days.length} day files, ${merged.length} screenings. ${http.log.length} HTTP requests.`);
  if (alerts.length) {
    console.log(`\n${alerts.length} problem(s):\n${alerts.map((a) => ` - ${a}`).join('\n')}`);
    if (strict) process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
