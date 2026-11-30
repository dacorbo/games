import * as V from '../../kit/validate.ts';

const move = { d: V.index(4), t: V.finite };
const some = V.messages({ step: move, strike: move, block: move, pass: { b: V.id } });
export type Input = V.Parsed<typeof some> | { a: 'here' };
/** Anything at all says they are still there, so nothing is turned away. */
export const read: V.Parse<Input> = data => some(data) ?? { a: 'here' };
