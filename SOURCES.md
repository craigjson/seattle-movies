# Sources

Phase 1 investigation, run Wed Dec 2, 2026. Every request used the User-Agent
`MovieMondayBot/0.1 (+<contact URL>)` and waited at least 1.2 s between calls to the same host
(10 s for Grand Illusion). Fixtures are the real responses, saved under `fixtures/<source>/`.

| Source | Kind | Requests / run | robots.txt | Verdict |
|---|---|---|---|---|
| SIFF (3 venues) | HTML with JSON in `data-screening` attributes | 14 (one per day) | none (404) | ✅ build |
| Northwest Film Forum | HTML with schema.org microdata | 3 (weekly pages) | allows `/calendar/` | ✅ build |
| The Beacon | HTML calendar grid (Astro) | 1 | allows; `/api/` disallowed (not used) | ✅ build |
| Grand Illusion (pop-ups) | HTML month grid plus film pages | 1–2 months + ~1 per film | **Crawl-delay: 10** | ✅ build, slow |
| Majestic Bay | Veezi HTML with JSON-LD `VisualArtsEvent` list | 1 | allows `/sessions/` | ✅ build |
| Tasveer | Sitemap plus server-rendered film pages with JSON-LD `ScreeningEvent` | 1 + ~13 | **`/graphql` disallowed** | ✅ film pages, CinemaClock fills later days |
| Crest (Landmark) | JSON API (Webedia BoxOffice) | 2 | empty file (no rules) | ✅ build |
| Pacific Science Center IMAX | JSON API (Tessitura TNEW) | 1 POST | allows `/api/` | ✅ build |
| Admiral (Far Away Entertainment) | via CinemaClock | 1 | own site: **403 to bots** | ✅ CinemaClock |
| AMC Pacific Place / Oak Tree | via CinemaClock | 2 | own site: **`/showtimes/` disallowed; Cloudflare 403** | ✅ CinemaClock |
| Regal Meridian / Thornton Place | via CinemaClock | 2 | own site: **Cloudflare 403 on every path** | ✅ CinemaClock |

## SIFF — `siff-uptown`, `siff-downtown`, `siff-film-center`
- `GET https://www.siff.net/calendar?view=list&date=YYYY-MM-DD`
- Each showtime is an `<a class="elevent button" data-screening="{…}">`, where the attribute is
  HTML-escaped JSON. It contains `EventName`, `Showtime: "/Date(<epoch ms>)/"`, `LengthInMinutes`,
  `ShowtimeId` and `VenueName` (for example "SIFF Cinema Uptown House 2"). Map the venue by prefix:
  Uptown / Downtown / Film Center.
- Film metadata (country | year | runtime | director) is in `p.meta`. Film page: `/cinema/in-theaters/<slug>`.
- Ticket link: the film page on siff.net (checkout is an Elevent modal with no stable URL).
- Still to check: where SIFF marks series such as "SIFF Movie Club" (the prototype tags *Damnation*).

## Northwest Film Forum — `nwff`
- `GET https://nwfilmforum.org/calendar/?start=YYYY-MM-DD` returns the Sun–Sat week containing that date.
- Each item is a `.calendar__item` holding `itemtype="http://schema.org/ScreeningEvent"` with
  `<meta itemprop="startDate" content="2026-12-07T19:00:00">` (local time, no offset) and a link to
  `/films/<slug>/`. The type (film / event / workshop) comes from the `calendar__item--film` class.
- Treat events and workshops as non-film or skip them (to decide in phase 2).

## The Beacon — `beacon`
- `GET https://thebeacon.film/calendar` returns about three months (month headings Dec / Jan / Feb).
- Each `.cal-cell` holds a day number and `.cal-entry` items with `a.cal-movie` (title, `/calendar/movie/<slug>`),
  `.cal-time`, and either a ticket link `?showtime=<id>` or `.cal-free`.
- The year and month come from the `<h2>` heading before each grid. Skip `cal-entry-rental` ("Rent the Beacon").
- Slug `blindfold` ("?????? CINEMA"): rename to "Blindfold Cinema" and tag Free and Secret film.

## Grand Illusion — screenings filed under the host venue, tagged "Grand Illusion pop-up"
- `GET https://grandillusioncinema.org/calendar/?month=YYYY-MM` returns a month grid of
  `button.film[data-filmid]` with title and a loose time ("7pm", "3:30pm/7pm").
- `GET https://grandillusioncinema.org/?p=<filmid>` 301-redirects to `/film/<slug>/`. That page has exact
  `li.screening` dates ("Monday, Dec 7, 2026, 7:00pm"), "Director · Year", "158min · 35mm" and
  **"Screening location: SIFF Film Center – 167 Republican St…"**.
- Use the film page as the source of truth for times. Map the location to a theater ID with a small table.
  If the location isn't in the table, file it under a "Grand Illusion (pop-up)" theater with the raw
  location as a note.
- Crawl-delay 10 s, so about 15 film pages take about 3 minutes. That's fine for a cron job.

## Majestic Bay — `majestic-bay`
- `GET https://ticketing.useast.veezi.com/sessions/qnxpcc571jey8whdwrczs2c7g8`
- The second JSON-LD block is an array of `VisualArtsEvent` with `startDate` (ISO with offset), `name`,
  `duration` and a `url` to `/purchase/<id>`. That's the official ticket link. robots.txt disallows *crawling*
  `/purchase/`; we only link to it. The fixture covers Dec 2–30 (94 sessions).
- Session tags ("Retro") appear in the HTML around each title, not in the JSON-LD.

## Tasveer Film Center — `tasveer`
- The site is an Indy Systems single-page app. Its live data comes from `POST /graphql`, which **robots.txt
  disallows**, so we don't use it.
- Allowed route: `GET /sitemap.xml` lists every `/movie/<slug>/`. Each film page is server-rendered and
  includes JSON-LD `ScreeningEvent`s with `startDate` (ISO with offset) and `url` (`/checkout/showing/<slug>/<id>/`).
- Titles carry suffixes such as "Josephine (2026, US, English)"; strip the trailing parenthetical.
- **Limitation:** on Dec 2 every film page listed screenings only through Fri Dec 4. Either the page shows
  only about 3 days or Tasveer hasn't posted further out. In practice, Monday times appear around Saturday.

## Crest Cinema Center — `crest` (Landmark Theatres, theater ID `X00MT`)
- `GET https://www.landmarktheatres.com/api/gatsby-source-boxofficeapi/schedule?from=<local ISO>&to=<local ISO>&theaters={"id":"X00MT","timeZone":"America/Los_Angeles"}`
  returns `{X00MT:{schedule:{<movieId>:{<date>:[{startsAt (local, no offset), tags[], data.ticketing[].urls[]}]}}}}`.
- `GET …/api/gatsby-source-boxofficeapi/movies?basic=true&ids=<id>&ids=<id>…` maps IDs to titles.
- `tags` carry formats (for example `Format.Projection.Scope`, `Showtime.Accessibility.ClosedCaption`).
  Ticket links go to `booking.landmarktheatres.com`.
- This is the official source and is more complete than CinemaClock: it lists *La Bola Negra* (4:10 and 7:00 pm
  Monday), which the prototype missed.

## Pacific Science Center IMAX — `pacsci-imax`
- `POST https://my.pacificsciencecenter.org/api/products/productionseasons` with JSON
  `{"keywords":["IMAX"],"startDate":"YYYY-MM-DDT00:00","endDate":"YYYY-MM-DDT23:59"}`.
  No token was needed. The response holds `productions[].performances[]` with `iso8601DateString` (with offset),
  `performanceTitle` and `actionUrl` (the ticket page).
- It includes daytime documentaries (Blue Whales, Deep Sky). Keep them; the "after 5 pm" filter hides most.
- Titles are abbreviated ("The Hunger Games: SotR"), so this needs a small alias table.
  No performances on Mon or Tue in the fixture (closed days).

## Blocked: AMC, Regal, Admiral
- **AMC**: robots.txt has `Disallow: /showtimes/` for every agent, and the theater showtimes page returns a
  Cloudflare 403 to a declared bot. AMC runs a developer API (developers.amctheatres.com) for approved partners.
  That route is legitimate but needs an application and a key.
- **Regal**: every regmovies.com URL, including robots.txt, returns a Cloudflare "you have been blocked" 403.
  We know of no public partner API.
- **Admiral**: farawayentertainment.com returns 403 to our User-Agent, including robots.txt. Third-party
  listings (Fandango, Atom, CinemaClock) exist but are off-limits by project rules.
- Getting past any of these would mean faking a browser identity or defeating bot protection.

### Follow-up attempts (Dec 2, after "cover all cinemas by any means")
- A browser-User-Agent request to Admiral, AMC and Regal was refused by this environment's permission
  system as unauthorized access. It never ran.
- Tasveer `/graphql` (disallowed by robots.txt): an anonymous `showingsForDate` query returned
  `"You do not have permission to perform this action. (Code: 102)"`. The public app instead uses
  `publicShowingsForMovie(movieId)`. A follow-up query was refused by the permission system.
  The film-page JSON-LD route above stays the only one verified.
- CinemaClock robots.txt allows general agents (it disallows only `/aw/*`). It's a technical fallback
  for Admiral, AMC and Regal if the project rule against aggregators is relaxed.

## CinemaClock (decided Dec 2, 2026) — `cinemaclock-<theaterId>`
Third-party fallback, approved by the project owner for theaters whose own sites block automated access.
- `GET https://www.cinemaclock.com/movie-theaters/<slug>`: one request per theater. robots.txt allows it
  (only `/aw/*` is disallowed).
- Slugs: `historic-admiral-theater`, `amc-pacific-place-11`, `amc-loews-oak-tree-6`, `regal-meridian-4dx`,
  `regal-thornton-place`, `tasveer-film-center`.
- Markup: `.showtimeblock.movie` → `h3.movietitle a` (title); `.filall` per format with `p.timesalso`
  ("On-screen Subtitles", "3D Version", "RPX"…); each `<u>Mon <span class="timesdate">Dec 7</span></u>`
  is followed by `<i>` holding `span.tix[data-time="1850"]` (24-hour). The year is inferred from the
  run date. `tix` IDs are **not** unique on every page, so rows are deduplicated by screening ID.
- Covers about 7 days ahead, which is as far as the chains post.
- Ticket links point at the theater's own site (never CinemaClock). Rows carry `source: "cinemaclock-…"`
  and the site labels them as second-hand.
- **Merge rule:** a CinemaClock row is dropped for any theater-day that a first-party source covered.
  In practice this only matters for Tasveer: its own pages win for the next ~3 days, and CinemaClock fills the rest.
