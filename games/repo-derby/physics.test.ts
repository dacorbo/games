import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import * as T from './track.ts';
import { Bot } from './bot.ts';
import { Predictor, type Ran } from './predict.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { tracks } from './tracks/index.ts';
import { random } from '../../shared/music.ts';
import { angle } from '../../kit/math.ts';

/** A huge, nearly straight loop with nothing on it. */
const loop = (more: Partial<T.TrackDef> = {}) => new T.Track(T.defineTrack({ name: 't', tip: '', theme: 'county', wreck: { name: '', color: '#fff' }, half: 8, path: Array.from({ length: 24 }, (_, i): [number, number, number] => [Math.cos(-i / 24 * Math.PI * 2) * 400, Math.sin(-i / 24 * Math.PI * 2) * 400, 0]), ...more }));
const c = loop(), dt = 1 / 60, rules: P.Rules = { haul: 0.94, swing: 1.1, grip: 4, keep: 'quarters', catchUp: false };
const gas: P.Control = { ...P.IDLE, dy: -1 };
type Plan = (b: P.Truck, i: number, w: P.World) => P.Control;
function world(t: T.Track, spots: [s: number, off: number, v?: number][], wreck: [s: number, off: number, by?: number] = [c.length / 2, 0]): P.World {
  const w: P.World = { t: 0, trucks: spots.map(([s, off, v = 0], i) => { const b = P.newTruck(i + 1); P.putTruck(t, b, s, off); b.vx = Math.cos(b.a) * v; b.vy = Math.sin(b.a) * v; return b; }), wreck: P.newWreck() };
  P.put(t, w.wreck, wreck[0], wreck[1]);
  if (wreck[2]) { const b = w.trucks[wreck[2] - 1]; Object.assign(w.wreck, { by: wreck[2], vx: b.vx, vy: b.vy }); }
  return w;
}
function run(t: T.Track, w: P.World, s: number, plan: Plan = () => gas, r = rules) {
  const hits: P.Hit[] = [];
  for (let i = 0; i < s * 60; i++) hits.push(...P.step(t, w, id => plan(w.trucks.find(b => b.id === id)!, i, w), dt, r));
  return hits;
}
/** Holds a lane with the gas down. */
const lane = (t: T.Track, off = 0, more: Partial<P.Control> = {}): Plan => b => { const g = t.spot(b.s + 9, off), want = angle(Math.atan2(g.y - b.y, g.x - b.x) - b.a); return { ...gas, dx: Math.max(-1, Math.min(1, -want * 3)), ...more }; };
const kinds = (h: P.Hit[]) => h.map(x => x.e);
const fireAt = (on: number): Plan => (b, i, w) => ({ ...lane(c)(b, i, w), f: b.id === on && i < 4 });

test('gas, coasting, braking and reversing', () => {
  const w = world(c, [[0, 0]]), b = w.trucks[0];
  run(c, w, 5); assert.ok(Math.abs(P.speed(b) - P.TOP) < 1.5, `${P.speed(b)}`);
  run(c, w, 1, () => P.IDLE); assert.ok(P.speed(b) < P.TOP - 3);
  run(c, w, 0.6, () => ({ ...P.IDLE, dy: 1 })); assert.ok(P.speed(b) < 3);
  run(c, w, 2, () => ({ ...P.IDLE, dy: 1 })); assert.ok(Math.abs(P.speed(b) - P.REVERSE) < 0.5);
});
test('steering answers at once, turns right when asked, and not at all when parked', () => {
  const w = world(c, [[0, 0, 18]]), b = w.trucks[0], a = b.a;
  run(c, w, 0.2, () => ({ ...gas, dx: 1 })); assert.ok(angle(b.a - a) < -0.1);
  const still = world(c, [[0, 0]]), a2 = still.trucks[0].a; run(c, still, 1, () => ({ ...P.IDLE, dx: 1 }));
  assert.ok(Math.abs(angle(still.trucks[0].a - a2)) < 0.01);
});
test('a drift turns tighter than steering, builds gas, and burns it when let go', () => {
  const turn = (j: boolean) => { const w = world(c, [[0, -6, 20]]), b = w.trucks[0], way = Math.atan2(b.vy, b.vx), hits = run(c, w, 0.9, () => ({ ...gas, dx: 1, j })); return { b, w, hits, by: -angle(Math.atan2(b.vy, b.vx) - way) }; };
  const plain = turn(false), slide = turn(true);
  assert.ok(slide.by > plain.by * 1.05, `${slide.by} ${plain.by}`); assert.ok(slide.b.gas > 0.3 && plain.b.gas === 0);
  const hits = run(c, slide.w, 0.1); assert.ok(kinds(hits).includes('burn')); assert.ok(slide.b.burn > 0.3 && slide.b.gas === 0);
  assert.equal(world(c, [[0, 0, 8]]).trucks[0].drift, 0);
  const slow = world(c, [[0, 0, 8]]); run(c, slow, 0.2, () => ({ ...P.IDLE, dx: 1, j: true })); assert.equal(slow.trucks[0].drift, 0);
});
test('rough ground, mud and oil do what they say', () => {
  const far = (t: T.Track, off: number) => { const w = world(t, [[0, off, 20]]), s = w.trucks[0].s; run(t, w, 2.5, lane(t, off)); return t.gap(w.trucks[0].s, s); };
  const road = far(c, 0);
  assert.ok(far(c, 10) < road * 0.9); assert.ok(far(loop({ mud: [[0.01, 0, 6]] }), 0) < road * 0.95);
  const slide = (t: T.Track) => { const w = world(t, [[10, 0, 20]]), b = w.trucks[0], way = Math.atan2(b.vy, b.vx); run(t, w, 0.35, () => ({ ...gas, dx: 1 })); return Math.abs(angle(Math.atan2(b.vy, b.vx) - way)); };
  assert.ok(slide(loop({ oil: [[0.006, 0, 9]] })) < slide(c) * 0.6);
});
test('drafting a truck is faster', () => {
  const far = (ahead: boolean) => { const w = world(c, [[0, 0, 20], [10, ahead ? 0 : 7, 20]]); run(c, w, 2, b => lane(c, b.id === 2 && !ahead ? 7 : 0)(b, 0, w)); return w.trucks[0].s; };
  assert.ok(far(true) > far(false) + 0.4);
});
test('the rail keeps everyone in, whatever they do, and nothing goes strange', () => {
  for (const def of tracks) {
    const t = new T.Track(def), r = random(7), w = world(t, Array.from({ length: 8 }, (_, i): [number, number] => [i * 9, (i % 3 - 1) * 3]), [60, 0]);
    let k = w.trucks.map(() => gas);
    for (let i = 0; i < 60 * 25; i++) {
      if (i % 20 === 0) k = k.map(() => ({ dx: Math.round(r() * 2) - 1, dy: r() < 0.8 ? -1 : 1, f: r() < 0.4, j: r() < 0.5 }));
      P.step(t, w, id => k[id - 1], dt, rules);
      for (const o of [...w.trucks, w.wreck]) {
        assert.ok([o.x, o.y, o.z, o.vx, o.vy, o.vz, o.a].every(Number.isFinite));
        assert.ok(Math.abs(o.off) < t.half + T.SHOULDER + 1.2, `${def.name} ${o.off}`); assert.ok(Math.hypot(o.vx, o.vy) < 60); assert.ok(o.z < t.height(o.s) + 9 && o.z > t.height(o.s) - 1);
      }
    }
  }
});
test('a ramp puts you in the air, and you come down', () => {
  const t = loop({ ramps: [[0.01, 0, 6]] }), w = world(t, [[0, 0, 20]]);
  let up = 0, flew = false;
  for (let i = 0; i < 180; i++) { run(t, w, dt, lane(t)); const b = w.trucks[0]; up = Math.max(up, b.z); flew ||= b.air; }
  assert.ok(flew && up > T.RAMP.high + 0.2, `${up}`); assert.ok(!w.trucks[0].air && Math.abs(w.trucks[0].z) < 0.05);
});
test('a loose wreck in front is hooked at once; one behind, beside or too far is missed', () => {
  const at = (s: number, off: number) => { const w = world(c, [[100, 0]], [s, off]); return { w, e: kinds(run(c, w, 0.5, b => ({ ...P.IDLE, f: b.held ? false : true }))) }; };
  const good = at(107, 1); assert.ok(good.e.includes('hook')); assert.equal(good.w.wreck.by, 1);
  for (const [s, off] of [[92, 0], [100, 8], [116, 0]]) { const q = at(s, off); assert.ok(q.e.includes('miss'), `${s},${off}`); assert.equal(q.w.wreck.by, 0); }
});
test('holding the key fires once, and a miss has to be wound back in', () => {
  const w = world(c, [[100, 0]]);
  assert.equal(kinds(run(c, w, 3, () => ({ ...P.IDLE, f: true }))).filter(e => e === 'fire').length, 1);
  assert.equal(kinds(run(c, w, 1, (_, i) => ({ ...P.IDLE, f: i % 2 === 1 }))).filter(e => e === 'fire').length, 1);
});
/** A chaser with the hauler and the wreck just ahead. */
const chase = (grip = 0) => { const w = world(c, [[100, 0, 18], [113, 0, 18]], [107, 0, 2]); w.wreck.grip = grip; return w; };
test('a wreck in tow takes a held line to steal; both sides then have their protection', () => {
  const w = chase(), first = kinds(run(c, w, P.FLIGHT + 0.1, fireAt(1)));
  assert.ok(first.includes('line')); assert.equal(w.wreck.by, 2, 'not yet');
  w.trucks[1].tow = c.length * 0.6;
  const hits = run(c, w, P.TUG, fireAt(0));
  assert.ok(kinds(hits).includes('steal')); assert.equal(w.wreck.by, 1);
  assert.ok(w.wreck.grip > rules.grip - 0.3); assert.ok(w.trucks[1].cool > P.ROBBED - 0.3); assert.ok(w.trucks[0].burn > 0.5, 'a getaway');
  assert.equal(w.trucks[1].tow, c.length * 0.5, 'full quarters are kept');
});
test('what is kept when robbed', () => {
  assert.equal(P.kept(c, c.length * 0.8, 'none'), 0); assert.equal(P.kept(c, c.length * 0.8, 'all'), c.length * 0.8);
  for (let f = 0; f < 1; f += 0.07) { const k = P.kept(c, c.length * f, 'quarters'); assert.ok(k <= c.length * f + 1e-6 && k > c.length * (f - 0.25)); assert.ok(Math.abs(P.kept(c, k, 'quarters') - k) < 1e-6, 'nothing more is lost the second time'); }
});
test('a thief is safe for a while, longer in a crowd, and then can be robbed like anyone', () => {
  const w = chase(4); assert.ok(kinds(run(c, w, 0.4, fireAt(1))).includes('miss')); assert.equal(w.wreck.by, 2);
  const later = chase(4); run(c, later, 4.1, lane(c)); assert.equal(later.wreck.grip, 0);
  assert.equal(P.gripFor(4, 3), 4); assert.ok(P.gripFor(4, 8) > P.gripFor(4, 5)); assert.ok(P.gripFor(4, 8) < 7);
});
test('outrunning a line snaps it', () => {
  const w = chase(); run(c, w, 0.3, fireAt(1)); assert.ok(w.trucks[0].tug > 0);
  const hits = run(c, w, 0.8, b => ({ ...lane(c)(b, 0, w), dy: b.id === 1 ? 1 : -1 }));
  assert.ok(kinds(hits).includes('snap')); assert.equal(w.wreck.by, 2); assert.equal(w.trucks[0].tug, 0); assert.ok(w.trucks[0].cool > 0);
});
test('of two lines on it, the first to hold wins and the other comes off', () => {
  const w = world(c, [[100, -2, 18], [100, 2, 18], [113, 0, 18]], [107, 0, 3]);
  const hits = run(c, w, 1.6, (b, i) => ({ ...lane(c, b.id === 1 ? -2 : b.id === 2 ? 2 : 0)(b, i, w), f: b.id === 1 && i < 4 || b.id === 2 && i > 8 && i < 13 }));
  assert.equal(hits.filter(h => h.e === 'line').length, 2); assert.equal(hits.filter(h => h.e === 'steal').length, 1); assert.equal(w.wreck.by, 1); assert.equal(w.trucks[1].tug, 0);
});
test('the wreck comes along, stays on its rope, slows its tower, and a faster chaser catches up', () => {
  const w = world(c, [[100, 0, 18], [60, 3, 18]], [94, 0, 1]);
  for (let i = 0; i < 600; i++) { run(c, w, dt, lane(c)); const b = w.trucks[0], o = w.wreck; assert.ok(Math.hypot(o.x - b.x + Math.cos(b.a) * P.HITCH, o.y - b.y + Math.sin(b.a) * P.HITCH) < P.ROPE + 0.7); }
  assert.ok(c.gap(w.trucks[0].s, w.wreck.s) > 4); assert.ok(P.speed(w.trucks[0]) < P.TOP * 0.96); assert.ok(c.gap(w.trucks[0].s, w.trucks[1].s) < 33);
});
test('it swings wide: in a corner the wreck runs outside its tower', () => {
  const t = new T.Track(tracks[0]), at = 0.43 * t.length, w = world(t, [[at - 30, 0, 19]], [at - 36, 0, 1]);
  let wide = 0;
  for (let i = 0; i < 150; i++) { run(t, w, dt, lane(t)); wide = Math.max(wide, (w.trucks[0].off - w.wreck.off) * Math.sign(t.curve(w.trucks[0].s) || 1)); }
  assert.ok(wide > 0.8, `${wide}`);
});
test('a swing flattens a chaser; a chaser running into it from behind is only bumped', () => {
  const w = world(c, [[100, 1, 17], [93.5, -2.6, 17]], [94, 1.4, 1]), { tx, ty } = c.way(94);
  w.wreck.vx -= ty * 14; w.wreck.vy += tx * 14;
  const hits = run(c, w, 0.6, b => lane(c, b.id === 1 ? 1 : -2.6)(b, 0, w));
  assert.ok(hits.some(h => h.e === 'wham' && h.id === 2 && h.by === 1));
  const rear = world(c, [[113, 0, 14], [98, 0, 26]], [107, 0, 1]);
  assert.ok(!kinds(run(c, rear, 1, lane(c))).includes('wham')); assert.equal(rear.wreck.by, 1);
});
test('a lap is won by towing it that far, from wherever it was hooked, and never by going back and forth', () => {
  const t = new T.Track({ ...tracks[0], posts: [], magnets: [], oil: [] }), w = world(t, [[200, 0, 10]], [194, 0, 1]), start = w.trucks[0].s;
  let hits: P.Hit[] = [], n = 0;
  while (!hits.some(h => h.e === 'lap') && n++ < 60 * 60) hits = run(t, w, dt, lane(t));
  assert.equal(w.trucks[0].laps, 1); assert.ok(Math.abs(t.gap(w.trucks[0].s, start)) < t.length * 0.07); assert.ok(n / 60 < 40, `${n / 60}`);
  const back = world(c, [[100, 0, 10]], [94, 0, 1]); back.trucks[0].tow = c.length * 0.3;
  for (let i = 0; i < 3; i++) { run(c, back, 2, () => ({ ...P.IDLE, dy: 1 })); run(c, back, 1.2); }
  assert.ok(back.trucks[0].tow < c.length * 0.32 && back.trucks[0].tow >= c.length * 0.25);
});
test('a magnet takes it off you, and so does slamming it into a post', () => {
  const t = loop({ magnets: [[0.05, 0.01, 4]] }), at = 0.05 * t.length, w = world(t, [[at - 12, 0, 15]], [at - 18, 0, 1]);
  assert.ok(kinds(run(t, w, 1.2, lane(t))).includes('loose')); assert.equal(w.wreck.by, 0);
  const p = loop({ posts: [[0.05, 0]] }), w2 = world(p, [[at - 4, 3.2, 20]], [at - 8, 0, 1]);
  w2.trucks[0].tow = 10; w2.wreck.rope = 12;
  assert.ok(kinds(run(p, w2, 0.6, lane(p, 3.2))).includes('loose')); assert.equal(w2.trucks[0].tow, 0);
});
test('someone stuck is put back in the middle', () => {
  const w = world(c, [[100, 0]]), b = w.trucks[0];
  P.putTruck(c, b, 100, 10.5); b.a = angle(b.a - Math.PI / 2); b.stuck = P.RESCUE;
  assert.ok(kinds(run(c, w, 0.1)).includes('rescue')); assert.ok(Math.abs(b.off) < 1);
});
test('ghosts and trucks that are out touch nobody', () => {
  const w = world(c, [[100, 0, 20], [104, 0, 0]]); w.trucks[0].ghost = 5;
  run(c, w, 0.5, b => (b.id === 1 ? gas : P.IDLE)); assert.ok(c.gap(w.trucks[0].s, 100) > 7); assert.ok(P.speed(w.trucks[1]) < 0.1);
  const out = world(c, [[100, 0, 20], [104, 0, 0]]); out.trucks[1].on = false;
  assert.deepEqual(kinds(run(c, out, 0.5)), []);
});
test('the order trucks are listed in does not decide a race to the wreck', () => {
  const go = (flip: boolean) => { const w = world(c, [[100, -2, 18], [99, 2, 18]], [112, 0]); if (flip) w.trucks.reverse(); run(c, w, 0.4, b => lane(c, b.id === 1 ? -2 : 2)(b, 0, w)); return w.trucks.sort((a, b) => a.id - b.id).map(b => Math.round(b.s * 1e6)); };
  assert.deepEqual(go(false), go(true));
});

test('a drop spot is ahead of everyone and not under a magnet or on a post', () => {
  const r = random(3);
  for (const def of tracks) for (let n = 1; n <= 8; n++) {
    const t = new T.Track(def), w = world(t, Array.from({ length: n }, (): [number, number] => [r() * t.length, 0])), s = P.dropSpot(t, w.trucks);
    assert.ok(t.magnets.every(m => Math.abs(t.gap(s, m.s)) >= 12) && t.posts.every(m => Math.abs(t.gap(s, m.s)) >= 6));
  }
});

/** Two browsers playing through a connection, against the real server code. */
function online(rtt: number, jitter: number) {
  const t = new T.Track(tracks[0]), r = random(11), server = world(t, [[-6, -2], [-6, 2]], [50, 0]), inbox = [new Inbox(P.IDLE), new Inbox(P.IDLE)], mine = [new Predictor(1, () => t, rules), new Predictor(2, () => t, rules)], bots = [new Bot(2, 1, r), new Bot(1, 2, r)];
  const up: any[] = [], down: any[] = [], last = { up: [0, 0], down: [0, 0] }, own: number[] = [], going = [false, false];
  let held: P.Control[] = [P.IDLE, P.IDLE], steals = 0;
  const post = (line: 'up' | 'down', i: number, now: number) => (last[line][i] = Math.max(last[line][i], now + rtt / 2000 + r() * jitter / 1000));
  for (let n = 0; n < 60 * 45; n++) {
    const now = n / 60;
    while (up[0]?.at <= now) { const q = up.shift(); const { seq, ...k } = q.p; inbox[q.i].push(seq, k); }
    if (n > 30) { held = inbox.map(b => b.next()); for (const h of P.step(t, server, id => held[id - 1], dt, rules)) if (h.e === 'steal') steals++; }
    if (n % 2 === 0) for (const i of [0, 1]) down.push({ at: post('down', i, now), i, t: server.t, ack: inbox[i].ack, going: n > 30, wreck: { ...server.wreck }, trucks: server.trucks.map((b, j): Ran => ({ ...b, ...held[j] })) });
    down.sort((a, b) => a.at - b.at);
    while (down[0]?.at <= now) {
      const q = down.shift(), p = mine[q.i], was = p.trucks.find(b => b.id === q.i + 1), before = was && { x: was.x, y: was.y };
      p.see(q.trucks, q.wreck, q.t, q.ack, q.going); going[q.i] = q.going;
      const b = p.trucks.find(b => b.id === q.i + 1)!;
      if (before && q.t > 1) own.push(Math.hypot(b.x - before.x, b.y - before.y));
    }
    mine.forEach((p, i) => {
      const me = p.trucks.find(b => b.id === i + 1);
      if (!me) return;
      const s = p.send(going[i] ? bots[i].next(t, { t: p.t, trucks: p.trucks, wreck: p.wreck }, me, dt) : P.IDLE);
      up.push({ at: post('up', i, now), i, p: s }); up.sort((a, b) => a.at - b.at);
      if (going[i]) p.run(s);
    });
  }
  own.sort((a, b) => a - b);
  return { own, at: (f: number) => own[Math.floor(own.length * f)], steals, server };
}
test('your own truck is where you were shown it, near or far from the server', () => {
  for (const [rtt, jitter, half, most] of [[20, 4, 0.01, 0.25], [80, 15, 0.02, 0.8], [160, 30, 0.12, 1.6]]) {
    const q = online(rtt, jitter);
    assert.ok(q.at(0.5) < half && q.at(0.95) < most, `${rtt} ms: ${q.at(0.5)} ${q.at(0.95)}`);
    assert.ok(q.server.trucks.reduce((n, b) => n + b.hauled, 0) > 100, 'they got somewhere');
  }
});
