import * as P from './physics.ts';
import type * as T from './track.ts';
import { TICK } from '../../shared/protocol.ts';
import { Ahead } from '../../kit/net/ahead.ts';

export type Ran = P.Car & P.Control;
/** `at` says what is being raced, and by what rules, at the moment. */
export const predict = (me: number, at: () => { track: T.Track; rules: P.Rules }) => new Ahead({
  step(cars: Ran[], mine: P.Control, t) {
    const { track, rules } = at(), by = new Map(cars.map(c => [c.id, c]));
    // Once we are home the server drives for us.
    return P.step(track, cars, id => (id === me && !by.get(id)!.done ? mine : by.get(id) ?? P.IDLE), t, TICK, rules);
  },
  smooth: { axes: ['x', 'y', 'z', 'a'], angles: ['a'], jump: 6, rate: 11 },
  shown: c => !c.out,
});
