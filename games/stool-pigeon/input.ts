import * as V from '../../kit/validate.ts';
import { CALLS, TALK_MAX } from './rules.ts';

export const read = V.messages({
  move: { seq: V.seq, dx: V.within(-1, 1), dy: V.within(-1, 1), act: V.flag, wipe: V.flag },
  eye: { id: V.id }, // 0 to look away
  sing: { id: V.id },
  dirty: {},
  call: { n: V.index(CALLS.length) },
  talk: { text: V.text(TALK_MAX) },
});
export type Input = V.Parsed<typeof read>;
