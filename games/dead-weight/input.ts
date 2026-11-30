import * as V from '../../kit/validate.ts';

/** `g` counts presses of the grab key, so one can't be lost or counted twice. */
export const read = V.message({ seq: V.seq, dx: V.dir, dy: V.dir, g: V.seq });
export type Input = V.Parsed<typeof read>;
