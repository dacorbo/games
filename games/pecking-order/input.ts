import { z } from 'zod';
import { BRUSHES, MAX_POINTS } from './edit.ts';
import * as V from '../../kit/validate.ts';

/** Where a stroke may go is for `edit.ts` to say. */
const line = { brush: V.oneOf(BRUSHES), pts: z.array(z.tuple([V.finite, V.finite])).max(MAX_POINTS) }, lap = V.finite;
export const read = V.messages({
  run: { seq: V.seq, dx: V.step, dy: V.step, f: V.flag },
  draft: { ...line, x: V.finite, y: V.finite },
  place: { ...line, lap },
  undo: { lap },
  done: { lap },
  cluck: {},
});
export type Input = V.Parsed<typeof read>;
