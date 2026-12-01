import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Director, MOST, type Subject } from './director.ts';

const HOOP = { x: 0, y: 50, z: 0, yaw: 0 }, at = (id: number, n: number, x = 400, on = true): Subject => ({ id, n, x, y: 50, z: 0, on });
test('it starts with whoever has most, and moves on in time', () => { const d = new Director(), all = [at(1, 2), at(-1, 9), at(2, 6)]; d.watch(all, HOOP, 10); assert.equal(d.who, -1); assert.ok(!d.watch(all, HOOP, 12)); d.watch(all, HOOP, 10 + MOST + 1); assert.equal(d.who, 2); });
test('it goes where something happened, but not too soon', () => { const d = new Director(), all = [at(1, 2), at(2, 6)]; d.watch(all, HOOP, 10); d.happened(1); d.watch(all, HOOP, 11); assert.equal(d.who, 2); d.happened(1); d.watch(all, HOOP, 14); assert.equal(d.who, 1); });
test('it shows the hoop when a full line nears it', () => { const d = new Director(); d.watch([at(1, 8)], HOOP, 10); d.watch([at(1, 8, 100)], HOOP, 14); assert.ok(d.hoop); d.watch([at(1, 0, 100)], HOOP, 20); assert.ok(!d.hoop); });
test('the viewer can choose, and let it choose again', () => { const d = new Director(), all = [at(1, 2), at(2, 6), at(-1, 1)]; d.watch(all, HOOP, 10); d.step(all, 1); assert.equal(d.who, -1); d.happened(1); d.watch(all, HOOP, 60); assert.equal(d.who, -1); d.step(all, 1); assert.equal(d.who, 1); d.free(); d.watch(all, HOOP, 61); assert.equal(d.who, 2); });
test('it copes with whoever it watched leaving, and with nobody', () => { const d = new Director(); d.watch([at(1, 2), at(2, 6)], HOOP, 10); assert.ok(d.watch([at(1, 2, 400, false)], HOOP, 11)); assert.equal(d.who, 1); d.watch([], HOOP, 12); assert.equal(d.who, 0); d.step([], 1); });
