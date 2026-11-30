/** The order of the games on the shelf, by folder. A new one that isn't here comes last. */
export const SHELF = ['boom-party', 'divot-derby', 'sealed-bid', 'off-beat', 'switchboard', 'stool-pigeon', 'pecking-order', 'night-shift', 'dead-weight', 'repo-derby', 'short-circuit', 'hand-me-downs', 'chess-club', 'saturday-field', 'last-cage-up'];
/** Sorts what is found in game folders, by path. */
export const onShelf = <T>(found: Record<string, T>): T[] => {
  const place = (path: string) => SHELF.indexOf(path.split('/').at(-2)!) + 1 || Infinity;
  return Object.keys(found).sort((a, b) => place(a) - place(b) || (a < b ? -1 : 1)).map(k => found[k]);
};
