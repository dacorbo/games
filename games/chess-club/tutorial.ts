import * as G from './rules.ts';
import { INK, LAMP, RED, SKY, START, TEAMS, paintBoard, paintCheck, paintPiece, paintTarget, tint } from './board.ts';
import { along, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';
import type { Settings } from '../../shared/protocol.ts';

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
  { title: 'Rook', text: 'Any distance in a straight line. Like everything but the knight, it can’t jump. Move onto an enemy piece to **capture** it.', picture: walk('R', 'd4', 'd7', span('d4', CROSS, 8, FOE), FOE) },
  { title: 'Bishop', text: 'Any distance diagonally, so it always stays on one color.', picture: walk('B', 'd4', 'g7', span('d4', SLANT)) },
  { title: 'Queen', text: 'A rook and a bishop in one. Your strongest piece.', picture: walk('Q', 'd4', 'g4', span('d4', [...CROSS, ...SLANT])) },
  { title: 'Knight', text: 'Two squares one way and one to the side. It **jumps** over whatever is between.', picture: walk('N', 'd4', 'e6', span('d4', LEAP, 1), { d5: 'P', e5: 'p', c4: 'P' }) },
  { title: 'King', text: 'One square any way, but never onto a square that’s under attack. If it’s attacked, that’s **check**, and you have to deal with it at once.', picture: walk('K', 'd4', 'e5', span('d4', [...CROSS, ...SLANT], 1)) },
  { title: 'Pawn', text: 'One square forward, or two from where it starts. It captures **diagonally forward** only.', picture: pawnWalk },
  { title: 'Promotion', text: 'A pawn that reaches the far side becomes a queen, or a knight, rook or bishop if you’d rather.', picture: crowning },
  { title: 'Castling', text: 'If neither has moved and nothing is between them, the king goes two squares toward a rook, which hops over it. Not out of, through or into check. Move the king two squares, or onto the rook.', picture: castling },
  { title: 'En passant', text: 'When a pawn jumps two squares and lands beside yours, you can take it as if it had gone one. Only on your very next move.', picture: passing },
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

export function tutorial(all: Settings): Tutorial {
  const s = all as G.Settings, duo = s.mode === G.BUGHOUSE, mins = G.clockFor(s) / 60;
  const clock = { title: 'The clock', text: `You each have **${mins} minute${mins === 1 ? '' : 's'}**. Only the clock of whoever’s turn it is runs. At zero you lose${duo ? '' : ', unless your opponent has nothing left that could ever checkmate'}.${s.bonus ? ` Every move gives you back ${s.bonus} seconds.` : ''}`, picture: clocks(s) };
  const move = { title: 'Moving', text: 'Drag a piece, or click it and then where to. Dots mark where it can go.', picture: moving };
  const pre = { title: 'Move ahead of time', text: 'While it’s their turn, you can line up your next move. It’s played at once if it turns out to be legal. Right-click, [Esc] or a tap elsewhere calls it off.', picture: premove };
  const controls: Tutorial['controls'] = [['Move', 'Drag, or click and click. Or arrows and [Enter]'], ...(duo ? [['Drop a piece', 'Drag or click it in your pocket, or [1] to [5]'], ['Talk to your partner', 'Buttons, or [Shift] [1] to [5] to ask for a piece and [Z] [X] [C] [V] [B] for the rest']] as Tutorial['controls'] : []), ['Cancel', 'Right-click or [Esc]'], ['Draw on the board', 'Right-drag for arrows and circles'], ['Controller', `Stick or D-pad and [A] move, [B] cancels${duo ? ', [LB] [RB] pick a piece to drop' : ''}, [Y] reaches the buttons`]];
  if (!duo) return {
    goal: '**Trap your opponent’s king.** Attack it so that it can’t move away, be shielded, or have its attacker taken: that’s checkmate, and you win.',
    controls,
    chapters: [{ title: 'At the board', steps: [{ title: 'Sit across from someone', text: 'Pick a seat before the match. Everyone plays at once, two to a table, and a robot fills any seat left over. Your pieces are always at the bottom.', picture: start() }, move, pre] },
      { title: 'How it ends', steps: [{ title: 'Checkmate', text: 'The king is under attack and nothing can save it.', picture: mate }, ...(mins ? [clock] : []), { title: 'Draws', text: 'With no legal move and no check it’s a draw. So are the same position three times, 50 moves each with no capture or pawn move, and too few pieces left to mate. You can also offer one. Making a move declines it.', picture: draws }] }, newcomers],
    tips: ['You don’t have to capture. You do have to get out of check.', 'A pawn that reaches the far side becomes a queen, rook, bishop or knight. One lined up ahead of time becomes a queen.', 'Once your game is over you can watch the other tables.', 'Came late? Take over any robot’s seat.', ...(mins ? ['If you lose your connection, your clock keeps running.'] : [])],
  };
  return {
    goal: 'Two against two on two boards. **Every piece you capture goes to your partner**, who can drop it on their own board instead of moving. **The first win on either board wins for the whole team.**',
    controls,
    chapters: [
      { title: 'Two boards, one team', steps: [
        { title: 'Who’s with whom', text: 'Partners sit side by side and play **opposite colors**, so the pieces you take are ones your partner can use. Robots fill any empty seats.', picture: teams },
        { title: 'Captures change hands', text: 'Take a piece and it slides over into your partner’s pocket, ready to use.', picture: hand },
        { title: 'Drops', text: 'Instead of moving, put a piece from your pocket on **any empty square**. You can drop to give check, to block, or even to checkmate.', picture: drop },
        { title: 'Talk', text: 'Ask your partner for the piece you need, or tell them to stop trading. A bubble pops up and a bell rings on their screen.', picture: ask },
      ] },
      { title: 'The details', steps: [
        { title: 'Pawns', text: 'Pawns can’t be dropped on the first or last row. One dropped on your second row can still jump two.', picture: pawns },
        { title: 'Promoted pieces', text: 'A promoted piece turns back into a **pawn** when it’s captured.', picture: promoted },
        { title: 'Waiting for a piece', text: 'In check with no way out? If some piece could be dropped in the way, you aren’t mated. You wait for your partner to send one while **your clock runs**. Line up the drop you’re hoping for, and it’s played the moment the piece arrives.', picture: wait },
        { title: 'Checkmate', text: 'It’s only mate if no piece that could ever arrive would help. A knight’s check can’t be blocked, and neither can one from the next square.', picture: bugmate },
      ] },
      { title: 'At the board', steps: [move, pre, clock] }, newcomers,
    ],
    tips: ['Boards don’t take turns with each other. Both play at full speed, and time is a weapon.', 'Giving up a queen can be worth it if your partner mates with what you took.', 'Don’t capture pieces that your opponent’s partner badly needs… and watch what they’re holding.', 'Keep pieces near your king. Holes next to it are where drops land.', 'With a big lead on the clock, sitting still can win. With a small one, hurry.', 'Once your table is done you can watch the others. Came late? Take over any robot’s seat.'],
  };
}
