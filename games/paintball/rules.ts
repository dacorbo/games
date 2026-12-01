import { defineGame } from '../../kit/game.ts';
import type { Own, View } from './protocol.ts';
import type { Input } from './wire.ts';
import { TICK, defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';

/** In the order of MAPS in maps/index.ts. */
export const MAP_NAMES = ['Old Town', 'Red Rock Quarry', 'Fort Paintball', 'Mill Creek', 'Castle Creek'];
/** Which of them is for large teams. A surprise is only that one when there are as many as it wants. */
export const LARGE = 4, LARGE_FROM = 10;
export const SETTINGS = {
  mode: { label: 'Mode', value: 0, options: [[0, 'Team Battle'], [1, 'Free-for-All'], [2, 'Capture the Hill'], [3, 'King of the Hill'], [4, 'Capture the Flag']] },
  map: { label: 'Map', value: -1, options: [[-1, 'Surprise me'], ...MAP_NAMES.map((n, i): [number, string] => [i, n])] },
  time: { label: 'Time of day', value: 0, options: [[0, 'Day'], [1, 'Night']] },
  minutes: { label: 'Match length', value: 5, options: [[3, '3 min'], [5, '5 min'], [8, '8 min'], [10, '10 min']] },
  goal: { label: 'Score to win', value: 0, options: [[0, 'No limit'], [10, '10'], [25, '25'], [50, '50']] },
  respawn: { label: 'Respawn', value: 5, options: [[3, '3 sec'], [5, '5 sec']] },
  robots: { label: 'Robots', value: -1, options: [[-1, 'A few, only when alone'], [0, 'None'], [1, '1'], [2, '2'], [3, '3'], [5, '5'], [7, '7'], [11, '11 on the large map'], [15, '15 on the large map'], [23, '23 on the large map']] },
  skill: { label: 'Robots are', value: 1, options: [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']] },
  copter: { label: 'Helicopter, on teams', value: 1, options: [[1, 'On'], [0, 'Off']] },
  friendly: { label: 'Friendly fire', value: 0, options: [[0, 'Off'], [1, 'On']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'paintball', name: 'Paintball', players: [1, 8], settings: SETTINGS,
  tagline: 'Blocky paintball on a sunny day.',
  about: 'First-person paintball over five blocky maps full of tunnels, rooftops and ladders, one of them huge, with hills and valleys for two big teams. Splat the other side, hold the hill, or capture their flag. Teams or everyone for themselves, and alone you can practice against robots or just look around.',
};

export const TEAM_BATTLE = 0, FREE_FOR_ALL = 1, CAPTURE_HILL = 2, KING_HILL = 3, CAPTURE_FLAG = 4;
export const isTeams = (mode: number) => mode === TEAM_BATTLE || mode === CAPTURE_HILL || mode === CAPTURE_FLAG;
export const isHill = (mode: number) => mode === CAPTURE_HILL || mode === KING_HILL;
export const hasCopter = (s: Settings) => isTeams(s.mode) && !!s.copter;
export const isFlag = (mode: number) => mode === CAPTURE_FLAG;
/** Points that end the match, or 0 for no limit. On the hill modes a point is a second held, and with flags it is a capture. */
export const goalOf = (s: Settings) => isFlag(s.mode) ? s.goal / 5 : s.goal * (isHill(s.mode) ? 4 : 1);

/** How many robots play when a match starts with this many people. */
export const MOST = 8, MOST_LARGE = 24;
/** How many may play. Only a large map has room for more, and without teams there are only so many colours. */
export const mostFor = (large: boolean, mode: number) => (large && isTeams(mode) ? MOST_LARGE : MOST);
export const robotsFor = (s: Settings, people: number, large = s.map === LARGE) => Math.min(Math.max(0, mostFor(large, s.mode) - people), s.robots < 0 ? (people > 1 ? 0 : large ? 11 : 3) : s.robots);
/** Robots have ids from -1 down. */
export const ROBOTS = ['Chalk', 'Pudding', 'Biscuit', 'Sprinkler', 'Deck Chair', 'Lemonade', 'Picnic', 'Wheelbarrow', 'Marmalade', 'Hammock', 'Crumpet', 'Kettle', 'Thimble', 'Gravel', 'Parsnip', 'Doormat', 'Trellis', 'Custard', 'Bobbin', 'Wicket', 'Turnip', 'Lantern', 'Pickle', 'Teapot'];

/** Team 0 is red and team 1 blue, as are spawn sides. Solo players are team -1. */
export const RED = 0, BLUE = 1, SOLO = -1;
export const TEAM_COLORS = ['#f0503c', '#2f7de0'];
export const TEAM_NAMES = ['Red', 'Blue'];
/** What a fighter can wear, chosen by each person. Robots wear one each by their id. */
export const OUTFIT_NAMES = ['Pro', 'Trooper', 'Rookie'];
export const robotOutfit = (id: number) => -id % OUTFIT_NAMES.length;

/** Player ticks are TICK (1/60 s). Countdowns kept in ticks end at 0. */
export const ticks = (seconds: number) => Math.round(seconds / TICK);
export const COUNTDOWN = 3, SHIELD = 2, OVER = 6;
/** Without teams they come in out in the open, so the shield lasts longer. */
export const SOLO_SHIELD = 5;

// The player, in metres and seconds. `y` is always the feet.
export const HALF = 0.3, TALL = 1.8, LOW = 1.2, EYE = 1.65, EYE_LOW = 1.05;
/** TUCK is crouching off the ground, which a jump up into a crawl space needs. */
export const RUN = 6, CROUCH = 2, TUCK = 3, WADE = 0.7, CLIMB = 3.5;
export const STEP_UP = 0.55, JUMP_UP = 1.15, JUMP = 7, GRAVITY = 20, FALL = 30;
export const GROUND_ACCEL = 60, AIR_ACCEL = 14;
/** How close a player's middle may come to the edge of the world. */
export const EDGE = 0.5;

// The standard gun and its balls.
export const HOPPER = 20, FIRE_TICKS = 10, RELOAD_TICKS = ticks(2);
export const BALL_SPEED = 45, BALL_GRAVITY = 6, BALL_TICKS = ticks(2), BALL_R = 0.07;
/** How far to either side a ball may stray, in radians, by what whoever fires it is doing. Getting looser is instant, and steadying takes about 0.3 seconds, at STEADY of what is left each tick. */
export const LOOSE = { low: 0.006, stand: 0.014, creep: 0.0225, run: 0.03, air: 0.08, fly: 0.03, hover: 0.022, scope: 0.008 }, STEADY = 0.15;
/** Slower than this is standing still, in metres a second. */
export const STILL = 0.5;
/** What zooming in leaves of that, except in the air. */
export const ZOOM_STEADY = 0.8;
/** The standard gun's barrel heats by one a ball, up to HOT. Past WARM, each adds HEAT_LOOSE. It starts to cool COOL_AFTER ticks after a ball, and is cold again in a second at most. */
export const WARM = 4, HOT = 16, HEAT_LOOSE = 0.0025, COOL_AFTER = ticks(0.2), COOL = HOT / 60;
/** Hot enough to steam. */
export const STEAM = 8;
/** One of these is chosen for each life. `zoom` is how many times nearer it brings things, and steadies the aim a little. */
export const GUNS = [
  { name: 'Standard', hopper: HOPPER, fire: FIRE_TICKS, reload: RELOAD_TICKS, speed: BALL_SPEED, gravity: BALL_GRAVITY, life: BALL_TICKS, zoom: 1.4 },
  { name: 'Sniper', hopper: 5, fire: ticks(1.25), reload: ticks(4), speed: 110, gravity: 2, life: ticks(2.5), zoom: 4 },
] as const;
export const STANDARD = 0, SNIPER = 1;
export type Gun = typeof STANDARD | typeof SNIPER;

// The hotbar, in order. The guns come first, so a Gun is an item too, and share the first slot.
export const GRENADE = 2, SENTRY = 3, THERMAL = 4;
export type Item = Gun | typeof GRENADE | typeof SENTRY | typeof THERMAL;
export const ITEMS = ['Standard', 'Sniper', 'Grenade', 'Sentry', 'Thermal'] as const;
/** The hotbar slot an item is in, which is its number key. */
export const slotOf = (i: Item) => Math.max(1, i);
/** Splats in a row, without being splatted, that earn one of each. Every time, so twice as many earn two. */
export const GRENADE_STREAK = 3, SENTRY_STREAK = 10;
/** Ticks between two uses. */
export const USE_TICKS = ticks(0.6);
export const TOSS = 17, NADE_GRAVITY = 16, FUSE = ticks(1.6), BLAST = 5;
/** How far a sentry sees, how far it turns to either side (so 40 degrees in all), and how fast. */
export const SENTRY_RANGE = 20, SENTRY_ARC = 20 * Math.PI / 180, SENTRY_TURN = 2.5, SENTRY_FIRE = ticks(0.4), SENTRY_SPREAD = 0.008;
/** How long a sentry lasts, unless its owner leaves, and how long before its end it blinks. */
export const SENTRY_LIFE = ticks(90), SENTRY_ENDS = ticks(10);
/** Metres along the ground between sentries of one side, and from the walls of any base its owner may be kept out of. Without teams that is both. */
export const SENTRY_GAP = 15, SENTRY_BASE = 10;

/** How near a flag is touched, in metres, and how long a dropped one lies before it goes home by itself. */
export const FLAG_REACH = 1.2, FLAG_HOME = ticks(20);

// The helicopter. `y` of its pilot is the bottom of its skids.
/** How fast it goes along, up and down, and down by itself, and how quickly it gets to that. */
export const FLY = 10, RISE = 5, SINK = 4, FLY_ACCEL = 14, RISE_ACCEL = 16;
/** The highest it goes. */
export const CEILING = 16;
/** The room it takes up: half as wide, and as high. */
export const COPTER_HALF = 1.15, COPTER_TALL = 3;
/** What stops paint: half as wide, and as high as its sides. Its pilot shows above that. */
export const HULL_HALF = 1.1, HULL_TALL = 0.75, SEAT = 0.7;
/** Paint it takes, and how much of that a blast is. */
export const HULL = 10, HULL_BLAST = 4;
/** With this much hull left or less it can't be flown: it goes where it likes until it hits the ground. */
export const HULL_WILD = 2;
/** How hard to fly it is, from 0 with a whole hull to 1 once it is out of control. */
export const harmOf = (hull: number) => Math.min(1, (HULL - hull) / (HULL - HULL_WILD));
/** What damage comes to just short of that: how much of its answer to the controls is lost, how far off its heading strays in radians, how fast it drifts by itself, along and up and down, and how much wider paint from it goes. */
export const HARM = { answer: 0.75, stray: 0.7, drift: 4.5, heave: 2.5, loose: 0.04 };
/** Out of control: how fast it goes round, and how fast it comes down on the whole. */
export const WILD = { speed: 9, sink: 1.8, heave: 3.5 };
/** Ticks it flies on a full tank, and how many a tick on its pad puts back. */
export const FUEL = ticks(40), REFUEL = 5;
/** Until it first lands, how long it lies away from its pad, and how long until another comes. */
export const COPTER_FIRST = ticks(30), COPTER_DOWN = ticks(20), COPTER_AGAIN = ticks(20);
/** How near to get in, and how long to hold the button to get in and out. */
export const COPTER_REACH = 2.8, COPTER_BOARD = ticks(1.5), COPTER_OUT = ticks(0.4);
/** How far it, and paint fired from it, keep from the other side's base. */
export const COPTER_KEEP = 20;

// At night. Everyone has a flashlight and thermal binoculars, the standard gun lights up when they look down it, and the sniper's scope sees in the dark.
export const isNight = (s: { time: number }) => s.time === 1;
/** Half of how wide a light shines, in radians, and how far. */
export const BEAM = 0.8, BEAM_FAR = 32;
/** How near to a lamp someone has to be to show, and how near to you with no light at all. */
export const LAMP_NEAR = 4.5, DARK_NEAR = 6;
/** How many times nearer the binoculars bring things. Their view is narrow, and the sniper's narrower still. */
export const THERMAL_ZOOM = 2.4;

/** How many old paint marks the server remembers for newcomers. Browsers may keep more. */
export const PAINT_KEPT = 300, FEED_KEPT = 5;
export const GAME = defineGame<Settings, View, Own, Input>(INFO);
