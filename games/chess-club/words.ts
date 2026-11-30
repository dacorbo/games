// What's said about a finished table.
import { teamOf, partnerOf, tableOf, BUGHOUSE, CHESS, type End, type TableEnd } from './rules.ts';
import { TEAMS } from './board.ts';

const WHY: Record<End, string> = { mate: 'Checkmate', time: 'Won on time', resign: 'By resignation', stalemate: 'Stalemate', repeat: 'Same position three times', fifty: '50 moves without progress', material: 'Not enough pieces to mate', agreed: 'Draw agreed', gone: 'Everyone left' };
/** A team's people as far as they're known, starting with you. `name` gives each seat's. */
export function teamName(table: number, team: number, name: (seat: number) => string) {
  const n = [table * 4 + (team ? 1 : 0), table * 4 + (team ? 2 : 3)].map(name), people = n.filter(x => x && x !== 'Robot').sort((a, b) => +(b === 'You') - +(a === 'You'));
  return people.length ? [...people, ...(people.length < 2 ? ['a robot'] : [])].join(' and ') : `${TEAMS[team]?.name ?? 'No'} team`;
}
/** A headline and the reason for it, or for a sticker on the board. `seat` is the reader's, or -1. Nobody wins if `winner` is -1, whichever game it is. */
export function endText(e: TableEnd, table: number, duo: boolean, seat: number, name: (seat: number) => string, short = false): [string, string] {
  const why = e.why === 'time' && e.winner < 0 ? 'Out of time, but nothing left to mate with' : WHY[e.why];
  if (e.winner < 0) return e.why === 'gone' ? [short ? 'No winner' : 'Nobody wins', why] : [short ? 'Draw' : 'It’s a draw', why];
  const who = duo ? teamName(table, e.winner, name) : name(table * 2 + e.winner), board = seat >> 1, mine = seat >= 0 && tableOf(board, duo ? BUGHOUSE : CHESS) === table;
  if (short) return [duo ? `${TEAMS[e.winner].name} team wins` : who === 'You' ? 'You win' : `${e.winner ? 'Black' : 'White'} wins`, why];
  const pal = mine && duo ? name(partnerOf(seat)) : '', where = !duo ? '' : !mine ? ` on board ${(e.board & 1) + 1}` : e.board === board ? ' on your board' : ` on ${!pal || pal === 'Robot' ? 'your partner' : pal}’s board`;
  return [`${who} ${/ team$/.test(who) || (!duo && who !== 'You') ? 'wins' : 'win'}`, why + where];
}
/** How a seat's player did at a finished table. */
export const fate = (e: TableEnd, seat: number, duo: boolean) => (e.winner < 0 ? 'draw' : e.winner === (duo ? teamOf(seat >> 1, (seat & 1) as 0 | 1) : seat & 1) ? 'won' : 'lost');
