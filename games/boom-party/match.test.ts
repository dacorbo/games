import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { BoomMatch } from './match.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';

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

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const room = new BoomMatch({ players: () => people, settings: { ...G.defaults(), ...change }, music: new Music() }), ps = [...room.players];
  while (room.phase !== 'play') room.tick();
  let seq = 0;
  const go = (p: { id: number }, dx: number, dy: number, a: boolean, ticks = 1) => {
    for (let i = 0; i < ticks; i++) { room.input(p.id, { seq: ++seq, dx, dy, a }); room.tick(); }
  };
  return { room, ps, go };
}
const run = (room: BoomMatch, s: number) => { for (let i = 0; i < s * 60; i++) room.tick(); };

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

test('last tank wins and the game ends', () => {
  const { room, ps, go } = setup(2);
  go(ps[0], 0, 0, true);
  run(room, G.defaults().fuse + 1.5);
  assert.equal(room.phase, 'over');
  assert.equal(room.winner, ps[1].id);
  run(room, 4.1);
  assert.equal(room.result, 'p1 wins!');
});

test('flooding inputs cannot make a tank faster than real time', () => {
  const { room, ps } = setup(2);
  let seq = 0;
  const p = ps[0];
  for (let t = 0; t < 120; t++) { for (let k = 0; k < 10; k++) room.input(p.id, { seq: ++seq, dx: 0, dy: 0, a: false }); room.tick(); }
  assert.ok(p.ack <= seq);
  let applied = 0;
  (room as any).apply = () => applied++;
  for (let t = 0; t < 120; t++) { for (let k = 0; k < 10; k++) room.input(p.id, { seq: ++seq, dx: 0, dy: 0, a: false }); room.tick(); }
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
        for (const o of spawns) assert.equal(pocket.has(o), !boxes || o === s);
      }
      if (!boxes) assert.ok(!map.includes(G.BOX));
    }
});

test('with ghosts off, the dead sit out the rest of the game', () => {
  const { room, ps } = setup(3, { lobs: 0, fuse: 2, time: 60 });
  assert.equal(room.left, 60);
  room.input(ps[0].id, { seq: 1, dx: 0, dy: 0, a: true });
  run(room, 2.1);
  assert.equal(ps[0].life, 'dying');
  run(room, 2);
  assert.equal(ps[0].life, 'spectator');
  assert.equal(room.phase, 'play');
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
  assert.equal(room.result, 'Draw!');
});

test('a blast reaches tanks further away but only breaks the bricks near the bomb', () => {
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
  for (const c of [0, 1, 2]) assert.equal(room.map[W + c], G.FLOOR);
  for (const c of [3, 4, 5]) assert.equal(room.map[W + c], G.BOX);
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
    const { room, ps } = setup(1, { size: 3, time: 60, speed, gas: 1 });
    const p = ps[0];
    const dist = room.grid.gasDistances(room.map, room.gas!.center);
    let seq = 1e6, worst = 0;
    while (room.gas!.radius > 1) {
      // Keep to the inner neighbor, waiting until it opens up.
      const c = room.grid.cellOf(p.x, p.y), n = room.grid.neighbors(c).find(n => dist[n] < dist[c] && room.map[n] === G.FLOOR);
      const at = room.grid.center(n ?? c), near = (v: number) => (Math.abs(v) < 0.04 ? 0 : Math.sign(v));
      const dx = near(at.x - p.x), dy = near(at.y - p.y);
      const sideways = n !== undefined && Math.abs(n - c) === 1 ? dy : dx; // line up first
      room.input(p.id, n !== undefined && Math.abs(n - c) === 1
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

  const { room: off, ps: [p] } = setup(1, { gas: 0 });
  off.left = 10;
  run(off, 9);
  assert.equal(p.life, 'alive');
});

test('a reconnecting player is sent the map again and their inputs restart; a late one waits', () => {
  const { room, ps, go } = setup(2);
  go(ps[0], 0, 0, false, 5);
  room.view();
  assert.equal(room.view().map, undefined);
  room.leave(1); room.join(1, 0);
  assert.deepEqual(room.viewFor(1), { ack: 0 });
  assert.ok(room.view().map);
  assert.equal(ps[0].life, 'alive');
  room.join(9, 2);
  assert.equal(room.players.at(-1)!.life, 'spectator');
  room.remove(1);
  assert.deepEqual(room.players.map(p => p.id), [2, 9]);
});

test('junk from a browser is ignored', () => {
  const { room, ps } = setup(2);
  for (const junk of [null, undefined, 'x', 5, [], {}, { seq: 'a' }, { seq: 1.5 }]) room.input(1, junk);
  room.input(99, { seq: 1, dx: 1, dy: 0, a: true });
  assert.equal(ps[0].queue.length, 0);
  room.input(1, { seq: 1, dx: 50, dy: '1', a: 1, f: 1, aim: NaN });
  assert.deepEqual(ps[0].queue, [{ seq: 1, dx: 0, dy: 0, a: false, f: false, aim: null }]);
});

/** Everything open, with the tanks parked along the top row and no gas. */
function range(n: number) {
  const s = setup(n, { gas: 0 });
  s.room.map.fill(G.FLOOR);
  s.ps.forEach((p, i) => Object.assign(p, s.room.grid.center(i * 4)));
  let seq = 1e6;
  const shoot = (p: { id: number }, aim: number | null) => { s.room.input(p.id, { seq: ++seq, dx: 0, dy: 0, a: false, f: true, aim }); s.room.tick(); };
  return { ...s, shoot };
}

test('a shot goes where the turret aims, kills the tank it hits, and needs reloading', () => {
  const { room, ps, shoot } = range(3);
  shoot(ps[0], 0);
  shoot(ps[0], 0);
  assert.equal(room.shots.length, 1);
  run(room, 0.6);
  assert.deepEqual(ps.map(p => p.life), ['alive', 'dying', 'alive']);
  assert.equal(room.shots.length, 0);
  run(room, G.SHOT_RELOAD);
  shoot(ps[0], Math.PI / 2);
  assert.equal(room.shots.length, 1);
});

test('a shot that bounces back hits its own tank, but never at point-blank range', () => {
  const { room, ps, shoot } = range(3);
  room.map[1] = G.BOX;
  shoot(ps[0], 0);
  run(room, 0.6);
  assert.equal(ps[0].life, 'alive'); // it never got a square away from its tank
  assert.equal(room.map[1], G.BOX);
  const far = range(3);
  far.shoot(far.ps[0], Math.PI / 2);
  run(far.room, 4);
  assert.notEqual(far.ps[0].life, 'alive');
});

test('shots run out of bounces and never leave a sealed start', () => {
  for (let k = 0; k < 40; k++) {
    const { room, ps } = setup(2, { gas: 0 });
    const pocket = room.grid.flood(room.grid.cellOf(ps[0].x, ps[0].y), c => room.map[c] === G.FLOOR);
    room.input(1, { seq: 1, dx: 0, dy: 0, a: false, f: true, aim: Math.random() * 7 });
    let ticks = 0;
    for (; ticks === 0 || room.shots.length; ticks++) {
      room.tick();
      for (const s of room.shots) assert.ok(pocket.has(room.grid.cellOf(s.x, s.y)));
      assert.ok(ticks < 1200);
    }
    assert.equal(ps[1].life, 'alive');
  }
});

test('a bomb sets off every bomb in its blast, and those set off theirs, all at once', () => {
  for (const cols of [[0, 2, 4, 7], [7, 4, 2, 0]]) {
    const { room, ps } = range(2);
    const { W } = room.grid, row = 8 * W;
    for (const x of cols) (room as any).place(row + x, ps[0].id, 0, false);
    room.bombs.find(b => b.cell === row)!.fuse = 0.01;
    room.tick();
    assert.deepEqual(room.bombs.map(b => b.cell), [row + 7]); // three squares past the last blast
  }
});

test('a shot sets off the bomb it hits right away and is used up', () => {
  for (const ghost of [false, true]) {
    const { room, ps, shoot } = range(2);
    (room as any).place(6 * room.grid.W, ps[1].id, 1, ghost);
    shoot(ps[0], Math.PI / 2);
    for (let i = 0; i < 60 && room.shots.length; i++) room.tick();
    assert.equal(room.bombs.length, 0);
    assert.equal(room.flames.length, 1);
    assert.deepEqual(ps.map(p => p.life), ['alive', 'alive']);
  }
});

test('a tank on top of a bomb can shoot away from it, and shots beside a bomb pass it', () => {
  const { room, ps, shoot } = range(2);
  const { W } = room.grid;
  (room as any).place(0, ps[0].id, 0, false);
  (room as any).place(4 * W + 1, ps[0].id, 0, false);
  shoot(ps[0], Math.PI / 2);
  run(room, 0.5);
  assert.equal(room.bombs.length, 2);
  assert.equal(room.shots.length, 1);
});

test('a wall between two bombs stops the chain', () => {
  const { room, ps } = range(2);
  const { W } = room.grid, row = 8 * W;
  room.map[row + 1] = G.BOX;
  for (const x of [0, 2]) (room as any).place(row + x, ps[0].id, 0, false);
  room.bombs[0].fuse = 0.01;
  room.tick();
  assert.deepEqual(room.bombs.map(b => b.cell), [row + 2]);
});

test('with bombs off, a match is only shooting, whatever the other settings say', () => {
  const { room, ps, go } = setup(3, { bombs: 0, turrets: 0, boxes: 0.55, gas: 0 });
  assert.ok(!room.map.includes(G.BOX));
  go(ps[0], 0, 0, true);
  assert.equal(room.bombs.length, 0);
  room.input(ps[0].id, { seq: 1e6, dx: 0, dy: 0, a: false, f: true, aim: 0 });
  room.tick();
  assert.equal(room.shots.length, 1);
  (room as any).kill(ps[0], 0);
  room.shots = [];
  run(room, 2);
  assert.equal(ps[0].life, 'spectator');
});

test('with turrets off, nobody can shoot', () => {
  const { room, ps, shoot } = range(2);
  room.settings.turrets = 0;
  shoot(ps[0], 0);
  assert.equal(room.shots.length, 0);
});

test('with lives to spare, a tank comes back shielded somewhere safe, and only its last death is final', () => {
  for (let k = 0; k < 20; k++) {
    const { room, ps } = setup(3, { lives: 2 }), p = ps[0];
    (room as any).kill(p, ps[1].id);
    run(room, 1.4);
    assert.equal(p.life, 'dying');
    run(room, 0.2);
    assert.equal(p.life, 'alive');
    assert.equal(p.lives, 1);
    assert.ok(p.shield > 0);
    const c = room.grid.cellOf(p.x, p.y);
    assert.equal(room.map[c], G.FLOOR);
    assert.ok(Math.max(...room.grid.flood(c, n => room.map[n] === G.FLOOR).values()) > room.settings.blast);
    (room as any).kill(p, 0);
    run(room, 2);
    assert.equal(p.life, 'ghost');
    assert.equal(room.phase, 'play');
  }
});

test('a tank about to come back keeps the match going, and can still win it', () => {
  const { room, ps } = setup(2, { lives: 2 });
  (room as any).kill(ps[0], 0);
  (room as any).kill(ps[1], 0);
  run(room, 3);
  assert.equal(room.phase, 'play');
  (room as any).kill(ps[0], 0);
  (room as any).kill(ps[1], 0);
  run(room, 1.1);
  assert.equal(room.phase, 'over');
  assert.equal(room.winner, 0);

  const next = setup(2, { lives: 2 });
  next.ps[0].lives = 1;
  (next.room as any).kill(next.ps[0], 0);
  (next.room as any).kill(next.ps[1], 0);
  run(next.room, 1.1);
  assert.equal(next.room.winner, next.ps[1].id);
});

test('kills count for whoever made them, but not your own death or the gas', () => {
  const { room, ps, shoot } = range(4);
  shoot(ps[0], 0);
  run(room, 0.6);
  (room as any).kill(ps[2], ps[2].id);
  (room as any).kill(ps[3], 0);
  assert.deepEqual(room.view().players.map(p => p.kills), [1, 0, 0, 0]);
});

test('a shield stops blasts and shots until its tank shoots', () => {
  const { room, ps, shoot } = range(3);
  ps[1].shield = 2;
  shoot(ps[0], 0);
  (room as any).place(room.grid.cellOf(ps[1].x, ps[1].y), ps[2].id, 2, false);
  room.bombs[0].fuse = 0.01;
  run(room, 0.6);
  assert.equal(ps[1].life, 'alive');
  shoot(ps[1], Math.PI / 2);
  assert.equal(ps[1].shield, 0);
});

test('when time runs out with several lives each, most lives wins, then most kills', () => {
  for (const [lives, kills, winner] of [[[3, 2], [0, 5], 1], [[2, 2], [0, 1], 2], [[2, 2], [1, 1], 0]] as const) {
    const { room, ps } = setup(2, { lives: 3 });
    ps.forEach((p, i) => Object.assign(p, { lives: lives[i], kills: kills[i] }));
    room.left = 0.01;
    run(room, 0.1);
    assert.equal(room.phase, 'over');
    assert.equal(room.winner, winner);
  }
});

test('with friendly fire off, your own bombs and shots pass you by but still get everyone else', () => {
  const { room, ps, shoot, go } = range(3);
  room.settings.friendly = 0;
  Object.assign(ps[1], room.grid.center(1));
  go({ id: 1 }, 0, 0, true);
  run(room, G.defaults().fuse + 0.1);
  assert.deepEqual(ps.map(p => p.life), ['alive', 'dying', 'alive']);
  const s = range(3);
  s.room.settings.friendly = 0;
  s.shoot(s.ps[0], Math.PI / 2);
  run(s.room, 4);
  assert.equal(s.ps[0].life, 'alive');
  shoot(ps[0], 0);
  run(room, 1.2);
  assert.equal(ps[2].life, 'dying');
});

/** An open 12 by 9 floor with a steel column at x = 8. */
function yard() {
  const grid = G.makeGrid(12, 9), map: number[] = Array(12 * 9).fill(G.FLOOR);
  for (let y = 0; y < 9; y++) map[y * 12 + 8] = G.FIXED;
  return { grid, map };
}

test('a shot turns at the face of the wall, whatever its start, and comes back the rest of the way', () => {
  const { grid, map } = yard(), turn = 8 - G.SHOT_RADIUS;
  for (let k = 0; k < 50; k++) {
    const x0 = 5 + Math.random(), s = { x: x0, y: 4.5, vx: G.SHOT_SPEED, vy: 0, bounces: 4 };
    let hits = 0;
    for (let i = 1; i <= 30; i++) {
      hits += grid.moveShot(s, 1 / 60, map);
      assert.ok(Math.abs(s.x - (turn - Math.abs(x0 + G.SHOT_SPEED * i / 60 - turn))) < 1e-9);
    }
    assert.equal(hits, 1);
    assert.equal(s.bounces, 3);
    assert.ok(s.vx < 0);
  }
});

test('a tank driving into a wall stops flush against it, and slides along it at full speed', () => {
  const { grid, map } = yard(), speed = 7.5;
  const b = { x: 5.3, y: 4.5, angle: 0, go: 1 };
  for (let i = 0; i < 60; i++) grid.moveTank(b, 1, 0, 1, map, [], speed);
  assert.ok(Math.abs(b.x + G.HALF - 8) < 1e-6, String(b.x));
  assert.ok(!map.some((v, c) => v !== G.FLOOR && grid.overlaps(b, c)));
  const y = b.y;
  grid.moveTank(b, 1, 1, 1, map, [], speed);
  assert.ok(Math.abs(b.y - y - speed / 60) < 1e-9);
  const free = { x: 3.5, y: 3.5, angle: 0, go: 1 };
  grid.moveTank(free, 1, 1, 1, map, [], speed);
  assert.ok(Math.abs(Math.hypot(free.x - 3.5, free.y - 3.5) - speed / 60) < 1e-9);
});

test('driving at a gap slightly off line still eases the tank into it', () => {
  const { grid, map } = yard();
  map[4 * 12 + 8] = G.FLOOR; // one gap in the column
  const b = { x: 7, y: 4.3, angle: 0, go: 1 };
  for (let i = 0; i < 60; i++) grid.moveTank(b, 1, 0, 1, map, [], 7.5);
  assert.ok(b.x > 9, String(b.x));
});

test('a shot starts at the end of the barrel, but never on the far side of a wall the barrel pokes into', () => {
  const { grid, map } = yard();
  const s = grid.fire({ x: 3.5, y: 4.5 }, 0.3, map);
  assert.ok(Math.abs(Math.hypot(s.x - 3.5, s.y - 4.5) - G.BARREL) < 1e-9);
  const flush = { x: 8 - G.HALF - 1e-9, y: 4.5 };
  for (const aim of [0, 0.5, -0.5]) {
    const t = grid.fire(flush, aim, map);
    assert.ok(t.x < 8 - G.SHOT_RADIUS + 1e-9 && t.vx < 0 && t.bounces === G.SHOT_BOUNCES - 1);
  }
  // On the server too, and it comes straight back through the tank that shot it without harm.
  const { room, ps, shoot } = range(2);
  room.map[2] = G.BOX;
  Object.assign(ps[0], { x: 2 - G.HALF - 1e-9 });
  shoot(ps[0], 0);
  for (let i = 0; i < 8; i++) { for (const q of room.shots) assert.ok(q.x < 2); room.tick(); }
  assert.ok(room.shots[0].x < ps[0].x - G.TANK_RADIUS);
  assert.equal(ps[0].life, 'alive');
});

test('shots hit the round tank that is drawn, not the square around it', () => {
  for (const [dx, dy, dead] of [[0.42, 0.42, false], [0.47, 0, true], [0.34, 0.34, true], [0, -0.5, false]] as const) {
    const { room, ps } = range(2), p = ps[1];
    room.shots.push({ id: 99, color: 0, x: p.x + dx, y: p.y + dy, vx: 0, vy: 0, bounces: 1, owner: ps[0].id, armed: true });
    room.tick();
    assert.equal(p.life, dead ? 'dying' : 'alive', `${dx},${dy}`);
  }
});

test('a tank builds up to full speed, rolls to a stop, keeps its speed through a turn and loses it when it reverses', () => {
  const { grid, map } = yard(), speed = 6, full = speed / 60;
  const b = { x: 2.5, y: 4.5, angle: 0, go: 0 };
  const step = (dx: number, dy: number) => { const was = { ...b }; grid.moveTank(b, dx, dy, 1, map, [], speed); return Math.hypot(b.x - was.x, b.y - was.y); };
  const first = step(1, 0);
  assert.ok(first > 0 && first < full / 2, String(first));
  let ticks = 1;
  while (b.go < 1) { step(1, 0); ticks++; }
  assert.ok(Math.abs(ticks / 60 - G.SPEED_UP) < 1 / 60 + 1e-9, String(ticks));
  assert.ok(Math.abs(step(1, 0) - full) < 1e-9);
  assert.ok(Math.abs(step(0, 1) - full) < 1e-9); // a turn
  assert.equal(b.angle, Math.PI / 2);
  const rolled = step(0, 0);
  assert.ok(rolled > 0 && rolled < full, String(rolled));
  let rolls = 1;
  while (step(0, 0) > 0) rolls++;
  assert.ok(rolls / 60 <= G.SLOW_DOWN + 1e-9, String(rolls));
  assert.equal(b.go, 0);
  while (b.go < 1) step(0, 1);
  assert.ok(step(0, -1) < full / 2); // back the way it came
});
