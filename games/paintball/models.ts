// The fighters, what they carry and the flags, out of boxes.
import { BLUE, GRENADE, RED, SENTRY, SNIPER, STANDARD, THERMAL, type Gun, type Item } from './rules.ts';
import { C } from './look.ts';
import type { Frame, Rig } from './rig.ts';

const { ink, cream, yellow, skin, pants, shoe, lens } = C;
export const STEEL = '#444b63';
const HOT = '#8c2f39', GLINT = '#e58a8a', HAIR = '#5a3b28', SOLE = '#d9d2bd';
const Q = Math.PI / 4;

const tints = new Map<string, string>();
/** Darker below 1, and nearer to white above it. */
function tint(c: string, k: number) {
  const key = c + k;
  let t = tints.get(key);
  if (!t) tints.set(key, t = '#' + [1, 3, 5].map(i => { const n = parseInt(c.slice(i, i + 2), 16); return Math.round(k < 1 ? n * k : n + (255 - n) * (k - 1)).toString(16).padStart(2, '0'); }).join(''));
  return t;
}
/** Eight sides out of two boxes, lying along z. */
function tube(r: Rig, t: number, l: number, c: string, x = 0, y = 0, z = 0) { r.box(t, t, l, c, x, y, z).push().move(x, y, z).rz(Q).box(t * 0.82, t * 0.82, l, c).pop(); return r; }
/** The same standing up. */
function drum(r: Rig, t: number, h: number, c: string, x = 0, y = 0, z = 0) { r.box(t, h, t, c, x, y, z).push().move(x, y, z).ry(Q).box(t * 0.82, h, t * 0.82, c).pop(); return r; }
/** A team's badge, so red and blue differ by more than colour: a square for red, two bars for blue. */
function badge(r: Rig, team: number, w: number, x: number, y: number, z: number, d = 0.04) {
  if (team === RED) r.box(w, w, d, cream, x, y, z);
  else if (team === BLUE) for (const i of [-1, 1]) r.box(w * 1.25, w * 0.34, d, cream, x, y + i * w * 0.36, z);
}

// The guns, at the size they are in your hands, furthest from your eye first, with the middle of the body at the rig and the barrel along -z.

/** `ammo` is how many balls show, or -1 for a full one seen from far off. `stock` is whatever reaches back past the grip, which your own eye never sees. */
type Shown = { ammo: number; alt: string; stock: boolean };
type Held = { draw: (r: Rig, c: string, o: Shown) => void; /** Where the right and left hands go. */ grip: readonly [number, number, number]; fore: readonly [number, number, number] };
/** Where a light goes under the barrel. */
const UNDER = [0, -0.13, -0.36] as const;

function trigger(r: Rig) { r.box(0.03, 0.1, 0.03, ink, 0, -0.14, -0.07).box(0.03, 0.03, 0.2, ink, 0, -0.2, 0.02).box(0.03, 0.07, 0.03, yellow, 0, -0.125, 0.03); }
function handle(r: Rig) { r.push().move(0, -0.07, 0.15).rx(-0.24).box(0.1, 0.26, 0.12, ink, 0, -0.1, 0).pop(); }

/** A tournament marker: ported barrel, a regulator to hold it by, a tray of twenty balls on top, eight below and twelve over them, and an air tank for a stock. */
export function standard(r: Rig, c: string, o: Shown) {
  r.box(0.115, 0.115, 0.14, c, 0, 0.03, -0.8).box(0.12, 0.035, 0.025, ink, 0, 0.03, -0.775).box(0.12, 0.035, 0.025, ink, 0, 0.03, -0.825);
  tube(r, 0.085, 0.5, STEEL, 0, 0.03, -0.53).box(0.12, 0.12, 0.05, ink, 0, 0.03, -0.3);
  r.box(0.085, 0.2, 0.085, STEEL, 0, -0.18, -0.2).box(0.1, 0.05, 0.1, c, 0, -0.29, -0.2).limb(0, -0.26, -0.17, 0, -0.3, 0.14, 0.03, ink);
  r.box(0.16, 0.17, 0.56, ink).box(0.17, 0.05, 0.44, c, 0, 0.02, -0.02).box(0.165, 0.03, 0.12, STEEL, 0, -0.04, -0.14);
  trigger(r); handle(r); r.box(0.11, 0.11, 0.03, c, 0, 0.02, 0.285);
  r.box(0.08, 0.06, 0.08, STEEL, 0, 0.1, -0.2);
  // The feed neck and the lid open in front of the tray, then the tray.
  r.box(0.2, 0.12, 0.07, ink, 0, 0.2, -0.185).push().move(0, 0.3, -0.15).rx(0.7).box(0.27, 0.025, 0.13, c, 0, 0, -0.065).pop();
  r.box(0.26, 0.05, 0.34, ink, 0, 0.12, 0.02).box(0.26, 0.17, 0.03, ink, 0, 0.21, -0.14).box(0.03, 0.17, 0.34, ink, 0.115, 0.21, 0.02);
  if (o.ammo < 0) r.box(0.2, 0.12, 0.28, c, 0, 0.2, 0.02);
  for (let i = 0; i < Math.min(20, o.ammo); i++) {
    const n = i < 8 ? i : i - 8, x = i < 8 ? (n % 2 - 0.5) * 0.1 : (n % 3 - 1) * 0.068, z = i < 8 ? Math.floor(n / 2) * 0.078 - 0.09 : Math.floor(n / 3) * 0.078 - 0.1;
    r.box(0.06, 0.07, 0.06, (i * 7 + (i >> 2)) % 3 ? c : o.alt, x, i < 8 ? 0.175 : 0.24, z);
  }
  r.box(0.03, 0.17, 0.34, ink, -0.115, 0.21, 0.02).box(0.26, 0.14, 0.03, ink, 0, 0.2, 0.18);
  if (o.stock) { r.push().move(0, -0.13, 0.26).rx(0.3).box(0.08, 0.08, 0.08, ink, 0, 0, 0.02); tube(r, 0.15, 0.34, STEEL, 0, 0, 0.23).box(0.155, 0.155, 0.07, c, 0, 0, 0.24).box(0.11, 0.11, 0.04, ink, 0, 0, 0.42).pop(); }
}

/** A target rifle: muzzle brake, folded bipod, five balls in a row down its left, a round scope with turrets and a bolt. */
export function sniper(r: Rig, c: string, o: Shown) {
  r.box(0.1, 0.1, 0.16, ink, 0, 0.03, -1.44).box(0.11, 0.035, 0.03, c, 0, 0.03, -1.41).box(0.11, 0.035, 0.03, c, 0, 0.03, -1.47);
  tube(r, 0.065, 1.08, STEEL, 0, 0.03, -0.84);
  for (const s of [-1, 1]) r.limb(s * 0.05, -0.07, -0.72, s * 0.07, -0.09, -1.08, 0.03, STEEL).box(0.04, 0.04, 0.05, ink, s * 0.07, -0.09, -1.1);
  r.box(0.1, 0.04, 0.06, ink, 0, -0.07, -0.72);
  r.box(0.12, 0.1, 0.5, ink, 0, -0.01, -0.5).box(0.125, 0.025, 0.4, c, 0, -0.02, -0.5);
  r.box(0.1, 0.1, 0.14, STEEL, 0, -0.12, -0.14);
  r.box(0.15, 0.17, 0.7, ink).box(0.16, 0.05, 0.5, c, 0, 0, 0.02);
  trigger(r); handle(r);
  r.box(0.14, 0.05, 0.44, yellow, -0.15, 0.06, 0).box(0.02, 0.1, 0.44, yellow, -0.22, 0.12, 0);
  for (let i = 0; i < Math.min(5, o.ammo < 0 ? 5 : o.ammo); i++) r.box(0.07, 0.07, 0.07, i % 2 ? o.alt : c, -0.15, 0.12, (i - 2) * 0.085);
  r.box(0.1, 0.03, 0.03, STEEL, 0.12, 0.04, 0.2).box(0.05, 0.05, 0.05, c, 0.18, 0.02, 0.2);
  r.box(0.12, 0.12, 0.01, lens, 0, 0.22, -0.415).box(0.165, 0.165, 0.03, c, 0, 0.22, -0.395);
  tube(r, 0.16, 0.14, ink, 0, 0.22, -0.31);
  r.box(0.05, 0.07, 0.05, STEEL, 0, 0.125, -0.16).box(0.05, 0.07, 0.05, STEEL, 0, 0.125, 0.14);
  tube(r, 0.1, 0.5, ink, 0, 0.22, 0).box(0.06, 0.05, 0.06, STEEL, 0, 0.295, -0.02).box(0.05, 0.06, 0.06, STEEL, 0.075, 0.22, -0.02);
  tube(r, 0.14, 0.1, ink, 0, 0.22, 0.27).box(0.1, 0.1, 0.01, lens, 0, 0.22, 0.322);
  if (o.stock) r.box(0.08, 0.07, 0.4, ink, 0, 0.03, 0.54).box(0.05, 0.05, 0.34, STEEL, 0, -0.14, 0.58).box(0.1, 0.28, 0.05, ink, 0, -0.04, 0.76).box(0.1, 0.04, 0.2, c, 0, 0.085, 0.5);
}
const HELD: Record<Gun, Held> = {
  [STANDARD]: { draw: standard, grip: [0, -0.2, 0.17], fore: [0, -0.19, -0.2] },
  [SNIPER]: { draw: sniper, grip: [0, -0.2, 0.17], fore: [0, -0.1, -0.4] },
};

// What else is on the hotbar.

/** A ball of paint with a fuse, about its middle. */
export function grenade(r: Rig, c: string) {
  const hi = tint(c, 1.4);
  r.box(0.2, 0.16, 0.16, c).box(0.16, 0.2, 0.16, c).box(0.16, 0.16, 0.2, c).box(0.23, 0.1, 0.1, c).box(0.1, 0.23, 0.1, c).box(0.1, 0.1, 0.23, c);
  r.box(0.205, 0.035, 0.165, ink).box(0.165, 0.035, 0.205, ink).box(0.235, 0.035, 0.105, ink).box(0.105, 0.035, 0.235, ink);
  r.box(0.045, 0.045, 0.01, hi, -0.035, 0.05, -0.101).box(0.02, 0.02, 0.01, hi, 0.02, 0.045, -0.101);
  r.box(0.08, 0.04, 0.08, STEEL, 0, 0.13, 0).box(0.05, 0.04, 0.05, ink, 0, 0.165, 0).limb(0, 0.17, 0, 0.05, 0.25, 0.02, 0.022, cream).box(0.045, 0.045, 0.045, yellow, 0.06, 0.27, 0.025);
}
/** A gun on three legs. Feet at the rig. `yaw` is the way its legs face and `aim` the way its head does. */
export function sentry(r: Rig, c: string, yaw: number, aim: number, pitch: number) {
  r.push().ry(yaw);
  for (const [x, z] of [[0, -0.42], [-0.36, 0.3], [0.36, 0.3]]) {
    const kx = x * 0.5, kz = z * 0.5;
    r.limb(0, 0.6, 0, kx, 0.36, kz, 0.09, ink).limb(kx, 0.36, kz, x, 0.05, z, 0.055, STEEL).box(0.1, 0.07, 0.1, c, kx, 0.35, kz).box(0.15, 0.04, 0.15, ink, x, 0.02, z);
  }
  drum(r, 0.2, 0.1, STEEL, 0, 0.6, 0); drum(r, 0.1, 0.1, ink, 0, 0.67, 0);
  r.pop();
  r.push().move(0, 0.85, 0).ry(aim);
  r.box(0.38, 0.04, 0.16, ink, 0, -0.15, 0.02);
  for (const s of [-1, 1]) r.box(0.04, 0.2, 0.14, ink, s * 0.19, -0.06, 0.02).box(0.05, 0.07, 0.07, yellow, s * 0.2, 0, 0.02);
  r.rx(pitch);
  tube(r, 0.07, 0.36, STEEL, 0, 0, -0.52).box(0.1, 0.1, 0.06, c, 0, 0, -0.71).box(0.14, 0.14, 0.16, ink, 0, 0, -0.3);
  r.box(0.3, 0.22, 0.44, c).box(0.31, 0.05, 0.2, cream, 0, -0.02, 0.06).box(0.26, 0.03, 0.4, ink, 0, 0.12, 0);
  r.box(0.1, 0.1, 0.06, ink, 0.09, 0.03, -0.24).box(0.07, 0.07, 0.02, lens, 0.09, 0.03, -0.275).box(0.05, 0.04, 0.05, yellow, -0.09, 0.15, -0.14);
  r.box(0.2, 0.14, 0.22, yellow, 0, 0.2, 0.06).box(0.15, 0.02, 0.17, c, 0, 0.275, 0.06);
  r.box(0.2, 0.14, 0.06, ink, 0, 0, 0.25).limb(0.11, 0.1, 0.2, 0.13, 0.42, 0.27, 0.02, ink).box(0.04, 0.04, 0.04, yellow, 0.13, 0.44, 0.27);
  r.pop();
}
/** Thermal ones, a block with a big eye and a little one, about their middle, looking along -z. */
export function binoculars(r: Rig, c: string) {
  r.box(0.03, 0.03, 0.01, GLINT, -0.1, 0.025, -0.197).box(0.11, 0.11, 0.02, HOT, -0.08, 0, -0.185); tube(r, 0.15, 0.08, STEEL, -0.08, 0, -0.14);
  r.box(0.05, 0.05, 0.02, lens, 0.11, 0.02, -0.16).box(0.08, 0.08, 0.05, STEEL, 0.11, 0.02, -0.13).box(0.03, 0.03, 0.02, yellow, 0.11, -0.05, -0.115);
  r.box(0.36, 0.16, 0.22, ink).box(0.365, 0.05, 0.225, c, 0, -0.06, 0);
  for (const s of [-1, 1]) r.box(0.03, 0.12, 0.16, c, s * 0.19, 0.01, 0);
  r.box(0.2, 0.03, 0.14, STEEL, -0.04, 0.09, 0).box(0.04, 0.02, 0.04, yellow, 0.12, 0.09, 0.03).box(0.04, 0.02, 0.04, c, 0.12, 0.09, -0.04).box(0.025, 0.14, 0.025, ink, 0.16, 0.13, 0.08);
  r.box(0.3, 0.1, 0.02, STEEL, 0, 0.01, 0.115);
  for (const s of [-1, 1]) r.box(0.11, 0.11, 0.05, ink, s * 0.085, 0.01, 0.14);
}
/** A flashlight, or the light under a gun. Its lens is drawn apart, as it glows. */
export function torch(r: Rig) { return r.box(0.07, 0.07, 0.22, ink).box(0.1, 0.1, 0.06, STEEL, 0, 0, -0.12); }

// The fighters. One skeleton moves them all, and an outfit dresses it.

type Sleeve = { t: number; up: string; fore: string; pad?: string; cuff?: string; glove: string };
type Outfit = {
  /** Each is drawn about its own joint: hip, knee and ankle. */
  thigh(r: Rig, c: string, s: number): void; shin(r: Rig, c: string, s: number): void; foot(r: Rig, c: string, s: number): void;
  /** From the belt up to the shoulders, at 0.62. */
  torso(r: Rig, c: string, team: number): void;
  sleeve(c: string): Sleeve;
  /** From the bottom of the neck. */
  head(r: Rig, c: string, team: number): void;
  /** How high its eyes are, for the binoculars. */
  eyes: number;
};
/** In the order of OUTFIT_NAMES. */
export const OUTFITS: readonly Outfit[] = [
  {
    // A tournament player: jersey, mask and goggles under a cap, pads at the knees and elbows, and a pack of paint pods on the back.
    eyes: 0.27,
    thigh(r, c, s) { r.box(0.2, 0.4, 0.2, pants, 0, -0.16, 0).box(0.02, 0.34, 0.08, c, s * 0.105, -0.16, 0); },
    shin(r, c) { r.box(0.18, 0.36, 0.18, pants, 0, -0.14, 0).box(0.2, 0.15, 0.07, ink, 0, 0, -0.09).box(0.12, 0.08, 0.02, c, 0, 0, -0.13); },
    foot(r) { r.box(0.2, 0.1, 0.2, shoe, 0, -0.24, 0).box(0.24, 0.11, 0.34, shoe, 0, -0.315, -0.05).box(0.25, 0.04, 0.35, SOLE, 0, -0.38, -0.05); },
    torso(r, c, team) {
      const dk = tint(c, 0.72), hi = tint(c, 1.3);
      r.up(0.52, 0.12, 0.32, ink).box(0.1, 0.07, 0.02, yellow, 0, 0.06, -0.165);
      r.up(0.56, 0.2, 0.2, dk, 0, 0.12, 0).up(0.54, 0.24, 0.3, c, 0, 0.1, 0).up(0.68, 0.38, 0.36, c, 0, 0.32, 0);
      for (const s of [-1, 1]) r.box(0.2, 0.07, 0.38, dk, s * 0.29, 0.69, 0);
      r.up(0.3, 0.05, 0.3, ink, 0, 0.7, 0);
      badge(r, team, 0.2, 0, 0.5, -0.172); badge(r, team, 0.22, 0, 0.53, 0.172);
      r.box(0.5, 0.18, 0.08, ink, 0, 0.2, 0.18);
      for (let i = -1; i < 2; i++) r.box(0.11, 0.22, 0.11, hi, i * 0.15, 0.24, 0.25).box(0.12, 0.04, 0.12, yellow, i * 0.15, 0.36, 0.25);
    },
    sleeve: c => ({ t: 0.16, up: c, fore: c, pad: ink, cuff: ink, glove: cream }),
    head(r, c, team) {
      r.up(0.2, 0.1, 0.2, skin, 0, -0.05, 0).up(0.42, 0.4, 0.42, skin, 0, 0.03, 0);
      r.box(0.46, 0.08, 0.44, ink, 0, 0.27, 0).box(0.46, 0.2, 0.1, ink, 0, 0.26, -0.2).box(0.38, 0.12, 0.04, lens, 0, 0.27, -0.245);
      for (const s of [-1, 1]) r.box(0.03, 0.1, 0.12, lens, s * 0.232, 0.27, -0.17).box(0.06, 0.14, 0.2, c, s * 0.2, 0.1, -0.13);
      r.box(0.4, 0.16, 0.14, ink, 0, 0.1, -0.2).box(0.24, 0.1, 0.06, ink, 0, 0.09, -0.29);
      for (let i = -1; i < 2; i++) r.box(0.05, 0.06, 0.02, cream, i * 0.07, 0.09, -0.325);
      r.up(0.46, 0.1, 0.46, c, 0, 0.41, 0).up(0.38, 0.05, 0.38, c, 0, 0.5, 0).up(0.4, 0.035, 0.2, c, 0, 0.41, -0.31);
      badge(r, team, 0.09, 0, 0.46, -0.235, 0.02);
    },
  },
  {
    // In armour: a helmet with a wide visor, chest plate and shoulder guards, shin guards and an air tank on the back.
    eyes: 0.26,
    thigh(r, c, s) { r.box(0.2, 0.4, 0.2, pants, 0, -0.16, 0).box(0.06, 0.2, 0.16, ink, s * 0.1, -0.14, 0).box(0.14, 0.2, 0.03, c, 0, -0.14, -0.1); },
    shin(r, c) { r.box(0.18, 0.36, 0.18, ink, 0, -0.14, 0).box(0.16, 0.26, 0.05, c, 0, -0.15, -0.1).box(0.21, 0.12, 0.09, c, 0, 0.01, -0.08); },
    foot(r, c) { r.box(0.21, 0.12, 0.21, ink, 0, -0.24, 0).box(0.26, 0.13, 0.36, ink, 0, -0.325, -0.05).box(0.27, 0.05, 0.12, c, 0, -0.33, -0.18); },
    torso(r, c, team) {
      r.up(0.54, 0.12, 0.34, ink);
      for (const s of [-1, 1]) r.box(0.14, 0.13, 0.06, pants, s * 0.16, 0.07, -0.19).box(0.14, 0.03, 0.065, yellow, s * 0.16, 0.12, -0.19);
      r.up(0.54, 0.24, 0.3, c, 0, 0.1, 0).up(0.66, 0.38, 0.36, pants, 0, 0.32, 0);
      r.box(0.56, 0.34, 0.06, ink, 0, 0.5, -0.19).box(0.56, 0.34, 0.06, ink, 0, 0.5, 0.19).box(0.3, 0.06, 0.07, c, 0, 0.62, -0.19);
      for (const s of [-1, 1]) r.box(0.28, 0.12, 0.42, c, s * 0.34, 0.69, 0).box(0.1, 0.06, 0.44, ink, s * 0.42, 0.66, 0);
      r.up(0.3, 0.06, 0.3, ink, 0, 0.7, 0);
      badge(r, team, 0.18, 0, 0.47, -0.222); badge(r, team, 0.16, -0.17, 0.56, 0.222);
      drum(r, 0.16, 0.4, STEEL, 0.1, 0.42, 0.29).box(0.17, 0.08, 0.17, c, 0.1, 0.5, 0.29).box(0.07, 0.07, 0.07, yellow, 0.1, 0.65, 0.29).box(0.1, 0.04, 0.12, ink, 0.1, 0.24, 0.25);
    },
    sleeve: c => ({ t: 0.16, up: pants, fore: c, pad: ink, glove: ink }),
    head(r, c, team) {
      r.up(0.2, 0.1, 0.2, ink, 0, -0.05, 0).up(0.42, 0.2, 0.42, skin, 0, 0.03, 0);
      r.up(0.5, 0.36, 0.5, c, 0, 0.17, 0).up(0.4, 0.04, 0.4, c, 0, 0.53, 0).box(0.08, 0.05, 0.5, cream, 0, 0.555, 0.01);
      r.box(0.46, 0.15, 0.06, lens, 0, 0.27, -0.235).box(0.52, 0.05, 0.1, ink, 0, 0.37, -0.23).box(0.2, 0.03, 0.02, cream, -0.08, 0.31, -0.267);
      for (const s of [-1, 1]) r.box(0.04, 0.15, 0.14, lens, s * 0.24, 0.27, -0.14).box(0.06, 0.2, 0.2, ink, s * 0.25, 0.22, 0.04);
      r.box(0.44, 0.18, 0.12, ink, 0, 0.1, -0.2).box(0.2, 0.1, 0.06, c, 0, 0.09, -0.28);
      for (const s of [-1, 1]) r.box(0.07, 0.07, 0.05, STEEL, s * 0.16, 0.08, -0.275);
      badge(r, team, 0.1, 0, 0.45, -0.258, 0.02);
    },
  },
  {
    // Out of the back garden: a hoodie, shorts and trainers, a cap on backwards, goggles and a bandana, and a rucksack.
    eyes: 0.25,
    thigh(r) { r.box(0.18, 0.4, 0.18, skin, 0, -0.16, 0).box(0.22, 0.3, 0.22, pants, 0, -0.1, 0).box(0.23, 0.04, 0.23, ink, 0, -0.24, 0); },
    shin(r) { r.box(0.16, 0.36, 0.16, skin, 0, -0.14, 0).box(0.17, 0.12, 0.17, cream, 0, -0.25, 0).box(0.172, 0.025, 0.172, yellow, 0, -0.22, 0); },
    foot(r, c) { r.box(0.23, 0.12, 0.33, c, 0, -0.31, -0.05).box(0.24, 0.05, 0.34, cream, 0, -0.375, -0.05).box(0.235, 0.07, 0.08, cream, 0, -0.33, -0.19).box(0.1, 0.03, 0.1, cream, 0, -0.245, -0.08); },
    torso(r, c, team) {
      const dk = tint(c, 0.72);
      r.up(0.5, 0.1, 0.3, pants).up(0.66, 0.07, 0.36, dk, 0, 0.08, 0).up(0.64, 0.56, 0.35, c, 0, 0.14, 0);
      r.box(0.38, 0.16, 0.03, dk, 0, 0.26, -0.18).box(0.44, 0.14, 0.2, dk, 0, 0.7, 0.14).box(0.3, 0.06, 0.3, dk, 0, 0.71, -0.02);
      for (const s of [-1, 1]) r.box(0.02, 0.14, 0.02, cream, s * 0.06, 0.6, -0.185);
      badge(r, team, 0.17, 0, 0.48, -0.167);
      r.box(0.4, 0.36, 0.14, ink, 0, 0.42, 0.24).box(0.3, 0.14, 0.05, pants, 0, 0.34, 0.33).box(0.3, 0.02, 0.055, yellow, 0, 0.42, 0.33).box(0.1, 0.12, 0.1, tint(c, 1.3), 0.1, 0.63, 0.24).box(0.11, 0.03, 0.11, yellow, 0.1, 0.7, 0.24);
      badge(r, team, 0.14, 0, 0.52, 0.292, 0.04);
      for (const s of [-1, 1]) r.box(0.07, 0.3, 0.37, ink, s * 0.2, 0.52, 0.01);
    },
    sleeve: c => ({ t: 0.17, up: c, fore: c, cuff: tint(c, 0.72), glove: skin }),
    head(r, c, team) {
      const dk = tint(c, 0.72);
      r.up(0.2, 0.1, 0.2, skin, 0, -0.05, 0).up(0.42, 0.4, 0.42, skin, 0, 0.03, 0);
      r.box(0.44, 0.17, 0.3, dk, 0, 0.105, -0.08).box(0.12, 0.1, 0.06, dk, 0.08, 0.1, 0.24).box(0.06, 0.14, 0.05, dk, -0.02, 0.06, 0.24);
      r.box(0.44, 0.07, 0.44, ink, 0, 0.26, 0).box(0.42, 0.15, 0.08, ink, 0, 0.26, -0.2).box(0.16, 0.1, 0.03, lens, -0.1, 0.26, -0.245).box(0.16, 0.1, 0.03, lens, 0.1, 0.26, -0.245);
      r.box(0.3, 0.05, 0.04, HAIR, 0, 0.37, -0.2).box(0.44, 0.1, 0.2, HAIR, 0, 0.36, 0.12);
      r.up(0.46, 0.1, 0.46, c, 0, 0.4, 0).up(0.38, 0.05, 0.38, c, 0, 0.49, 0).up(0.4, 0.035, 0.2, c, 0, 0.4, 0.31).box(0.2, 0.07, 0.02, cream, 0, 0.44, -0.235);
      badge(r, team, 0.08, 0, 0.45, 0.236, 0.02);
    },
  },
];
const outfitOf = (n: number) => OUTFITS[n] ?? OUTFITS[0];

const ARM = 0.34;
/** A shoulder to a hand, bent at the elbow, which hangs down and out. */
function arm(r: Rig, sx: number, sy: number, sz: number, hx: number, hy: number, hz: number, s: number, a: Sleeve) {
  const dx = hx - sx, dy = hy - sy, dz = hz - sz, d = Math.hypot(dx, dy, dz) || 1, half = Math.min(d, ARM * 2 - 0.01) / 2, out = Math.sqrt(ARM * ARM - half * half);
  let bx = s * 0.7, by = -1, bz = 0.3;
  const along = (bx * dx + by * dy + bz * dz) / (d * d);
  bx -= along * dx; by -= along * dy; bz -= along * dz;
  const l = Math.hypot(bx, by, bz) || 1, ex = sx + dx / 2 + bx / l * out, ey = sy + dy / 2 + by / l * out, ez = sz + dz / 2 + bz / l * out;
  r.limb(sx, sy, sz, ex, ey, ez, a.t, a.up).limb(ex, ey, ez, hx, hy, hz, a.t * 0.9, a.fore);
  if (a.pad) r.box(a.t * 1.1, a.t * 1.1, a.t * 1.1, a.pad, ex, ey, ez);
  const fx = hx - ex, fy = hy - ey, fz = hz - ez, fl = Math.hypot(fx, fy, fz) || 1;
  if (a.cuff) r.box(a.t * 1.12, a.t * 1.12, a.t * 1.12, a.cuff, hx - fx / fl * 0.07, hy - fy / fl * 0.07, hz - fz / fl * 0.07);
  r.box(a.t + 0.01, a.t, a.t + 0.01, a.glove, hx + fx / fl * 0.04, hy + fy / fl * 0.04, hz + fz / fl * 0.04);
}

export type Pose = {
  /** Their colour, and team for the badge. */
  c: string; team: number;
  /** Which of OUTFITS they wear. */
  outfit: number;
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
export const POSE: Pose = { c: '#f0503c', team: RED, outfit: 0, stride: 0, pace: 0, crouch: 0, pitch: 0, climb: false, air: false, reload: -1, kick: 0, out: -1, paint: '#2f7de0', gun: STANDARD };
/** How long a splatted fighter stays. */
export const OUT_FOR = 1.5;
/** Where the last fighter drawn carries a light, looking along -z: under their gun's barrel, or else on their chest. */
export const LAMP: Frame = new Float64Array(12);

/** Feet at the rig, looking along -z. */
export function fighter(r: Rig, p: Pose) {
  const { c, crouch } = p, o = outfitOf(p.outfit), dead = p.out >= 0, fall = dead ? Math.min(1, p.out / 0.35) : 0, a = o.sleeve(c);
  r.push().scale(0.94);
  if (dead) {
    // Thrown back onto the grass, then gone.
    const gone = Math.max(0, Math.min(1, (p.out - OUT_FOR + 0.3) / 0.3));
    r.move(0, Math.sin(Math.min(1, p.out / 0.5) * Math.PI) * 0.35 + 0.16 * fall, 0.5 * fall).scale(1 - gone).rx(fall * fall * 1.42);
  }
  const hip = 0.72 - crouch * 0.34, lean = crouch * 0.42 + (p.pace > 0.6 ? 0.06 : 0);
  for (const s of [-1, 1]) {
    const go = Math.sin(p.stride + (s > 0 ? 0 : Math.PI)), swing = dead ? -s * 0.25 : p.climb ? 0.5 + go * 0.5 : p.air ? s * 0.45 : go * 0.75 * p.pace;
    const thigh = swing + crouch * 1.15, knee = dead ? 0 : p.climb ? -0.9 : p.air ? -0.7 : -Math.max(0, -Math.cos(p.stride + (s > 0 ? 0 : Math.PI))) * 0.8 * p.pace - crouch * 1.75;
    r.push().move(s * 0.16, hip, 0).rx(thigh);
    o.thigh(r, c, s);
    r.move(0, -0.32, 0).rx(knee);
    o.shin(r, c, s);
    r.rx(-(thigh + knee) * (dead ? 0 : 0.8));
    o.foot(r, c, s);
    r.pop();
  }
  r.push().move(0, hip - 0.05, 0).rx(-lean);
  o.torso(r, c, p.team);
  const top = 0.62, sx = 0.4, sy = top - 0.04;
  r.push().move(0, top - 0.12, -0.24); LAMP.set(r.m); r.pop();
  if (dead) for (const s of [-1, 1]) arm(r, s * sx, sy, 0, s * 0.72, top + 0.3, -0.12, s, a);
  else if (p.climb) for (const s of [-1, 1]) arm(r, s * sx, sy, 0, s * 0.26, top + 0.25 + Math.sin(p.stride + (s > 0 ? Math.PI : 0)) * 0.2, -0.36, s, a);
  else if (p.peer) for (const s of [-1, 1]) arm(r, s * sx, sy, 0, s * 0.2, top + o.eyes + 0.02, -0.4, s, a);
  else {
    const re = p.reload >= 0 ? Math.sin(Math.min(1, p.reload) * Math.PI) : 0, g = HELD[p.gun], G = 0.68, gy = -0.04, gz = -0.34;
    r.push().move(0, top - 0.08, 0).rx(p.pitch + lean - re * 0.35).move(0, 0, p.kick * 0.06);
    arm(r, -sx, 0.04, 0, g.fore[0] * G - 0.02, gy + g.fore[1] * G + re * 0.3, Math.max(-0.5, gz + g.fore[2] * G) + re * 0.14, -1, a);
    r.push().move(0, gy, gz).scale(G); g.draw(r, c, { ammo: -1, alt: c, stock: true }); r.move(...UNDER); LAMP.set(r.m); r.pop();
    arm(r, sx, 0.04, 0, g.grip[0] * G + 0.02, gy + g.grip[1] * G + 0.03, gz + g.grip[2] * G, 1, a);
    if (re > 0.2) r.box(0.12, 0.2, 0.12, c, -0.02, gy + 0.36 + (1 - re) * 0.2, gz + 0.02);
    r.pop();
  }
  // Head: a little of the pitch.
  r.move(0, top + 0.05, 0).rx(lean + (dead ? 0.3 : Math.max(-0.5, Math.min(0.6, p.pitch * 0.6))));
  o.head(r, c, p.team);
  if (p.peer) { r.push().move(0, o.eyes, -0.42); binoculars(r, c); r.pop(); }
  if (dead) for (const [x, y, s] of [[-0.1, 0.22, 0.2], [0.12, 0.3, 0.14], [0.05, 0.1, 0.12]]) r.box(s, s, 0.05, p.paint, x, y, -0.34);
  r.pop();
  if (dead) r.push().move(0, hip, -0.2).box(0.44, 0.32, 0.06, p.paint, 0, 0.26, 0).box(0.2, 0.46, 0.07, p.paint, -0.06, 0.26, 0).box(0.14, 0.14, 0.06, p.paint, 0.28, 0.46, 0).box(0.1, 0.1, 0.06, p.paint, -0.26, 0.04, 0).pop();
  r.pop();
}

export type Hold = { c: string; /** Which of OUTFITS they wear, for their sleeves. */ outfit: number; ammo: number; reload: number; kick: number; bobX: number; bobY: number; lagX: number; lagY: number; tall: boolean; draw: number; item: Item; /** 0 at the hip to 1 looking down it. */ aim: number; /** There is a light under the barrel. */ torch?: boolean };
/** Your own hands and what is in them, as the camera sees them, furthest first for the tutorial, which paints them in that order. `reload` is 0 to 1, or -1. */
export function hands(r: Rig, h: Hold) {
  const { c } = h, u = h.reload, re = u < 0 ? 0 : Math.min(1, u / 0.18, (1 - u) / 0.16), alt = tint(c, 1.24), a = outfitOf(h.outfit).sleeve(c);
  r.push().move((h.tall ? 0.2 : 0.36) * (1 - h.aim) + h.bobX + h.lagX, -0.38 - h.aim * 0.06 + h.bobY + h.lagY - h.draw * 0.5, -0.8 + h.kick * 0.07).rx(0.03 + h.kick * 0.05 - re * 0.16 - h.draw * 0.6).ry(0.1 * (1 - h.aim) + re * 0.22).rz(-re * 0.2).move(-re * 0.1, re * 0.05, 0).scale(h.tall ? 0.6 : 0.68);
  if (h.item === THERMAL) {
    r.move(-0.1, 0.1 + h.aim * 0.3, 0.05);
    for (const s of [-1, 1]) r.limb(s * 0.24, -0.05, 0.1, s * 0.6, -0.4, 0.8, 0.2, a.fore).box(0.15, 0.2, 0.22, a.glove, s * 0.24, -0.02, 0.02);
    binoculars(r.push().scale(1.7), c); r.pop();
    r.pop();
    return;
  }
  if (h.item === GRENADE || h.item === SENTRY) {
    if (h.item === GRENADE) grenade(r.push().move(0, 0.08, -0.1).scale(1.7), c); else sentry(r.push().move(0, -0.1, -0.2).scale(0.4), c, 0, 0, 0);
    r.pop();
    r.box(0.2, 0.17, 0.2, a.glove, 0, -0.17, 0.02).box(0.21, 0.21, 0.8, a.fore, 0.08, -0.22, 0.5);
    r.pop();
    return;
  }
  const g = HELD[h.item === SNIPER ? SNIPER : STANDARD];
  if (u < 0) r.limb(g.fore[0] - 0.02, g.fore[1] - 0.04, g.fore[2] + 0.04, -0.6, -0.4, 0.42, 0.2, a.fore).box(0.2, 0.15, 0.2, a.glove, g.fore[0] - 0.02, g.fore[1], g.fore[2]);
  if (h.torch) torch(r.push().move(...UNDER)).pop();
  g.draw(r, c, { ammo: u < 0 ? h.ammo : Math.max(h.ammo, Math.floor(Math.max(0, (u - 0.3) / 0.5) * (h.item === SNIPER ? 5 : 20))), alt, stock: false });
  if (u >= 0) {
    // The left hand tips a pod of paint over the hopper.
    const tip = Math.min(1, Math.max(0, (u - 0.16) / 0.14)) * Math.min(1, (1 - u) / 0.2);
    r.push().move(-0.17 - (1 - tip) * 0.35, 0.5 - (1 - tip) * 0.5, 0).rz(-2 * tip);
    r.box(0.15, 0.34, 0.15, ink).box(0.17, 0.05, 0.17, yellow, 0, 0.16, 0).box(0.21, 0.16, 0.21, a.glove, 0, -0.06, 0); r.pop();
    r.limb(-0.25 - (1 - tip) * 0.35, 0.44 - (1 - tip) * 0.45, 0.02, -1, -0.28, 0.05, 0.16, a.fore);
    if (tip > 0.8) for (let i = 0; i < 3; i++) { const f = (u * 9 + i / 3) % 1; r.box(0.055, 0.055, 0.055, i ? c : alt, 0.02 + i * 0.012, 0.46 - f * 0.2, -0.04 + i * 0.07); }
  }
  r.box(0.2, 0.17, 0.2, a.glove, g.grip[0], g.grip[1] + 0.02, g.grip[2] - 0.02).box(0.21, 0.21, 0.8, a.fore, 0.08, -0.22, 0.62);
  r.pop();
}

/** A flag small enough to carry, from the foot of its pole at the rig. */
export function banner(r: Rig, c: string, team: number, now: number, k = 1) {
  r.up(0.1, 2.5, 0.1, cream, 0, 0, 0).up(0.16, 0.16, 0.16, yellow, 0, 2.5, 0);
  for (let i = 0; i < 4; i++) r.box(0.32, 0.8, 0.07, c, 0.2 + i * 0.31, 2.05, Math.sin(now * 3.2 - i * 0.9) * 0.03 * (i + 1) * k);
  for (const s of [-1, 1]) badge(r, team, 0.3, 0.66, 2.05, Math.sin(now * 3.2 - 1.4) * 0.08 * k + s * 0.05, 0.04);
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
