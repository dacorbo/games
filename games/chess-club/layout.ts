// Where everything goes, for any size of screen. All in page pixels.

export type Rect = { x: number; y: number; w: number; h: number };
/** row: name, pocket, clock in a line. pair: two lines. col: stacked. side: stacked large, beside a board being watched. */
type Strip = 'row' | 'pair' | 'col' | 'side';
export type Place = { board: number; cv: Rect; top: Rect; bot: Rect; strip: Strip; main: boolean };
/** calls: which buttons for talking to your partner there's room for. The rest, or all of them, open over `sheet`. */
export type Layout = { places: Place[]; panel: Rect; kind: 'wide' | 'tall' | 'squat' | 'grid'; calls: 'all' | 'asks' | 'none'; sheet: Rect };

const R = (x: number, y: number, w: number, h: number): Rect => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(Math.max(0, h)) });
/** Whole pixels to a square, so the squares are all the same size. */
const eight = (n: number) => Math.max(64, Math.floor(n / 8) * 8);
const GAP = 12;
/** Any narrower than this, a name, a full pocket and a clock don't fit on one line. */
const NARROW = 400;

/** Your board large, with your partner's beside it if you have one. */
export function playing(W: number, H: number, main: number, partner: number): Layout {
  const duo = partner >= 0;
  const unit = (board: number, x: number, y: number, s: number, bar: number, strip: Strip, big: boolean): Place =>
    ({ board, cv: R(x, y + bar, s, s), top: R(x, y, s, bar - 4), bot: R(x, y + bar + s + 4, s, bar - 4), strip, main: big });
  if (H < 450 && W > H * 1.25) {
    // A partner's board has to be big enough to read, even if it takes some from yours.
    const col = duo ? Math.max(172, Math.min(208, W * 0.25)) : 210, bar = 48, s = eight(Math.min(H - 8, W - col - GAP * (duo ? 2 : 1) - (duo ? Math.min(160, W * 0.245) : 0)));
    const p = duo ? eight(Math.min(W - s - col - GAP * 2, H - 2 * bar)) : 0, all = s + col + GAP + (duo ? p + GAP : 0), x = (W - all) / 2, y = (H - s) / 2, cx = x + s + GAP, cap = Math.min(92, (s - 60) / 2);
    const places: Place[] = [{ board: main, cv: R(x, y, s, s), top: R(cx, y, col, cap), bot: R(cx, y + s - cap, col, cap), strip: 'col', main: true }];
    if (duo) places.push(unit(partner, cx + col + GAP, (H - p - 2 * bar) / 2, p, bar, 'pair', false));
    const room = s - cap * 2 - 16;
    return { places, panel: R(cx, y + cap + 8, col, room), kind: 'squat', calls: room > 124 ? 'asks' : 'none', sheet: R(cx + col + GAP, y, Math.max(p, W - cx - col - GAP), s) };
  }
  if (W < H * 1.05) {
    const big = W > 600, bar = big ? 56 : 44, small = big ? 46 : 40, s = eight(Math.min(W - 8, H - bar * 2 - 10 - (duo ? (big ? Math.max(218, H * 0.28) : 148) : 118))), x = (W - s) / 2, y = bar * 2 + s + 10, rest = H - y;
    // Names and pockets get the screen's whole width, even when the board can't.
    const sw = big ? s : W - 4, sx = (W - sw) / 2, own: Place = { board: main, cv: R(x, bar, s, s), top: R(sx, 0, sw, bar - 4), bot: R(sx, bar + s + 4, sw, bar - 4), strip: 'row', main: true };
    const places = [own], sheet = R(Math.max(0, (W - 460) / 2), y, Math.min(W, 460), Math.min(rest, 264));
    if (!duo) return { places, panel: R(Math.max(0, x), y, Math.min(W, Math.max(s, 340)), rest), kind: 'tall', calls: 'all', sheet };
    // With so little height, the partner's names go beside their board.
    const p = eight(Math.min(rest - 4, W * 0.54)), tallest = Math.min(rest - 2, Math.max(p + 4, 250)), left = (W - Math.min(W, p + GAP + 420)) / 2, cx = left + 4 + p + GAP, w = Math.min(W - cx - 4, 420), room = tallest - small * 2 - 12;
    places.push({ board: partner, cv: R(left + 4, y + (tallest - p) / 2, p, p), top: R(cx, y, w, small), bot: R(cx, y + tallest - small, w, small), strip: 'pair', main: false });
    return { places, panel: R(cx, y + small + 6, w, room), kind: 'tall', calls: room < 128 ? 'none' : w < 280 ? 'asks' : 'all', sheet };
  }
  const bar = H < 560 ? 48 : 60, s = eight(Math.min(H - bar * 2, W - GAP * 2 - (duo ? 280 : 240))), w = Math.min(W - s - GAP * 2 - 8, duo ? 480 : 340);
  const x = (W - s - GAP * 2 - w) / 2, y = (H - s - bar * 2) / 2, cx = x + s + GAP * 2;
  const places = [unit(main, x, y, s, bar, 'row', true)];
  if (!duo) return { places, panel: R(cx, y, w, s + bar * 2), kind: 'wide', calls: 'all', sheet: R(cx, y, w, s) };
  // A full pocket leaves a name no room beside it on a board this small, so it goes below, in taller strips.
  const room = s + bar * 2, fit = (small: number) => eight(Math.min(w, room - small * 2 - 232)), two = fit(42) < NARROW ? 'pair' : 'row', small = two === 'pair' ? 50 : 42, p = fit(small);
  places.push(unit(partner, cx + (w - p) / 2, y, p, small, two, false));
  return { places, panel: R(cx, y + p + small * 2 + 8, w, room - p - small * 2 - 8), kind: 'wide', calls: 'all', sheet: R(cx, y, w, s) };
}

/** Several boards, as large as they all fit. */
export function watching(W: number, H: number, boards: number[], pairs: boolean, controls: boolean): Layout {
  const foot = controls ? 50 : 0, n = boards.length;
  let best = { s: 0, cols: 1, bar: 46, side: 0, worth: 0 };
  for (let cols = 1; cols <= n; cols++) {
    if (pairs && n > 2 && cols % 2) continue;
    const rows = Math.ceil(n / cols), w = (W - GAP * (cols - 1) - 8) / cols, high = (H - foot - (rows - 1) * 8) / rows;
    for (const thin of n === 1 ? [90, 60, 48, 42] : [60, 48, 42]) {
      const s = eight(Math.min(w, high - thin * 2));
      if (thin > 42 && s < (n === 1 ? 360 : 440)) continue;
      // Any height left over makes names, pockets and clocks bigger, for reading from across a room.
      const bar = Math.floor(Math.max(thin, Math.min((high - s) / 2 - 6, s * 0.25, 150))), worth = s + bar * (n === 1 ? 2.5 : 1.2);
      if (worth > best.worth) best = { s, cols, bar, side: 0, worth };
    }
    // Or with the names beside the boards, when that's where the room is.
    const s = eight(Math.min(high - 6, w - 140)), side = Math.floor(Math.min(w - s - 10, s * 0.75)), worth = s + Math.min(side * 0.3, 60);
    if (side >= 120 && n > 1 && s >= 96 && s <= high && worth > best.worth) best = { s, cols, bar: 0, side, worth };
  }
  const { s, cols, bar, side } = best, rows = Math.ceil(n / cols), cell = Math.min((W - 8) / cols, s + (side ? side + 30 : pairs ? 40 : 60)), tall = s + bar * 2;
  const x0 = (W - cell * cols) / 2, rowGap = Math.min(24, (H - foot - tall * rows) / Math.max(1, rows)), y0 = Math.max(0, (H - foot - tall * rows - rowGap * (rows - 1)) / 2);
  const places = boards.map((board, i): Place => {
    const last = n - Math.floor(i / cols) * cols, inRow = Math.min(cols, last);
    const x = x0 + (cell * (cols - inRow)) / 2 + (i % cols) * cell + (cell - s - side) / 2, y = y0 + Math.floor(i / cols) * (tall + rowGap);
    if (side) return { board, cv: R(x, y, s, s), top: R(x + s + 8, y, side - 8, s / 2 - 4), bot: R(x + s + 8, y + s / 2 + 4, side - 8, s / 2 - 4), strip: 'side', main: false };
    return { board, cv: R(x, y + bar, s, s), top: R(x, y, s, bar - 4), bot: R(x, y + bar + s + 4, s, bar - 4), strip: s < NARROW || (bar > 70 && s < bar * 6) || (!pairs && (s < 640 || bar > 70)) ? 'pair' : 'row', main: false };
  });
  return { places, panel: R(0, H - foot + 6, W, Math.max(0, foot - 6)), kind: 'grid', calls: 'none', sheet: R(0, 0, 0, 0) };
}
