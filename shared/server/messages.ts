// Reads the outside of what browsers send. What is inside `input` is for its game to read.
import { z } from 'zod';
import { flag, id, message, raw } from '../../kit/validate.ts';
import { MAX_SIGNAL } from '../protocol.ts';

// These forgive. Something that isn't text counts as none, so that the answer is about the name or the code and not the message.
const word = raw.transform(v => (typeof v === 'string' ? v : ''));
const code = word.transform(s => s.toUpperCase());
const name = word.transform(s => s.replace(/[\p{C}]/gu, '').trim().slice(0, 14));
const kind = <T extends string, S extends Parameters<typeof message>[0]>(t: T, shape: S) => [t, message({ t: z.literal(t), ...shape })] as const;

const KINDS = [
  kind('join', { name, code, token: word.transform(s => s.slice(0, 64)), back: flag }),
  kind('watch', { code }),
  kind('pick', { game: raw, settings: raw }), // the room checks these, against the game's own lists
  kind('set', { key: raw, value: raw }),
  kind('host', { id: raw }),
  kind('reset', {}), kind('start', {}), kind('setup', {}), kind('leave', {}),
  kind('call', { on: flag, muted: flag }),
  kind('signal', { to: id, call: id, mine: id, data: z.string().max(MAX_SIGNAL) }),
  kind('input', { data: raw }),
  kind('sync', { at: z.number() }),
];
const by = new Map<unknown, (typeof KINDS)[number][1]>(KINDS);
/** Null for anything that isn't a message, or is one that means nothing. */
export function read(data: string) {
  let m: unknown;
  try { m = JSON.parse(data); } catch { return null; }
  return by.get((m as { t?: unknown } | null)?.t)?.(m) ?? null;
}
