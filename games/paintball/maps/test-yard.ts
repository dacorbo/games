// Every kit piece in one place, for tests. Not in the game.
import { C, Kit, door, win } from '../kit.ts';

export function testYard() {
  const k = new Kit({ name: 'Test Yard', w: 64, d: 60 });
  // Underground: a tunnel that turns, with a branch, a room, a gap and a crossing.
  k.path([[-28, -24], [-8, -24], [-8, -6], [10, -6]], { gaps: [], c: C.dirt });
  k.tunnel('x', -14, -20, -8, { ends: [0, 0], w: 2 });
  k.room(-24, -18, -18, -10);
  k.tunnel('z', 22, -28, -2, { ends: [1, 1], gaps: [[-16, -12]] });
  // Buildings.
  k.house(-25, -2, 9, 8, { fl: 2, r: 'flat', s: [door(1)], n: [door(1)], e: [door(1)], gaps: [['e', 0, 2]] });
  k.house(-25, 10, 8, 8, { fl: 3, w: [win()], e: [win()] });
  k.house(-25, 22, 8, 7, { r: 'flat', noHatch: true, e: [door()], gaps: [['e', 2, 1.4]] });
  k.ladder(-21, 24, 0, 3, 'e');
  k.house(-14, 10, 7, 6, { rc: C.blue });
  k.house(-14, 22, 10, 5.5, { r: 'flat', stair: 'n', n: [win()], s: [door()] });
  // A bridge from the first roof to a mesa with stairs.
  k.bridge('x', -18, 6, -2, 5.1);
  k.rock(-12.5, 0, 6, 6, 6);
  k.stairs(-8.8, 0, 5.7, 2, 12, 'n', C.stone);
  k.box(1.7, 6, 1.6, C.stone, -8.95, 0, -1.5);
  // Treehouses joined by a rope bridge.
  k.treehouse(2, 6, 's', [['e', 0, 1.6]]); k.treehouse(14, 6, 'n', [['w', 0, 1.6]]);
  k.rope('x', 6, 4.5, 11.5, 4.3, 0.5);
  k.tower(8, 16, 4, C.red, 'w'); k.tower(28, 24, 3, C.blue, 'n');
  // A creek with a bridge.
  k.dig(-2, 20, 20, 26, (_x, z) => z === 20 || z === 25 ? -0.5 : -1, '#dcc088');
  k.water(-2, 20, 20, 26, -0.6);
  k.bridge('z', 10, 0.3, 23, 8);
  // Props.
  k.crate(14, 14); k.crate(15.4, 14, 1.1); k.cover(24, 4, 3, 0.8); k.bush(28, 2); k.tree(28, 8, 1.2); k.pipe(16, 1, 8); k.stall(24, 8); k.logs(26, 14); k.cart(20, 12); k.cactus(16, 18);
  k.wheel(-29.6, 4, -2); k.wall('x', 25, 18, 6, 2.4, [door()], C.stone2); k.merlons('x', 24, 20.5, 6, 0); k.flag(29, 0, 19, C.blue); k.lamp(-25, 2.4, -2);
  // Only for crouching.
  k.box(4, 0.4, 2, C.steel, -2, 1.3, -18); k.off(4, 1.3, 0.3, C.steel, -2, 0, -19.2); k.off(4, 1.3, 0.3, C.steel, -2, 0, -16.8); k.box(1.2, 1.1, 2, C.steel, -4.6, 0, -18); 
  k.barrier(0.2, 2, 2, 4, 0, -20);
  k.zone(-12.5, 6, 0, 4, 4, { fx: 1.5, fz: 1.5 });
  k.stand(0, -20, -26); k.stand(1, 20, 26);
  for (let i = 0; i < 8; i++) { k.spawn(0, -29 + i * 2, -28); k.spawn(1, 14 + i * 2, 28); }
  return k.done();
}
