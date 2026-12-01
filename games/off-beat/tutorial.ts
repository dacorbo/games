import * as G from './rules.ts';
import { INK, instrument } from './fighters.ts';
import { BRAWLS } from './music.ts';
import { ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

// Pictures keep their own steady beat, one every 0.7 seconds.
const BEAT = 0.7, VIEW: Picture['view'] = [-0.5, -0.45, 8], HOT = '#ffe14d';
type Spot = { x: number; y: number };
const at = (b: number, ...stops: [beat: number, x: number, y: number][]) => { let p: Spot = { x: stops[0][1], y: stops[0][2] }; for (const [n, x, y] of stops) { const u = ramp(b, n, n + 0.2); p = { x: p.x + (x - p.x) * u, y: p.y + (y - p.y) * u }; } return p; };
const pulse = (b: number) => Math.exp(-(b - Math.floor(b)) * 5);
function pad(k: Kit, x: number, y: number, color = '#4b3f5c', glow = '') { k.pill(x + 0.04, y + 0.1, 0.92, 0.88, 0.14, '#15101c'); k.pill(x + 0.04, y + 0.04, 0.92, 0.88, 0.14, color); if (glow) k.pill(x + 0.04, y + 0.04, 0.92, 0.88, 0.14, glow); }
function floor(k: Kit, b: number, w = 7, h = 4) { k.box(-2, -2, 14, 10, '#2a1f36'); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pad(k, x, y, '#4b3f5c', (x + y + Math.floor(b)) % 2 ? '' : `rgba(255,138,77,${0.08 + pulse(b) * 0.3})`); }
function who(k: Kit, color: number, p: Spot, b: number, o: { face?: Spot; sad?: boolean; hearts?: number; block?: boolean; dazed?: boolean; solo?: boolean; fade?: number; trip?: number; name?: string } = {}) {
  const { g } = k, f = o.face ?? { x: 0, y: 1 };
  g.save(); g.translate(p.x + 0.5, p.y + 0.5);
  if (o.fade) { g.globalAlpha = 1 - o.fade; g.scale(1 - o.fade, 1 - o.fade); g.rotate(o.fade * 4); }
  if (o.solo) for (let i = 0; i < 6; i++) k.disc(Math.cos(i * 1.047 + b * 2) * 0.46, Math.sin(i * 1.047 + b * 2) * 0.46, 0.06, HOT);
  g.save(); if (o.trip) g.rotate(Math.sin(o.trip * Math.PI) * 1.3); else g.scale(1 + pulse(b) * 0.05, 1 - pulse(b) * 0.07); instrument(g, color, f.x, f.y, 0, !!(o.sad || o.dazed || o.trip)); g.restore();
  if (o.block) { k.ring(0, 0, 0.5, INK, 0.16); k.ring(0, 0, 0.5, '#9fe8ff', 0.09); }
  if (o.dazed) for (let i = 0; i < 3; i++) k.disc(Math.cos(b * 4 + i * 2.1) * 0.3, -0.42 + Math.sin(b * 4 + i * 2.1) * 0.09, 0.06, HOT);
  if (o.hearts !== undefined) for (let i = 0; i < 3; i++) { k.disc((i - 1) * 0.17, 0.45, 0.08, INK); k.disc((i - 1) * 0.17, 0.45, 0.055, i < o.hearts ? '#ff6b5e' : '#5d5068'); }
  g.restore();
  if (o.name) k.say(o.name, p.x + 0.5, p.y - 0.08, { size: 3.4 });
}
function fist(k: Kit, p: Spot, dx: number, b: number, n: number, reach = 1) { const u = Math.sin(ramp(b, n, n + 0.5) * Math.PI), x = p.x + 0.5, y = p.y + 0.5; if (u > 0) { k.line(x, y, x + dx * u * reach, y, '#caa06a', 0.1); k.disc(x + dx * u * reach, y, 0.18, INK); k.disc(x + dx * u * reach, y, 0.13, '#fff1d8'); } }
function lane(k: Kit, b: number, y: number, press: { n: number; off: number; word: string; color: string }[] = []) {
  k.pill(0, y - 0.42, 7, 0.84, 0.2, '#15101c'); k.pill(3.1, y - 0.42, 0.8, 0.84, 0.12, '#3d4a45');
  for (let n = Math.ceil(b - 0.2); n < b + 3.2; n++) for (const s of [-1, 1]) k.pill(3.5 + s * (n - b) * 1.05 - 0.07, y - (n % 4 ? 0.23 : 0.32), 0.14, n % 4 ? 0.46 : 0.64, 0.07, n % 4 ? '#fff1d8' : '#ff8a4d');
  k.ring(3.5, y, 0.34, '#fff', 0.06 + pulse(b) * 0.06);
  for (const q of press) if (b > q.n + q.off && b < q.n + q.off + 0.8) k.say(q.word, 3.5, y - 0.85, { size: 5.4, color: q.color });
}
const beats = (n: number, still: number, draw: (k: Kit, b: number) => void): Picture => ({ view: VIEW, loop: n * BEAT, still: still * BEAT, draw: (k, t) => draw(k, t / BEAT) });

const timing = beats(8, 2.05, (k, b) => {
  floor(k, b, 7, 2); const p = at(b, [0, 1, 0.6], [1, 2, 0.6], [2, 3, 0.6], [3, 4, 0.6], [6, 5, 0.6]);
  const trip = ramp(b, 4.4, 5.4); who(k, 0, { x: p.x, y: 0.6 }, b, { trip: trip < 1 ? trip : 0 });
  const far = Math.ceil(b - 0.02) - b; k.ring(p.x + 0.5, 1.1, 0.5 + far * 0.8, `rgba(141,255,176,${1 - far})`, 0.08);
  lane(k, b, 3.3, [{ n: 1, off: 0, word: 'Perfect', color: '#8dffb0' }, { n: 2, off: 0.05, word: 'Good', color: '#8dffb0' }, { n: 3, off: 0, word: 'Perfect', color: '#8dffb0' }, { n: 4, off: 0.4, word: 'Off the beat!', color: '#ff7d6b' }, { n: 6, off: 0, word: 'Perfect', color: '#8dffb0' }]);
});
const check = beats(8, 2.3, (k, b) => { floor(k, b, 7, 2); who(k, 0, { x: 3, y: 0.6 }, b); lane(k, b, 3.3, [[1, 0.16], [2, 0.16], [3, 0.15], [4, 0.08], [5, 0.02], [6, 0]].map(([n, off]) => ({ n, off, word: off > 0.02 ? `+${Math.round(off * 400)} ms` : 'Perfect', color: off > 0.1 ? '#ffe14d' : '#8dffb0' }))); });
const step = beats(6, 1.1, (k, b) => { floor(k, b); const p = at(b, [0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 3, 2], [4, 4, 2]); who(k, 0, p, b, { face: b > 3 && b < 4 ? { x: 0, y: 1 } : { x: 1, y: 0 } }); for (const [n, s] of [[1, 'D'], [2, 'D'], [3, 'S'], [4, 'D']] as const) if (b > n - 0.2 && b < n + 0.6) k.key(s, 1, 3.3, true); });
const strike = beats(5, 2.15, (k, b) => { floor(k, b); const p = { x: 2, y: 1 }, q = at(b, [0, 3, 1], [2, 4, 1]); fist(k, p, 1, b, 2); who(k, 0, p, b, { face: { x: 1, y: 0 } }); who(k, 1, q, b, { face: { x: -1, y: 0 }, hearts: b > 2.1 ? 2 : 3, sad: b > 2.1 && b < 3 }); k.key('→', 1, 3.3, b > 1.8 && b < 2.6); if (b > 2.1) k.tag('Lost a heart, knocked back', 4.4, 3.3); });
const shove = beats(5, 2.3, (k, b) => { floor(k, b); const p = at(b, [0, 2, 1]), q = at(b, [0, 3, 1], [2, 4, 1]), lean = Math.sin(ramp(b, 2, 2.5) * Math.PI) * 0.2; who(k, 0, { x: p.x + lean, y: 1 }, b, { face: { x: 1, y: 0 } }); who(k, 1, q, b, { face: { x: -1, y: 0 }, hearts: 3 }); k.key('D', 1, 3.3, b > 1.8 && b < 2.6); if (b > 2) k.tag('Pushed, but not hurt', 4.2, 3.3); });
const block = beats(5, 2.3, (k, b) => { floor(k, b); const p = { x: 3, y: 1 }; fist(k, { x: 4, y: 1 }, -1, b, 2, 0.6); who(k, 0, p, b, { face: { x: 1, y: 0 }, block: b > 1.95 && b < 2.8, name: 'You' }); who(k, 1, { x: 4, y: 1 }, b, { face: { x: -1, y: 0 }, dazed: b > 2.2 && b < 4 }); k.key('Space', 1.2, 3.3, b > 1.8 && b < 2.6); if (b > 2.2) k.tag('Dazed: misses a beat', 4.8, 3.3); });
const wheel: Picture = { view: [0, 0, 16], loop: 6, still: 1, draw(k, t) {
  k.box(0, 0, 16, 9, '#2a1f36'); const on = Math.floor(t / 2), c: [string, number, number][] = [['Strike', 8, 1.5], ['Shove', 13, 7], ['Block', 3, 7]], s = [[9.5, 2.5, 12.2, 5.8], [11, 7, 5, 7], [3.8, 5.8, 6.5, 2.5]];
  s.forEach(([a, b, x, y], i) => k.arrow(a, b, x, y, i === on ? HOT : '#8b7d9b')); c.forEach(([n, x, y], i) => k.tag(n, x, y, { size: 6, color: i === on ? HOT : '#fff1d8' }));
  k.say(['Hit them before they push', 'A guard doesn’t stop a push', 'The fist bounces off'][on], 8, 8.5, { size: 4.2, color: HOT });
} };
const edge = beats(6, 3.4, (k, b) => { k.box(-2, -2, 14, 10, '#0b0710'); for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) pad(k, x, y); const q = at(b, [0, 4, 1], [2, 5, 1]); fist(k, { x: 3, y: 1 }, 1, b, 2); who(k, 0, { x: 3, y: 1 }, b, { face: { x: 1, y: 0 } }); if (b < 3.4) who(k, 1, q, b, { face: { x: -1, y: 0 }, hearts: 3, sad: b > 2, fade: ramp(b, 2.4, 3.3) }); if (b > 2.6) k.tag('Knockout!', 5.4, 3.3, { color: '#ff4f7b', ink: '#fff' }); });
const solo = beats(7, 4.2, (k, b) => {
  floor(k, b); const ready = b >= 3, hit = b > 4.1; k.pill(0.3, 3.1, 3.4, 0.4, 0.2, INK); k.pill(0.3, 3.1, Math.max(0.4, 3.4 * (hit ? 0 : ramp(b, 0, 3))), 0.4, 0.2, HOT); k.say(hit ? 'Used' : ready ? 'Solo ready' : 'Groove', 4.1, 3.3, { align: 'left', color: HOT });
  if (b > 4 && b < 4.7) { k.line(2, 1.5, 5, 1.5, `rgba(255,225,77,${1 - ramp(b, 4, 4.7)})`, 0.6); k.line(2, 1.5, 5, 1.5, `rgba(255,255,255,${1 - ramp(b, 4, 4.7)})`, 0.2); }
  who(k, 0, { x: 1, y: 1 }, b, { face: { x: 1, y: 0 }, solo: ready && !hit }); who(k, 1, at(b, [0, 4, 1], [4, 6, 1]), b, { face: { x: -1, y: 0 }, block: b > 3.9 && b < 4.5, hearts: hit ? 1 : 3, sad: hit });
});
const clash = beats(5, 2.2, (k, b) => { floor(k, b); const p = at(b, [0, 3, 1], [2, 2, 1]), q = at(b, [0, 4, 1], [2, 5, 1]); fist(k, p, 1, b, 2, 0.5); fist(k, q, -1, b, 2, 0.5); who(k, 0, p, b, { face: { x: 1, y: 0 }, hearts: 3 }); who(k, 1, q, b, { face: { x: -1, y: 0 }, hearts: 3 }); if (b > 2) k.tag('Clash! Nobody is hurt', 3.5, 3.3); });
/** The real floor rules, on the first song's small floor. */
const section = (form: G.Form, n: number): Picture => {
  const f = G.floorFor(0, 9, 7), rings = G.turning(f), from = form === 'drop' ? 4 : form === 'spin' ? 3 : 0;
  return { view: [-1.95, -0.15, 12.9], loop: n * BEAT, still: 3.2 * BEAT, draw(k, t) {
    const b = from + t / BEAT, h = G.hazards(f, form, Math.floor(b), 3), count = Math.floor(b) % 4, live = G.isLive(form, Math.floor(b));
    k.box(-3, -2, 20, 14, '#2a1f36');
    f.pads.forEach((solid, c) => {
      const x = c % f.w, y = Math.floor(c / f.w), ring = rings.find(r => r.includes(c));
      if (!solid || h.gone.has(c)) { k.pill(x + 0.05, y + 0.05, 0.9, 0.9, 0.14, '#0b0710'); return; }
      pad(k, x, y, form === 'spin' && ring ? '#2e5560' : '#4b3f5c', h.hot.has(c) ? `rgba(255,251,224,${1 - (b % 1)})` : h.warn.has(c) ? form === 'drop' ? `rgba(255,79,123,${0.2 + count * 0.15})` : `rgba(255,225,77,${0.2 + count * 0.18})` : live && (x + y) % 2 ? `rgba(139,150,255,${pulse(b) * 0.4})` : '');
      if (form === 'drop' && h.warn.has(c)) for (const o of [0.2, 0.5]) k.line(x + o, y + 0.85, x + o + 0.35, y + 0.15, '#ff4f7b', 0.1);
      if (form === 'strobe' && h.warn.has(c)) k.say(String(3 - count), x + 0.5, y + 0.5, { size: 3.4, color: INK, edge: null });
      if (form === 'spin' && ring) { const to = ring[(ring.indexOf(c) + 1) % ring.length], a = Math.atan2(Math.floor(to / f.w) - y, (to % f.w) - x); k.g.save(); k.g.translate(x + 0.5, y + 0.5); k.g.rotate(a); k.line(-0.1, -0.16, 0.1, 0, '#35c9c0', 0.08); k.line(-0.1, 0.16, 0.1, 0, '#35c9c0', 0.08); k.g.restore(); }
    });
    for (let i = 0; i < 4; i++) { k.disc(-1.1, 1.4 + i * 1.3, 0.4, i === count ? (G.isLive(form, i) ? HOT : '#8b7d9b') : '#15101c'); k.say(String(i + 1), -1.1, 1.4 + i * 1.3, { size: 3, color: i === count ? INK : '#8b7d9b', edge: null }); }
    if (form === 'spin') { const turns = Math.floor(b / 4), ride = (c: number) => { for (let i = 0; i < turns; i++) c = G.carried(f, c); return c; }; for (const [c, color] of [[12, 0], [5 * 9 + 4, 1]] as const) { const p = ride(rings.some(r => r.includes(c)) ? c : 4), q = { x: p % 9, y: Math.floor(p / 9) }; who(k, color, q, b); } }
    else { who(k, 0, { x: 4, y: 3 }, b); if (form === 'break') { fist(k, { x: 4, y: 3 }, 1, b, 2); who(k, 1, at(b, [0, 5, 3], [2, 6, 3]), b, { hearts: b > 2.1 ? 1 : 3 }); } }
  } };
};

export function tutorial(s: G.Settings): Tutorial {
  const hearts = `${s.hearts} hearts`;
  const songs: Picture = { view: [0, 0, 16], loop: 4, still: 1, draw(k) {
    k.box(0, 0, 16, 9, '#2a1f36'); k.say('Your song, section by section', 8, 1.4, { size: 5 });
    const tint: Record<G.Form, string> = { check: '#a79bb8', open: '#ff8a4d', spin: '#35c9c0', break: '#8b96ff', strobe: '#ffe14d', drop: '#ff4f7b' }, song = s.song ? s.song - 1 : 0, n = s.length + 1, rows = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) { const f = G.formOf(song, i, s), x = 0.8 + (i % 3) * 4.9, y = 2.3 + Math.floor(i / 3) * (5.8 / rows); k.pill(x, y, 4.6, 5.2 / rows, 0.3, tint[f]); k.say(G.FORMS[f].name, x + 2.3, y + 2.6 / rows, { size: 4.2, color: INK, edge: null }); }
    k.say(s.song ? BRAWLS[song].name : 'Every song is different', 8, 8.7, { size: 3, color: '#b9a9c9' });
  } };
  const win: Picture = { view: VIEW, loop: 4, still: 1, draw(k, t) { const b = t / BEAT; floor(k, b); ([[0, 5, 'You'], [1, 3, 'Ana'], [2, 2, 'Ben']] as const).forEach(([c, n, name], i) => { who(k, c, { x: 1 + i * 2, y: 1 }, b, { name, sad: !!i }); k.tag(s.win ? (i ? 'Out' : '2 lives left') : `${n} knockouts`, 1.5 + i * 2, 2.8, { size: 3.4, color: i ? '#fff1d8' : HOT }); }); } };
  return {
    goal: `You fight on a drum machine, **in time with the music**. If you press a move on the beat, it happens. If you press off the beat, you trip. ${s.win ? `Everyone has ${G.LIVES} lives. The last player still in the game wins.` : 'When the song ends, the player with the most knockouts wins.'}`,
    controls: [['Step or shove', '[W] [A] [S] [D]'], ['Strike', 'Arrow keys'], ['Block', '[Space]'], ['Rest', 'Press nothing'], ['Controller', 'Use the D-pad or left stick to step. Press [Y] [B] [A] [X] to strike in that direction. Press a bumper or trigger to block.'], ['Touch', 'Tap a side of the left pad to step. Tap a side of the right pad to strike. Tap [Block] to block.'], ['Shift your beat', 'Use the square bracket keys. Do this if your presses feel right but the game counts them as early or late.']],
    chapters: [
      { title: 'The beat', steps: [
        { title: 'One move per beat', text: `On every beat, marks slide in and meet in the middle. A green ring closes on your fighter at the same moment. Press within ${s.timing / 1000} seconds of that moment. If you press off the beat, you trip and lose that beat. Pressing nothing is always safe.`, picture: timing },
        { title: 'Step', text: 'Press [W] [A] [S] [D] to hop one pad. Everyone’s moves happen at the same time. If two players try to hop to the same pad, both stay where they are.', picture: step },
        { title: 'Soundcheck', text: 'The first part of the song is practice. Nobody gets hurt. Your presses may always be a little early or a little late. Bluetooth can cause this. If that happens, the game moves your beat to fit you. It does this by itself.', picture: check },
      ] },
      { title: 'Fighting', steps: [
        { title: 'Strike', text: 'Press an arrow key to hit the next pad in that direction. A hit takes one heart from the player on that pad. It also knocks them back one pad.', picture: strike },
        { title: 'Shove', text: 'If you step into a player who stays where they are, you shove them back one pad. A shove does no damage, but it can push them off the floor.', picture: shove },
        { title: 'Block', text: 'Press [Space] to block. A block stops a normal strike from any side. The player who struck is dazed and misses the next beat. You can’t block two beats in a row.', picture: block },
        { title: 'What beats what', text: '**Strike beats shove:** the player who shoves is hit before they reach you. **Shove beats block:** the player who blocks is pushed and dazed. **Block beats strike:** the player who strikes is dazed.', picture: wheel },
        { title: 'Clash', text: 'If two players strike each other on the same beat, both bounce back and nobody is hurt.', picture: clash },
        { title: 'Knock them off', text: `You have ${hearts}. If you lose them all, you are knocked out. But **if you fall off the floor, you are knocked out right away**. The player who last hit or pushed you gets the knockout.${s.win ? '' : ` You come back after ${G.BACK} beats. Then nothing can hurt you for a few more beats, or until you strike.`}`, picture: edge },
        { title: 'Earn a solo', text: `Moves you make on the beat build groove. Each move adds 1, or 2 if your timing is perfect. At ${G.SOLO} groove, your next strike is a solo. A solo reaches 3 pads and goes through blocks. It takes 2 hearts and knocks players back 2 pads. Resting costs 1 groove. If you trip, you lose all your groove.`, picture: solo },
      ] },
      ...(s.arena ? [{ title: 'The song changes the floor', steps: [
        { title: 'Sections', text: `A song has a soundcheck and then ${s.length} sections. The bar along the top shows where you are in the song. The game tells you what the next section is just before it starts.`, picture: songs },
        { title: 'Turntable', text: 'Two rings of pads turn one step on every beat 1. They carry anyone who is standing on them. The arrows show which way they turn.', picture: section('spin', 12) },
        { title: 'Half-time', text: 'Only beats 1 and 3 count. Every hit takes twice as many hearts. If you press on beat 2 or 4, you trip.', picture: section('break', 8) },
        { title: 'Light show', text: 'Marked lanes count down and fire on beat 4. If you are in a lane when it fires, you lose a heart.', picture: section('strobe', 8) },
        { title: 'The drop', text: 'Striped pads fall away on the next beat 1. The outside pads fall first. Don’t stand on a striped pad. The floor comes back when the section ends.', picture: section('drop', 16) },
      ] }] : []),
      { title: 'Winning', steps: [{ title: s.win ? 'Last one standing' : 'Most knockouts', text: s.win ? `You have ${G.LIVES} lives. If you lose them all, you are out. If the song ends first, the player with the most lives left wins. If that is a tie, the player with the most knockouts wins. If that is also a tie, the player with the fewest falls wins.` : 'When the song ends, the player with the most knockouts wins. If there is a tie, the player who was knocked out fewer times wins.', picture: win }] },
    ],
    tips: ['Don’t press buttons fast without thinking. Every press that is off the beat costs you a beat.', 'Near an edge, a shove is as dangerous as a strike.', 'Gold sparks circling a player mean their solo is ready. Don’t stand in a straight line with them.', 'You get the knockout if a player falls within 8 beats of your last hit or shove.'],
  };
}
