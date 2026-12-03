// The source: when it asks Transitous and when it doesn't (light on a
// volunteer-run service), names looked up once, failures kept honest.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FEW_LEFT, MAX_STOPS, NEARBY_MS, QUIET_MS, RETRY_MS, TIMETABLE_MS, departuresSource, forgetTransit, nextAskAt, readTransit, type SourceOptions } from './source.ts';
import { failing, fakeFetch, fixture, from } from './test-helpers.ts';
import type { Departure } from './types.ts';

const MIN = 60_000;
const BERLIN = { latitude: 52.5219, longitude: 13.4132 };
const opts = (o: Partial<SourceOptions> = {}): SourceOptions => ({ stops: ['de-DELFI_de:11000:900100003'], modes: [], departures: 24, provider: 'transitous', ...o });
const routes = {
  '/api/v6/stoptimes': from('stoptimes-berlin'),
  '/api/v1/geocode': from('geocode-alexanderplatz'),
  '/api/v6/map/stops': from('mapstops-alexanderplatz'),
};

beforeEach(() => forgetTransit());

const dep = (at: number, realtime = false): Departure => ({ id: `d${at}`, stopId: 's', line: '1', lineName: '', routeId: 'r', mode: 'bus', headsign: 'X', at, scheduled: at, realtime, cancelled: false, agency: '' });

test('when a stop is next asked: live times every interval (never under a minute), the timetable when it runs short, the night rarely, a failure soon', () => {
  const now = 1_000_000_000_000;
  assert.equal(nextAskAt({ departures: [dep(now + 5 * MIN, true), dep(now + 50 * MIN)] }, now, 30_000), now + MIN, 'live: a minute at least');
  assert.equal(nextAskAt({ departures: [dep(now + 5 * MIN, true)] }, now, 2 * MIN), now + 2 * MIN);
  assert.equal(nextAskAt({ departures: [] }, now, MIN), now + QUIET_MS, 'nothing ahead');
  assert.equal(nextAskAt({ departures: [dep(now + MIN)], error: 'down' }, now, MIN), now + RETRY_MS);
  // Timetable, plenty ahead (one every 5 min for two hours): half an hour.
  const plenty = Array.from({ length: 24 }, (_, i) => dep(now + (i + 1) * 5 * MIN));
  assert.equal(nextAskAt({ departures: plenty }, now, MIN), now + TIMETABLE_MS);
  // Timetable, one every 2 min for 24 min: when FEW_LEFT are left, well before it runs out.
  const tight = Array.from({ length: 12 }, (_, i) => dep(now + (i + 1) * 2 * MIN));
  const at = nextAskAt({ departures: tight }, now, MIN);
  assert.ok(at > now && at <= tight[tight.length - FEW_LEFT]!.at, new Date(at).toISOString());
  // Running short already: at the interval.
  assert.equal(nextAskAt({ departures: tight.slice(0, 3) }, now, MIN), now + MIN);
});

test('it asks a stop only when it is due, with its own User-Agent, and the stops around the place once a day', async () => {
  const f = fakeFetch(routes);
  const now = fixture('stoptimes-berlin').askedAt;
  const read = (at: number) => readTransit({ options: opts(), now: at, location: BERLIN, locale: 'de', intervalMs: MIN, fetch: f.fetch });
  const first = await read(now);
  assert.equal(first.stops[0]!.name, 'S+U Alexanderplatz Bhf (Berlin)');
  assert.ok(first.stops[0]!.departures.length > 0);
  assert.ok(first.nearby.length > 0, 'the stops around the place, for the options');
  assert.deepEqual(f.asked.map((a) => a.url.pathname), ['/api/v6/stoptimes', '/api/v6/map/stops']);
  for (const a of f.asked) assert.match(a.headers['user-agent']!, /^kiosko-plugin-transit\/0\.1\.0 Kiosko \(\+https:\/\/kioskolcd\.dev\)$/, 'name, version and a contact, as Transitous asks');
  // 20 s later (Kiosko's interval could be shorter than ours): nothing asked; the same departures.
  const again = await read(now + 20_000);
  assert.equal(f.asked.length, 2);
  assert.deepEqual(again.stops[0]!.departures, first.stops[0]!.departures);
  // A minute later, with live times in it: the stop again, not the stops around.
  await read(now + MIN);
  assert.deepEqual(f.asked.map((a) => a.url.pathname).slice(2), ['/api/v6/stoptimes']);
  await read(now + NEARBY_MS + MIN);
  assert.ok(f.asked.slice(3).some((a) => a.url.pathname === '/api/v6/map/stops'), 'the next day, the stops around again');
});

test('a stop given by name is looked up once near the place, remembered on disk, then asked by its id', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'transit-names-'));
  try {
    const f = fakeFetch(routes);
    const now = fixture('stoptimes-berlin').askedAt;
    const d = await readTransit({ options: opts({ stops: ['Alexanderplatz'] }), now, location: BERLIN, locale: 'de', intervalMs: MIN, dataDir: dir, profile: 'home', fetch: f.fetch });
    assert.equal(d.stops[0]!.id, 'de-DELFI_de:11000:900100003');
    assert.equal(d.stops[0]!.query, 'Alexanderplatz');
    const geo = f.asked.find((a) => a.url.pathname === '/api/v1/geocode')!;
    assert.equal(geo.url.searchParams.get('text'), 'Alexanderplatz');
    assert.equal(geo.url.searchParams.get('place'), '52.5219,13.4132');
    assert.equal(f.asked.find((a) => a.url.pathname === '/api/v6/stoptimes')!.url.searchParams.get('stopId'), 'de-DELFI_de:11000:900100003');
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(dir, 'names-home.json'), 'utf8'))), ['Alexanderplatz'], 'kept for this profile');
    // A new process: the name from disk, no lookup.
    forgetTransit();
    const g = fakeFetch(routes);
    await readTransit({ options: opts({ stops: ['Alexanderplatz'] }), now: now + MIN, locale: 'de', intervalMs: MIN, dataDir: dir, profile: 'home', fetch: g.fetch });
    assert.deepEqual(g.asked.map((a) => a.url.pathname), ['/api/v6/stoptimes']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a failure keeps the last good departures and says why; a stop that never answered says why with none', async () => {
  const now = fixture('stoptimes-berlin').askedAt;
  const ok = fakeFetch(routes);
  const first = await readTransit({ options: opts(), now, locale: 'de', intervalMs: MIN, fetch: ok.fetch });
  const down = fakeFetch({ '/api/v6/stoptimes': failing(502) });
  const later = await readTransit({ options: opts(), now: now + 2 * MIN, locale: 'de', intervalMs: MIN, fetch: down.fetch });
  assert.match(later.stops[0]!.error!, /HTTP 502/);
  assert.deepEqual(later.stops[0]!.departures, first.stops[0]!.departures);
  forgetTransit();
  const never = await readTransit({ options: opts({ stops: ['Nowhere Square'] }), now, location: BERLIN, locale: 'en', intervalMs: MIN, fetch: fakeFetch({ '/api/v1/geocode': () => new Response('[]') }).fetch });
  assert.match(never.stops[0]!.error!, /no stop called “Nowhere Square”/);
  assert.deepEqual(never.stops[0]!.departures, []);
});

test('three stops at most, each once; none set up is an empty list, not an error', async () => {
  const f = fakeFetch(routes);
  const now = fixture('stoptimes-berlin').askedAt;
  const d = await readTransit({ options: opts({ stops: ['a_1', 'b_2', 'a_1', ' c_3 ', 'd_4', ''] }), now, locale: 'en', intervalMs: MIN, fetch: f.fetch });
  assert.deepEqual(d.stops.map((s) => s.query), ['a_1', 'b_2', 'c_3']);
  assert.equal(MAX_STOPS, 3);
  const none = await readTransit({ options: opts({ stops: [] }), now, locale: 'en', intervalMs: MIN, fetch: fakeFetch({}).fetch });
  assert.deepEqual(none.stops, []);
});

test('the options offer your stops first, then the ones around your place with their distance; the lines and destinations seen', () => {
  const data = departuresSource.demo!({ now: Date.parse('2026-11-05T08:21:00'), locale: 'en' });
  const t = (x: unknown) => (x as Record<string, string>).en!;
  const stops = departuresSource.choices!.stops!(data, { locale: 'en', t: t as never });
  assert.equal(stops[0]!.group, 'Yours');
  assert.equal(stops[1]!.label, 'Market Square · tram, bus · 340 m');
  assert.ok(departuresSource.choices!.lines!(data, { locale: 'en', t: t as never }).some((c) => c.value === 'S3'));
  assert.ok(departuresSource.choices!.destinations!(data, { locale: 'en', t: t as never }).some((c) => c.value === 'Harbour'));
});
