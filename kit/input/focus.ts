// Moving around buttons with a controller. The lobby does it this way too.

/** The ones that can be reached: shown, and not disabled. */
export const reachable = <T extends HTMLElement & { disabled: boolean }>(all: Iterable<T>) => [...all].filter(e => !e.disabled && e.getClientRects().length);

/** The nearest that way on the screen, or null. Dead ahead beats off to the side. */
export function nextSpot<T extends Element>(spots: readonly T[], at: Element, dx: number, dy: number): T | null {
  const mid = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const from = mid(at);
  let best: T | null = null, far = Infinity;
  for (const e of spots) {
    const to = mid(e), x = to.x - from.x, y = to.y - from.y, [ahead, aside] = dy ? [y * dy, Math.abs(x)] : [x * dx, Math.abs(y)];
    if (e !== at && ahead > 4 && ahead + aside * 2 < far) { best = e; far = ahead + aside * 2; }
  }
  return best;
}

const FIRST = 0.4;
/** Whether a direction takes a step now: when it is new, and then every so often while it is held. Ask once a tick or frame, even when nothing is. */
export function stepping(next = 0.14) {
  let was = '', again = 0;
  return (dx: number, dy: number, now: number) => {
    const want = dx || dy ? `${dx},${dy}` : '', step = !!want && (want !== was || now >= again);
    if (step) again = now + (want === was ? next : FIRST);
    was = want;
    return step;
  };
}
