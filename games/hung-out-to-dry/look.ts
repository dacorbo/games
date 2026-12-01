// The palette: painted ink at sunset. docs/hung-out-to-dry/style.png is what it should all look like.
export const SUN = [-0.6, 0.36, -0.42] as const;
export const LIGHT = { sun: '#ffb870', strength: 4.8, ambient: 3.1, sky: '#b4aee8', ground: '#93707a', haze: '#ffc488', rose: '#e58f86', top: '#4b62ab', exposure: 0.8 };
export const CLOUD = { lit: '#ffe2b4', shade: '#c795a8' };
export const WATER = { deep: '#1b5a8c', shallow: '#4fb3ac', foam: '#fff0da' };
/** Sand, two grasses, rock and snow. */
export const LAND = ['#e8c88e', '#7c9a3e', '#b8b04a', '#957a78', '#fff0e2'];
export const TREES = ['#2d6446', '#4c763e', '#25544a'];
export const HOUSES = ['#c8402f', '#fff3dc', '#eab04a', '#3f7fae'], ROOF = '#504a58', BRIDGE = '#c4452f', ROPE = '#fff3dc', WOOD = '#6b4a30', CREAM = '#fff0d2';
/** By the number of a player's color: the body and the bands on its wings, then the wings. */
const PAINTS: [string, string][] = [['#c93a2a', CREAM], ['#265f9a', '#f4d58a'], ['#e0a02c', CREAM], ['#7d4fa8', CREAM], ['#d9668f', CREAM], ['#4f8f3c', CREAM], ['#efe4cc', '#8f5560'], ['#d9691e', '#f7e2b0']];
export const paintOf = (color: number) => PAINTS[color] ?? PAINTS[0];
export const CLOTH = ['#ffffff', '#e2533f', '#3f84bd', '#f2c04a', '#e99ab0'];
export const FOG = [350, 2300] as const;
