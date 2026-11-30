// What a tow truck sounds like while it is going: how its engine turns over, and the loops that are played for it.
export const IDLE_RPM = 850, REDLINE = 6000;
/** The fastest each gear goes, in metres a second. */
export const GEARS = [7.5, 12, 16.5, 21.5, 30];
const SHIFT = 0.15;
export type Going = { v: number; gas: boolean; drift: boolean; burn: boolean; air: boolean; racing: boolean };

/** Turns how a truck moves into how its engine turns. Only the sound depends on it. */
export class Gearbox {
  gear = 0; rpm = IDLE_RPM;
  /** How hard the engine is being worked, 0 to 1. */
  load = 0;
  private shifting = 0;
  /** Returns what happened worth hearing. */
  step(g: Going, dt: number): 'up' | 'down' | 'lift' | null {
    const v = Math.abs(g.v), hard = this.load > 0.7 && this.rpm > 3800;
    let did: 'up' | 'down' | 'lift' | null = null;
    this.shifting = Math.max(0, this.shifting - dt);
    if (!g.racing) this.gear = 0;
    else if (!this.shifting && !g.air) {
      if (this.gear < GEARS.length - 1 && v > GEARS[this.gear] * 0.94) { this.gear++; this.shifting = SHIFT; did = 'up'; }
      else if (this.gear > 0 && v < GEARS[this.gear - 1] * 0.72) { this.gear--; this.shifting = SHIFT / 2; did = 'down'; }
    }
    let want: number;
    // Out of gear: revving on the grid, or with the wheels off the ground.
    if (!g.racing || g.air) want = g.gas ? REDLINE * (g.air ? 0.98 : 0.82) : IDLE_RPM;
    else {
      want = IDLE_RPM + (REDLINE - IDLE_RPM) * Math.min(1.05, v / GEARS[this.gear]) * (g.drift ? 1.1 : 1) * (g.burn ? 1.06 : 1);
      if (g.gas && this.gear === 0) want = Math.max(want, 2600);
    }
    this.rpm += (Math.min(REDLINE * 1.04, want) - this.rpm) * (1 - Math.exp(-dt * (this.shifting ? 22 : !g.racing || g.air ? (g.gas ? 7 : 3) : 14)));
    const load = g.gas && !this.shifting ? 1 : 0;
    this.load += (load - this.load) * (1 - Math.exp(-dt * (load > this.load ? 14 : 20)));
    if (!did && !this.shifting && hard && !g.gas && g.racing) did = 'lift';
    return did;
  }
}

/** The speeds the engine is recorded at. Those between are the nearest two, sped up or slowed down and mixed. */
export const LOOPS = [1000, 2300, 4600];
/** How loud each loop is at this speed. Their squares add up to 1, so it stays equally loud. */
export function mix(rpm: number): number[] {
  const at = Math.log(Math.max(LOOPS[0], Math.min(LOOPS[2], rpm))), [a, b, c] = LOOPS.map(Math.log), low = at < b, f = (low ? (at - a) / (b - a) : (at - b) / (c - b)) * Math.PI / 2;
  return low ? [Math.cos(f), Math.sin(f), 0] : [0, Math.cos(f), Math.sin(f)];
}

// Which side each cylinder of the V8 exhausts on, in firing order. It being uneven is what makes it burble.
const BANK = [0, 1, 0, 0, 1, 0, 1, 1];
/** A seamless loop of the engine at one speed: every bang of every cylinder, ringing down the exhaust. */
export function engineLoop(rate: number, rpm: number, rnd: () => number): Float32Array<ArrayBuffer> {
  const gap = rate * 120 / rpm / BANK.length, cycles = Math.max(6, Math.round(0.9 * rpm / 120)), n = Math.round(gap * BANK.length * cycles), d = new Float32Array(n);
  const strength = BANK.map(() => 0.8 + rnd() * 0.4), tail = Math.round(rate * 0.06);
  for (let b = 0; b < BANK.length * cycles; b++) {
    const cyl = b % BANK.length, side = BANK[cyl], at = Math.round(b * gap + (rnd() - 0.5) * gap * 0.06), g = strength[cyl] * (0.88 + rnd() * 0.24) * (side ? 0.8 : 1);
    let grit = 0;
    for (let i = 0; i < tail; i++) {
      const t = i / rate;
      grit += (rnd() * 2 - 1 - grit) * 0.3;
      const thump = Math.sin(6.2832 * (side ? 78 : 92) * t) * Math.exp(-t * 62), pipe = Math.sin(6.2832 * (side ? 205 : 238) * t) * Math.exp(-t * 95), bark = Math.sin(6.2832 * (side ? 510 : 590) * t) * Math.exp(-t * 170);
      d[(at + i + n) % n] += g * Math.min(1, i / (rate * 0.0006)) * (thump + pipe * 0.65 + bark * 0.4 + grit * 0.9 * Math.exp(-t * 130));
    }
  }
  let sum = 0;
  for (const x of d) sum += x;
  const mean = sum / n;
  let square = 0;
  for (let i = 0; i < n; i++) square += (d[i] -= mean) ** 2;
  // A little overdriven, as a short pipe is, and every loop equally loud.
  const drive = 1.3 / Math.sqrt(square / n);
  square = 0;
  for (let i = 0; i < n; i++) square += (d[i] = Math.tanh(d[i] * drive)) ** 2;
  const level = 0.3 / Math.sqrt(square / n);
  for (let i = 0; i < n; i++) d[i] *= level;
  return d;
}
