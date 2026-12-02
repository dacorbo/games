import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from './rules.ts';
import * as I from './items.ts';
import * as L from './level.ts';
import * as P from './physics.ts';
import { jailbreak } from './match.ts';
import { predict } from './predict.ts';
import { lagged } from '../../kit/testing/lag.ts';
import { testMatch } from '../../kit/testing/match.ts';

let seq = 0;
function setup(n: number, settings: Partial<G.Settings> = {}) {
  const t = testMatch(jailbreak, n, { robots: 0, ...settings }), { m } = t;
  const at = (id: number) => m.seats.find(id)!;
  /** Holds these controls for one tick. */
  const press = (id: number, k: Partial<P.Control> = {}) => { t.input(id, { seq: ++seq, ...P.IDLE, ...k }); t.tick(); };
  /** Stands near a spot and looks at it, `h` metres up, holding hotbar slot `slot`. */
  const lookAt = (id: number, spot: L.Spot, h: number, from: L.Spot, slot = 0) => {
    Object.assign(at(id), from);
    const d = P.apart(from, spot);
    return { look: Math.atan2(spot.x - from.x, spot.y - from.y), pitch: Math.atan2(1.62 - h, d), slot };
  };
  const give = (id: number, item: I.ItemId, count: number) => I.add(at(id).inv, item, count);
  return { ...t, m, t, at, press, lookAt, give, go: () => t.until(m => m.phase.is('play')) };
}
const npc = (id: L.NpcId) => L.NPCS.findIndex(n => n.id === id);
const offer = (id: L.NpcId, get: I.ItemId | '$', give?: I.ItemId) => I.SHOPS[id].offers.findIndex(o => o.get[0] === get && (!give || o.give[0] === give));

test('everyone wakes up in the hall with a hoe and no money', () => {
  const { m, go, at } = setup(2);
  assert.ok(go());
  for (const id of [1, 2]) { assert.equal(L.roomAt(at(id)), 'Hall'); assert.equal(I.count(at(id).inv, 'hoe'), 1); assert.equal(at(id).money, 0); }
  assert.notDeepEqual([at(1).x, at(1).y], [at(2).x, at(2).y]);
  assert.equal(m.crops.every(c => c === 1), true);
});
test('the hoe harvests ripe wheat, which grows back', () => {
  const { m, go, at, press, lookAt } = setup(1);
  go();
  const crop = L.CROPS[0], k = lookAt(1, crop, 0.2, { x: crop.x, y: crop.y + 1.6 });
  press(1, { ...k, hit: true }); press(1, k);
  for (let i = 0; i < 20; i++) press(1, k);
  assert.equal(I.count(at(1).inv, 'wheat'), I.HARVEST.wheat);
  assert.equal(I.count(at(1).inv, 'seeds'), I.HARVEST.seeds);
  assert.ok(m.crops[0] < 0.1);
});
test('the Trader buys wheat 16 for $1, more with the Money setting, and sells pickaxes', () => {
  for (const pay of [1, 5]) {
    const { go, at, press, give } = setup(1, { pay });
    go();
    give(1, 'wheat', 40);
    const trader = L.NPCS[npc('trader')];
    Object.assign(at(1), { x: trader.x, y: trader.y + 2 });
    press(1, { deal: I.shopDeal(npc('trader'), offer('trader', '$', 'wheat')) });
    assert.equal(at(1).money, 2 * pay);
    assert.equal(I.count(at(1).inv, 'wheat'), 8);
  }
  const { go, at, press } = setup(1);
  go();
  const trader = L.NPCS[npc('trader')];
  Object.assign(at(1), { x: trader.x, y: trader.y + 2 });
  at(1).money = 99;
  press(1, { deal: I.shopDeal(npc('trader'), offer('trader', 'wood_pick')) });
  assert.ok(!I.has(at(1).inv, 'wood_pick'), 'not enough money');
  at(1).money = 100;
  press(1, { deal: I.shopDeal(npc('trader'), offer('trader', 'wood_pick')) });
  assert.ok(I.has(at(1).inv, 'wood_pick'));
  assert.equal(at(1).money, 0);
});
test('shops only deal with someone standing near them', () => {
  const { go, at, press } = setup(1);
  go();
  at(1).money = 500;
  press(1, { deal: I.shopDeal(npc('kc1'), 0) });
  assert.ok(!I.has(at(1).inv, 'kc1'));
});
test('a wooden pickaxe mines coal slowly and can’t mine iron; a stone one mines both', () => {
  const { t, m, go, at, lookAt, give } = setup(1);
  go();
  give(1, 'wood_pick', 1);
  const coalAt = L.ORES.findIndex(o => !o.iron), ironAt = L.ORES.findIndex(o => o.iron), coal = L.ORES[coalAt], iron = L.ORES[ironAt];
  const hold = (ore: L.Spot, seconds: number, slot: number) => {
    const from = { x: ore.x - 1.8, y: ore.y };
    for (let i = 0; i < seconds * 60; i++) { const k = lookAt(1, ore, 0.6, from, slot); t.input(1, { seq: ++seq, ...P.IDLE, ...k, hit: true }); t.tick(); }
  };
  hold(coal, 2, 1);
  assert.equal(I.count(at(1).inv, 'coal'), 0, 'not yet');
  hold(coal, 1.2, 1);
  assert.equal(I.count(at(1).inv, 'coal'), 1);
  assert.ok(m.ores[coalAt] > 0, 'it is plain stone for a while');
  hold(iron, 4, 1);
  assert.equal(I.count(at(1).inv, 'iron_ore'), 0);
  give(1, 'stone_pick', 1);
  hold(iron, 2.7, at(1).inv.findIndex(x => x && x[0] === I.item('stone_pick')));
  assert.equal(I.count(at(1).inv, 'iron_ore'), 1);
});
test('a furnace turns iron ore into ingots, one at a time', () => {
  const { t, go, at, press, lookAt, give } = setup(1);
  go();
  give(1, 'iron_ore', 3);
  const f = { x: L.FURNACES[0], y: 19.3 }, k = lookAt(1, f, 0.8, { x: f.x, y: 21.5 }, 1);
  press(1, { ...k, hit: true }); press(1, k); t.run(0.3);
  assert.equal(I.count(at(1).inv, 'iron_ore'), 0);
  assert.equal(at(1).smelt, 3);
  t.run(I.SMELT * 2 + 0.2);
  assert.equal(I.count(at(1).inv, 'iron'), 2);
  t.run(I.SMELT);
  assert.equal(I.count(at(1).inv, 'iron'), 3);
});
test('keycard doors only open for someone with the card', () => {
  const { t, go, at, press, give } = setup(1);
  go();
  const walk = () => { Object.assign(at(1), { x: 22, y: 25.5 }); for (let i = 0; i < 90; i++) press(1, { dx: -1 }); return L.roomAt(at(1)); };
  assert.equal(walk(), 'Chill room');
  give(1, 'kc1', 1);
  assert.equal(walk(), 'No Guards room');
  void t;
});
test('the Angry Man trades iron ingots for the sword and armor, which soaks up hits', () => {
  const { go, at, press, give } = setup(1);
  go();
  const angry = L.NPCS[npc('angry')];
  Object.assign(at(1), { x: angry.x, y: angry.y + 2 });
  give(1, 'iron', 15);
  press(1, { deal: I.shopDeal(npc('angry'), offer('angry', 'sword')) });
  press(1, { deal: I.shopDeal(npc('angry'), offer('angry', 'chest')) });
  assert.ok(I.has(at(1).inv, 'sword') && I.has(at(1).inv, 'chest'));
  assert.equal(I.count(at(1).inv, 'iron'), 0);
  press(1);
  assert.equal(at(1).armor, 0, 'carried is not worn');
  const chest = at(1).inv.findIndex(x => x && x[0] === I.item('chest'));
  press(1, { slot: chest, alt: true }); press(1, { slot: chest });
  assert.equal(at(1).armor, 1);
  assert.ok(!I.has(at(1).inv, 'chest'), 'it came out of the inventory');
  press(1, { deal: I.unequipDeal(1) }); press(1);
  assert.equal(at(1).armor, 0);
  assert.ok(I.has(at(1).inv, 'chest'), 'and went back in when taken off');
});
test('past the red line the guards attack, and the sword knocks one out in four hits', () => {
  const { t, m, go, at, press, lookAt, give } = setup(1);
  go();
  give(1, 'kc3', 1);
  Object.assign(at(1), { x: 21, y: 9.5 });
  t.run(0.5);
  const g = m.guards.find(g => !g.warden && g.state === 'chase');
  assert.ok(g, 'a guard is coming');
  const sword = I.add(at(1).inv, 'sword', 1) === 0 ? at(1).inv.findIndex(s => s && s[0] === I.item('sword')) : -1;
  assert.ok(sword >= 0 && sword < I.HOTBAR);
  for (let i = 0; i < 4; i++) {
    at(1).hp = G.HEALTH;
    const k = lookAt(1, g, 1.2, { x: g.x - 1.6, y: g.y }, sword);
    press(1, { ...k, hit: true }); press(1, k); t.run(0.5);
  }
  assert.equal(g.state, 'down');
  t.run(120);
  assert.equal(g.state, 'down', 'and stays down');
  void give;
});
test('the Warden fights alone: he calls nobody, and the line guards stay out of his room', () => {
  const { t, m, go, at, give } = setup(1);
  go();
  give(1, 'kc3', 1);
  const w = m.guards.find(g => g.warden)!, before = m.guards.length;
  Object.assign(at(1), { x: 44, y: 9 });
  t.tick();
  w.hp = Math.floor(w.max * 0.2);
  for (let i = 0; i < 120; i++) { at(1).hp = G.HEALTH; Object.assign(at(1), { x: 44, y: 9 }); t.tick(); }
  assert.equal(m.guards.length, before);
  assert.ok(m.guards.filter(g => !g.warden).every(g => g.state === 'post'));
});
test('knocked out, you wake up in the hall with everything you had', () => {
  const { t, go, at, give } = setup(1);
  go();
  give(1, 'wheat', 20);
  (t.m as any).hurt(at(1), 100, { x: at(1).x + 1, y: at(1).y }, 0);
  assert.ok(at(1).dead);
  t.run(G.RESPAWN + 0.1);
  assert.ok(!at(1).dead);
  assert.equal(at(1).hp, G.HEALTH);
  assert.equal(I.count(at(1).inv, 'wheat'), 20);
});
test('beating the Warden gives the escape key, and walking out with it wins', () => {
  const { t, m, go, at, press, lookAt, give } = setup(1);
  go();
  give(1, 'kc3', 1); give(1, 'sword', 1);
  const w = m.guards.find(g => g.warden)!, sword = at(1).inv.findIndex(s => s && s[0] === I.item('sword'));
  Object.assign(at(1), { x: 44, y: 9 });
  t.tick();
  assert.ok(m.boss);
  w.hp = 3;
  const k = lookAt(1, w, 1.5, { x: w.x - 2, y: w.y }, sword);
  press(1, { ...k, hit: true }); press(1, k); t.run(0.3);
  assert.equal(w.state, 'down');
  assert.ok(I.has(at(1).inv, 'escape'));
  // Out the door is only the road to town: getting away is still to do.
  m.cops = [];
  Object.assign(at(1), { x: L.OUT.x, y: 2 });
  for (let i = 0; i < 40; i++) press(1, { dy: -1 });
  assert.equal(L.roomAt(at(1)), 'The road');
  for (let i = 0; i < 160; i++) press(1, { dy: -1 });
  assert.equal(L.roomAt(at(1)), 'Town');
  assert.ok(!m.won);
});
test('the inventory moves things between slots', () => {
  const { go, at, press, give } = setup(1);
  go();
  give(1, 'coal', 5);
  assert.deepEqual(at(1).inv[1], [I.item('coal'), 5]);
  press(1, { deal: I.swapDeal(1, 20) });
  assert.equal(at(1).inv[1], null);
  assert.deepEqual(at(1).inv[20], [I.item('coal'), 5]);
});
test('controls are brought within bounds, and rubbish is dropped', () => {
  const { t, go, at } = setup(1);
  go(); t.input(1, { seq: 1, dx: 99, dy: 'x', hit: 1, slot: 40 });
  t.tick(); assert.deepEqual(at(1).k, { dx: 1, dy: 0, hit: false, alt: false, jump: false, look: null, pitch: 0, slot: 8, deal: 0 });
  for (const bad of [null, 7, 'x', [], {}, { seq: 'x' }]) t.input(1, bad);
  t.tick();
  assert.deepEqual(t.own(1).ack, 1);
});
test('robots farm and sell their wheat, and give up their seats to people', () => {
  const { t, m, go } = setup(1, { robots: 2, pay: 10 });
  go(); t.leave(1); t.run(150);
  assert.ok(m.seats.list.some(s => s.money > 0), 'someone sold something');
  const { id } = t.join();
  assert.deepEqual([m.seats.list.length, m.seats.robots.length], [3, 1]);
  t.remove(id);
  assert.deepEqual([m.seats.list.length, m.seats.robots.length], [3, 2]);
});
test('the crosshair finds the nearest thing, and walls hide what is behind them', () => {
  const crop = L.CROPS[0], from = { x: crop.x, y: crop.y + 1.6 };
  const hit = L.aim(from.x, from.y, 1.62, Math.atan2(crop.x - from.x, crop.y - from.y), Math.atan2(1.42, 1.6), L.ORES.map(() => true), [], 0);
  assert.equal(hit?.kind, 'crop');
  // A shopkeeper on the far side of a wall can't be clicked.
  const kev = L.NPCS[npc('kc1')], behind = { x: 18, y: 21 };
  assert.equal(L.aim(behind.x, behind.y, 1.62, Math.PI / 2, 0, [], [], 0, 10), null);
  void kev;
});
test('a browser running ahead agrees with the server in the end', () => {
  const { t, m, go } = setup(1);
  go();
  const me = predict(1);
  let n = 0;
  const net = lagged(t, { 1: {
    view(v: G.View, own: G.Own) { me.snap(v.players, v.time, own.ack, v.phase === 'play'); },
    tick() { const k = me.send({ ...P.IDLE, dx: n > 40 && n < 100 ? 1 : 0, dy: n < 40 ? -1 : 0, hit: n === 80, jump: n === 20 }); n++; me.run(k); return k; },
  } }, { delay: 0.08, jitter: 0.02 });
  net.run(0.5);
  const ghost = me.find(1)!, real = m.seats.find(1)!;
  assert.ok(P.apart(ghost, real) > 0.05, 'ahead of the server while moving');
  net.run(2);
  assert.ok(P.apart(me.find(1)!, real) < 0.01);
});

const toCar = { x: (L.CAR.x0 + L.CAR.x1) / 2, y: L.CAR.y1 + 1.8 };
test('the getaway car needs the keys and the gas, and then drives you to freedom', () => {
  const { t, m, go, at, press, lookAt, give } = setup(1);
  go();
  m.cops = [];
  const car = { x: (L.CAR.x0 + L.CAR.x1) / 2, y: (L.CAR.y0 + L.CAR.y1) / 2 }, k = lookAt(1, car, 0.8, toCar);
  press(1, { ...k, hit: true }); press(1, k); t.run(0.3);
  assert.ok(!m.won);
  give(1, 'car_keys', 1); give(1, 'gas', 1);
  t.run(0.5);
  Object.assign(at(1), toCar);
  press(1, { ...lookAt(1, car, 0.8, toCar), hit: true }); press(1, lookAt(1, car, 0.8, toCar)); t.run(0.3);
  assert.ok(m.won);
  t.run(G.OVER + 0.1);
  assert.equal(m.result, 'p1 escaped!');
});
test('in town the police chase anyone in a jumpsuit back to the Hall, but not someone in disguise', () => {
  const { t, m, go, at, press, give } = setup(1);
  go();
  const c = m.cops[0];
  Object.assign(c, { x: 30, y: -13, face: Math.PI / 2, leg: 1 });
  Object.assign(at(1), { x: 34, y: -13 });
  t.tick();
  assert.equal(c.state, 'chase');
  assert.ok(t.until(() => L.roomAt(at(1)) === 'Hall', 4), 'busted');
  assert.equal(c.state, 'patrol');
  // In disguise, standing right in front of him is fine.
  give(1, 'disguise', 1);
  const slot = at(1).inv.findIndex(x => x && x[0] === I.item('disguise'));
  press(1, { slot, alt: true }); press(1, { slot });
  assert.equal(at(1).armor & 8, 8);
  Object.assign(c, { x: 30, y: -13, face: Math.PI / 2, state: 'patrol' });
  Object.assign(at(1), { x: 34, y: -13 });
  t.run(1);
  assert.equal(c.state, 'patrol');
  assert.equal(L.roomAt(at(1)), 'Town');
});
test('the town shops sell the disguise, burgers, car keys and gas; a burger heals', () => {
  const { go, at, press } = setup(1);
  go();
  at(1).money = 400;
  for (const [id, item] of [['clothes', 'disguise'], ['food', 'burger'], ['garage', 'car_keys'], ['garage', 'gas']] as const) {
    const n = L.NPCS[npc(id)];
    Object.assign(at(1), { x: n.x, y: n.y + 2 });
    press(1, { deal: I.shopDeal(npc(id), offer(id, item)) });
    assert.ok(I.has(at(1).inv, item), item);
  }
  assert.equal(at(1).money, 400 - 75 - 5 - 150 - 50);
  at(1).hp = 6;
  const burger = at(1).inv.findIndex(x => x && x[0] === I.item('burger'));
  press(1, { slot: burger, alt: true });
  assert.equal(at(1).hp, 6 + I.BURGER);
  assert.ok(!I.has(at(1).inv, 'burger'));
});

test('a late control doesn’t trade twice', () => {
  const { t, go, at, press } = setup(1);
  go();
  at(1).money = 100;
  const bob = L.NPCS[npc('food')];
  Object.assign(at(1), { x: bob.x, y: bob.y + 2, worn: 8 });
  press(1, { deal: I.shopDeal(npc('food'), 0) });
  t.run(1);
  assert.deepEqual([I.count(at(1).inv, 'burger'), at(1).money], [1, 95]);
  press(1, { deal: I.swapDeal(0, 20) });
  t.tick();
  assert.deepEqual([at(1).inv[0], at(1).inv[20]], [null, [I.item('hoe'), 1]], 'and what was swapped stays swapped');
});
const filled = (inv: I.Slot[]) => { for (let i = 0; i < inv.length; i++) inv[i] ??= [I.item('coal'), 64]; };
test('the escape key reaches whoever was knocked out, joined later or had no room', () => {
  const { t, m, go, at } = setup(3);
  go();
  Object.assign(at(2), { dead: true, hp: 0, wait: 1 });
  filled(at(3).inv);
  (m as any).fell(m.guards.find(g => g.warden), at(1));
  t.tick();
  const keys = () => m.seats.list.map(s => I.count(s.inv, 'escape'));
  assert.deepEqual(keys(), [1, 0, 0]);
  t.run(1.1);
  assert.deepEqual(keys(), [1, 1, 0]);
  at(3).inv[20] = null;
  t.join(); t.tick();
  assert.deepEqual(keys(), [1, 1, 1, 1]);
  t.run(1);
  assert.deepEqual(keys(), [1, 1, 1, 1], 'one each');
});
test('with no room nothing is lost: wheat stays, ore stays and ingots wait', () => {
  const { t, m, go, at, press, lookAt } = setup(1);
  go();
  filled(at(1).inv);
  const crop = L.CROPS[0], k = lookAt(1, crop, 0.2, { x: crop.x, y: crop.y + 1.6 });
  press(1, { ...k, hit: true });
  for (let i = 0; i < 20; i++) press(1, k);
  assert.equal(m.crops[0], 1);
  at(1).inv[1] = [I.item('stone_pick'), 1];
  const iron = L.ORES.findIndex(o => o.iron), from = { x: L.ORES[iron].x - 1.8, y: L.ORES[iron].y };
  for (let i = 0; i < 240; i++) press(1, { ...lookAt(1, L.ORES[iron], 0.6, from, 1), hit: true });
  assert.equal(m.ores[iron], 0);
  at(1).smelt = 2;
  t.run(I.SMELT * 3);
  assert.equal(at(1).smelt, 2);
  at(1).inv[20] = null;
  t.run(I.SMELT + 0.2);
  assert.equal(I.count(at(1).inv, 'iron'), 2);
});
test('a lone robot never stops selling, and asks only for what it can have', () => {
  const { t, m, go } = setup(1, { robots: 1 });
  go();
  const r = m.seats.robots[0];
  let refused = 0, earlier = 0;
  for (let i = 0; i < 60 * 240; i++) { t.tick(); if (i === 60 * 120) earlier = r.money; refused += t.view().events.filter((e: G.Event) => e.e === 'deal' && e.id === r.id && !e.ok).length; }
  assert.ok(earlier > 0 && r.money > earlier, `$${earlier}, then $${r.money}`);
  assert.equal(refused, 0);
});
test('robots don’t make the Warden any tougher, but people do', () => {
  const hp = (n: number, robots: number) => setup(n, { robots }).m.guards.find(g => g.warden)!.max;
  assert.equal(hp(1, 7), G.WARDEN.hp);
  assert.ok(hp(2, 0) > G.WARDEN.hp);
});
test('nobody is hit through a wall', () => {
  const { t, m, go, at } = setup(1);
  go();
  const w = m.guards.find(g => g.warden)!;
  const swing = (x: number) => { Object.assign(w, { x: 33.4, y: 3, wind: 0.01, windOf: 1 }); Object.assign(at(1), { x, y: 3, hp: G.HEALTH, kx: 0, ky: 0 }); t.tick(); return at(1).hp; };
  assert.equal(swing(31.5), G.HEALTH);
  assert.ok(swing(35.2) < G.HEALTH, 'but on his own side he hits');
});
test('whoever escaped is named even if they leave at once', () => {
  for (const robots of [0, 3]) {
    const { t, m, go, at } = setup(2, { robots });
    go();
    (m as any).finish(at(1));
    t.remove(1); t.run(G.OVER + 0.1);
    assert.equal(m.result, 'p1 escaped!');
  }
});
