import * as V from '../../kit/validate.ts';
import { CORDS } from './rules.ts';

/** One end of a line, by the caller's number or the house's. */
const end = { on: V.oneOf(['call', 'house']), id: V.id };
export const read = V.messages({ plug: { ...end, cord: V.index(CORDS.length) }, pull: end });
export type Input = V.Parsed<typeof read>;
