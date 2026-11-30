import type { ServerGame } from '../shared/server/match.ts';

/** A line for each game. */
export const games: ServerGame[] = [
  (await import('./boom-party/match.ts')).boomParty,
  (await import('./divot-derby/match.ts')).divotDerby,
  (await import('./sealed-bid/match.ts')).sealedBid,
  (await import('./off-beat/match.ts')).offBeat,
  (await import('./switchboard/match.ts')).switchboard,
  (await import('./stool-pigeon/match.ts')).stoolPigeon,
  (await import('./pecking-order/match.ts')).peckingOrder,
  (await import('./night-shift/match.ts')).nightShift,
  (await import('./dead-weight/match.ts')).deadWeight,
  (await import('./repo-derby/match.ts')).repoDerby,
  (await import('./short-circuit/match.ts')).shortCircuit,
  (await import('./hand-me-downs/match.ts')).handMeDowns,
  (await import('./chess-club/match.ts')).chessClub,
  (await import('./saturday-field/match.ts')).saturdayField,
  (await import('./last-cage-up/match.ts')).lastCageUp,
];
