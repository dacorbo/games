import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from './protocol.ts';
import * as P from './physics.ts';
import { Predictor } from './predict.ts';
import { AHEAD } from '../../kit/net/predictor.ts';
import { testYard } from './maps/test-yard.ts';

const w = testYard();
/** A server that gets controls `lag` ticks late and answers as late, exactly as the match runs them. */
function play(lag: number, n: number, control: (t: number) => Partial<K.Control>, drop: (seq: number) => boolean = () => false) {
  const server = { ...P.newBody(0, 0, -24), ...P.newMarker(), ground: true }, ahead = new Predictor(), up: { at: number; k: K.Packed[] }[] = [], down: { at: number; own: K.Own }[] = [];
  let ack = 0, worst = 0;
  const mine: P.Ball[] = [], theirs: P.Ball[] = [];
  down.push({ at: 0, own: { ack: 0, me: { ...server }, life: 1 } });
  for (let t = 0; t < n; t++) {
    while (down[0]?.at <= t) ahead.snap(w, down.shift()!.own, true);
    const ball = ahead.tick(w, K.tidy({ ...K.IDLE, ...control(t) }), true, 7);
    if (ball) mine.push(ball);
    worst = Math.max(worst, Math.hypot(ahead.off.x, ahead.off.y, ahead.off.z));
    const m = ahead.take()!;
    if (!drop(m.k[0][0])) up.push({ at: t + lag, k: m.k });
    while (up[0]?.at <= t) for (const p of up.shift()!.k) {
      const { seq, k } = K.unpack(p)!;
      P.step(w, server, k); if (P.trigger(server, k, server)) theirs.push(P.fire(server, server, k, 7, seq));
      ack = seq;
    }
    if (t % 2) down.push({ at: t + lag, own: { ack, me: JSON.parse(JSON.stringify(server)), life: 1 } });
  }
  return { ahead, server, worst, mine, theirs };
}
const roam = (t: number) => ({ fwd: 1, side: Math.sin(t / 40), yaw: t / 50, b: (t % 90 < 5 ? K.JUMP : 0) | (t % 130 > 100 ? K.CROUCH : 0) | (t % 70 > 30 ? K.ZOOM : 0) | K.FIRE, pitch: 0.1 });

test('with a steady connection the guess is never corrected, whatever the lag', () => {
  for (const lag of [0, 3, 10]) assert.ok(play(lag, 600, roam).worst < 1e-9, `lag ${lag}`);
});
test('your shots are the server’s, ball for ball', () => {
  const { mine, theirs } = play(6, 600, roam);
  assert.ok(theirs.length > 20);
  assert.deepEqual(mine.slice(0, theirs.length), theirs);
});
test('a lost control is corrected smoothly, and settles', () => {
  const r = play(5, 300, t => ({ fwd: t < 200 ? 1 : 0, yaw: 0.4 }), seq => seq % 20 === 0);
  assert.ok(r.worst > 0.01 && r.worst < 1.5);
  assert.ok(Math.hypot(r.ahead.me!.x - r.server.x, r.ahead.me!.z - r.server.z) < 1e-9);
  r.ahead.fade(1);
  const at = { x: 0, y: 0, z: 0 };
  assert.ok(r.ahead.at(1, at) && Math.hypot(at.x - r.server.x, at.z - r.server.z) < 1e-3);
});
test('a new life is taken as it is, and being out leaves nothing to draw', () => {
  const p = new Predictor(), at = { x: 0, y: 0, z: 0 };
  assert.equal(p.snap(w, { ack: 0, me: { ...P.newBody(0, 0, -24), ...P.newMarker() }, life: 1 }, true), true);
  p.tick(w, K.tidy({ ...K.IDLE, fwd: 1 }), true, 1);
  p.snap(w, { ack: 1, back: 60, by: 2 }, true);
  assert.equal(p.at(1, at), false);
  assert.equal(p.tick(w, K.tidy({ ...K.IDLE, b: K.FIRE }), true, 1), null);
  assert.equal(p.seq, 2);
  assert.equal(p.snap(w, { ack: 2, me: { ...P.newBody(10, 0, 10), ...P.newMarker() }, life: 2 }, true), true);
  assert.ok(p.at(0.5, at)); assert.deepEqual([at.x, at.z], [10, 10]);
});
test('nothing moves in the countdown, but controls still go out', () => {
  const p = new Predictor(), me = { ...P.newBody(0, 0, -24), ...P.newMarker() };
  p.snap(w, { ack: 0, me, life: 1 }, false);
  assert.equal(p.tick(w, K.tidy({ ...K.IDLE, fwd: 1, b: K.FIRE }), false, 1), null);
  assert.deepEqual([p.me!.x, p.me!.z], [0, -24]);
  assert.equal(p.take()!.k.length, 1);
});
test('guessing stops while the server is silent', () => {
  const p = new Predictor();
  p.snap(w, { ack: 0, me: { ...P.newBody(0, 0, -24), ...P.newMarker() }, life: 1 }, true);
  for (let i = 0; i < 200; i++) p.tick(w, K.tidy({ ...K.IDLE, fwd: 0.2, yaw: Math.PI / 2 }), true, 1);
  assert.ok(Math.abs(p.me!.x) < 0.2 * 6 * (AHEAD + 1) / 60);
});
