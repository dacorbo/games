// The country a map can be set in, beyond its fence, for looks only. A level names one (`surroundings`), and the editor offers them by these names. What draws them is land.ts.
// Nothing here is heavy, as the server loads it too.
import type { Palette } from './world.ts';

export type Surroundings = 'valley' | 'alpine' | 'canyon' | 'coast';
export type Tree = 'leafy' | 'autumn' | 'pine' | 'palm' | 'cactus';
/** Something on the land. Places are for a map of 126 by 110 m, and move out or in with the fence. */
export type Feature = { kind: string; x: number; z: number; turn: number; v: Record<string, unknown> };
type Place = {
  name: string;
  /** Its sky and sunlight, unless the level has its own. */
  palette: Partial<Palette>;
  /** How high water stands, wherever the land is lower. */
  water: number;
  /** Four colours of open ground. The last is the odd patch. */
  grass: string[]; shore: string; rock: string; rock2: string;
  /** What grows by itself, and how thickly. */
  wild: Tree; thick: number;
  seed: number;
  fence: { post: number; thick: number; rails: number[]; c: string; wood: string };
  features: Feature[];
};
type At = [x: number, z: number];
const put = (kind: string, x: number, z: number, v: Record<string, unknown> = {}, turn = 0): Feature => ({ kind, x, z, turn, v });
const hill = (x: number, z: number, r: number, h: number) => put('hill', x, z, { r, h });
const ridge = (x: number, z: number, l: number, w: number, h: number, turn = 0) => put('ridge', x, z, { l, w, h }, turn);
const mountain = (x: number, z: number, r: number, h: number) => put('mountain', x, z, { r, h });
const mesa = (x: number, z: number, w: number, d: number, h: number) => put('mesa', x, z, { w, d, h });
const lake = (x: number, z: number, w: number, d: number) => put('lake', x, z, { w, d });
const river = (w: number, ...course: At[]) => put('river', 0, 0, { w, course });
const road = (w: number, c: string, ...course: At[]) => put('road', 0, 0, { w, c, course });
const crops = (x: number, z: number, w: number, d: number, crop: string, turn = 0) => put('crops', x, z, { w, d, crop }, turn);
const forest = (x: number, z: number, w: number, d: number, kind: Tree, thick = 0.8) => put('forest', x, z, { w, d, kind, thick });
const village = (x: number, z: number, r: number, houses: number, style = 'country', church = true, turn = 0) => put('village', x, z, { r, houses, style, church }, turn);
const rocks = (x: number, z: number, n: number, k: number, c: string) => put('rocks', x, z, { n, k, c });
const boat = (x: number, z: number, c: string, k = 1.8, turn = 0) => put('boat', x, z, { c, k }, turn);
const balloon = (x: number, z: number, h: number, c: string) => put('balloon', x, z, { h, c });
const DIRT = '#d9bf85', SAND = '#c99c62', GRAVEL = '#bfb59c';

export const PLACES: Record<Surroundings, Place> = {
  valley: {
    name: 'Green Valley', palette: { sky: '#58b4ec', fog: '#bfe3f0' },
    water: -0.6, grass: ['#78bd4e', '#6aae49', '#8cc65a', '#5f9f49'], shore: '#dcc088', rock: '#9a958a', rock2: '#87837c', wild: 'leafy', thick: 0.5, seed: 3,
    fence: { post: 1.8, thick: 0.2, rails: [0.6, 1.3], c: '#f4ecd6', wood: '#f4ecd6' },
    features: [
      // North: a windmill on its hill, with fields at its foot and the castle beyond.
      hill(45, -125, 62, 20), put('windmill', 45, -125), crops(-6, -88, 46, 30, 'lavender'), crops(-60, -96, 40, 36, 'wheat'), crops(92, -92, 40, 32, 'sunflowers'),
      hill(-110, -200, 100, 42), put('castle', -110, -200), forest(-40, -165, 110, 50, 'leafy'), forest(140, -190, 120, 80, 'autumn', 0.7),
      // East: the village and its road.
      village(170, 52, 44, 14), road(5, DIRT, [-420, 130], [-200, 104], [-90, 92], [0, 88], [80, 84], [128, 60], [170, 52], [250, 60], [360, 20], [560, 40]), crops(118, 100, 44, 34, 'greens'), crops(215, 100, 50, 40, 'wheat'),
      hill(150, -55, 60, 18), forest(120, -42, 60, 36, 'leafy', 0.7), hill(250, -40, 110, 34),
      // South: farms, and hills with woods on them.
      put('farm', -30, 118), crops(-74, 128, 46, 40, 'ploughed'), crops(20, 128, 44, 40, 'wheat'), hill(90, 180, 90, 30), forest(95, 180, 110, 60, 'autumn', 0.65), forest(-30, 190, 130, 50, 'leafy'), hill(-130, 220, 110, 38),
      // West.
      hill(-128, 58, 56, 17), forest(-128, 62, 60, 50, 'leafy', 0.75), hill(-165, -80, 80, 26), forest(-125, -66, 60, 50, 'leafy', 0.65), crops(-190, 20, 54, 40, 'sunflowers', 1), put('farm', -165, 56, {}, 3), put('lookout', -165, -80),
      balloon(120, -150, 62, '#f0503c'), balloon(210, -90, 88, '#2f7de0'), balloon(-190, -110, 78, '#ffcf3f'), balloon(-70, 250, 80, '#8a5fc0'),
      mountain(-330, -480, 260, 190), mountain(120, -560, 260, 170), mountain(520, -260, 240, 170), mountain(-560, 60, 260, 170), mountain(330, 520, 240, 150),
    ],
  },
  alpine: {
    name: 'High Peaks', palette: { sky: '#4aa3e6', fog: '#cfe4f2', sun: '#fff3dc' },
    water: -0.6, grass: ['#74b456', '#62a052', '#86bd62', '#4f8c4d'], shore: '#c3bda9', rock: '#8e929c', rock2: '#787d89', wild: 'pine', thick: 0.9, seed: 11,
    fence: { post: 1.5, thick: 0.24, rails: [0.45, 1.05], c: '#8c5a35', wood: '#6f4a30' },
    features: [
      mountain(-40, -330, 230, 235), mountain(190, -300, 200, 190), mountain(-260, -260, 210, 205), mountain(330, -80, 220, 210), mountain(-350, 40, 220, 220), mountain(300, 190, 190, 150), mountain(-300, 270, 200, 160), mountain(40, 560, 260, 190),
      // South: the lake, with its lodge and village.
      lake(20, 190, 190, 120), put('lodge', -74, 104), village(130, 130, 36, 11, 'alpine', true, 1), put('pier', -20, 132, { l: 18 }), boat(40, 180, '#f0503c', 1.5, 1), boat(-10, 205, '#2f7de0', 1.3),
      road(4, GRAVEL, [-190, 86], [-120, 92], [-74, 90], [0, 88], [70, 92], [130, 128], [190, 160]),
      forest(-105, -70, 80, 60, 'pine', 0.75), forest(0, -102, 130, 46, 'pine', 0.7), forest(110, -60, 70, 80, 'pine', 0.75), forest(-120, 30, 70, 70, 'pine', 0.6), forest(112, 40, 50, 60, 'pine', 0.65), forest(-150, 170, 100, 80, 'pine', 0.85),
      hill(90, -110, 46, 16), put('lookout', 90, -110), hill(-100, -105, 60, 20), rocks(-84, 6, 4, 1.1, '#8e929c'), rocks(84, -26, 3, 1, '#8e929c'), rocks(30, -82, 3, 0.9, '#787d89'),
      balloon(60, 150, 70, '#f0503c'),
    ],
  },
  canyon: {
    name: 'Red Canyon', palette: { sky: '#62b4e6', fog: '#f0d8b4', sun: '#ffe9c4', hemiGround: '#c08a5a' },
    water: -13, grass: ['#dcb878', '#d3a967', '#e4c286', '#cb9c5d'], shore: '#e8cd97', rock: '#c8744a', rock2: '#b4623f', wild: 'cactus', thick: 0.16, seed: 5,
    fence: { post: 1.2, thick: 0.1, rails: [0.95], c: '#e8d5a0', wood: '#8c5a35' },
    features: [
      // North: the gorge, crossed by the railway, and buttes standing over it.
      river(13, [-900, -190], [-420, -170], [-260, -130], [-150, -128], [-60, -118], [20, -124], [100, -116], [190, -136], [300, -120], [460, -190], [900, -240]), put('viaduct', 64, -128, { l: 120, h: 5 }, 1),
      mesa(-50, -230, 90, 60, 64), mesa(60, -290, 50, 50, 84), mesa(160, -230, 76, 50, 54), mesa(-170, -240, 80, 70, 72), mesa(-20, -420, 180, 90, 110), mesa(260, -340, 120, 90, 96),
      // East: the frontier town and its mine.
      village(150, 22, 40, 12, 'frontier', false, 3), put('water-tower', 112, 52), put('headframe', 124, -52, {}, 1), mesa(230, -30, 70, 110, 52), mesa(330, 90, 110, 90, 78),
      road(5, SAND, [640, 130], [420, 60], [260, 60], [150, 26], [112, 20], [92, 76], [30, 88], [-60, 90], [-140, 120], [-280, 130], [-560, 220]),
      // South and west: the arch, spires and the far rim.
      put('arch', 10, 150, { k: 1.4 }), mesa(-90, 150, 46, 40, 30), mesa(110, 170, 60, 50, 44), mesa(-30, 270, 120, 70, 66), mesa(150, 330, 150, 90, 92), mesa(-210, 260, 110, 80, 80),
      mesa(-135, -20, 40, 50, 34), mesa(-215, 40, 70, 80, 60), mesa(-340, -60, 130, 120, 100), rocks(-95, 40, 5, 1.5, '#c8744a'), rocks(90, -88, 4, 1.3, '#d98c5a'), rocks(-86, -62, 4, 1.2, '#b4623f'), rocks(-60, 100, 3, 1.6, '#cf8050'), rocks(90, 110, 4, 1.4, '#c8744a'),
      balloon(-120, -170, 84, '#2f7de0'), balloon(180, 100, 72, '#ffcf3f'),
    ],
  },
  coast: {
    name: 'Harbour Bay', palette: { sky: '#3fa9ec', fog: '#c4e8f2' },
    water: -2.5, grass: ['#7dc05a', '#6fb257', '#93ca68', '#5fa257'], shore: '#f0dca6', rock: '#b3a68f', rock2: '#9c907c', wild: 'palm', thick: 0.3, seed: 8,
    fence: { post: 1.2, thick: 0.1, rails: [0.5, 0.95], c: '#f4ecd6', wood: '#a5794c' },
    features: [
      // North: the town on the hill behind.
      hill(-55, -170, 80, 26), village(50, -112, 42, 15), hill(120, -210, 110, 46), put('castle', 120, -212), forest(-60, -150, 90, 60, 'leafy', 0.7), crops(-70, -92, 44, 30, 'lavender'), crops(-20, -96, 36, 32, 'wheat'), ridge(-60, -330, 320, 160, 70), mountain(90, -470, 220, 190), mountain(-220, -430, 190, 150),
      road(5, DIRT, [-130, -100], [-60, -72], [0, -70], [30, -78], [50, -108], [60, -160], [40, -240]),
      // East: the light on its headland.
      hill(150, 8, 66, 20), put('lighthouse', 152, 6), rocks(200, 18, 5, 1.6, '#b3a68f'), rocks(186, -30, 4, 1.3, '#9c907c'),
      // South and west: the sea, with islands.
      put('pier', 6, 116, { l: 54 }), put('pier', -126, 10, { l: 44 }, 1), village(-96, 60, 20, 4, 'country', false), boat(34, 128, '#f0503c'), boat(-30, 148, '#2f7de0', 2.2, 1), boat(90, 190, '#ffcf3f', 2.4, 3), boat(-180, 60, '#f0503c', 2.2, 2), boat(-230, -30, '#4faa52', 2, 1), boat(250, 120, '#8a5fc0', 2.4), boat(0, 300, '#f0503c', 2.8, 1),
      hill(-150, 250, 85, 50), forest(-150, 250, 100, 90, 'palm', 0.45), hill(160, 300, 75, 48), forest(160, 300, 90, 80, 'palm', 0.45), mountain(30, 560, 240, 190), hill(-320, 100, 110, 66), forest(-320, 100, 110, 110, 'leafy', 0.5), hill(370, 160, 120, 70), mountain(-560, -60, 200, 150),
      rocks(-70, 190, 5, 2.2, '#b3a68f'), rocks(70, 230, 4, 2.4, '#9c907c'), balloon(-110, 170, 74, '#f0503c'), balloon(170, 110, 84, '#ffcf3f'),
    ],
  },
};
