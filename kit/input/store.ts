/** Something remembered on this device. `check` turns whatever was stored into a value, or undefined if it is no good. */
export function preference<T>(key: string, fallback: T, check: (stored: unknown) => T | undefined) {
  let kept: T | undefined; // for private windows, where nothing can be stored
  return {
    get(): T {
      if (kept !== undefined) return kept;
      try {
        const raw = localStorage.getItem(key);
        if (raw === null) return fallback;
        let v: unknown = raw;
        try { v = JSON.parse(raw); } catch { /* plain words, from before these were JSON */ }
        return check(v) ?? fallback;
      } catch { return fallback; }
    },
    set(v: T) {
      try { localStorage.setItem(key, JSON.stringify(v)); kept = undefined; } catch { kept = v; }
    },
  };
}
/** A number within a range, for `preference`. */
export const numberIn = (min: number, max: number) => (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined);
/** One of a few words. */
export const oneOf = <T extends string>(...words: T[]) => (v: unknown) => words.find(w => w === v);
/** Yes or no. */
export const yesNo = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
