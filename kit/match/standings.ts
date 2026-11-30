/** Best first, by the first of `keys` in which two differ. Higher is better. */
export function ranked<T>(list: readonly T[], ...keys: ((t: T) => number)[]): T[] { return [...list].sort((a, b) => compare(a, b, keys)); }
function compare<T>(a: T, b: T, keys: ((t: T) => number)[]) {
  for (const k of keys) { const x = k(a), y = k(b); if (x !== y) return x > y ? -1 : 1; }
  return 0;
}
/** Everyone tied for best, in the order given. Nobody, if there is nobody. */
export function leaders<T>(list: readonly T[], ...keys: ((t: T) => number)[]): T[] {
  let best: T[] = [];
  for (const t of list) { const c = best.length ? compare(t, best[0], keys) : -1; if (c < 0) best = [t]; else if (!c) best.push(t); }
  return best;
}
/** Where `t` came, from 1. Those level share a place. */
export const placeOf = <T>(list: readonly T[], t: T, ...keys: ((t: T) => number)[]) => 1 + list.filter(o => compare(o, t, keys) < 0).length;

export type Words = { win?: (a: string) => string; pair?: (a: string, b: string) => string; tie?: (n: number) => string; none?: string };
/** The headline. Anyone without a name has left, and isn't counted. */
export function outcome(names: readonly string[], { win = a => `${a} wins!`, pair = (a, b) => `${a} and ${b} tie!`, tie = n => `${n}-way tie!`, none = 'Nobody wins!' }: Words = {}) {
  const [a, b, ...more] = names.filter(Boolean);
  return a === undefined ? none : b === undefined ? win(a) : !more.length ? pair(a, b) : tie(more.length + 2);
}
