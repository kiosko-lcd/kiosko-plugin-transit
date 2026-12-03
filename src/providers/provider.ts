/**
 * What a provider of departures does for the source: the next departures of
 * a stop, stops by name near a place, and the stops around a place. One
 * module per provider (Transitous today; a city's own API or a GTFS-Realtime
 * feed could follow), all answering in the plugin's own shape (types.ts).
 */
import type { HttpClient, Location } from '@kiosko/sdk';
import type { Departure, Notice, StopChoice } from '../types.ts';

export interface DeparturesAsk {
  /** How many departures to ask for. */
  n: number;
  /** Only these ways of travelling (provider's own names); empty: all. */
  modes: string[];
  /** The user's language, for names the operator translates. */
  language: string;
  now: number;
  signal?: AbortSignal;
}

export interface StopDepartures {
  /** The stop's name as the operator writes it. */
  name: string;
  tz?: string;
  departures: Departure[];
  notices: Notice[];
}

export interface Provider {
  id: string;
  /** Hosts it contacts, for the plugin's permissions. */
  hosts: string[];
  departures(http: HttpClient, stopId: string, ask: DeparturesAsk): Promise<StopDepartures>;
  /** Stops whose name matches `text`, best first, near `near` when given. */
  search(http: HttpClient, text: string, near: Location | undefined, o: { language: string; signal?: AbortSignal }): Promise<StopChoice[]>;
  /** The stops around `near`, nearest first. */
  nearby(http: HttpClient, near: Location, o: { metres: number; language: string; signal?: AbortSignal }): Promise<StopChoice[]>;
}
