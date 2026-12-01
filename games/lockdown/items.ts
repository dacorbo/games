// What can be carried, what it is worth, and who trades it. Both halves use this.
import type { NpcId } from './level.ts';

/** In this order everywhere: a slot holds an item's place here and how many. */
export const ITEMS = [
  { id: 'hoe', name: 'Hoe', stack: 1 },
  { id: 'wood_pick', name: 'Wooden pickaxe', stack: 1 },
  { id: 'stone_pick', name: 'Stone pickaxe', stack: 1 },
  { id: 'wheat', name: 'Wheat', stack: 64 },
  { id: 'seeds', name: 'Seeds', stack: 64 },
  { id: 'coal', name: 'Coal', stack: 64 },
  { id: 'iron_ore', name: 'Iron ore', stack: 64 },
  { id: 'iron', name: 'Iron ingot', stack: 64 },
  { id: 'kc1', name: 'Keycard 1', stack: 1 },
  { id: 'kc2', name: 'Keycard 2', stack: 1 },
  { id: 'kc3', name: 'Keycard 3', stack: 1 },
  { id: 'sword', name: 'Aggressive sword', stack: 1 },
  { id: 'chest', name: 'Aggressive chestplate', stack: 1 },
  { id: 'legs', name: 'Aggressive leggings', stack: 1 },
  { id: 'boots', name: 'Aggressive boots', stack: 1 },
  { id: 'escape', name: 'Escape key', stack: 1 },
  { id: 'disguise', name: 'Disguise', stack: 1 },
  { id: 'burger', name: 'Burger', stack: 16 },
  { id: 'car_keys', name: 'Car keys', stack: 1 },
  { id: 'gas', name: 'Gas can', stack: 1 },
] as const;
export type ItemId = (typeof ITEMS)[number]['id'];
export const item = (id: ItemId) => ITEMS.findIndex(i => i.id === id);
export const HOTBAR = 9, SLOTS = 36;

/** A slot: [which item, how many], or null when empty. */
export type Slot = [number, number] | null;
export const count = (inv: readonly Slot[], id: ItemId) => { const n = item(id); return inv.reduce((s, x) => s + (x && x[0] === n ? x[1] : 0), 0); };
export const has = (inv: readonly Slot[], id: ItemId) => count(inv, id) > 0;
/** Puts things in, hotbar first. Gives back how many didn't fit. */
export function add(inv: Slot[], id: ItemId, n: number) {
  const k = item(id), most = ITEMS[k].stack;
  for (let i = 0; i < inv.length && n > 0; i++) { const s = inv[i]; if (s && s[0] === k && s[1] < most) { const put = Math.min(n, most - s[1]); s[1] += put; n -= put; } }
  for (let i = 0; i < inv.length && n > 0; i++) if (!inv[i]) { const put = Math.min(n, most); inv[i] = [k, put]; n -= put; }
  return n;
}
/** Whether all of these would go in together. */
export function fits(inv: readonly Slot[], ...things: [ItemId, number][]) {
  const copy = inv.map((x): Slot => (x ? [...x] : null));
  return things.every(([id, n]) => add(copy, id, n) === 0);
}
/** Takes things out, if there are enough. */
export function take(inv: Slot[], id: ItemId, n: number) {
  if (count(inv, id) < n) return false;
  const k = item(id);
  for (let i = inv.length - 1; i >= 0 && n > 0; i--) { const s = inv[i]; if (s && s[0] === k) { const t = Math.min(n, s[1]); s[1] -= t; n -= t; if (!s[1]) inv[i] = null; } }
  return true;
}
/** The best keycard someone has: 0 to 3, and 4 with the escape key. */
export const level = (inv: readonly Slot[]) => (has(inv, 'escape') ? 4 : has(inv, 'kc3') ? 3 : has(inv, 'kc2') ? 2 : has(inv, 'kc1') ? 1 : 0);

// ---- trading ----
/**
 * One thing a shop does. `give` is what you hand over and `get` what you get: an item and how many, or `$` and dollars.
 * `all` trades as many times as you can afford at once, for selling.
 */
export type Offer = { give: [ItemId | '$', number]; get: [ItemId | '$', number]; all?: boolean };
export const SHOPS: Record<NpcId, { hello: string; offers: Offer[] }> = {
  trader: { hello: 'I buy what you grow and dig. I sell pickaxes.', offers: [
    { give: ['wheat', 16], get: ['$', 1], all: true },
    { give: ['seeds', 32], get: ['$', 1], all: true },
    { give: ['coal', 1], get: ['$', 2], all: true },
    { give: ['iron_ore', 1], get: ['$', 4], all: true },
    { give: ['iron', 1], get: ['$', 8], all: true },
    { give: ['$', 100], get: ['wood_pick', 1] },
    { give: ['$', 200], get: ['stone_pick', 1] },
    { give: ['$', 5], get: ['hoe', 1] },
  ] },
  kc1: { hello: 'Keycard 1 opens the door to the No Guards room.', offers: [{ give: ['$', 50], get: ['kc1', 1] }] },
  angry: { hello: 'WHAT. Iron ingots. Now. Then we talk.', offers: [
    { give: ['iron', 10], get: ['sword', 1] },
    { give: ['iron', 5], get: ['chest', 1] },
    { give: ['iron', 5], get: ['legs', 1] },
    { give: ['iron', 5], get: ['boots', 1] },
  ] },
  kc2: { hello: 'Keycard 2. For the room next door.', offers: [{ give: ['$', 300], get: ['kc2', 1] }] },
  kc3: { hello: 'Keycard 3 gets you into the No Escape Zone. Good luck.', offers: [{ give: ['$', 500], get: ['kc3', 1] }] },
  clothes: { hello: 'Nice jumpsuit. Very… orange. Put these on and the police won’t look twice.', offers: [{ give: ['$', 75], get: ['disguise', 1] }] },
  food: { hello: 'Hungry? Right click a burger to eat it.', offers: [{ give: ['$', 5], get: ['burger', 1] }] },
  garage: { hello: 'That getaway car by the highway needs keys and gas. I have both.', offers: [{ give: ['$', 150], get: ['car_keys', 1] }, { give: ['$', 50], get: ['gas', 1] }] },
};

// ---- tools ----
/** Seconds to mine a block with each pickaxe, or 0 when it can't. */
export const MINE: Record<'wood_pick' | 'stone_pick', { coal: number; iron: number }> = { wood_pick: { coal: 3, iron: 0 }, stone_pick: { coal: 1.2, iron: 2.5 } };
/** What a harvest gives, seconds for a crop to grow back, for an ore to come back, and to smelt one ingot. */
export const HARVEST = { wheat: 8, seeds: 8 }, GROW = 15, REGROW = 30, SMELT = 4;
/** Damage of a punch, of anything else held, and of the sword. Armor pieces each take away this much of every hit. */
export const FIST = 1, TOOL = 1, SWORD = 5;
export const ARMOR = { chest: 0.3, legs: 0.2, boots: 0.1 };

// ---- asking for a deal, as a number in the controls ----
/** Buying or selling offer `offer` of the shop at NPCS[shop]. */
export const shopDeal = (shop: number, offer: number) => 1 + shop * 20 + offer;
/** Swapping two inventory slots. */
export const swapDeal = (a: number, b: number) => 1000 + a * 100 + b;
/** Taking off the armor piece worn as bit 1, 2 or 4. */
export const unequipDeal = (bit: number) => 9000 + bit;
/** Armor pieces, by the bit they are worn as. */
export const PIECES: readonly [number, ItemId][] = [[1, 'chest'], [2, 'legs'], [4, 'boots'], [8, 'disguise']];
/** Health a burger gives back. */
export const BURGER = 8;
export function readDeal(n: number): { shop: number; offer: number } | { swap: [number, number] } | { unequip: number } | null {
  if (!Number.isInteger(n) || n <= 0) return null;
  if (n >= 9000) return PIECES.some(([b]) => b === n - 9000) ? { unequip: n - 9000 } : null;
  if (n >= 1000) { const a = Math.floor((n - 1000) / 100), b = (n - 1000) % 100; return a < SLOTS && b < SLOTS && a !== b ? { swap: [a, b] } : null; }
  return n < 1000 ? { shop: Math.floor((n - 1) / 20), offer: (n - 1) % 20 } : null;
}
