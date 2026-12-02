/** The order of the games on the shelf, by folder. A new one that isn't here comes last. */
export const SHELF = ['boom-party', 'paintball', 'night-shift', 'dead-weight', 'pecking-order', 'divot-derby', 'off-beat', 'repo-derby', 'short-circuit', 'hand-me-downs', 'chess-club', 'last-cage-up', 'hung-out-to-dry', 'jailbreak'];
/** Sorts what is found in game folders, by path. */
export const onShelf = <T>(found: Record<string, T>): T[] => {
  const place = (path: string) => SHELF.indexOf(path.split('/').at(-2)!) + 1 || Infinity;
  return Object.keys(found).sort((a, b) => place(a) - place(b) || (a < b ? -1 : 1)).map(k => found[k]);
};
