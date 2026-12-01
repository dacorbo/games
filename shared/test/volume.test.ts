import assert from 'node:assert/strict';
import { test } from 'node:test';

const kept = new Map<string, string>();
let full = false;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new Error('full'); kept.set(k, v); },
} });
let n = 0;
/** The module as a page that has just loaded has it. */
const load = async (stored: Record<string, unknown> = {}) => {
  kept.clear(); full = false;
  for (const [k, v] of Object.entries(stored)) kept.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  return fresh();
};
const fresh = async () => await import(`../client/volume.ts?${n++}`) as typeof import('../client/volume.ts');
const both = (v: typeof import('../client/volume.ts')) => [v.volume('music'), v.volume('effects')];

test('each place keeps its own levels, across reloads', async () => {
  let v = await load();
  v.setVolume('music', 20, true); v.useVolume('golf'); assert.deepEqual(both(v), [50, 50]);
  v.setVolume('effects', 90, true); v.useVolume('lobby'); assert.deepEqual(both(v), [20, 50]);
  v = await fresh(); assert.deepEqual(both(v), [20, 50]);
  v.useVolume('golf'); assert.deepEqual(both(v), [50, 90]);
});
test('what was turned off before there were sliders stays off everywhere', async () => {
  let v = await load({ 'muted:music': '1', 'muted:effects': '0' });
  assert.deepEqual(both(v), [0, 50]);
  v.useVolume('golf'); assert.deepEqual(both(v), [0, 50]);
  v.toggleMute('music'); assert.deepEqual(both(v), [50, 50]);
  v = await fresh(); v.useVolume('golf'); assert.deepEqual(both(v), [50, 50]);
  assert.deepEqual(both(await load({ muted: '1' })), [0, 0]);
  assert.deepEqual(both(await load({ muted: '1', 'muted:effects': '0' })), [0, 50]);
});
test('bad levels are put right', async () => {
  for (const bad of ['{', 'null', '7', '[]', '{"music":"loud","back":3}']) assert.deepEqual(both(await load({ 'volume:lobby': bad })), [50, 50]);
  assert.deepEqual(both(await load({ 'volume:lobby': { music: 900, effects: -4 } })), [100, 0]);
});
test('turning one back on goes to where it was, not what a slider passed on its way down', async () => {
  const v = await load();
  v.setVolume('music', 70, true); v.setVolume('music', 30); v.setVolume('music', 0); v.setVolume('music', 0, true);
  v.toggleMute('music'); assert.equal(v.volume('music'), 70);
  v.toggleMute('music'); assert.equal(v.volume('music'), 0);
  const w = await fresh(); w.toggleMute('music'); assert.equal(w.volume('music'), 70);
});
test('where nothing can be stored, levels last until a reload', async () => {
  const v = await load();
  full = true;
  v.setVolume('music', 30, true); v.useVolume('golf'); v.useVolume('lobby');
  assert.equal(v.volume('music'), 30);
});
test('the middle changes nothing, and the top is four times as loud', async () => {
  const { gainOf } = await load();
  assert.deepEqual([0, 50, 100].map(gainOf), [0, 1, 4]);
});
