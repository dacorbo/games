// What gets moved. Shapes are outlines in meters, in either direction; they may have dents. The game centers them.
import type { Point } from './level.ts';

export type Load = {
  name: string;
  /** Shown when it is destroyed. */
  ruined: string;
  shape: readonly Point[];
  mass: number;
  /** How hard the floor slows it, in m/s². */
  drag: number;
  /** Percent lost in a 1 m/s bump over the free limit. */
  fragile: number;
  bounce: number;
  /** Part of the mass that sloshes about inside. */
  slosh?: number;
};
const oval = (rx: number, ry: number, n: number): Point[] => Array.from({ length: n }, (_, i) => [rx * Math.cos(i / n * 2 * Math.PI), ry * Math.sin(i / n * 2 * Math.PI)] as const);

export const LOADS = {
  piano: {
    name: 'Grand piano', ruined: 'That was the last chord', mass: 9, drag: 1.7, fragile: 4, bounce: 0.15,
    shape: [[-1.1, -1], [1, -1], [1.3, -0.75], [1.3, -0.2], [1, 0.1], [0.4, 0.4], [-0.2, 1], [-1.1, 1]],
  },
  aquarium: {
    name: 'Aquarium', ruined: 'Free the fish!', mass: 8, drag: 1.3, fragile: 6, bounce: 0.05, slosh: 0.4,
    shape: [[-1.4, -0.65], [1.4, -0.65], [1.4, 0.65], [-1.4, 0.65]],
  },
  bear: { name: 'Sleeping bear', ruined: 'The bear woke up', mass: 10, drag: 1.5, fragile: 4, bounce: 0.55, shape: oval(1.3, 1, 14) },
  sofa: {
    name: 'Corner sofa', ruined: 'Now it’s firewood', mass: 8, drag: 1.8, fragile: 2.5, bounce: 0.3,
    shape: [[-1.4, -1.4], [1.4, -1.4], [1.4, -0.4], [-0.4, -0.4], [-0.4, 1.4], [-1.4, 1.4]],
  },
  cake: { name: 'Wedding cake', ruined: 'The wedding’s off', mass: 7, drag: 0.45, fragile: 6, bounce: 0.1, shape: oval(1.05, 1.05, 16) },
  baguette: {
    name: 'World’s longest baguette', ruined: 'Breadcrumbs', mass: 7, drag: 1.5, fragile: 3.5, bounce: 0.2,
    shape: [[-2.3, 0], [-1.95, -0.35], [1.95, -0.35], [2.3, 0], [1.95, 0.35], [-1.95, 0.35]],
  },
} satisfies Record<string, Load>;
export type LoadId = keyof typeof LOADS;
