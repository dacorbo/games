import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './course.ts';
import * as P from './physics.ts';
import { predict } from './predict.ts';
import { Inbox } from '../../kit/net/inbox.ts';
import { steer } from './bot.ts';

const flat = (strokes: [C.Kind, ...C.Pt[]][] = [], more: Partial<C.CourseDef> = {}) => C.build(C.defineCourse({ name: 't', tip: '', theme: 'meadow', length: 400, edge: [[0, 0, 12]], grade: [[0, 0.5]], strokes, ...more }));
const rules: P.Rules = { lap: 1, pass: true, bump: true, catchUp: false };
const go: P.Control = P.IDLE, dt = 1 / 60;
function run(c: C.Course, birds: P.Bird[], s: number, control: (id: number) => P.Control = () => go, r = rules) {
  const hits: P.Hit[] = [];
  for (let i = 0; i < s * 60; i++) hits.push(...P.step(c, birds, control, i * dt, dt, r));
  return hits;
}
const at = (x: number, y: number, id = 1, more: Partial<P.Bird> = {}) => Object.assign(P.newBird(id, x, y), more);

test('steep ground is faster, tucking adds speed and costs steering, braking backs up', () => {
  const speed = (g: number, k = go) => { const b = at(0, 10); run(flat([], { grade: [[0, g]] }), [b], 3, () => k); return b; };
  assert.ok(speed(1).vy > speed(0).vy + 4);
  const tuck = speed(0.5, { dx: 0, dy: -1, f: false });
  assert.ok(tuck.vy > speed(0.5).vy * 1.1);
  const c = flat(), a = at(0, 10), b = at(0, 10);
  run(c, [a], 0.5, () => ({ dx: 1, dy: 0, f: false })); run(c, [b], 0.5, () => ({ dx: 1, dy: -1, f: false }));
  assert.ok(a.x > b.x * 1.3 && b.x > 1);
  const back = at(0, 100); run(c, [back], 1, () => ({ dx: 0, dy: 1, f: false }));
  assert.ok(back.y < 100);
});
test('steering answers within a tenth of a second on grass, and slides on ice', () => {
  const grass = at(0, 50, 1, { vy: 11 }), ice = at(0, 50, 1, { vy: 11 }), k = () => ({ dx: 1, dy: 0, f: false });
  run(flat(), [grass], 0.1, k); run(flat([['ice', [0, 40], [0, 120]]]), [ice], 0.1, k);
  assert.ok(grass.vx > 4); assert.ok(ice.vx < 1.2);
});
test('a flap hops once per press, and holding glides further', () => {
  const c = flat(), tap = at(0, 10, 1, { vy: 11 }), hold = at(0, 10, 1, { vy: 11 });
  let first = true;
  run(c, [tap], 0.5, () => { const f = first; first = false; return { ...go, f }; });
  const held = { ...go, f: true };
  let air = 0;
  for (let i = 0; i < 120; i++) { P.step(c, [hold], () => held, 0, dt, rules); if (hold.z > 0) air++; }
  assert.ok(tap.z > 0 && tap.z < 1.2);
  assert.equal(hold.z, 0);
  assert.ok(air * dt > 0.85 && air * dt < 1.4, `${air * dt}`);
});
test('mud slows, logs trip unless hopped, and nothing trips you twice in a row', () => {
  const mud = at(0, 10, 1, { vy: 12 }); run(flat([['mud', [0, 0], [0, 200]]]), [mud], 1);
  assert.ok(mud.vy < 6);
  const logs = flat([['log', [-5, 20], [5, 20]], ['log', [-5, 22], [5, 22]]]), b = at(0, 15, 1, { vy: 11 });
  assert.equal(run(logs, [b], 1).filter(h => h.e === 'trip').length, 1);
  const hop = at(0, 16, 1, { vy: 11 });
  assert.equal(run(logs, [hop], 0.6, () => ({ ...go, f: true })).filter(h => h.e === 'trip').length, 0);
});
test('hedges and rocks are solid; a ramp clears a hedge and a flap doesn\'t', () => {
  const c = flat([['hedge', [-11, 30], [11, 30]]]), b = at(0, 24, 1, { vy: 11 });
  run(c, [b], 2, () => ({ ...go, f: true }));
  assert.ok(b.y < 29.1);
  const r = flat([['hedge', [-11, 32], [11, 32]], ['ramp', [-2, 27], [2, 27]]]), d = at(0, 20, 1, { vy: 11 });
  run(r, [d], 2.5);
  assert.ok(d.y > 33);
  const k = flat([], { rocks: [[0, 30, 1.5]] }), e = at(0.4, 24, 1, { vy: 11 });
  for (let i = 0; i < 120; i++) { P.step(k, [e], () => go, 0, dt, rules); assert.ok(Math.hypot(e.x, e.y - 30) > 1.5 + P.R - 1e-6); }
});
test('nothing gets outside the fences, however it is thrown about', () => {
  const c = flat([['gale', [-10, 20], [10, 24]], ['hedge', [10, 40], [11.5, 44]]], { edge: [[0, 0, 12], [50, 8, 9], [100, -8, 9]] });
  const birds = Array.from({ length: 8 }, (_, i) => at(i - 4, 10 + i, i + 1));
  for (let i = 0; i < 900; i++) {
    P.step(c, birds, id => ({ dx: Math.sin(i * id) > 0 ? 1 : -1, dy: 0, f: i % 50 < 10 }), i * dt, dt, rules);
    for (const b of birds) { assert.ok(Object.values(b).every(v => typeof v !== 'number' || Number.isFinite(v))); if (b.life === 'run') assert.ok(Math.abs(b.x - c.middle(b.y)) <= c.half(b.y) - P.R + 0.3); }
  }
});
test('gales push along their stroke, do not add up, and never stop a chicken getting down', () => {
  const along = at(0, 20); run(flat([['gale', [0, 0], [0, 200]]]), [along], 2);
  const against = at(0, 20); run(flat([['gale', [0, 200], [0, 0]], ['gale', [0, 200], [0, 0]], ['mud', [0, 0], [0, 200]]]), [against], 2);
  assert.ok(along.vy > 15); assert.ok(against.vy >= 1.9);
});
test('bales trip and throw aside but never block', () => {
  const c = flat([], { bales: [{ x: 0, y: 30, swing: 0, period: 4, r: 1 }] }), b = at(0.3, 22, 1, { vy: 11 }), hits = run(c, [b], 4);
  assert.equal(hits.filter(h => h.e === 'bale').length, 1); assert.ok(b.y > 40);
});

test('running up behind someone pecks them aside, once', () => {
  const a = at(0, 10, 1, { vy: 12 }), b = at(0.1, 12, 2, { vy: 7 }), hits = run(flat(), [a, b], 1, id => ({ ...go, dy: id === 1 ? -1 : 0 }));
  assert.deepEqual(hits.filter(h => h.e === 'peck').map(h => [h.by, h.id]), [[1, 2]]);
  assert.ok(a.y > b.y); assert.ok(b.x > 0.5);
});
test('landing on someone squashes them and bounces off', () => {
  const a = at(0, 20, 1, { vy: 10, z: 0.75, vz: -3 }), b = at(0, 20.2, 2, { vy: 10 });
  assert.deepEqual(P.step(flat(), [a, b], () => go, 0, dt, rules).map(h => [h.e, h.by, h.id]), [['squash', 1, 2]]);
  assert.ok(a.vz > 5 && b.stun > 0);
});
test('barging side by side moves both, the same whichever is listed first', () => {
  const pair = () => [at(-0.8, 20, 1, { vx: 5, vy: 10 }), at(0.3, 20, 2, { vy: 10 })], one = pair(), two = pair().reverse();
  run(flat(), one, 0.2); run(flat(), two, 0.2);
  assert.ok(one[1].vx !== 0 || one[1].x > 0.3);
  for (const b of one) { const same = two.find(q => q.id === b.id)!; assert.ok(Math.hypot(same.x - b.x, same.y - b.y) < 1e-9); }
});
test('with pecking off, and for ghosts, chickens pass through each other', () => {
  for (const [r, ghost] of [[{ ...rules, bump: false }, false], [rules, true]] as const) {
    const a = at(0, 10, 1, { vy: 12 }), b = at(0, 12, 2, { vy: 4, ghost });
    assert.equal(run(flat(), [a, b], 1, undefined, r).length, 0); assert.equal(b.x, 0);
  }
});
test('drafting and the stragglers\' tailwind help whoever is behind', () => {
  const c = flat(), alone = at(0, 10), behind = at(0, 10, 2), front = at(0, 15, 3);
  run(c, [alone], 0.5); run(c, [behind, front], 1.5, id => ({ ...go, dy: id === 3 ? -1 : 0 }));
  const solo = at(0, 10); run(c, [solo], 1.5);
  assert.ok(behind.y > solo.y + 0.3);
  const far = at(0, 10, 1), lead = at(5, 80, 2); run(c, [far, lead], 2, undefined, { ...rules, catchUp: true });
  const same = at(0, 10, 1); run(c, [same], 2);
  assert.ok(far.y > same.y + 0.4);
});
test('builders run through their own new work, for that lap only', () => {
  const c = flat([['hedge', [-11, 30], [11, 30]], ['log', [-11, 34], [11, 34]], ['mud', [0, 36], [0, 60]]]), tried = (by: number, lap: number, pass = true) => {
    const b = at(0, 24, 1, { vy: 11 }); run({ ...c, strokes: c.strokes.map(s => ({ ...s, by, lap })) }, [b], 1.6, undefined, { ...rules, lap: 2, pass }); return b.y;
  };
  assert.ok(tried(1, 2) > 40); assert.ok(tried(1, 1) < 30); assert.ok(tried(2, 2) < 30); assert.ok(tried(1, 2, false) < 30);
});
test('finishing stops a bird racing, and a stuck one is put somewhere open further down', () => {
  const c = flat([['hedge', [-4, 60], [-3, 64], [0, 66], [3, 64], [4, 60]]]), r = C.route(c), b = at(0, 55);
  let saved = false;
  for (let i = 0; i < 60 * 40 && b.life === 'run'; i++) { P.step(c, [b], () => go, i * dt, dt, rules); saved ||= P.rescue(r, b); }
  assert.ok(saved); assert.equal(b.life, 'in');
});

/** Two people over a bad connection, each steering by what their own browser shows. Returns how far corrections moved things. */
function lagged(rtt: number, jitter: number) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const c = flat([['mud', [4, 60], [6, 66]], ['log', [-6, 90], [2, 90]]], { rocks: [[2, 50, 1.2], [-3, 120, 1.5]] }), r = C.route(c), server = [at(-0.6, 8, 1), at(0.8, 10, 2)];
  const inbox = [new Inbox(P.IDLE), new Inbox(P.IDLE)], mine = [1, 2].map(i => predict(i, () => c, () => rules)), held: P.Control[] = [go, go], up: any[] = [], down: any[] = [], last = { up: [0, 0], down: [0, 0] };
  const own: number[] = [], late: number[] = [], going = [false, false];
  let t = 0;
  // Delays vary but nothing overtakes, like a real socket.
  const post = (line: 'up' | 'down', i: number, now: number) => (last[line][i] = Math.max(last[line][i], now + rtt / 2000 + random() * jitter / 1000));
  for (let n = 0; n < 60 * 20; n++) {
    const now = n / 60;
    while (up[0]?.at <= now) { const q = up.shift(); const { seq, ...k } = q.p; inbox[q.i].push(seq, k); }
    if (n > 30) { t += dt; inbox.forEach((b, i) => (held[i] = b.next())); P.step(c, server, id => held[id - 1], t, dt, rules); }
    if (n % 2 === 0) for (const i of [0, 1]) down.push({ at: post('down', i, now), i, t, ack: inbox[i].ack, going: n > 30, birds: server.map((b, j) => ({ ...b, ...held[j] })) });
    down.sort((a, b) => a.at - b.at);
    while (down[0]?.at <= now) {
      const q = down.shift(), p = mine[q.i], was = p.find(q.i + 1);
      const before = was && { x: was.x, y: was.y };
      p.snap(q.birds, q.t, q.ack, q.going); going[q.i] = q.going;
      const b = p.find(q.i + 1)!;
      if (before && q.t > 1 && b.life === 'run') own.push(Math.hypot(b.x - before.x, b.y - before.y));
    }
    mine.forEach((p, i) => {
      const me = p.find(i + 1);
      if (!me) return;
      const k = { ...steer(c, r, me, 0.9), dx: n % 50 < 25 ? (i ? 1 : -1) : steer(c, r, me, 0.9).dx }, s = p.send(k), x = me.vx;
      up.push({ at: post('up', i, now), i, p: s }); up.sort((a, b) => a.at - b.at);
      if (going[i]) { p.run(s); if (n % 50 === 25 && me.stun <= 0 && me.z === 0) late.push(Math.abs(me.vx - x)); }
    });
  }
  own.sort((a, b) => a - b);
  return { typical: own[Math.floor(own.length * 0.5)], bad: own[Math.floor(own.length * 0.95)], answered: late.filter(v => v > 0.05).length };
}
test('your own chicken answers at once and is hardly ever corrected, on good and bad connections', () => {
  for (const [rtt, jitter] of [[0, 0], [60, 10], [120, 30], [200, 40]]) {
    const r = lagged(rtt, jitter), at = `${rtt} ms, ${jitter} ms jitter: ${JSON.stringify(r)}`;
    assert.ok(r.typical < 0.005, at); assert.ok(r.bad < 0.5, at); assert.ok(r.answered >= 3, at);
  }
});
test('controls cannot be sped up, replayed or left held down forever', () => {
  const box = new Inbox(P.IDLE), right = { dx: 1, dy: 0, f: false };
  for (let i = 1; i <= 500; i++) box.push(i, right);
  assert.equal(box.next().dx, 1); assert.equal(box.ack, 1);
  for (const bad of [1, 0, -1, 1.5, NaN, '9', null, 2 ** 60]) box.push(bad, right);
  let n = 1; while (box.ack < 20 && n < 100) { box.next(); n++; }
  assert.equal(box.ack, 20);
  for (let i = 0; i < 40; i++) box.next();
  assert.deepEqual(box.next(), P.IDLE);
});
