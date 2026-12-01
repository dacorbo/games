// A level as the words in its file, both ways. Written exactly as the shipped levels are: the settings, then one piece to a line.
import type { Level, Placed } from '../level.ts';

const HEAD = ['name', 'w', 'd', 'ground', 'soil', 'lining', 'palette', 'surroundings'] as const;
export const PALETTE = ['sky', 'fog', 'ground', 'sun', 'hemiSky', 'hemiGround'] as const;
const PIECE = ['piece', 'x', 'z', 'y', 'turn', 'set'] as const;

/** A piece with its keys in the file's order and nothing that is left out. */
export function tidyKeys(p: Placed): Placed {
  const o: Record<string, unknown> = {};
  for (const k of PIECE) if (p[k] !== undefined) o[k] = p[k];
  return o as Placed;
}
/** One piece, as its line in the file. */
export const line = (p: Placed) => JSON.stringify(tidyKeys(p));

/** The level as its file. */
export function write(l: Level): string {
  const head: Record<string, unknown> = {};
  for (const k of HEAD) if (l[k] !== undefined) head[k] = l[k];
  const top = JSON.stringify(head, null, 2).slice(0, -2);
  return `${top},\n  "pieces": ${l.pieces.length ? `[\n${l.pieces.map(p => '    ' + line(p)).join(',\n')}\n  ]` : '[]'}\n}\n`;
}

export type Read = { level: Level; wrong?: undefined } | { level?: undefined; wrong: string[] };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/** Where in the text a JSON.parse error points, in words. */
function whereIs(text: string, e: Error): string {
  const at = /position (\d+)/.exec(e.message), lc = /line (\d+) column (\d+)/.exec(e.message);
  if (lc) return ` on line ${lc[1]}`;
  if (!at) return '';
  return ` on line ${text.slice(0, +at[1]).split('\n').length}`;
}

/** Reads a level's file, or says in plain words what is wrong with it. Never throws. Pieces nobody knows are kept, for `faults` to name. */
export function read(text: string): Read {
  if (!text.trim()) return { wrong: ['There is nothing there.'] };
  let v: unknown;
  try { v = JSON.parse(text); } catch (e) { return { wrong: [`It isn’t written as JSON should be${whereIs(text, e as Error)}. Check for a missing comma, quote or bracket.`] }; }
  if (!isObj(v)) return { wrong: ['It should be one { … } with the level in it.'] };
  const wrong: string[] = [];
  for (const k of Object.keys(v)) if (![...HEAD, 'pieces'].includes(k as never)) wrong.push(`A level has no “${k}”.`);
  if (typeof v.name !== 'string') wrong.push('It needs a "name" in quotes.');
  for (const k of ['w', 'd'] as const) if (!num(v[k]) || (v[k] as number) <= 0) wrong.push(`It needs "${k}", its ${k === 'w' ? 'width' : 'depth'} in metres.`);
  if (v.ground !== undefined && !(Array.isArray(v.ground) && v.ground.length === 2 && v.ground.every(c => typeof c === 'string'))) wrong.push('"ground" should be two colours, like ["#78bd4e", "#83c957"].');
  for (const k of ['soil', 'lining'] as const) if (v[k] !== undefined && typeof v[k] !== 'string') wrong.push(`"${k}" should be a colour in quotes.`);
  if (v.palette !== undefined) {
    if (!isObj(v.palette)) wrong.push('"palette" should be { … } of colours.');
    else for (const [k, c] of Object.entries(v.palette)) {
      if (!PALETTE.includes(k as never)) wrong.push(`The palette has no “${k}”. It has ${PALETTE.join(', ')}.`);
      else if (typeof c !== 'string') wrong.push(`The palette’s ${k} should be a colour in quotes.`);
    }
  }
  if (v.surroundings !== undefined && typeof v.surroundings !== 'string') wrong.push('"surroundings" should be a name in quotes, like "valley".');
  if (!Array.isArray(v.pieces)) wrong.push('It needs "pieces": [ … ].');
  else v.pieces.forEach((p: unknown, i) => {
    const at = `Piece ${i + 1}`;
    if (!isObj(p)) return void wrong.push(`${at} should be { … }.`);
    const name = typeof p.piece === 'string' ? `${at} (${p.piece})` : at;
    if (typeof p.piece !== 'string') wrong.push(`${at} needs "piece", the name of one.`);
    for (const k of Object.keys(p)) if (!PIECE.includes(k as never)) wrong.push(`${name} has “${k}”, which a piece doesn’t.`);
    if (!num(p.x) || !num(p.z)) wrong.push(`${name} needs numbers for "x" and "z".`);
    if (p.y !== undefined && !num(p.y)) wrong.push(`${name} has a "y" that isn’t a number.`);
    if (p.turn !== undefined && !Number.isInteger(p.turn)) wrong.push(`${name} has a "turn" that isn’t 0, 1, 2 or 3.`);
    if (p.set !== undefined && !isObj(p.set)) wrong.push(`${name} has a "set" that isn’t { … }.`);
  });
  return wrong.length ? { wrong: wrong.length > 12 ? [...wrong.slice(0, 12), `…and ${wrong.length - 12} more.`] : wrong } : { level: v as Level };
}
