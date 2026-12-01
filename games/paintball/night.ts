// What can be seen in the dark. Robots go by it on the server, and browsers for whose names may show.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { sees, type World } from './world.ts';

/** Whether a control has a light on: the flashlight, or the standard gun's own while looking down it. */
export const shining = (b: number, gun: G.Gun, reload: number) => !!(b & K.LIGHT) || !!(b & K.ZOOM) && K.itemOf({ b }) === G.STANDARD && gun === G.STANDARD && !reload;
/** Whether a control is looking through the thermal binoculars. */
export const peering = (b: number) => !!(b & K.ZOOM) && K.itemOf({ b }) === G.THERMAL;
export type Shining = { x: number; y: number; z: number; yaw: number; pitch: number };
/** Whether a light at some eye falls on a point. `far` may be shorter for those who need to see more than a glint. */
export function falls(w: World, l: Shining, x: number, y: number, z: number, far = G.BEAM_FAR): boolean {
  const dx = x - l.x, dy = y - l.y, dz = z - l.z, d = Math.hypot(dx, dy, dz), c = Math.cos(l.pitch);
  if (d > far) return false;
  return d < 0.5 || (-Math.sin(l.yaw) * c * dx + Math.sin(l.pitch) * dy - Math.cos(l.yaw) * c * dz) / d > Math.cos(G.BEAM) && sees(w, l.x, l.y, l.z, x, y, z);
}
/** Whether a lamp or lantern shows someone up there. */
export const glows = (w: World, x: number, y: number, z: number) => w.lamps.some(l => Math.hypot(l.x - x, l.y - y, l.z - z) < G.LAMP_NEAR && sees(w, l.x, l.y, l.z, x, y, z));
const days = new WeakMap<World, World>();
/** The map by day, when its lanterns hang unlit. */
export function byDay(w: World): World {
  let d = days.get(w);
  if (!d) days.set(w, d = { ...w, lamps: w.lamps.filter(l => !l.night) });
  return d;
}
