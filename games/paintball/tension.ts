// How intense the match is for one player, which decides how much of the music they hear (recordings.ts). Everyone hears
// the same moment of the same song, but not the same amount of it.
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { clamp, lerp } from '../../kit/math.ts';

/** The most each thing adds. What is left over is always there. */
export const WEIGHTS = { game: 0.87, streak: 0.26, danger: 0.34 }, CALM = 0.08;
/** Until the closing stages the music goes no higher than this, which keeps the last layer for them. */
export const CAP = 0.66;
/** Seconds from the end: when the closing stages begin (or halfway through a short match), when the finale does, and when it is all there. */
export const LATE = 120, FINALE = 60, FULL = 20;
/** Enemies nearer than this, in metres, are felt, more the nearer they are. */
export const NEAR = 24;
/** Seconds among enemies until it is felt most of the way, and away from them until that has mostly worn off. */
const DUG_IN = 20, RECOVER = 10;
/** Seconds for what is heard to come most of the way to what it should be, louder and quieter. Nobody should notice it move. */
export const RISE = 6, FALL = 10;

/** 0 at the start to 1 in the closing seconds: slowly at first, then through the last minutes, or as a side nears the goal. */
export function gameWeight(left: number, total: number, scores: number[], goal: number) {
  const late = Math.min(LATE, total / 2), final = Math.min(FINALE, late / 1.5);
  const clock = left > late ? lerp(0, 0.12, clamp((total - left) / (total - late), 0, 1))
    : left > final ? lerp(0.12, 0.5, (late - left) / (late - final))
    : lerp(0.5, 1, clamp((final - left) / (final - FULL), 0, 1));
  const won = goal ? Math.max(0, ...scores) / goal : 0;
  return Math.max(clock, won > 0.7 ? lerp(0.12, 1, clamp((won - 0.7) / 0.25, 0, 1)) : 0);
}
/** The first few splats in a row count for most. */
export const streakWeight = (streak: number) => 1 - Math.exp(-streak / 4);
/** How close the enemies are. One in your face is most of it, and a crowd is all of it. */
export const nearness = (distances: number[]) => 1 - Math.exp(-1.6 * distances.reduce((n, d) => n + Math.max(0, 1 - d / NEAR), 0));
/** Staying among them tells as much as how many there are. */
export const dangerWeight = (near: number, dug: number) => near * (0.5 + 0.5 * dug);

export function intensity(game: number, streak: number, danger: number) {
  const all = CALM + WEIGHTS.game * game + WEIGHTS.streak * streak + WEIGHTS.danger * danger;
  return Math.min(1, all, lerp(CAP, 1, clamp((game - 0.12) / 0.38, 0, 1)));
}

/** Keeps track for one player, and moves slowly. */
export class Tension {
  private at = 0;
  private dug = 0;
  private level = 0;
  private settings: G.Settings; private me: number;
  constructor(settings: G.Settings, me: number) { this.settings = settings; this.me = me; }
  /** `safe` is whether they are in a base. Spectators, and players who are out, feel only the game. */
  view(v: K.View, o: K.Own, now: number, safe: boolean): number {
    const dt = this.at ? clamp(now - this.at, 0, 1) : 0, me = v.players.find(p => p.id === this.me);
    this.at = now;
    const b = v.phase === 'play' && !safe ? o.me : undefined;
    const near = b ? nearness(v.players.filter(p => p.p && p.id !== this.me && (p.team === G.SOLO || p.team !== me?.team)).map(p => Math.hypot(p.p![0] - b.x, p.p![1] - b.y, p.p![2] - b.z))) : 0;
    this.dug += (near - this.dug) * (1 - Math.exp(-dt / (near > this.dug ? DUG_IN : RECOVER)));
    const game = v.phase === 'ready' ? 0 : gameWeight(v.phase === 'over' ? 0 : v.left, this.settings.minutes * 60, v.teams ?? v.players.map(p => p.score), G.goalOf(this.settings));
    const want = intensity(game, streakWeight(o.kit?.streak ?? 0), dangerWeight(near, this.dug));
    this.level += (want - this.level) * (1 - Math.exp(-dt / (want > this.level ? RISE : FALL)));
    return this.level;
  }
}
