/**
 * What a widget shows of the source's data: the departures of the stops,
 * lines and destinations its filters let through, in time order, and the
 * notices that concern them.
 */
import { L } from './i18n.ts';
import { matchFilter, t, type Filter } from '@kiosko/sdk';
import type { Departure, Notice, TransitData } from './types.ts';

export interface Shown extends Departure {
  stopName: string;
  /** The stop is one of several the widget shows. */
  manyStops: boolean;
}

export const filterOptions = {
  stops: t.filter({
    label: L('Stops', 'Paradas', 'Haltestellen', '车站', '車站'),
    help: L('Of the source’s stops, these (by name). Empty: all of them.', 'De las paradas de la fuente, estas (por nombre). Vacío: todas.', 'Von den Haltestellen der Quelle diese (nach Name). Leer: alle.', '数据源中的这些车站（按名称）。留空：全部。', '資料來源中的這些車站（按名稱）。留空：全部。'),
    choices: { source: 'transit/departures', list: 'stops' },
  }),
  lines: t.filter({
    label: L('Lines', 'Líneas', 'Linien', '线路', '路線'),
    help: L('"C3, U5, !N*": only these lines; ! leaves one out. Empty: all.', '«C3, U5, !N*»: solo estas líneas; ! deja una fuera. Vacío: todas.', '„C3, U5, !N*“: nur diese Linien; ! lässt eine weg. Leer: alle.', '“C3, U5, !N*”：仅这些线路；! 表示排除。留空：全部。', '「C3, U5, !N*」：僅這些路線；! 表示排除。留空：全部。'),
    choices: { source: 'transit/departures', list: 'lines' },
  }),
  destinations: t.filter({
    label: L('Destinations', 'Destinos', 'Ziele', '目的地', '目的地'),
    help: L('Only towards these (the direction you take). Empty: all.', 'Solo hacia estos (el sentido que coges). Vacío: todos.', 'Nur in diese Richtungen (die du nimmst). Leer: alle.', '仅前往这些方向（你乘坐的方向）。留空：全部。', '僅前往這些方向（你搭乘的方向）。留空：全部。'),
    choices: { source: 'transit/departures', list: 'destinations' },
  }),
};

export interface FilterValues {
  stops?: Filter;
  lines?: Filter;
  destinations?: Filter;
}

/** The departures a widget shows, from `from` on (already left ones out), in time order. */
export function shownDepartures(data: TransitData | undefined, o: FilterValues, from: number): Shown[] {
  if (!data) return [];
  const stops = data.stops.filter((s) => matchFilter([s.name, s.query, s.id], o.stops));
  const many = stops.length > 1;
  return stops
    .flatMap((s) => s.departures.map((d) => ({ ...d, stopName: s.name, manyStops: many })))
    .filter((d) => d.at >= from && matchFilter([d.line, d.lineName], o.lines) && matchFilter(d.headsign, o.destinations))
    .sort((a, b) => a.at - b.at || a.line.localeCompare(b.line));
}

/** The notices of the shown stops that concern the shown lines (or the whole stop). */
export function shownNotices(data: TransitData | undefined, o: FilterValues): Notice[] {
  if (!data) return [];
  const seen = new Set<string>();
  const out: Notice[] = [];
  for (const s of data.stops.filter((x) => matchFilter([x.name, x.query, x.id], o.stops))) {
    for (const n of s.notices) {
      if (seen.has(n.id)) continue;
      if (n.lines.length && !n.lines.some((line) => matchFilter(line, o.lines))) continue;
      seen.add(n.id);
      out.push(n);
    }
  }
  return out;
}

/** Whether the source has no stop to read (nothing set up yet). */
export const noStops = (data: TransitData | undefined): boolean => !!data && !data.demo && data.stops.length === 0;

/** The first failure among the shown stops, if all of them failed (nothing to show but why). */
export function failure(data: TransitData | undefined): string | undefined {
  if (!data?.stops.length) return undefined;
  return data.stops.every((s) => s.error && !s.departures.length) ? data.stops[0]!.error : undefined;
}
