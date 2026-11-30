import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from './validate.ts';
import { defineGame, deliver } from './game.ts';

const JUNK: unknown[] = [undefined, null, 0, 1, -1, 2, 0.04, -0.26, 1.0001, -7, NaN, Infinity, -Infinity, 1e300, '', '1', 'left', true, false, [], [1], {}, { x: 1 }, () => 1, Symbol('s'), 10n, 2 ** 53, 1.5];
const read = V.messages({ run: { seq: V.seq, st: V.axis(16), x: V.stick(10), dx: V.step, gas: V.flag, aim: V.aim }, honk: {}, pick: { lap: V.seq, slot: V.index(8) } });

test('a field that forgives gives what the games gave by hand', () => {
  const unit = (v: unknown) => (typeof v === 'number' && v >= -1 && v <= 1 ? Math.round(v * 16) / 16 : 0);
  const axis = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, Math.round(v * 10) / 10)) : 0);
  const hundredths = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100 : 0);
  const one = V.message({ st: V.axis(16), x: V.stick(10), y: V.stick(100), dx: V.step, gas: V.flag, aim: V.aim });
  for (const v of [...JUNK, ...Array.from({ length: 200 }, (_, i) => i / 70 - 1.4)]) {
    const want = { st: unit(v), x: axis(v), y: hundredths(v), dx: v === 1 || v === -1 ? v : 0, gas: v === true, aim: Number.isFinite(v) ? v : null };
    assert.deepEqual(one({ st: v, x: v, y: v, dx: v, gas: v, aim: v }), want);
  }
  assert.deepEqual(one({}), { st: 0, x: 0, y: 0, dx: 0, gas: false, aim: null });
});
test('a field that refuses costs the message', () => {
  const ok = { a: 'run', seq: 5, st: 0.5, x: 0, dx: 1, gas: true, aim: 1 };
  assert.deepEqual(read(ok), ok);
  for (const v of JUNK) assert.equal(read({ ...ok, seq: v }) !== null, Number.isSafeInteger(v), String(v));
  for (const v of JUNK) assert.equal(read({ a: 'pick', lap: 1, slot: v }) !== null, v === 0 || v === 1 || v === 2, String(v));
  const d = V.message({ d: V.dir, w: V.within(-1, 1), f: V.finite, k: V.oneOf(['hedge', 'mud']) });
  assert.deepEqual(d({ d: -1, w: 9, f: 1e9, k: 'mud' }), { d: -1, w: 1, f: 1e9, k: 'mud' });
  for (const v of JUNK) {
    assert.equal(d({ d: v, w: 0, f: 0, k: 'mud' }) !== null, v === 0 || v === 1 || v === -1);
    assert.equal(d({ d: 0, w: v, f: 0, k: 'mud' }) !== null, Number.isFinite(v));
    assert.equal(d({ d: 0, w: 0, f: v, k: 'mud' }) !== null, Number.isFinite(v));
    assert.equal(d({ d: 0, w: 0, f: 0, k: v }), null);
  }
});
test('typed text is cleaned, cut, and never blank', () => {
  const t = V.message({ text: V.text(5) });
  assert.deepEqual(t({ text: ' \u0007he​llo there ' }), { text: 'hello' });
  for (const v of ['', '  ', '\u0000\u0001', ...JUNK.filter(j => typeof j !== 'string')]) assert.equal(t({ text: v }), null);
});
test('only the kinds there are get through, and nothing throws', () => {
  for (const v of JUNK) { assert.equal(read(v), null); assert.equal(read({ a: v }), null); }
  for (const a of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.equal(read({ a }), null);
  assert.equal(read(JSON.parse('{"a":"nope","__proto__":{"a":"honk"}}')), null);
  assert.equal(read({ get a(): string { throw new Error(); } }), null);
  assert.equal(read({ a: 'run', get seq(): number { throw new Error(); } }), null);
  assert.equal(read(Object.assign([], { a: 'honk' })), null);
  const loop: Record<string, unknown> = { a: 'honk' }; loop.loop = loop;
  assert.deepEqual(read(loop), { a: 'honk' }); // and what it doesn't list is left out
});

type Input = V.Parsed<typeof read>;
test('a game parses before its match sees anything, and an older game still takes it raw', () => {
  const got: unknown[] = [];
  const GAME = defineGame<Record<'laps', number>, { t: number }, { ack: number }, Input>({ id: 'x', name: 'X', tagline: '', about: '', players: [1, 8], settings: {} });
  const game = GAME.server({
    input: read,
    start: ctx => ({ tick() {}, input: (_id, i) => { got.push(i.a === 'run' ? i.st : i.a); }, join() {}, leave() {}, remove() {}, view: () => ({ t: ctx.settings.laps }), viewFor: () => ({ ack: 0 }), result: null }),
  });
  const m = game.start({ players: () => [], settings: { laps: 3 }, music: null! });
  assert.deepEqual(m.view(), { t: 3 });
  for (const i of [null, { a: 'nope' }, { a: 'run', seq: 'x' }, { a: 'run', seq: 1, st: 9 }, { a: 'honk' }]) deliver(game, m, 1, i);
  assert.deepEqual(got, [0, 'honk']);
  const old: unknown[] = [];
  deliver({}, { input: (_, d) => { old.push(d); } }, 1, { a: 'nope' });
  assert.deepEqual(old, [{ a: 'nope' }]);
});
