// The club's own pieces and vinyl boards, for canvas and for the page.
import { POCKET, type PieceKind, type Side } from './rules.ts';

export const LIGHT = '#f1e7c9', DARK = '#7da377', INK = '#1c1a1f', LAMP = '#ffd35c', SKY = '#63c3f5', RED = '#e2412f';
/** Teams differ in shape as well as color. */
export const TEAMS = [{ name: 'Gold', color: '#ffcc3f', badge: 'M12 1.500l3 7 7.6.6-5.8 5 1.8 7.400L12 17.500l-6.6 4 1.8-7.4-5.8-5L9 8.500z' }, { name: 'Blue', color: SKY, badge: 'M12 1 22 12 12 23 2 12z' }] as const;
export const NAMES: Record<PieceKind, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const WORTH: Record<PieceKind, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Drawn in a 100 by 100 box: the outline, then lines and spots on top of it. */
const ART: Record<PieceKind, { body: string; lines: string; spots?: string }> = {
  p: {
    body: 'M50 20c10 0 17 7 17 16 0 6-3 10-7 13l8 3c3 1 3 7 0 8h-7c1 9 5 13 11 17 5 3 7 6 7 13H21c0-7 2-10 7-13 6-4 10-8 11-17h-7c-3-1-3-7 0-8l8-3c-4-3-7-7-7-13 0-9 7-16 17-16z',
    lines: 'M39 60h22M30 79h40',
  },
  r: {
    body: 'M24 16c0-2 1-3 3-3h9c2 0 3 1 3 3v6h6v-6c0-2 1-3 3-3h4c2 0 3 1 3 3v6h6v-6c0-2 1-3 3-3h9c2 0 3 1 3 3v19c0 2-1 3-2 4l-7 6 2 23 8 5c3 2 5 5 5 9v8H18v-8c0-4 2-7 5-9l8-5 2-23-7-6c-1-1-2-2-2-4z',
    lines: 'M33 45h34M31 68h38M24 79h52',
  },
  n: {
    body: 'M40 10c2-2 4-1 5 1l4 7c20 2 33 18 34 42 0 11-1 20-2 30H27c0-15 5-22 14-30 4-4 6-7 6-11-4 3-9 4-13 4-4 5-9 9-13 8-6 0-11-6-10-12 1-5 4-8 7-13 4-6 6-11 12-16 2-3 5-5 8-6z',
    lines: 'M58 27c9 7 14 18 14 32M30 79h50', spots: 'M34 31a4 4 0 1 0 8 0 4 4 0 1 0-8 0z',
  },
  b: {
    body: 'M50 6c5 0 8 3 8 7 0 3-1 5-3 6 11 7 18 17 18 28 0 7-4 12-9 15l3 2c3 1 3 7 0 8h-5c1 3 4 5 8 6 6 2 9 5 9 12H21c0-7 3-10 9-12 4-1 7-3 8-6h-5c-3-1-3-7 0-8l3-2c-5-3-9-8-9-15 0-11 7-21 18-28-2-1-3-3-3-6 0-4 3-7 8-7z',
    lines: 'M56 48l10-16M38 72h24M28 81h44',
  },
  q: {
    body: 'M10 25a6.5 6.5 0 1 1 9 5l11 17 1-25a6.5 6.5 0 1 1 8-1l11 22 11-22a6.5 6.5 0 1 1 8 1l1 25 11-17a6.5 6.5 0 1 1 9-5c0 4-3 6-5 7l-9 35 4 8c3 4 5 7 5 15H15c0-8 2-11 5-15l4-8-9-35c-2-1-5-3-5-7z',
    lines: 'M25 63c16-5 34-5 50 0M22 75c18-5 38-5 56 0',
  },
  k: {
    body: 'M45 4h10c2 0 2 2 2 3v4h5c2 0 3 1 3 2v6c0 2-1 3-3 3h-5v8c8-7 20-8 28-3 10 7 10 22 2 32l-11 10 3 4c3 4 5 8 5 17H16c0-9 2-13 5-17l3-4-11-10C5 49 5 34 15 27c8-5 20-4 28 3v-8h-5c-2 0-3-1-3-3v-6c0-1 1-2 3-2h5V7c0-1 0-3 2-3z',
    lines: 'M50 34v28M26 69c16-5 32-5 48 0M21 79c18-4 40-4 58 0',
  },
};
/** How much of its square a piece fills. Pawns are smaller, so the pieces that matter stand out. */
const SIZE: Record<PieceKind, number> = { p: 0.95, n: 0.98, b: 0.98, r: 0.93, q: 0.98, k: 1 };
const COAT = [{ body: '#fffaf0', edge: INK, line: '#8a6f45', spot: INK }, { body: '#38343f', edge: '#121015', line: '#d8c9a5', spot: '#fff3d2' }];
const paths = new Map<PieceKind, { body: Path2D; lines: Path2D; spots: Path2D }>();
function pathsOf(k: PieceKind) {
  let p = paths.get(k);
  if (!p) paths.set(k, p = { body: new Path2D(ART[k].body), lines: new Path2D(ART[k].lines), spots: new Path2D(ART[k].spots ?? '') });
  return p;
}
export const kindOf = (ch: string) => ch.toLowerCase() as PieceKind;
export const sideOf = (ch: string): Side => (ch === ch.toLowerCase() ? 1 : 0);
export const charOf = (k: PieceKind, side: Side) => (side ? k : k.toUpperCase());

/** A piece in the square whose middle is x,y. `ch` is as in a board's squares. */
export function paintPiece(g: CanvasRenderingContext2D, ch: string, x: number, y: number, size: number) {
  const k = kindOf(ch), p = pathsOf(k), c = COAT[sideOf(ch)], s = (size * 0.97 * SIZE[k]) / 100;
  g.save();
  g.translate(x, y + size * 0.46 - 92 * s); g.scale(s, s); g.translate(-50, 0);
  g.lineJoin = g.lineCap = 'round';
  g.globalAlpha *= 0.25; g.fillStyle = '#000'; g.beginPath(); g.ellipse(50, 91, 38, 7, 0, 0, 7); g.fill(); g.globalAlpha /= 0.25;
  if (sideOf(ch)) { g.strokeStyle = '#fff6dc99'; g.lineWidth = 11; g.stroke(p.body); }
  g.strokeStyle = c.edge; g.lineWidth = 6.5; g.stroke(p.body);
  g.fillStyle = c.body; g.fill(p.body);
  g.strokeStyle = c.line; g.lineWidth = 5; g.stroke(p.lines);
  g.fillStyle = c.spot; g.fill(p.spots);
  g.restore();
}
/** The same piece for the page. */
export function pieceSvg(ch: string) {
  const k = kindOf(ch), a = ART[k], c = COAT[sideOf(ch)];
  return `<svg viewBox="-6 -2 112 102" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">${sideOf(ch) ? `<path d="${a.body}" fill="none" stroke="#fff6dc" stroke-opacity=".7" stroke-width="12"/>` : ''}<path d="${a.body}" fill="${c.body}" stroke="${c.edge}" stroke-width="6.5"/><path d="${a.lines}" fill="none" stroke="${c.line}" stroke-width="5"/>${a.spots ? `<path d="${a.spots}" fill="${c.spot}"/>` : ''}</svg>`;
}
export const badgeSvg = (team: number) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TEAMS[team].badge}" fill="${TEAMS[team].color}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/></svg>`;

export const square = (sq: number) => 'abcdefgh'[sq & 7] + (8 - (sq >> 3));
/** Where a square is drawn: its column and row on screen. The same turns a place on screen back into a square. */
export const turned = (sq: number, flip: boolean) => (flip ? 63 - sq : sq);

/** The empty vinyl board, `s` to a square. */
export function paintBoard(g: CanvasRenderingContext2D, x: number, y: number, s: number, flip = false, coords = true) {
  g.fillStyle = LIGHT; g.fillRect(x, y, s * 8, s * 8);
  g.fillStyle = DARK;
  for (let i = 0; i < 64; i++) if (((i & 7) + (i >> 3)) & 1) g.fillRect(x + (i & 7) * s, y + (i >> 3) * s, s, s);
  if (!coords) return;
  g.font = `700 ${s * 0.2}px "Bricolage Grotesque"`; g.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i & 1 ? '#55784f' : LIGHT; g.textAlign = 'right';
    g.fillText(square(turned(56 + i, flip))[0], x + (i + 0.95) * s, y + 7.87 * s);
    g.fillStyle = i & 1 ? LIGHT : '#55784f'; g.textAlign = 'left';
    g.fillText(square(turned(i * 8, flip))[1], x + 0.05 * s, y + (i + 0.15) * s);
  }
}
/** Fills one square. */
export function tint(g: CanvasRenderingContext2D, x: number, y: number, s: number, sq: number, flip: boolean, color: string) {
  const at = turned(sq, flip);
  g.fillStyle = color; g.fillRect(x + (at & 7) * s, y + (at >> 3) * s, s, s);
}
/** A dot on a square you may move to, or corners round a piece you may take. */
export function paintTarget(g: CanvasRenderingContext2D, x: number, y: number, s: number, sq: number, flip: boolean, taken: boolean, color = '#1c3a2cb0') {
  const at = turned(sq, flip), cx = x + ((at & 7) + 0.5) * s, cy = y + ((at >> 3) + 0.5) * s;
  g.fillStyle = g.strokeStyle = color; g.beginPath();
  if (taken) { g.lineWidth = s * 0.09; g.arc(cx, cy, s * 0.44, 0, 7); g.stroke(); } else { g.arc(cx, cy, s * 0.15, 0, 7); g.fill(); }
}
/** A king in check: red all round, with a thick frame for anyone who can't tell red from green. */
export function paintCheck(g: CanvasRenderingContext2D, x: number, y: number, s: number, sq: number, flip: boolean) {
  const at = turned(sq, flip), cx = x + (at & 7) * s, cy = y + (at >> 3) * s;
  g.fillStyle = RED; g.globalAlpha = 0.72; g.fillRect(cx, cy, s, s); g.globalAlpha = 1;
  g.strokeStyle = '#fff'; g.lineWidth = s * 0.05; g.strokeRect(cx + s * 0.04, cy + s * 0.04, s * 0.92, s * 0.92);
}
export function paintArrow(g: CanvasRenderingContext2D, x: number, y: number, s: number, from: number, to: number, flip: boolean, color: string) {
  const a = turned(from, flip), b = turned(to, flip), x1 = x + ((a & 7) + 0.5) * s, y1 = y + ((a >> 3) + 0.5) * s, x2 = x + ((b & 7) + 0.5) * s, y2 = y + ((b >> 3) + 0.5) * s;
  g.strokeStyle = g.fillStyle = color; g.lineWidth = s * 0.14; g.lineCap = 'round';
  if (from === to) { g.beginPath(); g.arc(x1, y1, s * 0.42, 0, 7); g.stroke(); return; }
  const t = Math.atan2(y2 - y1, x2 - x1), c = Math.cos(t), n = Math.sin(t);
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 - c * s * 0.35, y2 - n * s * 0.35); g.stroke();
  g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - c * s * 0.42 - n * s * 0.22, y2 - n * s * 0.42 + c * s * 0.22); g.lineTo(x2 - c * s * 0.42 + n * s * 0.22, y2 - n * s * 0.42 - c * s * 0.22); g.fill();
}
export const START = 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR';
export const pocketIndex = (k: PieceKind) => POCKET.indexOf(k as (typeof POCKET)[number]);
