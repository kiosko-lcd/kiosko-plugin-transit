/**
 * `transit/departures`: a stop's departures board. Each row: the line's
 * badge, where it goes, the platform, and when it leaves ("now", "4 min",
 * or the clock time further ahead), with the mark of a live time when the
 * operator publishes one and the delay beside it; a cancelled one says so.
 * Under the rows, the operator's notices for the lines shown, and the credit
 * Transitous asks for.
 *
 * Nothing is ever cut through a figure: a time, a delay or a platform that
 * doesn't fit whole is left out whole (the destination is what gives way).
 */
import { defineWidget, drawEmpty, drawMore, listLayout, listOptions, t, type Graphics, type Infer, type RenderContext } from '@kiosko/sdk';
import { CANCELLED, delayText, drawBadge, drawLive, drawTriangle, whenText } from './draw.ts';
import { L } from './i18n.ts';
import { failure, filterOptions, noStops, shownDepartures, shownNotices, type Shown } from './pick.ts';
import { demoTransit } from './demo.ts';
import { SOURCE } from './source.ts';
import type { TransitData } from './types.ts';

const MIN = 60_000;

export const NOTHING_SOON = L('No departures ahead', 'Sin salidas por delante', 'Keine Abfahrten in Sicht', '暂无班次', '暫無班次');
export const SET_UP = L(
  'Choose your stops in Settings → Data sources → Departures',
  'Elige tus paradas en Ajustes → Fuentes de datos → Salidas',
  'Wähle deine Haltestellen unter Einstellungen → Datenquellen → Abfahrten',
  '在“设置 → 数据源 → 发车”中选择你的车站',
  '在「設定 → 資料來源 → 發車」中選擇你的車站',
);
const CREDIT = 'Transitous · OpenStreetMap';
const CREDIT_SHORT = 'Transitous';
const PLATFORM = L('platform {p}', 'vía {p}', 'Gleis {p}', '{p} 站台', '{p} 月台');
const TIMETABLE = L('timetable {time}', 'horario {time}', 'Plan {time}', '原定 {time}', '原定 {time}');

export const boardOptions = t.object({
  ...listOptions({ layouts: ['one-line', 'detailed'] }),
  ...filterOptions,
  walkMs: t.duration({
    default: 0,
    label: L('Hide what leaves before I get there', 'Ocultar lo que sale antes de llegar yo', 'Ausblenden, was abfährt, bevor ich dort bin', '隐藏我赶不上的班次', '隱藏我趕不上的班次'),
    help: L('Your walk to the stop: departures sooner than this are not shown. 0: show them all.', 'Lo que tardas andando a la parada: no se muestran las salidas antes de eso. 0: todas.', 'Dein Weg zur Haltestelle: Abfahrten davor werden nicht gezeigt. 0: alle.', '步行到车站所需时间：在此之前发车的班次不显示。0：全部显示。', '步行到車站所需時間：在此之前發車的班次不顯示。0：全部顯示。'),
  }),
  countdownMs: t.duration({
    default: 30 * MIN,
    label: L('Count down to departures within', 'Cuenta atrás para las salidas en menos de', 'Countdown für Abfahrten innerhalb von', '倒计时显示的时间范围', '倒數顯示的時間範圍'),
    help: L('Sooner ones in minutes; later ones at their clock time.', 'Las más cercanas en minutos; las demás a su hora.', 'Frühere in Minuten, spätere mit Uhrzeit.', '较近的显示分钟数，较远的显示时刻。', '較近的顯示分鐘數，較遠的顯示時刻。'),
  }),
  showPlatform: t.boolean({ default: true, label: L('Platform', 'Andén o vía', 'Gleis oder Steig', '站台', '月台') }),
  showNotices: t.boolean({ default: true, label: L('The operator’s notices', 'Los avisos del operador', 'Hinweise des Betreibers', '运营方公告', '營運方公告') }),
});

type Ctx = RenderContext<Infer<typeof boardOptions>, undefined>;

function message(g: Graphics, ctx: Ctx, text: string): void {
  drawEmpty(g, ctx, text);
}

/** What a row shows, right to left: the time always, then whatever else fits whole. */
function drawRow(g: Graphics, ctx: Ctx, d: Shown, row: { x: number; y: number; w: number; h: number }, sizes: { text: number; detail: number; timeW: number }, detailed: boolean): void {
  const { kit, theme, options, now } = ctx;
  const ink = d.cancelled ? theme.colors.inkFaint : theme.colors.ink;
  const lineH = detailed ? row.h / 2 : row.h;
  const badgeH = Math.round(Math.min(lineH * 0.78, sizes.text * 1.5));
  const cy = row.y + lineH / 2;
  const badgeW = drawBadge(g, ctx, d, row.x, cy - badgeH / 2, badgeH, Math.min(row.w * 0.3, badgeH * 4.4));
  const gap = Math.round(sizes.text * 0.6);
  const right = row.x + row.w;

  // When: right-aligned in a column as wide as the widest of the rows.
  const time = d.cancelled ? ctx.t(CANCELLED) : whenText(ctx, d, now, options.countdownMs);
  const timeFont = { size: sizes.text, family: theme.fonts.sansBold, color: d.cancelled ? theme.colors.alert : d.realtime ? theme.colors.ink : theme.colors.inkDim, align: 'right' as const };
  kit.drawTracked(g, time, right, cy + sizes.text * 0.36, timeFont);
  let end = right - Math.max(sizes.timeW, kit.measureTracked(g, time, timeFont)) - gap * 0.6;
  if (d.realtime && !d.cancelled) {
    const s = sizes.text * 0.62;
    drawLive(g, end - s * 0.9, cy - s * 0.62, s, theme.colors.accent);
    end -= s * 1.1;
  }
  // One line: the delay and the platform beside the time, if each fits whole.
  const small = { size: Math.round(sizes.text * 0.78), family: theme.fonts.sans };
  const textStart = row.x + badgeW + gap;
  // The destination keeps room for about eight letters; a delay or a platform that would take it goes, whole.
  const minDest = sizes.text * 5.5;
  if (!detailed) {
    const extras: { text: string; color: string }[] = [];
    const delay = d.cancelled ? null : delayText(ctx, d);
    if (delay) extras.push({ text: delay, color: d.at > d.scheduled ? theme.colors.warn : theme.colors.ok });
    if (options.showPlatform && d.platform) extras.push({ text: d.platform, color: theme.colors.inkDim });
    for (const e of extras) {
      const w = kit.measureTracked(g, e.text, small);
      if (end - w - gap < textStart + minDest) continue;
      kit.drawTracked(g, e.text, end - gap * 0.5, cy + small.size * 0.36, { ...small, color: e.color, align: 'right' });
      end -= w + gap;
    }
  }
  const destFont = { size: sizes.text, family: detailed ? theme.fonts.sansBold : theme.fonts.sans, color: ink };
  const dest = kit.truncate(g, d.headsign || d.lineName || d.line, Math.max(0, end - gap * 0.5 - textStart), destFont);
  kit.drawTracked(g, dest, textStart, cy + sizes.text * 0.36, destFont);
  if (d.cancelled) {
    g.save();
    g.strokeStyle = theme.colors.inkFaint;
    g.lineWidth = Math.max(1, sizes.text * 0.08);
    g.beginPath();
    g.moveTo(textStart, cy);
    g.lineTo(textStart + kit.measureTracked(g, dest, destFont), cy);
    g.stroke();
    g.restore();
  }
  if (!detailed) return;

  // Detailed: a second line of whole facts, as many as fit: the delay, the platform, the timetable's time, the stop, the operator.
  const facts: { text: string; color: string }[] = [];
  const delay = d.cancelled ? null : delayText(ctx, d);
  if (delay) facts.push({ text: delay, color: d.at > d.scheduled ? theme.colors.warn : theme.colors.ok });
  if (options.showPlatform && d.platform) facts.push({ text: ctx.t(PLATFORM).replace('{p}', d.platform), color: theme.colors.inkDim });
  if (d.realtime && delay) facts.push({ text: ctx.t(TIMETABLE).replace('{time}', ctx.fmt.time(d.scheduled)), color: theme.colors.inkFaint });
  if (d.manyStops) facts.push({ text: d.stopName, color: theme.colors.inkDim });
  if (d.agency) facts.push({ text: d.agency, color: theme.colors.inkFaint });
  const dFont = { size: sizes.detail, family: theme.fonts.sans };
  const y2 = row.y + lineH + lineH / 2 + sizes.detail * 0.36;
  let x = textStart;
  const sep = ' · ';
  for (const f of facts) {
    const lead = x > textStart ? sep : '';
    const w = kit.measureTracked(g, lead + f.text, dFont);
    if (x + w > right) break;
    if (lead) kit.drawTracked(g, lead, x, y2, { ...dFont, color: theme.colors.inkFaint });
    kit.drawTracked(g, f.text, x + kit.measureTracked(g, lead, dFont), y2, { ...dFont, color: f.color });
    x += w;
  }
}

function render(g: Graphics, ctx: Ctx): void {
  const { box, kit, theme, options, now } = ctx;
  const data = ctx.sources[SOURCE] as TransitData | undefined;
  if (noStops(data)) return message(g, ctx, ctx.t(SET_UP));
  const why = failure(data);
  if (why) return message(g, ctx, why);
  const all = shownDepartures(data, options, now + options.walkMs - 30_000);
  if (!all.length) return message(g, ctx, ctx.t(NOTHING_SOON));

  // Room for the notice and the credit, under the rows.
  const notices = options.showNotices ? shownNotices(data, options) : [];
  const footSize = Math.max(10, Math.min(16, Math.round(box.h * 0.055)));
  const footH = notices.length || box.h >= 110 ? Math.round(footSize * 1.7) : 0;
  // A long bar gets columns (earliest first, down then across), so the rows can be big enough to read across the room.
  const columns = box.w >= 900 && box.w / box.h > 2.4 ? Math.max(1, Math.min(3, Math.floor(box.w / 560), Math.ceil(all.length / 2))) : 1;
  const colGap = columns > 1 ? Math.round(box.w * 0.025) : 0;
  const colW = (box.w - colGap * (columns - 1)) / columns;
  const perColumn = Math.ceil(all.length / columns);
  const list = { ...box, w: colW, h: box.h - footH };
  const sizes = { 'one-line': { min: 30, max: 64 }, detailed: { min: 52, max: 110 } };
  const auto = (b: { w: number; h: number }, n: number) => (b.h / n >= 60 && b.w >= 360 ? 'detailed' : 'one-line');
  // Rows as the first column fits them; the last column says how many more there are.
  const plan = listLayout(list, columns > 1 ? perColumn : all.length, options, { sizes, auto });
  const detailed = plan.layout === 'detailed';
  const textSize = Math.round(Math.max(11, detailed ? plan.rowH * 0.3 : plan.textSize));
  const detailSize = Math.round(Math.max(10, detailed ? plan.rowH * 0.22 : plan.detailSize));
  const perShown = plan.rows.length;
  const shown = all.slice(0, perShown * columns);
  // The time column: as wide as the widest time shown, so the rows line up.
  const tf = { size: textSize, family: theme.fonts.sansBold };
  const timeW = Math.max(...shown.map((d) => kit.measureTracked(g, d.cancelled ? ctx.t(CANCELLED) : whenText(ctx, d, now, options.countdownMs), tf)));
  for (let c = 0; c < columns; c++) {
    const dx = c * (colW + colGap);
    plan.rows.forEach((r, i) => {
      const d = shown[c * perShown + i];
      if (!d) return;
      const row = { ...r, x: r.x + dx };
      drawRow(g, ctx, d, row, { text: textSize, detail: detailSize, timeW }, detailed);
      if (i < plan.rows.length - 1 && shown[c * perShown + i + 1]) {
        g.fillStyle = theme.colors.surfaceEdge;
        g.fillRect(row.x, row.y + row.h - 0.5, row.w, 1);
      }
    });
  }
  const hidden = all.length - shown.length;
  // "+N more" where the plan left room for it, in the last column.
  if (hidden > 0 && plan.more) drawMore(g, ctx, { hidden, more: { ...plan.more, x: plan.more.x + (columns - 1) * (colW + colGap) } }, { indent: 0 });

  if (!footH) return;
  const y = box.y + box.h - footH / 2;
  const cf = { size: Math.round(footSize * 0.85), family: theme.fonts.sans, color: theme.colors.inkFaint, align: 'right' as const };
  let creditW = 0;
  for (const c of [CREDIT, CREDIT_SHORT]) {
    const w = kit.measureTracked(g, c, cf);
    if (w <= box.w * (notices.length ? 0.32 : 1)) {
      kit.drawTracked(g, c, box.x + box.w, y + cf.size * 0.36, cf);
      creditW = w + footSize;
      break;
    }
  }
  if (!notices.length) return;
  const n = notices[0]!;
  const color = n.severity === 'severe' ? theme.colors.alert : theme.colors.warn;
  drawTriangle(g, box.x, y - footSize * 0.5, footSize, color);
  const more = notices.length > 1 ? ` ${ctx.plural(notices.length - 1, { en: { other: '(+{n} more)' }, es: { other: '(+{n} más)' }, de: { other: '(+{n} weitere)' }, 'zh-Hans': { other: '（另有 {n} 条）' }, 'zh-Hant': { other: '（另有 {n} 則）' } })}` : '';
  const nf = { size: footSize, family: theme.fonts.sans, color: theme.colors.inkDim };
  const room = box.w - footSize * 1.4 - creditW;
  const tail = more && kit.measureTracked(g, more, nf) < room * 0.4 ? more : '';
  const text = kit.truncate(g, n.text, Math.max(0, room - kit.measureTracked(g, tail, nf)), nf) + tail;
  kit.drawTracked(g, text, box.x + footSize * 1.4, y + footSize * 0.36, nf);
}

export const departures = defineWidget<typeof boardOptions, undefined>({
  id: 'departures',
  name: L('Departures', 'Salidas', 'Abfahrten', '发车', '發車'),
  description: L(
    "Your stop's next departures, as a station's board: the line, where it goes, the platform and when it leaves, with the delay when the operator publishes live times; cancellations and the operator's notices too.",
    'Las próximas salidas de tu parada, como el panel de una estación: la línea, adónde va, el andén y cuándo sale, con el retraso cuando el operador publica tiempo real; también las cancelaciones y los avisos del operador.',
    'Die nächsten Abfahrten deiner Haltestelle wie auf einer Bahnhofstafel: Linie, Ziel, Gleis und Abfahrt, mit Verspätung, wenn der Betreiber Echtzeit veröffentlicht; auch Ausfälle und Hinweise des Betreibers.',
    '像车站的发车牌一样显示你所选车站的下一班次：线路、目的地、站台和发车时间；运营方提供实时数据时显示延误，也显示取消和运营方公告。',
    '像車站的發車看板一樣顯示你所選車站的下一班次：路線、目的地、月台和發車時間；營運方提供即時資料時顯示誤點，也顯示取消和營運方公告。',
  ),
  icon: 'bus',
  category: 'info',
  tags: ['transit', 'public transport', 'departures', 'bus', 'train', 'metro', 'tram'],
  size: { min: { w: 240, h: 90 }, preferred: { w: 600, h: 300 } },
  sources: [SOURCE],
  options: boardOptions,
  redraw: 'minute',
  empty: ({ sources, options, now }) => {
    const data = sources[SOURCE] as TransitData | undefined;
    if (!data || noStops(data) || failure(data)) return false;
    return shownDepartures(data, options, now + options.walkMs - 30_000).length === 0;
  },
  idle: ({ sources, options, now }) => !shownDepartures(sources[SOURCE] as TransitData | undefined, options, now + options.walkMs - 30_000).some((d) => d.at - now < 60 * MIN),
  demo: ({ now, locale }) => ({ sources: { [SOURCE]: demoTransit(now, locale) } }),
  render: (g, ctx) => render(g, ctx as Ctx),
});
