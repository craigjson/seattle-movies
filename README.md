# Movie Monday · Seattle showtimes

A small static site that collects showtimes from Seattle's indie, rep, neighborhood and multiplex
theaters so a group of friends can plan a weekly Movie Monday. It refreshes itself every morning
and needs no server or database.

- **Scraper** (`scraper/`): TypeScript, `fetch` and `cheerio`. One module per source, deterministic
  parsing (no LLMs), and unit tests against saved real responses (`fixtures/`).
- **Data** (`data/`): `days/YYYY-MM-DD.json` for today plus 13 days, and `meta.json` with theaters and
  each source's status. A GitHub Action rewrites these daily and commits them.
- **Site** (`index.html`, `site/`): Vite and plain TypeScript, built to static files in `dist/` and
  published on GitHub Pages: **https://craigjson.github.io/seattle-movies/**

See [`SOURCES.md`](SOURCES.md) for how each theater is read and why.

## Run it locally

```sh
npm install
npm test             # parser + site logic tests (offline, uses fixtures/)
npm run scrape       # fetch live data into data/ (~2 min; Grand Illusion asks for 10 s between requests)
npm run dev          # site at http://localhost:5173 (reads data/ directly)
npm run build        # static site in dist/ (data/ copied to dist/data/)
```

Useful scrape flags:

```sh
npm run scrape -- --only=siff,beacon   # run some sources, keep the others' previous data
npm run scrape -- --strict             # exit 1 if a source failed or a busy source returned nothing
SCRAPE_TODAY=2026-12-07 npm run scrape # pretend "today" is another date
```

## How the daily update works

`.github/workflows/scrape.yml` runs at 12:30 UTC (4:30 am PST / 5:30 am PDT) and on demand from the
Actions tab ("Run workflow"):

1. Runs the parser tests. If they fail, nothing is scraped and an issue is opened.
2. Scrapes every source politely: it obeys robots.txt and Crawl-delay, sends at most one request per
   second per host, uses a User-Agent with a contact URL, and fetches each page once.
3. A source that errors keeps its previous screenings and is marked `error`. A source that is usually
   busy but suddenly returns zero keeps its previous screenings and is marked `empty`.
4. Commits `data/` if anything changed, then calls `pages.yml` to rebuild and publish the site.
5. On any problem it opens an issue labelled **scrape-alert**, or comments on the open one. When a
   later run is clean it closes that issue. Turn on GitHub notifications for the repo to get these
   by email.

GitHub pauses scheduled workflows on public repos after 60 days without repository activity. The
daily data commits normally keep it active, but if the site stops updating, check the Actions tab
for a "workflow disabled" banner and re-enable it.

## Deploy (GitHub Pages)

The site is published by `.github/workflows/pages.yml`, which builds `dist/` and deploys it to GitHub
Pages. It runs on every push to `main`, from the daily scrape, and on demand ("Run workflow").
Pages is set to **Source: GitHub Actions** (Settings → Pages).

- Built with relative URLs (`base: './'`), so it works under `/seattle-movies/` or on a custom domain.
- To use a custom domain, add it in Settings → Pages and point a DNS CNAME at `craigjson.github.io`.
- Pages lets browsers and its CDN cache files for up to 10 minutes. The site requests data with
  `cache: 'no-cache'`, so returning visitors revalidate and get the new times right after a deploy.

## Sharing a night

The site opens on the next Monday (or tonight, on a Monday), showing only showtimes after 5 pm. To
send friends a specific day, pick it and copy the URL, for example
`https://craigjson.github.io/seattle-movies/#2026-12-14`.

## Adding a theater

1. Add it to `scraper/theaters.ts` (`id`, `name`, `hood`, `kind: rep | hood | plex`, and `url` for its own site).
2. Write `scraper/sources/<name>.ts` exporting a `Source` with `scrape(range, http)`. Keep the
   parsing in an exported pure function so it can be tested.
3. Save a real response under `fixtures/<name>/` and add tests in `scraper/test/sources.test.ts`.
4. Register it in `scraper/sources/index.ts` and describe it in `SOURCES.md`.

## Data model

```ts
Theater   { id, name, hood, kind: 'rep' | 'hood' | 'plex', url }
Screening { id, theaterId, title, normTitle, start /* ISO 8601 with LA offset */, formats[], tags[],
            ticketUrl /* theater's own site */, sourceUrl, info?, note?, source }
```

`Screening.id` is a stable hash of theater, start time and normalized title. A future no-login
"I'm in" vote can key on it.
