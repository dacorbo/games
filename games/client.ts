import type { ClientGame } from '../shared/client/game.ts';
import { boomParty } from './boom-party/client.ts';
import { divotDerby } from './divot-derby/client.ts';
import { sealedBid } from './sealed-bid/client.ts';
import { offBeat } from './off-beat/client.ts';
import { switchboard } from './switchboard/client.ts';
import { stoolPigeon } from './stool-pigeon/client.ts';
import { peckingOrder } from './pecking-order/client.ts';
import { nightShift } from './night-shift/client.ts';
import { deadWeight } from './dead-weight/client.ts';
import { repoDerby } from './repo-derby/client.ts';
import { shortCircuit } from './short-circuit/client.ts';
import { dustToDust } from './dust-to-dust/client.ts';
import { handMeDowns } from './hand-me-downs/client.ts';
import { chessClub } from './chess-club/client.ts';
import { saturdayField } from './saturday-field/client.ts';
import { lastCageUp } from './last-cage-up/client.ts';

/** In the order they appear on the game shelf. */
export const games: ClientGame[] = [boomParty, divotDerby, sealedBid, offBeat, switchboard, stoolPigeon, peckingOrder, nightShift, deadWeight, repoDerby, shortCircuit, dustToDust, handMeDowns, chessClub, saturdayField, lastCageUp];
