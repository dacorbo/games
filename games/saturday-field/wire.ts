// What browsers send, read by the server alone. The Inbox checks each packed control, so that one bad one doesn't lose the rest.
import * as V from '../../kit/validate.ts';

export const read = V.messages({ run: { k: V.raw } });
export type Input = V.Parsed<typeof read>;
