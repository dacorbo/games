import * as V from '../../kit/validate.ts';

export const read = V.messages({
  run: { seq: V.seq, st: V.axis(16), gas: V.step, slide: V.flag, push: V.flag },
  honk: {},
});
export type Input = V.Parsed<typeof read>;
