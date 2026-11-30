import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';

export const SETTINGS = {
  crates: { label: 'Crates', value: 6, options: [[4, '4'], [6, '6'], [9, '9']] },
  money: { label: 'Starting money', value: 100, options: [[60, '$60'], [100, '$100'], [150, '$150']] },
  pests: { label: 'Pests', value: 1, options: [[0, 'Few'], [1, 'Some'], [2, 'Infested']] },
  gap: { label: 'Broken slat', value: 1, options: [[0, 'Off'], [1, 'Shows one item']] },
  time: { label: 'Time per step', value: 30, options: [[15, '15 sec'], [30, '30 sec'], [60, '1 min']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'sealed-bid', name: 'Sealed Bid', players: [2, 8], settings: SETTINGS,
  tagline: 'Buy the wreckage. Lie about it.',
  about: 'Crates have washed ashore. You each get a secret peek at one item, tell everyone what you saw, truthfully or not, then bid in secret. Treasures pay, junk doesn’t, and pests ruin what you already own. The richest at the end wins.',
};

export const STEP = 5, WAGES = 15; // bids are multiples of STEP; everyone earns WAGES before each crate but the first
export const BIDS = 3, REVEAL = 1.1, LINGER = 14, OVER = 5; // seconds
const PEST_ODDS = [0.08, 0.16, 0.28], JUNK_ODDS = 0.18;

export const MATERIALS = ['cloth', 'metal', 'china'] as const;
export type Material = (typeof MATERIALS)[number];
export const KINDS = [...MATERIALS, 'junk', 'moths', 'brine', 'goat'] as const;
export type Kind = (typeof KINDS)[number];
/** What each pest ruins, for whoever wins its crate. */
export const RUINS: Partial<Record<Kind, Material>> = { moths: 'cloth', brine: 'metal', goat: 'china' };
export const NAMES: Record<Kind, string[]> = {
  cloth: ['Admiral’s bathrobe', 'Opera cape', 'Circus awning', 'Enormous sock'],
  metal: ['Diving helmet', 'Ship’s bell', 'Trombone', 'Key to something'],
  china: ['Teapot', 'Swan vase', 'Gravy boat', 'Porcelain pug'],
  junk: ['Wet sand', 'Left boot', 'Half an oar', 'Bag of bags'],
  moths: ['Moths'], brine: ['Leaking brine'], goat: ['Angry goat'],
};
export const WRECKS = ['Soggy Duchess', 'Second Mistake', 'Merry Leak', 'Uninsured', 'Gull’s Regret', 'Good Enough', 'Damp Prospect', 'Aunt Marjorie', 'Wobbly Star', 'Mostly Afloat', 'Last Biscuit', 'Barnacle Bill'];

export type Item = { kind: Kind; name: string; value: number };
export type Owned = Item & { ruined: boolean };
export const isTreasure = (i: Item) => (MATERIALS as readonly Kind[]).includes(i.kind);

/** How many items hide in a crate. One more shows through a broken slat. */
export const hiddenFor = (players: number) => Math.max(3, Math.min(5, players));
export function shuffle<T>(list: readonly T[], random = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** No two alike. */
export function makeCrate(size: number, pests: number, random = Math.random): Item[] {
  const deck = (kinds: Kind[]) => shuffle(kinds.flatMap(kind => NAMES[kind].map(name => ({ kind, name }))), random);
  const good = deck([...MATERIALS]), junk = deck(['junk']), bad = deck(['moths', 'brine', 'goat']);
  return Array.from({ length: size }, () => {
    const r = random(), pick = r < PEST_ODDS[pests] ? bad.pop() : r < PEST_ODDS[pests] + JUNK_ODDS ? junk.pop() : undefined;
    return pick ? { ...pick, value: 0 } : { ...good.pop()!, value: 10 + STEP * Math.floor(random() * 7) };
  });
}

/** Matching bids cancel out, and the highest one left wins. */
export function resolve(bids: ReadonlyMap<number, number>): { winner: number; price: number; cancelled: number[] } {
  const same = (n: number) => [...bids.values()].filter(v => v === n).length;
  const real = [...bids].filter(([, n]) => n > 0), alone = real.filter(([, n]) => same(n) === 1);
  const [winner, price] = alone.reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
  return { winner, price, cancelled: real.filter(([, n]) => same(n) > 1).map(([id]) => id) };
}
/** Adds a crate to what someone owns. Its pests get at the old treasures and the new ones, then leave. */
export function unpack(owned: readonly Owned[], crate: readonly Item[]): { owned: Owned[]; ruined: number } {
  const eaten = crate.map(i => RUINS[i.kind]);
  let ruined = 0;
  const all = [...owned, ...crate.filter(isTreasure).map(i => ({ ...i, ruined: false }))].map(i => {
    if (i.ruined || !eaten.includes(i.kind as Material)) return i;
    ruined += i.value;
    return { ...i, ruined: true };
  });
  return { owned: all, ruined };
}
export const stock = (owned: readonly Owned[]) => MATERIALS.map(m => owned.reduce((a, i) => a + (i.kind === m && !i.ruined ? i.value : 0), 0));

/** talk: peek, then say what you saw. bid. open: the bids, then the crate. over: the final tally. */
export type Phase = 'talk' | 'bid' | 'open' | 'over';
export type PlayerView = {
  id: number; color: number; cash: number; worth: number; fibs: number;
  /** What their treasures come to, by material. */
  stock: number[];
  /** Playing this crate. Late arrivals wait for the next one. */
  in: boolean; done: boolean; dozing: boolean;
  /** Null until everyone may know. */
  claim: Kind | null; bid: number | null; saw: Kind | null;
};
export type View = {
  clock: number; phase: Phase; left: number; lot: number; lots: number; wreck: string; gap: boolean;
  /** Null for the ones still hidden. */
  items: (Item | null)[];
  settled: boolean; winner: number; price: number; cancelled: number[]; ruined: number;
  players: PlayerView[];
};
/** What only you know. */
export type Own = { peek: number; item: Item; claim: Kind | null; bid: number | null } | null;
export type Input =
  | { a: 'claim'; lot: number; kind: Kind }
  | { a: 'bid'; lot: number; n: number } // 0 passes
  | { a: 'ready'; lot: number }
  | { a: 'here' }; // awake again
