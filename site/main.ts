import type { DayFile, Meta, SourceMeta, Theater, TheaterKind } from '../shared/types.ts';
import {
  CUTOFF_MIN, dayFromHash, defaultDay, filmsAtTheater, filterRows, formatClock, groupByFilm,
  minutesOf, relativeTime, type Row, type SortKey, todayInSeattle, upcoming, weekday,
} from './lib.ts';

// ---------- state ----------

type Theme = 'auto' | 'light' | 'dark';
interface Prefs { eve: boolean; view: 'film' | 'theater'; kind: 'all' | TheaterKind; sort: SortKey; theme: Theme }

const prefs: Prefs = { eve: true, view: 'film', kind: 'all', sort: 'az', theme: 'auto' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('mm-prefs') ?? '{}')); } catch { /* private mode */ }
const savePrefs = () => { try { localStorage.setItem('mm-prefs', JSON.stringify(prefs)); } catch { /* ignore */ } };

let query = '';
let meta: Meta | null = null;
let theaters = new Map<string, Theater>();
let days: string[] = [];
let current = '';
let dayData: DayFile | null = null;
const dayCache = new Map<string, Promise<DayFile>>();

// ---------- helpers ----------

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const KIND: Record<TheaterKind, string> = { rep: 'Rep & arthouse', hood: 'Neighborhood', plex: 'Multiplex' };
const HOT = /^(free|35mm|70mm|16mm|secret film|q&a)$/i;

const dateLabel = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });

function loadDay(d: string): Promise<DayFile> {
  let p = dayCache.get(d);
  if (!p) {
    p = fetch(`/data/days/${d}.json`, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<DayFile>;
    });
    p.catch(() => dayCache.delete(d));
    dayCache.set(d, p);
  }
  return p;
}

function sourcesFor(theaterId: string): SourceMeta[] {
  return meta?.sources.filter((s) => s.theaterIds.includes(theaterId)) ?? [];
}

// ---------- rendering pieces ----------

const tag = (t: string) => `<span class="tag${HOT.test(t) ? ' hot' : ''}">${esc(t)}</span>`;

function timeLink(r: Row): string {
  const { time, ap } = formatClock(r.start);
  const early = minutesOf(r.start) < CUTOFF_MIN;
  const fmt = r.formats.filter((f) => f !== '2D').join(', ');
  const extra = [fmt, r.note].filter(Boolean).join(' · ');
  const label = `${time} ${ap}${fmt ? `, ${fmt}` : ''} at ${r.theater.name}, tickets`;
  return `<a class="t${early ? ' early' : ''}" href="${esc(r.ticketUrl)}" target="_blank" rel="noopener" aria-label="${esc(label)}">${esc(time)}<small>${ap}</small>${extra ? `<i>${esc(extra)}</i>` : ''}</a>`;
}

const via = (secondHand: boolean) => secondHand ? ' <span class="via">via CinemaClock</span>' : '';

function renderFilms(rows: Row[]): string {
  return groupByFilm(rows, prefs.sort).map((f) => `<article class="film">
    <div><h2>${esc(f.title)}</h2>${f.info ? `<p class="meta">${esc(f.info)}</p>` : ''}<div>${f.tags.map(tag).join('')}</div></div>
    <ul class="where">${f.places.map((p) => `<li>
      <a class="vn" href="${esc(p.theater.url)}" target="_blank" rel="noopener">${esc(p.theater.name)}<small>${esc(p.theater.hood)}${via(p.secondHand)}</small></a>
      <span class="times">${p.rows.map(timeLink).join('')}</span></li>`).join('')}</ul>
  </article>`).join('');
}

function theaterEmptyMessage(t: Theater, anyThatDay: boolean): string {
  const srcs = sourcesFor(t.id);
  const broken = srcs.length > 0 && srcs.every((s) => s.status === 'error');
  if (broken) {
    const last = srcs.map((s) => s.lastSuccess).filter(Boolean).sort().pop();
    return `Couldn't read this theater's listings${last ? ` (last good update ${relativeTime(last)})` : ''}. Check their site.`;
  }
  if (!anyThatDay) return 'Nothing listed for this day (yet). Check their site.';
  return prefs.eve ? 'Nothing after 5 pm this day.' : 'Nothing matches.';
}

function renderTheaters(rows: Row[], allRows: DayFile['screenings']): string {
  const searching = query.trim().length > 0;
  return (meta?.theaters ?? []).filter((t) => prefs.kind === 'all' || t.kind === prefs.kind).map((t) => {
    const mine = rows.filter((r) => r.theaterId === t.id);
    const anyThatDay = allRows.some((s) => s.theaterId === t.id);
    if ((searching || t.id === 'grand-illusion') && !mine.length) return '';
    const secondHand = mine.length > 0 && mine.every((r) => r.source.startsWith('cinemaclock'));
    const body = mine.length
      ? `<ul>${filmsAtTheater(mine).map((f) => `<li><div><b>${esc(f.title)}</b> ${f.tags.map(tag).join('')}</div><span class="times">${f.rows.map(timeLink).join('')}</span></li>`).join('')}</ul>`
      : `<p class="pend">${esc(theaterEmptyMessage(t, anyThatDay))}</p>`;
    return `<section class="th"><div class="thh"><h2><a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.name)}</a></h2><span class="hood">${esc(t.hood)} · ${esc(KIND[t.kind])}${via(secondHand)}</span></div>${body}</section>`;
  }).join('');
}

function renderDays() {
  const today = todayInSeattle();
  $('#days').innerHTML = upcoming(days, today).map((d) => {
    const mon = weekday(d) === 1;
    const name = d === today ? 'Today' : dateLabel(d, { weekday: 'short' });
    const full = dateLabel(d, { weekday: 'long', month: 'long', day: 'numeric' });
    return `<a href="#${d}" class="${mon ? 'mon' : ''}" ${d === current ? 'aria-current="date"' : ''} aria-label="${esc(full)}${mon ? ' (Movie Monday)' : ''}"><small>${esc(name)}</small><b>${Number(d.slice(8))}</b></a>`;
  }).join('');
  $('#days [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function renderHeader(allRows: DayFile['screenings']) {
  const d = current;
  const title = dateLabel(d, { weekday: 'long', month: 'short', day: 'numeric' });
  $('#day').textContent = d === todayInSeattle() ? `Tonight · ${dateLabel(d, { month: 'short', day: 'numeric' })}` : title;
  document.title = `Movie ${dateLabel(d, { weekday: 'long' })} · ${dateLabel(d, { month: 'short', day: 'numeric' })} · Seattle showtimes`;

  const silent = (meta?.theaters ?? []).filter((t) => t.id !== 'grand-illusion' && !allRows.some((s) => s.theaterId === t.id));
  const errors = (meta?.sources ?? []).filter((s) => s.status === 'error');
  const bits: string[] = [];
  if (silent.length) {
    bits.push(silent.length <= 3
      ? `Nothing listed for ${silent.map((t) => t.name).join(', ')}.`
      : `${silent.length} theaters have nothing listed for this day yet${days.indexOf(d) >= 7 ? ' (the chains post about a week ahead)' : ''}.`);
  }
  if (errors.length) bits.push(`${errors.length} source${errors.length > 1 ? 's' : ''} couldn't be read this morning, so older times are shown for them.`);
  bits.push('Times change, so tap a showtime to confirm before you go.');
  const updated = meta ? relativeTime(meta.generatedAt) : '';
  $('#status').innerHTML = `${updated ? `<em>Updated ${esc(updated)}</em>` : ''}${esc(bits.join(' '))}`;
}

function render() {
  $$('[data-eve]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.eve === '1') === prefs.eve)));
  $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === prefs.view)));
  $$('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === prefs.kind)));
  const sort = $<HTMLSelectElement>('#sort');
  sort.value = prefs.sort;
  sort.hidden = prefs.view !== 'film';
  if (!dayData) return;

  const rows = filterRows(dayData.screenings, theaters, { eve: prefs.eve, kind: prefs.kind, q: query });
  const nf = new Set(rows.map((r) => r.normTitle)).size;
  const nt = new Set(rows.map((r) => r.theaterId)).size;
  $('#count').textContent = String(nf);
  $('#countlbl').textContent = `${nf === 1 ? 'film' : 'films'} ${prefs.eve ? 'after 5 pm' : 'all day'} · ${nt} ${nt === 1 ? 'theater' : 'theaters'}`;
  renderHeader(dayData.screenings);

  const html = prefs.view === 'film' ? renderFilms(rows) : renderTheaters(rows, dayData.screenings);
  $('#list').innerHTML = html || `<p class="empty">Nothing matches. Try “All day”, another theater type, or clear the search.</p>`;
}

function renderSources() {
  if (!meta) return;
  const label = { ok: 'up to date', empty: 'nothing listed', error: 'couldn’t read' } as const;
  $('#sources').innerHTML = meta.sources.map((s) => {
    const when = s.lastSuccess ? `updated ${relativeTime(s.lastSuccess)}` : 'never read';
    const what = s.status === 'ok' ? `${s.count} showtimes, ${when}` : `${label[s.status]}, ${when}`;
    return `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a> — <span class="st-${s.status}">${esc(what)}</span></li>`;
  }).join('');
  const t = new Date(meta.generatedAt).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('#updated').textContent = `Last refresh ${t} (Seattle time).`;
}

function applyTheme() {
  const root = document.documentElement;
  if (prefs.theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = prefs.theme;
  const name = { auto: 'Auto', light: 'Light', dark: 'Dark' }[prefs.theme];
  $('#themelbl').textContent = name;
  $('#theme').setAttribute('aria-label', `Color theme: ${name}. Change theme`);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',
    prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches) ? '#6a0d1a' : '#9b1426');
}

// ---------- navigation ----------

async function showDay(d: string) {
  current = d;
  renderDays();
  try {
    dayData = await loadDay(d);
    if (current !== d) return; // a newer pick won
    render();
  } catch {
    $('#list').innerHTML = '<p class="empty">That day’s showtimes didn’t load. Reload the page in a moment.</p>';
  }
  // Warm the cache for neighbors so the picker feels instant.
  const i = days.indexOf(d);
  for (const n of [days[i + 1], days[i - 1]]) if (n) loadDay(n).catch(() => {});
}

function route() {
  const today = todayInSeattle();
  const avail = upcoming(days, today);
  const fromHash = dayFromHash(location.hash, avail);
  const d = fromHash ?? defaultDay(days, today);
  if (!d) {
    $('#day').textContent = 'No showtimes yet';
    $('#list').innerHTML = '<p class="empty">The listings haven’t been refreshed in a while. Check back after tomorrow morning’s update.</p>';
    return;
  }
  if (location.hash && !fromHash) history.replaceState(null, '', location.pathname + location.search);
  void showDay(d);
}

// ---------- wiring ----------

$$('[data-eve]').forEach((b) => b.addEventListener('click', () => { prefs.eve = b.dataset.eve === '1'; savePrefs(); render(); }));
$$('[data-view]').forEach((b) => b.addEventListener('click', () => { prefs.view = b.dataset.view as Prefs['view']; savePrefs(); render(); }));
$$('[data-kind]').forEach((b) => b.addEventListener('click', () => { prefs.kind = b.dataset.kind as Prefs['kind']; savePrefs(); render(); }));
$('#sort').addEventListener('change', (e) => { prefs.sort = (e.target as HTMLSelectElement).value as SortKey; savePrefs(); render(); });
$('#q').addEventListener('input', (e) => { query = (e.target as HTMLInputElement).value; render(); });
$('#theme').addEventListener('click', () => {
  prefs.theme = ({ auto: 'light', light: 'dark', dark: 'auto' } as const)[prefs.theme];
  savePrefs();
  applyTheme();
});
window.addEventListener('hashchange', route);
applyTheme();

fetch('/data/meta.json', { cache: 'no-cache' })
  .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Meta>; })
  .then((m) => {
    meta = m;
    theaters = new Map(m.theaters.map((t) => [t.id, t]));
    days = [...m.days].sort();
    renderSources();
    route();
  })
  .catch(() => {
    $('#day').textContent = 'Couldn’t load showtimes';
    $('#list').innerHTML = '<p class="empty">The showtimes file didn’t load. Reload the page in a moment.</p>';
  });
