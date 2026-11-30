import { B, Board, DROP, K, LEAPS, N, NEAR, P, PAWNS, Q, R, RAYS, apply, decode, fromOf, keyOf, kindOf, toOf, type Position } from './chess.ts';
import type { Move } from './rules.ts';

/**
 * How well a robot plays: how deep and how many positions it looks at, and how far off it judges moves, in hundredths of a pawn.
 * On some turns it's hasty, seeing only its own move and the captures that follow, or blind, judging moves by how they leave the board.
 * Blind, the wary still notice which of their pieces could be taken, and the naive don't know what a drop can do to a king.
 */
type Level = { depth: number; nodes: number; fuzz: number; blind: number; hasty: number; wary?: boolean; naive?: boolean };
/** Beginner, Casual, Sharp, in each game. */
export const LEVELS: { chess: Level; house: Level }[] = [
  { chess: { depth: 2, nodes: 4000, fuzz: 140, blind: 0.58, hasty: 0.5 }, house: { depth: 1, nodes: 4000, fuzz: 165, blind: 0.8, hasty: 0, naive: true } },
  { chess: { depth: 2, nodes: 8000, fuzz: 110, blind: 0.85, hasty: 0.7, wary: true }, house: { depth: 2, nodes: 8000, fuzz: 110, blind: 0.85, hasty: 0.7, wary: true } },
  { chess: { depth: 10, nodes: 120000, fuzz: 8, blind: 0, hasty: 0 }, house: { depth: 10, nodes: 120000, fuzz: 8, blind: 0, hasty: 0 } },
];
export const MATE = 30000, STUCK = 8000;
const INF = 32000, CALM = 300;
export const VALUE = [0, 100, 320, 330, 500, 950, 0];
/** What pieces are worth when they can be dropped: big ones matter less, and one in hand is ready to go anywhere. */
const HOUSE = [0, 100, 320, 310, 390, 780, 0], HAND = [0, 115, 345, 325, 405, 830, 0];
const PULL = [0, 2, 4, 3, 2, 5], THREAT = [0, 3, 5, 3, 3, 7];
// Where pieces like to stand, from White's side, in fives.
const rows = (s: string) => Int16Array.from(s.trim().split(/\s+/), n => +n * 5);
const HOME = [new Int16Array(64),
  rows('0 0 0 0 0 0 0 0 14 14 14 14 14 14 14 14 5 6 7 8 8 7 6 5 2 2 3 6 6 3 2 2 0 0 2 5 5 0 0 0 1 0 -1 2 2 -2 0 1 1 2 1 -4 -4 2 2 1 0 0 0 0 0 0 0 0'),
  rows('-9 -6 -4 -4 -4 -4 -6 -9 -6 -2 0 1 1 0 -2 -6 -4 1 3 4 4 3 1 -4 -4 2 4 5 5 4 2 -4 -4 1 4 5 5 4 1 -4 -5 1 3 3 3 3 1 -5 -7 -3 0 1 1 0 -3 -7 -9 -6 -5 -5 -5 -5 -6 -9'),
  rows('-3 -2 -2 -2 -2 -2 -2 -3 -2 0 0 0 0 0 0 -2 -1 0 1 2 2 1 0 -1 -1 2 2 2 2 2 2 -1 -1 1 3 3 3 3 1 -1 -1 2 2 2 2 2 2 -1 -2 3 1 1 1 1 3 -2 -4 -3 -4 -3 -3 -4 -3 -4'),
  rows('1 1 1 2 2 1 1 1 2 4 4 4 4 4 4 2 -1 0 0 0 0 0 0 -1 -1 0 0 0 0 0 0 -1 -1 0 0 0 0 0 0 -1 -1 0 0 0 0 0 0 -1 -1 0 0 0 0 0 0 -1 -1 0 0 3 3 1 0 -1'),
  rows('-4 -2 -2 -1 -1 -2 -2 -4 -2 0 0 0 0 0 0 -2 -2 0 1 1 1 1 0 -2 -1 0 1 1 1 1 0 -1 -1 0 1 1 1 1 0 -1 -2 0 1 1 1 1 0 -2 -2 0 0 1 0 0 0 -2 -4 -2 -2 1 0 -2 -2 -4'),
  rows('-9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -9 -8 -9 -9 -9 -9 -9 -9 -8 -7 -8 -9 -9 -9 -9 -8 -7 -4 -5 -6 -7 -7 -6 -5 -4 1 0 -3 -5 -5 -4 0 1 3 6 3 -2 0 -2 7 4')];
const LATE = rows('-9 -6 -4 -3 -3 -4 -6 -9 -5 -1 0 1 1 0 -1 -5 -3 1 3 4 4 3 1 -3 -3 1 4 6 6 4 1 -3 -3 1 4 6 6 4 1 -3 -3 0 3 4 4 3 0 -3 -5 -2 0 1 1 0 -2 -5 -9 -6 -4 -4 -4 -4 -6 -9');
const DIST = Array.from({ length: 64 }, (_, a) => Int8Array.from({ length: 64 }, (_, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)))));
const EDGE = Int8Array.from({ length: 64 }, (_, s) => Math.max(Math.abs((s & 7) * 2 - 7), Math.abs((s >> 3) * 2 - 7)) >> 1);

const files = [new Int8Array(10), new Int8Array(10)], score = [0, 0], big = [0, 0], danger = [0, 0], bishops = [0, 0];
/** How good things look for whoever's turn it is, in hundredths of a pawn. */
export function judge(b: Board, house: boolean): number {
  const sq = b.sq, value = house ? HOUSE : VALUE;
  for (let c = 0; c < 2; c++) { files[c].fill(0); score[c] = big[c] = danger[c] = bishops[c] = 0; }
  for (let s = 0; s < 64; s++) {
    const p = sq[s];
    if (!p) continue;
    const c = p >> 3, k = p & 7, at = c ? s ^ 56 : s;
    if (k === K) continue;
    score[c] += value[k] + HOME[k][at];
    if (k === P) files[c][(s & 7) + 1]++;
    else { big[c] += value[k]; if (k === B) bishops[c]++; }
    const king = b.king[c ^ 1];
    if (king >= 0) { const d = DIST[s][king]; if (d < 4) danger[c ^ 1] += PULL[k] * (4 - d); }
  }
  const late = !house && big[0] < 1500 && big[1] < 1500;
  for (let c = 0; c < 2; c++) {
    const king = b.king[c], foe = c ^ 1;
    if (bishops[c] > 1) score[c] += 30;
    for (let f = 1; f < 9; f++) if (files[c][f]) {
      if (files[c][f] > 1) score[c] -= 12 * (files[c][f] - 1);
      if (!files[c][f - 1] && !files[c][f + 1]) score[c] -= 10;
    }
    if (king < 0) continue;
    score[c] += (late ? LATE : HOME[K])[c ? king ^ 56 : king] * (house ? 2 : 1);
    if (late) continue;
    let threat = house ? 2 : 0, cover = 0;
    for (const s of NEAR[king]) { const p = sq[s]; if (p && p >> 3 === c) cover += (p & 7) === P ? 3 : 2; }
    const open = Math.max(0, 14 - cover);
    if (house) for (let k = P; k <= Q; k++) threat += Math.min(3, b.pocket[foe << 3 | k]) * THREAT[k];
    threat += big[foe] / 800;
    score[c] -= Math.min(700, (danger[c] + open) * (house ? 6 + threat * 1.1 : threat) / 4 + (b.castle >> c * 2 & 3 || king === (c ? 4 : 60) ? 0 : open));
  }
  if (late) for (let s = 8; s < 56; s++) {
    // Runners matter once the pieces are gone.
    const p = sq[s];
    if ((p & 7) !== P) continue;
    const c = p >> 3, up = c ? 8 : -8;
    let free = true;
    for (let t = s + up; free && t >= 0 && t < 64; t += up) for (let f = -1; f < 2; f++) if (!f || ((t & 7) + f >= 0 && (t & 7) + f < 8)) if (sq[t + f] === ((c ^ 1) << 3 | P)) free = false;
    if (free) { const far = c ? s >> 3 : 7 - (s >> 3); score[c] += far * far * 4; }
  }
  if (house) for (let k = P; k <= Q; k++) { score[0] += b.pocket[k] * HAND[k]; score[1] += b.pocket[8 | k] * HAND[k]; }
  // Herd a king that's all alone.
  else for (let c = 0; c < 2; c++) if (!big[c ^ 1] && big[c] >= 450 && b.king[0] >= 0 && b.king[1] >= 0) score[c] += EDGE[b.king[c ^ 1]] * 30 + (7 - DIST[b.king[0]][b.king[1]]) * 12;
  return Math.round(b.turn ? score[1] - score[0] : score[0] - score[1]) + 8;
}

// Shared by every robot. Positions are told apart by their whole hash.
const BITS = 17, SIZE = 1 << BITS, tKey = new Int32Array(SIZE), tMove = new Int32Array(SIZE), tInfo = new Int32Array(SIZE);
export type Task = {
  pos: Position; pockets: number[][]; house: boolean; level: number;
  /** Positions already reached, and how often. */
  seen?: Map<string, number>;
  /** Extra worth of capturing each kind, for a partner who asked. */
  wants?: number[];
  random?: () => number;
};

/** Chooses a move a little at a time. */
export class Thinker {
  best: Move | null = null;
  /** How good the best move looks, whatever its mood or anyone's requests. */
  score = 0;
  depth = 0; nodes = 0; done = false;
  private b: Board;
  private house: boolean;
  private max: number; private limit: number; private salt: number;
  private history = new Int32Array(16 * 64);
  private killers = new Int32Array(128);
  private work: Generator<void, number>;
  /** Positions looked at by the last pause, and by the start of this call to calm. */
  private mark = 0; private calmed = 0;
  constructor(t: Task) {
    const level = (LEVELS[t.level] ?? LEVELS[1])[t.house ? 'house' : 'chess'], random = t.random ?? Math.random, blind = random() < level.blind;
    this.b = Board.of(t.pos, t.pockets);
    this.house = t.house;
    this.max = random() < level.hasty ? 1 : level.depth; this.limit = level.nodes;
    this.salt = t.house ? 0x5bd1e995 : 0;
    this.work = this.root(t, level, blind, random);
  }
  private get tired() { const t = this.nodes - this.mark > 10; if (t) this.mark = this.nodes; return t; }
  /** Thinks until the given time. */
  step(until: number): boolean {
    while (!this.done) {
      if (this.work.next().done) this.done = true;
      if (performance.now() >= until) break;
    }
    return this.done;
  }

  private *root(t: Task, { fuzz, wary, naive }: Level, blind: boolean, random: () => number): Generator<void, number> {
    const b = this.b, moves = b.legal();
    yield;
    // All but a blind Beginner see a mate in one and the pieces on offer; they differ in what they think comes next.
    const list: { m: number; v: number; bias: number; seen: number; mate: boolean }[] = [];
    for (const m of moves) {
      if (list.length % 16 === 15) yield;
      b.make(m);
      const took = b.took(), mate = b.checked() && !b.hasLegal();
      b.unmake();
      list.push({ m, v: mate ? INF : this.rank(m, 0, 0), bias: Math.round((random() + random() - 1) * fuzz) + (t.wants?.[took] ?? 0), seen: 0, mate });
    }
    yield;
    if (t.seen) for (const r of list) { r.seen = t.seen.get(keyOf(apply(t.pos, decode(r.m)).pos)) ?? 0; yield; }
    if (!list.length) return 0;
    list.sort((a, c) => c.v - a.v);
    this.best = decode(list[0].m);
    for (let d = 1; d <= this.max; d++) {
      let top = -INF;
      for (const r of list) {
        let v: number;
        b.make(r.m);
        if (r.seen > 1) v = 0;
        else if (r.mate && blind && wary) v = MATE + r.bias;
        else if (blind) v = -judge(b, this.house && !naive) + r.bias - (wary ? this.loose() : 0);
        else {
          // Every move but the best so far only has to be shown to be no better.
          const bar = Math.max(-INF, Math.min(INF, top - r.bias)), red = this.house && d > 2 && list.indexOf(r) > 24 ? 1 : 0;
          if (top === -INF) v = -(yield* this.search(d - 1, -INF, INF, 1)) + r.bias;
          else {
            v = -(yield* this.search(d - 1 - red, -bar - 1, -bar, 1)) + r.bias;
            if (v > top) v = -(yield* this.search(d - 1, -INF, -bar, 1)) + r.bias;
          }
          if (r.seen && v > 0) v >>= 2;
        }
        b.unmake();
        r.v = v > top ? v : -INF;
        if (v > top) { top = v; this.best = decode(r.m); this.score = v - r.bias; }
        if (this.nodes > this.limit && d > 1) return top;
        yield;
      }
      this.depth = d;
      list.sort((a, c) => c.v - a.v);
      if (Math.abs(top) > MATE - 200 || list.length === 1 || blind) break;
    }
    return this.score;
  }

  /** Good guesses first. */
  private rank(m: number, hint: number, ply: number): number {
    if (m === hint) return 1e9;
    const b = this.b, to = toOf(m), kind = kindOf(m);
    if (m & DROP) {
      const king = b.king[b.turn ^ 1];
      return (king >= 0 ? (4 - DIST[to][king]) * 400 : 0) + kind * 20 + this.history[(b.turn << 3 | kind) << 6 | to];
    }
    const p = b.sq[fromOf(m)], t = b.sq[to] & 7;
    if (t) return 1e6 + VALUE[t] * 16 - (p & 7);
    if (kind) return kind === Q ? 1e6 + 9000 : -1e6;
    if (this.killers[ply * 2] === m || this.killers[ply * 2 + 1] === m) return 5e5;
    return this.history[p << 6 | to] + HOME[p & 7][b.turn ? to ^ 56 : to];
  }
  /** The squares that would block a check, or null if nothing could. */
  private between(): number[] | null {
    const b = this.b, king = b.king[b.turn], foe = (b.turn ^ 1) << 3;
    let gap: number[] | null = null, n = 0;
    for (const s of LEAPS[king]) if (b.sq[s] === (foe | N)) n++;
    for (const s of PAWNS[b.turn][king]) if (b.sq[s] === (foe | P)) n++;
    for (let d = 0; d < 8; d++) for (let i = 0, ray = RAYS[king][d]; i < ray.length; i++) {
      const p = b.sq[ray[i]];
      if (!p) continue;
      if (p === (foe | Q) || p === (foe | (d < 4 ? R : B))) { n++; gap = ray.slice(0, i); }
      break;
    }
    return n === 1 && gap?.length ? gap : null;
  }
  private checks(kind: number, to: number): boolean {
    const b = this.b, king = b.king[b.turn ^ 1];
    if (king < 0) return false;
    if (kind === N) return LEAPS[to].includes(king);
    if (kind === P) return PAWNS[b.turn][to].includes(king);
    const dx = (king & 7) - (to & 7), dy = (king >> 3) - (to >> 3), straight = !dx || !dy;
    if ((!straight && Math.abs(dx) !== Math.abs(dy)) || (kind === R && !straight) || (kind === B && straight)) return false;
    const step = Math.sign(dx) + Math.sign(dy) * 8;
    for (let s = to + step; s !== king; s += step) if (b.sq[s]) return false;
    return true;
  }
  /** Drops worth thinking about: around a king, checks, forks, or in the way. */
  private drops(checked: boolean, gap: number[] | null, out: number[], only = false) {
    const b = this.b, me = b.turn, mine = b.king[me], theirs = b.king[me ^ 1];
    if (checked && !gap) return;
    for (let k = P; k <= Q; k++) {
      if (!b.pocket[me << 3 | k]) continue;
      if (checked) { for (const s of gap!) if (k !== P || (s > 7 && s < 56)) out.push(DROP | k << 12 | s << 6); continue; }
      for (let s = k === P ? 8 : 0; s < (k === P ? 56 : 64); s++) {
        if (b.sq[s]) continue;
        let good = theirs >= 0 && this.checks(k, s);
        if (!good && !only) {
          good = (theirs >= 0 && DIST[s][theirs] <= (k === P || k === N ? 2 : 1)) || (mine >= 0 && DIST[s][mine] <= 1);
          if (!good && (k === N || k === P)) { let n = 0; for (const t of k === N ? LEAPS[s] : PAWNS[me][s]) if (b.sq[t] && b.sq[t] >> 3 !== me && (b.sq[t] & 7) > (k === N ? B : P)) n++; good = k === N ? n > 1 : n > 0; }
        }
        if (good) out.push(DROP | k << 12 | s << 6);
      }
    }
  }

  private pick(list: number[], rank: number[], i: number): number {
    let at = i;
    for (let j = i + 1; j < list.length; j++) if (rank[j] > rank[at]) at = j;
    const m = list[at];
    list[at] = list[i]; rank[at] = rank[i];
    return m;
  }

  private *search(depth: number, alpha: number, beta: number, ply: number): Generator<void, number> {
    const b = this.b;
    if (depth <= 0 || ply > 40) {
      if (this.tired) yield;
      this.calmed = this.nodes;
      return this.calm(alpha, beta, 0);
    }
    this.nodes++;
    if (this.tired) yield;
    if (alpha < -MATE + ply) alpha = -MATE + ply;
    if (beta > MATE - ply) beta = MATE - ply;
    if (alpha >= beta) return alpha;
    const key = (b.h2 ^ this.salt) | 0, slot = (b.h1 ^ this.salt) & (SIZE - 1);
    // The score, the depth, and whether it's exact (0), at least (1) or at most (2) that.
    let hint = 0;
    if (tKey[slot] === key) {
      hint = tMove[slot];
      const info = tInfo[slot], v = info >> 8, kind = info & 3;
      if ((info >> 2 & 63) >= depth && Math.abs(v) < STUCK - 100 && (kind === 0 || (kind === 1 ? v >= beta : v <= alpha))) return v;
    }
    const checked = b.checked(), gap = checked ? this.between() : null, start = alpha, quietOk = !checked && depth > 2;
    const list = b.moves(2);
    if (this.house) this.drops(checked, gap, list);
    const rank = list.map(m => this.rank(m, hint, ply));
    let best = -INF, bestMove = 0, n = 0;
    for (let i = 0; i < list.length; i++) {
      const m = this.pick(list, rank, i), quiet = m & DROP ? true : !b.sq[toOf(m)] && !kindOf(m);
      if (!b.make(m)) { b.unmake(); continue; }
      n++;
      const check = ply < 12 && (this.house || depth < 3) && b.checked() ? 1 : 0;
      let v: number, d = depth - 1 + check;
      const less = quietOk && quiet && !check && n > 4 ? (n > 14 && depth > 3 ? 2 : 1) : 0;
      if (n === 1) v = -(yield* this.search(d, -beta, -alpha, ply + 1));
      else {
        v = -(yield* this.search(d - less, -alpha - 1, -alpha, ply + 1));
        if (v > alpha && (less || v < beta)) v = -(yield* this.search(d, -beta, -alpha, ply + 1));
      }
      b.unmake();
      if (v > best) { best = v; bestMove = m; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (quiet) {
          if (!(m & DROP)) { this.killers[ply * 2 + 1] = this.killers[ply * 2]; this.killers[ply * 2] = m; }
          const at = (m & DROP ? b.turn << 3 | kindOf(m) : b.sq[fromOf(m)]) << 6 | toOf(m);
          this.history[at] = Math.min(4e5, this.history[at] + depth * depth * 16);
        }
        break;
      }
    }
    if (!n) return this.ended(checked, gap, ply);
    if (Math.abs(best) < STUCK - 100) { tKey[slot] = key; tMove[slot] = bestMove; tInfo[slot] = best << 8 | Math.min(63, depth) << 2 | (best >= beta ? 1 : best <= start ? 2 : 0); }
    return best;
  }
  /** Nothing to play. With drops, that's over only if nothing could ever block; otherwise it's a long wait. */
  private ended(checked: boolean, gap: number[] | null, ply: number) {
    if (checked) return this.house && gap ? -STUCK + ply : -MATE + ply;
    return this.house ? judge(this.b, true) - 150 : 0;
  }
  /** Only captures from here, until it's quiet enough to judge. */
  private calm(alpha: number, beta: number, ply: number): number {
    const b = this.b;
    this.nodes++;
    const full = this.nodes - this.calmed > CALM, checked = ply < 3 && b.checked();
    // Out of time, so see only whether it's mate.
    if (full) return checked && !b.hasLegal() ? this.ended(true, this.house ? this.between() : null, 50 + ply) : judge(b, this.house);
    let best = checked ? -MATE + 60 + ply : judge(b, this.house);
    if (!checked) { if (best >= beta || ply > 7) return best; if (best > alpha) alpha = best; }
    const stand = best, gap = checked && this.house ? this.between() : null, list = b.moves(checked ? 2 : 1);
    if (checked && this.house) this.drops(true, gap, list);
    const rank = list.map(m => this.rank(m, 0, 60));
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const m = this.pick(list, rank, i), t = b.sq[toOf(m)] & 7;
      if (!checked && stand + (t ? VALUE[t] : 100) + (kindOf(m) ? 800 : 0) + 150 < alpha) continue;
      if (!checked && kindOf(m) && kindOf(m) !== Q) continue;
      // Big takes small, and it's guarded: usually a bad idea.
      if (!checked && t && VALUE[b.sq[fromOf(m)] & 7] > VALUE[t] + 50 && this.guarded(toOf(m))) continue;
      if (!b.make(m)) { b.unmake(); continue; }
      n++;
      const v = -this.calm(-beta, -alpha, ply + 1);
      b.unmake();
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta || (this.nodes - this.calmed > CALM && best > -STUCK)) break;
    }
    if (checked && !n) return this.ended(true, gap, 50 + ply);
    return best;
  }
  /** The most that whoever just moved could lose to a capture: an unguarded piece, or one attacked by something cheaper. */
  private loose(): number {
    const b = this.b, me = b.turn ^ 1, foe = b.turn << 3;
    let most = 0;
    for (let s = 0; s < 64; s++) {
      const p = b.sq[s], v = VALUE[p & 7];
      if (!p || p >> 3 !== me || v <= most || (p & 7) === K || !b.attacked(s, b.turn)) continue;
      const least = !b.attacked(s, me) ? 0 : PAWNS[me][s].some(t => b.sq[t] === (foe | P)) ? VALUE[P] : LEAPS[s].some(t => b.sq[t] === (foe | N)) ? VALUE[N] : INF;
      most = Math.max(most, v - least);
    }
    return most;
  }
  private guarded(s: number) { return this.b.attacked(s, this.b.turn ^ 1); }
}

/** A piece that would get someone out of trouble, if any: the cheapest kind that allows a move. */
export function rescue(pos: Position): number {
  for (let k = 0; k < 5; k++) if (Board.of(pos, Array.from({ length: 2 }, () => [0, 1, 2, 3, 4].map(i => +(i === k)))).hasLegal()) return k;
  return -1;
}
/** How long a robot takes over a move, in seconds. `left` is its clock, 0 for none. */
export function pace(level: number, left: number, timed: boolean, bonus: number, ply: number, choices: number, random = Math.random): number {
  const luck = 0.55 + random() * 0.9, most = [3.5, 4.5, 6][level] ?? 4;
  if (choices === 1) return Math.min(0.45 + random() * 0.5, timed ? 0.1 + left / 40 : 9);
  if (!timed) return Math.min(most, (ply < 10 ? 1.4 : 2.6) * luck);
  const each = left / 45 + bonus * 0.6;
  const want = Math.min(most, ply < 8 ? Math.min(1.5, each) : each) * luck;
  return Math.min(Math.max(want, Math.min(0.5, left / 30)), Math.max(0.1, left / 8));
}
