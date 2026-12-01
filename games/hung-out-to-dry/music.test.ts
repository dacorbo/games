import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAR, SECTION, notes, stepLen, type Mode } from '../../shared/music.ts';
import { FLIGHTS, TAXI } from './music.ts';
import { READY } from './rules.ts';

test('every song is whole', () => {
  for (const s of FLIGHTS) for (const p of s.parts) {
    assert.equal(p.chords.length, 8, s.name); assert.equal(p.lead.length, 8, s.name);
    for (const l of [...p.lead, p.bass, p.comp, p.kick, p.snare, p.hat]) assert.equal(l.length, BAR, `${s.name}: ${l}`);
    for (const l of p.lead) assert.match(l, /^[0-9a-f._]+$/);
  }
  for (const s of FLIGHTS) for (const i of s.order) assert.ok(s.parts[i], s.name);
});
test('every mode plays real notes, and the count in lasts as long as the countdown', () => {
  for (const mode of ['taxi', 'breeze', 'gale', 'homeward', 'becalmed'] as Mode[]) for (let seed = 0; seed < FLIGHTS.length; seed++) {
    const c = { mode, seed, start: 0, from: 0 }; let n = 0;
    for (let k = 0; k < (mode === 'breeze' || mode === 'gale' ? SECTION * 6 : 40); k++) for (const x of notes(c, k)) { n++; assert.ok(Number.isFinite(x.n) && x.d > 0 && x.g > 0 && x.n > 10 && x.n < 125, `${mode} ${JSON.stringify(x)}`); }
    assert.ok(n > 6, `${mode} ${n}`);
  }
  assert.ok(Math.abs(TAXI * stepLen({ mode: 'taxi', seed: 0 }) - READY) < 1e-9);
});
