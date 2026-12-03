import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Field } from '@kiosko/sdk';
import plugin from './index.ts';
import { VERSION } from './version.ts';

const json = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

test('one version everywhere: package.json, the manifest, the plugin and its User-Agent', () => {
  const pkg = json('package.json');
  assert.equal(plugin.version, pkg.version);
  assert.equal(json('kiosko-manifest.json').version, pkg.version);
  assert.equal(VERSION, pkg.version);
  assert.equal(pkg.kiosko.id, plugin.id);
});

test('it contacts Transitous and nothing else; the stops the user writes are looked up there (a network risk)', () => {
  assert.deepEqual(plugin.permissions, { network: ['api.transitous.org'] });
  assert.deepEqual(plugin.languages, ['en', 'es', 'de', 'zh-Hant', 'zh-Hans']);
  const [source] = plugin.sources ?? [];
  assert.equal(source?.profiles, true);
  const props = (source!.options as { props: Record<string, Field & { item?: Field & { risk?: unknown } }> }).props;
  assert.equal(props.stops?.item?.risk, 'network');
});

test('demo data names no real place on the network: no domain in it', () => {
  const text = JSON.stringify([...(plugin.widgets ?? []).map((w) => w.demo?.({ options: {} as never, now: 0, locale: 'en' })), ...(plugin.sources ?? []).map((s) => s.demo?.({ now: 0, locale: 'en' }))]);
  assert.deepEqual([...text.matchAll(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi)].map((m) => m[0]), []);
});
