import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as K from './protocol.ts';
import { PaintballMatch, paintball } from './match.ts';
import { HOLD, plain, SKILLS, type Crew } from './robot.ts';
import { skillOf, temperOf } from './temper.ts';
import { guideOf } from './nav.ts';
import { MAPS, worldOf } from './maps/index.ts';
import { isLarge, lieAt } from './world.ts';
import { testYard } from './maps/test-yard.ts';
import { Kit } from './kit.ts';
import type { Kind } from './plan.ts';
import { testMatch } from '../../kit/testing/match.ts';

// They look for a way for a millisecond a tick, so by the real clock no two matches would go alike, even from one seed.
mock.method(performance, 'now', () => 0);
const yard = testYard();
const seeded = (s: number) => () => (s = s * 16807 % 2147483647) / 2147483647;
/** Outside a real match nothing gives it time to learn the map. */
const learn = async (w: typeof yard) => { while (!guideOf(w, 200)) await new Promise(f => setTimeout(f, 11)); };
function setup(n: number, change: Partial<G.Settings> = {}, w = yard, seed = 3) {
  const t = testMatch({ ...paintball, start: ctx => new PaintballMatch({ ...ctx, settings: ctx.settings as G.Settings }, w, seeded(seed)) }, n, { map: 0, ...change }), { m } = t;
  while (m.phase.is('ready')) t.tick();
  const go = (n: number) => { for (let i = 0; i < n && !m.phase.is('over'); i++) { t.tick(); if (i % 2) m.view(); } };
  const come = (id: number) => t.join(id, id - 1);
  const robots = () => m.players.filter(p => p.bot);
  return { m, go, gone: t.remove, come, robots };
}

test('how many robots play', () => {
  const s = G.defaults();
  assert.equal(paintball.info.players[0], 1);
  for (const [robots, n, want] of [[-1, 1, 3], [-1, 2, 0], [0, 1, 0], [2, 1, 2], [5, 4, 4], [7, 1, 7], [7, 8, 0]]) {
    assert.equal(G.robotsFor({ ...s, robots }, n), want);
    const t = setup(n, { robots });
    assert.equal(t.robots().length, want);
    const v = t.m.view();
    assert.equal(new Set(v.players.map(p => p.id)).size, n + want);
    for (const p of v.players) { assert.equal(p.id < 0, !!p.bot); assert.ok(p.id > -100); }
    assert.equal(new Set(v.players.map(p => p.color)).size, n + want, 'colours');
    const red = v.players.filter(p => p.team === 0).length; assert.ok(Math.abs(red * 2 - n - want) <= 1, 'balance');
  }
});

test('alone with robots: splat one, be splatted, win, lose and go again', async () => {
  await learn(yard);
  const { m, go } = setup(1, { mode: G.FREE_FOR_ALL, robots: 1, goal: 10 }), me = m.find(1)!, r = m.find(-1)!;
  const duel = () => { me.body = { ...me.body, x: 10, y: 0, z: -20 }; };
  let seq = 0;
  // They are put face to face until each has splatted the other.
  for (let i = 0; i < 6000 && !me.outs; i++) { if (!r.alive || !me.alive) { go(1); continue; } me.shield = r.shield = 0; duel(); go(1); if (i % 400 === 0) { r.body.x = 10; r.body.z = -26; r.body.y = 0; } }
  assert.ok(me.outs && r.splats, 'never splatted by the robot');
  while (!me.alive) go(1);
  for (let i = 0; i < 600 && !me.splats; i++) {
    if (!me.alive || !r.alive) { go(1); continue; }
    me.shield = 100; r.shield = 0; Object.assign(me.body, { x: 10, y: 0, z: -20, vx: 0, vz: 0 }); Object.assign(r.body, { x: 10, y: 0, z: -24, vx: 0, vz: 0 }); r.trail = [];
    m.input(1, { a: 'run', k: [K.pack(++seq, K.tidy({ ...K.IDLE, b: K.FIRE, yaw: 0, pitch: -0.1 }))] }); go(1);
  }
  assert.ok(me.splats, 'never splatted the robot');
  me.splats = 10; go(1); assert.equal(m.phase.name, 'over'); assert.deepEqual(m.view().won, ['p1']);
  const again = setup(1, { mode: G.FREE_FOR_ALL, robots: 1, goal: 10 }); again.m.find(-1)!.splats = 10; again.go(1);
  assert.deepEqual(again.m.view().won, [again.robots()[0].bot]);
  for (let i = 0; i < 400 && !again.m.result; i++) again.m.tick();
  assert.match(again.m.result!, new RegExp(again.robots()[0].bot));
  assert.equal(setup(1).m.phase.name, 'play');
});

test('alone with no robots there is nothing to forfeit, and it ends when time is up', () => {
  for (const mode of [0, 1, 2, 3, 4]) {
    const { m } = setup(1, { mode, robots: 0, minutes: 3 });
    for (let i = 0; i < 180 * 60 - 1; i++) m.tick();
    assert.equal(m.phase.name, 'play'); m.tick(); assert.equal(m.phase.name, 'over'); assert.equal(m.view().won!.length, 1);
    while (!m.result) m.tick();
  }
});

test('people leaving: on while someone has an opponent, over when nobody is left', () => {
  const a = setup(2, { robots: 2 }); a.gone(1); assert.equal(a.m.phase.name, 'play'); a.gone(2); assert.equal(a.m.phase.name, 'over'); a.m.view();
  const b = setup(2, { robots: 0 }); b.gone(1); assert.equal(b.m.phase.name, 'over');
  const c = setup(1, { robots: 0 }); c.come(2); c.gone(2); assert.equal(c.m.phase.name, 'play'); c.gone(1); assert.equal(c.m.phase.name, 'over');
});

test('a late joiner takes a robot’s place when the field is full or the teams would be uneven', () => {
  const a = setup(1, { robots: 7 }); a.m.tally = [4, 2]; a.come(2);
  assert.equal(a.m.players.length, 8); assert.equal(a.robots().length, 6); assert.deepEqual(a.m.tally, [4, 2]);
  assert.equal(a.m.players.filter(p => p.team === 0).length, 4); assert.ok(a.m.find(2)!.alive);
  assert.notEqual(a.m.find(1)!.team, a.m.find(2)!.team);
  const b = setup(1, { robots: 3 }); b.come(2); assert.equal(b.m.players.length, 4);
  const c = setup(1, { robots: 2 }); c.come(2); assert.equal(c.m.players.length, 4); assert.equal(c.robots().length, 2);
  const d = setup(1, { robots: 2, mode: G.FREE_FOR_ALL }); d.come(2); assert.equal(d.robots().length, 2);
  for (let i = 2; i <= 8; i++) if (!a.m.find(i)) a.come(i);
  assert.equal(a.robots().length, 0); assert.equal(new Set(a.m.players.map(p => p.color)).size, 8);
  a.go(60);
});

test('skill makes them quicker and steadier', () => {
  for (const k of ['notice', 'wild'] as const) assert.ok(SKILLS[0][k] > SKILLS[1][k] && SKILLS[1][k] > SKILLS[2][k]);
});

const crewOf = (m: PaintballMatch) => (m as unknown as { crew: Crew }).crew;
const yawOf = (k: { yaw: number }, from: { x: number; z: number }, to: { x: number; z: number }) => Math.abs(Math.atan2(Math.sin(k.yaw - Math.atan2(from.x - to.x, from.z - to.z)), Math.cos(k.yaw - Math.atan2(from.x - to.x, from.z - to.z))));

test('each robot is its own: a temper of its own that lasts the match, and the same again from the same seed', async () => {
  await learn(yard);
  const tempers = (seed: number) => { const t = setup(1, { robots: 7 }, yard, seed); t.go(30); return t.robots().map(p => crewOf(t.m).robot(p)); };
  const a = tempers(3), b = tempers(3), c = tempers(4);
  assert.deepEqual(a.map(r => r.temper), b.map(r => r.temper));
  assert.notDeepEqual(a.map(r => r.temper), c.map(r => r.temper));
  for (const k of ['bold', 'patient', 'steady', 'quick', 'jumpy', 'restless', 'spray', 'range'] as const) {
    const v = a.map(r => r.temper[k]);
    assert.ok(Math.max(...v) - Math.min(...v) > 0.3, k);
  }
  const notice = a.map(r => r.skill.notice);
  assert.ok(Math.max(...notice) / Math.min(...notice) > 1.3, 'some notice sooner than others');
  // Splatted and back, still the same robot.
  const t = setup(1, { robots: 1 }), r = t.robots()[0], was = crewOf(t.m).robot(r).temper;
  r.alive = false; r.back = 1; t.go(3);
  assert.ok(r.life > 1); assert.equal(crewOf(t.m).robot(r).temper, was);
  assert.ok(crewOf(t.m).robot(r).mood.sore > 0.9, 'sore after a splat');
});

test('on the whole Easy, Normal and Hard keep their order, though one robot may beat another a level up', () => {
  const rnd = seeded(11), tempers = Array.from({ length: 300 }, () => temperOf(rnd));
  const mean = (level: number, k: 'notice' | 'wild' | 'turn') => Math.exp(tempers.reduce((a, t) => a + Math.log(skillOf(SKILLS[level], t)[k]), 0) / tempers.length);
  for (const k of ['notice', 'wild'] as const) assert.ok(mean(0, k) > mean(1, k) && mean(1, k) > mean(2, k), k);
  assert.ok(mean(0, 'turn') < mean(1, 'turn') && mean(1, 'turn') < mean(2, 'turn'));
  const easy = tempers.map(t => skillOf(SKILLS[0], t).wild), normal = tempers.map(t => skillOf(SKILLS[1], t).wild);
  assert.ok(Math.min(...easy) < Math.max(...normal), 'the steadiest easy robot is steadier than the shakiest normal one');
});

/** A robot facing someone standing in the open a few metres off, who is back on their feet at once when splatted. Each control it gives, and the hits. */
function duel(skill: number, seed: number, ticks = 360) {
  const t = setup(1, { mode: G.FREE_FOR_ALL, robots: 1, skill }, yard, seed), { m } = t, me = m.find(1)!, r = t.robots()[0], crew = crewOf(m), steps = crew.steps.bind(crew);
  const ks: K.Control[] = [];
  crew.steps = p => { const s = steps(p); ks.push(s[0].k); return s; };
  const d = 8 + seed % 7, a = r.yaw + (seed % 5 - 2) * 0.2;
  Object.assign(r.body, { x: 12, y: 0, z: -24, vx: 0, vz: 0 });
  Object.assign(me.body, { x: 12 - Math.sin(a) * d, y: 0, z: -24 - Math.cos(a) * d, vx: 0, vz: 0 });
  let hits = 0;
  for (let i = 0; i < ticks; i++) { me.shield = r.shield = 0; Object.assign(me.body, { vx: 0, vz: 0 }); t.go(1); hits += m.view().events.filter(e => e.e === 'hit' && e.on === 1).length; if (!me.alive) { me.alive = true; me.back = 0; } }
  return { ks, hits, me, r };
}

test('their aim settles: the first balls are further off than later ones, and Hard hits more than Normal, Normal more than Easy', async () => {
  await learn(yard);
  const hits = [0, 0, 0];
  let early = 0, late = 0, ne = 0, nl = 0;
  for (let seed = 1; seed <= 16; seed++) for (const skill of [0, 1, 2]) {
    const { ks, hits: h, me, r } = duel(skill, seed);
    hits[skill] += h;
    let shots = 0;
    for (const [i, k] of ks.entries()) if (k.b & K.FIRE) {
      const off = yawOf(k, r.body, me.body);
      if (shots++ < 3) { early += off; ne++; } else if (i > 120) { late += off; nl++; }
    }
  }
  assert.ok(ne && nl && early / ne > late / nl * 1.3, `first shots ${early / ne}, later ${late / nl}`);
  assert.ok(hits[0] < hits[1] && hits[1] < hits[2], `hits ${hits}`);
});

test('paint from behind startles them: no instant turn, then some spin round to face it and some run for it', async () => {
  await learn(yard);
  let spun = 0, ran = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const t = setup(1, { mode: G.FREE_FOR_ALL, robots: 1 }, yard, seed), { m } = t, me = m.find(1)!, r = t.robots()[0], crew = crewOf(m), steps = crew.steps.bind(crew);
    let last: K.Control = K.IDLE;
    crew.steps = p => { const s = steps(p); last = s[0].k; return s; };
    t.go(30);
    Object.assign(r.body, { x: 12, y: 0, z: -22, vx: 0, vz: 0 });
    // Behind them, and too low to be seen past.
    Object.assign(me.body, { x: 12 + Math.sin(last.yaw) * 7, y: 0, z: -22 + Math.cos(last.yaw) * 7, vx: 0, vz: 0, crouch: true });
    me.shield = 100;
    // Paint landing on them, stopped by their shield, as if from nowhere.
    crew.paint([r.body.x, r.body.y + 1, r.body.z], me, me.body);
    const at = { ...r.body };
    for (let i = 0; i < 4; i++) { t.go(1); assert.ok(yawOf(last, r.body, me.body) > 1.2, 'turned at once'); }
    let faced = false;
    for (let i = 0; i < 60; i++) { me.body.vx = me.body.vz = 0; t.go(1); faced ||= yawOf(last, r.body, me.body) < 0.8; }
    if (faced) spun++;
    else if (Math.hypot(r.body.x - at.x, r.body.z - at.z) > 1.5) ran++;
  }
  assert.ok(spun && ran, `spun ${spun}, ran ${ran}`);
});

test('robots in one match play differently, and between fights look about rather than straight ahead', async () => {
  await learn(yard);
  const { m } = setup(1, { mode: G.FREE_FOR_ALL, robots: 7, minutes: 3 }, yard, 5), crew = crewOf(m), steps = crew.steps.bind(crew);
  type Tally = { fight: number; fire: number; low: number; strafe: number; walk: number; away: number };
  const tally = new Map<number, Tally>();
  crew.steps = p => {
    const s = steps(p), k = s[0].k, r = crew.robot(p), b = p.body;
    if (!m.phase.is('play') || !p.alive) return s;
    const n = tally.get(p.id) ?? { fight: 0, fire: 0, low: 0, strafe: 0, walk: 0, away: 0 };
    tally.set(p.id, n);
    if (r.foe) { n.fight++; if (k.b & K.FIRE) n.fire++; if (k.b & K.CROUCH) n.low++; n.strafe += Math.abs(k.side); }
    else if (Math.hypot(b.vx, b.vz) > 3 && b.ground) { n.walk++; if (Math.abs(Math.atan2(Math.sin(k.yaw - Math.atan2(-b.vx, -b.vz)), Math.cos(k.yaw - Math.atan2(-b.vx, -b.vz)))) > 0.7) n.away++; }
    return s;
  };
  while (m.phase.is('play')) { m.tick(); m.view(); }
  const all = [...tally.values()], spread = (f: (n: Tally) => number) => { const v = all.map(f); return Math.max(...v) - Math.min(...v); };
  assert.equal(all.length, 7);
  assert.ok(spread(n => n.fire / n.fight) > 0.15, 'how much they fire');
  assert.ok(spread(n => n.low / n.fight) > 0.1, 'how much they crouch');
  assert.ok(spread(n => n.strafe / n.fight) > 0.1, 'how much they strafe');
  for (const n of all) assert.ok(n.away > n.walk * 0.03 && n.away < n.walk * 0.5, `looked away ${n.away} of ${n.walk}`);
});

test('three minutes of robots on every map: never stuck, never firing at someone they can’t see, never turning at once, never holding a spot for ever', async () => {
  for (const [map] of MAPS.entries()) {
    const w = worldOf(map);
    await learn(w);
    const { m } = setup(1, { map, mode: map % 2 ? G.FREE_FOR_ALL : G.TEAM_BATTLE, robots: isLarge(w) ? 23 : 7, minutes: 3 }, w, map + 2), crew = (m as unknown as { crew: { steps(p: unknown): { k: K.Control }[]; robots: Map<number, { foe: number; waiting: boolean; skill: { turn: number } }> } }).crew, steps = crew.steps.bind(crew);
    const yaws = new Map<number, [number, number]>();
    crew.steps = p0 => {
      const p = p0 as PaintballMatch['players'][number], s = steps(p), k = s[0].k, was = yaws.get(p.id);
      if (m.phase.is('play') && p.alive) {
        if (k.b & K.FIRE) assert.ok(m.players.some(o => o !== p && o.alive && (!m.teams || o.team !== p.team) && plain(m, p, o)), `${p.bot} fired blind`);
        if (was && was[1] === p.life) assert.ok(Math.abs(Math.atan2(Math.sin(k.yaw - was[0]), Math.cos(k.yaw - was[0]))) < crew.robots.get(p.id)!.skill.turn / 60 + 1e-3);
        yaws.set(p.id, [k.yaw, p.life]);
      }
      return s;
    };
    const at = new Map<number, { x: number; y: number; z: number; life: number; t: number }>(), stood = new Map<number, number>();
    let outs = 0, under = 0, up = 0;
    for (let t = 0; m.phase.is('play'); t++) {
      m.tick(); if (t % 2) m.view();
      if (t % 10) continue;
      for (const p of m.players) if (p.bot && p.alive) {
        const b = p.body, q = at.get(p.id), r = crew.robots.get(p.id)!;
        const h = b.y - lieAt(w, b.x, b.z);
        if (h < -1.3) under++; else if (h > 1.3) up++;
        // Standing still on purpose is no more than a hold at a time. Only a robot that means to go somewhere can be stuck.
        if (r.waiting) { const s = stood.get(p.id) ?? t; stood.set(p.id, s); assert.ok(t - s < G.ticks(HOLD + 1), `${w.name}: ${p.bot} stood at ${b.x}, ${b.y}, ${b.z} for ${(t - s) / 60} s`); } else stood.delete(p.id);
        if (!q || q.life !== p.life || r.foe || r.waiting || Math.hypot(b.x - q.x, b.y - q.y, b.z - q.z) > 1.5) at.set(p.id, { x: b.x, y: b.y, z: b.z, life: p.life, t });
        else assert.ok(t - q.t < 600, `${w.name}: ${p.bot} stuck at ${b.x}, ${b.y}, ${b.z}`);
      }
    }
    for (const p of m.players) outs += p.outs;
    assert.ok(outs > 20, `${w.name}: ${outs} outs`); assert.ok(under && up, `${w.name}: nobody climbed or went underground`);
  }
});

test('in hill modes they hold it', async () => {
  const w = worldOf(3);
  await learn(w);
  // Some minutes they only fight on the way up, as people do, but not most.
  let held = 0;
  for (const seed of [3, 4, 5, 6]) { const { m, go } = setup(1, { mode: G.KING_HILL, robots: 3 }, w, seed); go(3600); if (m.players.some(p => p.bot && m.scoreOf(p) > 0)) held++; }
  assert.equal(held, 4, `held it in ${held} of 4`);
});

test('over a match each has a way of playing of its own, which changes, and teammates don’t all do one thing', async () => {
  const w = worldOf(1);
  await learn(w);
  const { m } = setup(1, { mode: G.TEAM_BATTLE, robots: 7, minutes: 3 }, w, 7), crew = crewOf(m);
  const time = new Map<number, Partial<Record<Kind, number>>>();
  let same = 0, looks = 0;
  for (let t = 0; m.phase.is('play'); t++) {
    m.tick(); if (t % 2) m.view();
    if (t % 10) continue;
    for (const team of [0, 1]) {
      const kinds = m.players.filter(p => p.bot && p.alive && p.team === team).map(p => crew.robot(p).plan?.kind);
      if (kinds.length >= 3) { looks++; if (kinds.every(k => k === kinds[0])) same++; }
    }
    for (const p of m.players) if (p.bot && p.alive) {
      const k = crew.robot(p).plan?.kind, n = time.get(p.id) ?? {};
      if (k) n[k] = (n[k] ?? 0) + 1;
      time.set(p.id, n);
    }
  }
  const top = [...time.values()].map(n => Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]);
  assert.ok(new Set(top).size >= 3, `what each did most: ${top}`);
  for (const n of time.values()) assert.ok(Object.keys(n).length >= 2, `only ever ${Object.keys(n)}`);
  assert.ok(same < looks * 0.2, `a whole team doing one thing ${same} of ${looks}`);
});

test('on every map some lives are played with the Sniper, fought from further off, and they still splat people with it', async () => {
  const far = [0, 0], ticks = [0, 0], lives = [new Set<string>(), new Set<string>()], splats = [0, 0];
  for (const [map] of MAPS.entries()) for (const seed of [2, 3]) {
    const w = worldOf(map);
    await learn(w);
    const { m } = setup(1, { map, mode: (map + seed) % 2 ? G.FREE_FOR_ALL : G.TEAM_BATTLE, robots: 7, minutes: 3 }, w, seed), crew = crewOf(m), steps = crew.steps.bind(crew), chose = new Map<number, string>();
    crew.steps = p => {
      // The gun they chose a tick ago took.
      if (chose.get(p.id)?.startsWith(`${p.life} `)) assert.equal(chose.get(p.id), `${p.life} ${p.marker.gun}`);
      const s = steps(p), k = s[0].k, r = crew.robot(p), o = r.foe ? m.find(r.foe) : undefined, g = r.gun;
      chose.set(p.id, `${p.life} ${g}`);
      if (m.phase.is('play') && p.alive) {
        lives[g].add(`${map} ${seed} ${p.id} ${p.life}`);
        // In hand is that or something to throw or put down, so nothing sent could change it by mistake.
        assert.ok(K.itemOf(k) === g || K.itemOf(k) >= G.GRENADE);
        if (o) { far[g] += Math.hypot(o.body.x - p.body.x, o.body.z - p.body.z); ticks[g]++; }
      }
      return s;
    };
    while (m.phase.is('play')) { m.tick(); for (const e of m.view().events) if (e.e === 'out' && e.by < 0) splats[m.find(e.by)!.marker.gun]++; }
  }
  assert.ok(lives[G.SNIPER].size >= 8 && lives[G.SNIPER].size < lives[G.STANDARD].size, `lives ${lives.map(l => l.size)}`);
  assert.ok(far[G.SNIPER] / ticks[G.SNIPER] > far[G.STANDARD] / ticks[G.STANDARD] * 1.1, `fought from ${far[0] / ticks[0]} with the Standard, ${far[1] / ticks[1]} with the Sniper`);
  assert.ok(splats[G.SNIPER] >= lives[G.SNIPER].size / 3, `${splats[G.SNIPER]} Sniper splats in ${lives[G.SNIPER].size} lives`);
});

/** An open yard with a wall to duck behind at x 14, z 1 to 7. */
const walled = (() => { const k = new Kit({ name: 'walled', w: 64, d: 56 }); k.zone(-20, 0, 20, 6, 6); for (let i = 0; i < 8; i++) { k.spawn(0, -28, -14 + i * 4); k.spawn(1, 28, -14 + i * 4); } k.box(0.4, 3, 6, '#fff', 14, 0, 4); return k.done(); })();

test('a robot with a grenade lobs it after someone who ducks out of sight, near enough to catch them, and never on itself', async () => {
  await learn(walled);
  let thrown = 0, near = 0;
  const off: number[] = [];
  for (let seed = 1; seed <= 6; seed++) {
    const t = setup(1, { mode: G.FREE_FOR_ALL, robots: 1 }, walled, seed), { m } = t, me = m.find(1)!, r = t.robots()[0], bot = crewOf(m).robot(r);
    r.grenades = 1; bot.temper.grenades = 1;
    (bot as unknown as { hand: { yaw: number } }).hand.yaw = -Math.PI / 2;
    const at = (x: number, z: number, vx = 0, vz = 0) => Object.assign(me.body, { x, y: 0, z, vx, vz });
    // In the open in front of them until they are on it, then round behind the wall.
    for (let i = 0; i < 300 && !bot.foe; i++) { me.shield = 100; at(12, 0); Object.assign(r.body, { x: 0, y: 0, z: 0, vx: 0, vz: 0 }); t.go(1); }
    assert.ok(bot.foe, 'never saw them');
    for (let z = 0; z < 4; z += 0.1) { me.shield = 100; at(12, z, 0, 6); t.go(1); }
    for (let x = 12; x < 16; x += 0.1) { me.shield = 100; at(x, 4, 6, 0); t.go(1); }
    let boom: K.Vec | undefined;
    for (let i = 0; i < 240 && !boom; i++) { me.shield = 0; at(16, 4); t.go(1); for (const e of m.view().events) if (e.e === 'boom') boom = e.at; }
    assert.ok(r.alive);
    if (!boom) continue;
    thrown++;
    assert.ok(Math.hypot(boom[0] - r.body.x, boom[2] - r.body.z) > G.BLAST, 'at their own feet');
    off.push(Math.hypot(boom[0] - 16, boom[2] - 4));
    if (off.at(-1)! < G.BLAST) near++;
  }
  assert.ok(thrown >= 4, `threw ${thrown} of 6`);
  // Judged by eye, so no two land alike.
  assert.ok(near >= thrown / 2 && Math.max(...off) - Math.min(...off) > 1, `${near} of ${thrown} near enough, landing ${off.map(d => d.toFixed(1))} m off`);
});

test('a robot with a sentry on the hill modes puts it down covering the hill', async () => {
  for (const map of [0, 2]) for (const seed of [1, 2, 3]) {
    const w = worldOf(map);
    await learn(w);
    const t = setup(1, { map, mode: G.KING_HILL, robots: 1 }, w, seed), { m } = t, r = t.robots()[0];
    m.leave(1);
    r.sentries = 1;
    for (let i = 0; i < G.ticks(40) && !m.sentries.length; i++) t.go(1);
    const s = m.sentries[0], z = w.zone;
    assert.ok(s, 'never put it down');
    const d = Math.hypot(z.x - s.x, z.z - s.z), off = Math.atan2(Math.sin(Math.atan2(s.x - z.x, s.z - z.z) - s.yaw), Math.cos(Math.atan2(s.x - z.x, s.z - z.z) - s.yaw));
    assert.ok(d > 3 && d < G.SENTRY_RANGE - 3 && Math.abs(off) < G.SENTRY_ARC, `${d} m off, ${off} from facing it`);
  }
});

test('who they go after: whoever splatted them last, over someone a little nearer', async () => {
  await learn(yard);
  const first = (grudge: boolean) => {
    const t = setup(2, { mode: G.FREE_FOR_ALL, robots: 1 }, yard, 5), { m } = t, r = t.robots()[0], bot = crewOf(m).robot(r), a = m.find(1)!, b = m.find(2)!;
    t.go(1);
    if (grudge) { bot.mood.by = 2; bot.mood.sore = 1; }
    (bot.skill as { notice: number }).notice = 0.01;
    const yaw = (bot as unknown as { hand: { yaw: number } }).hand.yaw;
    for (let i = 0; i < 12 && !bot.foe; i++) {
      Object.assign(r.body, { x: 12, y: 0, z: -24, vx: 0, vz: 0 });
      for (const [p, d, s] of [[a, 8, 0.25], [b, 11, -0.25]] as const) { Object.assign(p.body, { x: 12 - Math.sin(yaw + s) * d, y: 0, z: -24 - Math.cos(yaw + s) * d, vx: 0, vz: 0 }); p.shield = 100; p.yaw = Math.atan2(p.body.x - 12, p.body.z + 24); }
      t.go(1);
    }
    return bot.foe;
  };
  assert.equal(first(false), 1);
  assert.equal(first(true), 2);
});

test('a match with robots goes exactly the same way again from the same seed', async () => {
  const w = worldOf(2);
  await learn(w);
  const run = () => {
    const { m, go } = setup(1, { mode: G.TEAM_BATTLE, robots: 7 }, w, 9);
    for (const p of m.players) if (p.bot) p.grenades = 1;
    go(G.ticks(60));
    return m.players.map(p => [p.body.x, p.body.y, p.body.z, p.splats, p.outs, p.grenades, p.marker.gun, p.bot ? crewOf(m).robot(p).plan?.kind : '']);
  };
  assert.deepEqual(run(), run());
});
