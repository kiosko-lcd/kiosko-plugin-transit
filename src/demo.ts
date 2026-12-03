/**
 * Sample departures for the gallery, the editor and the browser demo: a
 * believable station of no real city (no operator's name or logo), times
 * counted from `now` so it always looks alive; live and timetable times, a
 * delay, a cancellation and a notice, so every case shows.
 */
import { localize } from '@kiosko/sdk';
import { L } from './i18n.ts';
import type { Departure, Mode, TransitData } from './types.ts';

const MIN = 60_000;

const STOP = L('Central Station', 'Estación Central', 'Hauptbahnhof', '中央车站', '中央車站');
const PLACES = {
  airport: L('Airport T2', 'Aeropuerto T2', 'Flughafen T2', '机场 T2', '機場 T2'),
  oldTown: L('Old Town', 'Casco Antiguo', 'Altstadt', '老城区', '舊城區'),
  university: L('University', 'Universidad', 'Universität', '大学城', '大學城'),
  harbour: L('Harbour', 'Puerto', 'Hafen', '港口', '港口'),
  stadium: L('Stadium', 'Estadio', 'Stadion', '体育场', '體育場'),
  hospital: L('General Hospital', 'Hospital General', 'Klinikum', '综合医院', '綜合醫院'),
  riverside: L('Riverside', 'La Ribera', 'Flussufer', '河滨', '河濱'),
};
const NOTICE = L(
  'The lift to platform 2 is out of service until Friday.',
  'El ascensor del andén 2 está fuera de servicio hasta el viernes.',
  'Der Aufzug zu Gleis 2 ist bis Freitag außer Betrieb.',
  '2 号站台的电梯停用至周五。',
  '2 號月台的電梯停用至週五。',
);

interface Line {
  line: string;
  mode: Mode;
  color: string;
}
const M2: Line = { line: 'M2', mode: 'metro', color: '#c62f6b' };
const B42: Line = { line: '42', mode: 'bus', color: '#2f6fb3' };
const T1: Line = { line: 'T1', mode: 'tram', color: '#2f8f5b' };
const S3: Line = { line: 'S3', mode: 'train', color: '#d9822b' };
const B27: Line = { line: '27', mode: 'bus', color: '#6d5ba8' };

export function demoTransit(now: number, locale: string): TransitData {
  const place = (k: keyof typeof PLACES) => localize(PLACES[k], locale);
  // Whole minutes from now, so "4 min" reads the same all minute long.
  const base = Math.floor(now / MIN) * MIN;
  const dep = (l: Line, to: keyof typeof PLACES, min: number, o: { late?: number; live?: boolean; platform?: string; cancelled?: boolean } = {}): Departure => {
    const scheduled = base + min * MIN + 20_000;
    return {
      id: `demo-${l.line}-${to}-${min}`,
      stopId: 'demo_central',
      line: l.line,
      lineName: '',
      routeId: `demo-${l.line}`,
      mode: l.mode,
      color: l.color,
      textColor: '#ffffff',
      headsign: place(to),
      scheduled,
      at: scheduled + (o.late ?? 0) * MIN,
      realtime: o.live ?? false,
      ...(o.platform ? { platform: o.platform } : {}),
      cancelled: o.cancelled ?? false,
      agency: '',
    };
  };
  return {
    provider: 'transitous',
    demo: true,
    stops: [
      {
        id: 'demo_central',
        query: 'demo_central',
        name: localize(STOP, locale),
        departures: [
          dep(M2, 'airport', 1, { live: true }),
          dep(B42, 'oldTown', 2, { live: true, late: 2 }),
          dep(T1, 'university', 4),
          dep(S3, 'harbour', 8, { live: true, platform: '2' }),
          dep(M2, 'stadium', 9, { live: true }),
          dep(B27, 'hospital', 12, { cancelled: true, live: true }),
          dep(B42, 'riverside', 14),
          dep(S3, 'airport', 19, { live: true, late: 3, platform: '1' }),
          dep(T1, 'oldTown', 24),
          dep(M2, 'airport', 34, { live: true }),
          dep(S3, 'harbour', 38, { platform: '2' }),
        ],
        notices: [{ id: 'demo-lift', text: localize(NOTICE, locale), severity: 'info', lines: [] }],
        fetchedAt: now,
      },
    ],
    nearby: [
      { id: 'demo_central', name: localize(STOP, locale), modes: ['metro', 'train', 'tram', 'bus'], metres: 120 },
      { id: 'demo_market', name: 'Market Square', modes: ['tram', 'bus'], metres: 340 },
    ],
  };
}
