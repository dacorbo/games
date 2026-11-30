import * as V from '../../kit/validate.ts';

export const read = V.messages({ drive: { seq: V.seq, dx: V.stick(100), dy: V.stick(100), f: V.flag, j: V.flag } });
export type Input = V.Parsed<typeof read>;
