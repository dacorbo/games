import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as T from './track.ts';
import { BackseatMatch } from './match.ts';
import { spoken } from './robot.ts';
import { COLORS } from '../../shared/protocol.ts';
import { Music } from '../../shared/server/music.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people = COLORS.slice(0, n).map((_, i) => ({ id: i + 1, name: 'p' + (i + 1), color: i, connected: true }));
  const m = new BackseatMatch({ players: () => people, settings: { ...G.defaults(), track: 0, mirror: 0, pairs: 1, ...change }, music: new Music() });
  const run = (s: number) => { for (let i = 0; i < Math.ceil(s * 60 - 1e-6); i++) m.tick(); };
  const until = (phase: G.Phase, s = 400) => { for (let i = 0; i < 60 * s && m.phase !== phase; i++) m.tick(); assert.equal(m.phase, phase); };
  const own = (id: number) => { m.view(); return m.viewFor(id)!; };
  const driver = (id: number) => { const o = own(id); assert.equal(o.role, 'driver'); return o as G.DriverView; };
  const nav = (id: number) => { const o = own(id); assert.equal(o.role, 'nav'); return o as G.NavView; };
  /** Puts a car just short of finishing its lap, then over the line. */
  const cross = (car: number) => {
    const c = m.cars[car], s = c.lap * m.track.length - 1, p = T.spot(m.track, s);
    Object.assign(c.body, { x: p.x, y: p.y, z: p.z, m: Math.atan2(p.tx, p.ty), v: 20, stun: 0, slip: 0, kx: 0, ky: 0 });
    c.s = T.mod(s, m.track.length); c.prog = s;
    run(0.2);
  };
  const leave = (id: number) => { people.find(q => q.id === id)!.connected = false; m.leave(id); };
  const back = (id: number) => { const q = people.find(q => q.id === id)!; q.connected = true; m.join(id, q.color); };
  const gone = (id: number) => { leave(id); people.splice(people.findIndex(q => q.id === id), 1); m.remove(id); };
  const join = (id: number) => { people.push({ id, name: 'p' + id, color: id - 1, connected: true }); m.join(id, id - 1); };
  return { m, people, run, until, own, driver, nav, cross, leave, back, gone, join };
}

test('people are paired up, and robots make up the rest', () => {
  for (let n = 1; n <= 8; n++) {
    const { m } = setup(n);
    assert.equal(m.cars.length, 4);
    assert.deepEqual(m.cars.flatMap(c => c.seats).filter(Boolean).sort(), Array.from({ length: n }, (_, i) => i + 1));
    assert.ok(m.cars.filter(c => c.seats.filter(Boolean).length === 1).length <= 1, 'at most one person has a robot');
    assert.equal(new Set(m.cars.map(c => c.color)).size, 4);
  }
  assert.equal(setup(3, { cars: 6 }).m.cars.length, 6);
});
test('crossing the line swaps the seats, and the car steers itself while it does', () => {
  const { m, until, driver, nav, cross } = setup(4);
  until('race'); driver(1); nav(2); driver(3); nav(4);
  cross(0); nav(1); driver(2); driver(3);
  assert.ok(m.cars[0].auto > 1);
  m.input(2, { a: 'drive', seq: 1, dx: 1, dy: 1, f: true }); m.tick();
  assert.ok(m.cars[0].control.dy <= 0 || m.cars[0].control.dx !== 1);
  cross(0); driver(1); nav(2);
});

/** Everything in a message that looks like a place: pairs of numbers under x and y, and bits of road. */
function places(v: unknown, out: [number, number][] = []): [number, number][] {
  if (Array.isArray(v)) { if (v.length === 6 && v.every(n => typeof n === 'number')) out.push([v[2], v[3]]); else for (const x of v) places(x, out); }
  else if (v && typeof v === 'object') { const o = v as Record<string, unknown>; if (typeof o.x === 'number' && typeof o.y === 'number') out.push([o.x, o.y]); for (const x of Object.values(o)) places(x, out); }
  return out;
}
test('nothing a driver can\'t see is ever sent to them', () => {
  const { m, until, run } = setup(8, { hazards: 18 });
  until('race');
  let most = 0;
  for (let i = 0; i < 300; i++) {
    run(0.15);
    const all = m.view();
    assert.deepEqual(places(all), []);
    for (const c of m.cars) {
      const id = m.driver(c), o = m.viewFor(id) as G.DriverView;
      assert.equal(o.role, 'driver'); assert.ok(!('chart' in o) && !('cars' in o) && !('closed' in o));
      const b = c.body, seen = places({ ...o, events: o.events.filter(e => !(e.id === c.id || 'by' in e && e.by === c.id)) });
      for (const [x, y] of seen) assert.ok(T.inSight(b.x, b.y, b.m, c.sight + 0.1, x, y) || Math.hypot(x - b.x, y - b.y) < 2, `sent something ${Math.hypot(x - b.x, y - b.y).toFixed(0)} m away`);
      most = Math.max(most, JSON.stringify(o).length);
    }
  }
  assert.ok(most < 9000, `${most} bytes`);
});
test('a spectator sees only what the driver at the back of the race sees', () => {
  const { m, until, run } = setup(4);
  until('race'); run(8);
  const [a, b] = m.cars; a.prog = 300; b.prog = 100;
  m.view();
  const o = m.viewFor(0) as G.DriverView, other = m.viewFor(3) as G.DriverView;
  assert.equal(o.role, 'driver'); assert.equal(o.car, 1); assert.ok(!('chart' in o));
  assert.deepEqual(o.road, other.road);
  for (const [x, y] of places(o.rivals)) assert.ok(T.inSight(b.body.x, b.body.y, b.body.m, b.sight + 0.1, x, y));
});
test('the mirror shows a little of what is behind, and no more', () => {
  const { m, until, driver, run } = setup(2);
  until('race'); run(0.1);
  const put = (car: number, s: number) => { const p = T.spot(m.track, s); Object.assign(m.cars[car].body, { x: p.x, y: p.y, m: Math.atan2(p.tx, p.ty) }); };
  put(0, 60); put(1, 48); put(2, 30); put(3, 80);
  assert.deepEqual(driver(1).rivals.map(r => r.id), [1, 3]);
  m.cars[0].sight = 15; assert.deepEqual(driver(1).rivals.map(r => r.id), [1]);
});
test('the navigator gets the whole map once each time they sit down with it, and every car every time', () => {
  const { m, until, nav, cross, leave, back } = setup(2);
  until('race');
  const o = nav(2); assert.equal(o.chart!.strips.length, 1 + m.track.def.shortcuts.length); assert.equal(o.cars.length, 4);
  assert.equal(nav(2).chart, undefined);
  leave(2); back(2); assert.ok(nav(2).chart);
  cross(0); assert.ok(nav(1).chart); assert.equal(nav(1).chart, undefined);
});

test('only the navigator works the gadgets, and each needs time to recover', () => {
  const { m, until } = setup(2);
  until('race');
  m.input(1, { a: 'use', gadget: 'wipers' }); assert.equal(m.cars[0].wipe, 0);
  m.cars[0].mist = 1; m.cars[0].splats = [1, 2];
  m.input(2, { a: 'use', gadget: 'wipers' });
  assert.equal(m.cars[0].mist, 0); assert.deepEqual(m.cars[0].splats, []); assert.ok(m.cars[0].wipe > 0);
  assert.equal(m.use(m.cars[0], 'wipers'), false);
  m.cars[0].body.nitro = 0.9; assert.equal(m.use(m.cars[0], 'nitro'), false);
  m.cars[0].body.nitro = 1.2; assert.ok(m.use(m.cars[0], 'nitro')); assert.ok(m.cars[0].body.boost > 1 && m.cars[0].body.nitro < 0.3);
  m.cars[0].body.v = 20; assert.ok(m.use(m.cars[0], 'anchor')); assert.ok(m.cars[0].body.anchor > 0);
});
test('the glass mists up, taking the view with it, and wiping brings it back', () => {
  const { m, until, run } = setup(2, { rain: 0 });
  m.hazards = []; until('race'); run(2);
  const c = m.cars[0], before = c.sight;
  for (let i = 0; i < 25 * 60; i++) { c.lap = 1; c.prog = 100; m.tick(); }
  assert.ok(c.sight < before * 0.8, `${c.sight}`);
  m.use(c, 'wipers'); run(1.5); assert.ok(c.sight > before * 1.3);
  run(4); assert.ok(c.sight < before * 1.2);
});
test('the horn shoves aside cars in front and frightens cows', () => {
  const { m, until } = setup(2);
  until('race');
  const [a, b] = m.cars, p = T.spot(m.track, 60), q = T.spot(m.track, 70), h = T.spot(m.track, 80);
  Object.assign(a.body, { x: p.x, y: p.y, m: Math.atan2(p.tx, p.ty) }); Object.assign(b.body, { x: q.x + 0.3, y: q.y });
  m.hazards = [{ id: 5, kind: 'cow', x: h.x, y: h.y, s: 80, side: 0, dir: 1, flee: 0 }];
  m.use(a, 'horn');
  assert.ok(Math.hypot(b.body.kx, b.body.ky) > 5); assert.ok(m.hazards[0].flee);
  for (let i = 0; i < 80; i++) m.tick();
  assert.ok(!m.hazards.some(w => w.id === 5), 'the cow left');
});
test('hazards only ever appear or vanish out of everyone\'s sight', () => {
  const { m, until } = setup(2, { hazards: 18 });
  until('race');
  let was = new Map(m.hazards.map(h => [h.id, h]));
  for (let i = 0; i < 60 * 60; i++) {
    m.tick();
    const now = new Map(m.hazards.map(h => [h.id, h]));
    const near = (h: P.Hazard) => m.cars.some(c => Math.hypot(c.body.x - h.x, c.body.y - h.y) < 45 && c.sight < 45);
    for (const [id, h] of now) if (!was.has(id) && h.kind !== 'bales') assert.ok(!near(h), `${h.kind} appeared`);
    was = now;
  }
});

test('calls are shown in the car, and a robot driver obeys them', () => {
  const { m, until, cross, run, driver } = setup(2);
  until('race');
  m.input(2, { a: 'call', call: 'left' }); assert.equal(driver(1).said!.text, G.CALLS.left);
  m.input(2, { a: 'call', call: 'nonsense' }); assert.equal(driver(1).said!.text, G.CALLS.left);
  const solo = setup(1);
  solo.until('race'); solo.cross(0); solo.nav(1);
  const c = solo.m.cars[0];
  solo.m.input(1, { a: 'call', call: 'right' }); assert.ok(c.mood.side > 0 && c.mood.until > solo.m.time);
  solo.run(0.3); solo.m.input(1, { a: 'call', call: 'slow' }); assert.ok(c.mood.pace < 1);
  void cross; void run;
});
test('a robot navigator calls what is coming and wipes the glass', () => {
  const { m, until, run } = setup(1);
  until('race');
  const heard = new Set<string>();
  // The person drives like a robot, so there is something to call.
  let wiped = false;
  for (let i = 0; i < 60 * 30; i++) { const c = m.cars[0]; c.auto = 9; m.tick(); if (c.said) heard.add(c.said.text); wiped ||= c.wipe > 0; }
  assert.ok([...heard].some(t => /LEFT|RIGHT/.test(t)), [...heard].join()); assert.ok(heard.size > 3); assert.ok(wiped);
  run(1);
});

test('spoken calls say what to do first, and a robot leaves room to hear each out', () => {
  assert.deepEqual(['OIL! KEEP LEFT!', 'SHORTCUT ON THE RIGHT!', 'CLEAR! FLOOR IT!', 'HARD LEFT!', 'EASY RIGHT'].map(spoken), ['keep left, oil', 'shortcut right', 'floor it', 'sharp left turn', 'easy right turn']);
  const { m, until } = setup(1);
  until('race');
  const times: number[] = [];
  let n = -1;
  for (let i = 0; i < 60 * 20; i++) { const c = m.cars[0]; c.auto = 9; m.tick(); if (c.said && c.said.n !== n) { n = c.said.n; times.push(c.said.at); } }
  assert.ok(times.length > 2 && times.every((t, i) => !i || t - times[i - 1] >= 1.29), times.join());
});
test('a robot navigator tells someone facing backwards to turn around, and nothing else until they have', () => {
  const { m, until, run } = setup(1);
  until('race'); run(1);
  const c = m.cars[0], heard: string[] = [];
  let n = c.said?.n ?? -1;
  const face = (way: number, secs: number) => { for (let i = 0; i < secs * 60; i++) { const w = T.locate(m.track, c.body.x, c.body.y)!; c.body.m = Math.atan2(w.tx * way, w.ty * way); m.tick(); if (c.said && c.said.n !== n) { n = c.said.n; heard.push(c.said.text); } } };
  face(-1, 8);
  assert.ok(heard.length >= 2 && heard.every(t => t === 'TURN AROUND!'), heard.join());
  heard.length = 0; face(1, 0.5);
  assert.deepEqual(heard, ['THAT\u2019S IT!']);
});
test('leaving hands the seat to a robot, and coming back takes it again', () => {
  const { m, until, run, leave, back, driver } = setup(2);
  until('race');
  leave(1); run(3); assert.ok(m.cars[0].body.v > 8, 'the car drives on');
  back(1); driver(1); assert.ok(m.cars[0].auto > 1); run(G.SWAP + 0.1);
  for (let i = 1; i < 60; i++) { m.input(1, { a: 'drive', seq: i, dx: 0, dy: 1, f: false }); m.tick(); }
  assert.equal(m.cars[0].control.dy, 1, 'and is theirs again');
});
test('someone gone for good leaves a robot behind, and a newcomer takes a robot\'s seat beside a person', () => {
  const { m, until, gone, join, run, own } = setup(4);
  until('race'); gone(2);
  assert.deepEqual(m.cars[0].seats, [1, 0]);
  join(5); assert.deepEqual(m.cars[0].seats, [1, 5]); assert.equal(own(5)!.role, 'nav');
  join(6); assert.ok(m.carOf(6)); gone(1); gone(3); gone(4); gone(5); gone(6); run(1);
  assert.equal(m.players.length, 0);
});

test('a whole match by robots and idlers ends, with everyone placed', () => {
  const { m, until, run } = setup(3, { laps: 2 });
  until('race');
  for (let i = 0; i < 60 * 300 && m.phase === 'race'; i++) { for (const c of m.cars) c.auto = c.seats.some(Boolean) ? 1 : 0; m.tick(); }
  assert.equal(m.phase, 'over');
  assert.deepEqual(m.cars.map(c => c.place).sort(), [1, 2, 3, 4]);
  assert.ok(m.cars.every(c => c.done !== null || !c.seats.some(Boolean)), 'everyone got home');
  run(G.OVER + 0.1); assert.ok(m.result);
});
test('once one car is home the rest are hurried', () => {
  const { m, until, cross, run } = setup(4, { laps: 2 });
  until('race'); cross(0); cross(0);
  assert.ok(m.cars[0].done !== null && m.rush && m.left <= G.RUSH);
  run(G.RUSH + 0.2); assert.equal(m.phase, 'over'); assert.equal(m.cars[0].place, 1);
});
test('several races add up, each on a new track with people\'s own points', () => {
  const { m, until, cross, run } = setup(4, { laps: 2, races: 2, track: -1, pairs: 0 });
  until('race');
  const first = m.index, winner = m.cars.find(c => c.seats.includes(1))!;
  cross(winner.id); cross(winner.id); const other = m.cars.find(c => c.seats.some(Boolean) && c !== winner)!; cross(other.id); cross(other.id);
  until('card');
  assert.equal(m.players.find(p => p.id === 1)!.score, G.points(1, 4));
  until('grid'); assert.equal(m.race, 2); assert.notEqual(m.index, first); assert.ok(m.cars.every(c => c.done === null && c.lap === 1));
  until('race'); for (const c of m.cars.filter(c => c.seats.some(Boolean))) { cross(c.id); cross(c.id); }
  until('over'); run(G.OVER + 0.1); assert.match(m.result!, /win|tie/);
});
test('results: alone or in one car it is against the robots, otherwise against each other', () => {
  const a = setup(2, { laps: 2 }); a.until('race'); a.cross(0); a.cross(0); a.until('over'); a.run(G.OVER + 0.1);
  assert.equal(a.m.result, 'p1 and p2 beat the robots!');
  const b = setup(4, { laps: 2 }); b.until('race'); b.cross(1); b.cross(1); b.cross(0); b.cross(0); b.until('over'); b.run(G.OVER + 0.1);
  assert.equal(b.m.result, 'p3 and p4 win!');
});
test('rubbish from a browser is ignored', () => {
  const { m, until, run } = setup(2);
  until('race');
  for (const bad of [null, 1, 'x', [], {}, { a: 'drive' }, { a: 'drive', seq: 1, dx: NaN, dy: 'up', f: 1 }, { a: 'drive', seq: 2, dx: 1e9, dy: -1e9, f: true }, { a: 'use' }, { a: 'use', gadget: '__proto__' }, { a: 'call', call: 'constructor' }]) for (const id of [1, 2, 99]) m.input(id, bad);
  run(1); assert.ok(m.cars.every(c => Number.isFinite(c.body.x + c.body.y + c.body.v)));
});
test('a car that gets nowhere is towed back to the road', () => {
  const { m, until, run } = setup(2);
  until('race'); run(1);
  const b = m.cars[0].body, w = T.locate(m.track, b.x, b.y)!;
  b.x = w.cx + w.ty * 8; b.y = w.cy - w.tx * 8; b.m += 1.5; b.v = 0;
  m.input(1, { a: 'drive', seq: 1, dx: 0, dy: 0, f: false });
  run(G.RESCUE + 0.5);
  assert.ok(T.locate(m.track, b.x, b.y)!.off < -2);
});
