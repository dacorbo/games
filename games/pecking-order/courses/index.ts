import type { CourseDef } from '../course.ts';
import coldFeet from './cold-feet.ts';
import firstFlight from './first-flight.ts';
import hardBoiled from './hard-boiled.ts';
import windfall from './windfall.ts';

/** In the order the host sees them. */
export const courses: CourseDef[] = [firstFlight, hardBoiled, windfall, coldFeet];
