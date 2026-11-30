import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './chess.ts';
import { LEVELS, Thinker, judge, pace, rescue } from './bot.ts';

const none = [0, 0, 0, 0, 0], sq = (s: string) => s.charCodeAt(0) - 97 + (8 - +s[1]) * 8;
/** A whole turn of thinking, unhurried but short, as a seeded robot would have it. */
function choose(fen: string, level: number, house = false, pockets = [none, none], luck = 0.5, nodes = 20000) {
  const pos = C.fromFen(fen), t = new Thinker({ pos, pockets, house, level, random: () => luck });
  while (!t.done && t.nodes < nodes) t.step(0);
  return { san: C.san(pos, t.best!, house), move: t.best!, t };
}
test('judging is the same for both sides', () => {
  for (const house of [false, true]) for (const fen of ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -']) {
    const a = C.fromFen(fen), flip: C.Position = { ...a, squares: a.squares.map((_, s) => a.squares[s ^ 56]).map(c => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())), turn: 1, castle: a.castle };
    const pockets = [[1, 0, 0, 2, 0], [0, 1, 0, 0, 0]];
    assert.ok(Math.abs(judge(C.Board.of(a, pockets), house) - judge(C.Board.of(flip, [pockets[1], pockets[0]]), house)) <= 1);
  }
});
test('robots mate in one, with drops too', () => {
  for (const [level, luck] of [[0, 0.99], [1, 0.01], [1, 0.5], [1, 0.99], [2, 0.5]]) {
    assert.equal(choose('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - -', level, false, undefined, luck).san, 'Rd8#');
    assert.equal(choose('6rk/6pp/8/8/8/8/5PPP/6K1 w - -', level, true, [[0, 1, 0, 0, 0], none], luck).san, 'N@f7#');
  }
});
test('Casual and Sharp take what is free and leave what is guarded, whatever their mood', () => {
  for (const level of [1, 2]) for (const luck of [0.01, 0.5, 0.99]) for (const house of [false, true]) {
    assert.equal(choose('4k3/ppp2ppp/8/3r4/8/8/PPP1BPPP/3QK3 w - -', level, house, undefined, luck).san, 'Qxd5');
    assert.notEqual(choose('4k3/pp3ppp/2p5/3p4/8/8/PPP1BPPP/3QK3 w - -', level, house, undefined, luck).san, 'Qxd5');
  }
});
test('Casual and Sharp move a piece that is attacked by a pawn', () => {
  for (const level of [1, 2]) for (const luck of [0.01, 0.5, 0.99]) {
    const after = C.apply(C.fromFen('rnbqkbnr/ppp2ppp/8/4p3/3p4/2N1Q3/PPPP1PPP/R1B1KBNR w KQkq -'), choose('rnbqkbnr/ppp2ppp/8/4p3/3p4/2N1Q3/PPPP1PPP/R1B1KBNR w KQkq -', level, false, undefined, luck).move).pos;
    assert.ok(after.squares[sq('e3')] !== 'Q');
  }
});
test('a blind Beginner can be caught out: it takes what is guarded', () => {
  for (const house of [false, true]) assert.equal(choose('4k3/pp3ppp/2p5/3p4/8/8/PPP1BPPP/3QK3 w - -', 0, house, undefined, 0.01).san, 'Qxd5');
});
test('Sharp sees a mate in two', () => {
  const { t } = choose('r5rk/5p1p/5R2/4B3/8/8/7P/7K w - -', 2, false, undefined, 0.5, 60000); // Ra6+ is a discovered check
  assert.ok(t.score > 20000, String(t.score));
});
test('Sharp drops in the way of mate', () => {
  const { move } = choose('3R2k1/5ppp/8/8/8/8/5PPP/6K1 b - -', 2, true, [none, [0, 1, 0, 0, 0]]);
  assert.deepEqual(move, { drop: 'n', to: sq('f8') });
});
test('thinking comes in slices, and is only ever stopped with a legal move in hand', () => {
  const pos = C.fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -'), pocket = [4, 1, 1, 1, 0], t = new Thinker({ pos, pockets: [pocket, pocket], house: true, level: 2 });
  let worst = 0, n = 0;
  while (!t.done && n++ < 1500) {
    const was = t.nodes; t.step(0); worst = Math.max(worst, t.nodes - was);
    if (t.best) assert.ok(C.legal(pos, pocket).some(m => C.sameMove(m, t.best!)));
  }
  assert.ok(n > 600 && t.depth > 0); assert.ok(worst < 700, String(worst));
});
test('a pause never waits for a long run of captures, and checks in it are still answered', () => {
  for (const [fen, pocket] of [['q2rk2q/rPpPpPpr/1nbqbnq1/QpPpPpPp/pPpPpPpP/1NBQBNQ1/RpPpPpPR/Q2RK2Q w - -', none], ['r1bq1rk1/pp3ppp/2n1pN2/3pP2Q/3P4/2P5/P1P2PPP/R1B1K2R b KQ -', [5, 3, 3, 2, 1]]] as const) {
    const t = new Thinker({ pos: C.fromFen(fen), pockets: [[...pocket], [...pocket]], house: true, level: 2, random: () => 0.5 });
    let worst = 0;
    while (!t.done && t.nodes < 15000) { const was = t.nodes; t.step(0); worst = Math.max(worst, t.nodes - was); }
    assert.ok(worst < 700, String(worst));
    assert.ok(t.best && Math.abs(t.score) < 20000, String(t.score));
  }
});
test('robots keep a human pace, but never lose a game to their own clock', () => {
  for (const level of [0, 1, 2]) for (const start of [60, 180, 600, 1800]) for (const bonus of [0, 5]) {
    let left = start;
    for (let ply = 0; ply < 240; ply += 2) { const s = pace(level, left, true, bonus, ply, 30); assert.ok(s >= 0.02 && s < 9 && s < left); left += bonus - s; }
    assert.ok(left > 0);
    for (let i = 0; i < 100; i++) { const s = pace(level, 0, false, 0, i, 30); assert.ok(s > 0.4 && s < 9); }
  }
});
test('rescue names the cheapest piece that helps', () => {
  assert.equal(rescue(C.fromFen('4R1k1/5ppp/8/8/8/8/8/6K1 b - -')), 1);
  assert.equal(rescue(C.fromFen('7k/5Q2/6K1/8/8/8/8/8 b - -')), 0);
  assert.equal(rescue(C.fromFen('6rk/5Npp/8/8/8/8/8/6K1 b - -')), -1);
});
test('better robots win: Casual beats Beginner, in both games', () => {
  assert.ok(LEVELS[2].chess.nodes > LEVELS[1].chess.nodes);
  for (const house of [false, true]) {
    const r = random(7);
    let won = 0;
    for (let g = 0, games = house ? 4 : 2; g < games; g++) {
      const pos = [C.start(), C.start()], pockets = [none, none, none, none].map(p => [...p]), ours = g;
      for (let n = 0; n < 400; n++) {
        const i = house ? n & 1 : 0, p = pos[i], team = p.turn ^ i, at = i * 2 + p.turn;
        if (C.stuck(p, house ? pockets[at] : undefined)) { if (house ? C.mated(p, true) : C.inCheck(p)) { if (team !== ours) won++; break; } if (!house) break; continue; }
        const t = new Thinker({ pos: p, pockets: house ? [pockets[i * 2], pockets[i * 2 + 1]] : [], house, level: team === ours ? 1 : 0, random: r });
        t.step(Infinity);
        const m = t.best!, { pos: next, took } = C.apply(p, m);
        if ('drop' in m) pockets[at]['pnbrq'.indexOf(m.drop)]--;
        if (took && house) pockets[at ^ 3]['pnbrq'.indexOf(took)]++;
        pos[i] = next;
      }
    }
    assert.ok(won >= (house ? 2 : 1), `${house} ${won}`);
  }
});
function random(a: number) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
