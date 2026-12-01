import * as V from '../../kit/validate.ts';

// Only match.ts may import this, as it brings Zod along. Everything else gets the type from rules.ts.
export const read = V.message({ seq: V.seq, x: V.stick(64), y: V.stick(64), boost: V.flag, fire: V.flag, roll: V.flag });
export type Input = V.Parsed<typeof read>;
