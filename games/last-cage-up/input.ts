// What browsers send. Only the server may import this.
import * as V from '../../kit/validate.ts';

const { seq, step, flag } = V;
export const read = V.message({ seq, dx: step, dy: step, ram: flag, dump: flag, dyn: flag });
export type Input = V.Parsed<typeof read>;
