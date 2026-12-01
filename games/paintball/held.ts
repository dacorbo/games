// Which keys do what. Apart from input.ts, which needs a page.
export const MOVE: Record<string, string> = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'jump', ShiftLeft: 'crouch', ShiftRight: 'crouch', KeyC: 'crouch', KeyR: 'reload', KeyF: 'zoom', KeyQ: 'swap', KeyE: 'board', Digit1: 'slot1', Digit2: 'slot2', Digit3: 'slot3', Digit4: 'slot4', KeyT: 'light', KeyV: 'view', Tab: 'scores' };
/** What the keys held down amount to. Two keys may do the same thing. */
export const heldOf = (codes: Iterable<string>) => new Set([...codes].map(c => MOVE[c]));
