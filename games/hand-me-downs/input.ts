import * as V from '../../kit/validate.ts';
import { MAX_PLAYERS } from '../../shared/protocol.ts';

const ride = { lap: V.finite, slot: V.index(MAX_PLAYERS) };
export const read = V.messages({
  run: { seq: V.seq, x: V.stick(10), y: V.step, d: V.flag },
  honk: {},
  look: ride,
  pick: ride,
});
export type Input = V.Parsed<typeof read>;
