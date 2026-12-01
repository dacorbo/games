// Robots fly with the same controls as people, and see what is in everyone's view.
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as L from './land.ts';
import { clamp, turn } from '../../kit/math.ts';

export type Look = {
  time: number; left: number;
  /** Everyone, with where each piece of their line is. */
  planes: readonly { id: number; team: number; score: number; out: boolean; safe: boolean; b: P.Body; hang: readonly number[] }[];
  pegs: readonly { peg: L.Peg; up: boolean }[];
  loose: readonly { id: number; x: number; y: number; z: number }[];
  spot: L.Spot; nextSpot: L.Spot; hoopLeft: number;
};
export type Brain = { goal: 'pick' | 'catch' | 'chase' | 'bank'; target: number; until: number; want: number; wob: number; fireAt: number; rollAt: number; way: number; /** How well it flies, if not as the settings say. */ level?: number };
export const newBrain = (): Brain => ({ goal: 'pick', target: -1, until: 0, want: 6, wob: Math.random() * 9, fireAt: 0, rollAt: 0, way: 1 });
/**
 * How well each skill flies: how hard it steers, how much it wanders, how often it boosts, how keen it is on other people's laundry, how often it fires,
 * whether it boosts on every errand, how soon it sees someone behind it, how much it wants before it delivers (and up to how much more), how readily it delivers on the way past,
 * and whether it works out if it can be at the hoop before it moves, and which end of a line is nearer.
 */
export const SKILL = [
  { hand: 1.7, wander: 0.13, boost: 0.1, keen: 0.35, pin: 1.6, dash: false, wary: 0, want: 7, more: 8, pass: 0.12, sharp: false },
  { hand: 2.3, wander: 0.07, boost: 0.25, keen: 0.5, pin: 0.9, dash: false, wary: 45, want: 6, more: 7, pass: 0.16, sharp: false },
  { hand: 3, wander: 0.015, boost: 0.8, keen: 0.6, pin: 0.4, dash: true, wary: 70, want: 5, more: 4, pass: 0.35, sharp: true },
];

/** Someone whose line is worth cutting. */
const rival = (a: { id: number; team: number }, b: { id: number; team: number }) => a.id !== b.id && (a.team < 0 || a.team !== b.team);
const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.4, a.z - b.z);
/** What it would be worth going there, for how far it is and how far round. */
const worth = (b: P.Body, to: { x: number; y: number; z: number }, prize: number) => prize / (60 + dist(b, to) + Math.abs(turn(Math.atan2(b.x - to.x, b.z - to.z) - b.yaw)) * 55);

/** Which hoop to make for: the next, if this one will have gone by the time it got there. */
const bankAt = (b: P.Body, v: Look, sharp: boolean) => (v.hoopLeft < (sharp ? dist(b, v.spot) / (P.CRUISE * 1.15) : 4) ? v.nextSpot : v.spot);
function choose(me: Look['planes'][number], v: Look, m: Brain, skill: typeof SKILL[number]) {
  const { b } = me;
  let best = 0;
  const offer = (goal: Brain['goal'], target: number, w: number) => { if (w > best) { best = w; m.goal = goal; m.target = target; } };
  const rush = v.left < 25;
  if (b.n) offer('bank', 0, worth(b, bankAt(b, v, skill.sharp), b.n * (b.n >= m.want || rush ? 1.9 : skill.pass)));
  if (b.n < G.FULL) {
    // A line with several left on it, by its first.
    for (let i = 0; i < v.pegs.length; i += L.PEGS) {
      let n = 0, first = -1, last = -1;
      for (let k = i; k < i + L.PEGS; k++) if (v.pegs[k].up) { n++; last = k; if (first < 0) first = k; }
      if (skill.sharp && n && dist(b, v.pegs[last].peg) < dist(b, v.pegs[first].peg)) first = last;
      if (n) offer('pick', first, worth(b, v.pegs[first].peg, n * 0.9));
    }
    for (const l of v.loose) if (l.y > L.surface(l.x, l.z) + 3) offer('catch', l.id, worth(b, l, 2.6));
    for (const o of v.planes) if (rival(me, o) && !o.out && !o.safe && o.b.n >= 3) offer('chase', o.id, worth(b, o.b, Math.min(12, o.b.n) * 0.75 * skill.keen));
  }
  m.until = v.time + (m.goal === 'chase' ? 3.5 : 1.2) + Math.random();
}
/** Steers toward a place, keeping clear of the ground. */
function steer(b: P.Body, to: { x: number; y: number; z: number }, m: Brain, time: number, skill: typeof SKILL[number], low = 5): P.Control {
  const dx = to.x - b.x, dy = to.y - b.y, dz = to.z - b.z, flat = Math.hypot(dx, dz);
  let off = turn(Math.atan2(-dx, -dz) - b.yaw);
  // Too close to turn onto it: fly on a little first.
  if (Math.abs(off) > 1.2 && flat < 45) off = off > 0 ? 0.25 : -0.25;
  off += Math.sin(time * 0.9 + m.wob) * skill.wander;
  let pitch = Math.atan2(dy, Math.max(flat, 6));
  const far = Math.max(90, b.v * 2.2), sx = -Math.sin(b.yaw), sz = -Math.cos(b.yaw);
  let need = -2, at = far;
  const rise = (c: number, s: number, gap: number) => {
    let most = -2;
    for (let d = 14; d <= far; d += 14) { const x = b.x + c * d, z = b.z + s * d, a = Math.atan2(L.surface(x, z) + gap - b.y, d); if (a > most) { most = a; if (c === sx) at = d; } }
    return most;
  };
  need = rise(sx, sz, low + b.v * 0.06);
  if (need > 0.62) {
    // Too steep to go over, so round it, by the lower side.
    const l = rise(-Math.sin(b.yaw + 0.8), -Math.cos(b.yaw + 0.8), 8), r = rise(-Math.sin(b.yaw - 0.8), -Math.cos(b.yaw - 0.8), 8);
    if (Math.abs(l - r) > 0.06) m.way = l < r ? 1 : -1;
    off = m.way * 1.2;
  }
  pitch = Math.max(pitch, need + (at < 50 ? 0.12 : 0.04));
  // The bridge is in the way only from near it.
  const B = L.BRIDGE, gap = (B.z - b.z) / (sz || 1e-6);
  if (gap > 0 && gap < 110 && Math.abs(b.x + sx * gap - B.x) < B.reach + 10) {
    const y = b.y + Math.tan(b.pitch) * gap, x = b.x + sx * gap - B.x, tower = Math.abs(Math.abs(x) - B.tower) < 10;
    if (tower && y < B.top + 8) off = Math.abs(x) > B.tower === x > 0 ? -0.6 : 0.6;
    if (Math.abs(y - B.deck) < 10 || tower) pitch = Math.max(pitch, Math.atan2((tower ? B.top : B.deck) + 16 - b.y, gap));
  }
  for (const d of [20, 40, 60]) if (b.y + Math.sin(b.pitch) * d < 40 && L.blocked(b.x + sx * d, b.y + Math.sin(b.pitch) * d, b.z + sz * d, 5)) pitch = Math.max(pitch, 0.5);
  return { x: clamp(-off * skill.hand, -1, 1), y: clamp(pitch / P.PITCH + (pitch - b.pitch) * 0.9, -1, 1), boost: false, fire: false, roll: false };
}
/** What a robot does this tick. Also flies for anyone whose connection is down. */
export function think(id: number, v: Look, m: Brain, level: number): P.Control {
  const me = v.planes.find(p => p.id === id)!, { b } = me, skill = SKILL[m.level ?? level] ?? SKILL[1], prey = v.planes.find(p => p.id === m.target);
  if (v.time > m.until || m.goal === 'chase' && (!prey || prey.out || !prey.b.n) || m.goal === 'pick' && !v.pegs[m.target]?.up || m.goal === 'bank' && !b.n) choose(me, v, m, skill);
  let k: P.Control;
  if (m.goal === 'chase' && prey && prey.b.n) {
    // Cuts across the line near its front, where most of it falls.
    const i = 3 * Math.min(prey.b.n, 1 + Math.floor(prey.b.n * 0.35)), h = prey.hang, t = clamp(dist(b, prey.b) / (b.v + 20), 0, 1.6), sx = -Math.sin(prey.b.yaw) * prey.b.v, sz = -Math.cos(prey.b.yaw) * prey.b.v;
    const to = { x: h[i] + sx * t, y: h[i + 1] + Math.sin(prey.b.pitch) * prey.b.v * t, z: h[i + 2] + sz * t }, d = dist(b, prey.b);
    k = steer(b, to, m, v.time, skill);
    const off = Math.abs(turn(Math.atan2(b.x - h[i], b.z - h[i + 2]) - b.yaw));
    if (d < 75 && off < 0.2 && v.time > m.fireAt) { k.fire = true; m.fireAt = v.time + skill.pin + Math.random() * skill.pin; }
    k.boost = d > 35 && off < 0.5 && b.fuel > 1 - skill.boost;
  } else if (m.goal === 'catch') {
    const l = v.loose.find(q => q.id === m.target);
    if (!l) { m.until = 0; k = steer(b, v.spot, m, v.time, skill); } else k = steer(b, { x: l.x, y: l.y - G.FALL * clamp(dist(b, l) / b.v, 0, 3) * 0.6, z: l.z }, m, v.time, skill);
  } else if (m.goal === 'bank') {
    const s = bankAt(b, v, skill.sharp);
    k = steer(b, s, m, v.time, skill, 8);
    k.boost = b.n >= 4 && dist(b, s) > 60 && Math.abs(k.x) < 0.4 && b.fuel > 1 - skill.boost;
    if (dist(b, s) < 60) m.want = skill.want + Math.floor(Math.random() * skill.more);
  } else {
    const peg = v.pegs[m.target]?.peg ?? v.spot, row = m.target - m.target % L.PEGS, end = v.pegs[m.target - row < L.PEGS / 2 || !skill.sharp ? row + L.PEGS - 1 : row]?.peg;
    // Runs down the line when it is lined up with it.
    k = steer(b, end && dist(b, peg) < 14 ? { x: peg.x + (end.x - peg.x) * 0.3, y: peg.y, z: peg.z + (end.z - peg.z) * 0.3 } : peg, m, v.time, skill);
  }
  if (skill.dash && b.fuel > 0.3 && Math.abs(k.x) < 0.25 && m.goal !== 'chase' && dist(b, m.goal === 'bank' ? v.spot : v.pegs[m.target]?.peg ?? v.spot) > 70) k.boost = true;
  // Someone close behind with a line to lose for it.
  if (skill.wary && b.n > 3 && v.time > m.rollAt && v.planes.some(o => rival(me, o) && !o.out && dist(o.b, b) < skill.wary && Math.abs(turn(Math.atan2(o.b.x - b.x, o.b.z - b.z) - o.b.yaw)) < 0.3)) { k.roll = true; m.rollAt = v.time + 2.5 / skill.keen + Math.random() * 2; k.boost ||= b.fuel > 0.4; }
  return k;
}
