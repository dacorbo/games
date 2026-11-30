import * as V from '../../kit/validate.ts';
import { KINDS } from './rules.ts';

export const read = V.messages({
  claim: { lot: V.id, kind: V.oneOf(KINDS) },
  bid: { lot: V.id, n: V.finite }, // 0 passes
  ready: { lot: V.id },
  here: {}, // awake again
});
export type Input = V.Parsed<typeof read>;
