import type { Input } from './input.ts';
import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';
import { defineGame } from '../../kit/game.ts';

export const SETTINGS = {
  length: { label: 'Night', value: 420, options: [[300, 'Short, 5 min'], [420, '7 min'], [600, 'Long, 10 min']] },
  pressure: { label: 'Pressure', value: 100, options: [[135, 'Gentle'], [100, 'Steady'], [80, 'Frantic']] },
  moves: { label: 'People move house', value: 1, options: [[0, 'Off'], [1, 'On']] },
  crossed: { label: 'Crossed wires', value: 1, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'switchboard', name: 'Switchboard', players: [2, 8], settings: SETTINGS,
  tagline: 'Everyone talks. The water rises.',
  about: 'Get on a voice call first. The dam is failing and you run the valley’s telephone exchange. Callers can’t say who they want, everyone’s gossip is in a different notebook, and it takes two operators to join a line. Talk it out and last until dawn.',
};

// Everything here gets shouted over a bad line: one initial each, nothing that rhymes.
export const NAMES = ['Ambrose', 'Bruno', 'Cordelia', 'Desmond', 'Esme', 'Florian', 'Greta', 'Humphrey', 'Ivy', 'Jasper', 'Kirsten', 'Lionel', 'Mabel', 'Nadia', 'Otto', 'Percival', 'Quentin', 'Rosalind', 'Stanley', 'Tabitha', 'Ulric', 'Violet', 'Wilfred', 'Zelda'];
export const HOUSES = ['Almond Cottage', 'Blackthorn', 'Candlewick', 'Drumlin Farm', 'Easter Lodge', 'Foxglove', 'Gallows End', 'Hollow Tree', 'Inkwell', 'Juniper', 'Kingfisher', 'Lantern Court', 'Magpie Corner', 'Nutmeg', 'Orchard View', 'Paddock', 'Quarry', 'Rookery', 'Saltmarsh', 'Thistle', 'Umbrella', 'Vinegar Yard', 'Walrus Inn', 'Yew'];
export const CORDS = ['Anchor', 'Bottle', 'Copper', 'Dolphin', 'Ember', 'Feather', 'Goblet', 'Hammer'];
/** What a notebook says about someone, and how a caller asks for them. */
export const TRADES: [note: string, ask: string][] = [
  ['keeps bees', 'whoever I buy my honey from'], ['mends clocks', 'whoever can get my watch ticking'], ['bakes bread', 'whoever makes my loaves'],
  ['drives the taxi', 'somebody with a cab'], ['pulls teeth', 'whoever sees to toothache'], ['shoes horses', 'the blacksmith'],
  ['rows the ferry', 'whoever takes people over the river'], ['cuts hair', 'my barber'], ['delivers babies', 'the midwife'],
  ['buries the dead', 'the undertaker'], ['teaches piano', 'whoever taught me my scales'], ['paints signs', 'whoever lettered my shopfront'],
  ['keeps goats', 'whoever sells that goat cheese'], ['sweeps chimneys', 'whoever cleans my flue'], ['sews wedding dresses', 'whoever made my bridal gown'],
  ['catches eels', 'whoever jellied those eels'], ['grows giant pumpkins', 'whoever won the biggest vegetable prize'], ['stuffs dead animals', 'the taxidermist'],
  ['prints the newspaper', 'whoever puts out the paper'], ['runs the pub', 'whoever pours the pints'], ['mends roofs', 'whoever put my slates on'],
  ['tells fortunes', 'whoever has the crystal ball'], ['cuts keys', 'the locksmith'], ['flies a biplane', 'the pilot'],
];
export const KIN: [note: string, ask: string][] = [
  ['are sweethearts', 'sweetheart'], ['are worst enemies', 'worst enemy'], ['are twins', 'twin'], ['play cards together', 'card partner'],
];
export const CALLERS = ['The vicar', 'A night nurse', 'The lamplighter', 'A lost cyclist', 'The stationmaster', 'A schoolgirl', 'The constable', 'A salesman', 'A newlywed', 'The choirmaster', 'The judge', 'An insomniac', 'The postmistress', 'A bell ringer', 'A stranded actor', 'The poacher', 'The librarian', 'An old sailor'];
export const OPENINGS = ['The water’s at my door.', 'No time to explain.', 'Please, hurry.', 'I’m on the kitchen table.', 'It’s through the floorboards.', 'The bridge has gone.'];

/** Each lasts a fifth of the night. */
export const STAGES: [name: string, what: string][] = [
  ['Rain', 'Callers ask for people by name'],
  ['Wind', 'Callers forget names, but not trades'],
  ['The river is up', 'Callers want someone’s twin, enemy or sweetheart'],
  ['The dam is cracking', 'A caller’s last words may come out on someone else’s headset'],
  ['The dam has gone', 'Cords are going under'],
];
/** People start to evacuate in the third stage. */
export const movesIn = (s: Settings, stage: number) => !!s.moves && stage >= 2;
export const stageText = (s: Settings, stage: number) =>
  (stage === 3 && !s.crossed ? 'Calls come faster' : STAGES[stage][1]) + (stage === 2 && s.moves ? '. People move house too: a newer slip beats the old directory' : '');

export const INTRO = 20, RING = 1.2, TALK = 4, OVER = 5, GRACE = 12;
export const FULL = 100, LOST = 17, WRONG = 7, THROUGH = 4;
export type Kind = 'name' | 'trade' | 'kin' | 'split';
export const PATIENCE: Record<Kind, number> = { name: 50, trade: 58, kin: 70, split: 84 };
/** Seconds between calls. Only so many people can talk at once, so it shrinks slowly as the room grows. */
export const gap = (n: number, done: number, s: Settings) => (22 - 11 * done) * (1 - 0.065 * Math.max(0, n - 2)) * s.pressure / 100;
export const atOnce = (n: number) => 2 + Math.ceil(n / 2);
export const cordsFor = (n: number) => Math.min(CORDS.length, atOnce(n) + 2);
export const residentsFor = (n: number) => Math.min(NAMES.length, 8 + 2 * n);
/** Ten at night until six in the morning. */
export function hour(done: number) {
  const m = 22 * 60 + Math.floor(Math.min(1, done) * 48) * 10, h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** People, trades, kin and houses are sent as indexes into the lists above. */
export type Note =
  | { k: 'lives'; who: number; house: number }
  | { k: 'moved'; who: number; house: number; at: string }
  | { k: 'trade'; who: number; trade: number }
  | { k: 'kin'; who: number; and: number; kin: number };
export type Ask = { who?: number; trade?: number; kin?: number };
const base = (a: Ask) => (a.who !== undefined ? NAMES[a.who] : TRADES[a.trade!][1]);
export function words(c: { ask: Ask; split: boolean; opening: number }) {
  const b = base(c.ask), poss = b.endsWith('s') ? `${b}’` : `${b}’s`;
  return `${OPENINGS[c.opening]} Get me ${c.split ? `${b}, I mean…` : c.ask.kin === undefined ? b : c.ask.who !== undefined ? `${poss} ${KIN[c.ask.kin][1]}` : `the ${KIN[c.ask.kin][1]} of ${b}`}${c.split ? '' : '!'}`;
}
export const scrapWords = (kin: number | null) => (kin === null ? '…yes, that’s who I want. Them and nobody else!' : `…no, not them! I want their ${KIN[kin][1]}!`);
export const noteWords = (n: Note) =>
  n.k === 'lives' ? `${NAMES[n.who]} lives at ${HOUSES[n.house]}` : n.k === 'moved' ? `${NAMES[n.who]} has gone to ${HOUSES[n.house]}`
  : n.k === 'trade' ? `${NAMES[n.who]} ${TRADES[n.trade][0]}` : `${NAMES[n.who]} and ${NAMES[n.and]} ${KIN[n.kin][0]}`;

export type Cord = 'free' | 'caller' | 'house' | 'ringing' | 'talking' | 'dead';
export type Phase = 'intro' | 'play' | 'over';
export type GameEvent = { e: 'call' | 'through' | 'lost' | 'wrong' | 'stage' | 'dead' | 'moved' | 'plug' | 'pull' } | { e: 'seats'; id: number; here: boolean };
export type Report = { won: boolean; hour: string; stages: [through: number, lost: number, wrong: number][]; streak: number; fastest: number | null };
/** What everyone sees. Nothing here says who holds what. */
export type View = { clock: number; phase: Phase; left: number; done: number; stage: number; water: number; waiting: number; cords: Cord[]; events: GameEvent[]; through: number; lost: number; wrong: number; report: Report | null };
export type CallView = { id: number; caller: number; ask: Ask; split: boolean; opening: number; left: number; full: number; cord: number | null };
/** What one operator sees. Everyone else has to be told. */
export type Own = { calls: CallView[]; scraps: { caller: number; kin: number | null }[]; houses: { house: number; cord: number | null }[]; notes: Note[] };
export type { Input };
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
