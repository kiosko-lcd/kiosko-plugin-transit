/**
 * `transit/leave`: when to leave for the next departure you can still
 * catch, given your walk to the stop. "Leave in 4 min" in big, the line and
 * when it leaves (live or timetable, with its delay) under it, and the next
 * ones after. Amber, then red, as the moment comes (thresholds as options),
 * keeping its tile meanwhile; it passes its turn when nothing leaves soon.
 *
 * A full-screen alert only for a departure you could have taken being
 * cancelled — the one signal every feed gives reliably. The operators'
 * notices are on the departures board, not over the screen.
 */
import { createFormatters, defineWidget, t, type Alert, type Graphics, type Infer, type Localized, type RenderContext } from '@kiosko/sdk';
import { CANCELLED, delayText, drawBadge, drawLive, whenText } from './draw.ts';
import { NOTHING_SOON, SET_UP } from './departures.ts';
import { L, LANGUAGES } from './i18n.ts';
import { failure, filterOptions, noStops, shownDepartures, type Shown } from './pick.ts';
import { demoTransit } from './demo.ts';
import { SOURCE } from './source.ts';
import type { TransitData } from './types.ts';

const MIN = 60_000;
/** How far ahead it looks: beyond this, nothing "leaves soon". */
export const HORIZON_MS = 2 * 60 * MIN;
/** A cancellation is announced when the departure was this close. */
export const CANCEL_WINDOW_MS = 30 * MIN;

const LEAVE_IN = L('Leave in {d}', 'Sal en {d}', 'Los in {d}', '{d}后出发', '{d}後出發');
const LEAVE_NOW = L('Leave now', 'Sal ya', 'Jetzt los', '现在出发', '現在出發');
const LEAVES_AT = L('leaves {time}', 'sale a las {time}', 'fährt {time}', '{time} 发车', '{time} 發車');
const THEN = L('then', 'después', 'danach', '之后', '之後');
const CANCELLED_TITLE = L('{line} at {time} cancelled', '{line} de las {time} cancelado', '{line} um {time} fällt aus', '{time} 的 {line} 已取消', '{time} 的 {line} 已取消');

export const leaveOptions = t.object({
  walkMs: t.duration({
    default: 5 * MIN,
    label: L('Walk to the stop', 'Camino a la parada', 'Weg zur Haltestelle', '步行到车站', '步行到車站'),
    help: L('How long it takes you to get there: the time to leave is the departure minus this.', 'Lo que tardas en llegar: la hora de salir es la de la salida menos esto.', 'Wie lange du dorthin brauchst: Losgehen ist Abfahrt minus diese Zeit.', '你到达车站需要的时间：出发时间 = 发车时间 − 此时间。', '你到達車站需要的時間：出發時間 = 發車時間 − 此時間。'),
  }),
  ...filterOptions,
  warnMs: t.duration({
    default: 5 * MIN,
    label: L('Amber when leaving within', 'Ámbar cuando quede para salir', 'Gelb, wenn Losgehen in', '出发前多久显示琥珀色', '出發前多久顯示琥珀色'),
    help: L('And it keeps its tile from then on.', 'Y desde entonces se queda la tesela.', 'Und ab dann behält es seine Kachel.', '从那时起保持占用方块。', '從那時起保持佔用方塊。'),
  }),
  alertMs: t.duration({ default: 2 * MIN, label: L('Red when leaving within', 'Rojo cuando quede para salir', 'Rot, wenn Losgehen in', '出发前多久显示红色', '出發前多久顯示紅色') }),
  alertCancelled: t.boolean({
    default: true,
    label: L('Full-screen alert when one you could take is cancelled', 'Aviso a pantalla completa si se cancela una que podías coger', 'Vollbild-Hinweis, wenn eine erreichbare Fahrt ausfällt', '你能赶上的班次取消时全屏提醒', '你能趕上的班次取消時全螢幕提醒'),
  }),
});

type Opts = Infer<typeof leaveOptions>;
type Ctx = RenderContext<Opts, undefined>;

/** The departures you can still catch (leaving now at the latest), cancelled ones out, in order. */
export function catchable(data: TransitData | undefined, o: Opts, now: number): Shown[] {
  return shownDepartures(data, o, now + o.walkMs - 15_000).filter((d) => !d.cancelled && d.at - now <= HORIZON_MS + o.walkMs);
}

/** How long until you must leave for `d`. */
const leaveIn = (d: Shown, o: Opts, now: number) => d.at - o.walkMs - now;

function line(g: Graphics, ctx: Ctx, text: string, x: number, y: number, maxW: number, font: { size: number; family: string; color: string }): void {
  ctx.kit.drawTracked(g, ctx.kit.truncate(g, text, maxW, font), x, y, font);
}

function render(g: Graphics, ctx: Ctx): void {
  const { box, kit, theme, options: o, now } = ctx;
  const data = ctx.sources[SOURCE] as TransitData | undefined;
  const say = (text: string) => {
    const size = Math.max(11, Math.round(Math.min(28, box.h * 0.22, box.w / 16)));
    const font = { size, family: theme.fonts.sans, color: theme.colors.inkDim };
    const lines = kit.wrapLines(g, text, box.w, Math.max(1, Math.floor(box.h / (size * 1.4))), font);
    lines.forEach((l, i) => kit.drawTracked(g, l, box.x, box.y + (box.h - lines.length * size * 1.4) / 2 + size * (1.05 + i * 1.4), font));
  };
  if (noStops(data)) return say(ctx.t(SET_UP));
  const why = failure(data);
  if (why) return say(why);
  const next = catchable(data, o, now);
  const first = next[0];
  if (!first) return say(ctx.t(NOTHING_SOON));

  const ms = leaveIn(first, o, now);
  const big = ms < 30_000 ? ctx.t(LEAVE_NOW) : ctx.t(LEAVE_IN).replace('{d}', ctx.fmt.duration(ms, { round: 'up' }));
  const color = ms <= o.alertMs ? theme.colors.alert : ms <= o.warnMs ? theme.colors.warn : theme.colors.ink;
  const wide = box.w / box.h > 2.4 && box.w >= 480;
  const bigW = wide ? box.w * (box.w >= 1000 ? 0.52 : 0.46) : box.w;
  // Fitted and placed by its ink: big and bold, a "J" ("Jetzt los") paints before its origin, past the tile's edge.
  const bigFont = { size: Math.round(Math.min(box.h * (wide ? 0.42 : 0.26), 140)), family: theme.fonts.sansBold, color, ink: true };
  // The sentence whole, never cut: it shrinks to fit.
  bigFont.size = kit.fitSize(g, big, bigW, bigFont, 10);

  const detailW = wide ? box.w - bigW - box.w * 0.04 : box.w;
  // Details as big as their room allows: about 16 characters to a line at most.
  const detailSize = Math.round(Math.max(11, Math.min(wide ? box.h * 0.13 : box.h * 0.1, detailW / 9, 48)));
  const df = { size: detailSize, family: theme.fonts.sans, color: theme.colors.inkDim };
  // The departure: its badge, where it goes, and when it leaves (with the live mark and the delay).
  const at = ctx.t(LEAVES_AT).replace('{time}', ctx.fmt.time(first.at));
  const delay = delayText(ctx, first);
  const later = next.slice(1, 4).map((d) => whenText(ctx, d, now, 0));
  const cancelledSoon = shownDepartures(data, o, now + o.walkMs - 15_000).filter((d) => d.cancelled && d.at <= first.at);

  const block = (x: number, y: number, w: number) => {
    // Line 1: badge + destination.
    const bh = Math.round(detailSize * 1.45);
    const bw = drawBadge(g, ctx, first, x, y, bh, Math.min(w * 0.35, bh * 4.4));
    line(g, ctx, first.headsign || first.lineName, x + bw + detailSize * 0.5, y + bh / 2 + detailSize * 0.38, w - bw - detailSize * 0.5, { ...df, size: detailSize, color: theme.colors.ink });
    // Line 2: when it leaves, live or timetable, and the delay; whole pieces only.
    let y2 = y + bh + detailSize * 1.35;
    let x2 = x;
    // The live mark goes with its time: both, or neither.
    const mark = first.realtime ? detailSize * 0.95 : 0;
    const atW = kit.measureTracked(g, at, df);
    if (x2 + mark + atW <= x + w) {
      if (mark) drawLive(g, x2, y2 - detailSize * 0.85, detailSize * 0.7, theme.colors.accent);
      kit.drawTracked(g, at, x2 + mark, y2, df);
      x2 += mark + atW;
    }
    if (delay) {
      const piece = `  ${delay}`;
      const pw = kit.measureTracked(g, piece, df);
      if (x2 + pw <= x + w) kit.drawTracked(g, piece, x2, y2, { ...df, color: first.at > first.scheduled ? theme.colors.warn : theme.colors.ok });
    }
    // Line 3: the next ones, or what was cancelled before it.
    y2 += detailSize * 1.35;
    if (y2 > box.y + box.h) return;
    if (cancelledSoon.length) {
      const c = cancelledSoon[cancelledSoon.length - 1]!;
      const text = `${c.line ? `${c.line} ` : ''}${ctx.fmt.time(c.at)} ${ctx.t(CANCELLED)}`;
      if (kit.measureTracked(g, text, df) <= w) kit.drawTracked(g, text, x, y2, { ...df, color: theme.colors.alert });
      return;
    }
    if (!later.length) return;
    let text = ctx.t(THEN);
    for (const l of later) {
      const more = `${text} ${l}`;
      if (kit.measureTracked(g, more, df) > w) break;
      text = `${more}${l === later[later.length - 1] ? '' : ' ·'}`;
    }
    if (text !== ctx.t(THEN)) kit.drawTracked(g, text.replace(/ ·$/, ''), x, y2, { ...df, color: theme.colors.inkFaint });
  };

  if (wide) {
    kit.drawTracked(g, big, box.x, box.y + box.h / 2 + bigFont.size * 0.36, bigFont);
    const x = box.x + bigW + box.w * 0.04;
    const h = detailSize * 1.45 + detailSize * 2.7;
    block(x, box.y + (box.h - h) / 2, box.x + box.w - x);
  } else {
    const h = bigFont.size * 1.2 + detailSize * 1.45 + detailSize * 3.2;
    const top = box.y + Math.max(0, (box.h - h) / 2);
    kit.drawTracked(g, big, box.x, top + bigFont.size * 0.95, bigFont);
    block(box.x, top + bigFont.size * 1.35, box.w);
  }
}

export const leave = defineWidget<typeof leaveOptions, undefined>({
  id: 'leave',
  name: L('Leave now', 'Hora de salir', 'Losgehen', '出发提醒', '出發提醒'),
  description: L(
    'When to leave for the next departure you can still catch, given your walk to the stop: "Leave in 4 min", amber and then red as the moment comes; the line, when it leaves and its delay, and the ones after. A full-screen alert if one you could take is cancelled.',
    'Cuándo salir para la próxima salida que aún puedes coger, según lo que tardas a la parada: «Sal en 4 min», en ámbar y luego en rojo según se acerca; la línea, cuándo sale y su retraso, y las siguientes. Un aviso a pantalla completa si se cancela una que podías coger.',
    'Wann du losmusst, um die nächste erreichbare Abfahrt zu schaffen, nach deinem Weg zur Haltestelle: „Los in 4 Min.“, erst gelb, dann rot; Linie, Abfahrt und Verspätung, und die nächsten. Ein Vollbild-Hinweis, wenn eine erreichbare Fahrt ausfällt.',
    '根据你步行到车站的时间，告诉你何时出发才能赶上下一班：“4 分钟后出发”，临近时先变琥珀色再变红色；显示线路、发车时间、延误及之后的班次。你能赶上的班次取消时全屏提醒。',
    '根據你步行到車站的時間，告訴你何時出發才能趕上下一班：「4 分鐘後出發」，臨近時先變琥珀色再變紅色；顯示路線、發車時間、誤點及之後的班次。你能趕上的班次取消時全螢幕提醒。',
  ),
  icon: 'footprints',
  category: 'info',
  tags: ['transit', 'public transport', 'commute', 'departures'],
  size: { min: { w: 220, h: 90 }, preferred: { w: 600, h: 240 } },
  sources: [SOURCE],
  options: leaveOptions,
  redraw: ({ sources, options, now }) => {
    const first = catchable(sources[SOURCE] as TransitData | undefined, options, now)[0];
    return first && leaveIn(first, options, now) < 3 * MIN ? { everyMs: 15_000 } : 'minute';
  },
  urgent: ({ sources, options, now }) => {
    const first = catchable(sources[SOURCE] as TransitData | undefined, options, now)[0];
    return !!first && leaveIn(first, options, now) <= options.warnMs;
  },
  empty: ({ sources, options, now }) => {
    const data = sources[SOURCE] as TransitData | undefined;
    if (!data || noStops(data) || failure(data)) return false;
    return catchable(data, options, now).length === 0;
  },
  idle: ({ sources, options, now }) => {
    const first = catchable(sources[SOURCE] as TransitData | undefined, options, now)[0];
    return !first || leaveIn(first, options, now) > 30 * MIN;
  },
  alerts: ({ sources, options, now }) => {
    if (!options.alertCancelled) return [];
    const data = sources[SOURCE] as TransitData | undefined;
    return shownDepartures(data, options, now + options.walkMs - 15_000)
      .filter((d) => d.cancelled && d.scheduled - now <= CANCEL_WINDOW_MS)
      .map(
        (d): Alert => ({
          id: `cancelled-${d.id}`,
          level: 'warn',
          // No formatters here: the title in each language, its time written as that language does.
          title: Object.fromEntries(
            LANGUAGES.map((lang) => [lang, (CANCELLED_TITLE as Record<string, string>)[lang]!.replace('{line}', d.line || d.headsign).replace('{time}', createFormatters({ locale: lang, now }).time(d.scheduled))]),
          ) as Localized,
          text: [d.headsign, d.stopName].filter(Boolean).join(' · '),
          source: d.agency || 'Transitous',
          icon: 'circle-x',
          expiresAt: d.scheduled + 5 * MIN,
        }),
      );
  },
  demo: ({ now, locale }) => ({ sources: { [SOURCE]: demoTransit(now, locale) } }),
  render: (g, ctx) => render(g, ctx as Ctx),
});
