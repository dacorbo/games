import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { PigeonMatch, stoolPigeon } from './match.ts';
import { random } from '../../shared/music.ts';
import { testMatch } from '../../kit/testing/match.ts';
import { Room, type Player } from '../../shared/server/room.ts';

/** A match whose stool pigeon is player `cat`, and whose other dice are always the same. */
function setup(n = 5, change: Partial<G.Settings> = {}, cat = 1) {
  const r = random(7);
  let first = true;
  const pick = (k: number) => { if (first) { first = false; return cat - 1; } return Math.floor(r() * k); };
  const t = testMatch({ ...stoolPigeon, start: ctx => new PigeonMatch(ctx as ConstructorParameters<typeof PigeonMatch>[0], pick) }, n, { ...G.defaults(), ...change }), { m, people } = t;
  const seq = new Map<number, number>();
  const run = (s: number) => { t.tick(Math.ceil(s * 60 - 1e-6)); };
  const move = (id: number, act = false, wipe = false, dx = 0, dy = 0) => { const q = (seq.get(id) ?? 0) + 1; seq.set(id, q); t.input(id, { a: 'move', seq: q, dx, dy, act, wipe }); };
  const hold = (id: number, s: number, act: boolean, wipe = false) => { for (let i = 0; i < s * 60; i++) { move(id, act, wipe); t.tick(); } move(id); t.tick(); };
  const seat = (id: number) => m.seats.find(s => s.id === id)!;
  const at = (id: number, spot: number) => { const [x, y] = G.SPOTS[spot]; Object.assign(seat(id), { x, y: spot < 2 ? y + 1.1 : spot < 4 ? y - 1.1 : y }); };
  const press = (id: number, spot: number) => { at(id, spot); hold(id, 0.05, true); };
  const work = (id: number, spot: number) => { at(id, spot); hold(id, G.WORK + 0.1, true); };
  const wipe = (id: number, spot: number) => { at(id, spot); hold(id, G.WIPE + 0.1, false, true); };
  const dirty = () => { m.wait = 0; m.input(m.cat, { a: 'dirty' }); assert.ok(m.armed); };
  /** Makes one letter from tray to window, with players taking turns. */
  const letter = (ids: number[]) => {
    press(ids[0], G.TRAY);
    const l = seat(ids[0]).carry!;
    for (let i = 0; i < 3; i++) {
      const s = l.steps[i];
      press(ids[i], s); // puts it down, and the same press may not finish it
      work(ids[i], s);
      press(ids[(i + 1) % 3], s);
    }
    press(ids[0], G.WINDOW);
    return l;
  };
  const stare = (target: number, by: number[]) => { for (const id of by) m.input(id, { a: 'eye', id: target }); run(G.HEAT + 0.1); };
  const stand = (id: number, x: number) => { seat(id).x = x; };
  run(G.INTRO + 0.05);
  assert.equal(m.phase.name, 'play');
  return { t, m, people, run, move, hold, seat, at, press, work, wipe, dirty, letter, stare, stand };
}
const own = (m: PigeonMatch, id: number) => m.viewFor(id);

test('a letter worked by three pigeons goes out and comes home', () => {
  const { m, run, letter } = setup();
  letter([2, 3, 4]);
  assert.equal(m.flying.length, 1);
  run(G.FLIGHT[1] + 0.1);
  assert.equal(m.delivered, 1); assert.equal(m.strikes, 0);
});

test('nobody does two jobs in a row, unless everyone else is away', () => {
  const { m, people, press, work, seat } = setup();
  press(2, G.TRAY);
  const l = seat(2).carry!;
  press(2, l.steps[0]); work(2, l.steps[0]);
  assert.equal(l.done, 1);
  press(2, l.steps[0]); press(2, l.steps[1]); work(2, l.steps[1]);
  assert.equal(l.done, 1);
  if (seat(2).carry) press(2, l.steps[1]);
  for (const p of people) if (p.id !== 2) p.connected = false;
  work(2, l.steps[1]);
  assert.equal(l.done, 2);
  assert.equal(m.phase.name, 'play');
});

test('letters only go to their next station, and only finished ones leave', () => {
  const { m, press, seat } = setup();
  press(2, G.TRAY);
  const l = seat(2).carry!, wrong = [0, 1, 2, 3].find(i => i !== l.steps[0])!;
  press(2, wrong); assert.equal(seat(2).carry, l);
  press(2, G.WINDOW); assert.equal(seat(2).carry, l);
  press(2, G.TRAY); assert.equal(seat(2).carry, null);
  press(3, G.TRAY); assert.equal(seat(3).carry, l);
  assert.equal(m.flying.length, 0);
});

test('full beaks trade for a finished letter instead of blocking each other', () => {
  const { m, at, press, seat } = setup();
  press(2, G.TRAY);
  const l = seat(2).carry!, s = l.steps[0];
  const done = { id: 99, steps: [s, (s + 1) % 4, (s + 2) % 4], done: 1, last: 3, spoiled: false, prints: [] };
  m.stations[s].letter = done;
  at(2, s); press(2, s);
  assert.equal(seat(2).carry, done); assert.equal(m.stations[s].letter, l);
});

test('a fouled tool ruins the next letter, and the case names every feather found on its tools', () => {
  const { m, run, dirty, press, work, seat, letter } = setup();
  press(2, G.TRAY);
  const l = seat(2).carry!, s = l.steps[0];
  press(2, s); dirty(); work(1, s);
  assert.equal(l.spoiled, false); assert.ok(m.stations[s].foul);
  press(2, s); press(2, G.TRAY);
  // Force the next letter through the same tool.
  m.tray = [{ id: 50, steps: [s, (s + 1) % 4, (s + 2) % 4], done: 0, last: 0, spoiled: false, prints: [] }];
  letter([2, 3, 4]);
  assert.equal(m.stations[s].foul, null); assert.ok(m.fouls[0].hit);
  run(G.FLIGHT[1] + 0.1);
  assert.equal(m.strikes, 1); assert.equal(m.delivered, 0);
  assert.equal(m.cases[0].prints.find(p => p.station === s)!.print!.id, 1);
});

test('wiping cleans the tool and its feather, and only the wiper learns what they found', () => {
  const { m, dirty, wipe } = setup();
  dirty(); wipe(1, 0);
  assert.ok(m.stations[0].foul); assert.equal(m.stations[0].print, null);
  m.stations[0].print = { id: 4, color: 3, name: 'p4' };
  wipe(2, 0);
  assert.deepEqual([own(m, 2).found!.fouled, m.stations[0].foul, m.stations[0].print], [true, null, null]);
  assert.equal(own(m, 3).found, null);
  wipe(2, 0);
  assert.equal(own(m, 2).found!.fouled, false);
});

test('only the stool pigeon can foul, and only when it is ready', () => {
  const { m, wipe } = setup();
  m.input(1, { a: 'dirty' }); assert.ok(!m.armed); // not ready
  m.wait = 0;
  m.input(2, { a: 'dirty' }); m.input(9, { a: 'dirty' }); assert.ok(!m.armed);
  m.input(1, { a: 'dirty' }); assert.ok(m.armed);
  wipe(2, 1); assert.equal(m.stations[1].foul, null);
  wipe(1, 1); assert.ok(m.stations[1].foul); assert.ok(m.wait > 0);
  m.input(1, { a: 'dirty' }); assert.ok(!m.armed);
});

test('junk input changes nothing', () => {
  const { t, m, run, seat } = setup();
  const before = [seat(2).x, seat(2).y, seat(2).eye];
  for (const bad of [null, 5, 'x', [], {}, { a: 'move' }, { a: 'move', seq: 1, dx: NaN, dy: 0 }, { a: 'move', seq: 1.5, dx: 1, dy: 0 }, { a: 'move', seq: 1, dx: '1', dy: 0 },
    { a: 'eye', id: 2 }, { a: 'eye', id: 99 }, { a: 'eye', id: '__proto__' }, { a: 'sing', id: 3 }, { a: 'call', n: '__proto__' }, { a: 'call', n: 99 }, { a: 'call', n: 2 }, { a: 'talk', text: {} }, { a: 'talk', text: ' \u0000 ' }]) t.input(2, bad);
  run(0.2);
  assert.deepEqual([seat(2).x, seat(2).y, seat(2).eye], before);
  assert.deepEqual(m.view().events, []);
});

test('sending moves faster does not walk faster', () => {
  const { run, m, move, seat } = setup();
  Object.assign(seat(2), { x: 1, y: 5 });
  for (let i = 0; i < 60; i++) { for (let j = 0; j < 4; j++) move(2, false, false, 1, 0); m.tick(); }
  assert.ok(seat(2).x - 1 < G.SPEED * 1.25);
  run(0.1);
});

test('talk is trimmed and rate limited', () => {
  const { t, m } = setup();
  m.view();
  t.input(2, { a: 'talk', text: '  ' + 'a'.repeat(200) });
  t.input(2, { a: 'talk', text: 'again' });
  assert.deepEqual(m.view().events, [{ e: 'talk', id: 2, text: 'a'.repeat(G.TALK_MAX) }]);
});

test('more than half the others must keep staring to put someone on the stool', () => {
  const { t, m, run, stare } = setup();
  stare(1, [2, 3]); assert.equal(m.phase.name, 'play');
  m.input(4, { a: 'eye', id: 1 }); run(G.HEAT - 0.5);
  m.input(4, { a: 'eye', id: 0 }); run(1); assert.equal(m.phase.name, 'play');
  stare(1, [4]); assert.equal(m.phase.name, 'grill'); assert.equal(m.trial!.id, 1);
  assert.deepEqual([m.view().trial!.cage, m.view().trial!.spring], [0, 0]);
  const x = m.seats[0].x;
  t.input(1, { a: 'move', seq: 9999, dx: 1, dy: 0 }); run(0.2);
  assert.equal(m.seats[0].x, x);
  m.input(2, { a: 'sing', id: 3 }); assert.equal(m.trial!.sing, 0);
  m.input(1, { a: 'sing', id: 3 }); assert.equal(m.trial!.sing, 3);
});

test('caging the stool pigeon wins it for the crew', () => {
  const { m, run, stare, stand } = setup();
  stare(1, [2, 3, 4]);
  for (const id of [2, 3, 4]) stand(id, 3);
  run(G.defaults().grill + 0.1);
  assert.equal(m.phase.name, 'over'); assert.equal(m.result, null);
  assert.deepEqual([m.view().reveal!.win, m.view().reveal!.id], ['crew', 1]);
  run(G.OVER);
  assert.equal(m.result, 'The crew wins! p1 was the stool pigeon.');
});

test('caging the wrong pigeon costs a strike and clears them', () => {
  const { m, run, stare, stand, seat } = setup();
  stare(2, [1, 3, 4]);
  for (const id of [1, 3, 4]) stand(id, 3);
  run(G.defaults().grill + G.VERDICT + 0.1);
  assert.equal(m.strikes, 1); assert.equal(m.phase.name, 'play'); assert.ok(seat(2).caged > 0);
  assert.equal(m.view().reveal, null);
  run(G.CAGED); assert.equal(seat(2).caged, 0);
  m.input(3, { a: 'eye', id: 2 }); assert.equal(seat(3).eye, 0);
});

test('a tie lets them go, and they are safe for a while', () => {
  const { m, run, stare, stand } = setup();
  stare(1, [2, 3, 4]);
  stand(2, 3); stand(3, 3); stand(4, 15); stand(5, 15);
  run(6 + G.VERDICT);
  assert.equal(m.phase.name, 'play'); assert.equal(m.strikes, 0);
  run(G.REST); stare(1, [2, 3, 4]); assert.equal(m.phase.name, 'play');
  run(G.SPRUNG); assert.equal(m.phase.name, 'grill');
});

test('the quota wins for the crew; strikes or the clock win for the cat', () => {
  const a = setup(); a.m.delivered = a.m.quota - 1; a.letter([2, 3, 4]); a.run(G.FLIGHT[1] + 0.1); assert.equal(a.m.reveal!.win, 'crew');
  const b = setup(); b.m.strikes = 5; b.run(0.1); assert.equal(b.m.reveal!.win, 'cat');
  const c = setup(5, { time: 180 }); c.run(180.1); assert.equal(c.m.reveal!.win, 'cat'); c.run(G.OVER); assert.equal(c.m.result, 'p1, the stool pigeon, wins!');
});

test('letters in the air when the shift ends still count', () => {
  const { m, run, letter } = setup();
  letter([2, 3, 4]);
  m.delivered = m.quota - 1; m.shift = 0.01;
  run(0.5); assert.equal(m.phase.name, 'play');
  run(G.FLIGHT[1]); assert.equal(m.reveal!.win, 'crew');
});

// ---- secrecy ----
/** Plays the same busy script whoever the stool pigeon is, and returns everything each browser was sent. */
function script(cat: number, foul: boolean, until: 'caught' | 'before', sneaky = cat) {
  const s = setup(5, {}, cat), { m } = s, sent: { view: string; own: string[] }[] = [], tick = m.tick.bind(m);
  m.tick = () => { tick(); sent.push({ view: JSON.stringify(m.view()), own: [1, 2, 3, 4, 5, 6].map(i => JSON.stringify(m.viewFor(i))) }); };
  m.wait = 0;
  if (foul) m.input(sneaky, { a: 'dirty' });
  for (const i of [3, 2, 1, 0]) s.wipe(1, i);
  s.letter([2, 3, 4]);
  m.input(2, { a: 'talk', text: 'hm' }); m.input(1, { a: 'call', n: 0 });
  s.stare(5, [1, 2, 3]);
  s.run(G.defaults().grill + G.VERDICT + 1);
  if (until === 'caught') s.run(20);
  return { sent, m };
}

test('what everyone is sent is the same whoever the stool pigeon is', () => {
  const runs = [1, 2, 3, 4, 5].map(cat => script(cat, false, 'caught').sent);
  for (const r of runs.slice(1)) assert.deepEqual(r.map(x => x.view), runs[0].map(x => x.view));
  // A player's own data only says something about themselves.
  runs.forEach((r, c) => runs[(c + 1) % 5].forEach((x, i) => [0, 1, 2, 3, 4, 5].forEach(p => {
    if (p !== c && p !== (c + 1) % 5) assert.equal(r[i].own[p], x.own[p]);
  })));
  const { m } = script(1, false, 'before');
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(i => own(m, i).role), ['cat', 'crew', 'crew', 'crew', 'crew', 'watching']);
  assert.deepEqual([2, 3, 4, 5, 6].map(i => own(m, i).dirty), [null, null, null, null, null]);
});

test('fouling a tool changes nothing anyone else is sent until the letter is caught', () => {
  const clean = script(1, false, 'caught'), foul = script(1, true, 'caught');
  assert.equal(foul.m.fouls.length, 1);
  assert.ok(foul.m.fouls[0].hit, 'the script uses the fouled tool');
  const caught = foul.sent.findIndex(x => x.view.includes('"caught"')), home = clean.sent.findIndex(x => x.view.includes('"home"'));
  assert.ok(caught > 0); assert.equal(caught, home); // bad news takes exactly as long as good news
  for (let i = 0; i < caught; i++) {
    assert.equal(foul.sent[i].view, clean.sent[i].view);
    for (const p of [1, 2, 3, 4, 5]) assert.equal(foul.sent[i].own[p], clean.sent[i].own[p]);
  }
});

test('an honest pigeon pressing the dirty key leaves no trace', () => {
  assert.deepEqual(script(1, true, 'caught', 2).sent, script(1, false, 'caught').sent);
});

test('before the end, nothing any browser gets names the secret fields', () => {
  for (const { view } of script(3, true, 'caught').sent) assert.doesNotMatch(view, /spoiled|foul"|fouls|"cat"|armed|"role"/);
});

// ---- comings and goings ----
test('late joiners watch, so nobody is cleared by arriving late', () => {
  const { m, people } = setup();
  people.push({ id: 6, name: 'late', color: 5, connected: true });
  m.join(6);
  m.input(6, { a: 'eye', id: 1 }); m.input(6, { a: 'talk', text: 'it was p1' });
  assert.equal(m.seats.length, 5); assert.equal(own(m, 6).role, 'watching');
  assert.ok(!m.view().events.some(e => e.e === 'talk'));
});

test('a reconnect keeps the role, puts back the letter, and a reloaded browser can move again', () => {
  const { t, m, people, run, seat, press, move } = setup();
  press(1, G.TRAY);
  const l = seat(1).carry;
  for (let i = 0; i < 100; i++) { move(1); m.tick(); }
  people[0].connected = false; m.leave(1); run(5);
  assert.equal(seat(1).carry, null); assert.deepEqual(m.tray, [l]); assert.equal(m.phase.name, 'play');
  people[0].connected = true; m.join(1);
  assert.equal(own(m, 1).role, 'cat');
  Object.assign(seat(1), { x: 9, y: 6 });
  t.input(1, { a: 'move', seq: 1, dx: 1, dy: 0 }); run(0.1);
  assert.ok(seat(1).x > 9); assert.equal(own(m, 1).ack, 1);
});

test('disconnecting looks the same for the stool pigeon as for anyone', () => {
  const look = (cat: number) => { const s = setup(5, {}, cat); s.people[1].connected = false; s.m.leave(2); s.run(5); return JSON.stringify(s.m.view()); };
  assert.equal(look(2), look(1));
});

test('the stool pigeon leaving for good ends the match with no winner', () => {
  const { m, people, run } = setup();
  people.shift(); m.remove(1);
  assert.deepEqual([m.reveal!.win, m.reveal!.name], ['none', 'p1']);
  run(G.OVER + 0.1); assert.equal(m.result, 'No winner. p1 was the stool pigeon.');
});

test('a crew pigeon leaving shrinks the quota, and too few left calls it off', () => {
  const { m, people, run } = setup();
  const before = m.quota;
  people.pop(); m.remove(5); assert.ok(m.quota < before); run(0.1); assert.equal(m.phase.name, 'play');
  people.pop(); m.remove(4); run(0.1); assert.equal(m.phase.name, 'play');
  people.pop(); m.remove(3); assert.equal(m.reveal!.win, 'none');
});

test('a suspect leaving for good calls off the grilling', () => {
  const { m, people, run, stare } = setup();
  stare(5, [1, 2, 3]); assert.equal(m.phase.name, 'grill');
  people.pop(); m.remove(5); run(0.1);
  assert.equal(m.phase.name, 'play'); assert.equal(m.trial, null);
});

test('a whole room: roles go only to their owner, and a rematch deals again', () => {
  const room = new Room('TST', [stoolPigeon]), got: any[][] = [];
  const ps = Array.from({ length: 5 }, (_, i) => { got.push([]); return room.join('p' + i, 't' + i, s => got[i].push(JSON.parse(s))) as Player; });
  const run = (s: number) => { for (let i = 0; i < s * 60; i++) room.tick(); };
  room.pick(ps[0], 'stool-pigeon');
  const dealt = new Set<number>();
  for (let k = 0; k < 40; k++) {
    room.start(ps[0]); run(0.1);
    dealt.add((room.match as PigeonMatch).cat);
    const roles = got.map(g => g.findLast(m => m.t === 'view').own.role);
    assert.equal(roles.filter(r => r === 'cat').length, 1);
    room.toSetup(ps[0]);
  }
  assert.ok(dealt.size > 1);
  room.start(ps[0]);
  const m = room.match as PigeonMatch;
  m.phase.enter('play'); m.strikes = 99; run(G.OVER + 0.5);
  assert.equal(room.phase, 'ended');
  assert.match(got[0].findLast(x => x.t === 'room').room.result, /the stool pigeon, wins!/);
  room.start(ps[0]); assert.equal(room.phase, 'match');
});

test('a short press made during a stall still counts, and the walk catches up', () => {
  // Half a second in which nothing arrives, then all of it at once.
  const stall = (ticks: number, press: number) => {
    const { t, m, seat, run } = setup(4, {}, 4), s = seat(1);
    run(1); // owed as much as can be
    s.x = G.SPOTS[G.TRAY][0]; s.y = G.SPOTS[G.TRAY][1] + 1.1;
    let seq = 0;
    for (let i = 0; i < ticks; i++) { t.tick(); }
    for (let i = 0; i < ticks; i++) t.input(1, { a: 'move', seq: ++seq, dx: 0, dy: 0, act: i >= press && i < press + 3, wipe: false });
    t.tick(); const now = own(m, 1).ack;
    t.tick(40);
    return { carry: !!s.carry, now, end: own(m, 1).ack };
  };
  for (const ticks of [12, 18, 24, 30]) {
    const r = stall(ticks, 1);
    assert.deepEqual(r, { carry: true, now: 10, end: ticks }, `${ticks} ticks`);
  }
  // A longer one than is kept loses the end of it, never the beginning.
  assert.deepEqual(stall(60, 20), { carry: true, now: 10, end: 30 });
});
