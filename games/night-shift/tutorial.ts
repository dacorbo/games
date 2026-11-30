import * as G from './rules.ts';
import { defineMap, type Museum, type Vec } from './map.ts';
import { paintBadger, paintBars, paintLoot, paintMuseum, paintRaccoon } from './paint.ts';
import { along, ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const museum = (tiles: string): Museum => { const m = defineMap({ name: '', tiles, galleries: [['Gallery', 1, 1, 14, 7]] }); return { ...m, door: m.door ?? { x: -9, y: -9 } }; }; // no cell in most pictures
const main = museum(`
################
#..............#
#..P...C...P...#
#..............#
X..............X
#......P....C..#
#..P...........#
#..............#
################`);
const jail = museum(`
################
#..............#
#..............#
#......JJ......#
#......JJ......#
#......D.......#
#..............#
#..............#
################`);
const VIEW: Picture['view'] = [0, 0.1, 16];
type Guard = Vec & { aim: number; stun?: number; lit?: number };
type Raccoon = Vec & { color: number; carry?: number; walk?: number; flip?: boolean; work?: number; name?: string };
type Scene = { m?: Museum; beam?: number; guard?: Guard; run?: Raccoon[]; statues?: [plinth: number, pose: number, color?: number, name?: string][]; empty?: number[]; caged?: number[]; pov?: boolean; jam?: number; alarm?: boolean };
/** Darkness goes over everything outside the light. With `pov`, only what the guard can see is there at all. */
function scene(k: Kit, t: number, s: Scene) {
  const m = s.m ?? main, { g } = k, b = s.guard;
  const seen = (p: Vec) => !s.pov || !b || G.inLight(m, { x: b.x, y: b.y, aim: b.aim, stun: b.stun ?? 0, lit: b.lit ?? -1 }, p, s.beam ?? 26);
  k.box(0, 0, 16, 9.2, '#0c0d1c'); paintMuseum(g, m);
  if (s.jam) { k.box(15, 4, 1, 1, '#1a0c14cc'); k.say(String(s.jam), 15.5, 4.5, { size: 3.6, color: '#ff9a8a' }); }
  const things: { y: number; paint: () => void }[] = [];
  m.cases.forEach((c, i) => { if (!s.empty?.includes(i) && seen(c)) things.push({ y: c.y, paint: () => paintLoot(g, i, c.x, c.y - 0.2, 0.52) }); });
  for (const [i, pose, color] of s.statues ?? []) { const p = m.plinths[i]; if (seen(p)) things.push({ y: p.y, paint: () => { paintRaccoon(g, p, { pose, color, lift: 0.36 }); } }); }
  for (const r of s.run ?? []) if (seen(r)) things.push({ y: r.y, paint: () => { paintRaccoon(g, r, { color: r.color, walk: r.walk, flip: r.flip }); if (r.carry !== undefined) paintLoot(g, r.carry, r.x, r.y - 0.85, 0.48); } });
  if (m.jail.length) things.push({ y: m.cell.y, paint: () => { s.caged?.forEach((c, i) => paintRaccoon(g, { x: m.cell.x - 0.5 + i, y: m.cell.y + 0.3 }, { color: c })); paintBars(g, m, 0); } });
  if (b) { things.push({ y: b.y, paint: () => paintBadger(g, b, { aim: b.aim, color: 6, walk: 0, stunned: !!b.stun, now: t }) }); }
  for (const x of things.sort((a, b) => a.y - b.y)) x.paint();
  g.save(); g.beginPath(); g.rect(0, 0, 16, 9.2);
  if (b && b.lit === undefined) {
    const half = ((s.beam ?? 26) * Math.PI) / 180, spill = (d: number, max: number) => Math.min(max, d + (d < max ? 0.55 : 0));
    for (let i = 0; i <= 180; i++) { const a = b.aim - Math.PI + (i * Math.PI) / 90, far = !b.stun && Math.abs(i - 90) * Math.PI / 90 <= half ? G.RANGE : G.GLOW, d = spill(m.ray(b, a, far), far); if (i) g.lineTo(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d); else g.moveTo(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d); }
    g.closePath(); g.fillStyle = s.pov ? '#0c0e2bd8' : '#11143ab0'; g.fill('evenodd');
  } else if (!b) { g.fillStyle = '#11143a'; g.globalAlpha = 0.3; g.fill(); }
  g.restore();
  if (s.alarm) { g.strokeStyle = '#ff4632'; g.lineWidth = 0.18; g.strokeRect(1.1, 1.1, 13.8, 6.8); }
  for (const r of s.run ?? []) { if (r.name) k.say(r.name, r.x, r.y - (r.carry !== undefined ? 1.35 : 0.98), { size: 3.4 }); if (r.work) { k.ring(r.x, r.y, 0.55, '#0008', 0.16); k.ring(r.x, r.y, 0.55, '#f5c65a', 0.11, -Math.PI / 2, -Math.PI / 2 + r.work * Math.PI * 2); } }
  for (const [i, , , name] of s.statues ?? []) if (name) k.say(name, m.plinths[i].x, m.plinths[i].y - 1.25, { size: 3.4 });
}
const walker = (color: number, p: ReturnType<typeof along>, t: number, o: Partial<Raccoon> = {}): Raccoon => ({ x: p.x, y: p.y, color, walk: p.moving ? t * 14 : 0, flip: p.dx < 0, ...o });

const steal: Picture = { view: VIEW, loop: 5.5, still: 2.5, draw(k, t) { const p = along(t, [0, 4.5, 4], [1.2, 6.6, 3.4]), u = ramp(t, 1.3, 4.6); scene(k, t, { run: [walker(0, p, t, { name: 'You', work: u > 0 && u < 1 ? u : 0, carry: u === 1 ? 0 : undefined })], statues: [[2, 1]], empty: u === 1 ? [0] : [] }); k.key('Space', 8, 7.4, t > 1.3 && u < 1); } };
const carry: Picture = { view: VIEW, loop: 4.5, still: 1.6, draw(k, t) { const p = along(t, [0, 7.5, 3.5], [3, 15, 4.5]), out = t > 3; scene(k, t, { run: [walker(0, p, t, { name: 'You', carry: out ? undefined : 0 })], empty: [0], statues: [[1, 2]], jam: out ? 15 : 0 }); if (!out) k.arrow(12, 2.4, 14.8, 3.8, '#5ad08f'); k.tag(out ? 'Delivered! This exit is jammed' : 'Any green exit', 8, 7.6); } };
const pose = (guards: boolean): Picture => ({ view: VIEW, loop: 6, still: 3.4, draw(k, t) { const on = t > 1.2, p = along(t, [0, 9.6, 4], [1.1, 10.6, 3.2]), g = { x: 3, y: 4.5, aim: along(t, [0, 1.2, 0], [1.6, 1.2, 0], [3.2, -0.25, 0], [6, -0.25, 0]).x }; scene(k, t, { guard: guards ? g : undefined, run: on ? [] : [walker(0, p, t, { name: 'You' })], statues: [[0, 1], [2, 4], ...(on ? [[1, 2, 0, 'You'] as [number, number, number, string]] : [])] }); if (t < 3) k.key('E', 8, 7.4, t > 1.1 && t < 1.7); if (t > 3) k.tag('Nothing to see here', 11, 7.4); } });
const lookout: Picture = { view: VIEW, loop: 5, still: 2, draw(k, t) { scene(k, t, { pov: true, guard: { x: 2.5, y: 4.6, aim: 0 }, statues: [[0, 1], [1, 2], [2, 3]] }); k.say('?', 7.5, 4.1, { size: 6 }); k.tag('The guard sees only marble', 8, 7.6); } };
const decoy: Picture = { view: VIEW, loop: 5, still: 3, draw(k, t) { const off = t > 1.6; scene(k, t, { run: off ? [walker(0, along(t, [1.6, 10.6, 2.8], [4, 5, 6.5]), t, { name: 'You' })] : [], statues: [[1, 2, off ? undefined : 0, off ? 'decoy' : 'You']] }); k.key('Q', 8, 7.5, t > 1.4 && t < 2); } };
const rescue: Picture = { view: VIEW, loop: 5, still: 2.2, draw(k, t) { const u = ramp(t, 1.4, 2.9), free = u === 1, p = along(t, [0, 3, 7], [1.2, 7.2, 5.9]); scene(k, t, { m: jail, run: [walker(0, p, t, { name: 'You', work: u > 0 && !free ? u : 0 }), ...(free ? [walker(1, along(t, [2.9, 7.5, 5.6], [5, 13, 7]), t, { name: 'Ana' }), walker(2, along(t, [2.9, 7.5, 5.6], [5, 2.4, 6.6]), t, { name: 'Ben' })] : [])], caged: free ? [] : [1, 2] }); k.key('Space', 8, 8, t > 1.3 && !free); } };
const beam = (half: number): Picture => ({ view: VIEW, loop: 6, still: 1, draw(k, t) { const a = Math.sin(t * 1.047) * 0.8; scene(k, t, { pov: true, beam: half, guard: { x: 3, y: 4.5, aim: a }, statues: [[1, 2], [2, 0]], run: [walker(0, along(t, [0, 12, 6.8], [6, 12, 6.8]), t)] }); k.mouse(3 + Math.cos(a) * 4, 4.5 + Math.sin(a) * 4); } });
const grab: Picture = { view: VIEW, loop: 4, still: 1.6, draw(k, t) { const p = along(t, [0, 10.4, 4.5], [2, 7.6, 4.2]), got = t > 2; scene(k, t, { pov: true, guard: { x: 6.7, y: 4.2, aim: 0 }, run: got ? [] : [walker(0, p, t, { flip: true })] }); k.mouse(9, 4.6, t > 1.8 && t < 2.3); if (got) k.say('Got you!', 7.6, 2.9, { size: 5.4, color: '#ffe9a8' }); } };
const fooled: Picture = { view: VIEW, loop: 5, still: 2.4, draw(k, t) { const s = t > 1.4 && t < 4.4; scene(k, t, { guard: { x: 6.6, y: 4.6, aim: 0.6, stun: s ? 1 : 0 }, statues: [[2, 1]] }); if (s) k.say('That’s real art!', 7.5, 3.1, { size: 5, color: '#ff9a8a' }); else k.mouse(8, 5.5, t > 1.2 && t < 1.4); } };
const lights: Picture = { view: VIEW, loop: 4, still: 1.4, draw(k, t) { const on = t > 1 && t < 1 + G.LIGHTS; scene(k, t, { pov: true, guard: { x: 3, y: 4.5, aim: 0, lit: on ? 0 : undefined }, run: [walker(0, along(t, [0, 6, 6.8], [1.4, 8.6, 6.8], [4, 8.6, 6.8]), t), walker(1, along(t, [0, 14, 5], [4, 13, 3]), t)], statues: [[1, 3]] }); k.key('E', 13.6, 7.5, on); } };
const alarm: Picture = { view: VIEW, loop: 5, still: 3.6, draw(k, t) { const on = t > 1 + G.alarmDelay(2); scene(k, t, { pov: true, guard: { x: 3, y: 4.5, aim: -0.1 }, empty: t > 1 ? [1] : [], alarm: on, run: [walker(0, along(t, [0, 12.5, 6.6], [1, 12.5, 6.6], [4, 5, 7.2]), t, { carry: t > 1 ? 1 : undefined })] }); k.tag(on ? 'Alarm! (they’ve already moved on)' : t > 1 ? `Stolen… alarm in ${Math.ceil(3.5 - t)}` : 'A raccoon is stealing', 8, 1.7); } };

export function tutorial(s: G.Settings): Tutorial {
  const target = (n: number) => G.haulFor(n, 16, s.haul);
  const sides: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k, t) { k.box(0, 0, 16, 9, '#171836'); k.say('One guard', 4, 1.3, { size: 5 }); k.say('Everyone else', 11.6, 1.3, { size: 5 }); k.g.save(); k.g.scale(2.6, 2.6); paintBadger(k.g, { x: 1.55, y: 2 }, { aim: 0, color: 6, walk: 0, stunned: false, now: t }); [0, 1, 2].forEach(c => paintRaccoon(k.g, { x: 3.7 + c * 0.8, y: 2 + (c % 2) * 0.2 }, { color: c })); k.g.restore(); k.say('Catch them all,', 4, 7, { size: 3.8 }); k.say('or last until dawn', 4, 7.9, { size: 3.8 }); k.say('Carry enough', 11.6, 7, { size: 3.8 }); k.say('treasure out', 11.6, 7.9, { size: 3.8 }); } };
  const win: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k) { k.box(0, 0, 16, 9, '#171836'); k.say('Treasure to carry out', 8, 1.3, { size: 5 }); [1, 3, 5, 7].forEach((n, i) => { const y = 3 + i * 1.5; k.say(n === 1 ? '1 raccoon' : `${n} raccoons`, 1, y, { align: 'left', size: 4 }); for (let j = 0; j < target(n); j++) paintLoot(k.g, j, 6.4 + j * 0.75, y, 0.68); }); } };
  return {
    goal: `One badger guards a dark museum with a flashlight. Everyone else is a raccoon. **Raccoons win by carrying enough treasure out. The guard wins by locking up every raccoon at once, or lasting ${s.time / 60} minutes until dawn.**`,
    controls: [['Move', '[W] [A] [S] [D] or arrows'], ['Raccoon: steal or rescue', 'Hold [Space], standing still'], ['Raccoon: pose, hop down', '[E] beside an empty plinth'], ...(s.decoys ? [['Raccoon: leave a decoy', '[Q] while posing']] as [string, string][] : []), ['Guard: aim and grab', 'Mouse, then click or [Space]'], ...(s.lights ? [['Guard: room lights', '[E] or right click']] as [string, string][] : []),
      ['Controller', `Left stick moves, [A] steals, rescues or grabs, [X] poses${s.lights ? ' or turns on the lights' : ''}${s.decoys ? ', [Y] leaves a decoy' : ''}. The guard aims with the right stick`],
      ['Touch', 'Left thumb moves, buttons on the right do the rest. The guard aims with a stick above them']],
    chapters: [
      { title: 'Two sides', steps: [
        { title: 'Who’s who', text: s.guard ? 'A random player guards each match. Everyone else is a raccoon.' : 'You take turns guarding from match to match, so everyone gets a go. Playing alone, a robot guards.', picture: sides },
        { title: 'How much to steal', text: 'The target depends on how many raccoons there are. It’s never the whole museum, so leave the hard ones.', picture: win },
      ] },
      { title: 'Being a raccoon', steps: [
        { title: 'Steal', text: `Stand next to a display case and hold [Space] for ${G.STEAL_TIME} seconds without moving. You see the whole museum, the guard and their beam, at all times.`, picture: steal },
        { title: 'Carry it out', text: `You’re slower while carrying, even more so if you’re the only raccoon, and you carry one at a time. Take it to any green exit. **That exit then jams for ${G.JAM} seconds**, so you can’t keep using the same one.`, picture: carry },
        { title: 'Pose as a statue', text: 'When the light comes your way, press [E] next to an empty plinth. You turn to marble and look exactly like a real statue. You can pose while carrying treasure. Press [E] again to hop down.', picture: pose(true) },
        ...(s.decoys ? [{ title: 'Leave a decoy', text: `Press [Q] instead to hop down and leave a fake statue behind. You have ${s.decoys}. A guard who grabs one is stunned, as with real art.`, picture: decoy }] : []),
        { title: 'Getting caught', text: `You go to the cell and whatever you were carrying goes back in its case. ${s.rescue ? `Another raccoon can hold [Space] outside the gate for ${G.RESCUE_TIME} seconds to free **everyone** inside. A lone raccoon gets one free release.` : 'Jailbreaks are off, so you’re there for the night.'}`, picture: s.rescue ? rescue : grab },
      ] },
      { title: 'Being the guard', steps: [
        { title: 'You see only what’s lit', text: 'Aim the flashlight with the mouse. Outside the beam and a small glow around you, raccoons are invisible. The museum’s walls block the light.', picture: beam(s.beam) },
        { title: 'Grab', text: `Click or press [Space] when a raccoon is right in front of you. You’re only slightly faster than they are, so cut them off. ${G.GRAB_THIEF} square is your reach, or ${G.GRAB_STATUE} for something on a plinth.`, picture: grab },
        { title: 'Which statue is breathing?', text: 'Real statues never move or change. Remember which plinths were empty, and which way the statues looked. If there’s one more than last time, it’s a raccoon.', picture: lookout },
        { title: 'Don’t grab real art', text: `Grab a real statue${s.decoys ? ' or a decoy' : ''} and you’re stunned for ${G.STUN} seconds with your light out. Everyone hears it.`, picture: fooled },
        ...(s.lights ? [{ title: 'Room lights', text: `[E] or right click floods the whole room you’re in for ${G.LIGHTS} seconds. You can do it every ${G.LIGHTS_COOL}.`, picture: lights }] : []),
        { title: 'Alarms come late', text: `When something is stolen, its room flashes, but ${G.alarmDelay(2)} seconds afterwards (${G.alarmDelay(1)} if there’s only one raccoon). Think about which exit they’ll head for. Your count of treasure carried out is ${G.LEDGER_DELAY} seconds late too.`, picture: alarm },
      ] },
    ],
    tips: ['Raccoons: work at opposite ends. One flashlight can’t be in two places.', 'Raccoons: plan which plinth you’ll use before you start stealing.', 'Guard: the cell is the best place to catch rescuers, but nobody stealing is ever there.', 'Guard: everyone has to be locked up **at the same time**, so protect the cell once it’s filling.', 'Raccoons see each other’s names on statues and decoys. The guard never does.'],
  };
}
