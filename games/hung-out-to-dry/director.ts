// Decides what someone watching sees: whoever something is happening to, and the hoop when a full line nears it.
import * as L from './land.ts';

export type Subject = { id: number; x: number; y: number; z: number; n: number; on: boolean };
/** Seconds a shot lasts at least, and at most. */
export const LEAST = 3.5, MOST = 10, NEAR_HOOP = 150;
export class Director {
  /** Whether it chooses, rather than the viewer. */
  auto = true;
  who = 0;
  /** Watching the hoop instead of anyone. */
  hoop = false;
  private since = 0; private news = 0;
  /** Something happened to them. */
  happened(id: number) { this.news = id; }
  /** The next or last of everyone, from now on. */
  step(all: readonly Subject[], by: number) { this.auto = false; this.hoop = false; if (all.length) this.who = all[(Math.max(0, all.findIndex(s => s.id === this.who)) + by + all.length) % all.length].id; }
  free() { this.auto = true; this.since = -Infinity; }
  /** Call every frame. True if this is a new shot. */
  watch(all: readonly Subject[], hoop: L.Spot, now: number): boolean {
    const here = (id: number) => all.some(s => s.id === id), best = (f: (s: Subject) => number) => all.reduce<Subject | undefined>((a, b) => (b.on && (!a || f(b) > f(a)) ? b : a), undefined), was = `${this.who} ${this.hoop}`, age = now - this.since;
    const cut = (who: number, at = false) => { this.who = who; this.hoop = at; this.since = now; };
    if (!here(this.who)) cut(best(s => s.n)?.id ?? all[0]?.id ?? 0);
    if (!this.auto) { this.news = 0; return was !== `${this.who} ${this.hoop}`; }
    const coming = best(s => (Math.hypot(s.x - hoop.x, s.y - hoop.y, s.z - hoop.z) < NEAR_HOOP ? s.n : -1));
    if (this.news && here(this.news) && age > LEAST) cut(this.news);
    else if (!this.hoop && age > LEAST && coming && coming.n >= 5 && Math.hypot(coming.x - hoop.x, coming.z - hoop.z) < NEAR_HOOP) cut(coming.id, true);
    else if (age > (this.hoop ? 5 : MOST)) cut(best(s => s.n + (s.id === this.who ? -6 : 0))?.id ?? this.who);
    if (age > LEAST) this.news = 0;
    return was !== `${this.who} ${this.hoop}`;
  }
}
