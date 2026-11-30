import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Camera, View, ahead, fitWorld, within } from './view.ts';
import { Flash, Floats, Particles, Shake } from './fx.ts';
import { Owed, glide, glideAngle, mixPoint } from './smooth.ts';

const near = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b} ${m}`);

test('a fitted world is in the middle, clear of its edges, and points map there and back', () => {
  for (const turn of [0, 1.15]) for (const [w, h] of [[1200, 675], [400, 900], [300, 300]]) {
    const box = { x: -2, y: 3, w: 20, h: 9 }, room = { top: 1, bottom: 2, left: 0.5, right: 0.5 }, v = fitWorld({ w, h }, box, { room, px: { bottom: 40 }, turn });
    const ps = [v.at(box.x, box.y), v.at(box.x + box.w, box.y + box.h)], x0 = Math.min(ps[0].x, ps[1].x), x1 = Math.max(ps[0].x, ps[1].x), y0 = Math.min(ps[0].y, ps[1].y), y1 = Math.max(ps[0].y, ps[1].y);
    assert.ok(x0 >= 0.5 * v.k - 1e-6 && w - x1 >= 0.5 * v.k - 1e-6 && y0 >= v.k - 1e-6 && h - 40 - y1 >= 2 * v.k - 1e-6);
    near(x0 - 0.5 * v.k, w - x1 - 0.5 * v.k); near(y0 - v.k, h - 40 - y1 - 2 * v.k);
    assert.equal(v.turned, turn > 0 && h > w);
    const p = v.world(v.at(5, 7)); near(p.x, 5); near(p.y, 7);
    assert.ok(v.at(5, 7, 1).y < v.at(5, 7).y, 'up is up');
  }
});

test('what a view draws with agrees with where it says things are', () => {
  for (const v of [new View(3, 10, 20), new View(3, 10, 20, true)]) {
    let m: number[] = [];
    v.apply({ setTransform: (...n: number[]) => { m = n; } } as unknown as CanvasRenderingContext2D);
    const [a, b, c, d, e, f] = m, p = v.at(4, 7);
    near(a * 4 + c * 7 + e, p.x); near(b * 4 + d * 7 + f, p.y);
  }
});

test('a camera starts on its target, keeps up the same at any frame rate, and cuts when far', () => {
  const run = (n: number) => { const c = new Camera(); c.follow({ x: 0, y: 0 }, 0); for (let i = 0; i < n; i++) c.follow({ x: 10, y: 0 }, 1 / n, { rate: 3 }); return c.x; };
  near(run(30), run(144));
  const c = new Camera();
  c.follow({ x: 50, y: 9, k: 4 }, 0.016); assert.deepEqual([c.x, c.y, c.k], [50, 9, 4]);
  c.follow({ x: 99, y: 9 }, 0.016, { jump: 20 }); assert.equal(c.x, 99);
  c.follow({ x: 100, y: 9 }, 0.016); assert.ok(c.x > 99 && c.x < 100);
  c.cut(); c.follow({ x: 0, y: 0 }, 0.016); assert.equal(c.x, 0);
  const p = c.view({ w: 200, h: 100 }).at(0, 0); near(p.x, 100); near(p.y, 50);
});

test('looking ahead is capped, and a camera keeps inside the world or the middle of a small one', () => {
  const p = ahead({ x: 0, y: 0, vx: 30, vy: 40 }, 1, 5); near(p.x, 3); near(p.y, 4);
  const box = { x: 0, y: 0, w: 100, h: 10 };
  assert.deepEqual(within({ x: 0, y: 0 }, { w: 200, h: 200 }, 10, box), { x: 10, y: 5 });
  assert.deepEqual(within({ x: 99, y: 0 }, { w: 200, h: 200 }, 10, box), { x: 90, y: 5 });
});

test('smoothing turns the short way, ignores jumps, and never runs more than a tick ahead', () => {
  const a = glideAngle(3, -3, 5, 0.1); assert.ok(a > 3 && a < 2 * Math.PI - 3);
  near(glide(glide(0, 1, 4, 0.1), 1, 4, 0.1), glide(0, 1, 4, 0.2));
  assert.deepEqual(mixPoint({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.5), { x: 2, y: 0 });
  assert.deepEqual(mixPoint({ x: 0, y: 0 }, { x: 4, y: 0 }, 0.5, 1.5), { x: 4, y: 0 });
  const o = new Owed(0.1);
  near(o.frame(0.04), 0.04); near(o.frame(1), 0.1); o.tick(); near(o.frame(0.02), 0.02);
});

test('particles keep to their cap and their lives, and stay on the floor', () => {
  const p = new Particles({ max: 50, floor: true });
  p.burst({ x: 0, y: 0 }, 80, ['#fff', '#000'], { speed: 5, up: 3, gravity: 9, life: 1 });
  assert.equal(p.bits.length, 50);
  p.step(0.4);
  for (let i = 0; i < 4; i++) { p.step(0.1); for (const b of p.bits) assert.ok(b.z >= 0 && b.age < b.life); }
  p.step(2); assert.equal(p.bits.length, 0);
  p.add({ x: 1, y: 1, drag: 100, vx: 5, life: 9 }); p.step(0.5); assert.equal(p.bits[0].vx, 0, 'drag never flings it back');
});

test('floating words keep to their cap and stack, shakes fade, and a flash ends', () => {
  const f = new Floats({ max: 3, stack: 1, size: 0.5 });
  for (let i = 0; i < 5; i++) f.add('hi', 0, 0, { at: 1 });
  assert.equal(f.list.length, 3); assert.equal(new Set(f.list.map(q => q.z)).size, 3);
  const s = new Shake();
  s.hit(0.5); s.hit(0.2); near(s.left, 0.5);
  const o = s.step(0.1, 2); assert.ok(Math.abs(o.x) <= 0.4 && Math.abs(o.y) <= 0.4);
  s.step(1); assert.deepEqual(Object.values(s.step(0)).map(Math.abs), [0, 0, 0]);
  const b = new Flash();
  assert.ok(!b.on(0)); b.say('Go!', '', '#fff', 1, 5);
  assert.ok(b.on(5.9) && !b.on(6)); assert.ok(b.pop(5) > 1); assert.equal(b.pop(5.5), 1);
});
