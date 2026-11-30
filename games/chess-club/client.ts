import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { INK, LAMP, NAMES, TEAMS, WORTH, badgeSvg, charOf, kindOf, paintArrow, paintBoard, paintCheck, paintPiece, paintTarget, pieceSvg, pocketIndex, sideOf, square, tint, turned } from './board.ts';
import { apply, fromView, inCheck, legal, pseudo, type Position } from './chess.ts';
import { playing, watching, type Layout, type Place, type Rect } from './layout.ts';
import { button, dot, drawn, el, keyed, seating } from './seats.ts';
import { tutorial } from './tutorial.ts';
import { endText, fate } from './words.ts';
import art from './art.svg';
import * as A from '../../shared/client/audio.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';
import { padReader, steps, usingPad } from '../../shared/client/pad.ts';
import { usingTouch } from '../../shared/client/touch.ts';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SLIDE = reduced ? 0 : 0.16, FLY = reduced ? 0.01 : 0.55, TOLD = 10, REVEAL = reduced ? 0.4 : 1.1, SLOPPY = 24; // seconds, but SLOPPY is pixels. TOLD is how long to wait for word of a move, counting only while the server is heard from
const CALL_KEYS = ['Shift 1', 'Shift 2', 'Shift 3', 'Shift 4', 'Shift 5', 'Z', 'X', 'C', 'V', 'B'];
const SHORT = ['', '', '', '', '', 'Don’t trade', 'Trade!', 'I’m mating', 'Hurry up', 'Nice!'];
const PROMO = ['q', 'n', 'r', 'b'] as const;
const clockText = (s: number) => (s <= 0 ? '0:00' : s < 20 ? `0:${s < 10 ? '0' : ''}${(Math.floor(s * 10) / 10).toFixed(1)}` : `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`);
const now = () => performance.now() / 1000;
const box = (e: HTMLElement, r: Rect) => { e.style.left = `${r.x}px`; e.style.top = `${r.y}px`; e.style.width = `${r.w}px`; e.style.height = `${r.h}px`; };
const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
const matches = (a: G.Move, sel: Sel, to: number) => a.to === to && ('drop' in a ? 'drop' in sel && a.drop === sel.drop : 'from' in sel && a.from === sel.from);

type Sel = { from: number } | { drop: G.PieceKind };
type Strip = ReturnType<typeof strip>;
type Unit = {
  board: number; cv: HTMLCanvasElement; g: CanvasRenderingContext2D; top: Strip; bot: Strip; result: HTMLElement; place: Place | null; flip: boolean;
  shown: string; slides: { sq: number; ch: string; x: number; y: number; at: number; pop: boolean }[]; ghosts: { sq: number; ch: string; at: number }[];
  dirty: boolean; size: number; hist: Map<number, string>;
  /** When its table's result came in. */
  ended: number;
};

/** One player's name, pocket and clock. */
function strip(onPocket: (k: G.PieceKind, e: PointerEvent | null) => void) {
  const badge = el('i', 'cc-badge'), who = el('span', 'cc-who'), take = el('button', 'cc-take', 'Take seat') as HTMLButtonElement, clock = el('span', 'cc-clock'), pocket = el('div', 'cc-pocket'), taken = el('div', 'cc-taken');
  take.type = 'button'; take.hidden = true;
  const slots = G.POCKET.map(k => {
    const b = el('button', 'cc-slot') as HTMLButtonElement;
    b.type = 'button';
    b.addEventListener('pointerdown', e => { if (e.button === 0 && !b.disabled) { e.preventDefault(); onPocket(k, e); } });
    b.addEventListener('click', e => { if (!e.detail) onPocket(k, null); }); // keyboard or controller
    b.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    pocket.append(b);
    return b;
  });
  const root = el('div', 'cc-strip', badge, who, take, pocket, taken, clock);
  return { root, badge, who, take, pocket, taken, clock, slots, seat: -1, when: keyed() };
}

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx, settings = ctx.settings as G.Settings, duo = settings.mode === G.BUGHOUSE, timed = G.clockFor(settings) > 0;
  const send = (i: G.Input) => ctx.send(i);
  const root = el('div', 'cc'), chairs = seating(ctx, send), play = el('div', 'cc-play'), air = document.createElement('canvas'), ag = air.getContext('2d')!, live = el('p', 'cc-live');
  const tabs = el('div', 'cc-tabs'), calls = el('div', 'cc-calls'), sheet = el('div', 'cc-callsheet'), acts = el('div', 'cc-acts'), score = el('div', 'cc-score'), panel = el('div', 'cc-panel', tabs, calls, acts, score);
  const over = el('section', 'cc-over'), picker = el('div', 'cc-promo'), bubbles = el('div', 'cc-bubbles'), notice = el('p', 'cc-notice');
  const tabOf = new Map<string, HTMLButtonElement>(), more = button('cc-more', () => talk(!talking), 'Say…');
  more.ariaLabel = 'Talk to your partner'; more.setAttribute('aria-haspopup', 'true');
  const quit = button('', () => resign()), draw = button('', () => { if (draw.ariaDisabled !== 'true') send({ a: 'draw' }); }), others = button('', () => { look = tables() === 2 ? 1 - table(myBoard()) : -1; cancel(); refresh(); });
  acts.append(draw, quit, others);
  const when = keyed(), units: Unit[] = [], read = padReader();
  air.className = 'cc-air'; air.ariaHidden = 'true'; live.setAttribute('role', 'status'); picker.hidden = over.hidden = notice.hidden = true;
  picker.setAttribute('role', 'menu'); picker.ariaLabel = 'Promote to'; notice.setAttribute('role', 'status');
  sheet.hidden = true; sheet.setAttribute('role', 'group'); sheet.ariaLabel = 'Tell your partner';
  play.append(panel, bubbles, notice, over, picker, sheet, air);
  root.append(chairs.root, play, live);
  ctx.stage.append(root);

  let m: G.View | null = null, own: G.Own = null, layout: Layout | null = null, layoutKey = '';
  /** Which boards to show: your own game, one table, or (-1) all of them. */
  let look: 'mine' | number = 'mine', hidOver = false, callSeen = -1, wasSeat = -2, lowAt = Infinity, rect = root.getBoundingClientRect();
  let sel: Sel | null = null, pending: { board: number; ply: number; move: G.Move; n: number; waited: number } | null = null, pre: { sel: Sel; to: number; hold: boolean } | null = null, viewAt = 0, sent = 0;
  let promo: { sel: Sel; to: number; i: number } | null = null, cursor = -1, resignAt = 0, declinedAt = -9, lost = { at: -9, text: '' }, talking = false;
  let drag: { id: number; ch: string; x: number; y: number; sx: number; sy: number; over: number; moved: boolean; touch: boolean; again: boolean; pocket: HTMLElement | null } | null = null;
  let draft: { from: number; to: number } | null = null, notes: { from: number; to: number }[] = [];
  let flies: { ch: string; from: { x: number; y: number }; seat: number; kind: number; at: number; size: number }[] = [];
  let legalFor = '', legalNow: G.Move[] = [];

  // ---- who and where ----
  const seat = () => own?.seat ?? -1;
  const myBoard = () => (seat() < 0 ? -1 : seat() >> 1), mySide = () => (seat() & 1) as G.Side;
  const table = (b: number) => G.tableOf(b, settings.mode), tables = () => m?.ends.length ?? 0;
  const ended = (b: number) => m?.ends[table(b)] ?? null;
  const inPlay = () => !!m && m.phase === 'play' && seat() >= 0 && !ended(myBoard());
  const active = () => inPlay() && look === 'mine';
  const person = (id: number) => ctx.players().find(p => p.id === id);
  const name = (n: number) => { const s = m?.seats[n]; return !s ? '' : !s.id ? 'Robot' : s.id === myId ? 'You' : person(s.id)?.name ?? 'Robot'; };
  const boardName = (b: number) => (duo ? `board ${(b & 1) + 1}` : `table ${b + 1}`);
  const main = () => units[myBoard()];
  /** The position as this browser believes it to be, with any move still on its way. */
  function position(b: number): Position {
    const p = fromView(m!.boards[b]);
    return pending?.board === b ? apply(p, pending.move).pos : p;
  }
  const pocketOf = (n: number) => { const p = [...(m!.seats[n]?.pocket ?? [])]; if (pending && n === seat() && 'drop' in pending.move) p[pocketIndex(pending.move.drop)]--; return p; };
  const myTurn = () => active() && !pending && m!.boards[myBoard()].turn === mySide();
  function moves() {
    const b = m!.boards[myBoard()], pocket = pocketOf(seat()), key = `${myBoard()},${b.ply},${pocket}`;
    if (key !== legalFor) { legalFor = key; legalNow = legal(fromView(b), duo ? pocket : undefined); }
    return legalNow;
  }
  /** In check with nothing to do but hope for a piece to block with. */
  const waiting = () => myTurn() && duo && m!.boards[myBoard()].check && !moves().length;
  let hopesFor = '', hopes: G.Move[] = [];
  /** What could be dropped in the way, if only it came. */
  function blocks() {
    const b = m!.boards[myBoard()], key = `${myBoard()},${b.ply},${b.squares}`;
    if (key !== hopesFor) { hopesFor = key; hopes = legal(fromView(b), [1, 1, 1, 1, 1]); }
    return hopes;
  }
  /** Moving the king onto its own rook is castling, so this is where the king really goes. */
  function landing(s: Sel, to: number) {
    if (!('from' in s)) return to;
    const q = position(myBoard()).squares, k = mySide() ? 4 : 60;
    return s.from === k && q[k] === charOf('k', mySide()) && (to === k + 3 || to === k - 4) && q[to] === charOf('r', mySide()) ? (to > k ? k + 2 : k - 2) : to;
  }
  const sound = (s: Parameters<typeof A.effect>[0], pan = 0) => A.effect(s, A.serverTime() ?? 0, pan);

  // ---- making moves ----
  const mark = () => { const u = main(); if (u) u.dirty = true; };
  const select = (s: Sel | null) => { sel = s; mark(); };
  function cancel() { pre = null; talking = false; drag = null; resignAt = 0; closePromo(); select(null); }
  /** Squares the chosen piece can go to, or might once it's your turn. */
  function targets(s: Sel): number[] {
    const king = (list: number[]) => ('from' in s ? [...list, ...[0, 7].map(x => x + (mySide() ? 0 : 56)).filter(r => landing(s, r) !== r && list.includes(landing(s, r)))] : list);
    if (myTurn()) return king((waiting() && 'drop' in s ? blocks() : moves()).filter(x => matches(x, s, x.to)).map(x => x.to));
    if (!active()) return [];
    const pos = position(myBoard());
    if ('from' in s) return king(pseudo(pos, mySide(), s.from));
    return pos.squares.flatMap((c, i) => (c === '.' && !(s.drop === 'p' && (i < 8 || i > 55)) ? [i] : []));
  }
  function commit(move: G.Move, dragged = false) {
    const b = myBoard(), view = m!.boards[b], before = fromView(view);
    sent = Math.max(sent, own!.heard) + 1;
    pending = { board: b, ply: view.ply, move, n: sent, waited: 0 };
    send({ a: 'move', board: b, ply: view.ply, move, n: sent });
    const after = apply(before, move);
    heard(main(), { drop: 'drop' in move, took: !!after.took, castled: !('drop' in move) && kindOf(before.squares[move.from]) === 'k' && Math.abs(move.from - move.to) === 2, check: inCheck(after.pos) });
    closePromo(); sel = null; pre = null; notes = [];
    show(main(), after.pos.squares.join(''), dragged ? move.to : -1);
    text(live, `You played ${'drop' in move ? `${NAMES[move.drop]} at` : `${square(move.from)} to`} ${square(move.to)}`);
    refresh();
  }
  /** Plays, or lines up, the chosen piece's move. Says whether it could. */
  function go(s: Sel, to: number, dragged = false): boolean {
    if (!targets(s).includes(to)) return false;
    to = landing(s, to);
    const hold = waiting();
    if (!myTurn() || hold) { pre = { sel: s, to, hold }; select(null); sound(S.tick); return true; }
    const able = moves().filter(x => matches(x, s, to));
    if (able.length > 1) { promo = { sel: s, to, i: 0 }; drawPromo(); mark(); return true; }
    commit(able[0], dragged);
    return true;
  }
  /** A click, tap or press on a square. */
  function press(sq: number) {
    const u = main();
    if (!u || !active()) return;
    if (promo) { closePromo(); select(null); return; }
    const ch = u.shown[sq], mine = ch !== '.' && sideOf(ch) === mySide();
    if (sel && 'from' in sel && sel.from === sq) return select(null);
    if (sel && go(sel, sq)) return;
    if (pre && !mine) { pre = null; mark(); }
    if (mine) { if (!myTurn()) pre = null; select({ from: sq }); } else { if (sel && myTurn()) sound(S.refuse); select(null); }
  }
  function pick(k: G.PieceKind) {
    if (!active() || !duo || (pocketOf(seat())[pocketIndex(k)] <= 0 && !waiting())) return false;
    closePromo();
    if (!myTurn() || waiting()) pre = null;
    select(sel && 'drop' in sel && sel.drop === k ? null : { drop: k });
    return true;
  }
  function closePromo() { promo = null; picker.hidden = true; mark(); }
  function choose(i: number) {
    const p = promo;
    if (!p) return;
    const move = moves().find(x => matches(x, p.sel, p.to) && 'promo' in x && x.promo === PROMO[i]);
    if (myTurn() && move) commit(move); else cancel();
  }
  function drawPromo() {
    const u = main(), p = promo;
    if (!u?.place || !p) return;
    // The queen goes on the square itself, the rest toward the middle of the board.
    const r = u.place.cv, s = r.w / 8, at = turned(p.to, u.flip), top = at < 32;
    box(picker, { x: r.x + (at & 7) * s, y: r.y + (top ? 0 : 4 * s), w: s, h: s * 4 }); picker.classList.toggle('up', !top);
    picker.replaceChildren(...PROMO.map((k, i) => {
      const b = button(i === p.i ? 'on' : '', () => choose(i), drawn('', pieceSvg(charOf(k, mySide()))));
      b.setAttribute('role', 'menuitem'); b.ariaLabel = `Promote to ${NAMES[k]}`;
      return b;
    }));
    picker.hidden = false;
  }
  /** Plays the move lined up, if it turned out to be legal. */
  function premove() {
    if (!pre || !myTurn()) return;
    const p = pre, able = moves().filter(x => matches(x, p.sel, p.to));
    if (!able.length && p.hold) return;
    pre = null; mark();
    if (able.length) commit(able.find(x => 'promo' in x && x.promo === 'q') ?? able[0]); else sound(S.refuse);
  }
  const call = (n: number) => { if (duo && inPlay()) send({ a: 'call', call: n }); if (talking) talk(false); };
  function talk(on: boolean) { talking = on; refresh(); if (on) { if (menu || usingPad()) (sheet.querySelector('.cc-shut') as HTMLElement | null)?.focus(); } else if (menu) more.focus(); }
  function resign() {
    if (!inPlay()) return;
    if (resignAt && now() - resignAt < 4) { resignAt = 0; send({ a: 'resign' }); } else resignAt = now();
    refresh();
  }

  // ---- mouse and touch ----
  const local = (e: PointerEvent) => ({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  function squareAt(u: Unit | undefined, x: number, y: number) {
    const r = u?.place?.cv;
    if (!r) return -1;
    const cx = Math.floor(((x - r.x) / r.w) * 8), cy = Math.floor(((y - r.y) / r.h) * 8);
    return cx < 0 || cy < 0 || cx > 7 || cy > 7 ? -1 : turned(cy * 8 + cx, u!.flip);
  }
  function lift(e: PointerEvent, ch: string, over: number, again: boolean, pocket: HTMLElement | null = null) {
    const p = local(e);
    drag = { id: e.pointerId, ch, ...p, sx: p.x, sy: p.y, over, moved: false, touch: e.pointerType === 'touch', again, pocket };
  }
  function boardDown(u: Unit, e: PointerEvent) {
    if (talking) talk(false);
    rect = root.getBoundingClientRect();
    const p = local(e), sq = squareAt(u, p.x, p.y);
    if (sq < 0) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (!active() || u !== main()) return;
    cursor = -1;
    if (e.button === 2) { if (pre || sel || drag) cancel(); else draft = { from: sq, to: sq }; mark(); return; }
    if (e.button !== 0 || drag) return;
    e.preventDefault();
    notes = [];
    const ch = u.shown[sq], again = !!sel && 'from' in sel && sel.from === sq;
    if (again && !promo) { lift(e, ch, sq, true); return; }
    press(sq);
    if (sel && 'from' in sel && sel.from === sq && !promo) lift(e, ch, sq, false);
  }
  addEventListener('pointermove', e => {
    const p = local(e);
    if (draft) { const sq = squareAt(main(), p.x, p.y); if (sq >= 0 && sq !== draft.to) { draft.to = sq; mark(); } }
    if (!drag || drag.id !== e.pointerId) return;
    drag.x = p.x; drag.y = p.y;
    if (Math.hypot(p.x - drag.sx, p.y - drag.sy) > (drag.touch ? 9 : 4)) drag.moved = true;
    const sq = squareAt(main(), p.x, p.y);
    if (sq !== drag.over) drag.over = sq;
    mark();
  }, { signal });
  addEventListener('pointerup', e => {
    if (draft && e.button === 2) {
      const d = draft, i = notes.findIndex(n => n.from === d.from && n.to === d.to);
      if (i >= 0) notes.splice(i, 1); else notes.push(d);
      draft = null; mark();
    }
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag, s = sel;
    drag = null; mark();
    const p = local(e), sq = squareAt(main(), p.x, p.y);
    if (!d.moved || (d.pocket && d.touch && Math.hypot(p.x - d.sx, p.y - d.sy) <= SLOPPY)) { if (d.again) select(null); return; }
    if (!s) return;
    if (sq < 0) { const r = d.pocket?.getBoundingClientRect(); if (!r || e.clientX < r.left - 12 || e.clientX > r.right + 12 || e.clientY < r.top - 12 || e.clientY > r.bottom + 12) select(null); return; }
    if ('from' in s && sq === s.from) return;
    if (!go(s, sq, true)) { if (myTurn()) sound(S.refuse); select(null); }
  }, { signal });
  addEventListener('pointercancel', e => { if (drag?.id === e.pointerId) { drag = null; mark(); } }, { signal });
  addEventListener('blur', () => { drag = null; draft = null; mark(); }, { signal });
  function pocketDown(st: Strip, k: G.PieceKind, e: PointerEvent | null) {
    if (st.seat !== seat()) return;
    rect = root.getBoundingClientRect();
    const was = sel && 'drop' in sel && sel.drop === k;
    if (!e) { pick(k); return; }
    if (!was && !pick(k)) return;
    cursor = -1;
    lift(e, charOf(k, mySide()), -1, !!was, st.pocket);
    refresh();
  }

  // ---- keyboard ----
  const KEYS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  function step(dx: number, dy: number) {
    if (promo) { promo.i = (promo.i + (picker.classList.contains('up') ? -dy : dy) + dx + 4) % 4; drawPromo(); return; }
    const u = main();
    if (!u) return;
    const at = turned(cursor < 0 ? (u.flip ? 11 : 52) : cursor, u.flip), x = Math.max(0, Math.min(7, (at & 7) + (cursor < 0 ? 0 : dx))), y = Math.max(0, Math.min(7, (at >> 3) + (cursor < 0 ? 0 : dy)));
    cursor = turned(y * 8 + x, u.flip); mark();
    const ch = u.shown[cursor];
    text(live, `${square(cursor)}${ch === '.' ? '' : ` ${sideOf(ch) ? 'black' : 'white'} ${NAMES[kindOf(ch)]}`}`);
  }
  const act = () => { if (promo) choose(promo.i); else if (cursor >= 0) press(cursor); else step(0, 0); refresh(); };
  addEventListener('keydown', e => {
    if (ctx.spectating || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('input,select,dialog')) || !m) return;
    if (e.code === 'Escape') { if (look !== 'mine' && seat() >= 0) look = 'mine'; talking = false; cancel(); refresh(); return; }
    if (!active()) return;
    const d = KEYS[e.code], onButton = e.target instanceof Element && e.target.closest('button');
    if (d) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); step(...d); return; }
    if (e.repeat) return;
    if ((e.code === 'Enter' || e.code === 'Space') && !onButton) { e.preventDefault(); act(); return; }
    const n = /^Digit([1-5])$/.exec(e.code);
    if (n) { const i = Number(n[1]) - 1; if (e.shiftKey) call(i); else if (pick(G.POCKET[i])) { if (cursor < 0) step(0, 0); } refresh(); return; }
    const c = 'ZXCVB'.indexOf(e.code.replace('Key', ''));
    if (/^Key[ZXCVB]$/.test(e.code)) call(5 + c);
  }, { signal });

  // ---- controller ----
  let dir = '', dirAt = 0, menu = false;
  function pad(t: number) {
    const p = read();
    if (!p || !m || ctx.spectating) return;
    const { dx, dy } = steps(p), want = dx || dy ? `${dx},${dy}` : '', fresh = !!want && (want !== dir || t >= dirAt);
    if (fresh) dirAt = t + (want === dir ? 0.12 : 0.32);
    dir = want;
    const leave = () => { menu = talking = false; panel.classList.remove('menu'); resignAt = 0; (document.activeElement as HTMLElement | null)?.blur(); refresh(); };
    if (m.phase === 'count' && seat() >= 0) return;
    if (!active()) {
      menu = false; panel.classList.remove('menu');
      if (p.hit('B') && seat() >= 0 && look !== 'mine') { look = 'mine'; leave(); return; }
      focus(fresh ? dx : 0, fresh ? dy : 0, p.hit('A'));
      return;
    }
    if (p.hit('Y')) {
      if (menu) return leave();
      // Nothing that does anything is chosen until they choose it.
      menu = true; panel.classList.add('menu'); (document.activeElement as HTMLElement | null)?.blur();
      if (more.getClientRects().length) more.focus();
      refresh(); return;
    }
    if (menu) {
      if (p.hit('B')) { leave(); return; }
      // Arming Resign, opening the calls or going to look elsewhere isn't done yet.
      if (focus(fresh ? dx : 0, fresh ? dy : 0, p.hit('A') && root.contains(document.activeElement)) && active() && !resignAt && !talking) leave();
      return;
    }
    if (fresh) step(dx, dy);
    if (p.hit('A')) act();
    if (p.hit('B')) { cancel(); refresh(); }
    const by = +p.hit('RB') - +p.hit('LB');
    if (by && duo) {
      const any = waiting(), held = pocketOf(seat()).flatMap((n, i) => (n > 0 || any ? [G.POCKET[i] as G.PieceKind] : [])), i = sel && 'drop' in sel ? held.indexOf(sel.drop) : by > 0 ? -1 : 0;
      if (held.length) { const k = held[(i + by + held.length) % held.length]; if (!(sel && 'drop' in sel && sel.drop === k)) pick(k); if (cursor < 0) step(0, 0); }
    }
  }
  /** Moves around the buttons, the way the lobby does. Says whether it pressed one. */
  function focus(dx: number, dy: number, press: boolean): boolean {
    const spots = [...(talking ? sheet : root).querySelectorAll<HTMLButtonElement>('button')].filter(b => !b.disabled && b.getClientRects().length && !b.classList.contains('cc-slot'));
    const at = spots.find(b => b === document.activeElement);
    if (!at) { if (dx || dy || press) (spots.find(b => b.classList.contains('go')) ?? spots[0])?.focus(); return false; }
    if (press) { at.click(); return true; }
    if (!dx && !dy) return false;
    const mid = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, from = mid(at);
    let best: HTMLElement | null = null, far = Infinity;
    for (const e of spots) {
      const to = mid(e), x = to.x - from.x, y = to.y - from.y, [ahead, aside] = dy ? [y * dy, Math.abs(x)] : [x * dx, Math.abs(y)];
      if (e !== at && ahead > 4 && ahead + aside * 2 < far) { best = e; far = ahead + aside * 2; }
    }
    best?.focus();
    return false;
  }

  // ---- boards ----
  function unit(b: number): Unit {
    const cv = document.createElement('canvas');
    cv.className = 'cc-board'; cv.setAttribute('role', 'img');
    const u: Unit = { board: b, cv, g: cv.getContext('2d')!, top: strip((k, e) => pocketDown(u.top, k, e)), bot: strip((k, e) => pocketDown(u.bot, k, e)), result: el('div', 'cc-result'), ended: -9, place: null, flip: false, shown: '', slides: [], ghosts: [], dirty: true, size: 0, hist: new Map() };
    cv.addEventListener('pointerdown', e => boardDown(u, e));
    cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    for (const st of [u.top, u.bot]) st.take.onclick = () => { st.take.blur(); send({ a: 'sit', seat: st.seat }); look = 'mine'; };
    play.prepend(cv, u.top.root, u.bot.root, u.result);
    return u;
  }
  /** Changes what a board shows, sliding whatever moved. `put` is where a dragged piece was just let go. */
  function show(u: Unit, next: string, put = -1) {
    const was = u.shown, t = now();
    if (was === next) return;
    u.shown = next; u.dirty = true;
    if (!was) return;
    const gone: number[] = [], came: number[] = [];
    for (let i = 0; i < 64; i++) if (was[i] !== next[i]) { if (was[i] !== '.') gone.push(i); if (next[i] !== '.') came.push(i); }
    u.slides = u.slides.filter(s => next[s.sq] === s.ch);
    if (came.length > 8) return; // too much to follow
    for (const sq of came) {
      if (sq === put) continue;
      const ch = next[sq], near = (a: number) => Math.hypot((a & 7) - (sq & 7), (a >> 3) - (sq >> 3));
      const same = gone.filter(i => was[i] === ch && next[i] !== ch).sort((a, b) => near(a) - near(b))[0] ?? gone.find(i => kindOf(was[i]) === 'p' && sideOf(was[i]) === sideOf(ch) && (sq < 8 || sq > 55) && i !== sq && near(i) < 2);
      u.slides.push(same === undefined ? { sq, ch, x: sq & 7, y: sq >> 3, at: t, pop: true } : { sq, ch, x: same & 7, y: same >> 3, at: t, pop: false });
    }
    for (const sq of gone) if (next[sq] !== '.' ? sideOf(next[sq]) !== sideOf(was[sq]) : !came.some(c => next[c] === was[sq]) && came.length && sideOf(was[sq]) !== sideOf(next[came[0]])) u.ghosts.push({ sq, ch: was[sq], at: t });
  }
  function heard(u: Unit | undefined, x: { drop: boolean; took: boolean; castled: boolean; check: boolean }) {
    if (!u?.place) return;
    const near = u.place.main || (seat() < 0 || !inPlay()), pan = rect.width ? ((u.place.cv.x + u.place.cv.w / 2) / rect.width) * 1.2 - 0.6 : 0;
    if (!near) { sound(x.took ? S.capture : S.far, pan); return; }
    sound(x.drop ? S.drop : x.took ? S.capture : x.castled ? S.castle : S.move, pan);
    if (x.check) sound(S.check, pan);
  }
  function paint(u: Unit, t: number) {
    const r = u.place?.cv;
    if (!r || !m) return;
    const px = Math.round(r.w * (devicePixelRatio || 1)), { g } = u, b = m.boards[u.board];
    u.slides = u.slides.filter(s => t - s.at < SLIDE * 1.4); u.ghosts = u.ghosts.filter(s => t - s.at < 0.18);
    const moving = u.slides.length + u.ghosts.length > 0;
    if (!u.dirty && !moving && u.size === px) return;
    u.dirty = moving;
    if (u.size !== px) { u.cv.width = u.cv.height = px; u.size = px; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    const s = px / 8, f = u.flip, mine = u === main() && active(), later = !myTurn() || waiting();
    paintBoard(g, 0, 0, s, f, s > 22 * (devicePixelRatio || 1));
    const last = pending?.board === u.board ? { from: 'drop' in pending.move ? -1 : pending.move.from, to: pending.move.to } : b.last;
    for (const sq of [last.from, last.to]) if (sq >= 0) tint(g, 0, 0, s, sq, f, '#f5c93aa8');
    const pos = position(u.board);
    for (const side of [0, 1] as const) if (inCheck(pos, side)) { const k = u.shown.indexOf(side ? 'k' : 'K'); if (k >= 0) paintCheck(g, 0, 0, s, k, f); }
    if (mine && pre) {
      for (const sq of ['from' in pre.sel ? pre.sel.from : -1, pre.to]) if (sq >= 0) {
        tint(g, 0, 0, s, sq, f, '#3d7fd6b0');
        const at = turned(sq, f); g.strokeStyle = '#0c3c78'; g.lineWidth = s * 0.06; g.setLineDash([s * 0.14, s * 0.1]); g.strokeRect((at & 7) * s + s * 0.05, (at >> 3) * s + s * 0.05, s * 0.9, s * 0.9); g.setLineDash([]);
      }
    }
    const held = mine && sel && 'from' in sel ? sel.from : -1;
    if (held >= 0) tint(g, 0, 0, s, held, f, '#f0a52dcc');
    if (mine && sel && drag?.moved && drag.over >= 0 && targets(sel).includes(drag.over)) tint(g, 0, 0, s, drag.over, f, later ? '#3d7fd680' : '#f0a52d99');
    const center = (sq: number) => { const at = turned(sq, f); return [((at & 7) + 0.5) * s, ((at >> 3) + 0.5) * s] as const; };
    for (const q of u.ghosts) { const [x, y] = center(q.sq); g.globalAlpha = Math.max(0, 1 - (t - q.at) / 0.18); paintPiece(g, q.ch, x, y, s); g.globalAlpha = 1; }
    for (let sq = 0; sq < 64; sq++) {
      if (u.shown[sq] === '.' || u.slides.some(q => q.sq === sq)) continue;
      const [x, y] = center(sq);
      g.globalAlpha = mine && drag?.moved && held === sq ? 0.25 : 1;
      paintPiece(g, u.shown[sq], x, y, s);
      g.globalAlpha = 1;
    }
    // A drop that is only lined up shows faintly where it will land.
    if (mine && pre && 'drop' in pre.sel) { const [x, y] = center(pre.to); g.globalAlpha = 0.6; paintPiece(g, charOf(pre.sel.drop, mySide()), x, y, s); g.globalAlpha = 1; }
    for (const q of u.slides) {
      const v = Math.min(1, (t - q.at) / (SLIDE || 0.001)), e = 1 - (1 - v) ** 3, [x, y] = center(q.sq);
      if (q.pop) { g.globalAlpha = 0.4 + 0.6 * e; paintPiece(g, q.ch, x, y - (1 - e) * s * 0.25, s * (1.35 - 0.35 * e)); g.globalAlpha = 1; continue; }
      const [ax, ay] = center(q.y * 8 + q.x);
      paintPiece(g, q.ch, ax + (x - ax) * e, ay + (y - ay) * e, s);
    }
    if (mine && sel) for (const to of new Set(targets(sel))) paintTarget(g, 0, 0, s, to, f, u.shown[to] !== '.', later ? '#1d4f94c0' : '#183527c8');
    if (u === main()) for (const n of draft ? [...notes, draft] : notes) paintArrow(g, 0, 0, s, n.from, n.to, f, '#d9582bd0');
    if (mine && cursor >= 0) {
      const at = turned(cursor, f);
      for (const [c, w] of [[INK, 0.13], [sel ? LAMP : '#fff', 0.07]] as const) { g.strokeStyle = c; g.lineWidth = s * w; g.strokeRect((at & 7) * s + s * 0.07, (at >> 3) * s + s * 0.07, s * 0.86, s * 0.86); }
    }
  }
  /** Whatever is between boards: the piece in hand, and pieces on their way to a partner. */
  let airborne = false;
  function paintAir(t: number) {
    flies = flies.filter(f => t - f.at < FLY);
    const lifted = drag?.moved;
    if (!lifted && !flies.length && !airborne) return;
    airborne = !!lifted || flies.length > 0;
    const d = devicePixelRatio || 1, w = Math.round(rect.width * d), h = Math.round(rect.height * d);
    if (air.width !== w || air.height !== h) { air.width = w; air.height = h; }
    ag.setTransform(d, 0, 0, d, 0, 0); ag.clearRect(0, 0, w, h);
    const u = main();
    for (const f of flies) {
      const st = units.flatMap(x => [x.top, x.bot]).find(x => x.seat === f.seat), r = st?.slots[f.kind].getBoundingClientRect();
      if (!r?.width) continue;
      const v = (t - f.at) / FLY, e = v < 0.5 ? 2 * v * v : 1 - (2 - 2 * v) ** 2 / 2, x = r.left - rect.left + r.width / 2, y = r.top - rect.top + r.height / 2;
      paintPiece(ag, f.ch, f.from.x + (x - f.from.x) * e, f.from.y + (y - f.from.y) * e - Math.sin(v * Math.PI) * 40, f.size * (1 + Math.sin(v * Math.PI) * 0.35) + (r.height - f.size) * e);
    }
    if (lifted && u?.place) {
      const s = u.place.cv.w / 8, big = drag!.touch ? 1.7 : 1.12;
      // Held above the finger, so it can be seen.
      paintPiece(ag, drag!.ch, drag!.x, drag!.y - (drag!.touch ? s * 0.75 : 0), s * big);
    }
  }

  // ---- the page ----
  /** The other player's pocket and name, which can wait while you do. Never the board, nor a clock. */
  function cover({ top: r, strip: kind }: Place): Rect {
    if (kind === 'col') return { x: r.x, y: r.y + 36, w: r.w, h: r.h - 36 };
    const left = main()!.top.clock.offsetLeft;
    return { x: r.x, y: r.y, w: Math.max(120, left - 6), h: r.h };
  }
  function arrange() {
    if (!m || m.phase === 'seat') return;
    rect = root.getBoundingClientRect();
    const mine = look === 'mine' && seat() >= 0, several = tables() > 1, n = typeof look === 'number' ? look : -1;
    const boards = m.boards.map((_, i) => i).filter(b => n < 0 || table(b) === n), controls = several || (seat() >= 0 && !mine);
    const key = [rect.width, rect.height, mine && seat(), boards, controls].join();
    if (key === layoutKey) return;
    layoutKey = key;
    layout = mine ? playing(rect.width, rect.height, myBoard(), duo ? G.partnerOf(seat()) >> 1 : -1) : watching(rect.width, rect.height, boards, duo, controls);
    play.dataset.kind = layout.kind; play.classList.toggle('duo', duo);
    for (const u of units) {
      u.place = layout.places.find(p => p.board === u.board) ?? null;
      for (const e of [u.cv, u.top.root, u.bot.root, u.result]) e.hidden = !u.place;
      if (!u.place) continue;
      const p = u.place, bottom: G.Side = mine && u.board === myBoard() ? mySide() : mine ? ((G.partnerOf(seat()) & 1) as G.Side) : duo ? ((u.board & 1) as G.Side) : 0;
      u.flip = bottom === 1; u.dirty = true;
      u.top.seat = u.board * 2 + (bottom ^ 1); u.bot.seat = u.board * 2 + bottom;
      box(u.cv, p.cv); box(u.top.root, p.top); box(u.bot.root, p.bot); box(u.result, p.cv);
      for (const [st, at] of [[u.top, 'top'], [u.bot, 'bot']] as const) st.root.className = `cc-strip ${p.strip} ${at}${p.main ? ' main' : ''}${p[at].w < 250 ? ' thin' : ''}${p[at].w < 200 ? ' tight' : ''}${p.strip === 'side' ? '' : layout!.kind === 'grid' && p[at].h > 66 ? ' huge' : p[at].h > 46 ? ' deep' : ''}`;
      u.cv.classList.toggle('main', p.main); u.result.classList.toggle('lo', p.cv.y + p.cv.h / 2 > rect.height / 2 + 8);
    }
    box(panel, layout.panel);
    panel.dataset.calls = layout.calls; box(sheet, layout.sheet); sheet.classList.toggle('deep', layout.sheet.h > layout.sheet.w); panel.classList.toggle('low', layout.panel.h < 190); panel.classList.toggle('thin', layout.panel.w < 300);
    talking &&= mine;
    const r = main()?.place?.cv;
    if (r) { box(over, r); box(notice, cover(main()!.place!)); }
    if (promo) drawPromo();
  }

  function drawStrip(u: Unit, st: Strip) {
    const n = st.seat, s = m!.seats[n], side = (n & 1) as G.Side, b = m!.boards[u.board], end = ended(u.board), p = person(s.id), mineToDrop = n === seat() && !!u.place?.main;
    const running = m!.phase === 'play' && !end && (pending?.board === u.board ? b.turn ^ 1 : b.turn) === side, low = timed && s.left < 20 && m!.phase === 'play' && !end;
    const c = st.root.classList;
    c.toggle('on', running); c.toggle('low', low && running); c.toggle('white', !side); c.toggle('you', n === seat()); c.toggle('pal', seat() >= 0 && duo && n === G.partnerOf(seat()));
    const stuck = running && n !== seat() && duo && b.check;
    st.when('who', [s.id, p?.name, p?.connected, side, s.draw, stuck, n === seat()], () => {
      st.badge.innerHTML = duo ? badgeSvg(G.teamOf(u.board, side)) : pieceSvg(side ? 'k' : 'K'); // our own art
      st.who.replaceChildren(...(p ? [dot(p.color)] : []), el('b', '', p ? (p.id === myId ? 'You' : p.name) : 'Robot'), el('small', s.draw || (p && !p.connected) || stuck ? '' : 'plain', s.draw ? 'Offers a draw' : p && !p.connected ? 'Away' : stuck ? 'In check' : side ? 'Black' : 'White'));
    });
    st.take.hidden = ctx.spectating || !!s.id || seat() >= 0 || !!end || !['play', 'count'].includes(m!.phase);
    st.take.ariaLabel = `Take the robot’s seat: ${duo ? `${TEAMS[G.teamOf(u.board, side)].name} team, ` : ''}${side ? 'Black' : 'White'}, ${boardName(u.board)}`;
    st.clock.hidden = !timed && !running;
    text(st.clock, timed ? clockText(s.left) : 'To move');
    st.clock.classList.toggle('text', !timed);
    st.pocket.hidden = !duo;
    const pocket = pocketOf(n);
    const hope = mineToDrop && waiting();
    if (duo) st.when('pocket', [pocket, side, mineToDrop && inPlay(), hope, mineToDrop && sel && 'drop' in sel && sel.drop], () => {
      c.toggle('many', pocket.filter(x => x > 0).length > 3);
      G.POCKET.forEach((k, i) => {
        const e = st.slots[i], has = pocket[i] > 0;
        if (e.dataset.side !== String(side)) { e.dataset.side = String(side); e.replaceChildren(drawn('', pieceSvg(charOf(k, side))), el('span', '')); }
        text(e.lastChild as HTMLElement, pocket[i] > 1 ? String(pocket[i]) : '');
        e.classList.toggle('has', has || hope); e.classList.toggle('live', mineToDrop && (has || hope)); e.classList.toggle('hope', hope && !has); e.classList.toggle('on', mineToDrop && !!sel && 'drop' in sel && sel.drop === k);
        e.disabled = !(has || hope) || !mineToDrop || !inPlay();
        e.tabIndex = mineToDrop ? 0 : -1;
        e.ariaLabel = `${pocket[i]} ${NAMES[k]}${pocket[i] === 1 ? '' : 's'} to drop`;
      });
    });
    st.taken.hidden = duo;
    if (!duo) {
      const sum = [...u.shown].reduce((a, ch) => (ch === '.' ? a : a + WORTH[kindOf(ch)] * (sideOf(ch) === side ? 1 : -1)), 0);
      st.when('taken', [b.taken[side], sum, side], () => {
        const pieces = G.POCKET.flatMap((k, i) => {
          if (!b.taken[side][i]) return [];
          const set = el('span', 'cc-set', ...Array.from({ length: b.taken[side][i] }, () => drawn('', pieceSvg(charOf(k, (side ^ 1) as G.Side)))));
          set.style.setProperty('--n', String(b.taken[side][i]));
          return [set];
        });
        st.taken.replaceChildren(...pieces, ...(sum > 0 ? [el('b', '', `+${sum}`)] : []));
        st.taken.ariaLabel = sum > 0 ? `Ahead by ${sum}` : ''; st.taken.setAttribute('role', 'img');
      });
    }
  }
  const ending = (t: number, short = false) => endText(m!.ends[t]!, t, duo, seat(), name, short);
  function drawPanel() {
    const v = m!, mine = look === 'mine' && seat() >= 0, live = inPlay();
    const turn = live && v.boards[myBoard()].turn === mySide();
    when('tabs', [tables(), look, seat(), v.ends.map(e => !!e), turn && !mine, rect.width < 560], () => {
      const tab = (label: string, to: typeof look, on: boolean, hot = false, aria = label) => {
        const key = String(to);
        let b = tabOf.get(key);
        if (!b) tabOf.set(key, b = button('', () => { look = to; cancel(); refresh(); }));
        text(b, label); b.className = (on ? 'on' : '') + (hot ? ' hot' : ''); b.ariaLabel = aria; b.setAttribute('aria-pressed', String(on));
        return b;
      };
      const list: HTMLElement[] = [], narrow = rect.width < 560;
      if (seat() >= 0) list.push(tab(turn && !mine ? 'Your move!' : 'Your game', 'mine', mine, turn && !mine));
      if (tables() > 1 && !mine) {
        list.push(tab('All', -1, look === -1 || look === 'mine'));
        for (let t = 0; t < tables(); t++) list.push(tab(`${narrow ? '' : 'Table '}${t + 1}${v.ends[t] ? ' ✓' : ''}`, t, look === t, false, `Table ${t + 1}${v.ends[t] ? ', finished' : ''}`));
      }
      const at = document.activeElement;
      if (list.length !== tabs.children.length || list.some((b, i) => tabs.children[i] !== b)) { tabs.replaceChildren(...list); if (at instanceof HTMLElement && list.includes(at)) at.focus(); }
      tabs.hidden = mine || !list.length;
    });
    calls.hidden = !duo || !mine || !live; sheet.hidden = calls.hidden || !talking;
    when('calls', [seat() & 1], () => {
      const list = () => G.CALLS.map((label, i) => {
        const b = button(i < 5 ? 'cc-ask' : 'cc-phrase', () => call(i), ...(i < 5 ? [drawn('', pieceSvg(charOf(G.POCKET[i], mySide())))] : [SHORT[i]]));
        b.title = `${label} (${CALL_KEYS[i]})`; b.ariaLabel = `Tell your partner: ${label}`;
        return b;
      });
      calls.replaceChildren(...list(), more);
      sheet.replaceChildren(el('b', '', 'Ask your partner for a'), ...list(), button('cc-shut', () => talk(false), 'Close'));
    });
    more.setAttribute('aria-expanded', String(talking));
    const armed = resignAt > 0 && now() - resignAt < 4, offered = live && !duo && v.seats[seat() ^ 1].draw, offering = live && !duo && v.seats[seat()].draw, declined = now() - declinedAt < 4;
    acts.hidden = !mine || (!live && tables() < 2);
    text(quit, armed ? 'Really resign?' : 'Resign'); quit.classList.toggle('hot', armed); quit.hidden = !live;
    text(draw, offered ? 'Accept draw' : offering ? 'Draw offered' : declined ? 'Draw declined' : 'Offer draw'); draw.classList.toggle('hot', offered); draw.hidden = duo || !live; draw.ariaDisabled = String(offering);
    text(others, tables() === 2 ? 'Other table' : 'Other tables'); others.hidden = tables() < 2;
    const u = mine ? main() : undefined;
    score.hidden = !u;
    if (u) when('score', [u.board, u.hist.size, v.boards[u.board].ply], () => {
      const last = v.boards[u.board].ply, rows: HTMLElement[] = [];
      for (let p = Math.max(1, last - 79 - ((last - 79) & 1 ? 0 : 1)); p <= last; p += 2) {
        if (!u.hist.has(p) && !u.hist.has(p + 1)) continue;
        rows.push(el('li', '', el('span', '', `${(p + 1) / 2}.`), ...[p, p + 1].map(q => el('b', q === last ? 'last' : '', u.hist.get(q) ?? (q <= last ? '…' : '')))));
      }
      score.replaceChildren(el('div', 'cc-sheet', el('header', '', el('span', ''), el('span', '', 'White'), el('span', '', 'Black')), el('ol', '', ...rows)));
      score.scrollTop = score.scrollHeight;
    });
  }
  function drawOver() {
    const v = m!, mine = seat() >= 0 ? table(myBoard()) : -1, e = mine >= 0 ? v.ends[mine] : null;
    over.hidden = !e || look !== 'mine' || hidOver || now() - main()!.ended < REVEAL || v.phase === 'seat' || document.body.dataset.phase === 'ended';
    if (!over.hidden) when('over', [ending(mine), v.ends.map(x => !!x)], () => {
      const [head, why] = ending(mine), won = fate(e!, seat(), duo) === 'won', others = v.ends.some(x => !x);
      over.className = 'cc-over' + (won ? ' won' : '');
      over.replaceChildren(el('div', '', ...(duo && e!.winner >= 0 ? [drawn('', badgeSvg(e!.winner))] : []), el('h2', '', head), el('p', '', why), el('div', '',
        ...(others ? [button('go', () => { look = v.ends.length === 2 ? v.ends.findIndex(x => !x) : -1; refresh(); }, 'Watch the others')] : []), button('', () => { hidOver = true; refresh(); }, 'See the board'))));
    });
    for (const u of units) {
      const end = v.phase === 'seat' ? null : ended(u.board), hide = !end || !u.place || now() - u.ended < REVEAL || (u.place.main && !hidOver && look === 'mine') || (duo && end.board !== u.board && (seat() < 0 ? false : !u.place.main && !hidOver));
      u.result.hidden = hide;
      if (!hide) { const [a, b] = ending(table(u.board), true), k = a + b; if (u.result.dataset.k !== k) { u.result.dataset.k = k; u.result.replaceChildren(el('span', '', el('b', '', a), el('small', '', duo && end!.board !== u.board && end!.winner >= 0 ? `${b} next door` : b))); } }
    }
  }
  function drawCalls() {
    const t = now();
    for (const b of [...bubbles.children] as HTMLElement[]) if (t > Number(b.dataset.until)) b.remove();
    if (!own) return;
    const top = own.calls.reduce((a, c) => Math.max(a, c.n), -1);
    if (callSeen < 0) { callSeen = Math.max(0, top); return; }
    for (const c of own.calls) {
      if (c.n <= callSeen) continue;
      const mine = c.seat === seat(), label = G.CALLS[c.call];
      if (!mine) { sound(S.call); text(live, `${name(c.seat)}: ${label}`); }
      ctx.feed(`${name(c.seat)}: ${label}`);
      const st = units.flatMap(u => (u.place ? [u.top, u.bot] : [])).find(s => s.seat === c.seat);
      if (!st) continue;
      bubbles.querySelector(`[data-seat="${c.seat}"]`)?.remove();
      const r = { x: parseFloat(st.root.style.left), y: parseFloat(st.root.style.top), w: parseFloat(st.root.style.width), h: parseFloat(st.root.style.height) }, cv = units.find(u => u.top === st || u.bot === st)!.place!.cv;
      const b = el('div', 'cc-bubble' + (mine ? ' mine' : cv.w < 220 ? ' small' : ''), ...(c.call < 5 ? [drawn('', pieceSvg(charOf(G.POCKET[c.call], (c.seat & 1) as G.Side)))] : []), mine ? SHORT[c.call] || 'Need' : label);
      if (mine && c.call < 5) b.prepend(b.lastChild!);
      b.dataset.seat = String(c.seat); b.dataset.until = String(t + G.CALL);
      // Yours goes over your own name, your partner's over the edge of their board.
      if (mine) { b.style.left = `${r.x + 3}px`; b.style.top = `${r.y + 2}px`; b.style.height = `${Math.min(r.h - 4, 40)}px`; } else { b.style.left = `${cv.x + cv.w / 2}px`; b.style.maxWidth = `${cv.w}px`; if (layout!.kind === 'squat' && rect.height - r.y - r.h > 36) b.style.top = `${r.y + r.h + 4}px`; else if (r.y < cv.y) b.style.top = `${cv.y + 4}px`; else b.style.bottom = `${rect.height - cv.y - cv.h + 4}px`; }
      bubbles.append(b);
    }
    callSeen = Math.max(callSeen, top);
  }
  function hint() {
    if (ctx.spectating || !m) return '';
    if (m.phase === 'seat') return usingPad() ? 'Stick to move, A to sit or get ready' : '';
    if (m.phase === 'count') return duo ? 'Whichever board finishes first decides it for both partners.' : 'Good luck!';
    if (m.phase !== 'play') return '';
    if (seat() < 0) return m.seats.some((s, n) => !s.id && !ended(n >> 1)) ? 'You’re watching. Take a robot’s seat to join in.' : 'You’re watching.';
    const e = ended(myBoard());
    if (e) return '';
    const touch = usingTouch(), pad = usingPad();
    if (look !== 'mine') return touch ? 'Your game goes on while you look.' : `Your game goes on. ${pad ? 'B' : 'Esc'} brings you back to it.`;
    if (now() - lost.at < 3) return lost.text;
    if (waiting()) return pre ? 'It’s played if that piece arrives.' : sel ? 'Choose where it would block.' : duo && pad ? 'LB or RB lines up a block for when it arrives.' : 'Line up a block for when it arrives.';
    if (pre) return touch ? 'Move lined up. Tap an empty square to undo.' : pad ? 'Move lined up. B calls it off.' : 'Move lined up. Right-click or Esc calls it off.';
    if (promo) return 'Promote to what?';
    if (sel && 'drop' in sel) return `Drop your ${NAMES[sel.drop]} on a marked square.`;
    if (now() - declinedAt < 4) return 'Your draw offer was declined.';
    if (pad && menu) return 'Stick chooses a button, A presses it, B goes back to the board.';
    if (pad) return `A moves, B cancels${duo ? ', LB and RB pick a piece to drop' : ''}, Y reaches the buttons.`;
    if (touch) return duo && pocketOf(seat()).some(n => n > 0) ? 'Drag or tap a piece from your pocket to drop.' : 'Drag pieces, or tap where from and where to.';
    return myTurn() ? (duo ? 'Drag or click. Drop pieces from your pocket, or press 1 to 5.' : 'Drag or click to move.') : 'You can line up your next move now.';
  }
  /** Brings the page in line with `m` and whatever is picked up. */
  function refresh() {
    const v = m;
    if (!v) return;
    const seats = v.phase === 'seat';
    chairs.root.hidden = !seats; play.hidden = seats;
    root.dataset.phase = v.phase;
    if (seats) { chairs.draw(v, own); ctx.hint(hint()); ctx.banner(''); return; }
    while (units.length < v.boards.length) units.push(unit(units.length));
    units.forEach((u, i) => { if (i >= v.boards.length) for (const e of [u.cv, u.top.root, u.bot.root, u.result]) e.hidden = true; });
    if (typeof look === 'number' && look >= tables()) look = 'mine';
    arrange();
    for (const u of units) if (u.place && v.boards[u.board]) {
      drawStrip(u, u.top); drawStrip(u, u.bot);
      const b = v.boards[u.board], turn = v.phase === 'play' && !ended(u.board) && u.board === myBoard() && (pending ? false : b.turn === mySide());
      u.cv.classList.toggle('turn', turn); u.cv.classList.toggle('done', !!ended(u.board));
      const label = `${boardName(u.board)}, ${b.turn ? 'Black' : 'White'} to move${b.check ? ', in check' : ''}${b.last.san ? `, last move ${b.last.san}` : ''}`;
      if (u.cv.ariaLabel !== label) u.cv.ariaLabel = label;
    }
    drawPanel(); drawOver();
    const t = inPlay(), b = t ? v.boards[myBoard()] : null, turn = !!b && !pending && b.turn === mySide(), wait = waiting();
    notice.hidden = !wait || !!sel; if (wait) text(notice, 'Waiting for a piece to block');
    ctx.clock(v.phase === 'count' ? 'Get ready' : v.phase === 'over' ? '' : t ? (turn ? (b!.check ? 'You’re in check' : 'Your move') : 'Their move') : ctx.spectating ? '' : seat() < 0 ? 'Watching' : 'Finished');
    ctx.banner(v.phase === 'count' ? `${Math.max(1, Math.ceil(v.left))}` : '');
    when('marks', [v.seats.map(s => s.id), v.ends, ctx.players().map(p => p.id)], () => ctx.marks(new Map(v.seats.flatMap((s, n) => {
      if (!s.id) return [];
      const b = n >> 1, side = (n & 1) as G.Side, e = ended(b), note = e ? fate(e, n, duo) : `${duo ? `${TEAMS[G.teamOf(b, side)].name}, ` : tables() > 1 ? `table ${b + 1}, ` : ''}${side ? 'black' : 'white'}`;
      return [[s.id, { note, out: !!e && note === 'lost' }] as const];
    }))));
    when('hint', [hint()], () => ctx.hint(hint()));
  }

  // ---- from the server ----
  function view(next: G.View, mine: G.Own) {
    const was = m, t = now(), gap = Math.min(0.15, t - viewAt);
    m = next; own = mine; viewAt = t;
    if (seat() !== wasSeat) { if (wasSeat !== -2) { hidOver = false; cancel(); } if (seat() >= 0) look = 'mine'; wasSeat = seat(); pending = null; callSeen = -1; layoutKey = ''; lowAt = Infinity; }
    if (was && (was.boards.length !== next.boards.length || (was.phase === 'seat') !== (next.phase === 'seat'))) { layoutKey = ''; for (const u of units) { u.shown = ''; u.ended = -9; u.hist.clear(); } }
    // A move the server has seen, or never took.
    let refused = false;
    if (pending) {
      const b = next.boards[pending.board];
      if (!b || b.ply > pending.ply || ended(pending.board)) pending = null;
      else if (mine && mine.heard >= pending.n || (pending.waited += gap) > TOLD) { const sure = !!mine && mine.heard >= pending.n; pending = pre = null; refused = true; sound(S.refuse); lost = { at: t, text: sure ? 'That move wasn’t played.' : 'No word of that move. Try it again.' }; text(live, lost.text); }
    }
    if (was?.phase === 'count' && next.phase === 'play' && seat() >= 0) look = 'mine';
    if (was && (was.phase === 'seat') !== (next.phase === 'seat') || (was?.phase === 'count' && next.phase === 'play')) { menu = talking = false; panel.classList.remove('menu'); if (root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); }
    next.ends.forEach((e, i) => { if (e && was?.ends.length === next.ends.length && !was.ends[i]) for (const u of units) if (table(u.board) === i) u.ended = t; });
    refresh();
    if (next.phase === 'seat') { if (was) seatSounds(was, next); return; }
    next.boards.forEach((b, i) => {
      const u = units[i], before = was?.boards[i];
      b.log.forEach((s, k) => u.hist.set(b.ply - b.log.length + 1 + k, s));
      const fresh = !!was && was.phase !== 'seat' && !!before && b.ply > before.ply, byMe = fresh && i === myBoard() && (b.turn ^ 1) === mySide();
      const was64 = u.shown, put = drag && i === myBoard() && sel && 'from' in sel ? sel.from : -1;
      show(u, position(i).squares.join(''), refused ? -1 : put >= 0 && was64 && was64[put] === b.squares[put] ? put : -1);
      if (fresh) {
        u.dirty = true;
        const took = b.last.took !== null, san = b.last.san;
        if (!byMe || refused) heard(u, { drop: b.last.from < 0, took, castled: san.startsWith('O-O'), check: b.check });
        if (i === myBoard() && !byMe) { text(live, `${name(i * 2 + (b.turn ^ 1))} played ${san}`); if (sel && 'from' in sel && (b.squares[sel.from] === '.' || sideOf(b.squares[sel.from]) !== mySide())) { drag = null; pre = null; closePromo(); select(null); } }
        if (took && duo) handed(i, (b.turn ^ 1) as G.Side, b.last.took!, b.last.to, t);
      }
    });
    if (was) happened(was, next);
    drawCalls();
    if (pending === null && inPlay()) { if (sel && 'drop' in sel && pocketOf(seat())[pocketIndex(sel.drop)] <= 0 && !waiting()) select(null); if (promo && !myTurn()) closePromo(); premove(); }
    if (!inPlay() && (sel || pre || promo)) cancel();
    refresh();
  }
  /** A captured piece goes over to the captor's partner. */
  function handed(b: number, captor: G.Side, kind: G.PieceKind, sq: number, t: number) {
    const to = G.partnerOf(b * 2 + captor), u = units[b], p = u.place;
    const mine = to === seat(), shownTo = units[to >> 1]?.place;
    if (p && shownTo) {
      const s = p.cv.w / 8, at = turned(sq, u.flip);
      flies.push({ ch: charOf(kind, (to & 1) as G.Side), from: { x: p.cv.x + ((at & 7) + 0.5) * s, y: p.cv.y + ((at >> 3) + 0.5) * s }, seat: to, kind: pocketIndex(kind), at: t, size: s });
    }
    if (mine && inPlay()) { sound(S.arrive); ctx.feed(`${name(b * 2 + captor)} sent you a ${NAMES[kind]}`); }
  }
  function seatSounds(a: G.View, b: G.View) {
    if (b.seats.some((s, i) => s.ready && !a.seats[i]?.ready)) sound(S.ready);
    else if (b.seats.some((s, i) => s.id && s.id !== a.seats[i]?.id)) sound(S.move);
    if (b.left <= 5 && Math.ceil(b.left) < Math.ceil(a.left)) sound(S.tick);
  }
  function happened(a: G.View, b: G.View) {
    if (b.phase === 'count' && Math.ceil(b.left) < Math.ceil(a.left)) sound(S.tick);
    if (a.phase === 'count' && b.phase === 'play') sound(S.call);
    b.ends.forEach((e, t) => {
      if (!e || a.ends[t] || a.ends.length !== b.ends.length) return;
      const [head, why] = ending(t), mine = seat() >= 0 && table(myBoard()) === t;
      ctx.feed(`${b.ends.length > 1 ? `Table ${t + 1}: ` : ''}${head}. ${why}.`);
      text(live, `${head}. ${why}.`);
      if (mine || seat() < 0) sound(mine && fate(e, seat(), duo) !== 'won' ? S.lose : S.win);
      for (const u of units) if (table(u.board) === t) u.dirty = true;
    });
    b.seats.forEach((s, n) => {
      const before = a.seats[n];
      if (a.phase !== 'seat' && before && s.id && s.id !== before.id) ctx.feed(`${name(n)} took a robot’s seat`);
      if (s.draw && !before?.draw && !duo) { ctx.feed(`${name(n)} offer${name(n) === 'You' ? '' : 's'} a draw`); if (n === (seat() ^ 1)) sound(S.call); }
      if (before?.draw && !s.draw && !duo && !b.ends[table(n >> 1)] && s.id === before.id) { ctx.feed(`${name(n ^ 1)} declined the draw`); if (n === seat()) { declinedAt = now(); sound(S.refuse); text(live, 'Draw declined'); } }
    });
    const s = b.seats[seat()];
    if (timed && s && inPlay()) {
      const left = s.left;
      if (left > 12) lowAt = Infinity;
      else if (left <= 10 && left > 0 && Math.ceil(left) < lowAt) { sound(lowAt === Infinity ? S.low : S.tick); lowAt = Math.ceil(left) > 5 ? 6 : Math.ceil(left); }
    }
  }
  new ResizeObserver(() => { layoutKey = ''; rect = root.getBoundingClientRect(); refresh(); }).observe(root);
  signal.addEventListener('abort', () => { m = null; });

  function frame(t: number) {
    if (!m) return;
    if (document.body.dataset.phase === 'match') pad(t);
    if (m.phase === 'seat') return;
    if (resignAt && t - resignAt > 4) { resignAt = 0; refresh(); }
    // Time to say how a table ended.
    const due = units.filter(u => u.ended > 0 && t - u.ended > REVEAL);
    if (due.length) { for (const u of due) u.ended = -9; refresh(); }
    for (const u of units) if (u.place && m.boards[u.board]) paint(u, t);
    paintAir(t);
  }
  return { view, frame };
}

export const chessClub: ClientGame = { info: G.INFO, art, tutorial, open };
