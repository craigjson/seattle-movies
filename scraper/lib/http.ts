// Polite HTTP client: descriptive User-Agent, robots.txt (incl. Crawl-delay),
// ≥1 s between requests per host, and each URL fetched at most once per run.

export const USER_AGENT =
  process.env.SCRAPER_USER_AGENT ??
  'MovieMondayBot/0.1 (+https://github.com/craigjson/seattle-movies; personal showtimes digest)';

const MIN_INTERVAL_MS = 1100;
const TIMEOUT_MS = 30_000;

interface Robots { disallow: string[]; allow: string[]; crawlDelayMs: number }

export class RobotsDisallowed extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Parse the `User-agent: *` group (and any group naming our bot). */
export function parseRobots(text: string, agent = 'moviemondaybot'): Robots {
  const groups: Array<{ agents: string[]; rules: Array<[string, string]> }> = [];
  let cur: { agents: string[]; rules: Array<[string, string]> } | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const val = m[2]!.trim();
    if (key === 'user-agent') {
      if (!cur || cur.rules.length) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(val.toLowerCase());
    } else if (cur) {
      cur.rules.push([key, val]);
    }
  }
  const pick = groups.find((g) => g.agents.some((a) => a !== '*' && agent.includes(a)))
    ?? groups.find((g) => g.agents.includes('*'));
  const r: Robots = { disallow: [], allow: [], crawlDelayMs: 0 };
  for (const [k, v] of pick?.rules ?? []) {
    if (k === 'disallow' && v) r.disallow.push(v);
    else if (k === 'allow' && v) r.allow.push(v);
    else if (k === 'crawl-delay' && Number(v) > 0) r.crawlDelayMs = Number(v) * 1000;
  }
  return r;
}

function ruleMatches(rule: string, path: string): number {
  // Returns match length (for longest-match precedence) or -1.
  const anchored = rule.endsWith('$');
  const body = anchored ? rule.slice(0, -1) : rule;
  const re = new RegExp('^' + body.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (anchored ? '$' : ''));
  return re.test(path) ? body.length : -1;
}

export function robotsAllows(r: Robots, path: string): boolean {
  const best = (rules: string[]) => Math.max(-1, ...rules.map((x) => ruleMatches(x, path)));
  const d = best(r.disallow);
  if (d < 0) return true;
  return best(r.allow) >= d;
}

export interface FetchOptions {
  method?: 'GET' | 'POST';
  body?: string;
  headers?: Record<string, string>;
}

export class Http {
  private nextSlot = new Map<string, number>();
  private robots = new Map<string, Promise<Robots>>();
  private cache = new Map<string, Promise<string>>();
  readonly log: string[] = [];

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  private async raw(url: string, opts: FetchOptions = {}): Promise<Response> {
    const host = new URL(url).host;
    const robots = await this.robotsFor(url);
    const gap = Math.max(MIN_INTERVAL_MS, robots?.crawlDelayMs ?? 0);
    // Reserve the next free slot synchronously so concurrent callers queue up per host.
    const slot = Math.max(Date.now(), this.nextSlot.get(host) ?? 0);
    this.nextSlot.set(host, slot + gap);
    const wait = slot - Date.now();
    if (wait > 0) await sleep(wait);
    const res = await this.fetchImpl(url, {
      method: opts.method ?? 'GET',
      body: opts.body,
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-US,en;q=0.8', ...opts.headers },
    });
    this.log.push(`${opts.method ?? 'GET'} ${res.status} ${url}`);
    return res;
  }

  private robotsFor(url: string): Promise<Robots | null> {
    const { origin, pathname } = new URL(url);
    if (pathname === '/robots.txt') return Promise.resolve(null);
    let p = this.robots.get(origin);
    if (!p) {
      p = this.raw(`${origin}/robots.txt`).then(async (res) => {
        if (res.ok) return parseRobots(await res.text());
        // Same convention as major crawlers: 4xx = no rules, 5xx = assume full disallow.
        if (res.status >= 500) return { disallow: ['/'], allow: [], crawlDelayMs: 0 };
        return { disallow: [], allow: [], crawlDelayMs: 0 };
      });
      this.robots.set(origin, p);
    }
    return p;
  }

  /** Fetch text once per run (cache key includes method + body). Throws on non-2xx or robots disallow. */
  text(url: string, opts: FetchOptions = {}): Promise<string> {
    const key = `${opts.method ?? 'GET'} ${url} ${opts.body ?? ''}`;
    let p = this.cache.get(key);
    if (!p) {
      p = (async () => {
        const robots = await this.robotsFor(url);
        const u = new URL(url);
        if (robots && !robotsAllows(robots, u.pathname + u.search)) {
          throw new RobotsDisallowed(`robots.txt disallows ${url}`);
        }
        let lastErr: unknown;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await this.raw(url, opts);
            if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
            return await res.text();
          } catch (e) {
            lastErr = e;
            if (e instanceof Error && /HTTP 4\d\d/.test(e.message)) break; // don't retry client errors
          }
        }
        throw lastErr;
      })();
      this.cache.set(key, p);
    }
    return p;
  }

  async json<T = unknown>(url: string, opts: FetchOptions = {}): Promise<T> {
    return JSON.parse(await this.text(url, { ...opts, headers: { Accept: 'application/json', ...opts.headers } })) as T;
  }
}
