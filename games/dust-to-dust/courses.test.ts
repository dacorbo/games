import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from './course.ts';
import * as P from './physics.ts';
import { steer } from './bot.ts';
import { courses } from './courses/index.ts';

for (const def of courses) {
  const c = C.build(def), onRamp = (x: number, lane: number) => c.ramps.some(r => r.lane === lane && x >= r.x - 1 && x <= r.x + r.len + 1);
  test(`${def.name}: no climb is too steep, and the grid and the end are clear`, () => {
    for (let lane = 0; lane < C.LANES; lane++) for (let x = 0; x < c.length + C.RUNOUT; x += 0.5) if (!onRamp(x, lane)) assert.ok(Math.abs(C.slope(c, x, lane)) < 0.7, `${x}/${lane}`);
    for (const f of [...c.features, ...c.ramps]) { assert.ok(f.x > C.START + 12 && f.x + f.len < c.length - 4, `${f.x}`); assert.ok(f.lane >= 0 && f.lane < C.LANES); }
    for (let i = 1; i < def.ground.length; i++) assert.ok(def.ground[i][0] > def.ground[i - 1][0]);
  });
  test(`${def.name}: routes meet the ground and never hide the lane behind them`, () => {
    for (const r of def.routes) for (const x of [r.line[0][0], r.line.at(-1)![0]]) for (const lane of r.lanes) assert.ok(Math.abs(C.height(c, x, lane) - C.height(c, x + (x === r.line[0][0] ? -0.5 : 0.5), lane)) < 0.6, `${x}`);
    for (let lane = 1; lane < C.LANES; lane++) for (let x = 0; x < c.length; x += 0.5) if (!onRamp(x, lane)) assert.ok(C.height(c, x, lane) <= C.height(c, x, lane - 1) + 0.3, `${x}/${lane}`);
  });
  test(`${def.name}: every stretch has a lane without a hazard`, () => {
    for (let x = 0; x < c.length; x++) assert.ok([0, 1, 2, 3].some(lane => !c.features.some(f => f.lane === lane && f.kind !== 'petals' && x >= f.x - 1 && x <= f.x + f.len + 1)), `${x}`);
  });
  test(`${def.name}: someone who only holds the gas still arrives, in any lane`, () => {
    for (let lane = 0; lane < C.LANES; lane++) {
      const w: P.World = { cars: [P.newCar(1, c, C.START, lane)], coffins: [P.newCoffin(1)] };
      let t = 0;
      for (; t < 110 && w.cars[0].life === 'run'; t += 1 / 60) P.step(c, w, () => ({ dx: 1, dy: 0, f: false }), 1 / 60, { slide: 1, ram: true, catchUp: false });
      assert.equal(w.cars[0].life, 'in', `lane ${lane} got to ${w.cars[0].x}`);
    }
  });
  test(`${def.name}: eight drivers of every skill arrive in about a minute, most with a coffin`, () => {
    for (const skill of [0.1, 0.5, 0.95]) {
      const w: P.World = { cars: Array.from({ length: 8 }, (_, i) => P.newCar(i + 1, c, C.START - Math.floor(i / 4) * 6.5, i % 4)), coffins: Array.from({ length: 8 }, (_, i) => P.newCoffin(i + 1)) };
      let t = 0;
      for (; t < 110 && w.cars.some(q => q.life === 'run'); t += 1 / 60) {
        const k = new Map(w.cars.map(q => [q.id, steer(c, w, q, skill, t)]));
        P.step(c, w, id => k.get(id)!, 1 / 60, { slide: 1, ram: true, catchUp: true });
        for (const q of w.cars) assert.ok(q.z > C.height(c, q.x, q.lane) - 0.6 && Number.isFinite(q.x + q.z + q.a + q.b), `${q.x}`);
      }
      assert.ok(w.cars.every(q => q.life === 'in'), `${skill}: ${w.cars.filter(q => q.life === 'run').map(q => [q.x, q.lane])}`);
      assert.ok(t > 40 && t < 100, `${t}`);
      assert.ok(w.cars.filter(q => q.coffin).length >= 5);
    }
  });
}
