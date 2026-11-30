// Robots, for either seat. They are only told what that seat would know.
import * as P from './physics.ts';
import { bend, ends, gap, locate, mod, spot, type Track } from './track.ts';

/** How a robot is driving: which lane it means to take, where on the road it keeps to, and whether it was told to hurry or ease off. */
export type Mood = { lane: number; side: number; until: number; pace: number; paceUntil: number };
export const newMood = (): Mood => ({ lane: 0, side: 0, until: 0, pace: 1, paceUntil: 0 });
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const path = (t: Track, lane: number) => {
  const e = lane ? ends(t, lane) : null;
  return (s: number) => (e && gap(e.from, s, t.length) > 0 && gap(s, e.to, t.length) > 0 ? lane : 0);
};
const paths = new WeakMap<Track, ReturnType<typeof path>[]>();
export function on(t: Track, lane: number) {
  let list = paths.get(t);
  if (!list) paths.set(t, list = t.strips.map((_, i) => path(t, i)));
  return list[lane] ?? list[0];
}

/** Follows whatever road it can see. It can't see hazards coming: that is the navigator's job. */
export function drive(t: Track, c: P.Car, mood: Mood, sight: number, skill: number, now: number): P.Control {
  const w = locate(t, c.x, c.y)!, at = on(t, mood.lane), side = now < mood.until ? mood.side : 0;
  const ahead = 5 + Math.max(0, c.v) * 0.42, lane = at(w.s + ahead * (mood.lane ? 1.3 : 1)), p = spot(t, w.s + ahead * (lane ? 1.3 : 1), lane);
  const off = lane ? 0 : clamp(side, -3.6, 3.6), diff = Math.atan2(p.x + p.ty * off - c.x, p.y - p.tx * off - c.y) - c.m, turn = diff - Math.PI * 2 * Math.round(diff / (Math.PI * 2));
  let allow = 99;
  for (let d = 0; d < Math.min(sight, 44); d += 4) { const k = bend(t, w.s + d, at(w.s + d)); allow = Math.min(allow, Math.sqrt((P.cornering(k) * (0.86 + 0.08 * skill)) ** 2 + 2 * 17 * d)); }
  if (now < mood.paceUntil) allow *= mood.pace;
  if (Math.abs(turn) > 0.9) allow = Math.min(allow, 9);
  // Only sharp robots drift, and only through proper corners.
  const here = bend(t, w.s + 6, at(w.s + 6)), f = skill > 1 && (c.drift ? c.drift * here > 1 / 60 || c.charge < 0.65 && c.drift * turn > -0.05 : c.v > 14 && Math.abs(here) > 1 / 26 && turn * here > 0);
  const slow = [0.75, 0.85, 0.96][skill] * P.TOP;
  return { dx: clamp(turn * 3.4, -1, 1), dy: c.v > allow + 1.5 ? 1 : c.v > Math.min(allow, slow) ? 0 : -1, f };
}

/** A robot navigator keeps track of what it has already called. */
export type Notes = { corner: number; hazard: number; at: number; lane: number; /** Since when it has faced the wrong way, or -1, and whether it has said so. */ back: number; warned: boolean };
export const newNotes = (): Notes => ({ corner: -1, hazard: -1, at: -9, lane: 0, back: -1, warned: false });
/** Seconds between calls. A person has to hear each out and act on it: more so for one that can wait. */
const BREATH = 0.9, CALM = 1.3, ROOM = 2.4;
export type Advice = { text: string; side?: number; pace?: number; lane?: number; urgent?: boolean };

/** A call as it is spoken: what to do first, and no more words than it takes. */
export function spoken(text: string) {
  const s = text.toLowerCase().replace(/!/g, ''), hazard = /^(\w+) (keep (?:left|right))$/.exec(s), cut = /^shortcut on the (left|right)$/.exec(s);
  return hazard ? `${hazard[2]}, ${hazard[1]}` : cut ? `shortcut ${cut[1]}` : s === 'clear floor it' ? 'floor it' : /^(hard |easy )?(left|right)$/.test(s) ? `${s.replace('hard', 'sharp')} turn` : s;
}

/** What to shout now, if anything. */
export function advise(t: Track, c: P.Car, s: number, hazards: readonly P.Hazard[], closed: readonly number[], notes: Notes, now: number, mood: Mood, person = false): Advice | null {
  const here = locate(t, c.x, c.y)!, v = Math.max(8, c.v), say = (a: Advice) => { notes.at = now; return a; };
  // Facing the wrong way, nothing about the road ahead is any use.
  if (person && Math.sin(c.m) * here.tx + Math.cos(c.m) * here.ty < -0.3) {
    if (notes.back < 0) notes.back = now;
    if (now - notes.back < 0.7 || notes.warned && now - notes.at < 3) return null;
    Object.assign(notes, newNotes(), { back: notes.back, warned: true });
    return say({ text: 'TURN AROUND!', urgent: true });
  }
  notes.back = -1;
  if (notes.warned && Math.sin(c.m) * here.tx + Math.cos(c.m) * here.ty > 0.6) { notes.warned = false; return say({ text: 'THAT\u2019S IT!' }); }
  if (notes.warned || now - notes.at < (person ? CALM : BREATH)) return null;
  // Down a lane, the road beside it doesn't matter.
  const taken = here.strip || mood.lane;
  // Hazards first, with which side to pass.
  for (const h of hazards) {
    if (h.kind === 'bales' || notes.hazard === h.id && now - notes.at < 4) continue;
    const w = locate(t, h.x, h.y)!, d = gap(s, w.s, t.length);
    if (d < 4 || d > v * 1.9 + 6 || w.strip) continue;
    if (here.strip && gap(w.s, ends(t, here.strip).to, t.length) > 0 || person && Math.abs(w.side - here.side) > 4.5) continue;
    notes.hazard = h.id;
    const keep = w.side > 0 ? -1 : 1;
    return say({ text: `${{ oil: 'OIL!', cow: 'COW!', mud: 'MUD!', cones: 'CONES!' }[h.kind]} KEEP ${keep < 0 ? 'LEFT' : 'RIGHT'}!`, side: clamp(w.side + keep * 4.2, -3.6, 3.6), urgent: true });
  }
  const busy = person && now - notes.at < ROOM;
  if (!busy && !here.strip) for (let lane = 1; lane < t.strips.length; lane++) {
    const e = ends(t, lane), d = gap(s, e.from, t.length);
    if (notes.lane === lane && d < 0 || d > 60) { if (notes.lane === lane) notes.lane = 0; continue; }
    if (d < v * 0.8 || d > v * 2 + 5 || notes.lane === lane) continue;
    const p = spot(t, e.from), q = spot(t, mod(e.from + 12, t.length), lane), right = (q.x - p.x) * p.ty - (q.y - p.y) * p.tx > 0;
    notes.lane = lane;
    if (!closed.includes(lane)) return say({ text: `SHORTCUT ON THE ${right ? 'RIGHT' : 'LEFT'}!`, lane });
  }
  // Then the next corner, once.
  const at = on(t, taken);
  for (let d = v * 0.9; d < v * 2.1; d += 4) {
    const k = bend(t, s + d, at(s + d));
    if (Math.abs(k) < 1 / 48) continue;
    const where = mod(s + d, t.length);
    if (notes.corner >= 0 && Math.abs(gap(notes.corner, where, t.length)) < 26) return null;
    let worst = k;
    for (let e = 0; e < 26; e += 4) { const q = bend(t, s + d + e, at(s + d + e)); if (q * k > 0 && Math.abs(q) > Math.abs(worst)) worst = q; }
    const hard = Math.abs(worst) > 1 / 21, easy = Math.abs(worst) < 1 / 34, way = worst > 0 ? 'RIGHT' : 'LEFT';
    if (person && !hard) {
      // A person sees a gentle bend for themselves, and is told of no bend they are already in.
      if (easy || bend(t, s, at(s)) * k > 0 && Math.abs(bend(t, s, at(s))) > 1 / 48) { notes.corner = where; return null; }
      if (busy) return null;
    }
    notes.corner = where;
    return say({ text: hard ? `HARD ${way}!` : easy ? `EASY ${way}` : `${way}!`, urgent: hard });
  }
  if (now - notes.at > (person ? 9 : 4.5) && Math.abs(bend(t, s + 10)) < 1 / 60) return say({ text: 'CLEAR! FLOOR IT!' });
  return null;
}
