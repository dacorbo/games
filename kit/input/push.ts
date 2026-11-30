import type { Device } from './device.ts';

/** How far something is pushed each way, as it is and in whole steps, and what by. */
export type Push = { x: number; y: number; dx: number; dy: number; from: Device | null };
const NONE: Push = { x: 0, y: 0, dx: 0, dy: 0, from: null };
/** The first that pushes sideways and the first that pushes up or down, so a key on one way leaves a stick alone on the other. */
export function firstOf(...all: Push[]): Push {
  const h = all.find(p => p.x) ?? NONE, v = all.find(p => p.y) ?? NONE;
  return { x: h.x, dx: h.dx, y: v.y, dy: v.dy, from: h.from ?? v.from };
}
