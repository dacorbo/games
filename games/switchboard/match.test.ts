import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { SwitchboardMatch } from './match.ts';
import { random } from '../../shared/music.ts';
import { Music } from '../../shared/server/music.ts';

function setup(n: number, change: Partial<G.Settings> = {}, seed = n) {
  const people = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new SwitchboardMatch({ players: () => people, settings: { ...G.defaults(), ...change }, music: new Music(() => 0) }, random(seed));
  const run = (s: number) => { for (let i = 0; i < Math.ceil(s * 60 - 1e-6); i++) m.tick(); };
  const drop = (id: number) => { people.find(p => p.id === id)!.connected = false; m.leave(id); };
  const back = (id: number) => { people.find(p => p.id === id)!.connected = true; m.join(id); };
  const gone = (id: number) => { drop(id); people.splice(people.findIndex(p => p.id === id), 1); m.remove(id); };
  const arrive = (id: number) => { people.push({ id, name: 'p' + id, color: id, connected: true }); m.join(id); };
  const owns = () => people.filter(p => p.connected).map(p => ({ id: p.id, ...m.viewFor(p.id) }));
  /** Works a call out from nothing but what the connected players can see. */
  const solve = (callId: number) => {
    const all = owns(), notes = all.flatMap(o => o.notes), by = all.find(o => o.calls.some(c => c.id === callId));
    assert.ok(by, 'someone has the call');
    const call = by.calls.find(c => c.id === callId)!;
    let who = call.ask.who ?? notes.find(x => x.k === 'trade' && x.trade === call.ask.trade)?.who, kin: number | null | undefined = call.ask.kin;
    if (call.split) {
      const scraps = all.flatMap(o => o.scraps).filter(s => s.caller === call.caller);
      assert.equal(scraps.length, 1, 'someone hears the rest');
      kin = scraps[0].kin;
    }
    if (kin !== null && kin !== undefined) {
      const pair = notes.find(x => x.k === 'kin' && x.kin === kin && (x.who === who || x.and === who)) as Extract<G.Note, { k: 'kin' }> | undefined;
      assert.ok(pair, 'someone knows the pair');
      who = pair.who === who ? pair.and : pair.who;
    }
    const places = notes.filter(x => (x.k === 'moved' || x.k === 'lives') && x.who === who) as Extract<G.Note, { house: number }>[];
    const at = places.find(x => x.k === 'moved') ?? places[0];
    assert.ok(at, 'someone knows where they are');
    const board = all.find(o => o.houses.some(h => h.house === at.house));
    assert.ok(board, 'someone has the house');
    return { by: by.id, to: board.id, house: at.house };
  };
  const connect = (id: number) => {
    const s = solve(id), cord = m.view().cords.findIndex(c => c === 'free');
    if (cord < 0) return;
    m.input(s.by, { a: 'plug', on: 'call', id, cord });
    m.input(s.to, { a: 'plug', on: 'house', id: s.house, cord });
  };
  const score = () => m.view().through;
  const begin = () => run(G.INTRO + 0.1);
  /** Runs until a call is waiting, and returns it. */
  const call = () => { for (let i = 0; i < 60 * 60 && !m.calls.length; i++) m.tick(); return m.calls[0]; };
  return { m, people, run, drop, back, gone, arrive, owns, solve, connect, score, begin, call };
}

test('everything read aloud is easy to tell apart', () => {
  for (const list of [G.NAMES, G.HOUSES, G.CORDS]) assert.equal(new Set(list.map(s => s[0])).size, list.length);
  const keys = [...G.NAMES, ...G.HOUSES, ...G.CORDS].map(s => s.split(' ')[0].toLowerCase());
  const far = (a: string, b: string) => { let d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const e = [i]; for (let j = 1; j <= b.length; j++) e[j] = Math.min(d[j] + 1, e[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); d = e; } return d[b.length]; };
  keys.forEach((a, i) => keys.slice(i + 1).forEach(b => assert.ok(far(a, b) > 2 || a[0] !== b[0], `${a} and ${b}`)));
  assert.equal(new Set(G.CALLERS).size, G.CALLERS.length);
  assert.ok(G.TRADES.length >= G.NAMES.length);
});

for (let n = 2; n <= 8; n++) test(`${n} players can answer every call all night, knowing only what is in front of them`, () => {
  for (let seed = 0; seed < 4; seed++) {
    const { m, owns, connect, score, run, begin } = setup(n, {}, seed * 100 + n);
    begin();
    const kinds = new Set<string>();
    while (m.phase === 'play') {
      for (const c of m.calls) {
        if (c.cord === null) connect(c.id);
        kinds.add(c.kind);
        assert.notEqual(c.holder, m.jacks.find(j => j.house === m.at.get(c.target))!.holder, 'never a one-person job');
        if (c.scrap) assert.notEqual(c.scrap.holder, c.holder);
      }
      run(0.5);
    }
    const held = owns();
    assert.equal(held.flatMap(o => o.houses).length, G.residentsFor(n));
    assert.deepEqual(m.view().report!.stages.map(s => s[1] + s[2]), [0, 0, 0, 0, 0]);
    assert.deepEqual([...kinds].sort(), ['kin', 'name', 'split', 'trade']);
    run(G.OVER + 0.1);
    assert.equal(m.result, `Dawn! ${score()} calls put through`);
  }
});

test('views say nothing about what anyone else holds', () => {
  for (const n of [2, 5, 8]) {
    const { m, owns, begin, run, connect } = setup(n);
    begin();
    let split = 0;
    for (let i = 0; i < 1600 && m.phase === 'play'; i++) {
      if (i % 12 === 0) for (const c of m.calls) if (c.cord === null) connect(c.id);
      const v = m.view();
      assert.deepEqual(Object.keys(v).sort(), ['clock', 'cords', 'done', 'events', 'left', 'lost', 'phase', 'report', 'stage', 'through', 'waiting', 'water', 'wrong']);
      assert.ok(v.cords.every(c => typeof c === 'string'));
      assert.ok(v.events.every(e => Object.keys(e).every(k => k === 'e' || (e.e === 'seats' && (k === 'id' || k === 'here')))));
      const all = owns(), once = (xs: unknown[]) => assert.equal(new Set(xs.map(x => JSON.stringify(x))).size, xs.length);
      once(all.flatMap(o => o.houses.map(h => h.house))); once(all.flatMap(o => o.calls.map(c => c.id))); once(all.flatMap(o => o.notes)); once(all.flatMap(o => o.scraps.map(s => s.caller)));
      for (const o of all) for (const c of o.calls) {
        assert.deepEqual(Object.keys(c).sort(), ['ask', 'caller', 'cord', 'full', 'id', 'left', 'opening', 'split'], 'not the answer');
        if (c.split) { split++; assert.equal(c.ask.kin, undefined); assert.ok(!o.scraps.some(s => s.caller === c.caller)); }
      }
      run(0.25);
    }
    assert.ok(split);
    assert.deepEqual(m.viewFor(99), { calls: [], scraps: [], houses: [], notes: [] });
  }
});

test('only the holder can work a line, and bad input does nothing', () => {
  const { m, solve, begin, call, run, score } = setup(3);
  m.input(1, { a: 'plug', on: 'house', id: m.jacks[0].house, cord: 0 });
  begin();
  const c = call(), s = solve(c.id), not = [1, 2, 3].find(i => i !== s.by)!;
  for (const bad of [null, 5, 'x', [], {}, { a: 'plug' }, { a: 'plug', on: 'call', id: c.id }, ...[-1, 99, 0.5, NaN, '0', null, 'length'].map(cord => ({ a: 'plug', on: 'call', id: c.id, cord })), { a: 'pull', on: 'call', id: c.id }, { a: 'plug', on: '__proto__', id: c.id, cord: 0 }]) m.input(s.by, bad);
  m.input(not, { a: 'plug', on: 'call', id: c.id, cord: 0 });
  m.input(99, { a: 'plug', on: 'house', id: s.house, cord: 0 });
  assert.ok(m.view().cords.every(x => x === 'free'));
  m.input(s.by, { a: 'plug', on: 'call', id: c.id, cord: 1 });
  m.input(s.to, { a: 'plug', on: 'house', id: s.house, cord: 1 });
  assert.equal(m.view().cords[1], 'ringing');
  m.input(not, { a: 'pull', on: 'call', id: c.id });
  run(G.RING + 0.1);
  assert.equal(score(), 1);
  m.input(s.to, { a: 'pull', on: 'house', id: s.house });
  assert.equal(m.view().cords[1], 'talking');
  run(G.TALK + 0.1);
  assert.equal(m.view().cords[1], 'free');
});

test('a cord takes one caller and one house, and a plug can be moved or pulled before it answers', () => {
  const { m, solve, begin, call, run, score } = setup(2);
  begin();
  const c = call(), s = solve(c.id), other = m.jacks.find(j => j.holder === s.to && j.house !== s.house)!;
  m.input(s.by, { a: 'plug', on: 'call', id: c.id, cord: 0 });
  m.input(s.to, { a: 'plug', on: 'house', id: other.house, cord: 0 });
  m.input(s.to, { a: 'plug', on: 'house', id: s.house, cord: 0 });
  assert.equal(m.jacks.find(j => j.house === s.house)!.cord, null);
  m.input(s.to, { a: 'pull', on: 'house', id: other.house });
  run(G.RING + 0.1);
  assert.deepEqual([m.water, score()], [0, 0]);
  m.input(s.by, { a: 'plug', on: 'call', id: c.id, cord: 2 });
  m.input(s.to, { a: 'plug', on: 'house', id: s.house, cord: 2 });
  assert.deepEqual([m.view().cords[0], m.view().cords[2]], ['free', 'ringing']);
});

test('a wrong number frees the cord and raises the water, and the caller stays', () => {
  const { m, solve, begin, call, run } = setup(2);
  begin();
  const c = call(), s = solve(c.id), wrong = m.jacks.find(j => j.holder === s.to && j.house !== s.house)!;
  m.input(s.by, { a: 'plug', on: 'call', id: c.id, cord: 0 });
  m.input(s.to, { a: 'plug', on: 'house', id: wrong.house, cord: 0 });
  run(G.RING + 0.05);
  assert.equal(m.water, G.WRONG);
  assert.deepEqual([m.calls[0], c.cord, wrong.cord, m.view().cords[0]], [c, null, null, 'free']);
});

test('ignored callers flood the exchange, and the report says what happened', () => {
  const { m, begin, run } = setup(4);
  begin(); run(400);
  assert.match(m.result!, /^The exchange flooded at \d+:\d0 (AM|PM)$/);
  const r = m.view().report!;
  assert.ok(!r.won && r.fastest === null);
  assert.equal(r.stages.reduce((a, s) => a + s[1], 0), Math.ceil(G.FULL / G.LOST));
});

test('the night gets worse: harder calls, quicker, people move, cords drown', () => {
  const early = setup(4), s = G.defaults();
  early.begin();
  assert.ok(G.gap(4, 1, s) < G.gap(4, 0, s));
  const kinds: Set<string>[] = G.STAGES.map(() => new Set());
  let moved = 0, dead = 0;
  while (early.m.phase === 'play') {
    const { m } = early;
    for (const c of m.calls) if (!c.age || c.cord === null) { kinds[m.stage].add(c.kind); early.connect(c.id); }
    const v = m.view();
    moved += v.events.filter(e => e.e === 'moved').length;
    if (m.stage < 2) assert.equal(moved, 0);
    if (m.stage < 4) assert.ok(!v.cords.includes('dead'));
    dead = v.cords.filter(c => c === 'dead').length;
    early.run(0.2);
  }
  assert.deepEqual([...kinds[0]], ['name']);
  assert.ok(kinds[1].has('trade') && kinds[2].has('kin') && kinds[3].has('split') && !kinds[1].has('kin') && !kinds[2].has('split'));
  assert.ok(moved > 4 && dead === 2);
});

test('a move leaves the stale address with someone who was not told, and never touches a wanted person', () => {
  const { m, begin, run, connect } = setup(3, { length: 600 });
  begin();
  let last = new Map(m.at), moves = 0;
  while (m.phase === 'play') {
    const wanted = new Set(m.calls.map(c => c.target));
    m.tick();
    for (const [who, house] of m.at) if (last.get(who) !== house) {
      moves++;
      assert.ok(!wanted.has(who));
      const about = m.slips.filter(s => s.note.who === who), slip = about.filter(s => s.note.k === 'moved'), old = about.find(s => s.note.k === 'lives')!;
      assert.equal(slip.length, 1);
      assert.notEqual(slip[0].holder, old.holder);
    }
    last = new Map(m.at);
    for (const c of m.calls) if (c.cord === null) connect(c.id);
  }
  assert.ok(moves > 4);
  run(1);
});

test('settings turn moves and crossed wires off', () => {
  const { m, begin, run, connect } = setup(3, { moves: 0, crossed: 0, length: 300 });
  begin();
  while (m.phase === 'play') { for (const c of m.calls) { assert.ok(!c.scrap); if (c.cord === null) connect(c.id); } run(0.5); }
  assert.ok(!m.slips.some(s => s.note.k === 'moved'));
});

test('a dropped player gets exactly the same things back', () => {
  const { m, begin, drop, back, call, owns, solve } = setup(4);
  begin();
  const c = call(), id = c.holder, before = JSON.stringify({ ...m.viewFor(id), calls: m.viewFor(id).calls.map(x => x.id) });
  m.input(id, { a: 'plug', on: 'call', id: c.id, cord: 0 });
  drop(id);
  assert.deepEqual(m.viewFor(id), { calls: [], scraps: [], houses: [], notes: [] });
  assert.equal(owns().flatMap(o => o.houses).length, m.jacks.length);
  solve(c.id);
  assert.equal(c.cord, 0);
  const spare = c.left;
  back(id); drop(id); back(id);
  assert.equal(c.left, spare, 'reconnecting never stalls a caller twice');
  assert.equal(JSON.stringify({ ...m.viewFor(id), calls: m.viewFor(id).calls.map(x => x.id) }), before);
});

test('down to one player, every call can still be put through', () => {
  const { m, begin, gone, run, connect, call, score } = setup(8, {}, 5);
  begin(); call();
  for (let id = 8; id > 1; id--) { gone(id); for (const c of m.calls) if (c.cord === null) connect(c.id); run(1); }
  const had = score();
  while (m.phase === 'play') { for (const c of m.calls) if (c.cord === null) connect(c.id); run(0.5); }
  assert.ok(score() > had + 10);
  assert.equal(m.view().report!.won, true);
  assert.ok([...m.jacks, ...m.slips].every(h => h.home === 1 && h.holder === 1));
});

test('late joiners take a fair share, and a new call needs two people again', () => {
  const { m, begin, arrive, owns, run, connect } = setup(2);
  begin();
  for (let id = 3; id <= 8; id++) arrive(id);
  for (const o of owns()) { assert.ok(o.houses.length >= 1); assert.ok(o.notes.length >= 3); }
  while (m.phase === 'play') { for (const c of m.calls) if (c.cord === null) connect(c.id); run(0.5); }
  assert.equal(m.view().report!.won, true);
});

test('the storm waits for an empty room, and a stranger can pick it up', () => {
  const { m, begin, call, drop, people, run, arrive, connect, score } = setup(2);
  begin();
  const c = call(), left = c.left;
  drop(1); drop(2);
  const t = m.time, now = c.left;
  assert.ok(now <= left + G.GRACE);
  run(30);
  assert.deepEqual([m.time, c.left], [t, now]);
  for (const id of [1, 2]) { people.splice(people.findIndex(p => p.id === id), 1); m.remove(id); }
  arrive(3);
  connect(c.id); run(G.RING + 0.1);
  assert.equal(score(), 1);
  arrive(4);
  assert.ok(m.viewFor(4).houses.length >= 5);
});

test('players coming and going at random never strand a call', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = random(seed), { m, people, begin, run, drop, back, gone, arrive, solve, connect } = setup(5, { length: 300, pressure: 80 }, seed);
    let next = 6;
    begin();
    while (m.phase === 'play') {
      const p = people[Math.floor(r() * people.length)], k = r(), here = people.filter(q => q.connected).length;
      if (!p.connected) { if (k < 0.5) back(p.id); else if (k < 0.7) gone(p.id); }
      else if (k < 0.15 && here > 1) drop(p.id);
      else if (k < 0.2 && here > 1) gone(p.id);
      else if (k < 0.3 && people.length < 8) arrive(next++);
      for (const c of m.calls) { solve(c.id); if (c.cord === null && r() < 0.5) connect(c.id); }
      run(1);
    }
  }
});
