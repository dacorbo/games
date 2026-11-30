import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './chess.ts';
import * as G from './rules.ts';
import { readMove } from './input.ts';
import { ChessMatch, chessClub } from './match.ts';
import { deliver } from '../../kit/game.ts';
import { Music } from '../../shared/server/music.ts';
import { SPECTATOR } from '../../shared/protocol.ts';

const NAMES = ['Ana', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal'];
const sq = (s: string) => s.charCodeAt(0) - 97 + (8 - +s[1]) * 8;
const mv = (s: string): G.Move => (s[1] === '@' ? { drop: s[0].toLowerCase() as 'p', to: sq(s.slice(2)) } : { from: sq(s), to: sq(s.slice(2)), ...(s[4] ? { promo: s[4] as 'q' } : {}) });
function setup(n: number, change: Partial<G.Settings> = {}, music = new Music()) { // not testMatch, as a rematch has to have the last one's music
  const people = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: NAMES[i], color: i, connected: true }));
  const m = new ChessMatch({ players: () => people, settings: { ...G.defaults(), ...change }, music });
  const tick = (s: number) => { for (let i = 0; i < Math.round(s * 60); i++) m.tick(); };
  const at = (id: number) => m.seats.findIndex(s => s.id === id);
  const ready = () => { for (const p of people) if (at(p.id) >= 0) deliver(chessClub, m, p.id, { a: 'ready' }); m.tick(); };
  /** Sits everyone in order, then starts. */
  const begin = () => {
    for (const p of people) deliver(chessClub, m, p.id, { a: 'sit', seat: -1 });
    people.forEach((p, i) => deliver(chessClub, m, p.id, { a: 'sit', seat: i }));
    ready(); assert.equal(m.phase.name, 'count'); tick(G.COUNTDOWN + 0.05); assert.equal(m.phase.name, 'play');
  };
  const move = (board: number, ...moves: string[]) => { for (const s of moves) { const b = m.boards[board], ply = b.ply; deliver(chessClub, m, m.seats[board * 2 + b.pos.turn].id, { a: 'move', board, ply, move: mv(s) }); assert.equal(b.ply, ply + 1, s); } };
  const put = (board: number, fen: string, ...pockets: number[][]) => { const b = m.boards[board]; b.pos = C.fromFen(fen); b.seen.clear(); b.view = null; b.bot = null; pockets.forEach((p, side) => (m.seats[board * 2 + side].pocket = p)); };
  const over = () => { m.tick(); assert.equal(m.phase.name, 'over'); tick(G.OVER + 0.1); return m.result; };
  const input = (id: number, data: unknown) => deliver(chessClub, m, id, data);
  const come = (id: number) => { people.push({ id, name: NAMES[id - 1], color: 0, connected: true }); m.join(id); };
  const drop = (id: number) => { people.splice(people.findIndex(p => p.id === id), 1); m.remove(id); };
  return { m, music, people, tick, at, ready, begin, move, put, over, come, drop, input };
}
const CHESS = { mode: G.CHESS }, FOOL = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];

test('everyone starts in a seat, spread so nobody has a table to themselves unless they must', () => {
  for (let n = 1; n <= 8; n++) for (const mode of [G.CHESS, G.BUGHOUSE]) for (let k = 0; k < 20; k++) {
    const { m, at, people } = setup(n, { mode }), size = mode ? 4 : 2, count = m.ends.map((_, t) => m.seats.filter((s, i) => s.id && G.tableOf(i >> 1, mode) === t).length);
    assert.equal(m.ends.length, Math.ceil(n / size)); assert.equal(m.seats.length, m.ends.length * size);
    for (const p of people) assert.ok(at(p.id) >= 0);
    assert.ok(Math.max(...count) - Math.min(...count) <= 1 && Math.min(...count) > 0);
    if (n === 2 && mode) assert.equal(G.partnerOf(at(1)), at(2));
    if (n === 2 && !mode) assert.equal(at(1) ^ 1, at(2));
    assert.ok(m.seats.every(s => s.left === 300));
  }
});
test('seats can be changed, and watching is fine', () => {
  const { m, at, ready } = setup(3);
  const free = m.seats.findIndex(s => !s.id);
  deliver(chessClub, m, 1, { a: 'ready' }); deliver(chessClub, m, 1, { a: 'sit', seat: free });
  assert.equal(at(1), free); assert.equal(m.seats[free].ready, false);
  deliver(chessClub, m, 2, { a: 'sit', seat: -1 }); assert.equal(at(2), -1);
  assert.deepEqual(m.viewFor(2), { seat: -1, calls: [], heard: 0 });
  ready(); assert.equal(m.phase.name, 'seat'); // 2 hasn't said they're watching
  assert.deepEqual(m.view().standing, [{ id: 2, ready: false }]);
  deliver(chessClub, m, 2, { a: 'ready' }); assert.deepEqual(m.view().standing, [{ id: 2, ready: true }]); m.tick(); assert.equal(m.phase.name, 'count');
  assert.equal(at(2), -1); assert.equal(m.seats.filter(s => s.id).length, 2);
});
test('it starts when everyone here is ready, or when the time is up, without the empty tables', () => {
  const a = setup(5);
  assert.equal(a.m.ends.length, 2);
  for (const p of a.people) a.input(p.id, { a: 'sit', seat: -1 });
  a.people.forEach((p, i) => { if (i < 3) a.input(p.id, { a: 'sit', seat: 4 + i }); });
  a.ready(); assert.equal(a.m.phase.name, 'seat');
  for (const id of [4, 5]) a.input(id, { a: 'ready' });
  a.m.tick();
  assert.equal(a.m.ends.length, 1); assert.deepEqual(a.m.seats.map(s => s.id), [1, 2, 3, 0]);
  const b = setup(2);
  b.input(1, { a: 'ready' }); b.m.tick(); assert.equal(b.m.phase.name, 'seat');
  b.people[1].connected = false; b.m.leave(); b.m.tick(); assert.equal(b.m.phase.name, 'count');
  assert.ok(b.at(2) >= 0);
  const c = setup(5);
  for (const p of c.people) c.input(p.id, { a: 'sit', seat: -1 });
  c.input(1, { a: 'ready' }); c.tick(G.SEATING + 0.1);
  assert.equal(c.m.phase.name, 'count'); assert.equal(c.m.seats.length, 4); // robots put on a show
});
test('standing up is no excuse to start: watching has to be said, by everyone still here, or the time be up', () => {
  const { m, people, tick, at } = setup(3);
  for (const id of [1, 2]) deliver(chessClub, m, id, { a: 'ready' });
  const seat = at(3); deliver(chessClub, m, 3, { a: 'sit', seat: -1 }); tick(5); assert.equal(m.phase.name, 'seat');
  deliver(chessClub, m, 3, { a: 'ready' }); deliver(chessClub, m, 3, { a: 'ready' }); m.tick(); assert.equal(m.phase.name, 'seat');
  deliver(chessClub, m, 3, { a: 'ready' }); deliver(chessClub, m, 3, { a: 'sit', seat }); deliver(chessClub, m, 3, { a: 'sit', seat: -1 }); m.tick(); assert.equal(m.phase.name, 'seat'); // sitting forgets it
  people[2].connected = false; m.tick(); assert.equal(m.phase.name, 'count'); assert.deepEqual(m.view().standing, []);
  const b = setup(2); b.input(1, { a: 'sit', seat: -1 }); b.input(2, { a: 'ready' }); b.tick(G.SEATING + 0.1); assert.equal(b.m.phase.name, 'count');
});
test('two people who ask for each other’s seats swap', () => {
  const { m, at, people, ready } = setup(4);
  const [a, b, c, d] = [1, 2, 3, 4].map(at), wants = () => m.view().seats.map(s => s.wants);
  for (const id of [1, 2, 3]) deliver(chessClub, m, id, { a: 'ready' });
  deliver(chessClub, m, 1, { a: 'sit', seat: b }); assert.equal(at(1), a); assert.equal(wants()[a], b);
  assert.deepEqual([a, b, c].map(i => m.seats[i].ready), [false, false, true]);
  deliver(chessClub, m, 1, { a: 'sit', seat: b }); assert.equal(wants()[a], -1);
  deliver(chessClub, m, 1, { a: 'sit', seat: b }); deliver(chessClub, m, 3, { a: 'sit', seat: a }); assert.equal(at(3), c); // not who they asked
  deliver(chessClub, m, 4, { a: 'sit', seat: b }); deliver(chessClub, m, 2, { a: 'ready' }); deliver(chessClub, m, 2, { a: 'sit', seat: a });
  assert.deepEqual([1, 2, 3, 4].map(at), [b, a, c, d]); assert.ok(wants().every(w => w < 0)); // 3 and 4 were asking for someone who moved
  assert.ok(!m.seats[a].ready && !m.seats[b].ready);
  deliver(chessClub, m, 1, { a: 'sit', seat: c }); people[2].connected = false; deliver(chessClub, m, 1, { a: 'sit', seat: c });
  assert.deepEqual([at(1), at(3)], [c, b]);
  deliver(chessClub, m, 2, { a: 'sit', seat: -1 }); deliver(chessClub, m, 2, { a: 'sit', seat: c }); assert.equal(at(2), -1); // nothing to swap
  deliver(chessClub, m, 2, { a: 'sit', seat: b }); assert.deepEqual([at(2), at(3)], [b, -1]);
  deliver(chessClub, m, 4, { a: 'sit', seat: b }); ready(); assert.equal(m.phase.name, 'count'); assert.ok(wants().every(w => w < 0));
});
for (const mode of [G.CHESS, G.BUGHOUSE]) test(`a ${mode ? 'Bughouse' : 'Chess'} rematch keeps everyone’s seat, with the colors swapped`, () => {
  const a = setup(8, { mode }); a.begin();
  const b = setup(8, { mode }, a.music);
  for (let id = 1; id < 9; id++) assert.equal(b.at(id), (id - 1) ^ 1);
  b.begin();
  const other = setup(8, { mode: mode ^ 1 }, b.music); assert.ok(other.people.every(p => other.at(p.id) >= 0)); // another game, so seats afresh
  const c = setup(4, { mode }); c.begin(); c.drop(2); c.come(5);
  const d = setup(5, { mode }, c.music); d.drop(2); // they were back for a moment
  assert.deepEqual([1, 3, 4].map(d.at), [1, 3, 2]); assert.ok(d.at(5) >= 0);
});
test('a rematch fills gaps with newcomers, and tables that people left join up', () => {
  const again = (m: ChessMatch, music: Music, ids: number[]) => new ChessMatch({ players: () => ids.map(id => ({ id, name: 'x', color: 0, connected: true })), settings: m.settings, music });
  const seats = (m: ChessMatch) => m.seats.map(s => s.id);
  const a = setup(4, CHESS); a.begin();
  assert.deepEqual(seats(again(a.m, a.music, [1, 3, 4, 9])), [9, 1, 4, 3]);
  assert.deepEqual(seats(again(a.m, a.music, [1, 3])).sort(), [1, 3]);
  assert.deepEqual(seats(again(a.m, a.music, [3, 4])), [4, 3]);
  const odd = again(a.m, a.music, [1, 3, 4, 8, 9]); assert.equal(odd.ends.length, 3); assert.deepEqual(seats(odd).slice(2, 4), [4, 3]);
  assert.deepEqual(seats(again(a.m, a.music, [8, 9])).sort(), [8, 9]);
  const solo = setup(2, CHESS); for (const id of [1, 2]) solo.input(id, { a: 'sit', seat: -1 });
  solo.input(1, { a: 'sit', seat: 0 }); solo.input(2, { a: 'ready' }); solo.input(1, { a: 'ready' }); solo.m.tick(); assert.equal(solo.m.phase.name, 'count');
  assert.deepEqual(seats(again(solo.m, solo.music, [1])), [0, 1]); // still against the robot
  const left = setup(8); left.begin();
  const four = again(left.m, left.music, [1, 2, 5, 6]); assert.equal(four.ends.length, 1); assert.deepEqual(seats(four).sort(), [1, 2, 5, 6]);
});
test('tables joining up keep partners together, whoever else has to move', () => {
  const people = (ids: number[]) => ids.map(id => ({ id, name: 'x', color: 0, connected: true }));
  for (const [ids, ...together] of [[[1, 2, 5, 8], [5, 8]], [[1, 4, 5, 6], [1, 4]], [[1, 4, 6, 7], [1, 4], [6, 7]], [[1, 3, 6, 7], [6, 7]], [[1, 2, 4, 5], [1, 4]]]) {
    const a = setup(8); a.begin();
    const b = new ChessMatch({ players: () => people(ids), settings: a.m.settings, music: a.music }), at = (id: number) => b.seats.findIndex(s => s.id === id);
    assert.equal(b.seats.length, 4); assert.deepEqual(b.seats.map(s => s.id).sort(), ids);
    for (const [x, y] of together) assert.equal(G.partnerOf(at(x)), at(y), `${ids}`);
  }
  // A table that always had robots hasn't lost anyone, but makes room for partners all the same.
  const a = setup(6); for (const id of [1, 2, 3, 4, 5, 6]) a.input(id, { a: 'sit', seat: -1 });
  [0, 1, 4, 5, 6, 7].forEach((seat, i) => a.input(i + 1, { a: 'sit', seat })); a.ready(); assert.equal(a.m.phase.name, 'count');
  const b = new ChessMatch({ players: () => people([1, 2, 3, 6]), settings: a.m.settings, music: a.music }), at = (id: number) => b.seats.findIndex(s => s.id === id);
  assert.equal(b.seats.length, 4); assert.equal(G.partnerOf(at(3)), at(6)); assert.ok(at(1) >= 0 && at(2) >= 0);
});
test('there is always a seat for whoever is standing, up to eight', () => {
  const { m, come, at, people } = setup(4);
  deliver(chessClub, m, 1, { a: 'sit', seat: -1 }); come(5); assert.ok(at(5) >= 0); assert.equal(at(1), -1);
  assert.equal(m.seats.length, 8); deliver(chessClub, m, 1, { a: 'sit', seat: m.seats.findIndex(s => !s.id) }); assert.ok(at(1) >= 0);
  const c = setup(4, { mode: G.CHESS }); for (const id of [1, 2, 3, 4]) c.input(id, { a: 'sit', seat: -1 });
  c.come(5); assert.equal(c.m.seats.length, 6); c.input(1, { a: 'ready' }); assert.equal(c.at(1), -1);
  for (const id of [6, 7, 8]) c.come(id);
  assert.equal(c.m.seats.length, 8);
  const r = setup(4); r.input(1, { a: 'sit', seat: -1 }); r.people[0].connected = false; r.come(5); assert.equal(r.m.seats.length, 4);
  r.people[0].connected = true; r.m.join(1); assert.equal(r.m.seats.length, 8); assert.equal(r.at(1), -1);
});
test('everyone hears which of their moves was dealt with, played or refused', () => {
  const { m, begin } = setup(2, CHESS), heard = (id: number) => m.viewFor(id)!.heard, go = (id: number, ply: unknown, move: string, n: unknown) => deliver(chessClub, m, id, { a: 'move', board: 0, ply, move: mv(move), n });
  begin(); assert.equal(heard(1), 0);
  go(1, 0, 'e2e5', 1); assert.equal(heard(1), 1); assert.equal(m.boards[0].ply, 0);
  go(1, 0, 'e2e4', 2); assert.equal(heard(1), 2); assert.equal(m.boards[0].ply, 1);
  go(1, 0, 'e2e4', 3); assert.equal(heard(1), 3); assert.equal(m.boards[0].ply, 1); assert.equal(heard(2), 0);
  for (const n of [-1, 1.5, '9', 1e12, NaN, null, 2]) go(2, 1, 'e7e5', n);
  assert.equal(heard(2), 2); go(2, 2, 'x', 1); assert.equal(heard(2), 2);
  m.remove(1); assert.equal(heard(1), 0);
});
test('newcomers get a seat while there is time, then watch or take a robot’s', () => {
  const { m, come, at, ready, tick } = setup(4);
  come(5); assert.equal(m.ends.length, 2); assert.ok(at(5) >= 0);
  come(6); come(7); come(8); assert.ok(m.seats.every(s => s.id)); assert.equal(m.seats.length, 8);
  const s = setup(1);
  s.ready(); s.come(2); assert.equal(s.at(2), -1);
  const free = s.m.seats.findIndex(q => !q.id);
  s.input(2, { a: 'sit', seat: s.at(1) }); assert.equal(s.at(2), -1);
  s.tick(8); s.input(2, { a: 'sit', seat: free }); assert.equal(s.at(2), free);
  s.input(2, { a: 'sit', seat: free ^ 1 }); s.input(2, { a: 'sit', seat: -1 }); assert.equal(s.at(2), free); // no hopping about mid-game
  s.m.join(2); assert.equal(s.at(2), free);
  ready(); tick(0.1);
});
test('a lost connection keeps the seat and the clock running; gone for good brings a robot', () => {
  const { m, begin, people, drop, tick, at } = setup(2, { ...CHESS, robots: 0 });
  begin(); people[0].connected = false; m.leave(); tick(10);
  assert.ok(Math.abs(m.seats[0].left - 290) < 0.2); assert.equal(at(1), 0); assert.equal(m.seats[1].left, 300);
  drop(1); tick(6);
  assert.equal(m.seats[0].id, 0); assert.equal(m.boards[0].ply, 1);
  drop(2); m.tick(); assert.equal(m.view().ends[0]?.why, 'gone'); tick(6); assert.ok(m.result);
});
test('clocks: both boards start at once, moves add the bonus, and running out loses', () => {
  const { m, begin, tick, move, over } = setup(4, { minutes: 1, bonus: 5 });
  begin(); const left = m.seats[0].left;
  assert.equal(left, m.seats[2].left); assert.equal(m.seats[1].left, 60);
  move(0, 'e2e4'); assert.ok(Math.abs(m.seats[0].left - left - 5) < 1e-9);
  tick(61);
  assert.deepEqual(m.ends[0], { winner: 0, why: 'time', board: 1 }); // White there has been waiting since the start
  assert.equal(over(), 'Ana and Di win on time!');
});
test('when both teams run out of time at once, either may win', t => {
  let luck = 0;
  t.mock.method(Math, 'random', () => luck);
  for (const winner of [0, 1]) {
    const s = setup(4, { minutes: 1 }); s.begin(); luck = winner ? 0.99 : 0;
    for (const seat of s.m.seats) seat.left = 0.001;
    s.m.tick(); const e = s.m.ends[0]!;
    assert.equal(e.why, 'time'); assert.equal(e.winner, 1 ^ e.board); assert.equal(e.board, winner ? 0 : 1);
  }
});
test('in Bughouse a clock that is off means ten minutes; in Chess it means none', () => {
  assert.equal(setup(1, { minutes: 0 }).m.seats[0].left, 600);
  const { m, begin, tick } = setup(2, { ...CHESS, minutes: 0 });
  begin(); tick(5); assert.equal(m.seats[0].left, 0); assert.equal(m.ends[0], null);
});
test('Chess: mate, and everyone plays at once', () => {
  const { m, begin, move, over } = setup(4, CHESS);
  begin(); move(0, ...FOOL);
  assert.deepEqual(m.ends, [{ winner: 1, why: 'mate', board: 0 }, null]); assert.equal(m.phase.name, 'play');
  assert.equal(m.boards[0].last.san, 'Qh4#');
  move(1, 'e2e4', 'e7e5'); deliver(chessClub, m, 3, { a: 'resign' });
  assert.equal(over(), 'Bo and Di win!');
  const solo = setup(2, CHESS); solo.begin(); solo.move(0, ...FOOL); assert.equal(solo.over(), 'Bo wins by checkmate!');
});
test('Chess: draws', () => {
  const end = (fen: string, ...moves: string[]) => { const s = setup(2, CHESS); s.begin(); s.put(0, fen); s.move(0, ...moves); return s.m.ends[0]?.why + ' ' + s.m.ends[0]?.winner; };
  assert.equal(end('7k/8/6K1/8/8/8/8/5Q2 w - -', 'f1f7'), 'stalemate -1');
  assert.equal(end('7k/8/8/8/8/8/1p6/K7 w - -', 'a1b2'), 'material -1');
  const r = setup(2, CHESS); r.begin();
  for (let i = 0; i < 2; i++) { assert.equal(r.m.ends[0], null); r.move(0, 'g1f3', 'g8f6', 'f3g1', 'f6g8'); }
  assert.equal(r.m.view().ends[0]?.why, 'repeat'); assert.equal(r.over(), 'Draw by repetition');
  const f = setup(2, CHESS); f.begin(); f.m.boards[0].fifty = 98; f.move(0, 'g1f3'); assert.equal(f.m.ends[0], null); f.move(0, 'g8f6'); assert.equal(f.m.view().ends[0]?.why, 'fifty');
  const t = setup(2, { ...CHESS, minutes: 1 }); t.begin(); t.put(0, '7k/8/8/8/8/8/8/K6R w - -'); t.tick(61); assert.deepEqual(t.m.ends[0], { winner: -1, why: 'time', board: 0 });
});
test('Chess: an offer stands until the other player moves', () => {
  const { m, begin, move, over } = setup(2, CHESS);
  begin(); deliver(chessClub, m, 1, { a: 'draw' }); move(0, 'e2e4'); assert.ok(m.view().seats[0].draw);
  move(0, 'e7e5'); assert.ok(!m.seats[0].draw);
  deliver(chessClub, m, 2, { a: 'draw' }); deliver(chessClub, m, 2, { a: 'draw' }); assert.equal(m.ends[0], null);
  deliver(chessClub, m, 1, { a: 'draw' }); assert.equal(m.view().ends[0]?.why, 'agreed'); assert.equal(over(), 'Draw by agreement');
  const b = setup(4); b.begin(); for (let i = 1; i < 5; i++) b.input(i, { a: 'draw' }); assert.equal(b.m.ends[0], null);
});
test('Bughouse: captures go to the partner in the color they were, and promoted pieces as pawns', () => {
  const { m, begin, move, put } = setup(4);
  begin(); move(0, 'e2e4', 'd7d5', 'e4d5');
  assert.deepEqual(m.seats[3].pocket, [1, 0, 0, 0, 0]); assert.equal(m.boards[0].last.took, 'p');
  move(1, 'e2e4', 'P@e5'); assert.equal(m.boards[1].pos.squares[sq('e5')], 'p'); assert.deepEqual(m.seats[3].pocket, [0, 0, 0, 0, 0]);
  assert.equal(m.boards[1].last.from, -1); assert.equal(m.boards[1].last.san, 'P@e5');
  put(0, '1r5k/P7/8/8/8/8/8/K7 w - -'); move(0, 'a7b8q'); assert.deepEqual(m.seats[3].pocket, [0, 0, 0, 1, 0]);
  assert.deepEqual(m.view().boards[0].promoted, [1]);
  put(0, '1r5k/P7/8/8/8/8/8/K7 w - -', none(), none()); m.seats[2].pocket = none(); move(0, 'a7a8q', 'b8a8');
  assert.deepEqual(m.seats[2].pocket, [1, 0, 0, 0, 0]);
  assert.deepEqual(m.boards[0].taken, [none(), none()]);
});
const none = () => [0, 0, 0, 0, 0];
test('Bughouse: only a mate nothing could ever stop ends it, and it wins for the team', () => {
  const { m, begin, move, put, tick, over } = setup(4);
  begin(); move(0, ...FOOL); assert.equal(m.ends[0], null); assert.ok(m.boards[0].view === null && m.view().boards[0].check);
  assert.equal(m.boards[0].last.san, 'Qh4+');
  const left = m.seats[0].left; tick(2); assert.ok(m.seats[0].left < left); assert.equal(m.boards[0].ply, 4);
  move(1, 'e2e4', 'd7d5', 'e4d5'); assert.deepEqual(m.seats[1].pocket, [1, 0, 0, 0, 0]);
  deliver(chessClub, m, 4, { a: 'move', board: 1, ply: 3, move: mv('d8d5') }); assert.deepEqual(m.seats[0].pocket, [1, 0, 0, 0, 0]);
  move(0, 'P@g3'); assert.equal(m.ends[0], null);
  put(1, '6rk/6pp/8/8/8/8/8/6K1 w - -', [0, 1, 0, 0, 0]); m.boards[1].pos.turn = 0; move(1, 'N@f7');
  assert.deepEqual(m.ends[0], { winner: 1, why: 'mate', board: 1 }); assert.equal(over(), 'Bo and Cy win by checkmate!');
});
test('Bughouse: no moves, repeats and bare kings are never draws', () => {
  const { m, begin, move, put } = setup(4);
  begin(); put(0, '7k/8/6K1/8/8/8/8/5Q2 w - -'); move(0, 'f1f7'); m.tick(); assert.equal(m.ends[0], null);
  m.seats[1].pocket = [1, 0, 0, 0, 0]; move(0, 'P@a4'); // saved by a pawn
  put(1, '7k/8/8/8/8/8/8/K7 w - -'); for (let i = 0; i < 60; i++) move(1, 'a1a2', 'h8h7', 'a2a1', 'h7h8');
  assert.equal(m.ends[0], null);
});
test('every table plays on, and the headline names whoever won', () => {
  const { m, begin, over } = setup(8);
  begin(); deliver(chessClub, m, 1, { a: 'resign' }); assert.deepEqual(m.ends.map(e => e?.winner), [1, undefined]);
  m.tick(); assert.equal(m.phase.name, 'play');
  deliver(chessClub, m, 1, { a: 'move', board: 0, ply: 0, move: mv('e2e4') }); assert.equal(m.boards[0].ply, 0);
  deliver(chessClub, m, 6, { a: 'resign' }); assert.equal(over(), 'Bo, Cy, Ed and Hal win!');
});
test('calls reach only a partner, one at a time, and fade', () => {
  const { m, begin, tick } = setup(8);
  begin(); tick(1); deliver(chessClub, m, 1, { a: 'call', call: 3 }); deliver(chessClub, m, 1, { a: 'call', call: 4 });
  const heard = (id: number) => m.viewFor(id)?.calls.map(c => [c.seat, c.call]);
  assert.deepEqual(heard(1), [[0, 3]]); assert.deepEqual(heard(4), [[0, 3]]);
  for (const id of [2, 3, 5, 8]) assert.deepEqual(heard(id), []);
  assert.equal(m.viewFor(SPECTATOR), null); assert.ok(!JSON.stringify(m.view()).includes('call'));
  tick(G.CALL + 0.1); assert.deepEqual(heard(4), []);
});
test('one chatterbox doesn’t use up anyone else’s calls', () => {
  const { m, begin, tick } = setup(8);
  begin(); deliver(chessClub, m, 1, { a: 'call', call: 2 });
  for (let i = 0; i < 8; i++) { tick(0.55); for (const id of [2, 3, 5, 6, 7, 8]) for (let k = 0; k < 20; k++) deliver(chessClub, m, id, { a: 'call', call: k % 10 }); }
  assert.ok(m.viewFor(4)!.calls.some(c => c.seat === 0 && c.call === 2));
});
for (const [call, changes] of [['Need a rook', true], ['Nice!', false]] as const) test(`a robot that is already thinking ${changes ? 'minds' : 'ignores'} “${call}”`, () => {
  const s = setup(1, { robots: 2 }); s.begin(); // the human's partner is seat 3
  s.put(1, 'q2k4/8/8/3p4/2R1N3/8/8/K7 b - -'); s.m.seats[3].left = 300;
  s.tick(0.1); const was = s.m.boards[1].bot!.thinker!;
  s.input(1, { a: 'call', call: G.CALLS.indexOf(call) }); s.m.tick();
  assert.equal(s.m.boards[1].bot!.thinker !== was, changes);
});
test('“Hurry up” works on a robot that is already thinking', () => {
  const s = setup(1, { robots: 2 }); s.begin(); s.put(1, '4k3/pppp4/8/8/8/8/PPPP4/4K3 b - -');
  s.tick(0.05); const was = s.m.boards[1].bot!.due;
  s.input(1, { a: 'call', call: G.CALLS.indexOf('Hurry up') }); s.m.tick();
  assert.ok(Math.abs(s.m.boards[1].bot!.due - was * 0.4) < 1e-9);
});
test('nothing a browser sends breaks anything or moves anyone else’s pieces', () => {
  const junk: unknown[] = [null, undefined, 0, 'x', [], {}, -1, NaN, 1.5, 64, 1e9, '3', { from: 52 }, { from: 52, to: 36, promo: 'k' }, { from: 52, to: 36, promo: 'q' }, { from: 52, to: 28 }, { drop: 'k', to: 30 }, { drop: 'q', to: 30 }, { drop: 'constructor', to: 30 }, { from: '52', to: 36 }, { from: 52, to: 44.5 }, { from: -1, to: 36 }, { from: 12, to: 28 }, { drop: null, to: 5 }, { from: 52, to: 99 }];
  for (const phase of ['seat', 'play']) for (const mode of [G.CHESS, G.BUGHOUSE]) {
    const s = setup(4, { mode });
    if (phase === 'play') s.begin();
    const was = JSON.stringify(s.m.view());
    for (const id of [1, 2, 3, 4, 99, 0, -1, SPECTATOR]) for (const j of junk) {
      s.input(id, j);
      for (const a of ['move', 'zzz', j]) for (const board of [0, 1, j]) s.input(id, { a, board, ply: 0, move: j });
      s.input(id, { a: 'move', board: 0, ply: j === 0 ? '0' : j, move: mv('e2e4') });
      s.input(id, { a: 'sit', seat: j === 0 || j === -1 ? 77 : j }); s.input(id, { a: 'call', call: j });
    }
    assert.equal(JSON.stringify(s.m.view()), was);
  }
  const s = setup(4); s.begin();
  s.input(2, { a: 'move', board: 0, ply: 0, move: mv('e2e4') }); s.input(3, { a: 'move', board: 0, ply: 0, move: mv('e2e4') });
  s.input(1, { a: 'move', board: 1, ply: 0, move: mv('e2e4') }); s.input(1, { a: 'move', board: 0, ply: 1, move: mv('e2e4') });
  assert.deepEqual(s.m.boards.map(b => b.ply), [0, 0]);
  s.move(0, 'e2e4'); s.input(1, { a: 'move', board: 0, ply: 1, move: mv('d2d4') }); assert.equal(s.m.boards[0].ply, 1);
  assert.equal(readMove({ drop: 'toString', to: 3 }), null);
  const last = setup(2, CHESS); last.begin(); last.put(0, '7k/P7/8/8/8/8/8/K7 w - -');
  last.input(1, { a: 'move', board: 0, ply: 0, move: { from: 8, to: 0 } }); assert.equal(last.m.boards[0].ply, 0); // must say to what
});
for (const mode of [G.CHESS, G.BUGHOUSE]) test(`robots play a whole match of ${mode ? 'Bughouse' : 'Chess'} by the rules`, () => {
  const { m, people, tick } = setup(4, { mode, minutes: 1, robots: 0 });
  for (const p of people) deliver(chessClub, m, p.id, { a: 'sit', seat: -1 });
  tick(G.SEATING + G.COUNTDOWN + 0.2);
  assert.equal(m.phase.name, 'play');
  const count = () => [...m.boards.flatMap(b => b.pos.squares.filter(c => c !== '.')), ...m.seats.flatMap(s => s.pocket.flatMap(n => Array(n).fill('x')))].length;
  for (let i = 0; i < 60 * 130 && !m.result; i++) {
    m.tick();
    if (mode && i % 60 === 0) assert.equal(count(), 64);
    if (i % 60 === 0) for (const b of m.boards) assert.ok(!C.inCheck(b.pos, (b.pos.turn ^ 1) as G.Side));
  }
  assert.match(m.result!, mode ? /^The robots win (by checkmate|on time)!$/ : /./);
  assert.ok(m.seats.every(s => s.left >= 0));
});
test('a robot with no moves waits for a piece and asks a human partner for it', () => {
  const s = setup(1, { robots: 0 }); s.begin(); // the human is seat 0, so their partner is seat 3: black on board 1
  s.put(1, '4R1k1/5ppp/8/8/8/8/8/6K1 b - -'); s.tick(3);
  assert.equal(s.m.boards[1].ply, 0); assert.equal(s.m.ends[0], null);
  assert.ok(s.m.viewFor(1)!.calls.some(c => c.seat === 3 && c.call === 1)); // a knight, as a pawn can't go there
  s.m.seats[3].pocket = [0, 1, 0, 0, 0]; s.tick(4);
  assert.ok(s.m.boards[1].ply > 0);
});
test('robots agree to a draw when they are losing, or about level late on', () => {
  const s = setup(1, CHESS); s.begin(); s.put(0, '4k3/8/8/8/8/8/PPPP4/K2R4 b - -'); s.m.boards[0].ply = 41;
  s.input(1, { a: 'draw' }); s.tick(0.5); assert.equal(s.m.view().ends[0]?.why, 'agreed');
  const w = setup(1, CHESS); w.begin(); w.put(0, '3rk3/pppp4/8/8/8/8/8/K7 b - -'); w.m.boards[0].ply = 41;
  w.input(1, { a: 'draw' }); w.tick(8); assert.notEqual(w.m.ends[0]?.why, 'agreed'); assert.ok(!w.m.seats[0].draw);
  for (const [ply, agreed] of [[41, false], [61, true]] as const) {
    const e = setup(1, CHESS); e.begin(); e.put(0, '4k3/pppp4/8/8/8/8/PPPP4/4K3 b - -'); e.m.boards[0].ply = ply;
    e.input(1, { a: 'draw' }); e.tick(8); assert.equal(e.m.ends[0]?.why === 'agreed', agreed); assert.ok(!e.m.seats[0].draw);
  }
});
test('the headline puts people before robots', () => {
  const s = setup(2); for (const id of [1, 2]) s.input(id, { a: 'sit', seat: -1 });
  s.input(1, { a: 'sit', seat: 0 }); s.input(2, { a: 'sit', seat: 1 }); s.ready(); s.tick(G.COUNTDOWN + 0.05);
  s.input(1, { a: 'resign' }); assert.equal(s.over(), 'Bo and a robot win by resignation!');
});
