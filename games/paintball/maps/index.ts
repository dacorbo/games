import type { World } from '../world.ts';
import { MAP_NAMES } from '../rules.ts';
import { oldTown } from './old-town.ts';
import { redRockQuarry } from './red-rock-quarry.ts';
import { fortPaintball } from './fort-paintball.ts';
import { millCreek } from './mill-creek.ts';

/** An id, as used in View.map and the `map` setting, is a place in this list. */
export const MAPS: { name: string; build: () => World }[] = [oldTown, redRockQuarry, fortPaintball, millCreek].map((build, i) => ({ name: MAP_NAMES[i], build }));
const built = new Map<number, World>();
/** The finished map, built once. Never change it. */
export function worldOf(id: number): World {
  const w = built.get(id) ?? MAPS[id].build();
  built.set(id, w);
  return w;
}
