// The game's colours, for what isn't part of a map.
import { COLORS } from '../../shared/protocol.ts';
import { TEAM_COLORS, isTeams } from './rules.ts';

export const C = { ink: '#2d3142', cream: '#f4ecd6', yellow: '#ffcf3f', skin: '#eab98d', pants: '#3b465c', shoe: '#252c3b', lens: '#9fe6ff', navy: '#20283a' };
/** The colour of a Paint.c: a team's, or a room colour. */
export const paintColor = (mode: number, c: number) => (isTeams(mode) ? TEAM_COLORS[c] : COLORS[c]) ?? COLORS[0];
export const colorOf = (p: { team: number; color: number } | undefined) => (!p ? '#f4ecd6' : p.team >= 0 ? TEAM_COLORS[p.team] : COLORS[p.color]) ?? '#f4ecd6';
