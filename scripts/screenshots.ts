/**
 * The pictures of the README and the store (docs/*.png), painted by Kiosko's
 * own compositor with the sample data, at the sizes panels have.
 *
 *   node --conditions=source scripts/screenshots.ts
 */
import { writeFileSync } from 'node:fs';
import { Registry, composeWidget, normalize } from '@kiosko/core';
import { themeById } from '@kiosko/sdk';
import core from '@kiosko/plugin-core';
import plugin from '../src/index.ts';

const registry = new Registry();
registry.add(core);
registry.add(plugin);
const cfg = normalize({ locale: 'en', theme: 'midnight', location: { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' } });
const theme = themeById('midnight');
const now = Date.parse('2026-11-05T08:21:10');

const shots: [string, string, number, number, Record<string, unknown>?][] = [
  ['departures.png', 'departures', 600, 300],
  ['departures-bar.png', 'departures', 1880, 440],
  ['departures-square.png', 'departures', 480, 480],
  ['departures-small.png', 'departures', 320, 240],
  ['leave.png', 'leave', 600, 240],
  ['leave-bar.png', 'leave', 1880, 440],
  ['leave-small.png', 'leave', 320, 240],
];
for (const [file, w, width, height, options] of shots) {
  const r = composeWidget({ cfg, registry, theme, type: `transit/${w}`, width, height, now, ...(options ? { options } : {}), ...(w === 'departures' ? { title: 'Central Station' } : {}) });
  writeFileSync(new URL(`../docs/${file}`, import.meta.url), r.canvas.toBuffer('image/png'));
  console.log(`docs/${file}`);
}
