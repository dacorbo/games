import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import { BidMatch } from './match.ts';
import { Music } from '../../shared/server/music.ts';

function setup(n: number, change: Partial<G.Settings> = {}) {
  const people = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'p' + i, color: i, connected: true }));
  const m = new BidMatch({ players: () => people, settings: { ...G.defaults(), ...change }, music: new Music() });
  const run = (s: number) => { for (let i = 0; i < Math.ceil(s * 60 - 1e-6); i++) m.tick(); };
  const claim = (id: number, kind: unknown = 'junk') => m.input(id, { a: 'claim', lot: m.lot, kind });
  const bid = (id: number, amount: unknown) => m.input(id, { a: 'bid', lot: m.lot, n: amount });
  const talk = () => { for (const p of m.players) claim(p.id); m.tick(); assert.equal(m.phase, 'bid'); };
  const settle = () => { for (let i = 0; i < 60 * 30 && !m.settled; i++) m.tick(); assert.ok(m.settled); };
  const ready = () => { for (const p of m.players) m.input(p.id, { a: 'ready', lot: m.lot }); m.tick(); };
  const round = (...bids: number[]) => { talk(); bids.forEach((b, i) => bid(m.players[i].id, b)); m.tick(); assert.equal(m.phase, 'open'); settle(); };
  const drop = (id: number) => { people.splice(people.findIndex(p => p.id === id), 1); m.remove(id); };
  const worthOf = (id: number) => m.worth(m.players.find(p => p.id === id)!);
  return { m, people, run, claim, bid, talk, settle, ready, round, drop, worthOf };
}
const item = (kind: G.Kind, value = 0): G.Item => ({ kind, name: kind, value });
const sold = (...bids: number[]) => G.resolve(new Map(bids.map((b, i) => [i + 1, b])));

test('the highest bid wins, matching bids cancel out, and passing never wins', () => {
  assert.deepEqual(sold(20, 45, 30), { winner: 2, price: 45, cancelled: [] });
  assert.deepEqual(sold(45, 45, 30), { winner: 3, price: 30, cancelled: [1, 2] });
  assert.deepEqual(sold(45, 45, 30, 30, 5), { winner: 5, price: 5, cancelled: [1, 2, 3, 4] });
  assert.deepEqual(sold(45, 45), { winner: 0, price: 0, cancelled: [1, 2] });
  assert.deepEqual(sold(0, 0, 0), { winner: 0, price: 0, cancelled: [] });
});

test('pests ruin matching treasure, old and new, and nothing else', () => {
  const old = [{ ...item('cloth', 30), ruined: false }, { ...item('metal', 20), ruined: false }, { ...item('cloth', 10), ruined: true }];
  const { owned, ruined } = G.unpack(old, [item('moths'), item('cloth', 15), item('china', 25), item('junk')]);
  assert.equal(ruined, 45);
  assert.deepEqual(G.stock(owned), [0, 20, 25]);
  assert.deepEqual(G.stock(G.unpack(owned, [item('cloth', 40)]).owned), [40, 20, 25]); // they don't stay
});

test('crates have no repeats and valid values at every size', () => {
  for (let i = 0; i < 2000; i++) {
    const c = G.makeCrate(6, i % 3);
    assert.equal(new Set(c.map(x => x.name)).size, 6);
    for (const x of c) assert.ok(G.isTreasure(x) ? x.value >= 10 && x.value <= 40 && x.value % G.STEP === 0 : x.value === 0);
  }
});
test('peeks are different items, shared only when there are more players than items, and never the public one', () => {
  for (const gap of [0, 1]) for (let n = 2; n <= 8; n++) {
    const { m } = setup(n, { gap }), peeks = m.players.map(p => p.peek);
    assert.equal(new Set(peeks).size, Math.min(n, G.hiddenFor(n)));
    assert.ok(peeks.every(p => p >= gap && p < m.crate.length));
  }
});

test('bad claims and bids are ignored, and good ones are final', () => {
  const { m, claim, bid, talk } = setup(3);
  for (const bad of [null, 5, 'x', [], {}, { a: 'claim' }, { a: 'claim', lot: 1, kind: 'junk' }]) m.input(1, bad);
  for (const bad of ['__proto__', 'gold', 0, null, ['junk']]) claim(1, bad);
  bid(1, 5); claim(99);
  assert.equal(m.players[0].claim, null);
  assert.equal(m.players[0].bid, null);
  claim(1, 'goat'); claim(1, 'china');
  assert.equal(m.players[0].claim, 'goat');
  talk();
  for (const bad of [-5, 3, 5.5, 105, NaN, Infinity, '5', [5], null, undefined, {}]) bid(1, bad);
  m.input(1, { a: 'bid', lot: 4, n: 5 });
  assert.equal(m.players[0].bid, null);
  bid(1, 100); bid(1, 0);
  assert.equal(m.players[0].bid, 100);
});

test('the winner pays their own bid and gets the treasure, everyone earns wages, and the richest wins', () => {
  const { m, ready, round, run, worthOf } = setup(3, { crates: 4 });
  m.crate = [item('cloth', 40), item('china', 35), item('junk'), item('junk')];
  round(30, 60, 10);
  assert.deepEqual(m.players.map(p => p.cash), [100, 40, 100]);
  assert.equal(worthOf(2), 115);
  ready();
  assert.equal(m.lot, 1);
  assert.deepEqual(m.players.map(p => p.cash), [115, 55, 115]);
  assert.ok(m.players.every(p => p.claim === null && p.bid === null));
  for (let i = 1; i < 4; i++) { round(0, 0, 0); ready(); }
  assert.equal(m.phase, 'over');
  assert.equal(m.result, null);
  run(G.OVER + 0.1);
  assert.equal(m.result, 'p1 wins with $160!');
});
test('a tied game names both, or counts them', () => {
  for (const [n, want] of [[2, 'p0 and p1 tie!'], [4, '4-way tie!']] as const) {
    const { m, round, ready, run } = setup(n, { crates: 4 });
    for (let i = 0; i < 4; i++) { round(...Array(n).fill(0)); ready(); }
    run(G.OVER + 0.1);
    assert.equal(m.result, want);
  }
});
test('a crate two people fight over to a draw goes to nobody', () => {
  const { m, round } = setup(2);
  round(50, 50);
  assert.equal(m.sale.winner, 0);
  assert.deepEqual(m.players.map(p => p.cash), [100, 100]);
});

test('hidden items, claims and bids are secret until their moment', () => {
  const { m, claim, bid, settle } = setup(3);
  m.crate = [item('metal', 10), ...['Alpha', 'Beta', 'Gamma'].map((name): G.Item => ({ kind: 'china', name, value: 25 }))];
  const leaks = () => /Alpha|Beta|Gamma/.test(JSON.stringify(m.view()));
  const own = (id: number) => JSON.stringify(m.viewFor(id));
  const mine = (id: number) => m.crate[m.players[id - 1].peek].name;
  claim(1, 'goat');
  assert.ok(!leaks());
  assert.ok(m.view().players.every(p => p.claim === null && p.saw === null));
  for (const id of [1, 2, 3]) {
    assert.ok(own(id).includes(mine(id)));
    for (const other of [1, 2, 3]) if (other !== id) assert.ok(!own(id).includes(mine(other)));
  }
  assert.ok(!own(2).includes('goat'));
  assert.equal(m.viewFor(99), null);
  claim(2, 'junk'); claim(3, 'china'); m.tick();
  assert.deepEqual(m.view().players.map(p => p.claim), ['goat', 'junk', 'china']);
  bid(1, 35); bid(2, 0);
  assert.ok(!leaks());
  assert.ok(m.view().players.every(p => p.bid === null && p.saw === null));
  assert.equal(m.viewFor(3)!.bid, null);
  assert.equal(m.view().winner, 0);
  bid(3, 20); m.tick();
  assert.deepEqual(m.view().players.map(p => p.bid), [35, 0, 20]);
  assert.ok(!leaks());
  settle();
  assert.ok(leaks());
  assert.deepEqual(m.view().players.map(p => [p.saw, p.fibs]), [['china', 1], ['china', 1], ['china', 0]]);
});
test('every byte sent before the crate opens is the same whatever is hidden in it', () => {
  const { m, talk } = setup(4), see = () => { const { clock, left, ...v } = m.view(); return JSON.stringify(v); };
  const check = () => { const was = see(), kept = m.crate; m.crate = [kept[0], ...kept.slice(1).map(() => item('goat', 99))]; assert.equal(see(), was); m.crate = kept; };
  check(); talk(); check();
});

test('time runs out without stalling, and someone idle is not waited for again until they act', () => {
  const { m, run, claim, bid, settle } = setup(3);
  claim(1); claim(2); run(29); assert.equal(m.phase, 'talk');
  run(1.1); assert.equal(m.phase, 'bid');
  assert.deepEqual(m.players.map(p => p.dozing), [false, false, true]);
  bid(1, 20); bid(2, 10); m.tick();
  assert.equal(m.phase, 'open');
  assert.equal(m.sale.winner, 1);
  settle();
  for (const id of [1, 2]) m.input(id, { a: 'ready', lot: m.lot });
  m.tick(); assert.equal(m.lot, 1);
  m.input(3, { a: 'here' });
  claim(1); claim(2); m.tick(); assert.equal(m.phase, 'talk');
  claim(3); m.tick(); assert.equal(m.phase, 'bid');
});
test('a whole room asleep still reaches the end', () => {
  const { m, run } = setup(4, { crates: 9, time: 60 });
  run(9 * (120 + G.BIDS + 6 * G.REVEAL + G.LINGER + 1) + G.OVER);
  assert.equal(m.result, '4-way tie!');
});
test('someone broke is not waited for, and can pass', () => {
  const { m, talk, bid } = setup(2);
  m.players[1].cash = 0;
  talk(); bid(2, 5); assert.equal(m.players[1].bid, null);
  bid(1, 5); m.tick();
  assert.equal(m.phase, 'open');
  assert.ok(!m.players[1].dozing);
});

test('a dropped player is not waited for, keeps their place, and can come back', () => {
  const { m, people, claim, bid } = setup(3);
  claim(1); claim(2);
  people[2].connected = false; m.leave();
  m.tick(); assert.equal(m.phase, 'bid');
  const before = m.viewFor(3);
  people[2].connected = true; m.join(3, 2);
  assert.equal(m.players.length, 3);
  assert.deepEqual(m.viewFor(3), before);
  bid(1, 10); bid(2, 15); m.tick(); assert.equal(m.phase, 'bid');
  bid(3, 20); m.tick(); assert.equal(m.sale.winner, 3);
});
test('with everyone gone the auction waits out its timer instead of racing ahead', () => {
  const { m, people, run } = setup(3);
  for (const p of people) p.connected = false;
  run(10); assert.deepEqual([m.phase, m.lot], ['talk', 0]);
});
test('a bid from someone gone for good does not count, and a winner who leaves takes nothing', () => {
  const a = setup(3);
  a.talk(); a.bid(1, 90); a.drop(1); a.bid(2, 10); a.bid(3, 5); a.m.tick();
  assert.equal(a.m.sale.winner, 2);
  const b = setup(3);
  b.talk(); b.bid(1, 90); b.bid(2, 10); b.bid(3, 5); b.m.tick(); b.drop(1); b.settle();
  assert.deepEqual(b.m.players.map(p => p.cash), [100, 100]);
  b.ready(); assert.equal(b.m.lot, 1);
});
test('being left alone ends the match without opening the crate, even if nobody remains', () => {
  for (const rest of [1, 0]) {
    const { m, drop, run } = setup(2);
    drop(2); if (!rest) drop(1);
    assert.equal(m.phase, 'over');
    assert.ok(m.view().items.slice(1).every(i => i === null));
    run(G.OVER + 0.1);
    assert.equal(m.result, rest ? 'p0 wins with $100!' : 'Auction closed');
  }
});
test('a late arrival sits out the current crate, then plays with no more than the poorest', () => {
  const { m, people, claim, bid, round, ready } = setup(3);
  m.crate = [item('junk'), item('junk'), item('junk'), item('junk')];
  round(60, 0, 0); ready();
  people.push({ id: 9, name: 'late', color: 5, connected: true }); m.join(9, 5);
  const late = m.players[3];
  assert.equal(late.cash, 55);
  assert.equal(m.viewFor(9), null);
  claim(9); assert.equal(late.claim, null);
  for (const id of [1, 2, 3]) claim(id);
  m.tick(); assert.equal(m.phase, 'bid');
  bid(9, 5); assert.equal(late.bid, null);
  for (const id of [1, 2, 3]) bid(id, 0);
  m.tick(); assert.equal(m.phase, 'open');
  while (!m.settled) m.tick();
  assert.equal(m.view().players[3].saw, null);
  ready();
  assert.ok(late.in && m.viewFor(9));
  assert.equal(late.cash, 70);
});
