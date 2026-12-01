// Every game: what it takes to play, and how to tell that the server heard. To add one, add a row.
//
// What each listens to, as of when this was written:
//                  keyboard                                      touch                                   pad
//  boom-party      WASD/arrows, Space bomb, F fire (or mouse)    drive, aim and bomb thumbs              yes
//  divot-derby     arrows aim, Space hits, 1-4 taunt, Esc        drag on the hole                        yes
//  sealed-bid      page buttons and a slider                     the same                                yes
//  off-beat        WASD steps, arrows strike, Space blocks, [ ]  step, strike and block pads             yes
//  switchboard     page buttons, cord letters, Esc               page buttons                            yes
//  stool-pigeon    WASD, Space, E, F, Q, Z X C V, 1-8, Enter     walk thumb or tap, Wipe, Work and Foul   yes
//  pecking-order   WASD/arrows, Space flap, 1-7 brushes          sides steer, middle flaps, drag draws   yes
//  night-shift     WASD/arrows, Space, E, Q (mouse aims)         walk and aim thumbs, three buttons      yes
//  dead-weight     WASD/arrows, Space                            walk and rope thumbs                    yes
//  repo-derby      WASD/arrows, Space, Shift/K/X drift, T, H     steer, hook and drift thumbs            yes
//  short-circuit   WASD/arrows, Space drift, Shift/E boost, H    steer, drift and boost thumbs           yes
//  hand-me-downs   WASD/arrows, Space drift, H, Enter picks      steer, drift, brake and honk thumbs     yes
//  chess-club      arrows, Enter/Space, 1-5, Shift 1-5, ZXCVB    tap or drag                             yes
//  paintball       WASD, Space, C/Shift, R, F, Q, 1-4, night 5 and T, V, Tab, [ ], Esc  move and look drags, six buttons  yes
//  last-cage-up    WASD/arrows, Space ram, E dump, Q dynamite    move drag, ram, dump and dynamite       yes
import { expect, finger, hold, pad, type Guest } from './kit.ts';

type Seen = { view: any; own: any };
export type Row = {
  id: string; name: string;
  /** How many have to be there, when that's more than one. */
  needs?: number;
  /** The phase of the match in which playing counts for something. */
  play: string;
  /** Goes on until the server has `heard`. Each is one go at it. */
  keys: (g: Guest, s: Seen) => Promise<unknown>;
  touch?: (g: Guest, s: Seen) => Promise<unknown>;
  pad?: (g: Guest, s: Seen) => Promise<unknown>;
  /** Gets from the start of a match to where it can be played, if waiting isn't enough. */
  ready?: (g: Guest, how: 'keys' | 'touch' | 'pad') => Promise<unknown>;
  /** The server has acted on what they did. Remembers what it likes in `was`, which starts empty. */
  heard: (s: Seen, id: number, was: Record<string, any>) => boolean;
  /** Seconds of waiting before the match gets to `play`. */
  wait?: number;
  /** The size of everyone's window, for a game that is slow to draw without a graphics card. */
  small?: { width: number; height: number };
};
/** Somewhere other than where they first were. */
const moved = (p: any, was: Record<string, any>, far = 0.3) => {
  if (!p) return false;
  const at = [p.x, p.y ?? 0, p.z ?? 0];
  was.at ??= at;
  return Math.hypot(...at.map((v, i) => v - was.at[i])) > far;
};
const by = (list: any[], id: number) => list?.find(q => q.id === id);
/** A numbered input has been acted on. */
const acked = (s: Seen, n = 5) => (s.own?.ack ?? 0) > n;
const four: string[] = ['KeyW', 'KeyD', 'KeyS', 'KeyA'];
/** Whether this is the first go. Playing Black, the move is lined up and then they wait. */
const tried = new WeakSet<Guest>(), once = (g: Guest) => !tried.has(g) && !!tried.add(g);
let turn = 0;
/** Whichever way isn't blocked. */
const wander = (g: Guest) => hold(g, [four[turn++ % 4]], 350);
const press = async (g: Guest, name: RegExp) => { const b = g.page.locator('#stage').getByRole('button', { name }).first(); await b.focus(); await g.page.keyboard.press('Enter'); };
const tap = (g: Guest, name: RegExp) => g.page.locator('#stage').getByRole('button', { name }).first().tap();
/** A square of the board they are sitting at, for touch. The biggest square canvas is theirs. */
async function square(g: Guest, file: number, rank: number) {
  const r = await g.page.locator('#stage').evaluate(s => {
    const c = [...s.querySelectorAll('canvas')].map(e => e.getBoundingClientRect()).filter(r => Math.abs(r.width - r.height) < 2).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    return { x: c.x, y: c.y, w: c.width, h: c.height };
  });
  await g.page.touchscreen.tap(r.x + r.w * (file + 0.5) / 8, r.y + r.h * (rank + 0.5) / 8);
}

export const GAMES: Row[] = [
  {
    id: 'boom-party', name: 'Boom Party', play: 'play',
    keys: wander, touch: g => { const d = turn++ % 2 ? 0.12 : -0.12; return finger(g, [0.15, 0.7], turn % 4 < 2 ? [0.15 + d, 0.7] : [0.15, 0.7 + d], 350); },
    pad: g => pad(g, [], 350, ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[turn++ % 4] as [number, number]),
    heard: (s, id, was) => acked(s) && moved(by(s.view.players, id), was),
  },
  {
    id: 'divot-derby', name: 'Divot Derby', play: 'play',
    keys: async g => { await hold(g, ['ArrowRight'], 120); await hold(g, ['Space'], 80); },
    touch: g => finger(g, [0.5, 0.5], [0.4, 0.6], 100),
    pad: async g => { await pad(g, [], 200, [0.9, 0]); await pad(g, ['A'], 100); },
    heard: (s, id) => by(s.view.players, id)?.strokes > 0,
  },
  {
    id: 'sealed-bid', name: 'Sealed Bid', needs: 2, play: 'talk',
    keys: g => press(g, /Cloth treasure/), touch: g => tap(g, /Cloth treasure/),
    // The first press reaches the buttons, the second presses one.
    pad: async g => { await pad(g, ['A'], 120); await pad(g, ['A'], 120); },
    heard: s => s.own?.claim === 'cloth',
  },
  {
    id: 'off-beat', name: 'Off Beat', play: 'play', wait: 10,
    // Never in step with the music for long, so now and then it's on the beat.
    keys: async g => { await hold(g, [four[turn++ % 4]], 30); await g.page.waitForTimeout(230 + (turn * 97) % 260); },
    touch: async g => { const r = (await g.page.locator('#stage .ob-step').boundingBox())!, [x, y] = ([[0.5, 0.1], [0.9, 0.5], [0.5, 0.9], [0.1, 0.5]] as const)[turn++ % 4]; await g.page.touchscreen.tap(r.x + r.width * x, r.y + r.height * y); await g.page.waitForTimeout(230 + (turn * 97) % 260); },
    pad: async g => { await pad(g, [(['up', 'right', 'down', 'left'] as const)[turn++ % 4]], 60); await g.page.waitForTimeout(150 + (turn * 97) % 260); },
    heard: (s, id, was) => { was.ok ||= s.own?.ok; return moved(by(s.view.fighters, id), was) && was.ok; },
  },
  {
    id: 'switchboard', name: 'Switchboard', needs: 2, play: 'play', wait: 30,
    keys: async (g, s) => {
      const b = houses(g).nth(s.own.houses.findIndex((h: any) => h.cord === null));
      await b.focus(); await g.page.keyboard.press('Enter'); await g.page.keyboard.press('KeyA'); await g.page.waitForTimeout(150);
    },
    touch: async g => { await houses(g).first().tap(); await tap(g, /Anchor/); await g.page.waitForTimeout(150); },
    // A house, then straight on to a cord.
    pad: async g => { if (!await g.page.locator('#stage [aria-pressed=true]').count()) await houses(g).first().focus(); await pad(g, ['A'], 120); await g.page.waitForTimeout(150); },
    heard: s => s.own?.houses.some((h: any) => h.cord !== null),
  },
  {
    id: 'stool-pigeon', name: 'Stool Pigeon', needs: 4, play: 'play', wait: 15,
    keys: wander, touch: g => finger(g, [0.2 + 0.2 * (turn++ % 4), 0.4], [0.2 + 0.2 * (turn % 4), 0.4], 500),
    pad: g => pad(g, [], 350, ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[turn++ % 4] as [number, number]),
    heard: (s, id, was) => acked(s) && moved(by(s.view.players, id), was),
  },
  {
    id: 'pecking-order', name: 'Pecking Order', play: 'race', wait: 15,
    // A hill moves them anyway, so this looks for what they held.
    keys: g => hold(g, ['KeyD'], 250), touch: g => finger(g, [0.9, 0.5], [0.9, 0.5], 250), pad: g => pad(g, [], 250, [1, 0]),
    heard: (s, id, was) => acked(s) && s.view.phase === 'race' && by(s.view.birds, id)?.dx === 1 && moved(by(s.view.birds, id), was),
  },
  {
    id: 'night-shift', name: 'Night Shift', play: 'play', wait: 12,
    keys: wander,
    touch: g => { const d = turn++ % 2 ? 0.1 : -0.1; return finger(g, [0.12, 0.9], turn % 4 < 2 ? [0.12 + d, 0.9] : [0.12, 0.9 + d], 350); },
    pad: g => pad(g, [], 350, ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[turn++ % 4] as [number, number]),
    // They may be the guard or a thief.
    heard: (s, id, was) => acked(s) && moved(s.view.guard.id === id ? s.view.guard : by(s.own.seen, id), was),
  },
  {
    id: 'dead-weight', name: 'Dead Weight', play: 'play', wait: 10,
    keys: wander, touch: g => { const d = turn++ % 2 ? 0.1 : -0.1; return finger(g, [0.15, 0.85], turn % 4 < 2 ? [0.15 + d, 0.85] : [0.15, 0.85 + d], 350); },
    pad: g => pad(g, [], 350, ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[turn++ % 4] as [number, number]),
    heard: (s, id, was) => acked(s) && moved(by(s.view.world.movers, id), was),
  },
  {
    id: 'repo-derby', name: 'Repo Derby', play: 'race', wait: 12,
    keys: g => hold(g, ['KeyW'], 400), touch: g => finger(g, [0.15, 0.75], [0.15, 0.65], 400), pad: g => pad(g, ['RT'], 400),
    heard: (s, id, was) => acked(s) && s.view.phase === 'race' && moved(by(s.view.trucks, id), was, 2),
  },
  {
    id: 'short-circuit', name: 'Short Circuit', play: 'race', wait: 15,
    keys: g => hold(g, ['KeyW'], 400), touch: g => finger(g, [0.15, 0.75], [0.15, 0.7], 400), pad: g => pad(g, ['RT'], 400),
    heard: (s, id, was) => acked(s) && s.view.phase === 'race' && moved(by(s.view.cars, id), was, 2),
  },
  {
    id: 'hand-me-downs', name: 'Hand-Me-Downs', play: 'race', wait: 15,
    keys: g => hold(g, ['KeyW'], 400), touch: g => finger(g, [0.15, 0.75], [0.15, 0.7], 400), pad: g => pad(g, ['RT'], 400),
    heard: (s, id, was) => acked(s) && s.view.phase === 'race' && moved(by(s.view.cars, id), was, 2),
  },
  {
    id: 'chess-club', name: 'Chess Club', play: 'play', wait: 20,
    ready: async (g, how) => {
      const b = g.page.locator('#stage').getByRole('button', { name: /^Ready$/ });
      if (how === 'touch') for (let i = 0; i < 5 && g.last!.view.phase === 'seat' && await b.isVisible(); i++) { await b.tap(); await g.page.waitForTimeout(400); }
      else if (how === 'pad') { for (let i = 0; i < 12 && g.last!.view.phase === 'seat'; i++) { await b.focus(); await pad(g, ['A'], 120); await g.page.waitForTimeout(150); } }
      else await press(g, /^Ready$/);
    },
    // King's or queen's pawn, two forward, whichever way round the board is.
    keys: async g => { if (!once(g)) return; for (const k of ['ArrowUp', 'Enter', 'ArrowUp', 'ArrowUp', 'Enter']) { await g.page.keyboard.press(k); await g.page.waitForTimeout(60); } },
    touch: async g => { await square(g, 4, 6); await g.page.waitForTimeout(150); await square(g, 4, 4); await g.page.waitForTimeout(3000); },
    pad: async g => { if (once(g)) for (const k of ['up', 'A', 'up', 'up', 'A'] as const) await pad(g, [k], 80); },
    heard: s => s.own?.heard > 0 && s.view.boards.some((b: any) => b.ply > 0),
  },
  {
    id: 'paintball', name: 'Paintball', play: 'play', wait: 20, small: { width: 640, height: 420 },
    ready: async (g, how) => {
      const b = g.page.locator('#stage').getByRole('button', { name: /to play$/ });
      // A finger plays straight away. A mouse has to be captured first.
      if (how === 'touch') { await expect(g.page.locator('#stage').getByLabel('Move', { exact: true })).toBeVisible({ timeout: 30_000 }); return; }
      await expect(b).toBeVisible({ timeout: 30_000 });
      if (how === 'pad') { for (let i = 0; i < 12 && await b.isVisible(); i++) { await pad(g, ['A'], 120); await g.page.waitForTimeout(150); } }
      else await b.click();
      await expect(b).toBeHidden();
    },
    keys: wander, touch: g => finger(g, [0.15, 0.6], [0.15 + (turn++ % 2 ? 0.1 : -0.1), 0.5], 400),
    pad: g => pad(g, [], 350, ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[turn++ % 4] as [number, number]),
    heard: (s, id, was) => { const p = by(s.view.players, id)?.p; return acked(s) && s.view.phase === 'play' && moved(p && { x: p[0], y: p[2] }, was); },
  },
  {
    id: 'last-cage-up', name: 'Last Cage Up', play: 'play', wait: 10,
    keys: g => hold(g, [turn++ % 2 ? 'KeyA' : 'KeyD'], 400), touch: g => finger(g, [0.15, 0.6], [0.15 + (turn++ % 2 ? 0.12 : -0.12), 0.6], 400),
    pad: g => pad(g, [], 400, [turn++ % 2 ? -1 : 1, 0]),
    heard: (s, _id, was) => acked(s) && moved(s.own.body, was),
  },
];
/** What npm run new gives a new game, which isn't on the shelf itself. */
export const TEMPLATE: Row[] = [
  {
    id: 'acorn-rush', name: 'Acorn Rush', play: 'play', wait: 10,
    keys: wander, touch: g => { const d = turn++ % 2 ? 0.1 : -0.1; return finger(g, [0.15, 0.75], turn % 4 < 2 ? [0.15 + d, 0.75] : [0.15, 0.75 + d], 350); },
    pad: g => pad(g, [], 350, ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[turn++ % 4] as [number, number]),
    heard: (s, id, was) => acked(s) && moved(by(s.view.players, id), was),
  },
];
/** The list of houses a player has on their side of the exchange. */
const houses = (g: Guest) => g.page.locator('#stage section').filter({ has: g.page.getByRole('heading', { name: 'Your houses' }) }).getByRole('button').filter({ hasNotText: /^Pull$/ });
