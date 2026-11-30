// Which keys do what. Apart from input.ts, which needs a page.
export const MOVE: Record<string, string> = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'jump', ShiftLeft: 'crouch', ShiftRight: 'crouch', KeyC: 'crouch', KeyR: 'reload', Tab: 'scores' };
/** What the keys held down amount to. Two keys may do the same thing. */
export const heldOf = (codes: Iterable<string>) => new Set([...codes].map(c => MOVE[c]));
