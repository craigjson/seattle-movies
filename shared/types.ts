// Data contract shared by the scraper (writes) and the site (reads).

export type TheaterKind = 'rep' | 'hood' | 'plex';

export interface Theater {
  id: string;
  name: string;
  hood: string;
  kind: TheaterKind;
  /** The theater's own site, used for "tickets" and "check times" links. */
  url: string;
}

export interface Screening {
  /** Stable across runs: hash of theaterId + start + normTitle. Safe key for future "I'm in" votes. */
  id: string;
  theaterId: string;
  title: string;
  /** Matching key across theaters: lowercase, no punctuation, no articles or format suffixes. */
  normTitle: string;
  /** ISO 8601 with offset, America/Los_Angeles. */
  start: string;
  formats: string[];
  tags: string[];
  /** Always the theater's own site (or its official ticketing vendor). */
  ticketUrl: string;
  /** The page the data was read from. */
  sourceUrl: string;
  /** Short film info such as "Béla Tarr · 1988 · 116 min". */
  info?: string;
  note?: string;
  /** Source module that produced this row (e.g. "siff", "cinemaclock"). */
  source: string;
}

export interface DayFile {
  date: string; // YYYY-MM-DD
  generatedAt: string;
  screenings: Screening[];
}

export type SourceStatus = 'ok' | 'empty' | 'error';

export interface SourceMeta {
  id: string;
  name: string;
  url: string;
  /** Third-party listing rather than the theater's own data. */
  secondHand?: boolean;
  theaterIds: string[];
  status: SourceStatus;
  lastRun: string;
  lastSuccess: string | null;
  count: number;
  error?: string;
}

export interface Meta {
  generatedAt: string;
  days: string[];
  theaters: Theater[];
  sources: SourceMeta[];
}
