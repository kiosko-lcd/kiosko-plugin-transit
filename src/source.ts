/**
 * `transit/departures`: the next departures of the user's stops (up to three
 * per profile: "home", "work"…), and the stops around their place for the
 * options.
 *
 * Light on the service, as Transitous asks. Kiosko calls `read` every
 * `intervalMs`, but a stop is only asked again when it is worth it:
 *
 * - while its departures come with live times: every `intervalMs` (1 min by
 *   default; never under 1 min);
 * - timetable only: when what we have runs short (fewer than 6 departures
 *   ahead, or the last one we know leaves within 20 min), and at least every
 *   30 min in case the timetable changed;
 * - nothing ahead (the night): every 15 min;
 * - after a failure: in 2 min, showing the last good departures meanwhile.
 *
 * A stop can be given by its id (from the list the options offer) or by its
 * name, looked up once near the user's place and remembered.
 */
import { createHttp, defineSource, t, type HttpClient, type Infer, type Location } from '@kiosko/sdk';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { demoTransit } from './demo.ts';
import { L } from './i18n.ts';
import { PROVIDERS } from './providers/index.ts';
import type { Provider } from './providers/provider.ts';
import type { StopBoard, StopChoice, TransitData } from './types.ts';
import { AGENT } from './version.ts';

export const SOURCE = 'transit/departures';

const MIN = 60_000;
/** Timetable only: ask again when fewer than this many departures are ahead… */
export const FEW_LEFT = 6;
/** …or the last one known leaves this soon… */
export const RUNS_OUT_MS = 20 * MIN;
/** …and at least this often. */
export const TIMETABLE_MS = 30 * MIN;
/** Nothing ahead (the night). */
export const QUIET_MS = 15 * MIN;
/** After a failure. */
export const RETRY_MS = 2 * MIN;
/** The stops around the user's place, asked once a day. */
export const NEARBY_MS = 24 * 60 * MIN;
/** A name looked up is looked up again after this long. */
export const NAMES_MS = 7 * 24 * 60 * MIN;
/** How far around the user's place the options look for stops. */
export const NEARBY_METRES = 700;
export const MAX_STOPS = 3;

export const MODES = ['bus', 'tram', 'metro', 'train', 'ferry'] as const;

export const sourceOptions = t.object({
  stops: t.list(
    t.string({
      choices: { source: SOURCE, list: 'stops' },
      placeholder: 'Alexanderplatz',
      label: L('Stop', 'Parada', 'Haltestelle', '车站', '車站'),
      risk: 'network',
    }),
    {
      max: MAX_STOPS,
      label: L('Stops', 'Paradas', 'Haltestellen', '车站', '車站'),
      help: L(
        'Up to three. Pick one from the list (the stops around your place in Settings), or write its name: it is looked up near your place.',
        'Hasta tres. Elige una de la lista (las paradas cerca de tu lugar en Ajustes) o escribe su nombre: se busca cerca de tu lugar.',
        'Bis zu drei. Wähle eine aus der Liste (die Haltestellen in der Nähe deines Ortes in den Einstellungen) oder schreib ihren Namen: Sie wird in der Nähe deines Ortes gesucht.',
        '最多三个。从列表中选择（“设置”中你所在位置附近的车站），或输入名称：会在你所在位置附近查找。',
        '最多三個。從清單中選擇（「設定」中你所在位置附近的車站），或輸入名稱：會在你所在位置附近查找。',
      ),
    },
  ),
  modes: t.list(
    t.enum(MODES, {
      labels: {
        bus: L('Bus', 'Autobús', 'Bus', '公交', '公車'),
        tram: L('Tram', 'Tranvía', 'Straßenbahn', '有轨电车', '輕軌／路面電車'),
        metro: L('Metro', 'Metro', 'U-Bahn', '地铁', '捷運／地鐵'),
        train: L('Train', 'Tren', 'Zug', '火车', '火車'),
        ferry: L('Ferry', 'Ferri', 'Fähre', '渡轮', '渡輪'),
      },
    }),
    {
      label: L('Only these', 'Solo estos', 'Nur diese', '仅限', '僅限'),
      help: L(
        'At a big station, keep only what you take: fewer departures to ask for, and more of yours. Empty: all.',
        'En una estación grande, deja solo lo que coges: menos salidas que pedir y más de las tuyas. Vacío: todo.',
        'An einem großen Bahnhof nur das, was du nimmst: weniger abzufragen, mehr von deinen. Leer: alles.',
        '在大型车站，只保留你乘坐的类型：请求更少，你的班次更多。留空：全部。',
        '在大型車站，只保留你搭乘的類型：請求更少，你的班次更多。留空：全部。',
      ),
    },
  ),
  departures: t.integer({
    default: 24,
    min: 6,
    max: 60,
    label: L('Departures asked per stop', 'Salidas pedidas por parada', 'Abfahrten pro Haltestelle', '每站请求的班次数', '每站請求的班次數'),
    advanced: true,
  }),
  provider: t.enum(['transitous'] as const, {
    default: 'transitous',
    label: L('Provider', 'Proveedor', 'Anbieter', '数据提供方', '資料提供者'),
    labels: { transitous: L('Transitous (worldwide, no key)', 'Transitous (todo el mundo, sin clave)', 'Transitous (weltweit, ohne Schlüssel)', 'Transitous（全球，无需密钥）', 'Transitous（全球，無需金鑰）') },
    advanced: true,
  }),
});

export type SourceOptions = Infer<typeof sourceOptions>;

/** A stop given as an id (as the list offers them: no spaces, an underscore) rather than a name to look up. */
export const isStopId = (s: string): boolean => !/\s/.test(s) && s.includes('_');

interface Memory {
  boards: Map<string, StopBoard & { dueAt: number }>;
  nearby?: { at: number; key: string; list: StopChoice[] };
  names?: Record<string, { id: string; at: number }>;
}
const memories = new Map<string, Memory>();
/** Forgets what was read (a new process, the tests). */
export function forgetTransit(): void {
  memories.clear();
}

let shared: HttpClient | null = null;
const httpOf = (fetchImpl?: typeof fetch) => (fetchImpl ? createHttp({ agent: AGENT, fetch: fetchImpl }) : (shared ??= createHttp({ agent: AGENT })));

/** When a stop is next worth asking, from what it answered. */
export function nextAskAt(board: Pick<StopBoard, 'departures' | 'error'>, at: number, intervalMs: number): number {
  if (board.error) return at + RETRY_MS;
  const ahead = board.departures.filter((d) => d.at > at);
  if (!ahead.length) return at + QUIET_MS;
  if (ahead.some((d) => d.realtime)) return at + Math.max(MIN, intervalMs);
  const last = ahead[ahead.length - 1]!.at;
  if (ahead.length < FEW_LEFT || last - at < RUNS_OUT_MS) return at + Math.max(MIN, intervalMs);
  // Timetable: until the list runs short, or half an hour.
  const short = ahead.length > FEW_LEFT ? ahead[ahead.length - FEW_LEFT]!.at : last - RUNS_OUT_MS;
  return Math.min(at + TIMETABLE_MS, Math.max(at + Math.max(MIN, intervalMs), Math.min(short, last - RUNS_OUT_MS)));
}

function namesFile(dataDir: string | undefined, profile: string | undefined): string | undefined {
  return dataDir ? join(dataDir, profile ? `names-${profile}.json` : 'names.json') : undefined;
}

export interface ReadTransit {
  options: SourceOptions;
  now: number;
  location?: Location;
  locale: string;
  intervalMs: number;
  profile?: string;
  dataDir?: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  log?: (msg: string) => void;
}

/** Reads the stops that are due, keeps the rest as they were (see the top of this file). */
export async function readTransit(o: ReadTransit): Promise<TransitData> {
  const provider: Provider = PROVIDERS[o.options.provider];
  const http = httpOf(o.fetch);
  const key = `${o.options.provider}|${o.profile ?? ''}`;
  const mem: Memory = memories.get(key) ?? { boards: new Map() };
  memories.set(key, mem);
  const language = o.locale;
  const file = namesFile(o.dataDir, o.profile);
  if (!mem.names) {
    try {
      mem.names = file ? (JSON.parse(readFileSync(file, 'utf8')) as Memory['names']) : {};
    } catch {
      mem.names = {};
    }
  }
  const names = mem.names!;

  const wanted = [...new Set(o.options.stops.map((s) => s.trim()).filter(Boolean))].slice(0, MAX_STOPS);
  const boards: (StopBoard & { dueAt?: number })[] = [];
  for (const query of wanted) {
    const was = mem.boards.get(query);
    if (was && was.dueAt > o.now) {
      boards.push(was);
      continue;
    }
    let id = isStopId(query) ? query : names[query]?.id;
    try {
      if (!id || (!isStopId(query) && o.now - (names[query]?.at ?? 0) > NAMES_MS)) {
        const found = await provider.search(http, query, o.location, { language, ...(o.signal ? { signal: o.signal } : {}) });
        if (!found.length) throw new Error(`no stop called “${query}”`);
        id = found[0]!.id;
        names[query] = { id, at: o.now };
        if (file) {
          mkdirSync(o.dataDir!, { recursive: true });
          writeFileSync(file, JSON.stringify(names));
        }
      }
      const got = await provider.departures(http, id, { n: o.options.departures, modes: o.options.modes, language, now: o.now, ...(o.signal ? { signal: o.signal } : {}) });
      const board: StopBoard = { id, query, name: got.name, ...(got.tz ? { tz: got.tz } : {}), departures: got.departures, notices: got.notices, fetchedAt: o.now };
      mem.boards.set(query, { ...board, dueAt: nextAskAt(board, o.now, o.intervalMs) });
      boards.push(board);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      o.log?.(`${query}: ${message}`);
      const board: StopBoard = was ? { ...was, error: message } : { id: id ?? query, query, name: query, departures: [], notices: [], fetchedAt: o.now, error: message };
      mem.boards.set(query, { ...board, dueAt: o.now + RETRY_MS });
      boards.push(board);
    }
  }
  for (const k of [...mem.boards.keys()]) if (!wanted.includes(k)) mem.boards.delete(k);

  // The stops around the user's place, for the options: once a day, and never at the cost of the departures.
  if (o.location) {
    const where = `${o.location.latitude.toFixed(3)},${o.location.longitude.toFixed(3)}`;
    if (!mem.nearby || mem.nearby.key !== where || o.now - mem.nearby.at > NEARBY_MS) {
      try {
        const list = await provider.nearby(http, o.location, { metres: NEARBY_METRES, language, ...(o.signal ? { signal: o.signal } : {}) });
        mem.nearby = { at: o.now, key: where, list: list.slice(0, 30) };
      } catch (err) {
        o.log?.(`stops nearby: ${err instanceof Error ? err.message : String(err)}`);
        mem.nearby = { at: o.now - NEARBY_MS + RETRY_MS * 5, key: where, list: mem.nearby?.list ?? [] };
      }
    }
  }
  return { provider: provider.id, stops: boards.map(({ dueAt: _due, ...b }) => b), nearby: mem.nearby?.list ?? [] };
}

const MODE_WORDS = {
  bus: L('bus', 'autobús', 'Bus', '公交', '公車'),
  coach: L('coach', 'autocar', 'Fernbus', '长途客车', '客運'),
  tram: L('tram', 'tranvía', 'Straßenbahn', '有轨电车', '路面電車'),
  metro: L('metro', 'metro', 'U-Bahn', '地铁', '捷運'),
  train: L('train', 'tren', 'Zug', '火车', '火車'),
  ferry: L('ferry', 'ferri', 'Fähre', '渡轮', '渡輪'),
  cable: L('cable car', 'teleférico', 'Seilbahn', '缆车', '纜車'),
  plane: L('plane', 'avión', 'Flugzeug', '飞机', '飛機'),
  other: L('other', 'otro', 'andere', '其他', '其他'),
} as const;

export const departuresSource = defineSource({
  id: 'departures',
  name: L('Departures', 'Salidas', 'Abfahrten', '发车', '發車'),
  description: L(
    'The next departures of your stops from Transitous (worldwide, community-run, no key): live times where the operator publishes them, the timetable otherwise. Asked only as often as it is worth it.',
    'Las próximas salidas de tus paradas, de Transitous (todo el mundo, comunitario, sin clave): en tiempo real donde el operador lo publica, del horario si no. Pedidas solo cuando merece la pena.',
    'Die nächsten Abfahrten deiner Haltestellen von Transitous (weltweit, gemeinschaftlich betrieben, ohne Schlüssel): Echtzeit, wo der Betreiber sie veröffentlicht, sonst der Fahrplan. Nur so oft abgefragt, wie es sich lohnt.',
    '来自 Transitous（全球、社区运营、无需密钥）的你所选车站的下一班次：运营方公布实时数据时为实时，否则为时刻表。只在需要时才请求。',
    '來自 Transitous（全球、社群營運、無需金鑰）的你所選車站的下一班次：營運方公布即時資料時為即時，否則為時刻表。只在需要時才請求。',
  ),
  profiles: true,
  options: sourceOptions,
  intervalMs: MIN,
  minIntervalMs: MIN,
  timeoutMs: 20_000,
  async read(ctx) {
    return readTransit({
      options: ctx.options as SourceOptions,
      now: ctx.now,
      locale: ctx.locale,
      intervalMs: ctx.intervalMs,
      dataDir: ctx.dataDir,
      signal: ctx.signal,
      log: ctx.log,
      ...(ctx.location ? { location: ctx.location } : {}),
      ...(ctx.profile ? { profile: ctx.profile } : {}),
    });
  },
  demo: ({ now, locale }) => demoTransit(now, locale),
  choices: {
    stops: (data, { t: tr }) => {
      const seen = new Set<string>();
      const out: { value: string; label: string; group?: string }[] = [];
      for (const s of data.stops) {
        if (seen.has(s.id)) continue;
        seen.add(s.id);
        out.push({ value: s.id, label: s.name, group: tr(L('Yours', 'Las tuyas', 'Deine', '你的', '你的')) });
      }
      for (const s of data.nearby) {
        if (seen.has(s.id)) continue;
        seen.add(s.id);
        const what = s.modes.map((m) => tr(MODE_WORDS[m])).join(', ');
        out.push({ value: s.id, label: [s.name, what, s.metres !== undefined ? `${s.metres} m` : ''].filter(Boolean).join(' · '), group: tr(L('Near your place', 'Cerca de tu lugar', 'In deiner Nähe', '你所在位置附近', '你所在位置附近')) });
      }
      return out;
    },
    lines: (data) => [...new Set(data.stops.flatMap((s) => s.departures.map((d) => d.line)).filter(Boolean))].sort().map((v) => ({ value: v })),
    destinations: (data) => [...new Set(data.stops.flatMap((s) => s.departures.map((d) => d.headsign)).filter(Boolean))].sort().map((v) => ({ value: v })),
  },
});
