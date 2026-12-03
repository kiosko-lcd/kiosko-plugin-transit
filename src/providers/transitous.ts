/**
 * Transitous (https://transitous.org): a free, community-run journey
 * planner for the whole world, MOTIS 2 under the hood, built from the open
 * timetables operators publish (GTFS) and their live feeds (GTFS-Realtime,
 * SIRI) where they have them. No key.
 *
 * Its rules, which the source keeps: open-source and non-commercial use only,
 * a User-Agent naming the client, its version and a contact (createHttp's),
 * light use (stop times are cheap; the source asks a stop at most every
 * minute or two while live times are coming, and far less otherwise), and
 * credit to transitous.org/sources and OpenStreetMap where the data is shown.
 *
 * API: https://api.transitous.org/api/ — `/v6/stoptimes`, `/v1/geocode`,
 * `/v6/map/stops` (OpenAPI: github.com/motis-project/motis, openapi.yaml).
 */
import type { HttpClient, Location } from '@kiosko/sdk';
import type { Departure, Mode, Notice, StopChoice } from '../types.ts';
import type { DeparturesAsk, Provider, StopDepartures } from './provider.ts';

export const BASE = 'https://api.transitous.org/api';
const HOST = 'api.transitous.org';
/** No answer of a stop's departures is anywhere near this; anything bigger is not one. */
const MAX_BYTES = 4_000_000;

/** MOTIS's ways of travelling, as the badges draw them. */
export function modeOf(m: string | undefined): Mode {
  switch (m) {
    case 'BUS':
      return 'bus';
    case 'COACH':
      return 'coach';
    case 'TRAM':
      return 'tram';
    case 'SUBWAY':
    case 'METRO':
      return 'metro';
    case 'RAIL':
    case 'REGIONAL_RAIL':
    case 'REGIONAL_FAST_RAIL':
    case 'SUBURBAN':
    case 'HIGHSPEED_RAIL':
    case 'LONG_DISTANCE':
    case 'NIGHT_RAIL':
      return 'train';
    case 'FERRY':
      return 'ferry';
    case 'FUNICULAR':
    case 'AERIAL_LIFT':
    case 'AREAL_LIFT':
    case 'CABLE_CAR':
      return 'cable';
    case 'AIRPLANE':
      return 'plane';
    default:
      return 'other';
  }
}

/** The modes the user can keep (the source's `modes` option) and MOTIS's names for each. */
export const MODE_FILTER: Record<string, string[]> = {
  bus: ['BUS', 'COACH'],
  tram: ['TRAM'],
  metro: ['SUBWAY'],
  train: ['RAIL'],
  ferry: ['FERRY'],
};

const hex = (c: unknown): string | undefined => (typeof c === 'string' && /^[0-9a-f]{6}$/i.test(c) ? `#${c.toLowerCase()}` : undefined);
const when = (iso: unknown): number => (typeof iso === 'string' ? Date.parse(iso) : NaN);

/** The language tags to ask names in: the user's, then its base ("zh-Hant" → "zh-Hant,zh"). */
export function languages(locale: string): string {
  const base = locale.split('-')[0]!;
  return base && base !== locale ? `${locale},${base}` : locale;
}

export function stoptimesUrl(stopId: string, ask: Pick<DeparturesAsk, 'n' | 'modes' | 'language'>): string {
  const q = new URLSearchParams({ stopId, n: String(ask.n), language: languages(ask.language) });
  const modes = [...new Set(ask.modes.flatMap((m) => MODE_FILTER[m] ?? []))];
  if (modes.length) q.set('mode', modes.join(','));
  return `${BASE}/v6/stoptimes?${q}`;
}

export function geocodeUrl(text: string, near: Location | undefined, language: string): string {
  const q = new URLSearchParams({ text, type: 'STOP', numResults: '10', language: languages(language) });
  if (near) {
    q.set('place', `${near.latitude},${near.longitude}`);
    q.set('placeBias', '5');
  }
  return `${BASE}/v1/geocode?${q}`;
}

/** A box `metres` around a place: MOTIS wants the lower right corner as `min` and the upper left as `max`. */
export function boxAround(near: Location, metres: number): { min: string; max: string } {
  const dLat = metres / 111_320;
  const dLon = metres / (111_320 * Math.max(0.1, Math.cos((near.latitude * Math.PI) / 180)));
  const f = (x: number) => x.toFixed(5);
  return { min: `${f(near.latitude - dLat)},${f(near.longitude - dLon)}`, max: `${f(near.latitude + dLat)},${f(near.longitude + dLon)}` };
}

export function mapStopsUrl(near: Location, metres: number, language: string): string {
  const { min, max } = boxAround(near, metres);
  return `${BASE}/v6/map/stops?${new URLSearchParams({ min, max, language: languages(language) })}`;
}

/** Metres between two places (haversine). */
export function metresBetween(a: Location, b: { lat: number; lon: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.latitude);
  const dLon = toRad(b.lon - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

interface MotisPlace {
  name?: string;
  stopId?: string;
  tz?: string;
  departure?: string;
  scheduledDeparture?: string;
  track?: string;
  scheduledTrack?: string;
  cancelled?: boolean;
  departureTimestampReason?: string;
  alerts?: MotisAlert[];
  lat?: number;
  lon?: number;
  modes?: string[];
}
interface MotisAlert {
  headerText?: string;
  descriptionText?: string;
  severityLevel?: string;
  communicationPeriod?: { start?: string; end?: string }[];
  impactPeriod?: { start?: string; end?: string }[];
}
interface MotisStopTime {
  place: MotisPlace;
  mode?: string;
  realTime?: boolean;
  headsign?: string;
  tripTo?: MotisPlace;
  agencyName?: string;
  tripId?: string;
  routeId?: string;
  routeColor?: string;
  routeTextColor?: string;
  routeShortName?: string;
  routeLongName?: string;
  tripShortName?: string;
  displayName?: string;
  pickupDropoffType?: string;
  cancelled?: boolean;
  tripCancelled?: boolean;
}

/** Live times are only the ones MOTIS says were predicted or seen; not the timetable, nor a live feed it found inconsistent. */
const LIVE = new Set(['PREDICTED', 'PROPAGATED', 'OBSERVED']);

/** A notice's words: its header, or the first sentence of its text, hashtags at the start taken off ("#MadC4a Por obras…"). */
export function noticeText(a: MotisAlert): string {
  const raw = (a.headerText?.trim() || a.descriptionText?.trim() || '').replace(/\s+/g, ' ');
  const text = raw.replace(/^(#\S+\s+)+/, '');
  if (a.headerText?.trim()) return text;
  const sentence = /^(.{20,}?[.!?。！？])(\s|$)/.exec(text);
  return sentence ? sentence[1]! : text;
}

/** Whether a notice is in force at `now`: a period that ended is over; an end before its start (feeds write 1970) is no end. */
export function inForce(a: MotisAlert, now: number): boolean {
  const periods = a.impactPeriod?.length ? a.impactPeriod : (a.communicationPeriod ?? []);
  if (!periods.length) return true;
  return periods.some((p) => {
    const start = when(p.start);
    const end = when(p.end);
    const open = !Number.isFinite(end) || (Number.isFinite(start) && end <= start) || end <= 0;
    return (!Number.isFinite(start) || start <= now) && (open || end > now);
  });
}

const SEVERITY: Record<string, Notice['severity']> = { INFO: 'info', WARNING: 'warning', SEVERE: 'severe' };

/** MOTIS's answer for a stop, in the plugin's shape. Departures that can't be boarded (arrivals only) are left out. */
export function parseStoptimes(body: unknown, stopId: string, now: number): StopDepartures {
  const b = body as { place?: MotisPlace; stopTimes?: MotisStopTime[] };
  if (!b || !Array.isArray(b.stopTimes)) throw new Error('Transitous: not a list of departures');
  const departures: Departure[] = [];
  const notices = new Map<string, Notice>();
  for (const s of b.stopTimes) {
    const p = s.place ?? {};
    const line = (s.routeShortName || s.displayName || s.tripShortName || '').trim();
    for (const a of p.alerts ?? []) {
      if (!inForce(a, now)) continue;
      const text = noticeText(a);
      if (!text) continue;
      const n = notices.get(text) ?? { id: text, text, ...(SEVERITY[a.severityLevel ?? ''] ? { severity: SEVERITY[a.severityLevel ?? ''] } : {}), lines: [] };
      if (line && !n.lines.includes(line)) n.lines.push(line);
      notices.set(text, n);
    }
    const at = when(p.departure);
    const scheduled = when(p.scheduledDeparture ?? p.departure);
    const cancelled = !!(s.cancelled || s.tripCancelled || p.cancelled);
    if (!Number.isFinite(at) || !Number.isFinite(scheduled)) continue;
    if (s.pickupDropoffType === 'NOT_ALLOWED' && !cancelled) continue;
    const platform = p.track || p.scheduledTrack;
    const color = hex(s.routeColor);
    const textColor = hex(s.routeTextColor);
    departures.push({
      id: `${s.tripId ?? `${line}-${s.headsign}`}@${p.stopId ?? stopId}@${p.scheduledDeparture ?? p.departure}`,
      stopId: p.stopId ?? stopId,
      line,
      lineName: (s.routeLongName || s.displayName || '').trim(),
      routeId: s.routeId ?? line,
      mode: modeOf(s.mode),
      ...(color ? { color } : {}),
      ...(textColor ? { textColor } : {}),
      headsign: (s.headsign || s.tripTo?.name || '').trim(),
      at,
      scheduled,
      realtime: !!s.realTime && LIVE.has(p.departureTimestampReason ?? ''),
      ...(platform ? { platform } : {}),
      cancelled,
      agency: s.agencyName ?? '',
    });
  }
  departures.sort((x, y) => x.at - y.at);
  return { name: b.place?.name ?? stopId, ...(b.place?.tz ? { tz: b.place.tz } : {}), departures, notices: [...notices.values()] };
}

interface MotisMatch {
  type?: string;
  id?: string;
  name?: string;
  lat?: number;
  lon?: number;
  modes?: string[];
}

const modesOf = (m: string[] | undefined): Mode[] => [...new Set((m ?? []).map(modeOf).filter((x) => x !== 'other'))];

export function parseGeocode(body: unknown, near: Location | undefined): StopChoice[] {
  if (!Array.isArray(body)) throw new Error('Transitous: not a list of places');
  return (body as MotisMatch[])
    .filter((m) => m.type === 'STOP' && m.id && m.name)
    .map((m) => ({ id: m.id!, name: m.name!, modes: modesOf(m.modes), ...(near && typeof m.lat === 'number' && typeof m.lon === 'number' ? { metres: metresBetween(near, { lat: m.lat, lon: m.lon }) } : {}) }));
}

/** The stops around a place, nearest first, one per name (a station's platforms are one choice). */
export function parseMapStops(body: unknown, near: Location): StopChoice[] {
  if (!Array.isArray(body)) throw new Error('Transitous: not a list of stops');
  const byName = new Map<string, StopChoice>();
  for (const s of body as MotisPlace[]) {
    if (!s.stopId || !s.name || typeof s.lat !== 'number' || typeof s.lon !== 'number') continue;
    const c: StopChoice = { id: s.stopId, name: s.name, modes: modesOf(s.modes), metres: metresBetween(near, { lat: s.lat, lon: s.lon }) };
    const was = byName.get(s.name);
    if (!was || (c.metres ?? 0) < (was.metres ?? 0)) byName.set(s.name, c);
  }
  return [...byName.values()].sort((a, b) => (a.metres ?? 0) - (b.metres ?? 0));
}

export const transitous: Provider = {
  id: 'transitous',
  hosts: [HOST],
  async departures(http: HttpClient, stopId: string, ask: DeparturesAsk) {
    const { data } = await http.json(stoptimesUrl(stopId, ask), { maxBytes: MAX_BYTES, ...(ask.signal ? { signal: ask.signal } : {}) });
    return parseStoptimes(data, stopId, ask.now);
  },
  async search(http, text, near, o) {
    const { data } = await http.json(geocodeUrl(text, near, o.language), { maxBytes: MAX_BYTES, ...(o.signal ? { signal: o.signal } : {}) });
    return parseGeocode(data, near);
  },
  async nearby(http, near, o) {
    const { data } = await http.json(mapStopsUrl(near, o.metres, o.language), { maxBytes: MAX_BYTES, ...(o.signal ? { signal: o.signal } : {}) });
    return parseMapStops(data, near);
  },
};
