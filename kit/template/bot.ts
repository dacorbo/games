import * as P from './physics.ts';
import type { Acorn, Squirrel } from './rules.ts';

const nearest = <T extends P.Spot>(to: P.Spot, list: readonly T[]) => list.reduce<T | undefined>((a, b) => (!a || P.apart(to, b) < P.apart(to, a) ? b : a), undefined);
/** What a robot does this tick. Also drives for anyone whose connection is down. */
export function think(me: Squirrel, all: readonly Squirrel[], acorns: readonly Acorn[]): P.Control {
  const loaded = nearest(me, all.filter(s => s.id !== me.id && s.carry > 0 && P.apart(me, s) < 2.2));
  const to = me.carry >= 2 ? P.home(me.slot) : loaded && !me.rest ? loaded : nearest(me, acorns) ?? P.home(me.slot);
  const d = P.apart(me, to);
  if (d < 0.1) return P.IDLE;
  return { dx: (to.x - me.x) / d, dy: (to.y - me.y) / d, dash: to === loaded };
}
