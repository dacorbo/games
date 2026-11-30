import type { BoardView, Move, PieceKind, Side } from './rules.ts';

// The rules, for the server, the robots and browsers. Position is for passing around; Board is for searching fast.
export type Position = { squares: string[]; promoted: Set<number>; castle: string; ep: number; turn: Side };

/** Kinds are 1 to 6. A piece is its kind, plus 8 if black. */
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const KINDS = '.pnbrqk', ALL = [1, 1, 1, 1, 1];
const letter = (p: number) => (p ? (p & 8 ? KINDS[p & 7] : KINDS[p & 7].toUpperCase()) : '.');
const piece = (c: string) => { const k = KINDS.indexOf(c.toLowerCase()); return k <= 0 ? 0 : c === c.toLowerCase() ? k | 8 : k; };
const square = (s: number) => 'abcdefgh'[s & 7] + (8 - (s >> 3));

// The first four directions are the rook's.
const STEPS = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [1, -1], [-1, 1]];
const on = (x: number, y: number) => x >= 0 && x < 8 && y >= 0 && y < 8;
const reach = (s: number, by: number[][]) => by.map(([x, y]) => [(s & 7) + x, (s >> 3) + y]).filter(([x, y]) => on(x, y)).map(([x, y]) => y * 8 + x);
const each = <T>(f: (s: number) => T): T[] => Array.from({ length: 64 }, (_, s) => f(s));
export const RAYS: number[][][] = each(s => STEPS.map(([x, y]) => { const out: number[] = []; for (let i = 1; on((s & 7) + x * i, (s >> 3) + y * i); i++) out.push(s + x * i + y * i * 8); return out; }));
export const LEAPS: number[][] = each(s => reach(s, [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]));
export const NEAR: number[][] = each(s => reach(s, STEPS));
/** Squares a pawn attacks, by side. */
export const PAWNS: number[][][] = [each(s => reach(s, [[-1, -1], [1, -1]])), each(s => reach(s, [[-1, 1], [1, 1]]))];
/** Castling rights that survive something moving from or to a square. K 1, Q 2, k 4, q 8. */
const KEEP = each(s => ({ 63: 14, 56: 13, 60: 12, 7: 11, 0: 7, 4: 3 })[s] ?? 15);
let seed = 0x2545f491;
const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed; };
const Z = Int32Array.from({ length: 1024 * 2 }, rand), ZP = Int32Array.from({ length: 16 * 64 * 2 }, rand), ZX = Int32Array.from({ length: 256 }, rand);
/** Four numbers that fit one: a move is from | to << 6 | kind << 12, plus DROP if the kind is dropped rather than promoted to. */
export const DROP = 1 << 15;
export const fromOf = (m: number) => m & 63, toOf = (m: number) => (m >> 6) & 63, kindOf = (m: number) => (m >> 12) & 7;

/** A board that plays and takes back moves in place. */
export class Board {
  sq = new Int8Array(64);
  promoted = new Uint8Array(64);
  /** How many of each kind each side holds, indexed by side * 8 + kind. */
  pocket = new Int16Array(16);
  king = [-1, -1];
  castle = 0; ep = -1; turn: Side = 0;
  /** A hash of everything, in two halves. */
  h1 = 0; h2 = 0;
  private undo = new Int32Array(8 * 512);
  private n = 0;

  private toggle(p: number, s: number) { const i = p << 6 | s; this.h1 ^= Z[i]; this.h2 ^= Z[i + 1024]; }
  private hold(i: number, by: number) {
    const at = (c: number) => (i << 6 | Math.min(c, 63));
    this.h1 ^= ZP[at(this.pocket[i])]; this.h2 ^= ZP[at(this.pocket[i]) + 1024];
    this.pocket[i] += by;
    this.h1 ^= ZP[at(this.pocket[i])]; this.h2 ^= ZP[at(this.pocket[i]) + 1024];
  }
  private extra(i: number) { this.h1 ^= ZX[i]; this.h2 ^= ZX[i + 128]; }
  static of(pos: Position, pockets: (readonly number[])[] = []): Board {
    const b = new Board();
    pos.squares.forEach((c, s) => { const p = piece(c); if (!p) return; b.sq[s] = p; b.toggle(p, s); if ((p & 7) === K) b.king[p >> 3] = s; });
    for (const s of pos.promoted) b.promoted[s] = 1;
    [...'KQkq'].forEach((c, i) => { if (pos.castle.includes(c)) b.castle |= 1 << i; });
    b.ep = pos.ep; b.turn = pos.turn;
    for (const side of [0, 1]) pockets[side]?.forEach((c, i) => b.hold(side * 8 + i + 1, c));
    b.extra(b.castle); b.extra(17 + b.ep); if (b.turn) b.extra(100);
    return b;
  }
  position(): Position {
    const promoted = new Set<number>();
    this.promoted.forEach((v, s) => { if (v) promoted.add(s); });
    return { squares: Array.from(this.sq, letter), promoted, castle: [...'KQkq'].filter((_, i) => this.castle >> i & 1).join(''), ep: this.ep, turn: this.turn };
  }

  attacked(s: number, by: number): boolean {
    const sq = this.sq, c = by << 3;
    for (const t of PAWNS[by ^ 1][s]) if (sq[t] === (c | P)) return true;
    for (const t of LEAPS[s]) if (sq[t] === (c | N)) return true;
    for (let d = 0; d < 8; d++) {
      const ray = RAYS[s][d];
      for (let i = 0; i < ray.length; i++) {
        const p = sq[ray[i]];
        if (!p) continue;
        if (p >> 3 === by) { const k = p & 7; if (k === Q || k === (d < 4 ? R : B) || (k === K && i === 0)) return true; }
        break;
      }
    }
    return false;
  }
  checked(side: number = this.turn) { return this.king[side] >= 0 && this.attacked(this.king[side], side ^ 1); }

  /** Moves that obey everything except leaving your own king attacked. `mode` 1 is only captures and promotions, 2 is everything but drops. */
  moves(mode = 0, out: number[] = []): number[] {
    const sq = this.sq, me = this.turn, quiet = mode !== 1;
    const pawn = (s: number, t: number) => {
      if (t < 8 || t > 55) { out.push(s | t << 6 | Q << 12, s | t << 6 | N << 12, s | t << 6 | R << 12, s | t << 6 | B << 12); } else out.push(s | t << 6);
    };
    for (let s = 0; s < 64; s++) {
      const p = sq[s];
      if (!p || p >> 3 !== me) continue;
      const k = p & 7;
      if (k === P) {
        const up = me ? 8 : -8, t = s + up;
        if (t < 0 || t > 63) continue;
        for (const c of PAWNS[me][s]) if (sq[c] ? sq[c] >> 3 !== me : c === this.ep) pawn(s, c);
        if (!sq[t] && (quiet || t < 8 || t > 55)) {
          pawn(s, t);
          if (quiet && s >> 3 === (me ? 1 : 6) && !sq[t + up]) out.push(s | (t + up) << 6);
        }
      } else if (k === N || k === K) {
        for (const t of k === N ? LEAPS[s] : NEAR[s]) if (sq[t] ? sq[t] >> 3 !== me : quiet) out.push(s | t << 6);
        if (k === K && quiet && s === (me ? 4 : 60) && this.castle >> me * 2 & 3) {
          const rook = me << 3 | R;
          if (this.castle >> me * 2 & 1 && sq[s + 3] === rook && !sq[s + 1] && !sq[s + 2] && !this.attacked(s, me ^ 1) && !this.attacked(s + 1, me ^ 1)) out.push(s | (s + 2) << 6);
          if (this.castle >> me * 2 & 2 && sq[s - 4] === rook && !sq[s - 1] && !sq[s - 2] && !sq[s - 3] && !this.attacked(s, me ^ 1) && !this.attacked(s - 1, me ^ 1)) out.push(s | (s - 2) << 6);
        }
      } else for (let d = k === B ? 4 : 0, e = k === R ? 4 : 8; d < e; d++) for (const t of RAYS[s][d]) {
        if (sq[t]) { if (sq[t] >> 3 !== me) out.push(s | t << 6); break; }
        if (quiet) out.push(s | t << 6);
      }
    }
    if (mode === 0) this.drops(out);
    return out;
  }
  drops(out: number[] = []): number[] {
    for (let k = P; k <= Q; k++) if (this.pocket[this.turn << 3 | k]) for (let t = k === P ? 8 : 0; t < (k === P ? 56 : 64); t++) if (!this.sq[t]) out.push(DROP | k << 12 | t << 6);
    return out;
  }
  legal(): number[] { return this.moves().filter(m => { const ok = this.make(m); this.unmake(); return ok; }); }
  hasLegal(): boolean { for (const m of this.moves()) { const ok = this.make(m); this.unmake(); if (ok) return true; } return false; }

  private put(s: number, p: number, promoted: number) { this.sq[s] = p; this.promoted[s] = promoted; this.toggle(p, s); }
  private lift(s: number) { this.toggle(this.sq[s], s); this.sq[s] = 0; this.promoted[s] = 0; }
  /** Returns whether it was legal. Always take it back with unmake(), even if not. */
  make(m: number): boolean {
    const u = this.undo, i = this.n++ * 8, me = this.turn, to = toOf(m), from = fromOf(m), kind = kindOf(m);
    let took = 0, tookAt = to, wasPromoted = 0;
    u[i] = m; u[i + 1] = this.castle; u[i + 2] = this.ep; u[i + 3] = this.h1; u[i + 4] = this.h2;
    this.extra(this.castle); this.extra(17 + this.ep);
    const oldEp = this.ep;
    this.ep = -1;
    if (m & DROP) { this.hold(me << 3 | kind, -1); this.put(to, me << 3 | kind, 0); u[i + 6] = 0; }
    else {
      const p = this.sq[from], was = this.promoted[from], k = p & 7;
      if (k === P && to === oldEp && !this.sq[to] && (from ^ to) & 7) tookAt = to + (me ? -8 : 8);
      took = this.sq[tookAt];
      if (took) { wasPromoted = this.promoted[tookAt]; this.lift(tookAt); if ((took & 7) === K) this.king[me ^ 1] = -1; }
      u[i + 6] = was;
      this.lift(from);
      this.put(to, kind ? me << 3 | kind : p, kind ? 1 : was);
      if (k === K) {
        this.king[me] = to;
        if (Math.abs(from - to) === 2 && from >> 3 === to >> 3) { const r = to > from ? from + 3 : from - 4, rook = this.sq[r]; this.lift(r); this.put((from + to) >> 1, rook, 0); }
      }
      if (k === P && Math.abs(from - to) === 16) {
        const enemy = (me ^ 1) << 3 | P;
        if (((to & 7) > 0 && this.sq[to - 1] === enemy) || ((to & 7) < 7 && this.sq[to + 1] === enemy)) this.ep = (from + to) >> 1;
      }
      this.castle &= KEEP[from] & KEEP[to];
    }
    u[i + 5] = took | wasPromoted << 4 | tookAt << 5;
    this.extra(this.castle); this.extra(17 + this.ep); this.extra(100);
    this.turn = (me ^ 1) as Side;
    return this.king[me] < 0 || !this.attacked(this.king[me], me ^ 1);
  }
  unmake() {
    const u = this.undo, i = --this.n * 8, m = u[i], to = toOf(m), from = fromOf(m), kind = kindOf(m), me = this.turn ^ 1;
    this.turn = me as Side;
    if (m & DROP) { this.pocket[me << 3 | kind]++; this.sq[to] = 0; this.promoted[to] = 0; }
    else {
      const p = kind ? me << 3 | P : this.sq[to], took = u[i + 5] & 15, at = u[i + 5] >> 5;
      this.sq[to] = 0; this.promoted[to] = 0;
      this.sq[from] = p; this.promoted[from] = u[i + 6];
      if (took) { this.sq[at] = took; this.promoted[at] = u[i + 5] >> 4 & 1; if ((took & 7) === K) this.king[me ^ 1] = at; }
      if ((p & 7) === K) {
        this.king[me] = from;
        if (Math.abs(from - to) === 2 && from >> 3 === to >> 3) { const r = to > from ? from + 3 : from - 4; this.sq[r] = me << 3 | R; this.sq[(from + to) >> 1] = 0; }
      }
    }
    this.castle = u[i + 1]; this.ep = u[i + 2]; this.h1 = u[i + 3]; this.h2 = u[i + 4];
  }
  /** What the last move captured, as its new owner gets it. */
  took(): number { const v = this.undo[(this.n - 1) * 8 + 5]; return v & 15 ? (v >> 4 & 1 ? P : v & 7) : 0; }
}

export const decode = (m: number): Move => {
  const kind = KINDS[kindOf(m)] as PieceKind;
  return m & DROP ? { drop: kind, to: toOf(m) } : kindOf(m) ? { from: fromOf(m), to: toOf(m), promo: kind as 'q' } : { from: fromOf(m), to: toOf(m) };
};
export const encode = (m: Move): number => ('drop' in m ? DROP | KINDS.indexOf(m.drop) << 12 | m.to << 6 : m.from | m.to << 6 | (m.promo ? KINDS.indexOf(m.promo) << 12 : 0));
export const sameMove = (a: Move, b: Move) => encode(a) === encode(b);

export const START = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR';
export const start = (): Position => ({ squares: [...START], promoted: new Set(), castle: 'KQkq', ep: -1, turn: 0 });
export const fromView = (b: Pick<BoardView, 'squares' | 'promoted' | 'castle' | 'ep' | 'turn'>): Position => ({ squares: [...b.squares], promoted: new Set(b.promoted), castle: b.castle, ep: b.ep, turn: b.turn });
export function fromFen(fen: string): Position {
  const [rows, turn, castle, ep] = fen.split(' ');
  return {
    squares: [...rows.replaceAll('/', '').replace(/\d/g, d => '.'.repeat(+d))], promoted: new Set(), castle: castle === '-' ? '' : castle,
    ep: ep && ep !== '-' ? ep.charCodeAt(0) - 97 + (8 - +ep[1]) * 8 : -1, turn: turn === 'b' ? 1 : 0,
  };
}

const board = (pos: Position, pocket?: readonly number[]) => Board.of(pos, pocket ? (pos.turn ? [[], pocket] : [pocket]) : []);
/** Every legal move for whoever's turn it is, with drops if they hold anything. */
export const legal = (pos: Position, pocket?: readonly number[]): Move[] => board(pos, pocket).legal().map(decode);
export const inCheck = (pos: Position, side: Side = pos.turn) => Board.of(pos).checked(side);
/** Plays a legal move. Nothing is taken from a pocket; that's up to whoever keeps it. */
export function apply(pos: Position, move: Move): { pos: Position; took: PieceKind | null } {
  const b = board(pos, 'drop' in move ? ALL : undefined);
  b.make(encode(move));
  const took = b.took();
  // En passant only counts if somebody can really do it.
  if (b.ep >= 0 && !b.legal().some(m => toOf(m) === b.ep && (b.sq[fromOf(m)] & 7) === P)) b.ep = -1;
  return { pos: b.position(), took: took ? (KINDS[took] as PieceKind) : null };
}
export const stuck = (pos: Position, pocket?: readonly number[]) => !board(pos, pocket).hasLegal();
/** Checkmate. With `handovers`, as in Bughouse, only if no piece that might ever arrive could help. */
export const mated = (pos: Position, handovers = false) => { const b = board(pos, handovers ? ALL : undefined); return b.checked() && !b.hasLegal(); };
/** Whether `side` could ever mate, however helpful the other side was. */
export function canMate(pos: Position, side: Side): boolean {
  const mine: string[] = [], theirs: string[] = [], shades = new Set<string>();
  pos.squares.forEach((c, s) => {
    const p = piece(c), k = KINDS[p & 7];
    if (!p || k === 'k') return;
    (p >> 3 === side ? mine : theirs).push(k);
    if (k === 'b') shades.add(p >> 3 === side ? `m${((s >> 3) + s) & 1}` : `t${((s >> 3) + s) & 1}`);
  });
  if (!mine.length) return false;
  if (mine.some(k => k === 'p' || k === 'r' || k === 'q')) return true;
  if (mine.includes('n')) return mine.length > 1 || theirs.some(k => k !== 'q');
  if (shades.has('m0') && shades.has('m1')) return true;
  return theirs.some(k => k === 'n' || k === 'p') || (shades.has('m0') ? shades.has('t1') : shades.has('t0'));
}
/** Equal for positions that count as repeats. */
export const keyOf = (p: Position) => p.squares.join('') + p.turn + p.castle + ',' + p.ep;

/** A move in algebraic notation, with drops like N@f3. The move must be legal. */
export function san(pos: Position, move: Move, handovers = false): string {
  const after = apply(pos, move).pos;
  let s: string;
  if ('drop' in move) s = move.drop.toUpperCase() + '@' + square(move.to);
  else {
    const kind = pos.squares[move.from].toUpperCase(), takes = pos.squares[move.to] !== '.' || (kind === 'P' && ((move.from ^ move.to) & 7));
    if (kind === 'K' && Math.abs(move.from - move.to) === 2) s = move.to > move.from ? 'O-O' : 'O-O-O';
    else {
      let who = kind === 'P' ? (takes ? square(move.from)[0] : '') : kind;
      if (kind !== 'P' && kind !== 'K') {
        const rivals = legal(pos).filter(m => !('drop' in m) && m.to === move.to && m.from !== move.from && pos.squares[m.from] === pos.squares[move.from]).map(m => (m as { from: number }).from);
        if (rivals.length) who += !rivals.some(r => (r & 7) === (move.from & 7)) ? square(move.from)[0] : !rivals.some(r => r >> 3 === move.from >> 3) ? square(move.from)[1] : square(move.from);
      }
      s = who + (takes ? 'x' : '') + square(move.to) + (move.promo ? '=' + move.promo.toUpperCase() : '');
    }
  }
  return s + (mated(after, handovers) ? '#' : inCheck(after) ? '+' : '');
}
/** Squares a piece might reach in some later position, whatever is in its way now. For lining up a move early. */
export function pseudo(pos: Position, side: Side, from: number): number[] {
  const p = piece(pos.squares[from] ?? '.'), k = p & 7;
  if (!p || p >> 3 !== side) return [];
  if (k === N) return [...LEAPS[from]];
  if (k === P) {
    const up = side ? 8 : -8;
    return [...PAWNS[side][from], from + up, ...(from >> 3 === (side ? 1 : 6) ? [from + up * 2] : [])].filter(t => t >= 0 && t < 64);
  }
  if (k === K) return [...NEAR[from], ...(from === (side ? 4 : 60) ? [...'KQ'].filter(c => pos.castle.includes(side ? c.toLowerCase() : c)).map(c => from + (c === 'K' ? 2 : -2)) : [])];
  return RAYS[from].slice(k === B ? 4 : 0, k === R ? 4 : 8).flat();
}
