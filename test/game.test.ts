import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../shared/game.ts';
import { Room, type Player } from '../server/room.ts';

test('random maps: starts are sealed, escapable, and diggable to each other', () => {
  for (let n = 1; n <= 8; n++) for (let k = 0; k < 60; k++) {
    const { grid, map, spawns } = G.generate(n);
    assert.equal(new Set(spawns).size, n);
    assert.ok(map.filter(v => v === G.BOX).length > 2 * map.filter(v => v === G.FIXED).length);
    const all = grid.flood(spawns[0], c => map[c] !== G.FIXED);
    for (const s of spawns) {
      const pocket = grid.flood(s, c => map[c] === G.FLOOR);
      assert.ok(Math.max(...pocket.values()) > G.defaults().blast);
      assert.ok(all.has(s));
      for (const o of spawns) assert.equal(pocket.has(o), o === s);
    }
  }
});

function setup(n: number) {
  const room = new Room('TEST'), ps: Player[] = [];
  for (let i = 0; i < n; i++) ps.push(room.join('p' + i, 't' + i, () => {}) as Player);
  room.start(ps[0]);
  while (room.phase !== 'play') room.tick();
  let seq = 0;
  const go = (p: Player, dx: number, dy: number, a: boolean, ticks = 1) => {
    for (let i = 0; i < ticks; i++) { room.input(p, { seq: ++seq, dx, dy, a }); room.tick(); }
  };
  return { room, ps, go };
}
const run = (room: Room, s: number) => { for (let i = 0; i < s * 60; i++) room.tick(); };

test('a bomb breaks boxes, spares steel, and kills its owner', () => {
  const { room, ps, go } = setup(3);
  const before = [...room.map];
  const { boxes } = room.grid.blast(room.map, room.grid.cellOf(ps[0].x, ps[0].y), G.defaults().blast);
  assert.ok(boxes.length);
  go(ps[0], 0, 0, true);
  run(room, G.defaults().fuse + 0.1);
  for (const c of boxes) assert.equal(room.map[c], G.FLOOR);
  before.forEach((v, c) => { if (v === G.FIXED) assert.equal(room.map[c], G.FIXED); });
  assert.equal(ps[0].life, 'dying');
  assert.equal(room.phase, 'play');
});

test('dead players become ghosts on the rim and can lob without breaking boxes', () => {
  const { room, ps, go } = setup(4);
  go(ps[0], 0, 0, true);
  run(room, G.defaults().fuse + 3);
  assert.equal(ps[0].life, 'ghost');
  const boxes = room.map.filter(v => v === G.BOX).length;
  go(ps[0], 0, 0, false);
  for (let i = 0; i < 400 && room.grid.lobTarget(ps[0], 0.5, room.map) < 0; i++) go(ps[0], 1, 1, false);
  go(ps[0], 0, 0, true, 30);
  go(ps[0], 0, 0, false);
  assert.equal(room.lobs.length, 1);
  assert.ok(ps[0].cooldown > 5);
  run(room, 3);
  assert.equal(room.map.filter(v => v === G.BOX).length, boxes);
});

test('last tank wins and the game ends, with a new map on rematch', () => {
  const { room, ps, go } = setup(2);
  const old = room.map;
  go(ps[0], 0, 0, true);
  run(room, G.defaults().fuse + 1.5);
  assert.equal(room.phase, 'over');
  assert.equal(room.winner, ps[1].id);
  run(room, 4.1);
  assert.equal(room.phase, 'ended');
  run(room, 10);
  assert.equal(room.phase, 'ended');
  room.start(ps[0]);
  assert.equal(room.phase, 'countdown');
  assert.notDeepEqual(room.map, old);
});

test('flooding inputs cannot make a tank faster than real time', () => {
  const { room, ps } = setup(2);
  let seq = 0;
  const p = ps[0];
  for (let t = 0; t < 120; t++) { for (let k = 0; k < 10; k++) room.input(p, { seq: ++seq, dx: 0, dy: 0, a: false }); room.tick(); }
  assert.ok(p.ack <= seq);
  let applied = 0;
  (room as any).apply = () => applied++;
  for (let t = 0; t < 120; t++) { for (let k = 0; k < 10; k++) room.input(p, { seq: ++seq, dx: 0, dy: 0, a: false }); room.tick(); }
  assert.ok(applied <= 132, String(applied));
});

test('tanks never end up inside a wall', () => {
  const { room, ps, go } = setup(2);
  room.gas = null; // this holds the clock still for longer than a tank could survive it
  for (let i = 0; i < 300; i++) {
    go(ps[0], Math.floor(Math.random() * 3) - 1, Math.floor(Math.random() * 3) - 1, false, 8);
    room.left = 99;
    room.map.forEach((v, c) => { if (v !== G.FLOOR) assert.ok(!room.grid.overlaps(ps[0], c)); });
  }
});

test('a disconnected player can return with their token; others cannot take the seat', () => {
  const { room, ps } = setup(2);
  room.leave(ps[0]);
  run(room, 1);
  assert.equal(room.host, ps[0].id);
  assert.equal(room.join('p0', 't0', () => {}), ps[0]);
  assert.equal(ps[0].life, 'alive');
  room.leave(ps[0]); run(room, 15.1);
  assert.ok(!room.players.includes(ps[0]));
  assert.equal(room.host, ps[1].id);
});

test('only the admin can start, rematch, or go back to the lobby', () => {
  const { room, ps, go } = setup(2);
  while (room.phase as string !== 'ended') {
    if (room.phase === 'play' && ps[0].life === 'alive') go(ps[0], 0, 0, room.bombs.length === 0);
    room.tick();
  }
  room.start(ps[1]); room.toLobby(ps[1]);
  assert.equal(room.phase, 'ended');
  room.start(ps[0]);
  assert.equal(room.phase, 'countdown');
});

test('every mix of map settings gives a full game a fair map', () => {
  for (const [size] of G.SETTINGS.size.options) for (const [boxes] of G.SETTINGS.boxes.options)
    for (const [steel] of G.SETTINGS.steel.options) for (const [blast] of G.SETTINGS.blast.options) {
      const { grid, map, spawns } = G.generate(8, { ...G.defaults(), size, boxes, steel, blast });
      assert.deepEqual([grid.W, grid.H], G.SIZES[size]);
      const all = grid.flood(spawns[0], c => map[c] !== G.FIXED);
      for (const s of spawns) {
        const pocket = grid.flood(s, c => map[c] === G.FLOOR);
        assert.ok(Math.max(...pocket.values()) > blast);
        assert.ok(all.has(s));
        for (const o of spawns) assert.equal(pocket.has(o), o === s);
      }
    }
});

test('only the admin changes settings, only in the lobby, and only to listed values', () => {
  const room = new Room('TEST');
  const [a, b] = ['a', 'b'].map(n => room.join(n, n, () => {}) as Player);
  room.configure(b, { size: 3 });
  assert.equal(room.settings.size, G.defaults().size);
  room.configure(a, { size: 3 });
  room.start(a);
  assert.deepEqual([room.grid.W, room.grid.H], G.SIZES[3]);
  room.configure(a, { size: 0 });
  assert.equal(room.settings.size, 3);
  assert.ok(G.allowed('size', 0));
  for (const [k, v] of [['size', 4], ['size', '0'], ['speed', 99], ['__proto__', 1], ['toString', 0], [null, 0]]) assert.ok(!G.allowed(k, v));
});

test('with ghosts off, the dead sit out the rest of the game', () => {
  const room = new Room('TEST'), ps = [0, 1, 2].map(i => room.join('p' + i, 't' + i, () => {}) as Player);
  room.configure(ps[0], { lobs: 0, fuse: 2, time: 60 });
  room.start(ps[0]);
  while (room.phase !== 'play') room.tick();
  assert.equal(room.left, 60);
  room.input(ps[0], { seq: 1, dx: 0, dy: 0, a: true });
  run(room, 2.1);
  assert.equal(ps[0].life, 'dying');
  run(room, 2);
  assert.equal(ps[0].life, 'spectator');
  assert.equal(room.phase, 'play');
});

test('only the admin can quit a game early, and the next game starts clean', () => {
  for (const when of ['countdown', 'play', 'over']) {
    const { room, ps, go } = setup(2);
    go(ps[0], 0, 0, true);
    assert.equal(room.bombs.length, 1);
    if (when === 'over') while (room.phase as string !== when) room.tick();
    if (when === 'countdown') { room.toLobby(ps[0]); room.start(ps[0]); }
    room.toLobby(ps[1]);
    assert.equal(room.phase, when);
    room.toLobby(ps[0]);
    assert.equal(room.phase, 'lobby');
    assert.equal(room.music.at(-1)!.mode, 'lobby');
    assert.deepEqual([room.bombs, room.lobs, room.flames], [[], [], []]);
    run(room, 10);
    assert.equal(room.phase, 'lobby');
    room.configure(ps[0], { size: 3 });
    assert.equal(room.settings.size, 3);
    room.start(ps[0]);
    assert.equal(room.phase, 'countdown');
    assert.deepEqual(ps.map(p => p.life), ['alive', 'alive']);
  }
});

test('a tank can drop ten bombs back to back, one per square, and no more', () => {
  const { room, ps, go } = setup(2);
  room.settings.bombs = 10;
  room.map.fill(G.FLOOR);
  for (let i = 0; i < 12; i++) {
    Object.assign(ps[0], room.grid.center(i));
    go(ps[0], 0, 0, true); go(ps[0], 0, 0, false);
    assert.equal(room.bombs.length, Math.min(i + 1, 10));
    go(ps[0], 0, 0, true); go(ps[0], 0, 0, false);
    assert.equal(room.bombs.length, Math.min(i + 1, 10));
  }
});

test('a draw ends the game too', () => {
  const { room } = setup(2);
  room.left = 0.01;
  run(room, 4.2);
  assert.equal(room.phase, 'ended');
  assert.equal(room.winner, 0);
});

test('a blast reaches tanks further away but only breaks the bricks touching the bomb', () => {
  const { room, ps, go } = setup(3);
  room.settings.blast = 3;
  const { W } = room.grid;
  room.map.fill(G.BOX);
  for (let c = 0; c < 6; c++) room.map[c] = G.FLOOR; // a corridor along the top
  Object.assign(ps[0], room.grid.center(1));
  Object.assign(ps[1], room.grid.center(4));
  Object.assign(ps[2], room.grid.center(5));
  go(ps[0], 0, 0, true);
  run(room, G.defaults().fuse + 0.1);
  assert.deepEqual(ps.map(p => p.life), ['dying', 'dying', 'alive']);
  assert.equal(room.map[W + 1], G.FLOOR);
  for (const c of [0, 2, 3, 4, 5]) assert.equal(room.map[W + c], G.BOX);
});

test('gas closes in stages, always leaves a connected safe area, and ends up everywhere', () => {
  for (let k = 0; k < 40; k++) {
    const { grid, map, spawns } = G.generate(8), center = grid.gasCenter(map), dist = grid.gasDistances(map, center);
    const max = Math.max(...dist);
    assert.ok(Number.isFinite(max));
    let prev = max;
    for (let t = 0; t <= 60; t += 0.25) {
      const { radius } = G.gasAt(center, t, 60, max);
      assert.ok(radius <= prev);
      prev = radius;
      const safe = (c: number) => map[c] !== G.FIXED && dist[c] <= radius;
      const count = map.filter((_, c) => safe(c)).length;
      if (count) assert.equal(grid.flood(center, safe).size, count);
    }
    assert.equal(prev, -1);
    assert.equal(G.gasAt(center, 0, 60, max).radius, max);
    assert.ok(spawns.every(s => dist[s] <= max));
  }
});

test('a tank always has time to outrun the gas, even in the worst case', () => {
  const speed = 3.7;
  for (let k = 0; k < 20; k++) {
    const { room, ps } = setup(1);
    const p = ps[0];
    room.toLobby(p);
    room.configure(p, { size: 3, time: 60, speed, gas: 1 });
    room.start(p);
    while (room.phase !== 'play') room.tick();
    const dist = room.grid.gasDistances(room.map, room.gas!.center);
    let seq = 1e6, worst = 0;
    while (room.gas!.radius > 1) {
      // Keep to the inner neighbor, waiting until it opens up.
      const c = room.grid.cellOf(p.x, p.y), n = room.grid.neighbors(c).find(n => dist[n] < dist[c] && room.map[n] === G.FLOOR);
      const at = room.grid.center(n ?? c), near = (v: number) => (Math.abs(v) < 0.04 ? 0 : Math.sign(v));
      const dx = near(at.x - p.x), dy = near(at.y - p.y);
      const sideways = n !== undefined && Math.abs(n - c) === 1 ? dy : dx; // line up first
      room.input(p, n !== undefined && Math.abs(n - c) === 1
        ? { seq: ++seq, dx: sideways ? 0 : dx, dy: sideways, a: false } : { seq: ++seq, dx: sideways, dy: sideways ? 0 : dy, a: false });
      room.tick();
      worst = Math.max(worst, p.gas);
    }
    assert.equal(p.life, 'alive');
    assert.ok(worst < 1, String(worst));
  }
});

test('gas kills after a few seconds, wears off outside it, and leaves the last tank the winner', () => {
  const { room, ps } = setup(2);
  room.left = 1 + G.GAS_LIMIT; // long past the last stage
  ps[0].gas = 1;
  run(room, G.GAS_LIMIT - 1 + 0.1);
  assert.deepEqual(ps.map(p => p.life), ['dying', 'alive']);
  run(room, 1.1);
  assert.equal(room.phase, 'over');
  assert.equal(room.winner, ps[1].id);

  const next = setup(2);
  next.ps[0].gas = 2;
  run(next.room, 1);
  assert.ok(Math.abs(next.ps[0].gas - 1.5) < 0.05);

  const off = new Room('TEST'), p = off.join('a', 'a', () => {}) as Player;
  off.configure(p, { gas: 0 });
  off.start(p);
  while (off.phase !== 'play') off.tick();
  off.left = 10;
  run(off, 9);
  assert.equal(p.life, 'alive');
});
