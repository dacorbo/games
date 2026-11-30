import type { ServerGame } from '../shared/server/match.ts';
import { boomParty } from './boom-party/match.ts';
import { divotDerby } from './divot-derby/match.ts';

export const games: ServerGame[] = [boomParty, divotDerby];
