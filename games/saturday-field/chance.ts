/** Repeatable chance, so everyone sees the same shape. */
export const chance = (seed: number) => { let s = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
