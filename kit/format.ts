/** Minutes and seconds. A countdown rounds up, so it only says 0:00 when it is over. A stopwatch wants Math.floor. */
export function mmss(seconds: number, whole: (n: number) => number = Math.ceil) {
  const n = Math.max(0, whole(seconds));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}
/** 1st, 2nd, 11th, 21st. Nothing for no place. */
export function nth(n: number) {
  if (n < 1) return '';
  const teen = n % 100 > 10 && n % 100 < 14;
  return n + (teen ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
}
/** 1 lap, 2 laps. */
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** Ann, Bob and Cy. */
export const list = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
