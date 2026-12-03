/** The plugin's version, as package.json says (plugin.test.ts checks they agree), and how it names itself to the services it asks. */
export const VERSION = '0.1.0';
/**
 * Transitous asks every client to name itself, its version and a way to reach whoever runs it.
 * createHttp adds Kiosko and its site (https://kioskolcd.dev) after this.
 */
export const AGENT = `kiosko-plugin-transit/${VERSION}`;
