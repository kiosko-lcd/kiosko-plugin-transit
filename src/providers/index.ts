/** The providers of departures the source can ask (see provider.ts for what each does). */
import type { Provider } from './provider.ts';
import { transitous } from './transitous.ts';

export const PROVIDERS = { transitous } satisfies Record<string, Provider>;
export type ProviderId = keyof typeof PROVIDERS;
/** Every host any provider contacts: the plugin's network permissions. */
export const HOSTS = [...new Set(Object.values(PROVIDERS).flatMap((p) => p.hosts))];
