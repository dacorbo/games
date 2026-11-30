// Every level, in the order they are played. To add one, import it and put it in the list.
import type { Level } from '../level.ts';
import bumperCrop from './bumper-crop.ts';
import burrowAirlines from './burrow-airlines.ts';
import downTheDrain from './down-the-drain.ts';
import elbowRoom from './elbow-room.ts';
import fullTilt from './full-tilt.ts';
import gopherBroke from './gopher-broke.ts';
import moatPoint from './moat-point.ts';
import overTheHump from './over-the-hump.ts';
import pitStop from './pit-stop.ts';
import rushHour from './rush-hour.ts';
import sandwich from './sandwich.ts';
import snailMail from './snail-mail.ts';
import snowGlobe from './snow-globe.ts';
import spinDoctor from './spin-doctor.ts';
import theWholeCircus from './the-whole-circus.ts';
import thinIce from './thin-ice.ts';
import walkThePlank from './walk-the-plank.ts';
import warmWelcome from './warm-welcome.ts';

export const levels: readonly Level[] = [
  warmWelcome, elbowRoom, gopherBroke, bumperCrop, sandwich, spinDoctor,
  thinIce, overTheHump, burrowAirlines, rushHour, moatPoint, snailMail,
  downTheDrain, walkThePlank, pitStop, snowGlobe, fullTilt, theWholeCircus,
];
