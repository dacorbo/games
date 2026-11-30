// Every level, in the order they are played. To add one, import it and put it in the list.
import type { Level } from '../level.ts';
import coldFeet from './cold-feet.ts';
import conveyorYard from './conveyor-yard.ts';
import firstDay from './first-day.ts';
import fishOut from './fish-out.ts';
import letItLie from './let-it-lie.ts';
import longLunch from './long-lunch.ts';
import longWayRound from './long-way-round.ts';
import rushDelivery from './rush-delivery.ts';

export const levels: readonly Level[] = [firstDay, fishOut, letItLie, coldFeet, longWayRound, rushDelivery, longLunch, conveyorYard];
