import test from 'node:test';
import assert from 'node:assert/strict';
import { Kit } from './kit.ts';
import { GROUPS, PIECES } from './pieces/index.ts';

for (const p of PIECES) test(`${p.name} builds, at every end of every number and with every choice`, () => {
  const build = (v?: Record<string, unknown>) => { const k = new Kit({ name: p.name, w: 100, d: 100 }); p.build(k, v); if (p.id !== 'hill-zone') k.zone(40, 0, 40, 3, 3); return k.done(); };
  build();
  for (const [key, f] of Object.entries(p.fields)) {
    const all = f.kind === 'number' ? [f.min, f.max] : f.kind === 'choice' ? f.of : f.kind === 'yes' ? [true, false] : [];
    for (const v of all) {
      let w;
      // A house may have no wall free for stairs, and says so.
      try { w = build({ [key]: v }); } catch (e) { assert.match(String(e), /No wall for stairs/); continue; }
      for (const b of w.boxes) assert.ok(b.x1 > b.x0 && b.y1 > b.y0 && b.z1 > b.z0, `${key} ${v} turns a box inside out`);
    }
  }
});
test('every group has pieces', () => { for (const g of GROUPS) assert.ok(PIECES.some(p => p.group === g), g); });
