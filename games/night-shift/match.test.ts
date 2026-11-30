import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { defineMap, RADIUS } from './map.ts';
import { maps } from './maps/index.ts';
import { NightMatch, nightShift } from './match.ts';
import { robber } from './robber.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';
import { Room, type Player } from '../../shared/server/room.ts';

const OPEN = { map: 0, guard: 0 };
function setup(n: number, change: Partial<G.Settings> = {}) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true })), music = new Music();
  const night = new NightMatch({ players: () => people, settings: { ...G.defaults(), ...OPEN, ...change }, music });
  while (night.phase !== 'play') night.tick();
  const m = night.museum, g = night.guard;
  let seq = 0;
  const go = (id: number, i: Partial<G.Input>, ticks = 1) => { for (let k = 0; k < ticks; k++) { night.input(id, { ...G.NO_INPUT, seq: ++seq, ...i }); night.tick(); } };
  const tap = (id: number, i: Partial<G.Input>) => { go(id, i); go(id, {}); };
  /** Everyone far from anything that matters, with the guard facing a corner. */
  const park = () => { Object.assign(g, { x: m.W / 2, y: 1.5, aim: -Math.PI / 2 }); };
  const beside = (p: { x: number; y: number }) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => ({ x: p.x + x * 0.82, y: p.y + y * 0.82, side: { x, y } })).find(q => !m.solid(Math.floor(q.x), Math.floor(q.y)) && !m.solid(Math.floor(p.x + q.side.x), Math.floor(p.y + q.side.y)))!;
  /** Puts a thief up on an empty plinth, by way of the controls. */
  const pose = (t: NightMatch['thieves'][0]) => {
    const plinth = night.statues.findIndex((s, i) => s < 0 && night.poseOn(i) < 0), at = beside(m.plinths[plinth]);
    Object.assign(t, { x: at.x, y: at.y, poseCool: 0 }); tap(t.id, { b: true });
    assert.equal(t.plinth, plinth);
    return plinth;
  };
  const catchUp = (t: NightMatch['thieves'][0]) => { Object.assign(t, m.post, { safe: 0 }); Object.assign(g, { x: m.post.x, y: m.post.y, cool: 0, stun: 0 }); go(g.id, {}); go(g.id, { a: true }); go(g.id, {}); };
  const run = (s: number) => { for (let i = 0; i < s * 60; i++) night.tick(); };
  return { night, people, m, g, ts: night.thieves, go, tap, park, beside, pose, catchUp, run };
}
/** Puts the guard where a spot is `d` away and in plain sight, looking at it or straight away from it. */
function stand(g: NightMatch['guard'], m: NightMatch['museum'], p: { x: number; y: number }, d: number, look: boolean) {
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2, at = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
    if (m.solid(Math.floor(at.x), Math.floor(at.y)) || !m.clear(at, p)) continue;
    Object.assign(g, at, { aim: a + (look ? Math.PI : 0) });
    return;
  }
  assert.fail('nowhere to stand');
}

// ---- museums ----
for (const m of maps) test(`${m.name}: everything can be reached on foot and every case can be stolen from`, () => {
  assert.equal(m.plan.length, m.W * m.H);
  assert.ok(m.door && m.post && m.jail.length && m.exits.length >= 2 && m.plinths.length >= 12 && m.cases.length >= 10);
  const d = m.distances(m.post), by = (p: { x: number; y: number }) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => Number.isFinite(d[m.cellOf({ x: p.x + x, y: p.y + y })] ?? Infinity));
  for (const p of [...m.exits, m.door]) assert.ok(Number.isFinite(d[m.cellOf(p)]));
  for (const p of [...m.cases, ...m.plinths]) { assert.ok(by(p), JSON.stringify(p)); assert.ok(m.galleryAt(p) >= 0); }
  for (let c = 0; c < m.plan.length; c++) {
    const p = m.center(c), edge = p.x < 1 || p.y < 1 || p.x > m.W - 1 || p.y > m.H - 1;
    if (!m.solid(Math.floor(p.x), Math.floor(p.y))) assert.ok(Number.isFinite(d[c]), `sealed off at ${p.x},${p.y}`);
    if (edge) assert.ok('#X'.includes(m.plan[c]));
  }
  for (const [name, x, y, w, h] of m.galleries) assert.ok(x >= 0 && y >= 0 && x + w <= m.W && y + h <= m.H, name);
});

test('every museum: thieves can walk to each case and carry it to an exit', () => {
  maps.forEach((_, map) => {
    const { night, m, ts: [t], park, go, beside } = setup(2, { map, haul: 2 });
    for (let i = 0; i < m.cases.length; i++) {
      Object.assign(night, { delivered: 0, left: 99 }); night.jams.fill(0); park(); night.guard.aim = -Math.PI / 2;
      const at = beside(m.cases[i]);
      Object.assign(t, { x: at.x, y: at.y, jailed: false, carry: -1 });
      go(t.id, { a: true }, G.STEAL_TIME * 60 + 4);
      assert.equal(t.carry, i);
      const exit = [...m.exits].sort((a, b) => m.distances(t)[m.cellOf(a)] - m.distances(t)[m.cellOf(b)])[0];
      Object.assign(t, exit); go(t.id, {});
      assert.equal(t.carry, -1); assert.equal(night.delivered, 1);
    }
  });
});

test('nobody walks through walls, plinths or cases, at any angle', () => {
  for (const m of maps) for (let k = 0; k < 40; k++) {
    const b = { ...m.post };
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) Object.assign(b, { dx: Math.floor(Math.random() * 3) - 1, dy: Math.floor(Math.random() * 3) - 1 });
      m.walk(b, (b as any).dx, (b as any).dy, G.GUARD_SPEED / 60);
      assert.ok(!m.solid(Math.floor(b.x), Math.floor(b.y)));
      assert.ok(b.x > RADIUS - 0.01 && b.x < m.W - RADIUS + 0.01);
    }
  }
});

// ---- light ----
const TEST = defineMap({ name: 't', galleries: [['a', 1, 1, 4, 3], ['b', 6, 1, 6, 3]], tiles: `
#############
#....#......#
#....#......#
#...........#
#############` });
test('line of sight: walls block it, openings do not, and it works both ways', () => {
  const a = { x: 1.5, y: 1.5 }, b = { x: 9.5, y: 1.5 }, c = { x: 1.5, y: 3.5 }, d = { x: 9.5, y: 3.5 };
  assert.ok(!TEST.clear(a, b)); assert.ok(!TEST.clear(b, a));
  assert.ok(TEST.clear(c, d)); assert.ok(TEST.clear(d, c));
  for (let i = 0; i < 300; i++) {
    const p = () => ({ x: 1.3 + Math.random() * 10.4, y: 1.3 + Math.random() * 2.4 }), u = p(), v = p();
    if (TEST.wall(Math.floor(u.x), Math.floor(u.y)) || TEST.wall(Math.floor(v.x), Math.floor(v.y))) continue;
    assert.equal(TEST.clear(u, v), TEST.clear(v, u), JSON.stringify([u, v]));
  }
});
test('the flashlight has a width and a reach, dies while stunned, and room lights stop at the gallery', () => {
  const g = { x: 1.5, y: 3.5, aim: 0, stun: 0, lit: -1 }, half = 26, sees = (x: number, y: number, more = {}) => G.inLight(TEST, { ...g, ...more }, { x, y }, half);
  assert.ok(sees(5.5, 3.5)); assert.ok(!sees(5.5, 3.5, { aim: Math.PI }));
  assert.ok(!sees(1.5 + G.RANGE + 0.3, 3.5));
  assert.ok(!sees(5.5, 3.5, { stun: 1 })); assert.ok(sees(2.5, 3.5, { stun: 1 }));
  assert.ok(sees(2.5, 3.5, { aim: Math.PI })); // the glow goes all the way round
  assert.ok(!sees(8, 1.5)); assert.ok(sees(8, 1.5, { lit: 1 })); assert.ok(!sees(4, 1.2, { lit: 1, aim: Math.PI }));
});

// ---- posing ----
test('thieves pose only on empty plinths, can do nothing while posed, and hop back down', () => {
  const { night, m, ts: [t], go, tap, park, beside, pose } = setup(3);
  park();
  const full = night.statues.findIndex(s => s >= 0), at = beside(m.plinths[full]);
  const lone = m.plinths.every((p, i) => i === full || Math.hypot(p.x - at.x, p.y - at.y) > G.POSE_REACH);
  assert.ok(lone);
  Object.assign(t, { x: at.x, y: at.y }); tap(t.id, { b: true });
  assert.equal(t.plinth, -1);
  const plinth = pose(t), other = night.thieves[1];
  go(t.id, { dx: 1, dy: 1, a: true }, 120);
  assert.equal(t.plinth, plinth); assert.deepEqual([t.x, t.y, t.work], [m.plinths[plinth].x, m.plinths[plinth].y, 0]);
  Object.assign(other, { x: beside(m.plinths[plinth]).x, y: beside(m.plinths[plinth]).y, poseCool: 0 }); tap(other.id, { b: true });
  assert.equal(other.plinth, -1); // one to a plinth
  tap(t.id, { b: true });
  assert.equal(t.plinth, -1); assert.ok(!m.solid(Math.floor(t.x), Math.floor(t.y)));
  assert.equal(night.decoys.size, 0);
});
test('hopping down with a decoy leaves the same statue behind, until it runs out', () => {
  const { night, ts: [t], tap, pose, park, run } = setup(3, { decoys: 1 });
  park();
  const plinth = pose(t), shape = t.pose; run(0.5);
  tap(t.id, { c: true });
  assert.equal(t.plinth, -1); assert.equal(night.poseOn(plinth), shape); assert.equal(t.decoys, 0);
  const next = pose(t); run(0.5); tap(t.id, { c: true });
  assert.equal(t.plinth, -1); assert.equal(night.poseOn(next), -1);
});

// ---- stealing ----
test('stealing takes standing still and holding on, one thing at a time, and wins at the exit', () => {
  const { night, m, ts: [t], go, park, beside, run } = setup(3);
  park();
  const at = beside(m.cases[0]);
  Object.assign(t, { x: at.x, y: at.y });
  go(t.id, { a: true }, 60); go(t.id, {}); assert.equal(t.work, 0);
  go(t.id, { a: true }, 60); assert.equal(t.carry, -1);
  go(t.id, { a: true, dx: at.side.x as 1 }); assert.equal(t.work, 0);
  Object.assign(t, { x: at.x, y: at.y });
  go(t.id, { a: true }, G.STEAL_TIME * 60 + 2); assert.equal(t.carry, 0); assert.equal(night.cases[0], false);
  Object.assign(t, beside(m.cases[1])); go(t.id, { a: true }, 300); assert.equal(t.carry, 0); assert.equal(night.cases[1], true);
  night.delivered = night.target - 1;
  Object.assign(t, m.exits[0]); go(t.id, {});
  assert.equal(night.winner, 'thieves');
  assert.match(night.headline(), /^Raccoons got away with 4 treasures!$/);
  run(G.OVER + 0.1); assert.equal(night.result, night.headline());
});

test('an exit that was just used jams for everyone, then opens again', () => {
  const { night, m, ts: [a, b], go, park, run } = setup(3);
  park();
  Object.assign(a, m.exits[0], { carry: 0 }); Object.assign(b, m.exits[0], { carry: 1 });
  go(a.id, {}); assert.equal(night.delivered, 1);
  go(b.id, {}); assert.equal(night.delivered, 1); assert.ok(night.jams[0] > 0);
  run(G.JAM); go(b.id, {}); assert.equal(night.delivered, 2);
});

// ---- catching ----
test('the guard catches whoever is in front and in reach, and their loot goes back', () => {
  const { night, m, g, ts: [t], go, tap } = setup(3);
  Object.assign(g, m.post, { aim: 0 }); Object.assign(t, { x: g.x - 0.8, y: g.y, carry: 4 }); night.cases[4] = false;
  Object.assign(g, { x: 9.5 + 3, y: 11.5 }); Object.assign(t, { x: g.x - 0.8, y: g.y });
  tap(g.id, { a: true, aim: 0 }); assert.equal(t.jailed, false); // behind them
  for (let i = 0; i < 60; i++) night.tick();
  Object.assign(t, { x: g.x - G.GRAB_THIEF - 0.2, y: g.y }); tap(g.id, { a: true, aim: Math.PI }); assert.equal(t.jailed, false); // too far
  for (let i = 0; i < 60; i++) night.tick();
  Object.assign(t, { x: g.x - 0.8, y: g.y }); go(g.id, { a: true, aim: Math.PI });
  assert.equal(t.jailed, true); assert.equal(night.cases[4], true); assert.equal(t.carry, -1); assert.equal(g.stun, 0);
});
test('nobody is grabbed through a wall', () => {
  const { m, g, ts: [t], tap } = setup(3);
  let y = 1; while (!(m.wall(10, y) && !m.solid(9, y) && !m.solid(11, y))) y++;
  Object.assign(g, { x: 9.7, y: y + 0.5 }); Object.assign(t, { x: 10.75, y: y + 0.5 });
  tap(g.id, { a: true, aim: 0 });
  assert.equal(t.jailed, false);
});
test('grabbing a posed thief catches them; grabbing real art or a decoy stuns the guard', () => {
  const { night, m, g, ts: [t], go, tap, pose, park, run } = setup(3);
  park();
  const plinth = pose(t);
  stand(g, m, m.plinths[plinth], 1.1, true);
  go(g.id, { a: true, aim: g.aim });
  assert.equal(t.jailed, true); assert.equal(g.stun, 0);

  const real = night.statues.findIndex(s => s >= 0);
  run(1); stand(g, m, m.plinths[real], 1.1, true);
  go(g.id, {}); go(g.id, { a: true, aim: g.aim });
  assert.ok(g.stun > G.STUN - 0.1); assert.equal(g.fooled, 1);
  const at = { x: g.x, y: g.y };
  go(g.id, { dx: 1, b: true, aim: 1 }, 30); assert.deepEqual({ x: g.x, y: g.y }, at); assert.equal(g.lit, -1);
  run(G.STUN);
  const other = night.thieves[1]; park(); const p2 = pose(other); run(0.5); tap(other.id, { c: true });
  stand(g, m, m.plinths[p2], 1.1, true); Object.assign(other, m.exits[0]);
  go(g.id, {}); go(g.id, { a: true, aim: g.aim });
  assert.equal(night.poseOn(p2), -1); assert.equal(g.fooled, 2); assert.ok(g.stun > 0);
});
test('jailbreaks free everyone and protect them for a moment; a lone thief gets one free escape', () => {
  const { night, m, g, ts: [a, b, c], catchUp, go, park } = setup(4);
  catchUp(a); catchUp(b); assert.deepEqual([a.jailed, b.jailed], [true, true]);
  park(); Object.assign(c, m.door); go(c.id, { a: true }, 125);
  assert.deepEqual([a.jailed, b.jailed, a.safe > 0, c.freed], [false, false, true, 2]);
  Object.assign(g, m.door, { cool: 0 }); go(g.id, { a: true }); assert.ok(!night.thieves.some(t => t.jailed));

  const solo = setup(2), [t] = solo.ts;
  solo.catchUp(t); assert.equal(t.jailed, false); assert.equal(solo.night.winner, null);
  solo.catchUp(t); assert.equal(solo.night.winner, 'guard');
  const strict = setup(2, { rescue: 0 }); strict.catchUp(strict.ts[0]); assert.equal(strict.night.winner, 'guard');
});

// ---- endings ----
test('the guard wins by catching everyone or lasting until dawn', () => {
  const a = setup(3); a.catchUp(a.ts[0]); assert.equal(a.night.winner, null); a.catchUp(a.ts[1]);
  assert.equal(a.night.winner, 'guard'); assert.equal(a.night.headline(), 'p0 caught every raccoon!');
  const b = setup(3); b.park(); b.night.left = 0.05; b.run(0.2);
  assert.equal(b.night.winner, 'guard'); assert.equal(b.night.headline(), 'p0 saved the museum!');
  const r = b.night.view().report!;
  assert.deepEqual(r.rows.map(x => x.id), [1, 2, 3]); assert.equal(r.next, 2);
});
test('taking turns: everyone guards before anyone guards again', () => {
  const people = [1, 2, 3].map(id => ({ id, name: 'p' + id, color: id, connected: true })), music = new Music();
  const guard = () => new NightMatch({ players: () => people, settings: { ...G.defaults() }, music }).guard.id;
  assert.deepEqual([guard(), guard()], [1, 2]);
  people.push({ id: 4, name: 'new', color: 4, connected: true });
  assert.deepEqual([guard(), guard(), guard(), guard()], [3, 4, 1, 2]);
});
test('surprise me never repeats a museum', () => {
  const people = [1, 2].map(id => ({ id, name: 'p', color: id, connected: true })), music = new Music();
  let last = -1;
  for (let i = 0; i < 30; i++) { const n = new NightMatch({ players: () => people, settings: G.defaults(), music }); assert.notEqual(n.mapIndex, last); last = n.mapIndex; }
});

// ---- secrecy ----
/** Everything the guard's browser would be sent. */
const wire = (n: NightMatch, id = n.guard.id) => JSON.stringify([n.view(), n.viewFor(id)]);
test('an unseen thief changes nothing the guard is sent, wherever they are and whatever they do', () => {
  const { night, m, g, ts: [t], go, park, beside, tap, pose } = setup(3);
  const dark: string[] = [];
  const stamp = () => { const was = { time: night.time, left: night.left }; Object.assign(night, { time: 10, left: 100 }); g.lightsIn = 0; const s = wire(night).replace(/"clock":[\d.]+/, ''); Object.assign(night, was); dark.push(s); };
  for (const q of night.thieves) Object.assign(q, m.exits[0]);
  Object.assign(g, { x: m.W / 2, y: 1.5 }); g.aim = -Math.PI / 2;
  stamp();
  const hide = (p: { x: number; y: number }) => !G.inLight(m, g, p, G.defaults().beam);
  for (const e of m.exits) { Object.assign(t, e); go(t.id, {}); assert.ok(hide(t)); stamp(); }
  Object.assign(t, beside(m.cases[2])); go(t.id, { a: true }, 60); assert.ok(hide(t) && t.work > 0); stamp();
  go(t.id, { a: true }, G.STEAL_TIME * 60 - 58); assert.equal(t.carry, 2); stamp(); // the alarm is late
  Object.assign(t, m.exits[1]); go(t.id, {}); assert.equal(night.delivered, 1); stamp(); // so is the count
  const plinth = pose(t); assert.ok(hide(m.plinths[plinth])); stamp();
  Object.assign(t, { poseCool: 0 }); tap(t.id, { c: true }); assert.equal(night.decoys.size, 1); stamp();
  assert.equal(new Set(dark).size, 1, dark.find(d => d !== dark[0]) + '\n' + dark[0]);
  // Nor does it matter to anyone watching, who may be the guard in a second tab.
  night.join(77);
  const own = night.viewFor(77); assert.equal(own.role, 'spectator');
  assert.deepEqual([own.seen, own.posed, own.decoys, own.me], [[], undefined, undefined, undefined]);
});
test('a thief is sent only while in the light, and never their last position after it', () => {
  const { night, m, g, ts: [t], go, people } = setup(3);
  Object.assign(night.thieves[1], m.exits[0]); Object.assign(t, { x: 14.5, y: 10.5 }); stand(g, m, t, 4, true);
  let own = night.viewFor(1);
  assert.deepEqual(own.seen, [{ id: t.id, color: t.color, x: 14.5, y: 10.5, carry: -1, safe: false }]);
  go(1, { aim: g.aim + Math.PI }); own = night.viewFor(1);
  assert.deepEqual(own.seen, []); assert.ok(!JSON.stringify([night.view(), own]).includes('14.5'));
  assert.equal(people.length, 3);
});
test('a posed thief, a decoy and a real statue are the same to the guard, byte for byte', () => {
  for (let k = 0; k < 30; k++) {
    const { night, m, g, ts: [t], pose } = setup(3), p = m.plinths;
    Object.assign(g, m.post); Object.assign(night.thieves[1], m.exits[0]); g.aim = 0;
    Object.assign(g, { x: m.W / 2, y: 1.5 });
    const plinth = pose(t); t.pose = 3;
    stand(g, m, p[plinth], 3, true); g.lit = m.galleryAt(p[plinth]); // everything in the gallery lit up
    const fix = () => { Object.assign(night, { time: 10, left: 100, alarm: -1 }); return wire(night).replace(/"clock":[\d.]+/, ''); };
    wire(night);
    const posed = fix();
    assert.ok(!JSON.stringify(night.viewFor(1)).includes('posed'));
    const statues = night.viewFor(1).statues;
    assert.ok(statues.some(s => s[0] === plinth && s[1] === 3 && s.length === 2));
    assert.deepEqual(statues.map(s => s[0]), [...statues.map(s => s[0])].sort((a, b) => a - b));
    night.settings.decoys = 0; t.plinth = -1; Object.assign(t, m.exits.find(e => !G.inLight(m, g, e, 26))); night.decoys.set(plinth, 3);
    const decoy = fix();
    night.decoys.clear(); night.statues[plinth] = 3;
    const real = fix();
    assert.equal(posed, real); assert.equal(decoy, real);
  }
});
test('real statues and thieves strike every pose equally often', () => {
  const real = Array(G.POSES).fill(0), posed = Array(G.POSES).fill(0);
  for (let k = 0; k < 120; k++) {
    const { night, ts: [t], park, pose } = setup(3); park();
    for (const s of night.statues) if (s >= 0) real[s]++;
    for (let i = 0; i < 4; i++) { pose(t); posed[t.pose]++; t.plinth = -1; }
  }
  for (const counts of [real, posed]) { const total = counts.reduce((a, b) => a + b, 0); for (const c of counts) assert.ok(Math.abs(c / total - 1 / G.POSES) < 0.09, String(counts)); }
});
test('a lone thief needs four treasures, carries slower and trips the alarm sooner than one of several', () => {
  const steal = (n: number) => {
    const { night, m, ts: [t], go, park, beside } = setup(n);
    park(); Object.assign(t, beside(m.cases[0])); go(t.id, { a: true }, G.STEAL_TIME * 60 + 2);
    assert.equal(t.carry, 0);
    let wait = 0;
    while (night.viewFor(1).alarm < 0 && wait < 300) { night.tick(); wait++; }
    Object.assign(t, m.post); go(t.id, {}); const x = t.x; go(t.id, { dx: 1 }, 6);
    return { target: night.target, wait: wait / 60, speed: (t.x - x) * 10 };
  };
  const alone = steal(2), pair = steal(3);
  assert.deepEqual([alone.target, pair.target], [4, 4]);
  assert.ok(Math.abs(alone.wait - 1) < 0.1 && Math.abs(pair.wait - 2.5) < 0.1, `${alone.wait} ${pair.wait}`);
  assert.ok(Math.abs(alone.speed - 2.3) < 0.01 && Math.abs(pair.speed - 2.5) < 0.01, `${alone.speed} ${pair.speed}`);
});
test('alarms and the count reach the guard late, and say no more than the gallery', () => {
  const { night, m, ts: [t], go, park, beside, run } = setup(3);
  park(); Object.assign(t, beside(m.cases[0])); go(t.id, { a: true }, G.STEAL_TIME * 60 + 2);
  night.view(); assert.equal(night.viewFor(1).alarm, -1);
  run(G.alarmDelay(night.thieves.length) + 0.1);
  night.view();
  assert.deepEqual(night.viewFor(1).events, [{ e: 'alarm', gallery: m.galleryAt(m.cases[0]) }]);
  assert.equal(night.viewFor(1).alarm, m.galleryAt(m.cases[0]));
  Object.assign(t, m.exits[0]); go(t.id, {});
  night.view(); assert.equal(night.viewFor(1).delivered, 0); assert.equal(night.viewFor(t.id).delivered, 1);
  run(G.LEDGER_DELAY + 0.1); night.view(); assert.equal(night.viewFor(1).delivered, 1);
});
test('through a real room, the guard is never sent a thief the light does not touch', () => {
  const room = new Room('TST', [nightShift], () => 0);
  const got: any[][] = [], ps = [0, 1, 2, 3].map(i => { got.push([]); return room.join('p' + i, 't' + i, s => got[i].push(JSON.parse(s))) as Player; });
  room.pick(ps[0], 'night-shift'); room.start(ps[0]);
  const night = room.match as NightMatch, guard = ps.findIndex(p => p.id === night.guard.id), robbers = night.thieves.map(t => robber(t.id));
  let seq = 0, hidden = 0, shown = 0;
  while (!night.winner && night.time < 60) {
    for (const r of robbers) r(night);
    // Dropped beside a thief now and then, so there is something to see.
    const near = night.thieves.find(t => !t.jailed && t.plinth < 0);
    if (near && seq % 90 === 60) stand(night.guard, night.museum, near, 2.5, true);
    room.input(ps[guard], { ...G.NO_INPUT, seq: ++seq, aim: seq % 90 > 60 ? night.guard.aim : night.time, dx: Math.sin(night.time) > 0 ? 1 : -1 });
    room.tick();
    if (night.winner) break;
    const last = got[guard].findLast(x => x.t === 'view');
    if (!last || last.view.time !== night.time) continue;
    const ok = night.thieves.filter(t => !t.jailed && t.plinth < 0 && G.inLight(night.museum, night.guard, t, night.settings.beam)).map(t => t.id);
    assert.deepEqual(last.own.seen.map((t: any) => t.id), ok);
    hidden += 3 - ok.length; shown += ok.length;
    assert.deepEqual(Object.keys(last.own), ['role', 'ack', 'delivered', 'alarm', 'seen', 'statues', 'cases', 'events']);
    assert.ok(last.own.events.every((e: any) => !['pose', 'hop', 'stole', 'delivered'].includes(e.e)));
    for (const t of night.thieves) assert.deepEqual(Object.keys(last.view.thieves.find((q: any) => q.id === t.id)), ['id', 'color', 'status']);
  }
  assert.ok(hidden > 100 && shown > 10, `${hidden} ${shown}`);
});

// ---- coming and going ----
test('junk input is ignored and nobody moves faster by sending more', () => {
  const { night, g, m, ts: [t] } = setup(3);
  Object.assign(t, m.exits[0]);
  const was = { x: t.x, y: t.y };
  for (const junk of [null, 1, 'x', [], {}, { seq: 'a' }, { seq: 1e99 }, { seq: NaN }, { seq: 1, dx: 1e9, dy: NaN, aim: Infinity }, { seq: 2, dx: '1', a: 'yes' }]) for (const id of [1, 2, 3, 99]) night.input(id, junk);
  for (let i = 0; i < 30; i++) night.tick();
  assert.deepEqual({ x: t.x, y: t.y }, was); assert.ok(Number.isFinite(g.aim) && Number.isFinite(g.x));
  // A whole second of flooding moves them no more than a second's walk.
  Object.assign(g, { x: 14.5, y: 16.5 });
  Object.assign(t, { x: 12.5, y: 7.5 }); let seq = 100; const from = t.x;
  for (let i = 0; i < 60; i++) { for (let k = 0; k < 10; k++) night.input(t.id, { ...G.NO_INPUT, seq: ++seq, dx: 1 }); night.tick(); }
  assert.ok(t.x - from <= G.THIEF_SPEED * (1 + 13 / 60), String(t.x - from));
});
test('the night manager covers for a guard who drops, and hands back when they return', () => {
  const { night, people, g, run } = setup(3);
  people[0].connected = false; night.leave(1);
  run(G.BOT_AFTER - 0.5); assert.equal(night.view().guard.bot, false);
  run(1); assert.equal(night.view().guard.bot, true);
  const at = { x: g.x, y: g.y }; run(2); assert.notDeepEqual({ x: g.x, y: g.y }, at);
  people[0].connected = true; night.join(1); run(0.1);
  assert.equal(night.view().guard.bot, false); assert.equal(night.viewFor(1).role, 'guard');
  night.input(1, { ...G.NO_INPUT, seq: 1, aim: 2 }); night.tick(); assert.equal(g.aim, 2); // sequence numbers start afresh
  people.shift(); night.remove(1); run(0.1);
  assert.equal(night.view().guard.bot, true); assert.equal(night.winner, null);
  assert.equal(night.viewFor(1).role, 'spectator');
});
test('thieves who leave give back their loot, and the night goes on without them', () => {
  const { night, people, ts: [a, b], park, pose, run } = setup(3);
  park(); night.cases[5] = false; a.carry = 5;
  const plinth = pose(b); const shape = b.pose;
  people[2].connected = false; night.leave(b.id); run(1);
  assert.equal(night.poseOn(plinth), shape); // a posed thief who drops stays a statue until they are gone for good
  night.remove(b.id); assert.equal(night.poseOn(plinth), -1);
  night.remove(a.id); assert.equal(night.cases[5], true);
  night.tick(); assert.equal(night.winner, 'guard'); night.view();
});
test('a thief who reconnects carries on where they were; a latecomer watches until the next match', () => {
  const { night, people, ts: [t], pose, park, run } = setup(3);
  park(); const plinth = pose(t);
  people[1].connected = false; night.leave(t.id); run(1); people[1].connected = true; night.join(t.id);
  night.view(); const own = night.viewFor(t.id);
  assert.deepEqual([own.role, own.me!.posed, own.ack], ['thief', true, 0]); assert.equal(t.plinth, plinth);
  people.push({ id: 9, name: 'late', color: 7, connected: true }); night.join(9);
  night.input(9, { ...G.NO_INPUT, seq: 1, dx: 1 }); night.tick();
  assert.equal(night.viewFor(9).role, 'spectator'); assert.equal(night.thieves.length, 2);
});
test('practice alone plays against the night manager', () => {
  const { night, ts } = setup(1);
  assert.equal(night.guard.id, 0); assert.equal(ts.length, 1); assert.equal(night.view().guard.bot, true);
});
test('simulated nights finish in every museum, alone or with a full room', () => {
  for (const [map, n] of [[0, 1], [0, 8], [1, 4], [2, 4]]) {
    const { night } = setup(n, { map, time: 120 });
    night.guard.id = 0;
    const rs = night.thieves.map(t => robber(t.id));
    for (let i = 0; i < 140 * 60 && !night.result; i++) { if (i % 2 === 0) for (const r of rs) r(night); night.tick(); }
    assert.ok(night.result); night.view(); JSON.stringify(night.viewFor(1));
  }
});
