export { random as seeded } from '../shared/music.ts';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
export const mod = (v: number, n: number) => ((v % n) + n) % n;
/** The shortest way from `b` to `a` round a loop. */
export const gap = (a: number, b: number, len: number) => mod(a - b + len / 2, len) - len / 2;
/** An angle, or the difference between two, as the short way round. */
export const turn = (a: number) => gap(a, 0, Math.PI * 2);
/** The same by way of sine and cosine. They differ in the last digit, so physics tuned with one keeps it. */
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Moves `v` by no more than `by`. */
export const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
/** To thousandths, or however many parts are given. */
export const round = (n: number, per = 1000) => Math.round(n * per) / per;
/** A copy with every number in it rounded. Not for anything inside another object. */
export function tidy<T extends object>(o: T, per = 1000): T {
  const out = { ...o } as Record<string, unknown>;
  for (const k in out) { const v = out[k]; if (typeof v === 'number') out[k] = Math.round(v * per) / per; }
  return out as T;
}
export function shuffle<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const pick = <T>(list: readonly T[], random: () => number = Math.random): T => list[Math.floor(random() * list.length)];
