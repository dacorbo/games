import test from 'node:test';
import assert from 'node:assert/strict';
import { COLORS, SPECTATOR, type Person } from '../../shared/protocol.ts';
import { nextBar } from '../../shared/music.ts';
import { Music } from '../../shared/server/music.ts';
import { seeded } from '../math.ts';
import { Events } from './events.ts';
import { NotTwice, countIn, cutTo, endMusic, generated, shift } from './music.ts';
import { Phases } from './phase.ts';
import { byId, freeName, isRobot, robotId, robotName, robotOf } from '../robots.ts';
import { Seats } from './seats.ts';
import { leaders, outcome, placeOf, ranked } from './standings.ts';

const setup = (n: number) => {
  const people: Person[] = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, color: i, connected: true }));
  const seats = new Seats({ players: () => people }, (id, color) => ({ id, color, score: 0 }), ['Ann', 'Bob']);
  seats.addPeople();
  return { people, seats };
};
const colors = (s: { list: { color: number }[] }) => s.list.map(q => q.color);
const distinct = (a: number[]) => new Set(a).size === a.length && a.every(c => c in COLORS);

test('a robot’s id is never a person’s, nobody’s, a spectator’s or another robot’s', () => {
  const ids = Array.from({ length: 3000 }, (_, n) => robotId(n));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(id => id < 0 && id !== SPECTATOR && isRobot(id)));
  assert.deepEqual(ids.map(robotOf), ids.map((_, n) => n));
  assert.ok(!isRobot(SPECTATOR) && !isRobot(0) && !isRobot(1));
  assert.deepEqual([-1, -2, -3].map(id => robotName(['Ann', 'Bob'], id)), ['Ann', 'Bob', 'Ann']);
  assert.deepEqual([-2, 2, -1, 1].map(id => ({ id })).sort(byId).map(o => o.id), [1, 2, -1, -2]);
});
test('robots fill the seats, in colors of their own, and step aside', () => {
  const { people, seats } = setup(2);
  seats.staff(6);
  assert.equal(seats.list.length, 8); assert.ok(distinct(colors(seats)));
  seats.staff(3);
  assert.deepEqual(seats.robots.map(r => r.id), [-1, -2, -3]);
  const gone: number[] = [];
  seats.staff(1, { worst: r => r[0], gone: s => gone.push(s.id) });
  assert.deepEqual([gone, seats.robots.map(r => r.id)], [[-1, -2], [-3]]);
  seats.staff(2);
  assert.equal(seats.robots.at(-1)!.id, -8); // never an id that has been used, and -7 would be a second Ann
  seats.staff(99); assert.equal(seats.list.length, 8);
  seats.staff(0); assert.deepEqual(seats.people.map(p => p.id), [1, 2]);
  people.push({ id: 3, name: 'P3', color: 2, connected: false });
  seats.staff(8);
  assert.ok(!seats.robots.some(r => r.color === 2)); // theirs, though they have no seat
  assert.equal(seats.list.length, 7);
});
test('names and connections', () => {
  const { people, seats } = setup(2);
  const bot = seats.addRobot();
  people[1].connected = false;
  assert.deepEqual([1, 2, 9, bot.id, SPECTATOR, 0].map(id => seats.here(id)), [true, false, false, true, false, false]);
  assert.deepEqual([1, 2, 9, bot.id, SPECTATOR].map(id => seats.name(id)), ['P1', 'P2', '', 'Ann', '']);
  assert.equal(freeName(['Ann', 'Bob'], ['Ann']), 'Bob');
  assert.equal(freeName(['Ann'], ['Ann', 'P1']), 'Robot 3');
});
test('a newcomer takes over a robot, or a seat of their own, and keeps their color', () => {
  const { people, seats } = setup(2);
  seats.staff(6);
  const victim = seats.robots[0], twin = seats.robots[3], worn = victim.color, froms: number[] = [];
  victim.score = 7;
  people.push({ id: 3, name: 'P3', color: twin.color, connected: true });
  // Every color is worn, so the robot in theirs trades with the one they took over.
  const s = seats.newcomer(3, twin.color, r => r[0], (_, from) => froms.push(from));
  assert.equal(s, victim); assert.deepEqual([s.id, s.score, froms], [3, 7, [-1]]);
  assert.equal(twin.color, worn); assert.ok(distinct(colors(seats)));
  seats.staff(2);
  people.push({ id: 4, name: 'P4', color: seats.robots[0].color, connected: true });
  assert.equal(seats.newcomer(4, people[3].color).score, 0);
  assert.equal(seats.list.length, 6); assert.ok(distinct(colors(seats)));
  seats.vacate(s); assert.ok(isRobot(s.id)); assert.equal(s.score, 7);
});

test('phases count down, and a short clock only ever shortens', () => {
  const p = new Phases<'grid' | 'race'>('grid', 0.04);
  assert.deepEqual([p.tick(), p.tick(), p.tick(), p.left], [false, false, true, 0]);
  p.enter('race', 30);
  assert.deepEqual([p.t, p.is('grid', 'race'), p.hurry(20), p.hurry(20), p.hurry(25), p.left], [0, true, true, false, false, 20]);
});
test('standings', () => {
  const l = [{ id: 1, s: 3, k: 1 }, { id: 2, s: 5, k: 0 }, { id: 3, s: 5, k: 2 }, { id: 4, s: 5, k: 2 }], s = (t: typeof l[0]) => t.s, k = (t: typeof l[0]) => t.k;
  assert.deepEqual(ranked(l, s, k).map(t => t.id), [3, 4, 2, 1]);
  assert.deepEqual(leaders(l, s).map(t => t.id), [2, 3, 4]);
  assert.deepEqual(leaders(l, s, k).map(t => t.id), [3, 4]);
  assert.deepEqual(leaders([], s), []);
  assert.deepEqual(l.map(t => placeOf(l, t, s, k)), [4, 3, 1, 1]);
  assert.deepEqual(ranked(l, t => -Infinity * t.s).map(t => t.id), [1, 2, 3, 4]);
});
test('outcomes', () => {
  assert.deepEqual([[], ['', ''], ['A', ''], ['A', 'B'], ['A', '', 'B', 'C']].map(n => outcome(n)), ['Nobody wins!', 'Nobody wins!', 'A wins!', 'A and B tie!', '3-way tie!']);
  assert.equal(outcome(['A', 'B'], { pair: (a, b) => `${a} and ${b} share the keys!` }), 'A and B share the keys!');
  assert.equal(outcome(['A', 'B', 'C'], { tie: () => 'Nobody gets the wreck!' }), 'Nobody gets the wreck!');
});
test('events stay bounded, and each goes to one view', () => {
  const e = new Events<number>(3);
  for (let i = 0; i < 5; i++) e.add(i);
  e.must(9);
  assert.deepEqual([e.take(), e.take()], [[0, 1, 2, 9], []]);
  for (let i = 0; i < 5; i++) e.latest(i);
  assert.deepEqual([e.size, e.take()], [3, [2, 3, 4]]);
});

const musician = () => { let t = 100; const music = new Music(() => t); return { music, ctx: { music }, at: (n: number) => { t = n; } }; };
test('the ending is cued as each game did by hand', () => {
  for (const o of [{}, { seed: 5 }, { start: 107, seed: 9 }]) {
    const a = musician(), b = musician();
    a.music.cue('battle', 90, 1); b.music.cue('battle', 90, 1);
    const c = a.music.cue('champ', o.start, o.seed ?? 3); a.music.cue('lobby', c.start + 4, 1);
    endMusic(b.ctx, 'champ', { seed: 3, ...o });
    assert.deepEqual(b.music.cues.map(c => ({ ...c, seed: c.mode === 'lobby' ? 1 : c.seed })), a.music.cues);
  }
});
test('counting in, raising the stakes and cutting to another song', () => {
  const { music, ctx, at } = musician();
  countIn(ctx, 3, 'battle', { seed: 42 });
  assert.deepEqual(music.cues.map(c => [c.mode, c.seed]), [['countdown', 42], ['battle', 42]]);
  assert.ok(Math.abs(music.cues[1].start - music.cues[0].start - 3) < 1e-9);
  at(110);
  const was = music.playing()!, bar = nextBar(was, 110);
  assert.equal(shift(ctx, 'duel', ['stroll']), false);
  assert.equal(shift(ctx, 'duel', ['battle', 'duel']), true);
  assert.deepEqual(music.cues.at(-1), { mode: 'duel', seed: 42, start: bar.start, from: bar.from });
  at(120);
  const next = nextBar(music.playing()!, 120);
  assert.deepEqual([cutTo(ctx, 'hurry').start, music.cues.at(-1)!.from], [next.start, 0]);
  assert.equal(shift(musician().ctx, 'duel'), false);
  assert.ok(cutTo(musician().ctx, 'hurry').start > 100);
  assert.equal(generated(() => 0.5), generated(() => 0.5));
});
test('nothing comes up twice running in a room, and rooms don’t affect each other', () => {
  const songs = new NotTwice(), a = musician().ctx, b = musician().ctx, r = seeded(4), got = new Set<number>();
  for (let i = 0, last = -1; i < 200; i++) { const n = songs.pick(a, 4, r); assert.notEqual(n, last); got.add(last = n); }
  assert.equal(got.size, 4);
  for (let i = 0, last = -1; i < 200; i++) { const s = songs.seed(b, Math.floor(r() * 1e6), 3, r); assert.notEqual(s % 3, last); last = s % 3; }
  assert.equal(songs.pick(musician().ctx, 1), 0);
  songs.note(a, 2); assert.equal(songs.last(a), 2);
  songs.note(b, 0); assert.equal(songs.pick(b, 1), 0); assert.equal(songs.seed(b, 7, 1), 7); // the only one there is
});

test('robots never share a name while there is one to spare', () => {
  const people: Person[] = [], names = ['Ann', 'Bob', 'Cy', 'Di'];
  const seats = new Seats({ players: () => people }, (id, color) => ({ id, color }), names), r = seeded(5), ids = new Set<number>();
  const seen = () => {
    const all = seats.robots.map(q => seats.name(q.id));
    assert.equal(new Set(all).size, Math.min(all.length, names.length), all.join());
  };
  seats.staff(4); seen();
  for (let i = 0, id = 0; i < 400; i++) {
    const p = seats.people[0];
    if (r() < 0.5 && seats.robots.length) seats.newcomer(++id, 0, q => q[Math.floor(r() * q.length)]);
    else if (p) { seats.vacate(p); assert.ok(!ids.has(p.id)); ids.add(p.id); }
    seen();
  }
  // With more robots than names there is no helping it.
  seats.staff(8); assert.equal(new Set(seats.robots.map(q => q.id)).size, seats.robots.length);
});
