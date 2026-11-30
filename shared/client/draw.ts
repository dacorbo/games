// Canvas helpers for any game.
// Lighten (f > 0) or darken (f < 0) a #rrggbb colour.
export const shade = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16), to = f < 0 ? 0 : 255, a = Math.abs(f);
  const ch = (s: number) => Math.round(((n >> s) & 255) * (1 - a) + to * a);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};
// Stable per-cell variety without storing anything.
export const hash = (c: number) => { const v = Math.sin(c * 127.1 + 3.7) * 43758.5; return v - Math.floor(v); };

/** Matches the canvas to its size on screen, clears it, and returns that size in pixels. */
export function fit(g: CanvasRenderingContext2D) {
  const cv = g.canvas, r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  return { w, h };
}
export function pen(g: CanvasRenderingContext2D) {
  const box = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const disc = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const ring = (x: number, y: number, r: number, c: string, w: number, from = 0, to = 7) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, from, to); g.stroke(); };
  const pill = (x: number, y: number, w: number, h: number, r: number, c: string, edge?: string, lw = 0.05) => {
    g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = c; g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = lw; g.stroke(); }
  };
  const line = (x1: number, y1: number, x2: number, y2: number, c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  // Pixel art from rows of letters, centred on 0,0; each letter picks a colour from pal.
  const pixels = (rows: string[], pal: Record<string, string>, size: number) => {
    const s = size / rows.length;
    rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) box(-size / 2 + x * s, -size / 2 + y * s, s + 0.004, s + 0.004, pal[ch]); }));
  };
  return { box, disc, ring, pill, line, pixels };
}
