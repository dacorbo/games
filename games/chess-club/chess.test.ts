import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './chess.ts';
import type { Move } from './rules.ts';

const sq = (s: string) => s.charCodeAt(0) - 97 + (8 - +s[1]) * 8;
const mv = (s: string): Move => (s[1] === '@' ? { drop: s[0].toLowerCase() as 'p', to: sq(s.slice(2)) } : { from: sq(s), to: sq(s.slice(2)), ...(s[4] ? { promo: s[4] as 'q' } : {}) });
const has = (p: C.Position, s: string, pocket?: number[]) => C.legal(p, pocket).some(m => C.sameMove(m, mv(s)));
const play = (p: C.Position, ...moves: string[]) => moves.reduce((q, s) => { assert.ok(has(q, s, [9, 9, 9, 9, 9]), s); return C.apply(q, mv(s)).pos; }, p);

function perft(b: C.Board, depth: number): number {
  let n = 0;
  for (const m of b.moves()) { if (b.make(m)) n += depth > 1 ? perft(b, depth - 1) : 1; b.unmake(); }
  return n;
}
const DEEP: [string, string, number, number][] = [
  ['the start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', 4, 197281],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -', 3, 97862],
  ['position 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -', 4, 43238],
  ['position 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -', 3, 9467],
  ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -', 3, 62379],
  ['position 6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - -', 3, 89890],
];
for (const [name, fen, depth, n] of DEEP) test(`counts every move from ${name}`, () => assert.equal(perft(C.Board.of(C.fromFen(fen)), depth), n));

test('taking a move back restores everything, hash included', () => {
  for (const pocket of [[], [2, 1, 1, 1, 1]]) for (const [, fen] of DEEP) {
    const b = C.Board.of(C.fromFen(fen), [pocket, pocket]), all = () => JSON.stringify([[...b.sq], [...b.promoted], [...b.pocket], b.king, b.castle, b.ep, b.turn, b.h1, b.h2]);
    const walk = (depth: number) => { const was = all(); for (const m of b.moves().filter((_, i) => i % 3 === 0)) { if (b.make(m) && depth) { if (b.ep < 0) { const c = C.Board.of(b.position(), [[...b.pocket.slice(1, 6)], [...b.pocket.slice(9, 14)]]); assert.equal(c.h1, b.h1); assert.equal(c.h2, b.h2); } walk(depth - 1); } b.unmake(); assert.equal(all(), was); } };
    walk(1);
  }
});
test('names moves', () => {
  const p = C.start();
  assert.equal(C.san(p, mv('g1f3')), 'Nf3');
  assert.equal(C.san(play(p, 'e2e4', 'd7d5'), mv('e4d5')), 'exd5');
  assert.equal(C.san(C.fromFen('4k3/8/8/8/8/8/8/R3K2R w KQ -'), mv('e1c1')), 'O-O-O');
  assert.equal(C.san(C.fromFen('4k3/8/8/8/8/8/4K3/R6R w - -'), mv('a1d1')), 'Rad1');
  assert.equal(C.san(C.fromFen('4k3/R7/8/8/8/8/4K3/R7 w - -'), mv('a1a4')), 'R1a4');
  assert.equal(C.san(C.fromFen('7k/P7/6K1/8/8/8/8/8 w - -'), mv('a7a8q')), 'a8=Q#');
  assert.equal(C.san(C.fromFen('4k3/8/8/8/8/8/8/4K3 w - -'), mv('N@f6')), 'N@f6+');
  // A pinned twin doesn't need telling apart.
  assert.equal(C.san(C.fromFen('4r1k1/8/8/8/8/4N3/8/N3K3 w - -'), mv('a1c2')), 'Nc2');
  assert.equal(C.san(C.fromFen('6k1/8/8/3Pp3/8/8/8/6K1 w - e6'), mv('d5e6')), 'dxe6');
});
test('mate, stalemate, and mate that a handover could stop', () => {
  const fool = play(C.start(), 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  assert.ok(C.mated(fool) && C.stuck(fool));
  assert.ok(!C.mated(fool, true)); // a drop on g3 blocks, whenever one comes
  const back = C.fromFen('4R1k1/5ppp/8/8/8/8/8/6K1 b - -');
  assert.ok(C.mated(back) && !C.mated(back, true));
  for (const s of ['N@f8', 'B@f8', 'R@f8', 'Q@f8']) assert.ok(has(back, s, [1, 1, 1, 1, 1]), s);
  assert.ok(!has(back, 'P@f8', [1, 1, 1, 1, 1]));
  for (const fen of ['6rk/5Npp/8/8/8/8/8/6K1 b - -', '6k1/6Q1/6K1/8/8/8/8/8 b - -']) assert.ok(C.mated(C.fromFen(fen), true), fen); // knight, and contact
  const pawns = C.fromFen('4k3/8/8/8/7b/8/3P1P2/3QKB2 w - -'); assert.ok(!C.mated(pawns, true));
  const still = C.fromFen('7k/5Q2/6K1/8/8/8/8/8 b - -');
  assert.ok(C.stuck(still) && !C.mated(still) && !C.stuck(still, [1, 0, 0, 0, 0]));
});
test('drops go on empty squares, may mate, and never put pawns on the ends', () => {
  const p = C.fromFen('6rk/6pp/8/8/8/8/8/6K1 w - -');
  assert.ok(has(p, 'N@f7', [0, 1, 0, 0, 0]) && !has(p, 'N@f7') && !has(p, 'N@g7', [0, 1, 0, 0, 0]));
  assert.ok(C.mated(C.apply(p, mv('N@f7')).pos, true));
  assert.equal(C.san(p, mv('N@f7'), true), 'N@f7#');
  assert.ok(!C.legal(p, [1, 0, 0, 0, 0]).some(m => 'drop' in m && (m.to < 8 || m.to > 55)));
  assert.equal(C.legal(p, [1, 0, 0, 0, 0]).filter(m => 'drop' in m).length, 46);
  const two = play(C.fromFen('4k3/8/8/8/8/8/8/4K3 w - -'), 'P@b2', 'e8e7');
  assert.ok(has(two, 'b2b4'));
  // In check, only the squares between help.
  assert.deepEqual(C.legal(C.fromFen('r3k3/8/8/8/8/8/1PPP4/K7 w - -'), [1, 0, 0, 0, 0]).filter(m => 'drop' in m).map(m => m.to), ['a7', 'a6', 'a5', 'a4', 'a3', 'a2'].map(sq));
  const rook = C.fromFen('4k3/8/8/8/8/8/8/4K3 w - -');
  assert.ok(!has(play(rook, 'R@h1', 'e8e7'), 'e1g1'));
  // Castling stays lost when the rook was captured and another one dropped.
  const lost = play(C.fromFen('4k3/8/8/3b4/8/8/P7/4K2R b K -'), 'd5h1', 'a2a3', 'h1d5', 'R@h1', 'e8e7');
  assert.ok(!has(lost, 'e1g1'));
  assert.equal(C.apply(C.fromFen('4k3/8/8/3b4/8/8/8/4K2R b K -'), mv('d5h1')).pos.castle, '');
});
test('promoted pieces change hands as pawns, wherever they go', () => {
  let p = play(C.fromFen('1r5k/P7/8/8/8/8/8/K7 w - -'), 'a7a8q');
  assert.deepEqual([...p.promoted], [0]);
  const r = C.apply(p, mv('b8a8'));
  assert.equal(r.took, 'p'); assert.equal(r.pos.promoted.size, 0);
  p = play(p, 'h8h7', 'a8a4'); assert.deepEqual([...p.promoted], [sq('a4')]);
  assert.equal(C.apply(play(C.fromFen('1r5k/8/8/8/8/8/8/K7 w - -'), 'Q@a8'), mv('b8a8')).took, 'q');
  assert.equal(C.apply(C.fromFen('6k1/8/8/3Pp3/8/8/8/6K1 w - e6'), mv('d5e6')).took, 'p');
  assert.equal(C.legal(C.fromFen('7k/P7/8/8/8/8/8/K7 w - -')).filter(m => 'from' in m && m.promo).length, 4);
});
test('en passant counts only if it can be done', () => {
  assert.equal(play(C.start(), 'e2e4').ep, -1);
  assert.equal(play(C.fromFen('4k3/8/8/8/3p4/8/4P3/4K3 w - -'), 'e2e4').ep, sq('e3'));
  assert.equal(play(C.fromFen('8/8/8/8/k2p3R/8/4P3/4K3 w - -'), 'e2e4').ep, -1); // both pawns would leave the rank
});
test('who could ever mate', () => {
  const can = (fen: string) => { const p = C.fromFen(fen + ' w - -'); return [C.canMate(p, 0), C.canMate(p, 1)]; };
  assert.deepEqual(can('4k3/8/8/8/8/8/8/4K3'), [false, false]);
  assert.deepEqual(can('4k3/8/8/8/8/8/8/3NK3'), [false, false]);
  assert.deepEqual(can('4k3/8/8/8/8/8/8/3BK3'), [false, false]);
  assert.deepEqual(can('2b1k3/8/8/8/8/8/8/4KB2'), [false, false]); // c8 and f1 are both light
  assert.deepEqual(can('2b1k3/8/8/8/8/8/8/2B1K3'), [true, true]);
  assert.deepEqual(can('4k3/7p/8/8/8/8/8/3NK3'), [true, true]);
  assert.deepEqual(can('3qk3/8/8/8/8/8/8/3NK3'), [false, true]);
  assert.deepEqual(can('4k3/8/8/8/8/8/8/2NNK3'), [true, false]);
});
test('early moves are generous but not silly', () => {
  const p = C.start();
  assert.deepEqual(C.pseudo(p, 0, sq('g1')).sort(), ['e2', 'f3', 'h3'].map(sq).sort());
  assert.ok(C.pseudo(p, 0, sq('a1')).includes(sq('a8')));
  assert.ok(C.pseudo(p, 0, sq('e1')).includes(sq('g1')));
  assert.equal(C.pseudo(p, 0, sq('e2')).length, 4);
  for (const s of [sq('e7'), sq('e4'), -1, 64]) assert.deepEqual(C.pseudo(p, 0, s), []);
});
