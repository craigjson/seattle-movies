import { describe, expect, it } from 'vitest';
import { Http, RobotsDisallowed } from '../lib/http.ts';

function stubFetch(robots = 'User-agent: *\nDisallow: /private\n') {
  const hits: Array<{ url: string; t: number }> = [];
  const impl = (async (input: string | URL | Request) => {
    const url = String(input);
    hits.push({ url, t: Date.now() });
    const body = url.endsWith('/robots.txt') ? robots : `page ${url}`;
    return new Response(body, { status: 200 });
  }) as typeof fetch;
  return { hits, impl };
}

describe('Http', () => {
  it('spaces concurrent requests to one host and fetches each URL once', async () => {
    const { hits, impl } = stubFetch();
    const http = new Http(impl);
    await Promise.all([
      http.text('https://a.test/1'), http.text('https://a.test/2'), http.text('https://a.test/1'),
    ]);
    expect(hits.map((h) => h.url)).toEqual(['https://a.test/robots.txt', 'https://a.test/1', 'https://a.test/2']);
    for (let i = 1; i < hits.length; i++) expect(hits[i]!.t - hits[i - 1]!.t).toBeGreaterThanOrEqual(1050);
  }, 10_000);

  it('refuses paths robots.txt disallows without requesting them', async () => {
    const { hits, impl } = stubFetch();
    const http = new Http(impl);
    await expect(http.text('https://b.test/private/x')).rejects.toBeInstanceOf(RobotsDisallowed);
    expect(hits.map((h) => h.url)).toEqual(['https://b.test/robots.txt']);
  });
});
