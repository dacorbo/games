// Standard chess, checked against chess.js. Bughouse has rules of its own, so it isn't.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import * as C from './chess.ts';
import * as G from './rules.ts';
import { chessClub } from './match.ts';
import { dice, testMatch } from '../../kit/testing/match.ts';

/** Every part of a position that matters to the rules, as chess.js would write it. */
const fen = (p: C.Position) => {
  const rows = Array.from({ length: 8 }, (_, y) => p.squares.slice(y * 8, y * 8 + 8).join('').replace(/\.+/g, d => String(d.length))).join('/');
  return `${rows} ${p.turn ? 'b' : 'w'} ${p.castle || '-'} ${p.ep < 0 ? '-' : 'abcdefgh'[p.ep & 7] + (8 - (p.ep >> 3))}`;
};
const short = (c: Chess) => c.fen().split(' ').slice(0, 4).join(' ');
/** Everything the two say about a position has to be the same. Gives back its moves by name. */
function agree(p: C.Position, c: Chess) {
  const at = short(c), list = C.legal(p);
  assert.equal(fen(p), at);
  const by = new Map(list.map(m => [C.san(p, m), m]));
  assert.deepEqual([...by.keys()].sort(), c.moves().sort(), at);
  assert.equal(by.size, list.length, `two moves with one name: ${at}`);
  const check = C.inCheck(p), stuck = C.stuck(p);
  assert.deepEqual([check, C.mated(p), stuck && !check], [c.isCheck(), c.isCheckmate(), c.isStalemate()], at);
  assert.equal(!C.canMate(p, 0) && !C.canMate(p, 1), c.isInsufficientMaterial(), at);
  return by;
}
function perft(b: C.Board, depth: number): number {
  if (!depth) return 1;
  let n = 0;
  for (const m of b.moves()) { if (b.make(m)) n += perft(b, depth - 1); b.unmake(); }
  return n;
}

// Pins, castling through and out of check, rooks taken at home, promotions and the en passant that would leave a king open.
const KNOWN: [fen: string, depth: number][] = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 3],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3],
  ['3k4/3p4/8/K1P4r/8/8/8/8 b - - 0 1', 4], ['8/8/4k3/8/2p5/8/B2P1K2/8 w - - 0 1', 4], ['5k2/8/8/8/8/8/8/4K2R w K - 0 1', 4],
  ['3k4/8/8/8/8/8/8/R3K3 w Q - 0 1', 4], ['r3k2r/1b4bq/8/8/8/8/7B/R3K2R w KQkq - 0 1', 3], ['r3k2r/8/3Q4/8/8/5q2/8/R3K2R b KQkq - 0 1', 3],
  ['2K2r2/4P3/8/8/8/8/8/3k4 w - - 0 1', 4], ['8/8/1P2K3/8/2n5/1q6/8/5k2 b - - 0 1', 4], ['4k3/1P6/8/8/8/8/K7/8 w - - 0 1', 4], ['8/P1k5/K7/8/8/8/8/8 w - - 0 1', 4],
  ['K1k5/8/P7/8/8/8/8/8 w - - 0 1', 4], ['8/k1P5/8/1K6/8/8/8/8 w - - 0 1', 4], ['8/8/2k5/5q2/5n2/8/5K2/8 b - - 0 1', 4], ['n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - - 0 1', 3],
];
for (const [at, depth] of KNOWN) test(`as many moves as chess.js, ${depth} deep: ${at}`, () => {
  agree(C.fromFen(at), new Chess(at));
  for (let d = 1; d <= depth; d++) assert.equal(perft(C.Board.of(C.fromFen(at)), d), new Chess(at).perft(d));
});

test('every position of many random games is the same as chess.js has it', () => {
  let plies = 0;
  const seen = { castles: 0, ep: 0, promotions: 0, checks: 0, over: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    const roll = dice(seed), c = new Chess(seed % 3 ? undefined : KNOWN[seed % KNOWN.length][0]);
    let p = C.fromFen(c.fen());
    for (let i = 0; i < 90; i++, plies++) {
      const by = agree(p, c), names = [...by.keys()];
      if (c.isCheck()) seen.checks++;
      if (!names.length) { seen.over++; break; }
      // Half the time something out of the ordinary, if there is anything, or it would hardly ever come up.
      const odd = names.filter(s => /^O-O|=|\+/.test(s) || c.fen().split(' ')[3] !== '-' && s.includes(`x${c.fen().split(' ')[3]}`));
      const mates = names.filter(s => s.endsWith('#')), from = mates.length && roll() < 0.3 ? mates : odd.length && roll() < 0.5 ? odd : names, name = from[Math.floor(roll() * from.length)], m = by.get(name)!;
      const was = p.squares, took = c.move(name).captured ?? null, next = C.apply(p, m);
      assert.equal(next.took === null, took === null);
      if (name.startsWith('O-O')) seen.castles++;
      if (name.includes('=')) seen.promotions++;
      if (name.includes('x') && was[m.to] === '.') seen.ep++;
      p = next.pos;
    }
  }
  assert.ok(plies > 3500 && Object.values(seen).every(n => n > 3), JSON.stringify({ plies, ...seen }));
});

test('matches end when and how chess.js says they do', () => {
  const ends: Record<string, number> = {};
  const starts = [KNOWN[0][0], '8/8/4k3/8/8/3NK3/8/7q w - - 0 1', '7k/8/8/8/8/2B5/1p6/K7 w - - 0 1', '8/5k2/8/8/3R4/8/2K5/8 w - - 0 1', '7k/5Q2/8/6K1/8/8/8/8 w - - 0 1', 'k7/2Q5/8/1K6/8/8/8/8 w - - 0 1', '8/8/8/3b4/4k3/8/1K6/5B2 w - - 0 1', '8/p5k1/8/8/8/8/P5K1/8 w - - 0 1'];
  for (let seed = 1; seed <= 64; seed++) {
    const at = starts[seed % starts.length], c = new Chess(at), roll = dice(seed), t = testMatch(chessClub, 2, { mode: G.CHESS, minutes: 0 }, { seed }), { m } = t;
    t.input(1, { a: 'ready' }); t.input(2, { a: 'ready' }); t.run(G.COUNTDOWN + 0.1);
    const b = m.boards[0];
    b.pos = C.fromFen(at); b.seen = new Map([[C.keyOf(b.pos), 1]]);
    for (let i = 0; i < 400 && !m.ends[0]; i++) {
      const names = c.moves(), m0 = c.move(names[Math.floor(roll() * names.length)]), ply = b.ply;
      const sq = (s: string) => s.charCodeAt(0) - 97 + (8 - +s[1]) * 8;
      t.input(m.seats[b.pos.turn].id, { a: 'move', board: 0, ply, move: { from: sq(m0.from), to: sq(m0.to), ...(m0.promotion ? { promo: m0.promotion } : {}) } });
      assert.equal(b.ply, ply + 1, m0.san); assert.equal(b.last.san, m0.san);
      const e = m.ends[0] as G.TableEnd | null, over = c.isGameOver();
      assert.equal(!!e, over, `${c.fen()} ${e?.why}`);
      if (!e) continue;
      assert.equal({ mate: c.isCheckmate(), stalemate: c.isStalemate(), material: c.isInsufficientMaterial(), repeat: c.isThreefoldRepetition(), fifty: c.isDrawByFiftyMoves() }[e.why as 'mate'], true, `${c.fen()} ${e.why}`);
      assert.equal(e.winner, e.why === 'mate' ? b.pos.turn ^ 1 : -1);
      ends[e.why] = (ends[e.why] ?? 0) + 1;
    }
  }
  assert.deepEqual(Object.keys(ends).sort(), ['fifty', 'mate', 'material', 'repeat', 'stalemate'], JSON.stringify(ends));
});
