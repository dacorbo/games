/** The hand-me-downs. Each is the same for everyone who drives it; only its condition changes. */
export type Ride = {
  name: string; quirk: string;
  /** Top speed in metres a second, pickup, and how fast it turns in radians a second. */
  top: number; go: number; turn: number;
  /** How quickly it stops sliding sideways. Low is slippery. */
  grip: number;
  /** How fast a drift charges. */
  drift: number;
  mass: number;
  /** How much of a knock it feels. */
  soft: number;
  /** Speed kept on grass, 0 to 1 and over. */
  grass: number;
  w: number; l: number;
  /** How hard it bounces off things. */
  bounce: number;
  /** How big a hole it punches in the air for whoever is behind. */
  wake: number;
  /** One wheel has ideas of its own. */
  wobble?: number;
  /** Puddles and ice don't bother it. */
  dry?: boolean;
};
export const RIDES: Ride[] = [
  { name: 'The Midlife Crisis', quirk: 'Very quick, and made of biscuit.', top: 29, go: 15, turn: 1.12, grip: 8, drift: 1.05, mass: 0.9, soft: 1.45, grass: 0.55, w: 1.9, l: 4.1, bounce: 0.3, wake: 0.9 },
  { name: 'The Sedan', quirk: 'Nothing wrong with it. People fight over it.', top: 27.8, go: 14.5, turn: 1.06, grip: 8, drift: 1, mass: 1, soft: 0.9, grass: 0.62, w: 2, l: 4.5, bounce: 0.3, wake: 1 },
  { name: 'The Limo', quirk: 'Fastest on the straight. Corners are for other people.', top: 29.2, go: 11.5, turn: 0.9, grip: 7.5, drift: 0.95, mass: 1.35, soft: 0.9, grass: 0.55, w: 2, l: 6.4, bounce: 0.25, wake: 1.15 },
  { name: 'The Hearse', quirk: 'Heavy and stately. Shoves everyone aside.', top: 28.2, go: 11, turn: 0.96, grip: 6, drift: 1, mass: 1.6, soft: 0.6, grass: 0.55, w: 2.1, l: 5, bounce: 0.2, wake: 1.15 },
  { name: 'The Golf Cart', quirk: 'Nimble, and grass hardly slows it.', top: 26.8, go: 16, turn: 1.22, grip: 9, drift: 1, mass: 0.7, soft: 1, grass: 0.9, w: 1.7, l: 3, bounce: 0.4, wake: 0.8 },
  { name: 'The Bathtub', quirk: 'Slides everywhere, drifts charge fast. Puddles don’t count.', top: 27, go: 15, turn: 1.2, grip: 3, drift: 1.5, mass: 0.85, soft: 0.8, grass: 0.5, w: 1.6, l: 3, bounce: 0.5, wake: 0.8, dry: true },
  { name: 'The Ice Cream Truck', quirk: 'Slow to get going. A huge tow for whoever is behind.', top: 27.4, go: 9.5, turn: 0.98, grip: 7, drift: 0.9, mass: 1.7, soft: 0.6, grass: 0.55, w: 2.2, l: 4.6, bounce: 0.2, wake: 1.7 },
  { name: 'The Sofa', quirk: 'Bounces off everything and barely notices.', top: 26.6, go: 14, turn: 1.12, grip: 5, drift: 1.15, mass: 0.9, soft: 0.35, grass: 0.6, w: 2.3, l: 2.4, bounce: 1.1, wake: 1 },
  { name: 'The Mower', quirk: 'Slow on the road, quicker on the grass.', top: 25.8, go: 13, turn: 1.25, grip: 9, drift: 0.9, mass: 0.8, soft: 0.8, grass: 1.05, w: 1.6, l: 2.6, bounce: 0.3, wake: 0.8 },
  { name: 'The Shopping Cart', quirk: 'Turns on a coin. One wheel wants to go home.', top: 25.6, go: 19, turn: 1.4, grip: 6, drift: 1.1, mass: 0.5, soft: 1.2, grass: 0.45, w: 1.2, l: 2, bounce: 0.6, wake: 0.6, wobble: 0.2 },
];
/** Best first, in good nick. What bots go by. */
export const worth = (ride: number, cond: number) => (RIDES.length - ride) + (cond - 100) * 0.07;
const scale = (v: number, lo: number, hi: number) => Math.max(0.08, Math.min(1, (v - lo) / (hi - lo)));
/** What the garage shows, 0 to 1. */
export const stats = (r: Ride): [string, number][] => [['Speed', scale(r.top, 25, 29.2)], ['Pickup', scale(r.go, 8, 19)], ['Corners', scale(r.turn, 0.8, 1.4)], ['Tough', scale(1.9 - r.soft, 0, 1.55)]];
