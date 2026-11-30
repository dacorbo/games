// How robots are numbered, the same on both sides.
import { SPECTATOR } from '../shared/protocol.ts';
import { shuffle } from './math.ts';

// People are numbered from 1 and 0 is nobody, so robots go down from -1, stepping over SPECTATOR.
/** The id of robot `n`, from 0. */
export const robotId = (n: number) => (-1 - n > SPECTATOR ? -1 - n : -2 - n);
/** Which robot that is, from 0. */
export const robotOf = (id: number) => (id > SPECTATOR ? -1 - id : -2 - id);
export const isRobot = (id: number) => id < 0 && id !== SPECTATOR;
/** For sorting ties: people as they joined, then robots as they were made. */
export const byId = (a: { id: number }, b: { id: number }) => +(a.id < 0) - +(b.id < 0) || Math.abs(a.id) - Math.abs(b.id);
/** A robot's name by its id alone, so browsers needn't be told it. */
export const robotName = (names: readonly string[], id: number) => names[robotOf(id) % names.length];
/** A name nobody has yet, for a game that tells browsers its robots' names. */
export const freeName = (names: readonly string[], taken: readonly string[], random?: () => number) =>
  (random ? shuffle(names, random) : names).find(n => !taken.includes(n)) ?? `Robot ${taken.length + 1}`;
