import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEAST, Pace, SOFT } from './pace.ts';

const run = (p: Pace, dt: number, seconds: number) => { const seen: string[] = []; for (let t = 0; t < seconds; t += dt) if (p.frame(dt)) seen.push(`${p.ratio.toFixed(2)}${p.brushed ? ' brush' : ''}`); return seen; };
test('a machine that keeps up gives nothing up', () => { const p = new Pace(1.5); assert.deepEqual(run(p, 1 / 60, 60), []); assert.deepEqual([p.ratio, p.brushed], [1.5, true]); });
test('a slow one gives up pixels, then the brush, then pixels again, and stops there', () => {
  const p = new Pace(1.5), seen = run(p, 1 / 25, 60);
  assert.deepEqual(seen.slice(0, 5), ['1.27 brush', '1.08 brush', '0.92 brush', '0.85 brush', '0.85']);
  assert.equal(p.ratio, LEAST); assert.ok(!p.brushed); assert.equal(seen.filter(s => s.endsWith('brush')).every(s => parseFloat(s) >= SOFT - 0.01), true);
  assert.deepEqual(run(p, 1 / 25, 10), []);
});
test('a hiccup, or a long sleep, costs nothing', () => {
  const p = new Pace(1.5); run(p, 1 / 60, 2);
  for (let i = 0; i < 40; i++) { p.frame(0.1); run(p, 1 / 60, 1); p.frame(9); }
  assert.deepEqual([p.ratio, p.brushed], [1.5, true]);
});
test('it only goes as far as it has to', () => { const p = new Pace(1.5); run(p, 1 / 30, 3.5); const at = p.ratio; assert.ok(at < 1.5 && at > SOFT); run(p, 1 / 60, 30); assert.equal(p.ratio, at); });
