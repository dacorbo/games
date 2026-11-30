// Reads what browsers send. Only the server may import this: Zod is far too big for a browser, which wants `import type` at most.
import { z } from 'zod';

// ---- fields ----
/** Any field, or none. Zod refuses a message outright if a field without `optional` isn't there. */
const any = z.unknown().optional();
// The first few forgive: a field that is wrong counts as not pressed, as losing the whole message would lose a tick of movement.
/** A key or D-pad: -1, 0 or 1, and 0 if it is anything else. */
export const step = any.transform((v): number => (v === 1 || v === -1 ? v : 0));
/** -1 to 1, and 0 if it is anything else, to the nearest `1 / per`. */
export const axis = (per: number) => any.transform(v => (typeof v === 'number' && v >= -1 && v <= 1 ? Math.round(v * per) / per : 0));
/** The same, but too far counts as all the way. */
export const stick = (per: number) => any.transform(v => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(-1, Math.min(1, v)) * per) / per : 0));
/** Only true is true. */
export const flag = any.transform(v => v === true);
/** Which way they point, or null if they don't. */
export const aim = any.transform(v => (typeof v === 'number' && Number.isFinite(v) ? v : null));
// The rest refuse: without them the message means nothing.
/** Counts inputs. The Inbox judges whether it is in order. */
export const seq = z.int();
/** Someone's or something's id. */
export const id = z.int();
/** One of `n` things, from 0. */
export const index = (n: number) => z.int().min(0).max(n - 1);
/** Exactly -1, 0 or 1. */
export const dir = z.custom<number>(v => v === -1 || v === 0 || v === 1);
export const finite = z.number();
/** Any number, brought within range. */
export const within = (lo: number, hi: number) => z.number().transform(v => Math.max(lo, Math.min(hi, v)));
/** One of these words. */
export const oneOf = <const T extends readonly [string, ...string[]]>(words: T) => z.enum(words);
/** Something typed: no control characters, not blank, and cut to length. */
export const text = (most: number) => z.string().transform(s => s.replace(/[\p{C}]/gu, '').trim().slice(0, most)).refine(s => s !== '');
/** For a game that reads a field itself, such as packed controls. */
export const raw = any;

// ---- messages ----
type Shape = Record<string, z.ZodType>;
type Out<S extends Shape> = { [K in keyof S]: z.output<S[K]> };
export type Parse<T> = (data: unknown) => T | null;
/** What a parser makes: `export type Input = Parsed<typeof read>`. */
export type Parsed<P> = P extends Parse<infer T> ? T : never;

function reader(schema: z.ZodType): Parse<any> {
  return data => {
    // Straight to the part that checks. safeParse would also write an error for each bad message, at four times the cost, for nobody to read.
    try { const r = schema._zod.run({ value: data, issues: [] }, { async: false }); return r instanceof Promise || r.issues.length ? null : r.value; }
    catch { return null; } // only something that didn't come from JSON could
  };
}
const plain = (data: unknown): data is Record<string, unknown> => !!data && typeof data === 'object' && !Array.isArray(data);

/** One kind of message. Fields it doesn't list are left out. Make it once, outside any function: building a schema is slow. */
export function message<S extends Shape>(shape: S): Parse<Out<S>> {
  const read = reader(z.object(shape));
  return data => (plain(data) ? read(data) : null);
}
/** Several kinds, told apart by `a`. Only the one it claims to be is tried. */
export function messages<M extends Record<string, Shape>>(kinds: M): Parse<{ [A in keyof M & string]: Out<{ a: z.ZodLiteral<A> } & M[A]> }[keyof M & string]> {
  const by = new Map(Object.entries(kinds).map(([a, shape]) => [a, reader(z.object({ a: z.literal(a), ...shape }))]));
  return data => {
    try { return plain(data) ? by.get(data.a as string)?.(data) ?? null : null; }
    catch { return null; }
  };
}
