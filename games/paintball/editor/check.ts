// Whether the level being drawn plays properly: judge.ts run off the page (check-worker.ts), kept to the level it was run on, and what the panel,
// the plan and Export make of it. No page here, so it can be tested; check.tsx is the panel and pins, and gives the Checker its worker.
import { spin } from '../kit.ts';
import { CHECKS, type Check, type Problem, type Progress, type Spot } from '../judge.ts';
import type { Level } from '../level.ts';
import { shapeOf } from './shape.ts';
import { STOREYS, type Storey } from './store.ts';

/** What is sent to the worker, and what comes back. A reply to anything but the latest ask is ignored. */
export type Ask = { id: number; level: Level };
export type Reply = { id: number; progress: Progress } | { id: number; problems: Problem[]; ms: number } | { id: number; failed: string };
/** The worker, or a stand-in for one. */
export type Port = { post(a: Ask): void; stop(): void };
export type MakePort = (hear: (r: Reply) => void, broke: (why: string) => void) => Port;

/** A heading for each check, as a map maker would put it. */
export const HEADINGS: Record<Check, string> = {
  written: 'How it is written', builds: 'Building it', spawns: 'Spawns', sight: 'Spawns in sight of each other', reach: 'Places nobody can get to',
  trap: 'Places with no way out', ladder: 'Ladders', hill: 'The hill', flags: 'The flag stands', pad: 'The helipad', storeys: 'Underground and upstairs', walker: 'Where a walker gets stuck',
};
/** What it is doing while it does it. */
export const DOING: Record<Check, string> = {
  written: 'Reading it', builds: 'Building it', spawns: 'Looking at the spawns', sight: 'Looking at what the spawns can see', reach: 'Working out where feet can go',
  trap: 'Looking for places with no way out', ladder: 'Trying the ladders', hill: 'Measuring the way to the hill', flags: 'Measuring the way to the flags', pad: 'Measuring the way to the helipad', storeys: 'Counting storeys', walker: 'Sending a walker all over it',
};
/** Left to the faults list (shell.tsx), which already says them, live. The judge says nothing else while there are any. */
export const WRITTEN: Check[] = ['written', 'builds'];

/** The storey a height is shown on: the first whose cut it is under (store.ts). */
export const storeyAt = (y: number): Storey => STOREYS.find(s => s.id !== 'top' && y < s.cut && y >= s.floor)?.id ?? 'top';
/** Whether a problem's pin is on the storey shown. The roofs show everything. */
export const onStorey = (at: Spot, s: Storey) => s === 'top' || storeyAt(at.y) === s;

/** The problems with somewhere, by check in the order they run, leaving out those the faults list says. */
export function grouped(problems: Problem[]): { check: Check; list: Problem[] }[] {
  return CHECKS.filter(c => !WRITTEN.includes(c)).map(check => ({ check, list: problems.filter(p => p.check === check) })).filter(g => g.list.length);
}
/** One pin to a spot, however many problems are there. */
export function pins(problems: Problem[]): { at: Spot; list: Problem[] }[] {
  const by = new Map<string, { at: Spot; list: Problem[] }>();
  for (const p of problems) if (p.at && !WRITTEN.includes(p.check)) {
    const k = [p.at.x, p.at.y, p.at.z].map(v => Math.round(v * 10)).join(' '), was = by.get(k);
    if (was) was.list.push(p); else by.set(k, { at: p.at, list: [p] });
  }
  return [...by.values()];
}
/** The piece a problem is at, if one is there: one standing on that spot, or one that puts a spawn, flag or lamp there. The nearest, or -1. */
export function pieceAt(l: Level, at: Spot, near = 0.3): number {
  let best = -1, d = near;
  l.pieces.forEach((p, i) => {
    const turn = ((p.turn ?? 0) % 4 + 4) % 4;
    for (const [px, pz] of [[0, 0], ...shapeOf(p.piece, p.set).points]) {
      const [x, z] = spin(px, pz, turn), e = Math.hypot(p.x + x - at.x, p.z + z - at.z);
      if (e < d - 1e-9) { d = e; best = i; }
    }
  });
  return best;
}

/** Where a check of the level shown stands. `old` is the last result, kept to show greyed out while it doesn't match. */
export type State =
  | { is: 'none' }
  | { is: 'running'; progress: Progress; old: Done | null }
  | { is: 'done'; done: Done }
  | { is: 'stale'; old: Done | null; queued: boolean }
  | { is: 'failed'; why: string; old: Done | null };
export type Done = { level: Level; problems: Problem[]; ms: number };
/** Passed: nothing wrong. Blocked: only what the faults list says, so the rest wasn't looked at. */
export const passed = (d: Done) => d.problems.length === 0;
export const blocked = (d: Done) => d.problems.length > 0 && d.problems.every(p => WRITTEN.includes(p.check));

/**
 * Checks levels off the page, one at a time: a newer ask supersedes an older one. Results are kept by the level they are of, so undoing back to
 * a checked level is checked at once. When `auto`, it checks a little after the level stops changing.
 */
export class Checker {
  auto = true;
  /** The problem the pointer is on, in the panel or on the plan. */
  hover: Problem | null = null;
  private port: Port | null = null;
  private seen = new WeakMap<Level, Done>();
  private last: Done | null = null;
  private asked: { id: number; level: Level; progress: Progress } | null = null;
  private fault: { level: Level; why: string } | null = null;
  private id = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private told = new Set<() => void>();
  private make: MakePort; private now: () => Level;
  readonly wait: number;
  /** `now` is the level as it is; `wait` how long after it stops changing to check it. */
  constructor(make: MakePort, now: () => Level, wait = 700) { this.make = make; this.now = now; this.wait = wait; }

  /** Runs on every change here, progress included. Gives back what stops it. */
  on(f: () => void) { this.told.add(f); return () => void this.told.delete(f); }
  private tell() { this.told.forEach(f => f()); }

  /** Where the check of `level` stands. */
  state(level = this.now()): State {
    const done = this.seen.get(level), old = this.last;
    if (done) return { is: 'done', done };
    if (this.asked?.level === level) return { is: 'running', progress: this.asked.progress, old };
    if (this.fault?.level === level) return { is: 'failed', why: this.fault.why, old };
    return this.last || this.asked ? { is: 'stale', old, queued: this.timer !== undefined } : { is: 'none' };
  }
  /** To be called whenever the level may have changed: checks it soon, if checking as it changes. */
  changed() {
    const l = this.now();
    clearTimeout(this.timer); this.timer = undefined;
    if (this.auto && !this.seen.has(l) && this.asked?.level !== l && this.fault?.level !== l) this.timer = setTimeout(() => { this.timer = undefined; this.run(); }, this.wait);
  }
  setAuto(on: boolean) { this.auto = on; this.changed(); this.tell(); }
  /** Checks the level as it is now, unless that has been done or is being done. */
  run(again = false) {
    clearTimeout(this.timer); this.timer = undefined;
    const level = this.now();
    if (!again && (this.seen.has(level) || this.asked?.level === level)) return;
    this.seen.delete(level);
    if (this.fault?.level === level) this.fault = null;
    this.asked = { id: ++this.id, level, progress: { doing: 'written', done: 0 } };
    this.port ??= this.make(r => this.hear(r), why => this.broke(why));
    this.port.post({ id: this.id, level });
    this.tell();
  }
  private hear(r: Reply) {
    const a = this.asked;
    if (!a || r.id !== a.id) return;
    if ('progress' in r) { a.progress = r.progress; this.tell(); return; }
    this.asked = null;
    if ('failed' in r) this.fault = { level: a.level, why: r.failed };
    else { const d = { level: a.level, problems: r.problems, ms: r.ms }; this.seen.set(a.level, d); this.last = d; if (!this.hover || !d.problems.includes(this.hover)) this.hover = null; }
    this.tell();
  }
  /** The worker itself went wrong: a fresh one is made for the next ask. */
  private broke(why: string) {
    this.port?.stop(); this.port = null;
    if (this.asked) { this.fault = { level: this.asked.level, why }; this.asked = null; }
    this.tell();
  }
  /** Points at a problem, or at none. */
  point(p: Problem | null) { if (p !== this.hover) { this.hover = p; this.tell(); } }
  stop() { clearTimeout(this.timer); this.port?.stop(); this.port = null; this.told.clear(); }
}

/** Each editor's checker, once the panel has made it. */
export const checkers = new WeakMap<object, Checker>();

/** For Export: what to say about how the level plays, or null if it was checked and plays properly. */
export function exportNote(s: State): string | null {
  switch (s.is) {
    case 'done': {
      const g = grouped(s.done.problems);
      if (passed(s.done) || blocked(s.done)) return null;
      const n = s.done.problems.length;
      return `The check found ${n} problem${n > 1 ? 's' : ''} with how it plays (${g.map(x => HEADINGS[x.check].toLowerCase()).join(', ')}). The game’s tests will refuse it until they are fixed.`;
    }
    case 'running': return 'It is being checked now, and hasn’t passed yet.';
    case 'failed': return `The check couldn’t run: ${s.why}`;
    default: return 'It hasn’t been checked since it last changed, so it may not play properly. The Check panel checks it.';
  }
}
