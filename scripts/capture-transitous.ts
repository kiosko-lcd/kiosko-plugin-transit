/**
 * Records what the real Transitous answers, for the tests (src/fixtures/):
 * a few stops chosen for what they show — live times (Madrid's Cercanías,
 * Amsterdam), timetable only (Taipei's metro, no line colours either), a
 * notice in force (Madrid), a big station (Berlin Alexanderplatz) — a stop
 * search by name and the stops around a place.
 *
 *   node --conditions=source scripts/capture-transitous.ts
 *
 * About seven requests, asked the way the plugin asks (its own User-Agent):
 * well within Transitous's usage policy. Keep it that way: don't loop it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHttp } from '@kiosko/sdk';
import { geocodeUrl, mapStopsUrl, stoptimesUrl } from '../src/providers/transitous.ts';
import { AGENT } from '../src/version.ts';

const out = new URL('../src/fixtures/', import.meta.url);
mkdirSync(out, { recursive: true });
const http = createHttp({ agent: AGENT });

async function record(name: string, url: string): Promise<void> {
  const askedAt = Date.now();
  const r = await http.text(url, { noCache: true });
  const u = new URL(url);
  writeFileSync(new URL(`${name}.json`, out), `${JSON.stringify({ askedAt, path: `${u.pathname}${u.search}`, status: r.status, body: JSON.parse(r.data) })}\n`);
  console.log(name.padEnd(22), r.status, `${(r.data.length / 1024).toFixed(1)} kB`, new Date(askedAt).toISOString());
}

const ask = (n: number, language: string) => ({ n, modes: [], language });
await record('stoptimes-madrid-sol', stoptimesUrl('es-Cercanías-Renfe_18101', ask(12, 'es')));
await record('stoptimes-amsterdam', stoptimesUrl('de-DELFI_000008400058', ask(15, 'en')));
await record('stoptimes-taipei', stoptimesUrl('tw-taiwan-tdx_TRTC_BL12', ask(12, 'zh-Hant')));
await record('stoptimes-berlin', stoptimesUrl('de-DELFI_de:11000:900100003', ask(12, 'de')));
await record('geocode-alexanderplatz', geocodeUrl('Alexanderplatz', { latitude: 52.5219, longitude: 13.4132 }, 'de'));
await record('geocode-sol-madrid', geocodeUrl('Sol', { latitude: 40.4168, longitude: -3.7038 }, 'es'));
await record('mapstops-alexanderplatz', mapStopsUrl({ latitude: 52.5219, longitude: 13.4132 }, 600, 'de'));
