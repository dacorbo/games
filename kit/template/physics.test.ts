import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from './physics.ts';
import { TICK } from '../../shared/protocol.ts';

const body = (id: number, x: number, y: number, more: Partial<P.Body> = {}): P.Body => ({ ...P.newBody(id, id), x, y, ...more });
const run = (all: P.Body[], seconds: number, k: Record<number, Partial<P.Control>>) => Array.from({ length: Math.round(seconds / TICK) }, () => P.step(all, id => ({ ...P.IDLE, ...k[id] }), TICK)).flat();

test('carrying is slower, diagonals are no faster, and nobody leaves the field', () => {
  const far = (carry: number, dx: number, dy: number) => { const b = body(1, 4, 3, { carry }); run([b], 1, { 1: { dx, dy } }); return Math.hypot(b.x - 4, b.y - 3); };
  assert.ok(far(3, 1, 0) < far(1, 1, 0) && far(1, 1, 0) < far(0, 1, 0));
  assert.ok(far(0, 1, 1) <= far(0, 1, 0) * 1.1);
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    const b = body(1, 8, 4.5);
    run([b], 9, { 1: { dx, dy, dash: true } });
    assert.ok(b.x >= P.RADIUS && b.x <= P.W - P.RADIUS && b.y >= P.RADIUS && b.y <= P.H - P.RADIUS);
  }
});
test('a dash knocks whoever it hits, once, and then needs a rest', () => {
  const a = body(1, 4, 4), b = body(2, 5.5, 4), hits = run([a, b], 0.6, { 1: { dx: 1, dash: true } });
  assert.deepEqual(hits.map(h => h.e), ['dash', 'bump']);
  assert.ok(b.x > 5.5 && a.rest > 0);
  assert.equal(run([body(1, 4, 4), body(2, 5.5, 4)], 2, { 1: { dx: 1 } }).length, 0, 'walking into someone only pushes');
});
test('squirrels in the same spot come apart, and nothing is ever not a number', () => {
  const a = body(1, 4, 4), b = body(2, 4, 4);
  run([a, b], 0.1, {});
  assert.ok(P.apart(a, b) > P.RADIUS && Number.isFinite(a.x + b.x + a.vx + b.vx));
});
