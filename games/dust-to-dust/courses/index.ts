import type { CourseDef } from '../course.ts';
import longWayHome from './long-way-home.ts';
import lowMarshRoad from './low-marsh-road.ts';
import oldQuarry from './old-quarry.ts';
import steepleHill from './steeple-hill.ts';

/** In the order the host sees them. */
export const courses: CourseDef[] = [longWayHome, lowMarshRoad, steepleHill, oldQuarry];
