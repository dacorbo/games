import test from 'node:test';
import assert from 'node:assert/strict';
import type { Problem } from '../judge.ts';
import { buildLevel, type Level } from '../level.ts';
import { MAPS } from '../maps/index.ts';
import { Checker, exportNote, grouped, onStorey, pieceAt, pins, storeyAt, type Ask, type Reply } from './check.ts';

test('a height is on the storey the plan shows it on', () => {
  assert.deepEqual([-3, -0.5, 0, 1.2, 2.4, 3, 5.4, 6.2].map(storeyAt), ['under', 'under', 'ground', 'ground', 'ground', 'up', 'up', 'top']);
  assert.ok(onStorey({ x: 0, y: -3, z: 0 }, 'top'));
  assert.ok(!onStorey({ x: 0, y: -3, z: 0 }, 'ground'));
});

const at = (x: number, z: number, y = 0) => ({ x, y, z });
const P: Problem[] = [
  { check: 'written', text: 'w', at: at(1, 1) }, { check: 'walker', text: 'a', at: at(5, 5) }, { check: 'sight', text: 'b', at: at(2, 2) },
  { check: 'sight', text: 'c', at: at(2.01, 2) }, { check: 'storeys', text: 'd' },
];
test('problems are grouped by check in the order they run, leaving the faults list its own', () => {
  assert.deepEqual(grouped(P).map(g => [g.check, g.list.map(p => p.text).join('')]), [['sight', 'bc'], ['storeys', 'd'], ['walker', 'a']]);
  assert.deepEqual(pins(P).map(p => p.list.map(q => q.text).join('')), ['a', 'bc']);
});

test('a problem at a spawn is at the piece that puts it there', () => {
  const l = MAPS[0].level, w = buildLevel(l), base = l.pieces.findIndex(p => p.piece === 'spawn-base');
  assert.ok(w.spawns.some(s => pieceAt(l, s) === base));
  for (const s of w.spawns) assert.ok(pieceAt(l, s) >= 0, `${s.x}, ${s.z}`);
  const marker: Level = { ...l, pieces: [...l.pieces, { piece: 'team-spawn', x: 3.3, z: -7.1 }] };
  assert.equal(pieceAt(marker, at(3.3, -7.1)), l.pieces.length);
  assert.equal(pieceAt(l, at(1000, 1000)), -1);
});

/** A checker with a worker that answers only when told to. */
function rig(wait = 5) {
  const asks: Ask[] = [];
  let hear: (r: Reply) => void = () => {}, made = 0, level: Level = { name: 'a', w: 10, d: 10, pieces: [] };
  const c = new Checker(h => { hear = h; made++; return { post: a => asks.push(a), stop: () => {} }; }, () => level, wait);
  return { c, asks, reply: (r: Reply) => hear(r), set: (l: Level) => { level = l; c.changed(); }, get level() { return level; }, made: () => made };
}
const later = (ms: number) => new Promise(r => setTimeout(r, ms));

test('a result is only ever shown for the level it is of', () => {
  const r = rig(), a = r.level;
  r.c.run();
  assert.equal(r.c.state().is, 'running');
  r.reply({ id: 1, progress: { doing: 'reach', done: 0.3 } });
  assert.deepEqual(r.c.state(), { is: 'running', progress: { doing: 'reach', done: 0.3 }, old: null });
  r.reply({ id: 1, problems: [], ms: 9 });
  assert.equal(r.c.state().is, 'done');
  assert.equal(exportNote(r.c.state()), null);
  const b = { ...a, pieces: [{ piece: 'crate', x: 0, z: 0 }] };
  r.set(b);
  const s = r.c.state();
  assert.equal(s.is, 'stale');
  assert.ok(s.is === 'stale' && s.old?.level === a && s.queued);
  assert.match(exportNote(s)!, /hasn’t been checked/);
  // Undoing back to what was checked is checked at once.
  r.set(a);
  assert.equal(r.c.state().is, 'done');
  r.c.stop();
});

test('a newer ask supersedes an older one, whose answer is ignored', () => {
  const r = rig(), a = r.level, b = { ...a, name: 'b' };
  r.c.run(); r.set(b); r.c.run();
  assert.deepEqual(r.asks.map(x => x.id), [1, 2]);
  assert.equal(r.made(), 1);
  r.reply({ id: 1, problems: [{ check: 'hill', text: 'old' }], ms: 1 });
  assert.equal(r.c.state().is, 'running');
  r.reply({ id: 2, problems: [{ check: 'hill', text: 'new' }], ms: 1 });
  const s = r.c.state();
  assert.ok(s.is === 'done' && s.done.problems[0].text === 'new');
  assert.match(exportNote(s)!, /1 problem with how it plays \(the hill\)/);
  // Nor is the old level taken as checked.
  r.set(a);
  assert.equal(r.c.state().is, 'stale');
  r.c.stop();
});

test('it checks by itself a little after the level stops changing, and not when told not to', async () => {
  const r = rig(20), a = r.level;
  for (let i = 0; i < 4; i++) { r.set({ ...a, name: `n${i}` }); await later(5); }
  assert.equal(r.asks.length, 0);
  await later(40);
  assert.equal(r.asks.length, 1);
  assert.equal(r.asks[0].level.name, 'n3');
  r.c.setAuto(false);
  r.set({ ...a, name: 'off' });
  await later(40);
  assert.equal(r.asks.length, 1);
  const s = r.c.state();
  assert.ok(s.is === 'stale' && !s.queued);
  r.c.run();
  assert.equal(r.asks.length, 2);
  r.c.stop();
});

test('only faults as written means it is left to the faults list', () => {
  const r = rig();
  r.c.run(); r.reply({ id: 1, problems: [{ check: 'written', text: 'x' }], ms: 1 });
  assert.equal(exportNote(r.c.state()), null);
  assert.deepEqual(grouped([{ check: 'written', text: 'x' }]), []);
  r.c.stop();
});
