# kiosko-plugin-transit

Your stop's next departures on the panel: buses, trams, metro and trains, in real time where the operator publishes it and from the timetable otherwise, and it says which; and when to leave to catch the next one, given how long you walk to the stop. Worldwide, through [Transitous](https://transitous.org), with no key.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![Departures](docs/departures-bar.png)

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-transit`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-transit
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

## Requirements

Nothing to sign up for. Your place in **Settings** (for the stops around it), and one to three stops in **Settings → Data sources → Departures**: pick them from the list of stops around your place, or write a name ("Alexanderplatz", "Sol"), looked up near your place once and remembered.

Coverage is Transitous's: the timetables operators publish openly (GTFS) and, where they have them, their live feeds (GTFS-Realtime, SIRI). That is most of Europe and much of the world, but not everything: in Madrid, for example, it has Cercanías, Renfe and the regional buses, but not Metro de Madrid nor EMT's city buses. See [transitous.org/sources](https://transitous.org/sources/) for what it has, or try your stop in [its journey planner](https://transitous.org).

## What it does on your machine

- **Internet**: `api.transitous.org`, and nothing else.
- **Files**: the names you wrote and the stop each one is (`names.json` in its data folder), so it doesn't look them up again.

## Widgets

### Departures — `transit/departures`

A station's board: the line's badge in its colour, where it goes, the platform and when it leaves ("now", "4 min", or the clock time further ahead). A **live time** has the signal mark and the delay beside it (`+12 min`); a time without the mark is the **timetable's**: the operator publishes no live data for it, and the board doesn't pretend. A cancelled departure says so; the operator's notices for the lines shown run under the rows. On a long bar the departures spread over columns, so the rows stay big enough to read across the room.

Filters by stop, line (`C3, U5, !N*`) and destination; **Hide what leaves before I get there** (your walk to the stop); how far ahead to count down in minutes; rows and layout (one line or detailed, with the platform, the timetable's time, the stop and the operator).

![Departures](docs/departures.png)

### Leave now — `transit/leave`

When to leave for the next departure you can still catch, given your **walk to the stop**: "Leave in 4 min" in big, the line and when it leaves (live or timetable, with its delay), and the ones after. Amber, then red as the moment comes (both thresholds are options), keeping its tile meanwhile; with nothing leaving soon (the night) it gives its turn to the tile's other widgets.

![Leave now](docs/leave.png)

Lines whose name is too long for a badge ("南港展覽館－頂埔") get the way they run instead (a metro, a tram, a bus…); lines the operator gives no colour get one of their own, the same every time. Nothing is ever cut through a figure: in a narrow tile a delay or a platform goes, whole, and the destination gives way.

## Data source

`transit/departures`, with **profiles**: "home" and "work", each with its own stops, and each widget picks one.

| Option | |
|---|---|
| Stops | Up to three: ids from the list, or names to look up near your place. |
| Only these | Bus, tram, metro, train, ferry: at a big station, ask only for what you take. |
| Departures asked per stop | 24 by default (advanced). |

**Light on Transitous**, a service run by volunteers. Kiosko reads the source every minute, but a stop is only asked when it is worth it: every minute while its departures come with live times; with the timetable only, when what it has runs short (fewer than six ahead, or the last one within 20 minutes) and at least every half hour; every 15 minutes when nothing is ahead (the night); two minutes after a failure, showing the last good departures meanwhile. The stops around your place, once a day. A source runs only while some widget on an enabled screen shows it.

## Alerts

One, from **Leave now**: a departure you could still have taken, of the lines and destinations it shows, **cancelled** (warn, full screen, until it would have left). It is the one disruption signal every feed gives reliably; the operators' notices (works, a lift out of order…) go on the board instead, not over the screen. **Full-screen alert when one you could take is cancelled** turns it off.

## Tested against

- **The real Transitous** (MOTIS 2, API version 6 for stop times), on 2 and 3 December 2026: Madrid (Cercanías at Sol: live times on every departure, delays up to 23 minutes, a cancellation, works notices), Amsterdam Centraal (live and timetable side by side, platforms, GVB's notice), Taipei (the metro at 台北車站: timetable only, no line colours) and Berlin Alexanderplatz (timetable at night, live times appearing for the U-Bahn and the S-Bahn), plus a stop search and the stops around a place. Its answers are recorded in `src/fixtures` (`scripts/capture-transitous.ts`, a handful of requests) and the tests read them.
- **A Kiosko 0.2.23 sandbox** with the plugin isolated in its own process and a real stop in Berlin given by name: looked up once, remembered, both widgets painted from live answers.
- Not tried: a provider other than Transitous (there is none yet), and weeks of running against one stop.

## Credits and licences

Departures and stops come from [Transitous](https://transitous.org), which builds them from the open data of each operator ([its sources](https://transitous.org/sources/), each under its publisher's licence) and from [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors, ODbL). The board shows "Transitous · OpenStreetMap" when there is room. Transitous is for open-source, non-commercial use, as Kiosko and this plugin are; its [usage policy](https://transitous.org/api/) asks for a User-Agent with a contact (this plugin sends `kiosko-plugin-transit/0.1.0 Kiosko (+https://kioskolcd.dev)`) and light use. If it is useful to you, consider [donating to Transitous](https://transitous.org/donate/).

## Development

```sh
npm test                                            # the tests, on Transitous's recorded answers
npm run check                                       # types
node --conditions=source scripts/screenshots.ts     # docs/*.png from the sample data
node --conditions=source scripts/capture-transitous.ts   # record its answers again (a few requests; don't loop it)
```

## License

MIT. The recorded answers in `src/fixtures` are Transitous's data (see *Credits and licences*).
