import { defaultsOf, type GameInfo, type Setting } from '../../shared/protocol.ts';

export const CHESS = 0, BUGHOUSE = 1;
export const SETTINGS = {
  mode: { label: 'Game', value: BUGHOUSE, options: [[CHESS, 'Chess'], [BUGHOUSE, 'Bughouse']] },
  minutes: { label: 'Clock', value: 5, options: [[1, '1 min'], [3, '3 min'], [5, '5 min'], [10, '10 min'], [30, '30 min'], [0, 'None (chess only)']] },
  bonus: { label: 'Added per move', value: 0, options: [[0, 'Nothing'], [2, '2 sec'], [5, '5 sec'], [10, '10 sec']] },
  robots: { label: 'Robots', value: 1, options: [[0, 'Beginner'], [1, 'Casual'], [2, 'Sharp']] },
} satisfies Record<string, Setting>;
export type Settings = Record<keyof typeof SETTINGS, number>;
export const defaults = () => defaultsOf(SETTINGS) as Settings;
export const INFO: GameInfo = {
  id: 'chess-club', name: 'Chess Club', players: [1, 8], settings: SETTINGS,
  tagline: 'Two boards, two partners, one pile of pieces.',
  about: 'Play chess head to head, or Bughouse in pairs: partners sit at neighboring boards, and every piece you capture goes to your partner, who can drop it on their board instead of moving. First win on either board takes it. Robots fill empty seats.',
};
/** The clock a match plays with, in seconds. 0 is none. Bughouse needs one, or a stuck player could wait forever. */
export const clockFor = (s: Settings) => (s.minutes || (s.mode === BUGHOUSE ? 10 : 0)) * 60;

export const SEATING = 45, COUNTDOWN = 3, OVER = 5, CALL = 5; // seconds
export const CALLS = ['Need a pawn', 'Need a knight', 'Need a bishop', 'Need a rook', 'Need a queen', 'Don’t trade', 'Trade!', 'Stall, I’m mating', 'Hurry up', 'Nice!'] as const;

export type Side = 0 | 1; // white, black
export type PieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export const POCKET = ['p', 'n', 'b', 'r', 'q'] as const;

/**
 * Boards are numbered 0 up. In Bughouse boards 2t and 2t+1 make table t, and a team is
 * white on one and black on the other, so a board's team is side ^ (board & 1).
 * Seat number = board * 2 + side. In Chess each board is its own table.
 */
export const tableOf = (board: number, mode: number) => (mode === BUGHOUSE ? board >> 1 : board);
export const teamOf = (board: number, side: Side) => side ^ (board & 1);
/** Your partner's seat: the other board, the other color. */
export const partnerOf = (seat: number) => seat ^ 3;

/** Squares are 0 to 63, a8 = 0, h8 = 7, a1 = 56. `drop` is for pieces from the pocket, instead of `from`. */
export type Move = { from: number; to: number; promo?: 'n' | 'b' | 'r' | 'q' } | { drop: PieceKind; to: number };

/** seat: choose seats. count: 3, 2, 1. play. over: every table is finished. */
export type Phase = 'seat' | 'count' | 'play' | 'over';
export type End = 'mate' | 'time' | 'resign' | 'stalemate' | 'repeat' | 'fifty' | 'material' | 'agreed' | 'gone';
export type SeatView = {
  /** 0 is a robot, or nobody yet while choosing seats. */
  id: number; ready: boolean;
  /** Seconds left, always 0 without a clock. */
  left: number;
  /** How many of each of POCKET are waiting to be dropped. */
  pocket: number[];
  /** Offering a draw. */
  draw: boolean;
  /** The seat its person asks to swap into, or -1. Only while choosing seats. */
  wants: number;
};
export type BoardView = {
  /** 64 characters, a8 first: uppercase white, lowercase black, '.' empty. */
  squares: string;
  /** Squares of pieces that were promoted. They change hands as pawns. */
  promoted: number[];
  /** Castling still allowed, such as 'KQkq'. */
  castle: string;
  /** Square a pawn may capture en passant on, or -1. */
  ep: number;
  turn: Side; check: boolean; ply: number;
  /** from is -1 for a drop, and both are -1 before the first move. `took` is the captured piece as its new owner gets it. */
  last: { from: number; to: number; took: PieceKind | null; san: string };
  /** The latest moves in algebraic notation, at most 16, ending with move number `ply`. */
  log: string[];
  /** Captured by each side, as POCKET counts. Chess only: in Bughouse they go to the partner. */
  taken: [number[], number[]];
};
/** winner: the side (Chess) or team (Bughouse), or -1 for a draw. `board` is the one that decided it. */
export type TableEnd = { winner: number; why: End; board: number };
export type View = {
  phase: Phase;
  /** Seconds left of seat, count or over. */
  left: number;
  seats: SeatView[]; boards: BoardView[];
  /** One for each table, null while it is still playing. */
  ends: (TableEnd | null)[];
  /** While choosing seats, connected people without one. Ready means they're just watching; play doesn't start early without that. */
  standing: { id: number; ready: boolean }[];
};
/** Calls are between partners only, so they come this way. `seat` is yours, or -1. `calls` are the newest from you and your partner, each with a rising number. `heard` is the `n` of the last move of yours that was dealt with, played or not. */
export type Own = { seat: number; calls: { n: number; seat: number; call: number }[]; heard: number } | null;
export type Input =
  | { a: 'sit'; seat: number } // -1 stands up. While playing, someone without a seat may take a robot's. While choosing, a person's seat asks them to swap (again cancels), which happens when they ask for yours, or at once if they're disconnected; without a seat, only a disconnected person's can be taken
  | { a: 'ready' } // or not ready, if already. Standing, it means just watching
  | { a: 'move'; board: number; ply: number; move: Move; n?: number } // ignored unless `ply` matches, so nothing arrives late. `n` counts up, to be told it was `heard`
  | { a: 'resign' }
  | { a: 'draw' } // offer, or accept. Chess only
  | { a: 'call'; call: number }; // index in CALLS, Bughouse only
