import type { World } from '../world.ts';
import { buildLevel, type Level } from '../level.ts';
import oldTown from '../levels/old-town.json' with { type: 'json' };
import redRockQuarry from '../levels/red-rock-quarry.json' with { type: 'json' };
import fortPaintball from '../levels/fort-paintball.json' with { type: 'json' };
import millCreek from '../levels/mill-creek.json' with { type: 'json' };
import castleCreek from '../levels/castle-creek.json' with { type: 'json' };

/** An id, as used in View.map and the `map` setting, is a place in this list. Its names are in the order of MAP_NAMES. */
export const MAPS: { name: string; level: Level }[] = ([oldTown, redRockQuarry, fortPaintball, millCreek, castleCreek] as Level[]).map(level => ({ name: level.name, level }));
const built = new Map<number, World>();
/** The finished map, built once. Never change it. */
export function worldOf(id: number): World {
  const w = built.get(id) ?? buildLevel(MAPS[id].level);
  built.set(id, w);
  return w;
}
