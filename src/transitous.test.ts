// Transitous, read from what it really answered (src/fixtures, recorded by
// scripts/capture-transitous.ts on 2 December 2026 around 22:46 UTC).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxAround, geocodeUrl, inForce, languages, mapStopsUrl, modeOf, noticeText, parseGeocode, parseMapStops, parseStoptimes, stoptimesUrl } from './providers/transitous.ts';
import { fixture } from './test-helpers.ts';

test('Madrid, Cercanías at Sol: live times with their delays, a cancellation, and the works notice of the C4a', () => {
  const f = fixture('stoptimes-madrid-sol');
  const d = parseStoptimes(f.body, 'x', f.askedAt);
  assert.equal(d.name, 'Sol');
  assert.equal(d.tz, 'Europe/Madrid');
  assert.equal(d.departures.length, 12);
  assert.ok(d.departures.every((x) => x.realtime), 'Renfe publishes live times for all of them');
  const c3 = d.departures[0]!;
  assert.equal(c3.line, 'C3');
  assert.equal(c3.mode, 'train');
  assert.equal(c3.color, '#952585');
  assert.equal(Math.round((c3.at - c3.scheduled) / 60_000), 12);
  assert.deepEqual(
    d.departures.filter((x) => x.cancelled).map((x) => [x.line, x.headsign]),
    [['C4b', 'Parla']],
  );
  assert.equal(d.notices.length, 3);
  // Works on the C3, and other works on the C4 lines: each notice with the lines whose departures carried it.
  const works = d.notices.filter((n) => n.text.startsWith('Por obras de mejora'));
  assert.equal(works.length, 2, 'the hashtag in front is taken off');
  assert.deepEqual(works.map((n) => n.lines).sort(), [['C3'], ['C4a', 'C4b', 'C4']]);
  assert.ok(d.departures.every((x, i, all) => i === 0 || all[i - 1]!.at <= x.at), 'in time order');
});

test('Taipei, the metro at 台北車站: the timetable only, said so; no colours; the "short" name is the whole route', () => {
  const f = fixture('stoptimes-taipei');
  const d = parseStoptimes(f.body, 'x', f.askedAt);
  assert.equal(d.name, '台北車站');
  assert.ok(d.departures.length > 0);
  assert.ok(d.departures.every((x) => !x.realtime && x.at === x.scheduled));
  assert.ok(d.departures.every((x) => x.mode === 'metro' && x.color === undefined));
  assert.ok(d.departures.some((x) => x.line.length > 6), 'too long for a badge: the badge draws the mode instead');
});

test('Amsterdam Centraal: live and timetable side by side, platforms, and GVB’s notice', () => {
  const f = fixture('stoptimes-amsterdam');
  const d = parseStoptimes(f.body, 'x', f.askedAt);
  const live = d.departures.filter((x) => x.realtime).length;
  assert.ok(live > 0 && live < d.departures.length, `${live} of ${d.departures.length} live`);
  assert.ok(d.departures.some((x) => x.platform));
  assert.ok(d.departures.some((x) => x.mode === 'tram') && d.departures.some((x) => x.mode === 'bus') && d.departures.some((x) => x.mode === 'train'));
  assert.ok(d.notices.some((n) => /Bus 18 en 21/.test(n.text)));
});

test('a notice is in force through an end written before its start (feeds write 1970), and over after a real end', () => {
  const now = Date.parse('2026-12-02T22:00:00Z');
  assert.equal(inForce({ impactPeriod: [{ start: '2026-12-01T12:12:00Z', end: '1970-01-01T00:00:00Z' }] }, now), true);
  assert.equal(inForce({ impactPeriod: [{ start: '2026-11-01T00:00:00Z', end: '2026-11-30T00:00:00Z' }] }, now), false);
  assert.equal(inForce({ impactPeriod: [{ start: '2026-12-05T00:00:00Z', end: '2026-12-08T00:00:00Z' }] }, now), false, 'not yet');
  assert.equal(inForce({}, now), true);
  assert.equal(noticeText({ headerText: '', descriptionText: '#MadC4a #Cercanías Por obras de mejora en la vía, los trenes no paran. Más información en la web.' }), 'Por obras de mejora en la vía, los trenes no paran.');
  assert.equal(noticeText({ headerText: 'Lift out of service', descriptionText: 'Long text.' }), 'Lift out of service');
});

test('ways of travelling, as the badges draw them', () => {
  assert.deepEqual(['BUS', 'COACH', 'TRAM', 'SUBWAY', 'METRO', 'SUBURBAN', 'HIGHSPEED_RAIL', 'FERRY', 'AERIAL_LIFT', 'AIRPLANE', 'WALK'].map(modeOf), ['bus', 'coach', 'tram', 'metro', 'metro', 'train', 'train', 'ferry', 'cable', 'plane', 'other']);
});

test('what it asks: version 6 stop times, the user’s language, the modes kept; places with a bias', () => {
  const u = new URL(stoptimesUrl('de-DELFI_de:11000:900100003', { n: 24, modes: ['metro', 'bus'], language: 'zh-Hant' }));
  assert.equal(u.origin + u.pathname, 'https://api.transitous.org/api/v6/stoptimes');
  assert.equal(u.searchParams.get('stopId'), 'de-DELFI_de:11000:900100003');
  assert.equal(u.searchParams.get('n'), '24');
  assert.equal(u.searchParams.get('mode'), 'SUBWAY,BUS,COACH');
  assert.equal(u.searchParams.get('language'), 'zh-Hant,zh');
  assert.equal(languages('es'), 'es');
  assert.equal(new URL(stoptimesUrl('x_1', { n: 6, modes: [], language: 'en' })).searchParams.has('mode'), false);
  const g = new URL(geocodeUrl('Sol', { latitude: 40.4168, longitude: -3.7038 }, 'es'));
  assert.equal(g.pathname, '/api/v1/geocode');
  assert.equal(g.searchParams.get('type'), 'STOP');
  assert.equal(g.searchParams.get('place'), '40.4168,-3.7038');
  const box = boxAround({ latitude: 52.5219, longitude: 13.4132 }, 600);
  const [minLat, minLon] = box.min.split(',').map(Number);
  const [maxLat, maxLon] = box.max.split(',').map(Number);
  assert.ok(minLat! < 52.5219 && maxLat! > 52.5219 && minLon! < 13.4132 && maxLon! > 13.4132);
  assert.ok(Math.abs(maxLat! - minLat! - (1200 / 111_320)) < 1e-4);
  assert.match(mapStopsUrl({ latitude: 52.5219, longitude: 13.4132 }, 600, 'de'), /\/api\/v6\/map\/stops\?min=52\.51651%2C13\.40434&max=52\.52729%2C13\.42206&language=de$/);
});

test('stops by name near a place, and the stops around it: nearest first, one per name', () => {
  const near = { latitude: 52.5219, longitude: 13.4132 };
  const found = parseGeocode(fixture('geocode-alexanderplatz').body, near);
  assert.equal(found[0]!.name, 'S+U Alexanderplatz Bhf (Berlin)');
  assert.equal(found[0]!.id, 'de-DELFI_de:11000:900100003');
  assert.ok(found.every((s) => typeof s.metres === 'number'));
  const around = parseMapStops(fixture('mapstops-alexanderplatz').body, near);
  assert.ok(around.length > 5);
  assert.ok(around.every((s, i) => i === 0 || around[i - 1]!.metres! <= s.metres!), 'nearest first');
  assert.equal(new Set(around.map((s) => s.name)).size, around.length, 'one per name');
  assert.ok(around[0]!.metres! < 200);
  // Madrid, by name: the bias puts Madrid's Sol first among every "Sol" of the Spanish-speaking world.
  const sol = parseGeocode(fixture('geocode-sol-madrid').body, { latitude: 40.4168, longitude: -3.7038 });
  assert.equal(sol[0]!.id, 'es-Cercanías-Renfe_18101');
});

test('an answer that is not a list of departures is said, not guessed', () => {
  assert.throws(() => parseStoptimes({ error: 'not found' }, 'x', 0), /not a list of departures/);
  assert.throws(() => parseGeocode({}, undefined), /not a list of places/);
});
