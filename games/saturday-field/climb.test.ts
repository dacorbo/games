import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Climb } from './climb.ts';
import { TICK } from '../../shared/protocol.ts';

for (const hz of [60, 144]) for (const way of [1, -1]) test(`the eye glides ${way > 0 ? 'up' : 'down'} stairs at ${hz} Hz`, () => {
  const climb = new Climb(), dt = 1 / hz;
  let y = 0, was = 0, acc = 0, n = 0, eye = 0, v = 0;
  for (let t = 0; t < 2; t += dt) {
    for (acc += dt; acc >= TICK; acc -= TICK) {
      const rise = n % 6 === 0 && n < 60 ? 0.5 * way : 0;
      was = y; y += rise; climb.tick(rise); n++;
    }
    climb.fade(dt);
    const f = acc / TICK, now = was + (y - was) * f + climb.at(f), up = (now - eye) / dt * way;
    assert.ok(up > -0.05, `went back at ${up} m/s`);
    assert.ok(up < 6.5, `lurched at ${up} m/s`);
    assert.ok(Math.abs(up - v) < 4, `jerked by ${up - v} m/s`);
    if (t > 0.5 && t < 0.95) assert.ok(up > 3.5, `stalled at ${up} m/s`);
    eye = now; v = up;
  }
  assert.ok(Math.abs(eye - 5 * way) < 0.01);
});
