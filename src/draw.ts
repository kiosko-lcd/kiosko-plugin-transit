/**
 * The pieces both widgets draw: a line's badge (its name on its colour, or
 * the way it runs when the name is too long or missing), the mark of a live
 * time, a notice's triangle, and how a departure's time is written.
 */
import type { Graphics, RenderContext } from '@kiosko/sdk';
import { L } from './i18n.ts';
import type { Departure, Mode } from './types.ts';

type Ctx = Pick<RenderContext<any, any>, 'kit' | 'theme' | 't' | 'fmt'>;

/** Colours for lines whose operator gives none: distinct, quiet, readable with white. */
const PALETTE = ['#2f6fb3', '#b34a2f', '#2f8f5b', '#7a4bb3', '#b3872f', '#2f8f8f', '#b32f6c', '#5b6f2f', '#3f4fb3', '#8f5b2f', '#2f7a8f', '#8f2f2f'];

/** The same colour for the same line, every time (FNV-1a of its route). */
export function stableColor(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return PALETTE[h % PALETTE.length]!;
}

/** Dark or light ink for a background, by its relative luminance. */
export function inkOn(bg: string): string {
  const n = Number.parseInt(bg.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return lum > 0.4 ? '#111318' : '#ffffff';
}

export function badgeColors(d: Pick<Departure, 'color' | 'textColor' | 'routeId' | 'line'>): { bg: string; fg: string } {
  const bg = d.color ?? stableColor(d.routeId || d.line);
  return { bg, fg: d.textColor && d.textColor !== bg ? d.textColor : inkOn(bg) };
}

/** A way of travelling, drawn in a box of side `s` centred at (cx, cy). */
export function drawMode(g: Graphics, mode: Mode, cx: number, cy: number, s: number, color: string): void {
  g.save();
  g.translate(cx - s / 2, cy - s / 2);
  g.scale(s / 24, s / 24);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  };
  switch (mode) {
    case 'bus':
    case 'coach':
      rr(4, 3, 16, 15, 3);
      g.stroke();
      g.beginPath();
      g.moveTo(4, 11);
      g.lineTo(20, 11);
      g.stroke();
      for (const x of [8, 16]) {
        g.beginPath();
        g.arc(x, 20, 1.6, 0, Math.PI * 2);
        g.fill();
      }
      break;
    case 'tram':
      rr(5, 7, 14, 12, 3);
      g.stroke();
      g.beginPath();
      g.moveTo(9, 7);
      g.lineTo(12, 3);
      g.lineTo(15, 7);
      g.moveTo(8, 2.5);
      g.lineTo(16, 2.5);
      g.moveTo(5, 13);
      g.lineTo(19, 13);
      g.moveTo(8, 19);
      g.lineTo(6, 22);
      g.moveTo(16, 19);
      g.lineTo(18, 22);
      g.stroke();
      break;
    case 'metro':
    case 'train':
      rr(5, 3, 14, 15, mode === 'train' ? 5 : 3);
      g.stroke();
      g.beginPath();
      g.moveTo(5, 10);
      g.lineTo(19, 10);
      g.stroke();
      for (const x of [9, 15]) {
        g.beginPath();
        g.arc(x, 14, 1.3, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.moveTo(8, 18);
      g.lineTo(6, 22);
      g.moveTo(16, 18);
      g.lineTo(18, 22);
      if (mode === 'train') {
        g.moveTo(4, 22);
        g.lineTo(20, 22);
      }
      g.stroke();
      break;
    case 'ferry':
      g.beginPath();
      g.moveTo(3, 13);
      g.lineTo(21, 13);
      g.lineTo(18, 18);
      g.lineTo(6, 18);
      g.closePath();
      g.stroke();
      rr(8, 7, 8, 6, 1.5);
      g.stroke();
      g.beginPath();
      g.moveTo(3, 21.5);
      g.quadraticCurveTo(7.5, 19.5, 12, 21.5);
      g.quadraticCurveTo(16.5, 23.5, 21, 21.5);
      g.stroke();
      break;
    case 'cable':
      g.beginPath();
      g.moveTo(2, 4);
      g.lineTo(22, 8);
      g.moveTo(12, 6);
      g.lineTo(12, 10);
      g.stroke();
      rr(6, 10, 12, 11, 2.5);
      g.stroke();
      break;
    case 'plane':
      g.beginPath();
      g.moveTo(12, 2);
      g.lineTo(13.5, 9);
      g.lineTo(21, 13);
      g.lineTo(13.5, 12.5);
      g.lineTo(13, 18);
      g.lineTo(16, 21);
      g.lineTo(8, 21);
      g.lineTo(11, 18);
      g.lineTo(10.5, 12.5);
      g.lineTo(3, 13);
      g.lineTo(10.5, 9);
      g.closePath();
      g.fill();
      break;
    default:
      g.beginPath();
      g.arc(12, 12, 7, 0, Math.PI * 2);
      g.stroke();
  }
  g.restore();
}

/**
 * A line's badge at (x, y), `h` tall, at most `maxW` wide: its name on its
 * colour when the name fits whole, else the way it runs (a name is never
 * cut: "南港展覽館－頂埔" becomes the metro's mark). Returns its width.
 */
export function drawBadge(g: Graphics, ctx: Ctx, d: Departure, x: number, y: number, h: number, maxW: number): number {
  const { kit, theme } = ctx;
  const { bg, fg } = badgeColors(d);
  const pad = h * 0.28;
  const font = { size: Math.round(h * 0.62), family: theme.fonts.sansBold };
  let label = d.line;
  let size = font.size;
  if (label) {
    size = kit.fitSize(g, label, Math.max(0, maxW - pad * 2), font, Math.max(9, Math.round(h * 0.42)));
    if (kit.measureTracked(g, label, { ...font, size }) > maxW - pad * 2) label = '';
  }
  const w = label ? Math.min(maxW, Math.max(h * 1.3, kit.measureTracked(g, label, { ...font, size }) + pad * 2)) : Math.min(maxW, h * 1.3);
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(h * 0.22, 6));
  g.fill();
  if (label) kit.drawTracked(g, label, x + w / 2, y + h / 2 + size * 0.36, { size, family: theme.fonts.sansBold, color: fg, align: 'center' });
  else drawMode(g, d.mode, x + w / 2, y + h / 2, h * 0.74, fg);
  return w;
}

/** The mark of a live time: two arcs, as a signal, from a dot at its lower left. `s` is its height; it stays right of x. */
export function drawLive(g: Graphics, x0: number, y: number, s: number, color: string): void {
  const x = x0 + s * 0.2;
  g.save();
  g.strokeStyle = color;
  g.lineWidth = Math.max(1.2, s * 0.13);
  g.lineCap = 'round';
  for (const r of [0.45, 0.85]) {
    g.beginPath();
    g.arc(x, y + s, s * r, -Math.PI / 2, 0);
    g.stroke();
  }
  g.beginPath();
  g.arc(x, y + s, s * 0.12, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.restore();
}

/** A notice's triangle, `s` tall, its left at x and top at y. */
export function drawTriangle(g: Graphics, x: number, y: number, s: number, color: string): void {
  g.save();
  g.strokeStyle = color;
  g.fillStyle = color;
  const lw = Math.max(1.2, s * 0.11);
  g.lineWidth = lw;
  g.lineJoin = 'round';
  // Inside its square, stroke and all.
  g.beginPath();
  g.moveTo(x + s / 2, y + lw / 2);
  g.lineTo(x + s - lw / 2, y + s * 0.9);
  g.lineTo(x + lw / 2, y + s * 0.9);
  g.closePath();
  g.stroke();
  g.fillRect(x + s / 2 - s * 0.05, y + s * 0.3, s * 0.1, s * 0.3);
  g.fillRect(x + s / 2 - s * 0.05, y + s * 0.68, s * 0.1, s * 0.1);
  g.restore();
}

export const NOW = L('now', 'ahora', 'jetzt', '即将发车', '即將發車');
export const CANCELLED = L('cancelled', 'cancelado', 'fällt aus', '已取消', '已取消');

/**
 * When a departure leaves, as a board says it: "now", minutes while it is
 * within `countdownMs`, the clock time after.
 */
export function whenText(ctx: Ctx, d: Pick<Departure, 'at'>, now: number, countdownMs: number): string {
  const ms = d.at - now;
  if (ms < 30_000) return ctx.t(NOW);
  if (ms < countdownMs) return ctx.fmt.duration(ms, { round: 'up' });
  return ctx.fmt.time(d.at);
}

/** How late (or early) a live departure is, when by a minute or more: "+12 min", "−1 min". */
export function delayText(ctx: Ctx, d: Pick<Departure, 'at' | 'scheduled' | 'realtime'>): string | null {
  if (!d.realtime) return null;
  const ms = d.at - d.scheduled;
  if (Math.abs(ms) < 60_000) return null;
  return `${ms > 0 ? '+' : '−'}${ctx.fmt.duration(Math.abs(ms), { round: 'nearest' })}`;
}
