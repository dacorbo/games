import * as G from './rules.ts';
import { INK, LAMP, RED, SKY, START, TEAMS, paintBoard, paintCheck, paintPiece, paintTarget, tint } from './board.ts';
import { along, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const DESK = '#5c3823';
const at = (s: string) => s.charCodeAt(0) - 97 + (8 - Number(s[1])) * 8;
/** A position by square, such as { e1: 'K' }. */
type Set = Record<string, string>;
type On = { flip?: boolean; from?: string; to?: string; check?: string; dots?: string[]; hide?: string };
/** A board in a picture. Says where each square's middle is. */
function board(k: Kit, x: number, y: number, s: number, set: Set | string, o: On = {}) {
  k.box(x - 0.1, y - 0.1, s * 8 + 0.2, s * 8 + 0.2, INK);
  paintBoard(k.g, x, y, s, o.flip, s > 0.7);
  for (const q of [o.from, o.to]) if (q) tint(k.g, x, y, s, at(q), !!o.flip, '#f5c93aa8');
  if (o.check) paintCheck(k.g, x, y, s, at(o.check), !!o.flip);
  const mid = (q: string | number) => { const n = typeof q === 'string' ? at(q) : q, i = o.flip ? 63 - n : n; return [x + ((i & 7) + 0.5) * s, y + ((i >> 3) + 0.5) * s] as const; };
  const list = typeof set === 'string' ? [...set].map((ch, i) => [i, ch] as const) : Object.entries(set).map(([q, ch]) => [at(q), ch] as const);
  for (const [i, ch] of list) if (ch !== '.' && i !== (o.hide ? at(o.hide) : -1)) { const [px, py] = mid(i); paintPiece(k.g, ch, px, py, s); }
  for (const q of o.dots ?? []) paintTarget(k.g, x, y, s, at(q), !!o.flip, typeof set !== 'string' && !!set[q]);
  return mid;
}
const desk = (k: Kit) => k.box(k.x, k.y, k.w, k.h, DESK);
const pocket = (k: Kit, x: number, y: number, list: string, on = -1) => { k.pill(x, y, 1.15 * list.length + 0.2, 1.3, 0.2, '#3b2214'); [...list].forEach((ch, i) => { if (i === on) k.pill(x + 0.1 + i * 1.15, y + 0.08, 1.15, 1.14, 0.15, LAMP); paintPiece(k.g, ch, x + 0.68 + i * 1.15, y + 0.65, 1.1); }); };
const name = (k: Kit, s: string, x: number, y: number, color: string) => k.tag(s, x, y, { size: 3.2, color, ink: INK });
const GOLD = TEAMS[0].color;

// ---- both games ----
const start = (): Picture => ({ view: [0, 0, 16], loop: 4, still: 1, draw(k) { desk(k); board(k, 4.4, 0.9, 0.9, START); k.tag('You', 2.4, 7.2); k.arrow(3.1, 7.2, 4.1, 7.2); } });
const moving: Picture = { view: [0, 0, 16], loop: 4.4, still: 1.6, draw(k, t) {
  desk(k);
  const done = t > 2.6, set: Set = { e1: 'K', d1: 'R', f2: 'P', g2: 'P', h2: 'P', g8: 'k', f7: 'p', g7: 'p', h7: 'p', d7: 'n' };
  if (done) { set.d7 = 'R'; delete set.d1; }
  const held = t > 1 && !done, mid = board(k, 4.4, 0.9, 0.9, set, { from: done ? 'd1' : held ? 'd1' : undefined, to: done ? 'd7' : undefined, hide: held ? 'd1' : undefined, dots: held ? ['a1', 'b1', 'c1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'] : [] });
  const p = along(t, [0, 2.4, 8], [0.9, ...mid('d1')], [1.2, ...mid('d1')], [2.4, ...mid('d7')], [3, ...mid('d7')], [4.2, 12.6, 7]);
  if (held) paintPiece(k.g, 'R', p.x, p.y, 1.05);
  k.mouse(p.x, p.y, held);
} };
const premove: Picture = { view: [0, 0, 16], loop: 6, still: 2.6, draw(k, t) {
  desk(k);
  const theirs = t > 3, mine = t > 3.5, set: Set = { g1: 'K', f3: 'N', e4: 'P', f2: 'P', g2: 'P', h2: 'P', g8: 'k', f7: 'p', g7: 'p', h7: 'p', [theirs ? 'e5' : 'e7']: 'p' };
  if (mine) { set.e5 = 'N'; delete set.f3; }
  const lined = t > 1 && !mine, mid = board(k, 4.4, 0.9, 0.9, set, { from: mine ? 'f3' : theirs ? 'e7' : undefined, to: mine || theirs ? 'e5' : undefined });
  if (lined) for (const q of ['f3', 'e5']) { const [x, y] = mid(q); k.box(x - 0.45, y - 0.45, 0.9, 0.9, '#3d7fd6a0'); if (q === 'f3') paintPiece(k.g, 'N', x, y, 0.9); else if (theirs) paintPiece(k.g, 'p', x, y, 0.9); }
  if (t < 1.6) { const p = along(t, [0, ...mid('f3')], [1, ...mid('e5')]); k.mouse(p.x, p.y, true); }
  k.tag(mine ? 'Played at once' : t > 1 ? 'Lined up' : 'Their turn', 8, 8.3, { size: 3.6 });
} };
// ---- chess ----
const mate: Picture = { view: [0, 0, 16], loop: 4, still: 2.4, draw(k, t) {
  desk(k);
  const on = t > 1, set: Set = { g1: 'K', f2: 'P', g2: 'P', h2: 'P', [on ? 'e8' : 'e1']: 'R', g8: 'k', f7: 'p', g7: 'p', h7: 'p' };
  board(k, 4.4, 0.9, 0.9, set, on ? { from: 'e1', to: 'e8', check: 'g8' } : {});
  if (on) k.tag('Checkmate', 2.3, 2, { size: 4, color: RED, ink: '#fff' });
} };
const clocks = (s: G.Settings): Picture => ({ view: [0, 0, 16], loop: 4, still: 1, draw(k, t) {
  desk(k);
  const mine = t < 2;
  k.pill(2.4, 2, 11.2, 5, 0.5, '#2b1a10');
  for (const [i, x, on] of [[0, 3, !mine], [1, 8.3, mine]] as const) {
    k.pill(x, 2.7, 4.7, 2.6, 0.25, on ? '#d3e0b8' : '#7f8672');
    const left = i ? 154 - Math.min(2, t) : 171 - Math.max(0, t - 2), bonus = s.bonus && i && t > 2 ? s.bonus : 0, n = Math.ceil(left + bonus);
    k.say(`${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`, x + 2.35, 4.05, { size: 10, color: INK, edge: null });
    k.say(i ? 'You' : 'Them', x + 2.35, 6.1, { size: 4, color: '#fff2d6', edge: null });
  }
  if (s.bonus && t > 2 && t < 3.4) k.tag(`+${s.bonus}`, 13, 2.4, { size: 4.6, color: LAMP });
} });
const draws: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k) { desk(k); board(k, 4.4, 0.9, 0.9, { f7: 'K', h8: 'k', g6: 'Q' }); k.tag('Not in check, no moves', 8, 8.5, { size: 3.4 }); k.say('Draw', 2.2, 4.4, { size: 6 }); } };

// ---- for anyone new to chess ----
const walk = (ch: string, from: string, to: string, dots: string[], others: Set = {}, end = ch): Picture => ({ view: [0, 0, 16], loop: 4, still: 0.8, draw(k, t) {
  desk(k);
  const there = t > 2.4, set: Set = { ...others };
  if (there) set[to] = end;
  const mid = board(k, 4.4, 0.9, 0.9, set, there ? { from, to } : { from, dots: dots.filter(d => !(there && d === to)) });
  if (!there) { const v = ramp(t, 1.5, 2.3), e = v * v * (3 - 2 * v), [ax, ay] = mid(from), [bx, by] = mid(to); paintPiece(k.g, ch, ax + (bx - ax) * e, ay + (by - ay) * e, 0.9); }
} });
const span = (from: string, steps: number[][], far = 8, stop: Set = {}) => steps.flatMap(([x, y]) => {
  const out: string[] = [];
  for (let i = 1, f = from.charCodeAt(0) - 97, r = Number(from[1]) - 1; i <= far; i++) {
    const a = f + x * i, b = r + y * i;
    if (a < 0 || b < 0 || a > 7 || b > 7) break;
    const q = 'abcdefgh'[a] + (b + 1);
    out.push(q); if (stop[q]) break;
  }
  return out;
});
const CROSS = [[1, 0], [-1, 0], [0, 1], [0, -1]], SLANT = [[1, 1], [1, -1], [-1, 1], [-1, -1]], LEAP = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], FOE: Set = { d7: 'p' };
const pawnWalk: Picture = walk('P', 'e4', 'd5', ['e5', 'd5'], { d5: 'p', f6: 'n' });
const castling: Picture = { view: [0, 0, 16], loop: 4, still: 2.6, draw(k, t) {
  desk(k);
  const done = t > 1.6, rest: Set = { a2: 'P', f2: 'P', g2: 'P', h2: 'P', a1: 'R', e8: 'k' };
  board(k, 4.4, 0.9, 0.9, done ? { ...rest, g1: 'K', f1: 'R' } : { ...rest, e1: 'K', h1: 'R' }, done ? { from: 'e1', to: 'g1' } : { from: 'e1', dots: ['g1'] });
} };
const passing: Picture = { view: [0, 0, 16], loop: 5, still: 2.2, draw(k, t) {
  desk(k);
  const ran = t > 1, took = t > 3;
  board(k, 4.4, 0.9, 0.9, { e1: 'K', e8: 'k', ...(took ? { d6: 'P' } : { e5: 'P', [ran ? 'd5' : 'd7']: 'p' }) }, took ? { from: 'e5', to: 'd6' } : ran ? { from: 'd7', to: 'd5', dots: ['d6'] } : {});
} };
const crowning: Picture = walk('P', 'b7', 'b8', ['b8'], { g1: 'K', g7: 'k' }, 'Q');
const newcomers = { title: 'New to chess? How the pieces move', steps: [
  { title: 'Rook', text: 'The rook moves any number of squares in a straight line. It can’t jump over pieces. Only the knight can jump. Move onto an enemy piece to **capture** it.', picture: walk('R', 'd4', 'd7', span('d4', CROSS, 8, FOE), FOE) },
  { title: 'Bishop', text: 'The bishop moves any number of squares diagonally. That means it always stays on squares of one color.', picture: walk('B', 'd4', 'g7', span('d4', SLANT)) },
  { title: 'Queen', text: 'The queen can move like a rook or like a bishop. It is your strongest piece.', picture: walk('Q', 'd4', 'g4', span('d4', [...CROSS, ...SLANT])) },
  { title: 'Knight', text: 'The knight moves two squares one way, then one square to the side. It **jumps** over any pieces in between.', picture: walk('N', 'd4', 'e6', span('d4', LEAP, 1), { d5: 'P', e5: 'p', c4: 'P' }) },
  { title: 'King', text: 'The king moves one square in any direction. It can never move onto a square that’s under attack. When your king is attacked, that is called **check**. You must get out of check right away.', picture: walk('K', 'd4', 'e5', span('d4', [...CROSS, ...SLANT], 1)) },
  { title: 'Pawn', text: 'A pawn moves one square forward. From the square where it starts, it can move two. It only captures **diagonally forward**.', picture: pawnWalk },
  { title: 'Promotion', text: 'When a pawn reaches the far side, it becomes a queen. You can pick a knight, rook or bishop if you like that better.', picture: crowning },
  { title: 'Castling', text: 'Castling moves your king and a rook in one turn. The king goes two squares toward the rook, and the rook hops over the king. You can only castle if neither piece has moved and nothing is between them. You can’t castle if the king is in check, would cross an attacked square, or would land in check. To castle, move the king two squares, or move it onto the rook.', picture: castling },
  { title: 'En passant', text: 'Sometimes an enemy pawn moves two squares and lands beside your pawn. You can capture it as if it had moved only one square. You can only do this on your very next move.', picture: passing },
] };

// ---- bughouse ----
const A0: Set = { e1: 'K', f1: 'R', e4: 'N', f2: 'P', g2: 'P', h2: 'P', g8: 'k', f7: 'p', g7: 'p', h7: 'p', d6: 'b' };
const B0: Set = { e1: 'K', d4: 'P', f2: 'P', g2: 'P', h2: 'P', e8: 'k', f7: 'p', g7: 'p', h7: 'p', d5: 'q' };
const teams: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k) {
  desk(k);
  for (const [y, c, w] of [[0.15, SKY, ['Their Black', 'Their White']], [7.75, GOLD, ['You', 'Your partner']]] as const) { k.pill(0.9, y, 14.2, 1.1, 0.3, c); k.say(w[0], 4.2, y + 0.56, { size: 3.6, color: INK, edge: null }); k.say(w[1], 11.8, y + 0.56, { size: 3.6, color: INK, edge: null }); }
  board(k, 1.35, 1.65, 0.71, START); board(k, 8.97, 1.65, 0.71, START, { flip: true });
} };
const hand: Picture = { view: [0, 0, 16], loop: 5, still: 3, draw(k, t) {
  desk(k);
  const took = t > 1.2, a = { ...A0 };
  if (took) { a.d6 = 'N'; delete a.e4; }
  const mid = board(k, 1.1, 0.9, 0.74, a, took ? { from: 'e4', to: 'd6' } : {});
  board(k, 8.8, 0.9, 0.74, B0, { flip: true });
  name(k, 'You', 4, 7.6, GOLD); name(k, 'Your partner', 13.9, 7.6, GOLD);
  pocket(k, 8.8, 6.95, 'pn');
  if (took) { const [x, y] = mid('d6'), v = ramp(t, 1.4, 2.8), e = v * v * (3 - 2 * v); paintPiece(k.g, 'b', x + (11.6 - x) * e, y + (7.6 - y) * e - Math.sin(v * Math.PI) * 1.2, 0.9 + Math.sin(v * Math.PI) * 0.3); }
} };
const drop: Picture = { view: [0, 0, 16], loop: 5, still: 1.9, draw(k, t) {
  desk(k);
  const on = t > 2.4, set: Set = { g1: 'K', f2: 'P', g2: 'P', h2: 'P', g8: 'k', h8: 'r', f7: 'p', g7: 'p', h7: 'p' };
  if (on) set.f6 = 'N';
  const mid = board(k, 6.2, 0.75, 0.94, set, on ? { to: 'f6', check: 'g8' } : t > 0.9 ? { dots: ['a3', 'b3', 'c3', 'd3', 'e3', 'f3', 'g3', 'h3', 'a4', 'b4', 'c4', 'd4', 'e4', 'f4', 'g4', 'h4', 'a5', 'b5', 'c5', 'd5', 'e5', 'f5', 'g5', 'h5', 'a6', 'b6', 'c6', 'd6', 'e6', 'f6', 'g6', 'h6'] } : {});
  pocket(k, 1.2, 4.2, on ? 'PB' : 'PNB', t > 0.9 && !on ? 1 : -1);
  const p = along(t, [0, 1, 8], [0.8, 2.95, 4.85], [1.1, 2.95, 4.85], [2.3, ...mid('f6')], [3, ...mid('f6')], [4.4, 5, 8.2]);
  if (t > 1 && !on) paintPiece(k.g, 'N', p.x, p.y, 1.1);
  k.mouse(p.x, p.y, t > 0.9 && !on); if (on) k.tag('Check!', 3.1, 3.2, { color: RED, ink: '#fff' });
} };
const pawns: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k) {
  desk(k);
  const mid = board(k, 4.4, 0.9, 0.9, {}, { dots: 'abcdefgh'.split('').flatMap(f => [2, 3, 4, 5, 6, 7].map(r => f + r)) });
  for (const f of 'cf') for (const r of '18') { const [x, y] = mid(f + r); paintPiece(k.g, 'P', x, y, 0.9); k.mark(false, x, y, 4); }
  for (const q of ['b7', 'd3', 'g5']) { const [x, y] = mid(q); paintPiece(k.g, 'P', x, y, 0.9); }
} };
const promoted: Picture = { view: [0, 0, 16], loop: 5, still: 3.4, draw(k, t) {
  desk(k);
  const q = t > 1, took = t > 2.6, mid = board(k, 1.1, 1, 0.82, { g1: 'K', [q ? 'b8' : 'b7']: q ? 'Q' : 'P', g8: 'k', [took ? 'b8' : 'f8']: 'r', f7: 'p', g7: 'p', h7: 'p' }, took ? { from: 'f8', to: 'b8' } : {});
  k.tag(took ? 'Taken' : q ? 'Promoted' : 'A pawn', 11.6, 2.4, { size: 4 });
  if (took) { const [x, y] = mid('b8'), v = ramp(t, 2.8, 3.6); paintPiece(k.g, 'P', x + (11.6 - x) * v, y + (5.2 - y) * v, 1 + v * 0.8); if (v === 1) k.tag('Passed on as a pawn', 11.6, 7, { size: 3.4 }); }
} };
const wait: Picture = { view: [0, 0, 16], loop: 7, still: 2, draw(k, t) {
  desk(k);
  const got = t > 3.4, down = t > 5, set: Set = { g1: 'K', f2: 'P', g2: 'P', h2: 'P', e1: 'r', g8: 'k', f7: 'p', g7: 'p', h7: 'p' };
  if (down) set.f1 = 'N';
  const mid = board(k, 5.9, 0.9, 0.9, set, down ? { to: 'f1' } : { check: 'g1' });
  if (!down) k.tag(got ? 'A knight!' : 'Waiting for a piece', 9.5, 4.5, { size: 4, color: got ? LAMP : RED, ink: got ? INK : '#fff' }); else k.tag('Blocked', 9.5, 4.5, { size: 4, color: '#7da377' });
  if (got && !down) { const v = ramp(t, 3.4, 4.2); paintPiece(k.g, 'N', -0.5 + v * 3, 6 - Math.sin(v * Math.PI), 1.3); }
  if (!down) k.ring(...mid('f1'), 0.44, '#fff', 0.08);
  k.pill(1.2, 3, 3.2, 1.3, 0.2, '#d3e0b8'); k.say(`0:${String(Math.ceil(41 - Math.min(t, 5))).padStart(2, '0')}`, 2.8, 3.7, { size: 6, color: INK, edge: null });
} };
const bugmate: Picture = { view: [0, 0, 16], loop: 4, still: 2, draw(k, t) {
  desk(k);
  const on = t > 1, set: Set = { h8: 'k', g8: 'r', g7: 'p', h7: 'p', [on ? 'f7' : 'e5']: 'N', g1: 'K', f2: 'P', g2: 'P', h2: 'P', d8: 'r', c5: 'b' };
  board(k, 4.4, 0.9, 0.9, set, on ? { from: 'e5', to: 'f7', check: 'h8' } : {});
  if (on) k.tag('Nothing can block this', 8, 5.4, { size: 4, color: RED, ink: '#fff' });
} };
const ask: Picture = { view: [0, 0, 16], loop: 5, still: 1.6, draw(k, t) {
  desk(k);
  board(k, 8.2, 0.9, 0.74, B0, { flip: true }); name(k, 'Your partner', 11.2, 7.5, GOLD);
  'PNBRQ'.split('').forEach((ch, i) => { k.pill(1 + i * 1.25, 5, 1.15, 1.3, 0.15, i === 1 && t > 0.6 && t < 1 ? LAMP : '#7da377'); paintPiece(k.g, ch, 1.58 + i * 1.25, 5.65, 1.05); });
  const p = along(t, [0, 5, 8], [0.6, 2.9, 5.7], [1.4, 2.9, 5.7], [2.4, 5, 8]);
  if (t > 0.8 && t < 4.4) k.bubble('Need a knight', 4, 4.7, 4);
  k.mouse(p.x, p.y, t > 0.6 && t < 1);
} };

export function tutorial(s: G.Settings): Tutorial {
  const duo = s.mode === G.BUGHOUSE, mins = G.clockFor(s) / 60;
  const clock = { title: 'The clock', text: `Each player has **${mins} minute${mins === 1 ? '' : 's'}**. Your clock only counts down on your turn. If your clock reaches zero, you lose.${duo ? '' : ' There is one exception. You don’t lose if your opponent has too few pieces left to ever checkmate you.'}${s.bonus ? ` Each move you make adds ${s.bonus} seconds to your clock.` : ''}`, picture: clocks(s) };
  const move = { title: 'Moving', text: 'Drag a piece to a square. Or click the piece, then click the square. Dots show where the piece can go.', picture: moving };
  const pre = { title: 'Move ahead of time', text: 'While it’s your opponent’s turn, you can pick your next move. If the move is allowed when your turn comes, it’s played right away. To cancel it, right-click, press [Esc], or tap somewhere else.', picture: premove };
  const controls: Tutorial['controls'] = [['Move', 'Drag a piece. Or click or tap the piece, then the square. You can also use the arrows and [Enter].'], ...(duo ? [['Drop a piece', 'Drag or click a piece in your pocket. Or press [1] to [5].'], ['Talk to your partner', 'Use the buttons. Or press [Shift] [1] to [5] to ask for a piece. Press [Z] [X] [C] [V] [B] for the other messages.']] as Tutorial['controls'] : []), ['Cancel', 'Right-click or [Esc]'], ['Draw on the board', 'Right-drag to draw arrows and circles.'], ['Controller', `Use the stick or D-pad and [A] to move. [B] cancels.${duo ? ' [LB] [RB] pick a piece to drop.' : ''} [Y] takes you to the buttons.`]];
  if (!duo) return {
    goal: '**Trap your opponent’s king.** Attack the king so that it has no way out. It can’t move away, no piece can block the attack, and the attacker can’t be captured. That is called checkmate, and you win.',
    controls,
    chapters: [{ title: 'At the board', steps: [{ title: 'Sit across from someone', text: 'Pick a seat before the match starts. Everyone plays at the same time, with two players at each table. A robot takes any empty seat. Your pieces are always at the bottom of the board.', picture: start() }, move, pre] },
      { title: 'How it ends', steps: [{ title: 'Checkmate', text: 'The king is under attack, and no move can save it.', picture: mate }, ...(mins ? [clock] : []), { title: 'Draws', text: 'The game is a draw if the player to move has no legal move and is not in check. It is also a draw if the same position comes up three times. It is a draw if each player makes 50 moves with no capture and no pawn move. It is a draw if too few pieces are left to checkmate. You can also offer a draw. If your opponent makes a move, that means no.', picture: draws }] }, newcomers],
    tips: ['You don’t have to capture. You do have to get out of check.', 'A pawn that reaches the far side becomes a queen, rook, bishop or knight. If you picked that move ahead of time, the pawn becomes a queen.', 'When your game is over, you can watch the other tables.', 'If you join late, you can take any robot’s seat.', ...(mins ? ['If you lose your connection, your clock keeps running.'] : [])],
  };
  return {
    goal: 'Two teams of two play on two boards. **Every piece you capture goes to your partner.** Your partner can drop it on their own board instead of moving. **The first win on either board wins for the whole team.**',
    controls,
    chapters: [
      { title: 'Two boards, one team', steps: [
        { title: 'Who’s with whom', text: 'Partners sit side by side and play **opposite colors**. That way, the pieces you capture are the color your partner plays. Robots take any empty seats.', picture: teams },
        { title: 'Captures change hands', text: 'When you capture a piece, it slides into your partner’s pocket. Your partner can use it right away.', picture: hand },
        { title: 'Drops', text: 'On your turn, you can put a piece from your pocket on **any empty square** instead of moving. This is called a drop. A drop can give check, block a check, or even give checkmate.', picture: drop },
        { title: 'Talk', text: 'You can ask your partner for the piece you need. You can also tell them to stop trading pieces. A speech bubble shows up on their screen, and a bell rings.', picture: ask },
      ] },
      { title: 'The details', steps: [
        { title: 'Pawns', text: 'You can’t drop a pawn on the first row or the last row. If you drop a pawn on your second row, it can still move two squares.', picture: pawns },
        { title: 'Promoted pieces', text: 'When a promoted piece is captured, it turns back into a **pawn**.', picture: promoted },
        { title: 'Waiting for a piece', text: 'Sometimes you are in check and have no way out. If a dropped piece could block the check, it is not checkmate. You wait for your partner to send you a piece, and **your clock runs** while you wait. You can pick the drop you’re hoping for ahead of time. It’s played as soon as the piece arrives.', picture: wait },
        { title: 'Checkmate', text: 'It’s only checkmate if no piece that could ever arrive would help. A check from a knight can’t be blocked. A check from a piece on the next square can’t be blocked either.', picture: bugmate },
      ] },
      { title: 'At the board', steps: [move, pre, clock] }, newcomers,
    ],
    tips: ['The two boards don’t wait for each other. Both games go on at the same time, and you can use the clock to help you win.', 'It can be worth losing your queen if your partner gets checkmate with the piece you captured.', 'Don’t let your opponent capture a piece that their partner badly needs. Also watch which pieces they’re holding.', 'Keep pieces close to your king. Empty squares next to your king are where your opponent will drop pieces.', 'If you have a lot more time than your opponent, you can win by waiting. If you have only a little more time, play fast.', 'When your table is done, you can watch the other tables. If you join late, you can take any robot’s seat.'],
  };
}
