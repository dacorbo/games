// Every level, in the order they are played, easiest first. To add one, import it and put it in the list.
import type { Level } from '../level.ts';
import againstTheGrain from './against-the-grain.ts';
import bearCrossing from './bear-crossing.ts';
import blackIce from './black-ice.ts';
import bogStandard from './bog-standard.ts';
import breadLine from './bread-line.ts';
import coldFeet from './cold-feet.ts';
import coldStorage from './cold-storage.ts';
import conveyorYard from './conveyor-yard.ts';
import firstDay from './first-day.ts';
import fishOut from './fish-out.ts';
import freezerAisle from './freezer-aisle.ts';
import icing from './icing.ts';
import lastDay from './last-day.ts';
import letItLie from './let-it-lie.ts';
import longLunch from './long-lunch.ts';
import longWayRound from './long-way-round.ts';
import revolvingDoors from './revolving-doors.ts';
import rushDelivery from './rush-delivery.ts';
import splitLevel from './split-level.ts';
import wetFloor from './wet-floor.ts';

export const levels: readonly Level[] = [
  firstDay, fishOut, letItLie, coldFeet, longWayRound,
  rushDelivery, longLunch, conveyorYard, wetFloor, blackIce,
  breadLine, bogStandard, againstTheGrain, revolvingDoors, freezerAisle,
  splitLevel, coldStorage, bearCrossing, icing, lastDay,
];
