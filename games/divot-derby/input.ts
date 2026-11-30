import * as V from '../../kit/validate.ts';
import { TAUNTS } from './rules.ts';

export const read = V.messages({
  shot: { hole: V.finite, strokes: V.finite, angle: V.finite, power: V.within(0.02, 1) }, // which hole and stroke, so a late one can't count twice
  taunt: { n: V.index(TAUNTS.length) },
});
export type Input = V.Parsed<typeof read>;
