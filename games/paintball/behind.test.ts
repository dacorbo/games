import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BEHIND, FACING, FIRST, VIEWS, aimedAt, place, roomFor } from './behind.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { EYE } from './rules.ts';
import { overlaps } from './world.ts';

test('the camera is never in a wall, wherever someone comes in and whichever way they look', () => {
  for (let m = 0; m < MAPS.length; m++) {
    const w = worldOf(m);
    for (const q of [...w.spawns, ...w.scattered]) for (let i = 0; i < 16; i++) for (const pitch of [-1.5, -0.5, 0, 0.5, 1.5]) for (const view of [BEHIND, FACING]) {
      const eye = { x: q.x, y: q.y + EYE, z: q.z, yaw: i * Math.PI / 8, pitch }, at = { ...eye };
      place(w, eye, view, roomFor(w, eye, view), at);
      assert.ok(!overlaps(w, at.x - 0.05, at.y - 0.05, at.z - 0.05, at.x + 0.05, at.y + 0.05, at.z + 0.05), `${VIEWS[view]} on map ${m} ${JSON.stringify(eye)}`);
    }
  }
});
test('third person is behind you, and the other looks back at you', () => {
  const w = worldOf(0), eye = { x: 0, y: 60, z: 0, yaw: 0, pitch: 0 }, at = { ...eye };
  const back = roomFor(w, eye, BEHIND);
  place(w, eye, BEHIND, back, at);
  assert.ok(back > 2 && at.z > 2 && at.x > 0 && at.yaw === 0);
  place(w, eye, FACING, roomFor(w, eye, FACING), at);
  assert.ok(at.z < -2 && at.yaw === Math.PI);
  place(w, eye, FIRST, 0, at);
  assert.deepEqual(at, eye);
});
test('the crosshair goes on whoever a ball would hit', () => {
  const w = worldOf(0), eye = { x: 0, y: 60, z: 0, yaw: 0, pitch: 0 };
  const hit = aimedAt(w, eye, [{ id: 2, x: 0, y: 59, z: -10, crouch: false }]);
  assert.ok(Math.abs(hit.z + 9.6) < 0.5 && Math.abs(hit.x) < 1e-6);
  assert.ok(aimedAt(w, eye, []).z < -20);
});
