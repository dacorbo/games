import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as M from './mine.ts';
import * as P from './physics.ts';
import { CageMatch, lastCageUp, type Miner } from './match.ts';
import { Inbox, Predictor } from './predict.ts';
import { heard, loudness } from './sight.ts';
import { deliver } from '../../kit/game.ts';
import { COLORS, SPECTATOR, TICK } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';
import { Room, type Player } from '../../shared/server/room.ts';

function setup(n: number, change: Partial<G.Settings> = {}, seed = 7) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new CageMatch({ players: () => people, settings: { ...G.defaults(), fill: 0, ...change }, music: new Music(() => 0) }, seed);
  let seq = 0;
  while (m.phase.is('intro')) m.tick();
  // Everyone's browser says something every tick, if only that they're holding nothing.
  const step = (...not: number[]) => { for (const p of people) if (p.connected && !not.includes(p.id)) m.input(p.id, { ...P.IDLE, dyn: false, seq: ++seq }); m.tick(); };
  const run = (s: number) => { for (let i = 0; i < Math.round(s / TICK); i++) step(); };
  const go = (id: number, i: Partial<G.Input>, ticks = 1) => { for (let k = 0; k < ticks; k++) { m.input(id, { ...P.IDLE, dyn: false, seq: ++seq, ...i }); step(id); } };
  const put = (o: Miner, x: number, y: number) => Object.assign(o.body, { x, y, vx: 0, vy: 0, fall: 0 });
  /** In the cage at the current stop. */
  const board = (o: Miner, cart: number[] = [], dx = 0) => { put(o, m.mine.cx + 0.5 + dx, m.stop - P.HH); o.body.cart = [...cart]; };
  const to = (state: G.CageState, limit = 200) => { for (let t = 0; t < limit / TICK && m.cage.state !== state && m.phase.is('play'); t++) step(); assert.equal(m.cage.state, state); };
  const carve = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m.mine.cells[y * m.mine.W + x] = M.AIR; m.version++; };
  const fill = (x0: number, y0: number, x1: number, y1: number, v = M.DIRT) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m.mine.cells[y * m.mine.W + x] = v; m.version++; };
  return { m, people, step, a: m.miners[0], b: m.miners[1], c: m.miners[2], run, go, put, board, to, carve, fill };
}
const gold = (n: number) => Array<number>(n).fill(3);
const value = (m: CageMatch) => m.items.reduce((s, i) => s + G.VALUE[i.kind], 0);

// ---- the cage ----
test('the cage waits at the surface, comes down for the last ten seconds, and everyone sees where it is', () => {
  const { m, run } = setup(2);
  assert.deepEqual([m.cage.state, m.cage.floor, m.phase.left > 49], ['parked', M.SKY, true]);
  run(35.5); assert.equal(m.cage.state, 'moving'); assert.ok(m.cage.floor > M.SKY && m.cage.floor < m.stop);
  run(5); assert.equal(m.cage.state, 'boarding'); assert.equal(m.view().cage.floor, m.stop);
});
test('only ore aboard is banked; whoever misses it keeps their load below', () => {
  const { m, a, b, to, board, put } = setup(2, { bonus: 0 });
  to('boarding'); board(a, [2, 2]); b.body.cart = [1];
  put(b, m.mine.starts[0] + 0.5, M.SKY - P.HH);
  to('rising'); assert.ok(a.body.ride && !b.body.ride);
  assert.equal(m.trip, 1);
  to('unloading');
  assert.deepEqual([a.banked, b.banked, m.trip, b.missed], [6, 0, 2, 1]);
  assert.deepEqual([a.body.cart, b.body.cart, a.body.ride], [[], [1], false]);
  assert.ok(Math.abs(a.body.y - (M.SKY - P.HH)) < 0.01);
  to('parked'); assert.ok(m.phase.left > 40);
});
test('riders are locked in from the bell: no leaving, dumping or ramming on the way up', () => {
  const { m, a, go, to, board } = setup(2);
  to('boarding'); board(a, [1, 1]); to('rising');
  go(1, { dx: 1, dump: true, ram: true, dyn: true }, 60);
  assert.ok(a.body.ride && Math.abs(a.body.x - m.mine.cx - 0.5) < M.CAGE && a.body.cart.length === 2 && !m.sticks.length);
});
test('overloaded at the bell: dumping enough lifts it at once', () => {
  const { m, a, b, go, to, board } = setup(2);
  to('boarding'); board(a, gold(5), -1); board(b, gold(4), 1);
  assert.ok(G.PERSON * 2 + 36 > m.limit);
  to('overload');
  go(1, { dump: true }, 60);
  assert.equal(m.cage.state, 'rising'); assert.deepEqual(m.cage.cut, []);
  assert.ok(m.weight() <= m.limit && a.body.cart.length < 5 && b.body.cart.length === 4);
});
test('nobody dumps: the heaviest cart is cut after 5 seconds and its owner still rides up', () => {
  const { m, a, b, run, to, board } = setup(2, { bonus: 0 });
  to('boarding'); board(a, gold(5), -1); board(b, gold(4), 1);
  to('overload'); run(G.OVERLOAD - 0.1); assert.equal(a.body.cart.length, 5);
  run(0.2); assert.deepEqual(m.cage.cut, [1]); assert.equal(a.body.cart.length, 0);
  assert.equal(value(m), 40);
  to('unloading');
  assert.deepEqual([a.banked, b.banked, a.cuts], [0, 32, 1]);
  assert.ok(Math.abs(a.body.y - (M.SKY - P.HH)) < 0.01);
});
test('a tie cuts the last to board, and it goes on until the cage lifts', () => {
  const { m, a, b, c, run, to, board } = setup(3, { cage: 0.85 });
  to('boarding'); board(b, gold(5)); run(0.1); board(a, gold(5)); run(0.1); board(c, gold(5));
  to('overload'); to('rising');
  assert.deepEqual(m.cage.cut, [3, 1]); assert.equal(b.body.cart.length, 5);
});
test('only the cage limit itself is fine, and one over is not', () => {
  for (const [extra, state] of [[0, 'rising'], [1, 'overload']] as const) {
    const { m, a, b, to, board } = setup(2);
    const room = m.limit - 10 + extra;
    to('boarding'); board(a, Array(Math.ceil(room / 2)).fill(1)); board(b, Array(Math.floor(room / 2)).fill(1));
    to(state);
  }
});
test('the heaviest cart that rides up earns a quarter more, if there are two with ore', () => {
  const { m, a, b, to, board } = setup(2);
  to('boarding'); board(a, [3, 1]); board(b, [2]); to('unloading');
  assert.deepEqual([a.gain, b.gain], [9 + 3, 3]);
  const o = setup(2); o.to('boarding'); o.board(o.a, [3]); o.board(o.b, []); o.to('unloading');
  assert.equal(o.a.gain, 8);
  assert.ok(m.trip === 2);
});
test('last trip: half the cut cart is split among the rest, the mine floods, and the match ends', () => {
  const { m, a, b, c, to, board, run } = setup(3, { bonus: 0 });
  for (let t = 0; t < 3; t++) { to('boarding'); to('rising'); to('parked'); }
  assert.ok(m.last && m.items.filter(i => i.kind === G.MOTHER).length === G.CHIPS);
  const before = m.water; run(5); assert.ok(m.water < before);
  to('boarding'); board(a, gold(5), -1); board(b, gold(4), 0); board(c, gold(4), 1);
  to('overload'); to('rising'); assert.ok(m.water > m.stop);
  const cut = m.cage.cut.length; to('unloading');
  assert.ok(cut >= 1 && m.cage.cut[0] === 1);
  const pot = m.cage.cut.reduce((s, id) => s + (id === 1 ? 40 : 32), 0), rest = 3 - cut;
  assert.equal(a.gain, 0);
  const kept = [b, c].filter(o => !m.cage.cut.includes(o.id));
  for (const o of kept) assert.equal(o.gain, 32 + Math.ceil(pot / 2 / rest));
  while (!m.result && m.time < 600) m.tick();
  assert.match(m.result!, /win|tie/); assert.equal(m.view().phase, 'over');
});
test('on the last trip an unbanked load is lost', () => {
  const { m, a, b, to, board } = setup(2, { trips: 3 });
  for (let t = 0; t < 2; t++) { to('boarding'); to('rising'); to('parked'); }
  b.body.cart = [3, 3]; to('boarding'); board(a, [1]);
  while (!m.result && m.time < 600) m.tick();
  assert.deepEqual([a.banked > 0, b.banked], [true, 0]);
  assert.equal(m.result, 'p0 wins!');
});
test('water floats people up rather than trapping them', () => {
  const { m, a, go, put, carve } = setup(1);
  carve(5, 60, 8, 70); put(a, 7, 69);
  m.water = 61;
  for (let i = 0; i < 200; i++) { go(1, {}); m.water = 61; }
  assert.ok(a.body.y < 63);
});

// ---- rams and ore ----
test('a ram spills about a quarter, stuns, gives safety, and anybody can pick it up', () => {
  const { m, a, b, go, run, put, carve } = setup(2);
  carve(4, 20, 30, 22); put(a, 10, 23 - P.HH); put(b, 12.5, 23 - P.HH);
  b.body.cart = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  go(1, { dx: 1, ram: true }, 8);
  assert.equal(b.body.cart.length, 9); assert.ok(b.body.stun > 0 && b.body.safe > 2);
  assert.equal(m.items.length, 3);
  const had = b.body.cart.length; a.body.cool = 0; go(1, {}); put(a, b.body.x - 1.5, b.body.y); go(1, { dx: 1, ram: true }, 6);
  assert.equal(b.body.cart.length, had); // still safe
  run(1); put(b, 25, 23 - P.HH);
  for (const x of [10, 11, 12, 13, 14, 15, 16, 17]) { put(a, x, 23 - P.HH); run(0.2); }
  assert.ok(a.body.cart.length >= 1 && a.stolen >= 1);
});
test('nobody is rammed through rock', () => {
  const { b, a, go, put, carve, fill } = setup(2);
  // Standing clear of it, rock keeps people farther apart than a ram reaches. Half buried, only the line between them does.
  fill(4, 18, 30, 26, M.WALL); carve(8, 20, 10, 22); carve(12, 20, 14, 22); put(a, 10.3, 22.2); put(b, 11.85, 22.2); b.body.cart = [1, 1, 1, 1];
  assert.ok(b.body.x - a.body.x < G.RAM_REACH);
  go(1, { dx: 1, ram: true }, 1); assert.ok(a.body.ram > 0); go(1, { dx: 1 }, 8);
  assert.deepEqual([b.body.cart.length, b.body.stun], [4, 0]);
});
test('boarding is safe for two seconds, and after that a ram spills ore but pushes nobody', () => {
  const { a, b, go, to, board, run } = setup(2);
  to('boarding'); board(b, [1, 1, 1, 1], 1); run(0.05);
  assert.ok(b.aboard && b.body.safe > 1.9);
  board(a, [], -1.5); go(1, { dx: 1, ram: true }, 6); assert.equal(b.body.cart.length, 4);
  run(2.2); board(a, [], -0.8); b.body.vx = 0; const x = b.body.x;
  a.body.cool = 0; go(1, {}); go(1, { dx: 1, ram: true }, 6);
  assert.equal(b.body.cart.length, 3); assert.equal(b.body.stun, 0); assert.ok(Math.abs(b.body.x - x) < 0.01 && b.aboard);
});
test('E drops the cheapest piece, which its owner leaves alone for a moment', () => {
  const { m, a, go, put, carve, run } = setup(1);
  carve(4, 20, 30, 22); put(a, 10, 22.2); a.body.cart = [1, 3];
  go(1, { dump: true }); assert.deepEqual(a.body.cart, [3]);
  run(0.8); assert.equal(m.items[0]?.kind, 1);
  put(a, m.items[0].x, 22.2); run(1); assert.deepEqual(a.body.cart, [3, 1]);
});
test('a long fall spills some ore and hurts nobody', () => {
  const { m, a, go, run, put, carve } = setup(1);
  carve(4, 12, 20, 45); put(a, 12, 14); a.body.cart = [1, 1, 1, 1, 1, 1, 1, 1];
  go(1, { dy: 1 }, 5); run(2.5);
  assert.ok(a.body.cart.length < 8 && a.body.cart.length >= 4 && a.body.stun === 0);
  assert.equal(a.body.cart.length + m.items.length, 8);
});
test('dynamite opens rock, frees its ore, stuns whoever is near, and is one a trip', () => {
  const { m, a, b, go, run, put, carve, fill } = setup(2);
  fill(4, 18, 30, 30, M.HARD); carve(10, 20, 13, 22); put(a, 11, 22.2); put(b, 12.5, 22.2);
  m.mine.cells[21 * m.mine.W + 9] = M.HARD + 3 * 8;
  go(1, { dyn: true }); go(1, {}); go(1, { dyn: true });
  assert.equal(m.sticks.length, 1);
  put(a, 40, M.SKY - P.HH); run(G.FUSE + 0.05);
  assert.equal(m.mine.cells[24 * m.mine.W + 11], M.AIR);
  assert.ok(m.items.some(i => i.kind === 3)); assert.ok(b.body.stun > 0 && a.body.stun === 0);
  assert.equal(setup(1, { dynamite: 0 }).a.sticks, 0);
});
test('rubble seals a dirt tunnel, never lands on anyone, and can always be dug out of', () => {
  let sealed = 0;
  for (let seed = 1; seed < 40; seed++) {
    const { m, a, b, go, run, put, carve, fill } = setup(2, {}, seed);
    fill(4, 18, 34, 34); carve(6, 24, 32, 25); put(a, 18, 25.2); put(b, 21, 25.2);
    go(1, { dyn: true }); run(G.FUSE + 0.05);
    sealed += +m.mine.cells.includes(M.RUBBLE);
    for (const o of [a, b]) assert.ok(!P.hits(m.mine, o.body.x, o.body.y));
    run(1); const x = b.body.x;
    go(2, { dx: 1 }, 90); assert.ok(b.body.x > x + 3);
  }
  assert.ok(sealed > 30);
});

// ---- secrecy ----
test('nothing public depends on where anyone is or what they carry', () => {
  const { m, a, b, put } = setup(2, {}, 3);
  const one = JSON.stringify(m.view()), seen = JSON.stringify(m.viewFor(SPECTATOR));
  m.watch();
  put(b, 60, 60); b.body.cart = gold(5); b.sticks = 0; a.body.cart = [1];
  m.mine.cells[70 * m.mine.W + 20] = M.AIR; m.drop(3, 20, 70); m.sticks.push({ x: 9, y: 70, vy: 0, left: 1, by: 2 });
  assert.equal(JSON.stringify({ ...m.view(), events: [] }), JSON.stringify({ ...JSON.parse(one), events: [] }));
  assert.equal(JSON.stringify(m.viewFor(SPECTATOR)), seen);
});
test('someone else is sent only with a clear line, and then the same way to both', () => {
  const { m, a, b, put, carve, fill } = setup(2);
  fill(4, 18, 40, 30); carve(6, 20, 9, 22); carve(13, 20, 16, 22); put(a, 8, 22.2); put(b, 14, 22.2);
  assert.deepEqual([m.viewFor(1).seen, m.viewFor(2).seen], [[], []]);
  carve(9, 20, 13, 22); b.body.cart = [3];
  assert.equal(m.viewFor(1).seen[0].id, 2); assert.equal(m.viewFor(1).seen[0].load, 4); assert.equal(m.viewFor(2).seen[0].id, 1);
  carve(13, 20, 36, 22); put(b, 8 + G.SIGHT + 1, 22.2);
  assert.deepEqual(m.viewFor(1).seen, []);
});
test('riders see each other all the way up, and nobody else sees them in the shaft', () => {
  const { m, a, b, c, to, board, put } = setup(3);
  put(c, m.mine.starts[0] + 0.5, M.SKY - P.HH);
  to('boarding'); board(a, [1], -1); board(b, [2, 2], 1); to('rising');
  for (let k = 0; k < 150; k++) { m.tick(); assert.deepEqual(m.viewFor(a.id).seen.map(s => [s.id, s.load]), [[b.id, 4]]); }
  assert.ok(m.viewFor(c.id).seen.every(s => !s.ride));
});
test('unseen digging, blasts and loose ore reach nobody, and come to light only when the lamp does', () => {
  const { m, a, b, go, run, put, carve, fill } = setup(2);
  const W = m.mine.W;
  fill(4, 18, 60, 40); carve(6, 20, 9, 21); carve(20, 36, 23, 37); put(a, 8, 21.2); put(b, 22, 37.2);
  m.viewFor(1); m.viewFor(2);
  go(2, { dx: 1 }, 60); go(2, { dyn: true }); m.drop(3, 22, 36); run(2);
  const own = m.viewFor(1);
  assert.deepEqual([own.cells, own.loot, own.lit, own.events, own.seen], [[], [], [], [], []]);
  assert.ok(own.noise.some(n => n.k === 'blast'));
  for (const n of own.noise) { assert.deepEqual(Object.keys(n).sort(), ['dir', 'k', 'loud']); assert.ok(Number.isInteger(n.dir) && n.dir >= 0 && n.dir < 8 && [1, 2, 3].includes(n.loud)); }
  assert.equal(a.known[37 * W + 25], M.UNKNOWN);
  assert.ok(m.viewFor(2).cells.length > 0);
  // What they knew of it goes stale until they look again.
  put(a, 22, 37.2);
  const now = m.viewFor(1);
  assert.ok(now.cells.some(c => Math.floor(c / 64) === 37 * W + 25 && c % 64 === M.AIR));
});
test('a lamp shows veins a few cells in, and no farther', () => {
  const { m, a, put, carve, fill } = setup(1);
  fill(4, 18, 40, 40); carve(10, 24, 11, 25); put(a, 11, 25.2);
  const W = m.mine.W;
  m.mine.cells[25 * W + 14] = M.DIRT + 24; m.mine.cells[25 * W + 19] = M.DIRT + 24;
  m.viewFor(1);
  assert.equal(a.known[25 * W + 14], M.DIRT + 24); assert.equal(a.known[25 * W + 19], M.UNKNOWN);
});
test('sound: coarse, farther when heavy, farther still for the leader', () => {
  assert.equal(loudness(20, false) / loudness(0, false), 4);
  assert.ok(loudness(5, true) > loudness(5, false));
  const at = { x: 0, y: 0 };
  assert.deepEqual(heard(at, { x: 10, y: 1 }, 32, 'cart'), heard(at, { x: 9, y: -1 }, 32, 'cart'));
  assert.equal(heard(at, { x: 33, y: 0 }, 32, 'cart'), null);
});
test('a spectator, or a second tab, gets only the shaft until it is over', () => {
  const { m, b, put } = setup(2);
  put(b, 20, 40); m.watch();
  for (const id of [SPECTATOR, 99]) {
    const own = m.viewFor(id), { W, H } = m.mine, map = M.unpack(own.map!, W * H);
    assert.deepEqual([own.role, own.body, own.seen, own.loot, own.noise, own.events], ['spectator', null, [], [], [], []]);
    map.forEach((v, i) => { if (v !== M.UNKNOWN) assert.ok(M.built(m.mine, i % W, Math.floor(i / W))); });
    assert.equal(m.viewFor(id).map, undefined);
  }
});
test('terrain: a full map on joining and on coming back, small changes in between', () => {
  const { m, a, go, put, carve, fill, people } = setup(1);
  fill(4, 18, 60, 40); carve(10, 24, 11, 25); put(a, 11, 25.2);
  assert.ok(m.viewFor(1).map); assert.equal(m.viewFor(1).map, undefined);
  let cells = 0, frames = 0, most = 0;
  for (let i = 0; i < 120; i++) { go(1, { dx: 1 }, 2); const n = m.viewFor(1).cells.length; cells += n; most = Math.max(most, n); frames++; }
  assert.ok(cells / frames < 12 && most < 60, `${cells / frames} a frame, ${most} at most`);
  people[0].connected = false; m.leave(1); m.tick(); people[0].connected = true; m.join(1, 0);
  const back = m.viewFor(1);
  assert.deepEqual(M.unpack(back.map!, m.mine.cells.length), a.known); assert.deepEqual(back.cells, []);
});

test('loose ore and lit dynamite behind rock are not seen, however near', () => {
  for (const d of [3, 4, 5]) {
    const { m, a, put, carve, fill } = setup(1);
    fill(4, 18, 40, 40); carve(10, 24, 11, 25); carve(11 + d, 24, 12 + d, 25); put(a, 11, 25.2);
    m.drop(3, 12 + d, 25.2); m.sticks.push({ x: 12 + d, y: 25, vy: 0, left: 1, by: 0 });
    let own = m.viewFor(1); assert.deepEqual([own.loot, own.lit], [[], []]);
    carve(10, 24, 12 + d, 25);
    own = m.viewFor(1); assert.deepEqual([own.loot.length, own.lit.length], [1, 1]);
  }
});
test('the leader is heard from farther off', () => {
  for (const lead of [false, true]) {
    const { m, a, b, go, put, carve, fill } = setup(2);
    fill(4, 18, 60, 40); carve(6, 20, 9, 21); carve(6 + 9, 24, 40, 25); put(a, 8, 21.2); put(b, 16, 25.2);
    a.banked = lead ? 0 : 5; b.banked = lead ? 5 : 0;
    a.noise = []; go(2, { dx: 1 }, 3); put(b, 16, 25.2); b.body.vx = 5;
    for (let k = 0; k < 40; k++) { go(2, { dx: k % 2 ? 1 : -1 }); put(b, 16, 25.2); b.body.vx = 5; }
    assert.equal(a.noise.length > 0, lead, `${Math.hypot(8, 4)}`);
  }
});
test('between equal carts, the greed bonus goes to whoever boarded first', () => {
  for (const [first, then] of [['a', 'b'], ['b', 'a']] as const) {
    const s = setup(2); s.to('boarding'); s.board(s[first], [3]); s.run(0.1); s.board(s[then], [3]); s.to('unloading');
    assert.deepEqual([s[first].gain, s[then].gain], [10, 8]);
  }
});
test('stepping out of the cage and back in does not renew its safety until six seconds later', () => {
  const { m, a, put, to, board, run } = setup(1);
  const out = () => put(a, m.mine.cx + 7, m.stop - P.HH);
  to('boarding'); board(a); run(0.05); assert.ok(a.body.safe > 1.9);
  run(2.5); out(); run(0.1); board(a); run(0.05); assert.ok(a.aboard); assert.equal(a.body.safe, 0);
  out(); run(4); board(a); run(0.05); assert.ok(a.body.safe > 1.9);
});

// ---- prediction ----
const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v));
test('replaying what the server has not seen yet gives exactly what it will say, under lag and jitter', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const { m, a, put } = setup(1, {}, seed), me = new Predictor();
    let r = seed * 99991;
    const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    put(a, 20, M.SKY - P.HH);
    const up: { at: number; i: G.Input }[] = [], down: { at: number; v: G.View; o: G.Own }[] = [], guess = new Map<number, P.Body>();
    let k = { ...P.IDLE }, t = 0, upAt = 0, downAt = 0, checked = 0, dug = 0;
    for (; t < 60 * 30; t++) {
      if (t % 11 === 0) k = { dx: Math.floor(rnd() * 3) - 1, dy: rnd() < 0.6 ? Math.floor(rnd() * 3) - 1 : 1, ram: rnd() < 0.1, dump: rnd() < 0.05 };
      while (down[0] && down[0].at <= t) {
        const { v, o } = down.shift()!;
        me.snap(v, o);
        const g = guess.get(o.ack);
        if (g) { checked++; assert.deepEqual(o.body, g, `seed ${seed} input ${o.ack}`); }
      }
      const { input, hits } = me.tick(k);
      dug += hits.length;
      if (input) { upAt = Math.max(upAt, t + 4 + Math.floor(rnd() * 5)); up.push({ at: upAt, i: wire(input) }); guess.set(input.seq, wire(me.body!)); }
      while (up[0] && up[0].at <= t) m.input(1, up.shift()!.i);
      m.items = []; // loose ore is the server's alone
      m.tick();
      if (t % 2 === 0) { downAt = Math.max(downAt, t + 4 + Math.floor(rnd() * 4)); down.push({ at: downAt, v: wire(m.view()), o: wire(m.viewFor(1)) }); }
    }
    assert.ok(checked > 600 && dug > 20, `${checked} checked, ${dug} dug`);
  }
});
test('a wrong guess about the terrain is put right', () => {
  const { m, a, put, fill, carve } = setup(1), me = new Predictor();
  fill(4, 18, 60, 40); carve(10, 24, 11, 25); put(a, 11, 25.2);
  me.snap(wire(m.view()), wire(m.viewFor(1)));
  for (let i = 0; i < 40; i++) me.tick({ ...P.IDLE, dx: 1 }); // digs, but nothing ever arrives
  assert.ok(me.body!.x > 12);
  m.mine.cells[25 * m.mine.W + 13] = M.HARD; m.version++;
  me.snap(wire(m.view()), wire({ ...m.viewFor(1), ack: 40 }));
  assert.equal(me.body!.x, a.body.x);
  assert.equal(me.ground.cells[25 * m.mine.W + 13], M.HARD); assert.equal(me.ground.cells[25 * m.mine.W + 12], M.DIRT);
});
test('nobody outruns the clock by sending more, and silence lets go', () => {
  const box = new Inbox();
  let used = 0, seq = 0;
  for (let t = 0; t < 600; t++) { for (let k = 0; k < 3; k++) box.push({ ...P.IDLE, dyn: false, seq: ++seq }); used += box.next().length; }
  assert.ok(used <= 601);
  const quiet = new Inbox(); quiet.push({ ...P.IDLE, dx: 1, dyn: false, seq: 1 }); quiet.next();
  let steps = 0; for (let t = 0; t < 60; t++) for (const k of quiet.next()) { steps++; assert.equal(k.dx, 0); }
  assert.ok(steps >= 35 && steps <= 60);
  // A word now and then must not hold the clock back.
  const coy = new Inbox(); let ran = 0;
  for (let t = 0; t < 600; t++) { if (t % 15 === 0) coy.push({ ...P.IDLE, dyn: false, seq: t + 1 }); ran += coy.next().length; }
  assert.ok(ran >= 575 && ran <= 600, `${ran}`);
});

// ---- robustness ----
test('garbage input does nothing', () => {
  const { m, a } = setup(2), at = JSON.stringify(a.body);
  for (const junk of [null, undefined, 1, 'x', [], {}, { seq: NaN, dx: 1 }, { seq: 1.5 }, { seq: -3 }, { seq: '1' }, { seq: 1, dx: Infinity, dy: 'up', ram: 1, dump: {}, dyn: [] }, { seq: 2, dx: 5, dy: '1', ram: 'yes' }, JSON.parse('{"seq":3,"__proto__":{"ram":true},"constructor":1}')]) deliver(lastCageUp, m, 1, junk);
  deliver(lastCageUp, m, 42, { seq: 1, dx: 1 });
  for (let i = 0; i < 30; i++) m.tick();
  assert.equal(a.inbox.ack, 3); // the last of them that was an input at all
  const now = JSON.parse(at); assert.ok(Math.abs(a.body.x - now.x) < 1e-9 && a.body.ram === 0);
  deliver(lastCageUp, m, 1, { seq: Number.MAX_SAFE_INTEGER, dx: 1 }); deliver(lastCageUp, m, 1, { seq: 5, dx: 1 }); m.tick();
  assert.equal(a.inbox.ack, Number.MAX_SAFE_INTEGER);
  for (let i = 0; i < 60; i++) m.tick();
  assert.equal(a.inbox.ack, Number.MAX_SAFE_INTEGER);
  for (const o of m.miners) for (const v of [o.body.x, o.body.y, o.body.vx, o.body.vy]) assert.ok(Number.isFinite(v));
});
test('people come and go at any moment: bots cover, latecomers take over, loads are left behind', () => {
  const { m, people, b, run, to, board } = setup(3, { fill: 4 });
  assert.equal(m.miners.filter(o => o.id < 0).length, 1);
  people[1].connected = false; m.leave(2); run(3);
  assert.ok(b.brain); people[1].connected = true; m.join(2, 1); assert.ok(!b.brain && m.viewFor(2).map);
  const late = { id: 9, name: 'late', color: 5, connected: true };
  people.push(late); m.join(9, 5);
  assert.equal(m.miners.length, 4); assert.equal(m.miners.filter(o => o.id < 0).length, 0); assert.ok(m.viewFor(9).map && m.viewFor(9).body);
  assert.equal(new Set(m.miners.map(o => o.color)).size, 4);
  to('boarding'); board(m.find(3)!, [3]); board(m.find(1)!, [2]); to('rising');
  people.splice(2, 1); m.remove(3); to('unloading'); assert.ok(m.find(1)!.banked > 0);
  for (const id of [1, 2, 9]) m.remove(id);
  while (!m.result && m.time < 700) m.tick();
  assert.ok(m.result);
});
test('whoever leaves for good: a bot takes the seat and the bank, or the match shrinks', () => {
  const { m, people, b, run } = setup(2, { fill: 2 });
  b.banked = 30; b.body.cart = [3]; m.drop(1, 5, 5, 0, 0, 2, 9, 2); m.cage.cut = [2];
  people.splice(1, 1); m.remove(2); run(0.1);
  assert.equal(m.miners.length, 2); assert.ok(b.id < 0 && b.brain && b.banked === 30 && b.body.cart.length === 1);
  assert.deepEqual([m.items[0]?.by ?? b.id, m.cage.cut], [b.id, [b.id]]); assert.ok(m.view().players.every(p => p.id !== 2));
  const s = setup(3); s.people.pop(); s.m.remove(3); assert.equal(s.m.miners.length, 2);
});
test('a rider removed on the way up leaves their ore at the stop, not in the shaft', () => {
  const { m, a, b, people, to, board, run } = setup(2);
  to('boarding'); board(a, [3, 3]); board(b, [1]); to('rising'); run(2);
  people.splice(0, 1); m.remove(1); run(2);
  assert.equal(m.items.length, 2);
  for (const i of m.items) assert.ok(M.matOf(m.mine.cells[Math.floor(i.y) * m.mine.W + Math.floor(i.x)]) === M.AIR && Math.abs(i.y - m.mine.stops[0]) < 2);
});
test('leaving during the results changes nothing in them', () => {
  const { m, a, b, people, to, board } = setup(2, { trips: 3 });
  to('boarding'); board(a, [3]); while (m.phase.is('play')) m.tick();
  a.banked = 99; people.splice(0, 1); m.remove(1);
  while (!m.result) m.tick();
  assert.equal(m.result, 'p0 wins!');
  assert.deepEqual(m.view().report!.map(r => [r.id, r.name, r.color]), [[1, 'p0', 0], [2, 'p1', 1]]);
  assert.equal(m.view().players.find(p => p.id === 1)?.name, 'p0'); assert.ok(b.banked < 99);
});
test('a latecomer who takes over a bot never leaves two in the same color', () => {
  for (let seed = 0; seed < 20; seed++) for (const color of [1, 4, 7]) {
    const { m, people } = setup(1, { fill: 8 }, seed);
    m.miners.forEach((o, i) => { o.banked = (i * 5 + seed) % 7; });
    people.push({ id: 9, name: 'late', color, connected: true }); m.join(9, color);
    assert.equal(new Set(m.miners.map(o => o.color)).size, 8); assert.equal(m.find(9)!.color, color);
  }
});
test('a browser that goes quiet is driven by a bot after two seconds, until its next word', () => {
  const { m, a, go, run } = setup(1); m.viewFor(1);
  for (let i = 0; i < 100; i++) m.tick(); assert.ok(!a.brain);
  for (let i = 0; i < 600; i++) { m.tick(); if (i % 2) assert.equal(m.viewFor(1).map, undefined); }
  assert.ok(a.brain && a.body.y > M.SKY);
  go(1, { dx: 1 }); assert.ok(!a.brain); assert.ok(a.control.dx === 1);
  run(1); assert.ok(!a.brain);
});
test('whoever rams ore out of someone has to wait to pick it up, and nobody else does', () => {
  const { m, a, b, go, put, carve } = setup(2);
  carve(4, 20, 30, 22); put(a, 10, 22.2); put(b, 12, 22.2); b.body.cart = [1, 1, 1, 1];
  go(1, { dx: 1, ram: true }, 8); assert.equal(m.items.length, 1);
  const i = m.items[0], lie = () => Object.assign(i, { x: 20, y: 22.8, vx: 0, vy: 0, rest: true });
  assert.ok(a.body.cool > 3);
  lie(); put(a, 20, 22.2); put(b, 6, 22.2); go(1, {}, 60); lie(); assert.equal(m.items.length, 1);
  assert.ok(m.viewFor(1).loot[0][4] > 0.1);
  put(a, 26, 22.2); put(b, 20, 22.2); go(1, {}, 3); assert.equal(m.items.length, 0);
});
test('uncovering the motherlode loses no ore', () => {
  const { m, to } = setup(2, { trips: 3 });
  for (let t = 0; t < 2; t++) { to('boarding'); to('rising'); if (!t) to('parked'); }
  const [x, y] = m.mine.chips[0], i = y * m.mine.W + x;
  m.mine.cells[i] = M.DIRT + 24; const had = m.mine.cells.reduce((s, v) => s + +(v >= 8), 0);
  to('unloading');
  const now = m.mine.cells.reduce((s, v) => s + +(v >= 8), 0);
  assert.ok(m.last && m.mine.cells[i] === M.AIR);
  assert.equal(m.items.filter(o => o.kind !== G.MOTHER).length, had - now);
});
test('a real match owes nothing to Math.random or to anything public', () => {
  const was = Math.random; Math.random = () => 0.5;
  try {
    const make = () => { const music = new Music(() => 0), m = new CageMatch({ players: () => [], settings: { ...G.defaults(), fill: 4 }, music }); while (m.phase.is('intro')) m.tick(); return { cells: m.mine.cells, song: music.cues.at(-1)!.seed }; };
    const a = make(), b = make();
    assert.notDeepEqual(a.cells, b.cells); assert.notEqual(a.song, b.song);
  } finally { Math.random = was; }
});
test('dynamite at the cage stuns once, and nobody can be kept out with it', () => {
  const { m, a, b, c, put, to } = setup(3, { dynamite: 2 });
  to('boarding'); put(c, m.mine.cx + 8, m.stop - P.HH); c.body.x = m.mine.cx + 8;
  let stunned = 0, inside = -1, at = 0;
  for (const o of [a, b]) { put(o, m.mine.cx + 6, m.stop - P.HH); o.sticks = 2; }
  // Four sticks, two thirds of a second apart, the first going off as the third miner arrives.
  for (let k = 0; k < 500; k++) {
    for (const o of [a, b]) m.input(o.id, { ...P.IDLE, dyn: k % 40 < 2 && (k % 80 < 40) === (o === a), seq: 1e6 + k });
    if (k === 96) { put(c, m.mine.cx + 9, m.stop - P.HH); at = m.time; }
    m.input(3, { ...P.IDLE, dyn: false, dx: k > 96 ? Math.sign(m.mine.cx + 0.5 - c.body.x) * +(Math.abs(c.body.x - m.mine.cx - 0.5) > 1) : 0, seq: 1e6 + k }); m.tick();
    stunned += c.body.stun > 0 ? TICK : 0; if (c.aboard && inside < 0) inside = m.time - at;
  }
  assert.ok(stunned > 0.5 && stunned < 1.2, `stunned ${stunned}`); assert.ok(c.aboard && inside < 3, `in after ${inside}`);
});
test('a latecomer with no bot to replace starts at the surface', () => {
  const { m, people, run } = setup(1);
  people.push({ id: 7, name: 'late', color: 4, connected: true }); m.join(7, 4); run(0.5);
  assert.ok(m.find(7)!.body.y < M.SKY);
});
test('through a real room, alone, to a result', () => {
  const room = new Room('TST', [lastCageUp]), got: any[] = [], p = room.join('Ann', 't', s => got.push(JSON.parse(s))) as Player;
  room.pick(p, 'last-cage-up'); room.start(p);
  for (let i = 0; i < 60 * 6; i++) room.tick();
  const views = got.filter(v => v.t === 'view');
  assert.ok(views[0].own.map && views.at(-1).view.players.length === 4);
  const size = views.slice(-60).reduce((s, v) => s + JSON.stringify(v).length, 0) / 60;
  assert.ok(size < 4000, `${size} bytes a view`);
});
test('whole bot matches end with ore banked, and nobody stuck or lost', () => {
  for (const [n, seed] of [[2, 1], [4, 2], [8, 3]]) {
    const m = new CageMatch({ players: () => [], settings: { ...G.defaults(), fill: n, ...(n === 8 ? { trips: 3, time: 45 } : {}) }, music: new Music(() => 0) }, seed * 77);
    while (!m.result && m.time < 420) m.tick();
    assert.ok(m.result && m.time < 320, `${n}: ${m.time}`);
    assert.ok(m.miners.filter(o => o.banked > 0).length >= n - 1);
    for (const o of m.miners) assert.ok(!P.hits(m.mine, o.body.x, o.body.y));
  }
});

test('bots never share a name, however many people take over from them and leave', () => {
  const { m, people } = setup(1, { fill: 4 });
  for (let i = 0, id = 1; i < 30; i++) {
    people.push({ id: ++id, name: 'late', color: 5, connected: true }); m.join(id, 5);
    people.pop(); m.remove(id);
    const bots = m.view().players.filter(p => p.id < 0).map(p => p.name);
    assert.equal(bots.length, 3); assert.equal(new Set(bots).size, 3, bots.join());
  }
});
