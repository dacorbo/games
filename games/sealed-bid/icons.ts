import type { Kind } from './rules.ts';

const svg = (body: string) => `<svg viewBox="0 0 40 40" aria-hidden="true" stroke="#2a1520" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" fill="none">${body}</svg>`;
/** One for each kind of item. */
export const ICONS: Record<Kind, string> = {
  cloth: svg('<path fill="#d8577f" d="M7 9c9-5 17 4 26-1v20c-9 5-17-4-26 1z"/><path stroke="#ffd2de" d="M12 15c5-1 10 3 16 2M12 21c5-1 10 3 16 2"/><path d="M7 34V5"/>'),
  metal: svg('<path fill="#e9b53c" d="M20 6c-8 0-9 8-9 14 0 5-4 5-4 9h26c0-4-4-4-4-9 0-6-1-14-9-14z"/><circle cx="20" cy="33" r="3.5" fill="#9c6b10"/><path stroke="#fff0b8" d="M16 13c-1 3-1 6-1 9"/>'),
  china: svg('<path fill="#8fc7e8" d="M9 17h20v8c0 6-4 9-10 9S9 31 9 25z"/><path d="M29 19c7-1 7 9-1 9"/><path fill="#8fc7e8" d="M8 17c2-6 20-6 22 0z"/><circle cx="19" cy="10" r="2.5" fill="#fff"/><path stroke="#fff" d="M13 24l4 3 5-4"/>'),
  junk: svg('<path fill="#9b8d7c" d="M12 5h10v16c4 2 12 2 12 8v4H12z"/><path d="M12 28h22M13 11h8M13 16h8"/>'),
  moths: svg('<path fill="#b9a3cf" d="M20 18C14 4 2 8 5 17c1 5 8 6 15 4 7 2 14 1 15-4 3-9-9-13-15 1z"/><path fill="#b9a3cf" d="M20 21c-6 0-10 5-7 10 3 3 6-2 7-6 1 4 4 9 7 6 3-5-1-10-7-10z"/><path d="M20 13v17M20 13l-3-6M20 13l3-6"/>'),
  brine: svg('<path fill="#5fae8c" d="M20 4c6 9 11 14 11 21a11 11 0 0 1-22 0c0-7 5-12 11-21z"/><path stroke="#d9f2e4" d="M15 25a5 5 0 0 0 5 5"/><path d="M21 14v5"/>'),
  goat: svg('<path fill="#f4ead6" d="M12 13h16l-2 14-6 9-6-9z"/><path fill="#c99a5c" d="M13 13C4 13 4 6 8 3c0 5 4 6 8 9zM27 13c9 0 9-7 5-10 0 5-4 6-8 9z"/><path d="M14 17l5 2M26 17l-5 2M18 29h4"/><circle cx="17" cy="21" r="1" fill="#2a1520"/><circle cx="23" cy="21" r="1" fill="#2a1520"/>'),
};
/** Commodore Pinch, hermit crab and auctioneer. */
export const PINCH = `<svg viewBox="0 0 120 120" aria-hidden="true" stroke="#2a1520" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" fill="none">
<path d="M34 98 22 112M50 104l-6 11M72 104l6 11M88 98l12 14"/><path fill="#c98a5a" d="M24 98c-8-36 14-58 44-54 30 4 38 34 28 54z"/><path d="M92 82c-12 2-20-4-18-12 2-9 14-9 14-2"/>
<path fill="#e8694a" d="M30 104c-6-20 4-36 22-36s28 16 22 36z"/><path d="M42 68V50M60 68V50"/><circle cx="42" cy="48" r="8" fill="#fff"/><circle cx="60" cy="48" r="8" fill="#fff"/><g fill="#2a1520" stroke="none"><circle cx="44" cy="49" r="3.5"/><circle cx="62" cy="49" r="3.5"/></g><path d="M44 86q8 6 16 0"/>
<path fill="#3a2350" d="M33 36h38v-5H33zM39 31V8h26v23z"/><path stroke="#e9b53c" d="M40 26h24"/>
<path fill="#e8694a" d="M24 88C8 88 4 74 8 66l8 7 4-10c8 6 10 16 4 25z"/><g class="sb-gavel"><path stroke-width="5" d="M82 92 102 58"/><path fill="#8a5a33" d="m88 44 26 15-7 12-26-15z"/></g><circle cx="82" cy="92" r="9" fill="#e8694a"/></svg>`;
