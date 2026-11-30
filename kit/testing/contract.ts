// What every game must get right, whatever it is about. Each function plays matches and throws if something is wrong.
import assert from 'node:assert/strict';
import { COLORS, MAX_PLAYERS, SPECTATOR, TICK, type Settings } from '../../shared/protocol.ts';
import type { ServerGame } from '../../shared/server/match.ts';
import { testMatch, type TestMatch } from './match.ts';
import { lagged } from './lag.ts';

/** What the contract can't know about a game by itself. */
export type Profile = {
  game: ServerGame;
  /** Every kind of thing its browsers send, as they'd send it now. `seq` counts up from 1 for each browser. */
  inputs: (view: any, own: any, id: number, seq: number) => unknown[];
  /** The phase in which those inputs count, which comes by itself within a minute. */
  play: string;
  /** Everyone listed in a view with an id, robots included. */
  roster: (view: any) => { id: number; color?: number }[];
  /** How far the server has got with someone's numbered inputs, if it says. */
  ack?: (own: any) => number;
  /** Exactly what a spectator is sent on their own, where a spectator must not be sent much. */
  watching?: (own: any) => void;
  /** Settings that fill empty seats with as many robots as there can be. */
  robots?: Settings;
  /** Whether no two people or robots ever wear the same color. */
  colors?: boolean;
};

const at = (p: Profile) => p.game.info.id;
const min = (p: Profile) => p.game.info.players[0];
const max = (p: Profile) => p.game.info.players[1];
const phase = (t: TestMatch) => t.view().phase as string;
export function toPlay(p: Profile, t: TestMatch) {
  assert.ok(t.until(() => phase(t) === p.play, 60), `${at(p)} never got to ${p.play}`);
}
/** Everyone plays for a while, each from their own browser. */
export function plays(p: Profile, t: TestMatch, seconds: number, ids = t.people.filter(q => q.connected).map(q => q.id), seq = { n: 0 }) {
  for (let i = 0; i < seconds / TICK && !t.over; i++) {
    seq.n++;
    if (i % 2 === 0) {
      // What was seen is what is played, as in a browser.
      const seen = t.seen(...ids);
      sound(seen);
      ids.forEach((id, k) => { for (const x of p.inputs(seen[k].view, seen[k].own, id, seq.n)) t.input(id, x); });
    } else ids.forEach(id => { for (const x of p.inputs(null, null, id, seq.n)) t.input(id, x); });
    t.tick();
  }
}

/** Only what JSON can carry, and no number that isn't one. */
export function sound(v: unknown, path = 'view') {
  if (v === null || v === undefined || typeof v === 'string' || typeof v === 'boolean') return;
  if (typeof v === 'number') { if (!Number.isFinite(v)) assert.fail(`${path} is ${v}`); return; }
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { if (v[i] === undefined) assert.fail(`${path}[${i}] is undefined`); sound(v[i], `${path}[${i}]`); } return; }
  if (typeof v !== 'object') assert.fail(`${path} is a ${typeof v}`);
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) assert.fail(`${path} is a ${proto.constructor?.name}`);
  for (const k in v) sound((v as any)[k], `${path}.${k}`);
}
export function everyoneSees(t: TestMatch) {
  const ids = [...t.people.map(p => p.id), SPECTATOR, 99_999];
  t.seen(...ids).forEach((s, i) => sound(s, `what ${ids[i]} sees`));
}
const start = (p: Profile, n: number, settings: Settings = {}, seed = 1) => testMatch(p.game, Math.min(max(p), Math.max(min(p), n)), settings, { seed });
const listed = (p: Profile, t: TestMatch, id: number) => p.roster(t.view()).some(r => r.id === id);

/** Someone turns up at any point, plays, and is sent everything. */
export function joinsMidMatch(p: Profile) {
  for (const when of ['start', 'play', 'late']) {
    const t = start(p, 2);
    const first = Object.keys(t.view());
    if (when !== 'start') toPlay(p, t);
    if (when === 'late') plays(p, t, 3);
    const q = t.join();
    const next = t.view();
    for (const k of first) assert.ok(k in next, `${at(p)}: after a join at ${when} the view has no ${k}`);
    everyoneSees(t);
    plays(p, t, 2);
    everyoneSees(t);
    // Until the room is full, as many as fit.
    while (t.people.length < MAX_PLAYERS) t.join();
    plays(p, t, 2);
    everyoneSees(t);
    t.remove(q.id);
    plays(p, t, 1);
  }
}
/** A dropped connection, a reload, and a second tab. */
export function leavesAndRejoins(p: Profile) {
  const t = start(p, 3);
  toPlay(p, t);
  const id = t.people[0].id, others = t.people.slice(1).map(q => q.id), seq = { n: 0 };
  plays(p, t, 2, undefined, seq);
  const was = p.ack?.(t.own(id));
  const was0 = p.ack && p.ack(t.own(others[0]));
  t.leave(id); everyoneSees(t);
  plays(p, t, 1, others, seq);
  t.join(id); everyoneSees(t);
  assert.equal(t.people.length, others.length + 1);
  // A reloaded page counts its inputs from the start again.
  if (p.ack && !t.over && phase(t) === p.play) {
    assert.ok(was! > 20, `${at(p)} heard nothing before: ${was}`);
    assert.ok(p.ack(t.own(others[0])) >= was0!, 'the others are still heard');
    plays(p, t, 1, [id]);
    const now = p.ack(t.own(id));
    assert.ok(now > 5 && now <= 62, `${at(p)} heard ${now} after a reload, ${was} before`);
    t.join(id); // the same person opens another tab
    plays(p, t, 1, [id]);
    assert.ok(p.ack(t.own(id)) > 5, `${at(p)} is deaf to a second tab`);
  }
  for (let i = 0; i < 5; i++) { t.leave(id); t.tick(2); t.join(id); t.tick(); }
  t.leave(id); t.leave(id); t.tick(); // twice is once
  everyoneSees(t);
}
/** Someone goes for good. They are no longer listed, and what they left behind holds up. */
export function removes(p: Profile) {
  for (const who of [0, 1, 2]) {
    const t = start(p, min(p) + 2), id = t.people[Math.min(who, t.people.length - 1)].id;
    toPlay(p, t); plays(p, t, 2);
    t.remove(id);
    everyoneSees(t);
    assert.ok(!listed(p, t, id) || phase(t) === 'over' || t.people.length === 0, `${at(p)} still lists someone who left`);
    plays(p, t, 2);
    t.input(id, p.inputs(t.view(), t.own(id), id, 1)[0]);
    t.lucky(() => t.m.leave(id)); t.lucky(() => t.m.remove(id)); t.lucky(() => t.m.remove(424242));
    t.tick(2); everyoneSees(t);
    // Someone else has their color now.
    if (t.people.length < MAX_PLAYERS) { t.join(); plays(p, t, 1); everyoneSees(t); }
  }
}
/** The room empties, one at a time or all at once, for good or not. */
export function allLeave(p: Profile) {
  for (const back of [true, false]) {
    const t = start(p, 2);
    toPlay(p, t); plays(p, t, 1);
    const ids = t.people.map(q => q.id);
    for (const id of ids) { t.leave(id); t.tick(3); }
    t.run(5); everyoneSees(t);
    for (const id of ids) if (back) t.join(id); else t.remove(id);
    everyoneSees(t);
    t.run(5); everyoneSees(t);
  }
}
/** Everyone who started is gone and everyone there came later. */
export function everyoneReplaced(p: Profile) {
  const t = start(p, 2), old = t.people.map(q => q.id);
  toPlay(p, t); plays(p, t, 1);
  for (const id of old) { t.join(); t.remove(id); plays(p, t, 0.5); everyoneSees(t); }
  plays(p, t, 2);
  for (const id of old) assert.ok(!listed(p, t, id) || phase(t) === 'over');
  t.run(5); everyoneSees(t);
}

const deep = (n: number): unknown => JSON.parse('['.repeat(n) + ']'.repeat(n));
const HOSTILE: unknown[] = [
  undefined, null, NaN, Infinity, -Infinity, 0, -0, -1, 0.5, 1e308, -1e308, 2 ** 53, 2 ** 53 - 1, -(2 ** 53) + 1, 2 ** 31, 4294967296, 1e-320,
  '', '0', '1', 'NaN', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'length', '\u0000', '💥'.repeat(200), true, false,
  [], [0], [[[0]]], [null], Array(900).fill(0), deep(500), {}, { length: 1e9 }, { id: 1 }, JSON.parse('{"__proto__":{"a":"run"}}'), JSON.parse('{"constructor":{"prototype":{"x":1}}}'),
  { toString: 1, valueOf: 1 }, [{ toString: 1, valueOf: 1 }],
];
const kindOf = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
export type Garbage = { tries: number; wrong: string[] };
/** Nothing a browser can send throws, breaks a number, or turns up in everyone's view as something it shouldn't be. Says everything that did. */
export function survivesGarbage(p: Profile, throughout: 'raw' | 'fields' = 'raw'): Garbage {
  const t = start(p, 2), kinds = new Map<string, string>(), odd = new Set<string>();
  let tries = 0, seq = 0;
  const look = (why: () => string) => {
    const v = t.view();
    try { sound({ v, own: t.own(t.people[0].id), all: t.own(SPECTATOR) }); } catch (e) { throw new Error(`${at(p)}, after ${why()}: ${(e as Error).message}`); }
    for (const [k, x] of Object.entries(v)) {
      const kind = kindOf(x);
      if (x === null || x === undefined) continue;
      if (!kinds.has(k)) kinds.set(k, kind);
      else if (kinds.get(k) !== kind) odd.add(`${at(p)}: view.${k} was a ${kinds.get(k)} and is a ${kind} after ${why()}`);
    }
  };
  const show = (x: unknown) => { try { return JSON.stringify(x)?.slice(0, 120) ?? String(x); } catch { return String(x); } };
  const send = (id: number, x: unknown) => {
    tries++;
    try { t.input(id, x); } catch (e) { odd.add(`${at(p)} threw on ${show(x)}: ${e}`); }
  };
  const all = () => {
    for (const { id } of t.people) {
      if (throughout === 'raw') for (const x of [...HOSTILE, 'run', 42n, Symbol('x'), () => 1, new Date(NaN)]) send(id, x);
      const seen = t.seen(id)[0];
      for (const [n, good] of p.inputs(seen.view, seen.own, id, 1).entries()) {
        if (!good || typeof good !== 'object') continue;
        for (const key of Object.keys(good)) {
          if (throughout === 'raw') { const { [key]: _, ...less } = good as any; send(id, less); continue; }
          for (const bad of HOSTILE) {
            // A fresh look each time, so that all but one part is something it would act on.
            const x = { ...(p.inputs(seen.view, seen.own, id, ++seq)[n] as object), [key]: bad };
            send(id, x);
            if (seq % 8 === 0) { t.tick(); look(() => show(x)); }
          }
          t.tick(); look(() => `bad ${key}`);
          t.lucky(() => t.m.join(id, t.people.find(q => q.id === id)!.color)); // a huge `seq` would leave it deaf to the rest
          seq = 0;
        }
        // Lists inside, such as a batch of controls.
        for (const [key, list] of Object.entries(good)) if (Array.isArray(list) && throughout === 'fields') for (const bad of HOSTILE) {
          send(id, { ...good, [key]: [bad] }); send(id, { ...good, [key]: [...list, bad, ...list] });
          if (Array.isArray(list[0])) for (let i = 0; i < list[0].length; i++) { send(id, { ...good, [key]: [list[0].map((x: unknown, k: number) => (k === i ? bad : k === 0 ? ++seq : x))] }); if (i === 0) t.tick(); }
          t.tick(); look(() => `${key} of ${show(bad)}`);
        }
      }
      t.tick(); look(() => 'a round of garbage');
    }
    for (const id of [0, -1, SPECTATOR, 1e9, NaN, '__proto__' as any]) for (const x of HOSTILE) { send(id, x); t.own(id); }
    assert.equal(({} as any).x, undefined, 'a prototype was written to');
    assert.equal(({} as any).a, undefined, 'a prototype was written to');
  };
  all(); toPlay(p, t); all(); t.run(3); all();
  // Every later phase it has, such as choosing between rounds.
  for (let was = new Set(['', 'intro', 'grid', 'countdown', 'count', p.play]), i = 0; i < 4; i++) {
    let now = '';
    if (!t.until(() => !was.has(now = phase(t)), 120)) break;
    was.add(now);
    // It may not be anybody's turn yet.
    for (let k = 0; k < 8 && !t.over && phase(t) === now; k++) { all(); t.run(1); }
  }
  t.run(3); look(() => 'everything');
  return { tries, wrong: [...odd] };
}

/** Every setting at its first and last choice, on its own and all together, with robots and without. */
export function viewsAreSound(p: Profile) {
  const s = p.game.info.settings, ends = (pick: (o: [number, string][]) => [number, string]) => Object.fromEntries(Object.entries(s).map(([k, x]) => [k, pick(x.options)[0]]));
  for (const settings of [{}, ends(o => o[0]), ends(o => o.at(-1)!), ...Object.entries(s).flatMap(([k, x]) => x.options.map(o => ({ [k]: o[0] }))).filter((_, i) => i % 3 === 0)]) {
    const t = start(p, 2, settings);
    everyoneSees(t); t.tick(30); everyoneSees(t);
  }
  for (const n of [min(p), max(p)]) {
    const t = start(p, n, p.robots);
    toPlay(p, t); plays(p, t, 4); everyoneSees(t);
  }
}
/** A spectator is sent the same things as everyone else, and nothing only one player knows. */
export function spectatorsSee(p: Profile) {
  const t = start(p, 3), first = Object.keys(t.view());
  const check = () => {
    const before = t.view(), { view, own } = t.watch();
    sound({ view, own });
    for (const k of first) assert.ok(k in view, `${at(p)}: a spectator's first view has no ${k}`);
    for (const k of Object.keys(before)) if (k in view && before[k] !== null && view[k] !== null) assert.equal(kindOf(view[k]), kindOf(before[k]), `${at(p)}: view.${k}`);
    p.watching?.(own);
    if (own === null) return;
    // Screens read both the same way, so anything in both is the same kind of thing.
    const mine = t.own(t.people[0].id);
    if (mine) for (const k of Object.keys(own)) if (k in mine && own[k] !== null && mine[k] !== null) assert.equal(kindOf(own[k]), kindOf(mine[k]), `${at(p)}: own.${k}`);
  };
  check(); toPlay(p, t); check(); plays(p, t, 3); check();
  // Nothing a spectator's browser might send gets anywhere. The room stops it, and so does the game.
  const ack = p.ack?.(t.own(SPECTATOR)) ?? 0;
  for (const x of p.inputs(t.view(), t.own(SPECTATOR), SPECTATOR, 1)) t.input(SPECTATOR, x);
  t.tick(2);
  assert.equal(p.ack?.(t.own(SPECTATOR)) ?? 0, ack);
  check();
}
/** Nobody's robot is ever taken for a person, or a spectator. */
export function robotIds(p: Profile) {
  const seen = new Set<number>();
  let robots = 0;
  for (const n of new Set([min(p), Math.min(max(p), min(p) + 2)])) {
    const t = start(p, n, p.robots), look = () => { for (const r of p.roster(t.view())) if (!t.people.some(q => q.id === r.id)) { robots++; if (r.id) seen.add(r.id); } };
    look(); toPlay(p, t); look();
    // Robots come and go as people do.
    t.remove(t.people[0].id); t.run(2); look(); t.join(); t.run(2); look();
  }
  for (const id of seen) assert.ok(id !== SPECTATOR && !(Number.isInteger(id) && id > 0 && id <= 1e5), `${at(p)} has a robot numbered ${id}, which is or will be someone's id`);
  if (p.robots) assert.ok(robots, `${at(p)} had no robots to check`);
}
/** No two people or robots in the same color, as people come and go. */
export function colorsDiffer(p: Profile) {
  for (const n of [min(p), Math.min(max(p), min(p) + 3)]) {
    const t = start(p, n, p.robots);
    const look = (why: string) => {
      const on = p.roster(t.view()).filter(r => r.color !== undefined), human = on.filter(r => t.people.some(q => q.id === r.id));
      // With more people and robots than there are colors, robots have to wear what's left.
      const worn = (on.length > COLORS.length ? human : on).map(r => r.color!);
      assert.equal(new Set(worn).size, worn.length, `${at(p)} colors ${why}: ${worn}`);
      assert.ok(worn.every(c => Number.isInteger(c) && c >= 0 && c < COLORS.length), `${at(p)} colors ${why}: ${worn}`);
    };
    look('at the start'); toPlay(p, t); look('in play');
    while (t.people.length < MAX_PLAYERS) { t.join(); look('as someone joins'); t.run(0.5); look('once they have'); }
    for (const q of t.people.slice(0, 3)) { t.remove(q.id); look('as someone goes'); t.run(0.5); look('once they have'); t.join(); t.run(0.5); look('once another has come'); }
  }
}
/** Behind a slow, uneven connection, numbered inputs are all heard, in order, and never before they were sent. */
export function hearsThroughLag(p: Profile) {
  if (!p.ack) return;
  const t = start(p, 1), id = t.people[0].id;
  toPlay(p, t);
  let seq = 0, ack = 0, worst = 0, last: any = null;
  const l = lagged(t, { [id]: {
    view: (_, own) => { last = own; const a = p.ack!(own); assert.ok(a >= ack && a <= seq, `${at(p)} acknowledged ${a} after ${ack} of ${seq}`); ack = a; worst = Math.max(worst, seq - a); },
    tick: () => p.inputs(null, last, id, ++seq)[0],
  } }, { delay: 0.08, jitter: 0.05, stall: { every: 1.5, seconds: 0.25 } });
  l.run(5);
  if (t.over || phase(t) !== p.play) return;
  assert.ok(ack > 220, `${at(p)} heard ${ack} of 300`);
  assert.ok(worst < 90, `${at(p)} fell ${worst} behind`);
}
