import type { ServerGame } from '../shared/server/match.ts';
import { boomParty } from './boom-party/match.ts';
import { divotDerby } from './divot-derby/match.ts';
import { sealedBid } from './sealed-bid/match.ts';
import { offBeat } from './off-beat/match.ts';
import { switchboard } from './switchboard/match.ts';
import { stoolPigeon } from './stool-pigeon/match.ts';
import { peckingOrder } from './pecking-order/match.ts';
import { nightShift } from './night-shift/match.ts';
import { deadWeight } from './dead-weight/match.ts';
import { repoDerby } from './repo-derby/match.ts';
import { shortCircuit } from './short-circuit/match.ts';
import { dustToDust } from './dust-to-dust/match.ts';
import { handMeDowns } from './hand-me-downs/match.ts';
import { chessClub } from './chess-club/match.ts';
import { saturdayField } from './saturday-field/match.ts';
import { lastCageUp } from './last-cage-up/match.ts';

export const games: ServerGame[] = [boomParty, divotDerby, sealedBid, offBeat, switchboard, stoolPigeon, peckingOrder, nightShift, deadWeight, repoDerby, shortCircuit, dustToDust, handMeDowns, chessClub, saturdayField, lastCageUp];
