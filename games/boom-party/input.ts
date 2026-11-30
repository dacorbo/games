import * as V from '../../kit/validate.ts';

export const read = V.message({ seq: V.seq, dx: V.step, dy: V.step, a: V.flag, f: V.flag, aim: V.aim });
export type Input = V.Parsed<typeof read>;
