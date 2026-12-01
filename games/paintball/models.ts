// The fighters, the marker in your hands and the flags, out of boxes.
import { BLUE, GRENADE, STANDARD, RED, SENTRY, SNIPER, THERMAL, type Gun, type Item } from './rules.ts';
import { C } from './look.ts';
import type { Rig } from './rig.ts';

const { ink, cream, yellow, skin, pants, shoe, lens } = C;
export const STEEL = '#444b63';

/** A team's badge, so red and blue differ by more than colour: a square for red, two bars for blue. */
function badge(r: Rig, team: number, w: number, x: number, y: number, z: number, d = 0.04) {
  if (team === RED) r.box(w, w, d, cream, x, y, z);
  else if (team === BLUE) for (const i of [-1, 1]) r.box(w * 1.25, w * 0.34, d, cream, x, y + i * w * 0.36, z);
}

export type Pose = {
  /** Their colour, and team for the badge. */
  c: string; team: number;
  /** How far through a stride, and how fast, 0 to 1. */
  stride: number; pace: number;
  /** 0 standing to 1 crouched. */
  crouch: number;
  pitch: number; climb: boolean; air: boolean;
  /** 0 to 1 through a reload, or -1. */
  reload: number;
  /** 0 to 1, just fired. */
  kick: number;
  /** Seconds since they were splatted, or -1, and in what colour. */
  out: number; paint: string;
  gun: Gun;
  /** Holding up their binoculars. */
  peer?: boolean;
};
export const POSE: Pose = { c: '#f0503c', team: RED, stride: 0, pace: 0, crouch: 0, pitch: 0, climb: false, air: false, reload: -1, kick: 0, out: -1, paint: '#2f7de0', gun: STANDARD };
/** How long a splatted fighter stays. */
export const OUT_FOR = 1.5;

/** Feet at the rig, looking along -z. */
export function fighter(r: Rig, p: Pose) {
  const { c, crouch } = p, dead = p.out >= 0, fall = dead ? Math.min(1, p.out / 0.35) : 0;
  r.push().scale(0.94);
  if (dead) {
    // Thrown back onto the grass, then gone.
    const gone = Math.max(0, Math.min(1, (p.out - OUT_FOR + 0.3) / 0.3));
    r.move(0, Math.sin(Math.min(1, p.out / 0.5) * Math.PI) * 0.35 + 0.16 * fall, 0.5 * fall).scale(1 - gone).rx(fall * fall * 1.42);
  }
  const hip = 0.72 - crouch * 0.34, lean = crouch * 0.42 + (p.pace > 0.6 ? 0.06 : 0), w = 0.72, sh = 0.6;
  for (const s of [-1, 1]) {
    const go = Math.sin(p.stride + (s > 0 ? 0 : Math.PI)), swing = dead ? -s * 0.25 : p.climb ? 0.5 + go * 0.5 : p.air ? s * 0.45 : go * 0.75 * p.pace;
    const thigh = swing + crouch * 1.15, knee = dead ? 0 : p.climb ? -0.9 : p.air ? -0.7 : -Math.max(0, -Math.cos(p.stride + (s > 0 ? 0 : Math.PI))) * 0.8 * p.pace - crouch * 1.75;
    r.push().move(s * 0.16, hip, 0).rx(thigh);
    r.box(0.2, 0.4, 0.2, pants, 0, -0.16, 0);
    r.move(0, -0.32, 0).rx(knee).box(0.18, 0.36, 0.18, pants, 0, -0.14, 0);
    r.rx(-(thigh + knee) * (dead ? 0 : 0.8)).box(0.24, 0.14, 0.34, shoe, 0, -0.33, -0.05);
    r.pop();
  }
  r.push().move(0, hip - 0.05, 0).rx(-lean);
  r.up(w, sh + 0.1, 0.34, c);
  badge(r, p.team, 0.22, 0, 0.36, 0.185); badge(r, p.team, 0.17, 0, 0.27, -0.185);
  const top = sh + 0.02;
  if (dead) for (const s of [-1, 1]) { r.limb(s * 0.4, top - 0.04, 0, s * 0.72, top + 0.3, -0.12, 0.16, c); r.box(0.17, 0.17, 0.17, cream, s * 0.78, top + 0.36, -0.14); }
  else if (p.climb) for (const s of [-1, 1]) { const y = top + 0.25 + Math.sin(p.stride + (s > 0 ? Math.PI : 0)) * 0.2; r.limb(s * 0.4, top - 0.04, 0, s * 0.26, y, -0.36, 0.16, c); r.box(0.16, 0.16, 0.16, cream, s * 0.26, y + 0.06, -0.4); }
  else if (p.peer) for (const s of [-1, 1]) { r.limb(s * 0.42, top - 0.06, 0, s * 0.2, top + 0.24, -0.4, 0.16, c); r.box(0.16, 0.16, 0.16, cream, s * 0.2, top + 0.28, -0.42); }
  else {
    const re = p.reload >= 0 ? Math.sin(Math.min(1, p.reload) * Math.PI) : 0;
    r.push().move(0, top - 0.08, 0).rx(p.pitch + lean - re * 0.35).move(0, 0, p.kick * 0.06);
    r.limb(-0.42, 0.02, 0, -0.1, -0.14 + re * 0.28, -0.46 + re * 0.1, 0.16, c); r.limb(0.42, 0.02, 0, 0.08, -0.16, -0.32, 0.16, c);
    r.box(0.17, 0.15, 0.17, cream, -0.11, -0.13 + re * 0.28, -0.52 + re * 0.1); r.box(0.16, 0.15, 0.16, cream, 0.06, -0.16, -0.36);
    (p.gun === SNIPER ? sniper : marker)(r.push().move(0, -0.06, -0.5), c, 1); r.pop();
    if (re > 0.2) r.box(0.12, 0.2, 0.12, c, -0.08, 0.2 + (1 - re) * 0.2, -0.42);
    r.pop();
  }
  // Head: a little of the pitch, and the mask on the front of it.
  r.move(0, top + 0.05, 0).rx(lean + (dead ? 0.3 : Math.max(-0.5, Math.min(0.6, p.pitch * 0.6))));
  r.up(0.46, 0.44, 0.46, skin); r.box(0.52, 0.28, 0.12, ink, 0, 0.18, -0.23); r.box(0.42, 0.14, 0.06, lens, 0, 0.23, -0.29);
  for (let i = -1; i < 2; i++) r.box(0.07, 0.05, 0.02, lens, i * 0.12, 0.1, -0.295);
  if (p.peer) binoculars(r.push().move(0, 0.23, -0.42), c).pop();
  r.up(0.52, 0.13, 0.52, c, 0, 0.41, 0); r.up(0.46, 0.05, 0.24, c, 0, 0.41, -0.33);
  badge(r, p.team, 0.1, 0, 0.475, -0.262, 0.02);
  if (dead) for (const [x, y, s] of [[-0.1, 0.22, 0.2], [0.12, 0.3, 0.14], [0.05, 0.1, 0.12]]) r.box(s, s, 0.05, p.paint, x, y, -0.32);
  r.pop();
  if (dead) r.push().move(0, hip, -0.18).box(0.44, 0.32, 0.06, p.paint, 0, 0.26, 0).box(0.2, 0.46, 0.07, p.paint, -0.06, 0.26, 0).box(0.14, 0.14, 0.06, p.paint, 0.28, 0.46, 0).box(0.1, 0.1, 0.06, p.paint, -0.26, 0.04, 0).pop();
  r.pop();
}
/** The marker as others carry it. */
export function marker(r: Rig, c: string, k = 1) {
  r.push().scale(k).box(0.11, 0.13, 0.5, ink).box(0.06, 0.06, 0.42, ink, 0, 0.04, -0.4).box(0.09, 0.09, 0.06, c, 0, 0.04, -0.6).box(0.17, 0.15, 0.22, yellow, 0, 0.14, 0.08).box(0.12, 0.03, 0.17, c, 0, 0.215, 0.08);
  r.pop();
}

/** Longer and thinner, with a scope on top. */
export function sniper(r: Rig, c: string, k = 1) {
  r.push().scale(k).box(0.1, 0.12, 0.6, ink).box(0.05, 0.05, 0.85, STEEL, 0, 0.03, -0.68).box(0.08, 0.08, 0.1, c, 0, 0.03, -1.08).box(0.07, 0.07, 0.36, ink, 0, 0.15, -0.02).box(0.09, 0.09, 0.06, c, 0, 0.15, -0.2).box(0.12, 0.13, 0.16, yellow, -0.1, 0.05, 0.12);
  r.pop();
}

/** Thermal ones, about their middle, looking along -z. */
export function binoculars(r: Rig, c: string) {
  for (const s of [-1, 1]) r.box(0.13, 0.13, 0.3, ink, s * 0.09, 0, 0).box(0.15, 0.15, 0.06, STEEL, s * 0.09, 0, -0.16).box(0.11, 0.11, 0.02, '#8c2f39', s * 0.09, 0, -0.19);
  return r.box(0.08, 0.08, 0.16, STEEL, 0, 0.02, 0.02).box(0.12, 0.05, 0.14, c, 0, 0.08, 0);
}
/** A flashlight, or the light under a marker. Its lens is drawn apart, as it glows. */
export function torch(r: Rig) { return r.box(0.07, 0.07, 0.22, ink).box(0.1, 0.1, 0.06, STEEL, 0, 0, -0.12); }
/** About its middle. */
export function grenade(r: Rig, c: string) { r.box(0.18, 0.2, 0.18, c).box(0.2, 0.05, 0.2, ink).box(0.09, 0.07, 0.09, STEEL, 0, 0.13, 0).box(0.04, 0.16, 0.05, yellow, 0.09, 0.09, 0); }
/** Feet at the rig. `yaw` is the way its legs face and `aim` the way its head does. */
export function sentry(r: Rig, c: string, yaw: number, aim: number, pitch: number) {
  r.push().ry(yaw);
  r.limb(0, 0.6, 0, 0, 0.04, -0.4, 0.09, ink).limb(0, 0.6, 0, -0.34, 0.04, 0.28, 0.09, ink).limb(0, 0.6, 0, 0.34, 0.04, 0.28, 0.09, ink);
  r.pop();
  r.push().move(0, 0.85, 0).ry(aim).rx(pitch);
  r.box(0.36, 0.3, 0.46, c).box(0.4, 0.07, 0.5, ink, 0, -0.12, 0).box(0.1, 0.1, 0.46, STEEL, 0, 0, -0.42).box(0.13, 0.13, 0.06, ink, 0, 0, -0.66).box(0.22, 0.18, 0.22, yellow, 0, 0.22, 0.06).box(0.08, 0.06, 0.03, lens, 0.12, 0.08, -0.23);
  r.pop();
}

const light = new Map<string, string>();
const lighter = (c: string) => { let l = light.get(c); if (!l) light.set(c, l = '#' + [1, 3, 5].map(i => { const n = parseInt(c.slice(i, i + 2), 16); return Math.round(n + (255 - n) * 0.24).toString(16).padStart(2, '0'); }).join('')); return l; };
export type Hold = { c: string; ammo: number; reload: number; kick: number; bobX: number; bobY: number; lagX: number; lagY: number; tall: boolean; draw: number; item: Item; /** 0 at the hip to 1 looking down it. */ aim: number; /** There is a light under the barrel. */ torch?: boolean };
/** Your own marker and hands, as the camera sees them. `reload` is 0 to 1, or -1. */
export function hands(r: Rig, h: Hold) {
  const { c } = h, u = h.reload, re = u < 0 ? 0 : Math.min(1, u / 0.18, (1 - u) / 0.16), alt = lighter(c);
  r.push().move((h.tall ? 0.2 : 0.36) * (1 - h.aim) + h.bobX + h.lagX, -0.38 - h.aim * 0.06 + h.bobY + h.lagY - h.draw * 0.5, -0.8 + h.kick * 0.07).rx(0.03 + h.kick * 0.05 - re * 0.16 - h.draw * 0.6).ry(0.1 * (1 - h.aim) + re * 0.22).rz(-re * 0.2).move(-re * 0.1, re * 0.05, 0).scale(h.tall ? 0.6 : 0.68);
  if (h.item === THERMAL) {
    r.move(-0.1, 0.1 + h.aim * 0.3, 0.05);
    for (const s of [-1, 1]) r.limb(s * 0.24, -0.05, 0.1, s * 0.6, -0.4, 0.8, 0.2, c).box(0.15, 0.2, 0.22, cream, s * 0.24, -0.02, 0.02);
    binoculars(r.push().scale(1.7), c).pop();
    r.pop();
    return;
  }
  if (h.item === GRENADE || h.item === SENTRY) {
    if (h.item === GRENADE) grenade(r.push().move(0, 0.08, -0.1).scale(1.7), c); else sentry(r.push().move(0, -0.1, -0.2).scale(0.4), c, 0, 0, 0);
    r.pop();
    r.box(0.2, 0.17, 0.2, cream, 0, -0.17, 0.02).box(0.21, 0.21, 0.8, c, 0.08, -0.22, 0.5);
    r.pop();
    return;
  }
  // Furthest first, for the tutorial, which paints them in this order.
  if (u < 0) r.limb(-0.16, -0.14, -0.14, -0.6, -0.34, 0.42, 0.2, c).box(0.2, 0.15, 0.2, cream, -0.07, -0.08, -0.22);
  if (h.torch) torch(r.push().move(0, -0.13, -0.36)).pop();
  if (h.item === SNIPER) long(r, h, alt); else {
    r.box(0.12, 0.12, 0.06, c, 0, 0.03, -0.74).box(0.09, 0.09, 0.5, STEEL, 0, 0.03, -0.5).box(0.17, 0.18, 0.6, ink).box(0.18, 0.06, 0.5, c, 0, 0.02, 0.02).box(0.1, 0.22, 0.13, ink, 0, -0.17, 0.12);
    r.box(0.26, 0.05, 0.34, yellow, 0, 0.12, 0.02).box(0.26, 0.17, 0.03, yellow, 0, 0.21, -0.14).box(0.03, 0.17, 0.34, yellow, -0.115, 0.21, 0.02);
    // Eight cubes below and twelve on top of them. A reload pours the missing ones in.
    const shown = u < 0 ? h.ammo : Math.max(h.ammo, Math.floor(Math.max(0, (u - 0.3) / 0.5) * 20));
    for (let i = 0; i < Math.min(20, shown); i++) {
      const n = i < 8 ? i : i - 8, x = i < 8 ? (n % 2 - 0.5) * 0.1 : (n % 3 - 1) * 0.068, z = i < 8 ? Math.floor(n / 2) * 0.078 - 0.09 : Math.floor(n / 3) * 0.078 - 0.1;
      r.box(0.06, 0.07, 0.06, (i * 7 + (i >> 2)) % 3 ? c : alt, x, i < 8 ? 0.175 : 0.24, z);
    }
    r.box(0.03, 0.17, 0.34, yellow, 0.115, 0.21, 0.02).box(0.26, 0.14, 0.03, yellow, 0, 0.2, 0.18);
  }
  if (u >= 0) {
    // The left hand tips a pod of paint over the hopper.
    const tip = Math.min(1, Math.max(0, (u - 0.16) / 0.14)) * Math.min(1, (1 - u) / 0.2);
    r.push().move(-0.17 - (1 - tip) * 0.35, 0.5 - (1 - tip) * 0.5, 0).rz(-2 * tip);
    r.box(0.15, 0.34, 0.15, ink).box(0.17, 0.05, 0.17, yellow, 0, 0.16, 0).box(0.21, 0.16, 0.21, cream, 0, -0.06, 0); r.pop();
    r.limb(-0.25 - (1 - tip) * 0.35, 0.44 - (1 - tip) * 0.45, 0.02, -1, -0.28, 0.05, 0.16, c);
    if (tip > 0.8) for (let i = 0; i < 3; i++) { const f = (u * 9 + i / 3) % 1; r.box(0.055, 0.055, 0.055, i ? c : alt, 0.02 + i * 0.012, 0.46 - f * 0.2, -0.04 + i * 0.07); }
  }
  r.box(0.2, 0.17, 0.2, cream, 0, -0.17, 0.14).box(0.21, 0.21, 0.8, c, 0.08, -0.22, 0.62);
  r.pop();
}

/** The sniper in your hands: a hopper for five on its left, under the pod, and a scope on top. */
function long(r: Rig, h: Hold, alt: string) {
  const { c } = h, u = h.reload;
  r.box(0.11, 0.11, 0.1, c, 0, 0.03, -1.42).box(0.07, 0.07, 1.1, STEEL, 0, 0.03, -0.85).box(0.15, 0.17, 0.75, ink).box(0.16, 0.05, 0.6, c, 0, 0, 0).box(0.1, 0.22, 0.13, ink, 0, -0.17, 0.12);
  r.box(0.17, 0.17, 0.08, c, 0, 0.21, -0.3).box(0.12, 0.12, 0.5, ink, 0, 0.21, -0.02).box(0.05, 0.06, 0.06, STEEL, 0, 0.12, -0.18).box(0.05, 0.06, 0.06, STEEL, 0, 0.12, 0.14).box(0.16, 0.16, 0.08, ink, 0, 0.21, 0.26).box(0.1, 0.1, 0.01, lens, 0, 0.21, 0.305);
  r.box(0.14, 0.05, 0.44, yellow, -0.15, 0.06, 0).box(0.02, 0.1, 0.44, yellow, -0.22, 0.12, 0);
  const shown = u < 0 ? h.ammo : Math.max(h.ammo, Math.floor(Math.max(0, (u - 0.3) / 0.5) * 5));
  for (let i = 0; i < Math.min(5, shown); i++) r.box(0.07, 0.07, 0.07, i % 2 ? alt : c, -0.15, 0.12, (i - 2) * 0.085);
}

export const POLE = 4.6;
/** The cloth of a flag whose pole stands at the rig. It hangs lower once it isn't anyone's. */
export function cloth(r: Rig, c: string, team: number, now: number, k = 1) {
  const n = 5, wide = 1.8 / n;
  for (let i = 0; i < n; i++) {
    const a = Math.sin(now * 3.2 - i * 0.9) * 0.06 * (i + 1) * k;
    r.box(wide + 0.01, 1.05, 0.1, c, 0.1 + wide * (i + 0.5), POLE - 0.65, a);
  }
  const a = Math.sin(now * 3.2 - 1.8) * 0.18 * k;
  for (const s of [-1, 1]) badge(r, team, 0.4, 0.98, POLE - 0.65, a + s * 0.07, 0.04);
}
