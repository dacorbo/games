// What the server and this page say to each other, as text.
import type { ClientMsg, ServerMsg } from '../protocol.ts';

/** What to do with each kind of message. Each is given its own kind, and none can be left out. */
export type Handlers = { [T in ServerMsg['t']]: (m: Extract<ServerMsg, { t: T }>) => void };
export function receive(data: string, on: Handlers) {
  const m = JSON.parse(data) as ServerMsg;
  // A server newer than this page may say things it doesn't know.
  if (Object.hasOwn(on, m.t)) (on[m.t] as (m: ServerMsg) => void)(m);
}
export const write = (m: ClientMsg) => JSON.stringify(m);
