// Who a robot is, which stays with it all match, and how it feels just now, which passes. Two robots in one match should play like two different people.
import { clamp } from '../../kit/math.ts';

export type Skill = {
  /** Seconds before they react to someone, radians a second they can turn, and how far off they aim at worst. */
  notice: number; turn: number; wild: number;
  /** Balls in a row, and seconds between bursts. */
  burst: [number, number]; rest: [number, number];
  /** How much they dodge, 0 to 1, how far they look, in metres, and how much of a runner's way they allow for. */
  dodge: number; far: number; lead: number;
};
/** Easy, Normal and Hard, before each robot's own temper makes them its own. */
export const SKILLS: Skill[] = [
  { notice: 0.98, turn: 2.2, wild: 0.138, burst: [1, 3], rest: [0.92, 1.72], dodge: 0.21, far: 22, lead: 0.53 },
  { notice: 0.52, turn: 3.75, wild: 0.069, burst: [2, 4], rest: [0.46, 0.92], dodge: 0.51, far: 31, lead: 0.71 },
  { notice: 0.28, turn: 6, wild: 0.029, burst: [4, 7], rest: [0.17, 0.4], dodge: 0.81, far: 43, lead: 0.89 },
];

/** Each is 0 to 1, a half being usual, except `knack`. */
export type Temper = {
  /** Pushes, stays out in the open, takes a hit as a reason to fight. */
  bold: number;
  /** Waits, holds a spot, takes the careful shot. */
  patient: number;
  /** A still hand, that settles rather than wobbles. */
  steady: number;
  /** Quick to see, and to react. */
  quick: number;
  /** Startles: flinches, spins round, runs from surprises. */
  jumpy: number;
  /** Keeps moving in a fight. */
  restless: number;
  /** 0 taps one ball at a time, 1 holds the trigger down. */
  spray: number;
  /** Fires a hair before the aim is on. */
  eager: number;
  /** 1 tops the hopper up at every pause, 0 runs it dry. */
  tidy: number;
  /** How good they are whatever their style, from -1 to 1. Most are near 0. */
  knack: number;
  // What they like, for choosing where to go and what to carry.
  /** Fighting from far off, and the Sniper. */
  range: number;
  /** Rooftops and towers, and tunnels and cellars. */
  high: number; under: number;
  /** Teammates nearby. */
  company: number;
  /** The long way round, to come at people from the side. */
  sly: number;
  /** Throwing grenades, and placing sentries. */
  grenades: number; sentries: number;
};
const KEYS = ['bold', 'patient', 'steady', 'quick', 'jumpy', 'restless', 'spray', 'eager', 'tidy', 'range', 'high', 'under', 'company', 'sly', 'grenades', 'sentries'] as const;

/** A new robot's temper. Jumpy ones are seldom also bold. */
export function temperOf(rnd: () => number): Temper {
  const t = { knack: rnd() + rnd() - 1 } as Temper;
  for (const k of KEYS) t[k] = rnd();
  t.jumpy = clamp(t.jumpy - (t.bold - 0.5) * 0.4, 0, 1);
  return t;
}

/** From -1 to 1. */
const off = (v: number) => v * 2 - 1;
/** The match's skill as this one plays it: some robots are better and some worse, but Easy, Normal and Hard keep their order on the whole. Changes are even either way in proportion, so the middle stays put. */
export function skillOf(s: Skill, t: Temper): Skill {
  const x = (base: number, by: number) => base * Math.exp(by);
  return {
    notice: x(s.notice, -0.35 * off(t.quick) - 0.25 * t.knack),
    turn: x(s.turn, 0.2 * off(t.quick) + 0.12 * t.knack),
    wild: x(s.wild, -0.4 * off(t.steady) - 0.3 * t.knack),
    burst: [Math.max(1, Math.round(x(s.burst[0], 0.6 * off(t.spray)))), Math.max(1, Math.round(x(s.burst[1], 0.6 * off(t.spray))))],
    rest: [x(s.rest[0], -0.5 * off(t.spray)), x(s.rest[1], -0.5 * off(t.spray))],
    dodge: clamp(x(s.dodge, 0.5 * off(t.restless)), 0, 1),
    far: x(s.far, 0.15 * off(t.range) + 0.1 * t.knack),
    lead: clamp(x(s.lead, 0.15 * t.knack), 0, 1),
  };
}

/** How a robot feels, which passes. Each is 0 to 1. */
export class Mood {
  /** Just hit or surprised. Fades in a couple of seconds. */
  shaken = 0;
  /** Just splatted, and fading over a dozen seconds. */
  sore = 0;
  /** Splats this life, as confidence. */
  hot = 0;
  /** Who splatted them last, or 0. */
  by = 0;
  tick() { this.shaken *= 0.994; this.sore *= 0.9985; }
}

/** How ready they are to push and stand in the open just now: who they are and what they feel. */
export const daring = (t: Temper, m: Mood) => clamp(t.bold + 0.25 * m.hot - 0.3 * m.shaken * t.jumpy + 0.5 * m.sore * off(t.bold), 0, 1);
