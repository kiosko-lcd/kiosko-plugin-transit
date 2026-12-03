// The widgets, painted the way Kiosko paints them, with the sample data and
// with Transitous's real answers (Madrid, Taipei, Amsterdam, Berlin).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderWidget, widgetAlerts, widgetState } from '@kiosko/sdk/testing';
import { departures } from './departures.ts';
import { demoTransit } from './demo.ts';
import { leave } from './leave.ts';
import { SOURCE } from './source.ts';
import { recordedData } from './test-helpers.ts';
import type { TransitData } from './types.ts';

const MIN = 60_000;
const LOCALES = ['en', 'es', 'de', 'zh-Hant', 'zh-Hans'];
const now = Date.parse('2026-11-05T08:21:10');
const demo = (locale = 'en') => demoTransit(now, locale);
const paint = (w: typeof departures | typeof leave, data: TransitData, o: { at?: number; size?: { w: number; h: number }; locale?: string; options?: Record<string, unknown> } = {}) =>
  renderWidget(w as never, { now: o.at ?? now, sources: { [SOURCE]: data }, size: o.size ?? { w: 600, h: 300 }, locale: o.locale ?? 'en', ...(o.options ? { options: o.options } : {}) });

test('the board: line, destination, when (live or timetable), the delay, a cancellation, the notice and the credit', () => {
  const r = paint(departures, demo(), { size: { w: 600, h: 400 } });
  const texts = r.texts.join(' | ');
  for (const s of ['M2', 'Airport T2', '2 min', 'Old Town', '+2 min', 'cancelled', 'General Hospital', 'The lift to platform 2 is out of service until Friday.', 'Transitous · OpenStreetMap']) assert.ok(texts.includes(s), `${s} in ${texts}`);
  assert.equal(r.outside, 0);
});

test('Madrid for real: delays and the cancelled C4b on the board, in Spanish', () => {
  const { data, now: at } = recordedData('stoptimes-madrid-sol');
  const texts = paint(departures, data, { at, locale: 'es', size: { w: 600, h: 300 } }).texts;
  assert.ok(texts.includes('C3'));
  assert.ok(texts.includes('+12 min'));
  assert.ok(texts.includes('cancelado'));
  assert.ok(texts.some((t) => t.startsWith('Por obras de mejora')));
});

/** Every drawn text with an ellipsis must be the start of a destination or a notice: no time, delay or platform is ever cut. */
function onlyNamesCut(texts: string[], data: TransitData): string[] {
  const names = data.stops.flatMap((s) => [...s.departures.flatMap((d) => [d.headsign, d.lineName, d.line]), ...s.notices.map((n) => n.text), s.name]);
  return texts.filter((t) => t.includes('…') && !names.some((n) => n.startsWith(t.replace(/….*$/, '').trimEnd())));
}

test('nothing is cut through a figure: in narrow tiles a delay or a platform goes whole; only names give way (every language)', () => {
  const sizes = [
    { w: 240, h: 90 },
    { w: 280, h: 120 },
    { w: 320, h: 240 },
    { w: 360, h: 160 },
    { w: 480, h: 480 },
    { w: 600, h: 300 },
    { w: 1880, h: 440 },
    { w: 1880, h: 140 },
  ];
  const real = ['stoptimes-madrid-sol', 'stoptimes-taipei', 'stoptimes-amsterdam', 'stoptimes-berlin'].map(recordedData);
  for (const locale of LOCALES) {
    for (const size of sizes) {
      for (const [data, at] of [[demo(locale), now] as const, ...real.map((x) => [x.data, x.now] as const)]) {
        for (const w of [departures, leave]) {
          const r = paint(w, data, { at, size, locale });
          assert.deepEqual(onlyNamesCut(r.texts, data), [], `${w.id} ${size.w}×${size.h} ${locale}`);
          assert.equal(r.outside, 0, `${w.id} ${size.w}×${size.h} ${locale}: painted outside`);
        }
      }
    }
  }
});

test('a long bar gets columns, so the rows are big enough to read across the room', () => {
  const one = paint(departures, demo(), { size: { w: 600, h: 440 } }).texts.filter((t) => / min$/.test(t)).length;
  const bar = paint(departures, demo(), { size: { w: 1880, h: 440 } }).texts.filter((t) => / min$|AM$/.test(t)).length;
  assert.ok(bar > one, `${bar} departures on the bar, ${one} in a column`);
});

test('leave now: in time for the next one you can catch, amber then red as it comes, keeping its tile', () => {
  const data = demo();
  // The S3 at 8:29:20 with a 5-minute walk: leave in 4 min (amber: within 5).
  const texts = paint(leave, data).texts;
  assert.ok(texts.includes('Leave in 4 min'), texts.join(' | '));
  assert.ok(texts.includes('S3'));
  assert.ok(texts.includes('Harbour'));
  assert.equal(widgetState(leave as never, 'urgent', { now, sources: { [SOURCE]: data } }), true);
  // A longer walk: 7 minutes leaves 70 s (rounded up); 9 minutes misses the S3 and leaves 10 s for the M2: now.
  assert.ok(paint(leave, data, { options: { walkMs: 7 * MIN } }).texts.includes('Leave in 2 min'));
  const nine = paint(leave, data, { options: { walkMs: 9 * MIN } }).texts;
  assert.ok(nine.includes('Leave now') && nine.includes('M2') && nine.includes('Stadium'), nine.join(' | '));
  // Plenty of time: not urgent, idle.
  const relaxed = { walkMs: 0, warnMs: MIN, alertMs: 0 };
  // (the M2 in 70 s, against a minute's warning)
  assert.equal(widgetState(leave as never, 'urgent', { now, sources: { [SOURCE]: data }, options: relaxed }), false);
  assert.equal(widgetState(leave as never, 'idle', { now, sources: { [SOURCE]: data }, options: relaxed }), false);
  // Only some lines: the filter.
  assert.ok(paint(leave, data, { options: { lines: ['T1'] } }).texts.includes('University') === false, 'T1 at 8:25 is too soon with a 5-minute walk');
  assert.ok(paint(leave, data, { options: { lines: ['T1'] } }).texts.includes('Old Town'));
});

test('a departure you could take, cancelled, is a full-screen alert in every language (and only that)', () => {
  const data = demo();
  const alerts = widgetAlerts(leave as never, { now, sources: { [SOURCE]: data } });
  assert.equal(alerts.length, 1);
  const a = alerts[0]!;
  assert.equal(a.level, 'warn');
  assert.equal(a.icon, 'circle-x');
  const title = a.title as Record<string, string>;
  assert.equal(title.en, '27 at 8:33 AM cancelled');
  assert.equal(title.es, '27 de las 08:33 cancelado');
  assert.ok(title['zh-Hant']!.includes('27') && title['zh-Hans']!.includes('已取消'));
  assert.deepEqual(widgetAlerts(leave as never, { now, sources: { [SOURCE]: data }, options: { alertCancelled: false } }), []);
  assert.deepEqual(widgetAlerts(leave as never, { now, sources: { [SOURCE]: data }, options: { lines: ['M2'] } }), [], 'not one of your lines');
  // Madrid for real: the C4b to Parla.
  const madrid = recordedData('stoptimes-madrid-sol');
  const real = widgetAlerts(leave as never, { now: madrid.now, sources: { [SOURCE]: madrid.data }, options: { walkMs: 0 } });
  assert.deepEqual(real.map((x) => (x.title as Record<string, string>).en!.split(' ')[0]), ['C4b']);
});

test('nothing ahead (the night): both pass their turn; nothing set up or every stop failing: they say so instead', () => {
  const night: TransitData = { ...demo(), stops: demo().stops.map((s) => ({ ...s, departures: [] })) };
  for (const w of [departures, leave]) assert.equal(widgetState(w as never, 'empty', { now, sources: { [SOURCE]: night } }), true, w.id);
  const unset: TransitData = { provider: 'transitous', stops: [], nearby: [] };
  assert.ok(paint(departures, unset).texts.join(' ').includes('Choose your stops'));
  assert.equal(widgetState(departures as never, 'empty', { now, sources: { [SOURCE]: unset } }), false);
  const down: TransitData = { provider: 'transitous', stops: [{ id: 'x_1', query: 'x_1', name: 'x', departures: [], notices: [], fetchedAt: now, error: 'HTTP 502 from api.transitous.org' }], nearby: [] };
  assert.ok(paint(leave, down).texts.join(' ').includes('HTTP 502'));
});

test('hidden: what leaves before you could get there, with a walk on the board', () => {
  const texts = paint(departures, demo(), { options: { walkMs: 6 * MIN }, size: { w: 600, h: 400 } }).texts;
  assert.ok(!texts.includes('Airport T2') || texts.indexOf('Airport T2') > texts.indexOf('Harbour'), 'the M2 in 2 min is gone');
  assert.ok(texts.includes('Harbour'));
});
