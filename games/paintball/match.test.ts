import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import { BURST, Inbox, SLACK } from './inbox.ts';
import { PaintballMatch, REWIND, paintball } from './match.ts';
import { Bot } from './bot.ts';
import { Kit } from './kit.ts';
import { buildNav } from './nav.ts';
import { testYard } from './maps/test-yard.ts';
import { SPECTATOR } from '../../shared/protocol.ts';
import { testMatch } from '../../kit/testing/match.ts';
import type { World } from './world.ts';

const field = (f: (k: Kit) => void = () => {}): World => {
  const k = new Kit({ name: 't', w: 64, d: 56 });
  k.zone(0, 0, 20, 6, 6);
  for (let i = 0; i < 8; i++) { k.spawn(0, -28, -14 + i * 4); k.spawn(1, 28, -14 + i * 4); }
  f(k);
  return k.done();
};
const seeded = (s: number) => () => (s = s * 16807 % 2147483647) / 2147483647;
function setup(n: number, change: Partial<G.Settings> = {}, w = field(), skip = true) {
  const t = testMatch({ ...paintball, start: ctx => new PaintballMatch({ ...ctx, settings: ctx.settings as G.Settings }, w, seeded(5)) }, n, { map: 0, ...change }), { m, people } = t;
  while (skip && m.phase.is('ready')) t.tick();
  const seq = new Map<number, number>();
  /** One tick with these controls for some, and nothing pressed for the rest. */
  const go = (ks: Record<number, Partial<K.Control>> = {}, ticks = 1) => {
    for (let i = 0; i < ticks; i++) {
      for (const p of m.players) if (!p.away) { const s = (seq.get(p.id) ?? 0) + 1; seq.set(p.id, s); m.input(p.id, { a: 'run', k: [K.pack(s, K.tidy({ ...K.IDLE, yaw: p.yaw, ...ks[p.id] }))] }); }
      t.tick();
    }
  };
  const put = (id: number, x: number, z: number, y = 0) => { const p = m.find(id)!; p.body = P.newBody(x, y, z); p.body.ground = true; p.trail = []; p.shield = 0; p.marker = P.newMarker(); return p; };
  const splat = (a: number, b: number) => {
    const p = m.find(a)!, q = m.find(b)!;
    if (!q.alive) for (let i = 0; i < 400 && !q.alive; i++) go();
    if (!p.alive) for (let i = 0; i < 400 && !p.alive; i++) go();
    put(a, 10, 0); put(b, 13, 0);
    go({ [a]: { b: K.FIRE, yaw: -Math.PI / 2 } });
    for (let i = 0; i < 12; i++) go();
  };
  const join = (id: number) => { seq.set(id, 0); t.join(id, id - 1); };
  const end = () => { t.tick(400); return m.result; };
  return { m, people, go, put, splat, leave: t.leave, join, remove: t.remove, end, seq, input: t.input };
}
const ids = (m: PaintballMatch, t: number) => m.players.filter(p => p.team === t).map(p => p.id);

// ---- Pacing and untrusted input

const packed = (seq: number, k: Partial<K.Control> = {}) => K.pack(seq, K.tidy({ ...K.IDLE, ...k }));

test('everyone sees what each person wears, anything else is the first, and robots differ by id', () => {
  const { m, go } = setup(2, { robots: 3 });
  const wears = (id: number) => m.view().players.find(p => p.id === id)!.outfit;
  go({ 1: { b: K.wearing(2) }, 2: { b: K.wearing(1) } });
  assert.deepEqual([wears(1), wears(2)], [2, 1]);
  go({ 1: { b: K.OUTFIT } });
  assert.equal(wears(1), 0);
  go({ 1: { b: K.wearing(1) } }, 30);
  assert.equal(wears(1), 1, 'kept through silence and on');
  const robots = m.players.filter(p => p.id < 0);
  assert.equal(new Set(robots.map(p => wears(p.id))).size, 3);
  for (const p of robots) assert.equal(wears(p.id), G.robotOutfit(p.id));
});

test('a steady player gets one step a tick, and jitter neither starves nor speeds them up', () => {
  const rnd = seeded(9);
  for (const jitter of [0, 2, 6, 10]) {
    const box = new Inbox(), due: number[][] = Array.from({ length: 4000 }, () => []);
    let last = 0, run = 0, made = 0, lost = 0, ack = 0, late = 0;
    for (let t = 0; t < 3600; t++) { last = Math.max(last, t + Math.floor(rnd() * (jitter + 1))); due[last].push(t + 1); }
    for (let t = 0; t < 3600; t++) {
      for (const s of due[t]) box.push([packed(s)]);
      const out = box.next();
      assert.ok(out.length <= BURST);
      for (const s of out) { if (!s.seq) made++; else { lost += s.seq - ack - 1; ack = s.seq; run++; } }
      assert.ok(run + made <= t + 1 + SLACK / 2);
      late = Math.max(late, t + 1 - ack);
    }
    assert.deepEqual([made, lost], [0, 0], `jitter ${jitter}`);
    assert.ok(late <= jitter + 5 && run > 3600 - jitter - 5, `${jitter}: ${late} behind, ${run} run`);
  }
});

test('a fast clock, extra ticks and floods give no extra speed', () => {
  for (const per of [1.002, 1.2, 2, 100]) {
    const box = new Inbox();
    let seq = 0, owed = 0, run = 0;
    for (let t = 0; t < 1200; t++) {
      for (owed += per; owed >= 1; owed--) box.push([packed(++seq)]);
      run += box.next().length;
    }
    assert.ok(run <= 1200 + SLACK && run >= 1190, `${per}: ${run}`);
    assert.ok(seq - box.ack <= 2 * SLACK, `${per}: ${seq - box.ack} waiting`);
  }
});

test('a lag spike: a little is made up for, the rest is dropped, and nothing is held on to', () => {
  const box = new Inbox();
  for (let s = 1; s <= 60; s++) { box.push([packed(s, { b: K.FIRE | K.JUMP | K.CROUCH, fwd: 1 })]); box.next(); }
  let made = 0;
  for (let t = 0; t < 60; t++) for (const s of box.next()) { made++; assert.equal(s.seq, 0); assert.deepEqual([s.k.b, s.k.fwd], [K.CROUCH, 0]); }
  assert.ok(made >= 60 - SLACK - 1 && made <= 60 - SLACK, String(made));
  for (let s = 61; s <= 120; s += 12) box.push(Array.from({ length: 12 }, (_, i) => packed(s + i)));
  let run = 0;
  for (let t = 0; t < 10; t++) run += box.next().length;
  assert.ok(run >= SLACK && run <= SLACK + 10, String(run));
  assert.equal(box.ack, 120);
});

test('nonsense is ignored', () => {
  const { m, go, input } = setup(2);
  const bad: unknown[] = [null, 1, 'x', [], {}, { a: 'run' }, { a: 'run', k: 5 }, { a: 'run', k: 'abc' }, { a: 'run', k: [null] }, { a: 'run', k: [[1, 0, 0, 0, 0]] }, { a: 'run', k: [[1, 0, 0, 0, 0, 0, 0]] },
    { a: 'run', k: [[NaN, 0, 0, 0, 0, 0]] }, { a: 'run', k: [[1e9, 0, 0, 0, 0, 0]] }, { a: 'run', k: [[Number.MAX_SAFE_INTEGER, 0, 0, 0, 0, 0]] }, { a: 'run', k: [[-1, 0, 0, 0, 0, 0]] }, { a: 'run', k: [[1, K.BUTTONS + 1, 0, 0, 0, 0]] }, { a: 'run', k: [[1, 0, 101, 0, 0, 0]] },
    { a: 'run', k: [[1, 0, 0, 0, NaN, 0]] }, { a: 'run', k: [[1, 0, 0, 0, 0, 99999]] }, { a: 'run', k: [['1', 0, 0, 0, 0, 0]] }, { a: 'run', k: [[1, 0, 0.5, 0, 0, 0]] }, { a: 'run', k: Array(13).fill([1, 0, 0, 0, 0, 0]) }, { a: 'run', k: { length: 1, 0: [1, 0, 0, 0, 0, 0] } }];
  const was = JSON.stringify(m.players[0].body);
  for (const b of bad) for (const id of [1, 77, SPECTATOR]) input(id, b);
  assert.ok(m.players[0].inbox.next().every(s => s.seq === 0));
  m.tick();
  assert.equal(JSON.stringify(m.players[0].body), was);
  go({ 1: { fwd: 1 } }, 5);
  assert.equal(m.viewFor(1).ack, m.players[0].inbox.ack);
  const ack = m.viewFor(1).ack;
  m.input(1, { a: 'run', k: [packed(ack, { fwd: 1 }), packed(ack - 1, { fwd: 1 })] });
  m.tick();
  assert.equal(m.viewFor(1).ack, ack);
});

test('speed is the same however the controls are sent', () => {
  const { m, put } = setup(2, { mode: G.FREE_FOR_ALL });
  const p = put(1, -20, 0);
  let seq = 0;
  for (let t = 0; t < 120; t++) { for (let i = 0; i < 4; i++) m.input(1, { a: 'run', k: Array.from({ length: 12 }, () => packed(++seq, { fwd: 1, yaw: -Math.PI / 2 })) }); m.tick(); }
  assert.ok(p.body.x < -20 + 6 * (2 + SLACK / 60) + 0.1, String(p.body.x));
  assert.ok(m.viewFor(1).ack <= seq && seq - m.viewFor(1).ack <= 24);
});

test('what the browser predicts is exactly what the server does, through jitter', () => {
  const w = testYard(), { m } = setup(2, { mode: G.FREE_FOR_ALL }, w), rnd = seeded(4);
  const own = m.viewFor(1).me!, body: P.Body & P.Marker = { ...own }, at: string[] = [], shots: number[] = [];
  let out: K.Packed[] = [], checked = 0;
  const strip = (o: P.Body & P.Marker) => JSON.stringify(o, Object.keys(body).sort());
  m.view();
  for (let t = 1; t <= 600; t++) {
    const k = K.tidy({ b: (t % 90 < 5 ? K.JUMP : 0) | (t % 100 < 50 ? K.FIRE : 0) | (t % 130 > 100 ? K.CROUCH : 0), side: rnd() - 0.5, fwd: 1, yaw: t / 40, pitch: 0 });
    P.step(w, body, k); if (P.trigger(body, k, body)) shots.push(t);
    at[t] = strip(body); out.push(K.pack(t, k));
    if (rnd() < 0.4 || out.length >= 8) { m.input(1, { a: 'run', k: out }); out = []; }
    m.players[1].inbox.reset();
    m.tick();
    const { ack, me } = m.viewFor(1);
    if (ack) { assert.equal(strip(me!), at[ack], `control ${ack}`); checked = ack; }
    for (const e of m.view().events) if (e.e === 'shot') assert.equal(e.seq, shots.shift());
  }
  assert.ok(checked > 590 - 8);
});

// ---- Play

test('teams are balanced and shuffled, everyone starts on their own side out of the way', () => {
  for (let n = 2; n <= 8; n++) { const { m } = setup(n); assert.ok(Math.abs(ids(m, 0).length - ids(m, 1).length) <= 1); for (const p of m.players) assert.equal(Math.sign(p.body.x), p.team === 0 ? -1 : 1); assert.equal(new Set(m.players.map(p => p.body.x + ' ' + p.body.z)).size, n); }
  const splits = new Set<string>();
  for (let i = 0; i < 40; i++) splits.add(String(testMatch(paintball, 4, { map: 0 }, { seed: i }).m.players.map(p => p.team)));
  assert.ok(splits.size > 2);
});

test('the countdown freezes feet and fingers but not eyes', () => {
  const { m, go } = setup(2, {}, field(), false), at = JSON.stringify(m.find(1)!.body);
  go({ 1: { fwd: 1, b: K.FIRE, yaw: 1, pitch: 0.5 } }, 179);
  assert.equal(m.phase.name, 'ready');
  assert.equal(JSON.stringify(m.find(1)!.body), at);
  assert.equal(m.find(1)!.shield, 120);
  const v = m.view();
  assert.deepEqual([v.phase, v.players[0].p!.slice(3)], ['ready', [1, 0.5]] as unknown[]);
  assert.equal(m.viewFor(1).ack, 179);
  go(); assert.equal(m.phase.name, 'play');
});

test('a splat: hit, out, score, feed, wait, back with a shield that shooting ends', () => {
  const { m, splat, go } = setup(2);
  m.view();
  splat(1, 2);
  const v = m.view(), kinds = v.events.map(e => e.e);
  assert.deepEqual(kinds, ['shot', 'hit', 'out']);
  assert.deepEqual(v.events.map(e => e.id), [...v.events.keys()].map(i => i + v.events[0].id));
  const hit = v.events[1] as K.GameEvent & { e: 'hit' };
  assert.deepEqual([hit.by, hit.on, hit.safe], [1, 2, undefined]);
  assert.ok(hit.n[0] < -0.9);
  assert.equal(v.teams![m.find(1)!.team], 1);
  const p = m.find(2)!, seen = v.players.find(q => q.id === 2)!;
  assert.deepEqual([seen.outs, seen.p, seen.f & K.ALIVE], [1, undefined, 0]);
  const own = m.viewFor(2);
  assert.deepEqual([own.me, own.by], [undefined, 1]);
  assert.ok(own.back! > 270 && own.back! <= 300);
  go({}, own.back! - 1); assert.ok(!p.alive);
  go(); assert.ok(p.alive); assert.equal(p.life, 2);
  assert.ok(m.view().events.some(e => e.e === 'back' && e.on === 2));
  assert.ok(m.view().players.find(q => q.id === 2)!.f & K.SHIELDED);
  go({ 2: { b: K.FIRE } }); assert.equal(p.shield, 0);
  const b = m.find(1)!; b.shield = 0; go({}, 130); assert.equal(m.viewFor(2).shield, 0);
});

test('a shield stops paint', () => {
  const { m, put, go } = setup(2);
  put(1, 10, 0); put(2, 13, 0).shield = 100;
  m.view(); go({ 1: { b: K.FIRE, yaw: -Math.PI / 2 } }); go({}, 10);
  assert.ok(m.find(2)!.alive);
  const e = m.view().events.find(q => q.e === 'hit') as K.GameEvent & { e: 'hit' };
  assert.deepEqual(e.safe, 1);
});

test('friendly fire is off or on, and never earns points', () => {
  for (const friendly of [0, 1]) {
    const { m, splat } = setup(4, { friendly }), [a, b] = ids(m, 0);
    splat(a, b);
    assert.equal(m.find(b)!.alive, !friendly);
    const hit = m.view().events.find(e => e.e === 'hit') as K.GameEvent & { e: 'hit' };
    assert.equal(hit.safe, friendly ? undefined : 1);
    assert.deepEqual([m.tally, m.find(a)!.splats, m.find(b)!.outs], [[0, 0], 0, friendly]);
  }
});

test('hoppers empty and refill, and a held trigger through silence fires nothing', () => {
  const { m, put, go } = setup(2);
  const p = put(1, 0, 0);
  m.view(); go({ 1: { b: K.FIRE, yaw: 0, pitch: 1 } }, 191);
  assert.equal(p.marker.ammo, 0);
  const e = m.view().events;
  assert.deepEqual([e.filter(q => q.e === 'shot').length, e.filter(q => q.e === 'reload').length], [20, 1]);
  go({}, 125); assert.equal(p.marker.ammo, 20);
  go({ 1: { b: K.FIRE } }); m.view();
  for (let i = 0; i < 60; i++) m.tick();
  assert.equal(m.view().events.filter(q => q.e === 'shot').length, 0);
});

test('paintballs mark the world, and stop at walls', () => {
  const { m, put, go } = setup(2, {}, field(k => k.box(1, 4, 6, '#fff', 15, 0, 0)));
  put(1, 10, 0); put(2, 16, 0);
  m.view(); go({ 1: { b: K.FIRE, yaw: -Math.PI / 2 } }); go({}, 20);
  assert.ok(m.find(2)!.alive);
  const e = m.view().events.find(q => q.e === 'paint') as K.GameEvent & { e: 'paint' };
  assert.deepEqual(e.n, [-1, 0, 0]); assert.equal(e.at[0], 14.5);
  assert.equal(e.c, m.find(1)!.team);
});

test('hits are judged by where people were drawn, only in this life and never through walls', () => {
  const run = (w: World, x = 16) => {
    const s = setup(2, { mode: G.FREE_FOR_ALL }, w), q = s.put(2, x, 0), p = s.put(1, 10, 0);
    s.go({}, REWIND + 1);
    return { ...s, p, q };
  };
  // It arrives on the ninth tick, so what counts is where they were at the end of the third.
  for (const [moves, hit] of [[3, false], [4, true]] as const) {
    const s = run(field(), 17);
    s.go({ 1: { b: K.FIRE, yaw: -Math.PI / 2 } });
    for (let t = 1; t < 14; t++) { if (t === moves) s.q.body.z = 3; s.go(); }
    assert.equal(s.q.alive, !hit, `moved on tick ${moves}`);
  }
  const s = run(field(k => k.box(0.5, 4, 2, '#fff', 14, 0, 0)), 16);
  s.q.trail.forEach(t => { t.x = 16; });
  s.go({ 1: { b: K.FIRE, yaw: -Math.PI / 2 } }); s.go({}, 14);
  assert.ok(s.q.alive);
  const r = run(field(), 13);
  r.q.trail = []; r.q.body.z = 5; r.go({ 1: { b: K.FIRE, yaw: -Math.PI / 2 } }); r.go({}, 14);
  assert.ok(r.q.alive);
});

test('two can splat each other, and reaching the limit together is shared', () => {
  const { m, put, go, end } = setup(2, { mode: G.FREE_FOR_ALL, goal: 10 });
  put(1, 10, 0).splats = 9; put(2, 16, 0).splats = 9;
  m.find(1)!.yaw = -Math.PI / 2;
  go({ 1: { b: K.FIRE, yaw: -Math.PI / 2 }, 2: { b: K.FIRE, yaw: Math.PI / 2 } }); go({}, 14);
  assert.deepEqual(m.players.map(p => p.alive), [false, false]);
  assert.equal(m.phase.name, 'over');
  assert.equal(end(), 'p1 and p2 share the win at Paintball!');
});

test('a team wins at the limit, with a moment to see the scores', () => {
  const { m, splat, end, go } = setup(3, { goal: 10 });
  const a = ids(m, 0)[0], b = ids(m, 1)[0];
  m.tally = [9, 3];
  splat(a, b);
  assert.equal(m.phase.name, 'over');
  const at = JSON.stringify(m.find(a)!.body);
  go({ [a]: { fwd: 1, b: K.FIRE } }, 30);
  assert.equal(JSON.stringify(m.find(a)!.body), at); assert.equal(m.balls.length, 0); assert.equal(m.result, null);
  assert.equal(end(), 'Red wins at Paintball!');
});

test('time runs out: the highest score, or a tie', () => {
  for (const [scores, text] of [[[3, 1, 2], 'p1 wins at Paintball!'], [[2, 2, 1], 'p1 and p2 share the win at Paintball!'], [[0, 0, 0], '3-way tie!']] as const) {
    const { m, end } = setup(3, { mode: G.FREE_FOR_ALL });
    m.players.forEach((p, i) => { p.splats = scores[i]; });
    m.phase.left = 1; m.tick();
    assert.equal(end(), text);
  }
});

// ---- The hill

test('the hill pays a second a second to whoever holds it alone', () => {
  const { m, put, go } = setup(2, { mode: G.KING_HILL, goal: 10 });
  put(1, 0, 20); m.view();
  go({}, 60);
  let v = m.view();
  assert.deepEqual(v.hill, { by: 1, state: 'held', holders: [1] });
  assert.deepEqual(v.players.map(p => p.score), [1, 0]);
  assert.equal(v.events.filter(e => e.e === 'hill').length, 1);
  put(2, 1, 20); go({}, 60); v = m.view();
  assert.deepEqual(v.hill, { by: 1, state: 'contested', holders: [1, 2] });
  assert.deepEqual(v.players.map(p => p.score), [1, 0]);
  put(1, 20, 0); go({}, 1); v = m.view();
  assert.deepEqual(v.hill!.by, 2); assert.ok(v.events.some(e => e.e === 'hill'));
  put(2, 20, 5); go(); assert.deepEqual(m.view().hill, { by: 2, state: 'empty', holders: [] });
  m.find(1)!.held = 39 * 60 + 59; put(1, 0, 20); assert.equal(m.phase.name, 'play'); go();
  assert.equal(m.phase.name, 'over');
});

test('teams hold the hill together, and leaving or falling out lets go', () => {
  const { m, put, go, leave, remove } = setup(4, { mode: G.CAPTURE_HILL }), [a, b] = ids(m, 0), [c, d] = ids(m, 1);
  put(a, 0, 20); put(b, 1, 20); go({}, 60);
  assert.deepEqual(m.teamScores, [1, 0]);
  put(c, 0, 21); go(); assert.equal(m.hill.state, 'contested');
  leave(c); assert.equal(m.hill.state, 'held'); go({}, 60); assert.deepEqual(m.teamScores, [2, 0]);
  put(d, 0, 21); go(); assert.equal(m.hill.state, 'contested');
  remove(d); assert.equal(m.hill.state, 'held'); assert.equal(m.phase.name, 'play');
  remove(a); remove(b);
  assert.equal(m.phase.name, 'over');
});

test('a king who is gone for good no longer holds anything', () => {
  const { m, put, go, remove } = setup(3, { mode: G.KING_HILL });
  put(2, 0, 20); go(); assert.equal(m.hill.by, 2);
  remove(2); assert.deepEqual(m.hill, { by: null, state: 'empty', holders: [] });
});

// ---- Coming and going

test('a disconnected player is off the field, and comes back with controls numbered from 1', () => {
  const { m, go, leave, join } = setup(3);
  go({}, 30);
  leave(2); go({}, 5);
  let v = m.view().players[1];
  assert.deepEqual([v.f, v.p], [K.AWAY, undefined]);
  m.input(2, { a: 'run', k: [packed(50)] }); go(); assert.equal(m.viewFor(2).ack, 0);
  const life = v.life;
  join(2); go({ 2: { fwd: 1 } });
  v = m.view().players[1];
  assert.ok(v.f & K.ALIVE && !(v.f & K.AWAY) && v.life === life);
  assert.equal(m.viewFor(2).ack, 1);
});

test('taking over in another tab restarts the numbering and nothing else', () => {
  const { m, go, join } = setup(2);
  go({ 1: { fwd: 1 } }, 20);
  const at = { ...m.find(1)!.body };
  join(1);
  assert.deepEqual([m.find(1)!.body, m.find(1)!.life, m.viewFor(1).ack], [at, 1, 0]);
  go(); assert.equal(m.viewFor(1).ack, 1);
});

test('leaving and coming back mid-life changes nothing, so a refresh is no use', () => {
  const { m, go, put, leave, join } = setup(2), p = put(2, 5, 5);
  Object.assign(p, { shield: 30 }); p.marker = { ...P.newMarker(), ammo: 3, reload: 40 };
  const was = structuredClone({ body: p.body, marker: p.marker });
  leave(2); go({}, 300); m.view();
  assert.ok(!p.alive && !m.viewFor(2).me);
  join(2);
  assert.deepEqual({ body: p.body, marker: p.marker }, was);
  assert.deepEqual([p.alive, p.shield, p.life], [true, 30, 1]);
  assert.ok(!m.view().events.some(e => e.e === 'back'));
  leave(2); leave(2); join(2); join(2); assert.equal(p.life, 1);
});

test('the shield lasts five seconds without teams, and two with them', () => {
  for (const [mode, seconds] of [[G.FREE_FOR_ALL, 5], [G.KING_HILL, 5], [G.TEAM_BATTLE, 2]]) {
    const { m, go } = setup(2, { mode, robots: 0 }), p = m.players[0];
    assert.ok(p.shield > 0);
    go({}, G.ticks(seconds) - 2); assert.ok(p.shield > 0, `${mode}`);
    go({}, 3); assert.equal(p.shield, 0);
  }
});

test('holding fire through a respawn spends the shield on the first ball', () => {
  const { m, go, splat } = setup(2);
  splat(1, 2);
  const p = m.find(2)!, life = p.life;
  for (let i = 0; i < 400 && p.life === life; i++) go({ 2: { b: K.FIRE } });
  assert.equal(p.shield, G.ticks(G.SHIELD) - 1);
  go({ 2: { b: K.FIRE } }); assert.equal(p.shield, 0);
});

test('leaving while out does not bring anyone back sooner', () => {
  const { m, splat, go, leave, join } = setup(2);
  splat(1, 2);
  const back = m.viewFor(2).back!;
  leave(2); join(2);
  assert.ok(!m.find(2)!.alive); assert.equal(m.viewFor(2).back, back);
  leave(2); go({}, 300); assert.ok(!m.find(2)!.alive);
  join(2); assert.ok(m.find(2)!.alive);
});

test('late joiners play at once on the smaller team, and know everything', () => {
  const { m, put, go, join } = setup(3);
  m.view();
  const small = ids(m, 0).length < ids(m, 1).length ? 0 : 1;
  put(1, 0, 0); go({ 1: { b: K.FIRE, yaw: 0, pitch: -0.5 } }, 60); go({ 1: { pitch: 1.2 } }, 30);
  for (let i = 0; i < 40; i++) { go({ 1: { b: K.FIRE, yaw: 0, pitch: 1 } }); if (i === 20) assert.equal(m.view().full, undefined); }
  const last = m.view().events.at(-1)!.id;
  go({ 1: { b: K.FIRE, yaw: 0, pitch: 1 } }, 20);
  join(4);
  const v = m.view();
  assert.equal(m.find(4)!.team, small); assert.ok(m.find(4)!.alive);
  assert.equal(v.full!.last, last); assert.equal(v.events[0].id, last + 1);
  assert.equal(v.full!.paint.length, 6);
  const balls = new Set([...v.full!.balls.map(b => b.b), ...v.events.filter(e => e.e === 'shot').map(e => (e as { b: number }).b)]);
  for (const b of m.balls) assert.ok(balls.has(b.view.b));
  assert.equal(m.view().full, undefined);
  m.watch(); assert.equal(m.view().full!.paint.length, 6);
  assert.deepEqual(m.viewFor(SPECTATOR), { ack: 0 });
});

test('the paint and feed that are kept have limits', () => {
  const { m, put, go } = setup(2);
  put(1, 0, 0);
  for (let i = 0; i < 400; i++) { m.find(1)!.marker = P.newMarker(); go({ 1: { b: K.FIRE, yaw: 0, pitch: -1 } }, 2); }
  m.view(); m.watch();
  const f = m.view().full!;
  assert.equal(f.paint.length, G.PAINT_KEPT);
  assert.ok(JSON.stringify(f).length < 40_000);
});

test('a shooter gone for good: their paint still flies, and counts for their team', () => {
  const { m, put, go, remove } = setup(4), [a] = ids(m, 0), [b] = ids(m, 1);
  put(a, 0, 0); put(b, 10, 0);
  go({ [a]: { b: K.FIRE, yaw: -Math.PI / 2 } });
  remove(a); go({}, 20);
  assert.ok(!m.find(b)!.alive); assert.deepEqual(m.tally, [1, 0]);
  go({}, 320); assert.ok(m.find(b)!.alive);
});

test('a team that is gone ends the match for those still here, one only disconnected does not', () => {
  const { m, go, leave, remove, join, end } = setup(4), red = ids(m, 0);
  m.tally = [5, 0];
  for (const id of red) leave(id);
  go({}, 300); assert.equal(m.phase.name, 'play');
  join(red[0]); go(); assert.ok(m.find(red[0])!.alive);
  remove(red[1]); assert.equal(m.phase.name, 'play');
  remove(red[0]); assert.equal(m.phase.name, 'over');
  assert.equal(end(), 'Blue wins at Paintball!');
});

test('the last one left alone wins, even during the countdown, and an empty field still ends', () => {
  const s = setup(3, { mode: G.FREE_FOR_ALL });
  s.remove(1); assert.equal(s.m.phase.name, 'play');
  s.remove(3); assert.equal(s.m.phase.name, 'over'); s.remove(2);
  assert.equal(s.end(), 'p2 wins at Paintball!');
  const t = setup(2, {}, field(), false);
  t.remove(1); assert.equal(t.m.phase.name, 'over'); t.join(5); t.m.view(); t.m.viewFor(5);
  assert.ok(t.end());
});

test('the winner leaving over the final scores still won', () => {
  const s = setup(2, { mode: G.FREE_FOR_ALL });
  s.m.players[0].splats = 2; s.m.phase.left = 1; s.m.tick(); s.remove(1);
  assert.equal(s.end(), 'p1 wins at Paintball!');
});

test('every setting starts, on every map', () => {
  for (const mode of [0, 1, 2, 3, 4]) for (const map of [-1, 0, 1, 2, 3]) {
    // The third is in the room, but their connection is down.
    const t = testMatch({ ...paintball, start: ctx => { ctx.players()[2].connected = false; return paintball.start(ctx); } }, 3, { mode, map }), { m } = t;
    t.tick(240);
    const v = m.view();
    assert.equal(v.players.length, 2); assert.equal(!!v.teams, G.isTeams(mode)); assert.equal(!!v.hill, G.isHill(mode)); assert.equal(!!v.flags, G.isFlag(mode));
    t.join(3); assert.equal(m.view().players.length, 3);
  }
});

test('bots: three meet soon, eight fight without trouble, and views stay small', () => {
  const w = testYard(), nav = buildNav(w);
  for (const [n, mode, seconds] of [[3, G.FREE_FOR_ALL, 30], [8, G.TEAM_BATTLE, 20], [4, G.CAPTURE_HILL, 20]]) {
    const { m } = setup(n, { mode }, w), rnd = seeded(n), bots = m.players.map(p => new Bot(m, p.id, nav, rnd));
    let met = 0, size = 0, views = 0;
    for (let t = 0; t < seconds * 60 && m.phase.is('play'); t++) {
      for (const b of bots) b.tick();
      m.tick();
      if (!met && bots.some(b => b.sightings)) met = t;
      if (t % 2 === 0) { size += JSON.stringify(m.view()).length; views++; }
      for (const p of m.players) assert.ok(P.fits(w, p.body.x, p.body.y, p.body.z, P.heightOf(p.body)));
    }
    if (n === 3) assert.ok(met && met < 600, `met after ${met / 60} s`);
    if (n > 3) assert.ok(size / views < 2200, `${size / views} bytes`);
    if (mode !== G.CAPTURE_HILL) assert.ok(m.players.some(p => p.outs), 'nobody was splatted');
  }
});

test('whispering one control every dozen ticks does not slow the world down', () => {
  for (const every of [12, 13]) {
    const box = new Inbox(); let seq = 0, ran = 0;
    for (let t = 0; t < 1200; t++) { if (t % every === 0) box.push([packed(++seq, { b: K.JUMP | K.FIRE })]); const s = box.next(); ran += s.length; assert.ok(s.every(q => q.seq || !(q.k.b & (K.JUMP | K.FIRE)))); }
    assert.ok(ran >= 1150 && ran <= 1210, `${every}: ${ran}`);
  }
  const { m } = setup(2), b = m.find(1)!.body; let air = 0;
  for (let t = 1, seq = 0; t <= 240; t++) { if (t % 12 === 0) m.input(1, { a: 'run', k: [packed(++seq, { b: seq === 2 ? K.JUMP : 0 })] }); m.tick(); if (!b.ground) air++; }
  assert.ok(air < 60, `in the air for ${air}`);
});

test('the winner stays decided when people leave afterwards', () => {
  const { m, splat, remove, go } = setup(2, { goal: 10 }), p = m.find(1)!;
  p.splats = 9; m.tally[p.team as 0 | 1] = 9; splat(1, 2);
  for (let i = 0; i < 60 && !m.phase.is('over'); i++) go();
  const won = m.view().won; assert.deepEqual(won, [G.TEAM_NAMES[p.team]]);
  remove(1); assert.deepEqual(m.view().won, won);
});

test('the last two leaving at once leaves no nameless winner', () => {
  const { m, people, leave, end } = setup(2, { mode: G.FREE_FOR_ALL });
  leave(1); leave(2); people.length = 0; m.remove(1); m.remove(2);
  assert.deepEqual(m.view().won, []); assert.equal(end(), 'Nobody is left.');
});

test('someone else arriving does not start a browser over, but missing anything does', () => {
  const { m, go, put, join } = setup(2);
  put(1, 0, 0); go({ 1: { b: K.FIRE, pitch: -1 } }, 30);
  const was = m.view(), seen = was.events.at(-1)!.id;
  go(); join(3);
  const v = m.view();
  assert.ok(v.full && K.keptUp(was, seen, v)); assert.ok(!K.keptUp(was, v.full!.last - 1, v)); assert.ok(!K.keptUp(null, seen, v));
  assert.ok(!K.keptUp({ ...was, tick: v.tick + 1 }, seen, v), 'a new match');
});

test('the large map seats two teams of twelve, evenly, and gives robots’ places up to people', () => {
  const t = testMatch(paintball, 1, { map: G.LARGE, robots: 23, mode: G.TEAM_BATTLE }), { m } = t;
  const sides = () => [0, 1].map(s => m.players.filter(p => p.team === s).length);
  assert.deepEqual(sides(), [12, 12]);
  assert.equal(new Set(m.players.map(p => p.bot)).size, 24);
  t.join(); assert.deepEqual(sides(), [12, 12]);
  assert.equal(m.seats.people.length, 2);
  // Without teams there are only so many colours, and the other maps have only so much room.
  assert.equal(testMatch(paintball, 1, { map: G.LARGE, robots: 23, mode: G.FREE_FOR_ALL }).m.players.length, 8);
  assert.equal(testMatch(paintball, 1, { map: 0, robots: 23, mode: G.TEAM_BATTLE }).m.players.length, 8);
});
test('a surprise is the large map only for a crowd', () => {
  const on = (n: number, robots: number) => new Set(Array.from({ length: 60 }, (_, seed) => testMatch(paintball, n, { map: -1, robots }, { seed: seed + 1 }).m.map));
  assert.ok(!on(2, 7).has(G.LARGE)); assert.ok(!on(1, -1).has(G.LARGE)); assert.ok(on(3, 11).has(G.LARGE));
});
