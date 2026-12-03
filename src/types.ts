/**
 * What the source reads and the widgets paint: the next departures of the
 * user's stops, from whichever provider (providers/), in one shape.
 */

/** How a line runs, as the badge draws it. */
export type Mode = 'bus' | 'coach' | 'tram' | 'metro' | 'train' | 'ferry' | 'cable' | 'plane' | 'other';

export interface Departure {
  /** Stable for this run of this line from this stop: the same in two reads. */
  id: string;
  stopId: string;
  /** The line's short name as the operator writes it ("C3", "U5", "42", "Sprinter"); may be long or empty. */
  line: string;
  /** Its longer name, when there is one ("南港展覽館－頂埔"). */
  lineName: string;
  /** The route, for a stable colour when the operator gives none. */
  routeId: string;
  mode: Mode;
  /** The operator's colours, `#rrggbb`, when it gives them. */
  color?: string;
  textColor?: string;
  /** Where it goes. */
  headsign: string;
  /** When it leaves: the prediction when there is one, else the timetable. Epoch ms. */
  at: number;
  /** When the timetable says. Epoch ms. */
  scheduled: number;
  /** `at` is a live prediction or observation, not the timetable. */
  realtime: boolean;
  /** Platform, track or bay, when given. */
  platform?: string;
  /** Cancelled at this stop (the stop skipped or the whole run). */
  cancelled: boolean;
  /** Who runs it, for the credit. */
  agency: string;
}

/** A notice the operator publishes for a stop or its lines (works, a lift out of order…). */
export interface Notice {
  id: string;
  text: string;
  severity?: 'info' | 'warning' | 'severe';
  /** The lines whose departures carried it (empty: the whole stop). */
  lines: string[];
}

export interface StopBoard {
  /** The provider's stop id. */
  id: string;
  /** What the user wrote for it (an id or a name to look up). */
  query: string;
  name: string;
  /** The stop's time zone, when the provider says. */
  tz?: string;
  departures: Departure[];
  notices: Notice[];
  /** When this stop was last asked. Epoch ms. */
  fetchedAt: number;
  /** Why the last ask failed, if it did (the departures are the last good ones). */
  error?: string;
}

/** A stop to offer in the options. */
export interface StopChoice {
  id: string;
  name: string;
  modes: Mode[];
  /** Metres from the user's place, when known. */
  metres?: number;
}

export interface TransitData {
  provider: string;
  stops: StopBoard[];
  /** Stops near the user's place, for the options. */
  nearby: StopChoice[];
  /** Sample data (the gallery, the demo). */
  demo?: boolean;
}
