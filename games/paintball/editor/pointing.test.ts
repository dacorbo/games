import assert from 'node:assert/strict';
import test from 'node:test';
import { History, carry, duplicate, type Doc } from './doc.ts';
import { WheelKind, around, combine, hull, takes, touches, type Pt } from './pointing.ts';

const diamond: Pt[] = hull([[0, -5], [5, 0], [0, 5], [-5, 0], [0, 0]]);
test('a marquee takes what it touches, but not what it is drawn within', () => {
  assert.equal(diamond.length, 4);
  assert.ok(touches(diamond, [-1, -1, 1, 1]));
  assert.ok(!touches(diamond, [4, 4, 6, 6])); // their bounds overlap, they don't
  assert.ok(around(diamond, [-1, -1, 1, 1]));
  assert.ok(!takes([diamond], [-1, -1, 1, 1]));
  assert.ok(takes([diamond], [-9, -9, 9, 9]) && takes([diamond], [3, -1, 9, 1]));
});
test('Shift adds and Ctrl takes away', () => {
  assert.deepEqual(combine([1, 2], [2, 3], 'set'), [2, 3]);
  assert.deepEqual(combine([1, 2], [2, 3], 'add'), [1, 2, 3]);
  assert.deepEqual(combine([1, 2], [2, 3], 'take'), [1]);
});
test('a wheel is told from a trackpad, even in a fast flick', () => {
  const w = (deltaY: number, wheelDeltaY: number | undefined, timeStamp: number, deltaX = 0) => ({ deltaX, deltaY, deltaMode: 0, timeStamp, wheelDeltaY });
  const k = new WheelKind();
  assert.ok(!k.mouse(w(4, -12, 0)));
  assert.ok(!k.mouse(w(80, -240, 16)));
  assert.ok(!k.mouse(w(40, -120, 900)));
  assert.ok(k.mouse(w(100, -120, 2000)));
  assert.ok(k.mouse(w(4.000244140625, -120, 4000)));
  assert.ok(k.mouse(w(100, undefined, 6000)));
});
test('a cancelled grab leaves nothing behind, not even its copy', () => {
  const doc: Doc = { level: { name: 'T', w: 40, d: 40, pieces: [{ piece: 'hill-zone', x: 0, z: 0 }] }, sel: [0] }, h = new History(doc);
  h.apply(d => duplicate(d, d.sel, 0, 0), 'grab');
  h.apply(d => carry(d, [{ i: 1, x: 0, z: 0, y: undefined, on: 1, digs: false }], 3, 2, 0.5), 'grab');
  assert.deepEqual(h.now.level.pieces[1], { piece: 'hill-zone', x: 3, z: 2, y: 1.5 });
  h.drop('grab');
  assert.equal(h.now, doc);
  assert.ok(!h.canUndo && !h.canRedo);
  h.drop('grab');
  assert.equal(h.now, doc);
});
