/**
 * For the tests: Transitous's real answers (src/fixtures, recorded by
 * scripts/capture-transitous.ts), the source's data made from them, and a
 * `fetch` that serves them and keeps what was asked.
 */
import { readFileSync } from 'node:fs';
import { parseStoptimes } from './providers/transitous.ts';
import type { TransitData } from './types.ts';

export interface Recorded {
  askedAt: number;
  path: string;
  status: number;
  body: unknown;
}

export const fixture = (name: string): Recorded => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')) as Recorded;

/** The source's data for one recorded stop, as it was when it was asked. */
export function recordedData(name: string): { data: TransitData; now: number } {
  const f = fixture(name);
  const got = parseStoptimes(f.body, 'x', f.askedAt);
  return { now: f.askedAt, data: { provider: 'transitous', stops: [{ id: 'x', query: 'x', name: got.name, departures: got.departures, notices: got.notices, fetchedAt: f.askedAt }], nearby: [] } };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A `fetch` answering Transitous's paths from `routes` (by path, then by path and query), recording each request. */
export function fakeFetch(routes: Record<string, () => Response>) {
  const asked: { url: URL; headers: Record<string, string> }[] = [];
  const fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push({ url, headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v])) });
    const route = routes[`${url.pathname}${url.search}`] ?? routes[url.pathname];
    return route ? route() : json({ error: 'not found' }, 404);
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

/** A recorded answer as a route. */
export const from = (name: string) => () => json(fixture(name).body);
export const failing = (status = 500) => () => json({ error: 'boom' }, status);
