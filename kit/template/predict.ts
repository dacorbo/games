import * as P from './physics.ts';
import type { Squirrel } from './rules.ts';
import { TICK } from '../../shared/protocol.ts';
import { Ahead } from '../../kit/net/ahead.ts';

/** Everybody, run ahead on our own controls and whatever the others were last seen doing. */
export const predict = (me: number) => new Ahead({
  step(all: Squirrel[], mine: P.Control) { const by = new Map(all.map(s => [s.id, s])); return P.step(all, id => (id === me ? mine : by.get(id)!), TICK); },
  smooth: { axes: ['x', 'y'], jump: 2.5, rate: 11 },
});
