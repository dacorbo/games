// Where the songs are. They are only fetched when their map is played. How they are made is in music/paintball.
import { record } from '../../shared/client/stems.ts';
import { songOf } from './music.ts';

const files = import.meta.glob<string>('./songs/*.mp3', { eager: true, import: 'default', query: '?url' });
const url = (name: string, part: string | number) => new URL(files[`./songs/${name}-${part}.mp3`], document.baseURI).href;
const GAIN = 1.625, PAD = 0.2;
/** Atmosphere, pulse, tune, and everything else. */
export const LAYERS = [[-1, -1], [0.15, 0.4], [0.4, 0.65], [0.7, 0.95]];

record('skirmish', seed => {
  const { name, loop } = songOf(seed);
  return { loop, pad: PAD, gain: GAIN, soon: [url(name, 'end')], layers: LAYERS.map(([from, to], i) => ({ url: url(name, i + 1), from, to })) };
});
record('skirmishEnd', seed => ({ loop: 0, pad: 0, gain: GAIN, layers: [{ url: url(songOf(seed).name, 'end'), from: -1, to: -1 }] }));
