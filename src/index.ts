/**
 * Public transport on the panel: the next departures of your stops as a
 * station's board, and when to leave to catch the next one. Worldwide,
 * through Transitous (community-run, MOTIS, no key): live times where the
 * operator publishes them, the timetable otherwise, and it says which.
 */
import { definePlugin } from '@kiosko/sdk';
import { departures } from './departures.ts';
import { L, LANGUAGES } from './i18n.ts';
import { leave } from './leave.ts';
import { HOSTS } from './providers/index.ts';
import { departuresSource } from './source.ts';
import { VERSION } from './version.ts';

export { departures } from './departures.ts';
export { leave } from './leave.ts';
export { departuresSource, SOURCE } from './source.ts';

export default definePlugin({
  id: 'transit',
  name: L('Public transport', 'Transporte público', 'Öffentlicher Verkehr', '公共交通', '大眾運輸'),
  version: VERSION,
  description: L(
    "Your stop's next departures on the panel: buses, trams, metro and trains, in real time where the operator publishes it and from the timetable otherwise, said plainly; and when to leave to catch the next one, given how long you walk to the stop. Worldwide through Transitous, with no key.",
    'Las próximas salidas de tu parada en el panel: autobuses, tranvías, metro y trenes, en tiempo real donde el operador lo publica y del horario si no, diciendo cuál es cuál; y cuándo salir para coger el siguiente, según lo que tardas a la parada. En todo el mundo con Transitous, sin clave.',
    'Die nächsten Abfahrten deiner Haltestelle auf dem Panel: Busse, Straßenbahnen, U-Bahn und Züge, in Echtzeit, wo der Betreiber sie veröffentlicht, sonst nach Fahrplan, und es sagt, was was ist; und wann du losmusst, um den nächsten zu erreichen, nach deinem Weg zur Haltestelle. Weltweit über Transitous, ohne Schlüssel.',
    '在面板上显示你所选车站的下一班次：公交、有轨电车、地铁和火车；运营方公布实时数据时为实时，否则为时刻表，并清楚标明；还会根据你步行到车站的时间，提醒你何时出发才能赶上下一班。通过 Transitous 覆盖全球，无需密钥。',
    '在面板上顯示你所選車站的下一班次：公車、路面電車、捷運和火車；營運方公布即時資料時為即時，否則為時刻表，並清楚標明；還會根據你步行到車站的時間，提醒你何時出發才能趕上下一班。透過 Transitous 涵蓋全球，無需金鑰。',
  ),
  author: 'Loksly',
  license: 'MIT',
  homepage: 'https://github.com/kiosko-lcd/kiosko-plugin-transit#readme',
  repository: 'https://github.com/kiosko-lcd/kiosko-plugin-transit',
  icon: 'bus',
  sdk: '^0.2.0',
  platforms: ['linux', 'darwin', 'win32'],
  languages: LANGUAGES,
  permissions: { network: HOSTS },
  resources: { memoryMb: 20, cpu: 'low' },
  widgets: [departures, leave],
  sources: [departuresSource],
});
