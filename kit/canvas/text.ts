// Writing on a canvas.

export const DISPLAY = 'Bagel Fat One', BODY = 'Bricolage Grotesque';
/** `edge` is the outline's color, or null for none, and `thick` how wide it is for the size of the letters. */
export type Ink = { color?: string; edge?: string | null; thick?: number; font?: string; weight?: number; align?: CanvasTextAlign; base?: CanvasTextBaseline };
const fontOf = (px: number, o: Ink) => { const f = o.font ?? DISPLAY; return `${o.weight ?? (f === DISPLAY ? 400 : 700)} ${px}px "${f}", "${BODY}", sans-serif`; };
/** Outlined writing, sized in whatever units are being drawn in. Best in pixels: see `labelAt`. */
export function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, o: Ink = {}) {
  const edge = o.edge === undefined ? '#33202a' : o.edge;
  g.font = fontOf(px, o); g.textAlign = o.align ?? 'center'; g.textBaseline = o.base ?? 'middle'; g.lineJoin = 'round';
  if (edge) { g.lineWidth = px * (o.thick ?? 0.24); g.strokeStyle = edge; g.strokeText(s, x, y); }
  g.fillStyle = o.color ?? '#fff'; g.fillText(s, x, y);
}
/** Outlined writing in world units, but set in real pixels and no smaller than `min` of them: canvas spaces letters badly at tiny sizes. */
export function labelAt(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, o: Ink & { min?: number } = {}) {
  const t = g.getTransform(), k = Math.hypot(t.a, t.b) || 1;
  g.save(); g.translate(x, y); g.scale(1 / k, 1 / k);
  label(g, s, 0, 0, Math.max(o.min ?? 11, size * k), o);
  g.restore();
}
/** How wide it would be written. */
export function widthOf(g: CanvasRenderingContext2D, s: string, px: number, o: Ink = {}) { g.font = fontOf(px, o); return g.measureText(s).width; }
/** Cut short to fit, with an ellipsis. */
export function clip(g: CanvasRenderingContext2D, s: string, px: number, most: number, o: Ink = {}) {
  g.font = fontOf(px, o);
  if (g.measureText(s).width <= most) return s;
  const letters = [...s];
  while (letters.length > 1 && g.measureText(letters.join('') + '…').width > most) letters.pop();
  return letters.join('') + '…';
}
export type Tag = { text: string; x: number; y: number; px: number; color?: string };
/** Names over things, in pixels. Give the nearest first: one that would cover another is left out. Gives back those drawn. */
export function nameTags(g: CanvasRenderingContext2D, tags: readonly Tag[], o: Ink = {}) {
  const drawn: (Tag & { half: number })[] = [], ink = { font: BODY, ...o };
  for (const t of tags) {
    const half = widthOf(g, t.text, t.px, ink) / 2;
    if (drawn.some(q => Math.abs(q.x - t.x) < q.half + half && Math.abs(q.y - t.y) < Math.max(q.px, t.px) * 1.1)) continue;
    drawn.push({ ...t, half });
    label(g, t.text, t.x, t.y, t.px, { ...ink, color: t.color ?? o.color });
  }
  return drawn;
}
