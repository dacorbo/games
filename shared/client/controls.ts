const BINDS: Record<string, string> = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'a' };

/** WASD or arrows plus Space. A tap shorter than one tick still counts. */
export function controls(signal: AbortSignal) {
  const keys = new Set<string>();
  let tapped = false;
  addEventListener('keydown', e => {
    const k = BINDS[e.code];
    // A focused button keeps its keys, such as Rematch once the match is over.
    if (!k || (e.target instanceof Element && e.target.closest('button,input,select'))) return;
    e.preventDefault();
    if (!e.repeat && k === 'a') tapped = true;
    keys.add(k);
  }, { signal });
  addEventListener('keyup', e => keys.delete(BINDS[e.code]), { signal });
  addEventListener('blur', () => keys.clear(), { signal });
  return () => {
    const a = keys.has('a') || tapped;
    tapped = false;
    return { dx: +keys.has('r') - +keys.has('l'), dy: +keys.has('d') - +keys.has('u'), a };
  };
}
