import * as G from './rules.ts';
import { COLORS } from '../../shared/protocol.ts';
import { ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const VIEW: Picture['view'] = [0, 0, 160], PAPER = '#f4ead6', INK = '#241a12', TINT = ['#f2a93b', '#7fc6e8', '#e8865a', '#b9a2f0'], dark = { color: INK, edge: null };
const back = (k: Kit, water = 0) => { k.box(0, 0, 160, 90, '#16243a'); if (water) { k.box(0, 90 - water * 0.9, 160, 90, '#2f7f9a66'); k.box(0, 90 - water * 0.9, 160, 1, '#6fc0d8'); } };
const person = (k: Kit, x: number, y: number, c: number, name: string) => { k.disc(x, y, 5.6, '#0c1626'); k.disc(x, y, 4.6, COLORS[c]); k.say(name, x, y + 9.5, { size: 3.8 }); };
function book(k: Kit, x: number, y: number, w: number, lines: string[], hot = -1) {
  k.pill(x, y, w, 8 + lines.length * 8, 2, PAPER, '#b9a582', 1); k.line(x + w / 2 - 6, y + 2.2, x + w / 2 + 6, y + 2.2, '#b9a582', 1);
  lines.forEach((l, i) => { if (i === hot) k.box(x + 2, y + 5 + i * 8, w - 4, 7, '#ffe08a'); k.say(l, x + 4, y + 8.7 + i * 8, { ...dark, align: 'left', size: 3.1 }); });
}
function caller(k: Kit, x: number, y: number, w: number, name: string, text: string, left = 1) {
  k.pill(x, y, w, 24, 2.5, '#3b2314', '#5d3a22', 1); k.disc(x + 7, y + 10, 4, '#f2b23b'); k.disc(x + 7, y + 10, 2, '#fff2c4');
  k.say(name, x + 14, y + 6.5, { align: 'left', size: 3.4, edge: null, color: '#f0c04a' }); k.say(text, x + 14, y + 14, { align: 'left', size: 3.1, edge: null });
  k.box(x + 1, y + 21, (w - 2) * left, 2, left < 0.3 ? '#ff7a59' : '#8ed04b');
}
const house = (k: Kit, x: number, y: number, name: string, on = '') => { k.pill(x, y, 46, 14, 2, '#3b2314', on || '#5d3a22', on ? 1.4 : 1); k.disc(x + 7, y + 7, 3.4, '#d9a94a'); k.disc(x + 7, y + 7, 1.8, '#0d0805'); k.say(name, x + 13, y + 7.3, { align: 'left', size: 3.2, edge: null }); };
function cords(k: Kit, y: number, state: string[]) {
  k.pill(8, y, 144, 18, 3, '#5d3a22');
  state.forEach((s, i) => { const x = 12 + i * 35; k.pill(x, y + 3, 31, 12, 2, '#3b2314', s && s !== 'dead' ? TINT[i] : undefined, 1); k.g.globalAlpha = s === 'dead' ? 0.35 : 1; k.disc(x + 6, y + 9, 4, TINT[i]); k.say(G.CORDS[i][0], x + 6, y + 9.3, { ...dark, size: 3 }); k.say(s === 'dead' ? 'Gone' : s || 'Free', x + 11.5, y + 9.3, { align: 'left', size: 2.6, edge: null }); k.g.globalAlpha = 1; });
}
const cable = (k: Kit, x1: number, y1: number, x2: number, y2: number, c: string) => { for (const [s, w] of [['#0b1220', 3], [c, 1.8]] as const) { k.g.strokeStyle = s; k.g.lineWidth = w; k.g.lineCap = 'round'; k.g.beginPath(); k.g.moveTo(x1, y1); k.g.bezierCurveTo(x1, y1 - 16, x2, y2 + 16, x2, y2); k.g.stroke(); } };

const desk: Picture = { view: VIEW, loop: 4, still: 1, draw(k) {
  back(k); cords(k, 4, ['', '', '', '']);
  for (const [x, t, c] of [[4, 'Your headset', '#5d3a22'], [56, 'Your houses', '#5d3a22'], [108, 'Your notebook', PAPER]] as const) { k.pill(x, 28, 48, 56, 3, c); k.say(t, x + 24, 35, { size: 3.6, edge: null, color: c === PAPER ? INK : '#fff' }); }
  k.pill(8, 42, 40, 18, 2, '#3b2314'); k.disc(14, 49, 3, '#f2b23b'); k.say('The vicar', 20, 48, { align: 'left', size: 3, edge: null }); k.box(9, 57, 30, 2, '#8ed04b');
  house(k, 58, 42, 'Juniper'); house(k, 58, 59, 'Nutmeg'); ['Otto keeps bees', 'Ivy lives at', 'Nutmeg', 'Greta and Otto', 'are twins'].forEach((l, i) => k.say(l, 112, 44 + i * 7, { ...dark, size: 2.9, align: 'left' }));
  k.say('Callers', 28, 78, { size: 3.4 }); k.say('Where they live', 80, 79, { size: 3.4 });
} };
const talk: Picture = { view: VIEW, loop: 6, still: 5, draw(k, t) {
  back(k); ([['Ana', 0], ['You', 1], ['Ben', 2]] as const).forEach(([n, c], i) => { const x = 28 + i * 52; person(k, x, 34, c, n); book(k, x - 25, 52, 50, [['Otto keeps bees', 'Ivy mends clocks'], ['Greta cuts hair', 'Ivy: Nutmeg'], ['Otto lives at Inkwell', 'Greta and Ivy are twins']][i].slice(0, 2).map(s => s.replace('Otto lives at Inkwell', 'Otto: Inkwell').replace('Greta and Ivy are twins', 'Greta, Ivy: twins'))); });
  k.bubble(t < 2 ? 'Who keeps bees?' : t < 4 ? 'Otto does!' : 'He’s at Inkwell', [80, 28, 132][Math.floor(t / 2)], 27, 4);
} };
const chain: Picture = { view: VIEW, loop: 8, still: 7.5, draw(k, t) {
  back(k); caller(k, 6, 4, 148, 'A night nurse', '“Please, hurry. Get me whoever I buy my honey from!”');
  const rows: [string, string, number][] = [['Honey → who keeps bees?', 'Otto keeps bees', 1], ['Where does Otto live?', 'Otto lives at Inkwell', 3], ['Who has that house?', 'Ben does', 5]];
  rows.forEach(([q, a, n], i) => { if (t < n - 0.6) return; const y = 38 + i * 18; k.say(q, 8, y, { align: 'left', size: 3.7, color: '#f0c04a' }); if (t > n) { k.pill(92, y - 6, 62, 12, 2, PAPER); k.say(a, 123, y + 0.3, { ...dark, size: 3.5 }); k.mark(true, 90, y, 4); } });
} };
const plug: Picture = { view: VIEW, loop: 7, still: 3.6, draw(k, t) {
  back(k); const a = t > 1.4, b = t > 3, ring = t > 3 && t < 4.4, on = t >= 4.4;
  cords(k, 4, ['', on ? 'In use' : ring ? 'Ringing' : a ? 'Caller on' : '', '', '']);
  k.say('Your screen', 38, 72, { size: 3.8 }); k.say('Ben’s screen', 122, 72, { size: 3.8 }); k.line(80, 32, 80, 88, '#ffffff33', 0.6);
  caller(k, 6, 44, 66, 'A night nurse', '“…my honey from!”', on ? 1 : 0.7); house(k, 98, 48, 'Inkwell', b ? TINT[1] : '');
  if (a) cable(k, 13, 54, 56, 20, TINT[1]); if (b) cable(k, 105, 55, 66, 20, TINT[1]);
  if (t < 1.4) k.mouse(t < 0.8 ? 40 : 62, t < 0.8 ? 56 : 13, t > 0.5 && t < 0.8); if (t > 1.6 && !b) k.mouse(t < 2.3 ? 125 : 62, t < 2.3 ? 56 : 13, t > 2 && t < 2.3);
  k.tag(on ? 'Put through! Water goes down' : ring ? 'Ringing…' : a ? '“It’s on Bottle!”' : 'Pick a caller, then a cord', 80, 83, on ? { color: '#8ed04b', size: 4.4 } : { size: 4.4 });
} };
const water = (what: string, n: number, color: string): Picture => ({ view: VIEW, loop: 3.6, still: 2, draw(k, t) { const u = ramp(t, 0.8, 1.6), level = 34 + n * u; back(k, level); k.say(`Flood ${Math.round(level)}%`, 80, 14, { size: 6 }); k.tag(what, 80, 38, { size: 5 }); if (u) k.say(`${n > 0 ? '+' : '−'}${Math.abs(n)}%`, 80, 58, { size: 10, color }); } });
const ask = (label: string, text: string, note: string): Picture => ({ view: VIEW, loop: 4, still: 1, draw(k) { back(k); k.say(label, 80, 10, { size: 4.8, color: '#f0c04a' }); caller(k, 6, 20, 148, 'The judge', text, 0.7); note.split('|').forEach((n, i) => { k.pill(22, 51 + i * 13, 116, 11, 2, PAPER); k.say(n, 80, 56.8 + i * 13, { ...dark, size: 3.7 }); }); } });
const moved: Picture = { view: VIEW, loop: 5, still: 3, draw(k, t) { back(k); person(k, 36, 22, 0, 'Ana'); book(k, 8, 44, 60, ['Otto lives at Inkwell']); if (t > 1.2) { k.line(10, 53, 66, 53, '#c22f35', 1); person(k, 122, 22, 2, 'Ben'); k.pill(92, 44, 60, 24, 2, '#e8d7ac', '#c4ab72', 1); k.say('Moved tonight', 97, 50, { align: 'left', color: '#7d2d14', edge: null, size: 3.2 }); k.say('Otto has gone', 97, 57, { ...dark, align: 'left', size: 3.1 }); k.say('to Paddock', 97, 63, { ...dark, align: 'left', size: 3.1 }); k.mark(true, 150, 68, 5); } k.say('The newest slip is right', 80, 82, { size: 4.4 }); } };
const crossed: Picture = { view: VIEW, loop: 5, still: 3, draw(k, t) { back(k); k.say('Your headset', 80, 6, { size: 3.6 }); caller(k, 6, 11, 148, 'The judge', '“No time to explain. Get me the locksmith, I mean…”', 0.7); if (t > 1) { k.say('Ana’s headset', 80, 44, { size: 3.6 }); k.pill(6, 50, 148, 24, 2, '#1d3a50', '#8fc9e6', 1); k.say('Crossed wire: The judge, on someone’s line', 12, 57, { align: 'left', size: 3.3, edge: null, color: '#b9e0f2' }); k.say('“…no, not them! I want their twin!”', 12, 66, { align: 'left', size: 3.6, edge: null }); } } };
const sunk: Picture = { view: VIEW, loop: 4, still: 2.4, draw(k, t) { back(k, 60); cords(k, 24, ['', t > 1 ? 'dead' : '', '', t > 2 ? 'dead' : '']); k.say('Fewer cords, more callers', 80, 64, { size: 5 }); } };
const dawn: Picture = { view: VIEW, loop: 4, still: 3, draw(k, t) { const u = ramp(t, 0.2, 2.6); back(k); k.box(0, 0, 160, 90, `rgba(242,150,80,${u * 0.55})`); k.disc(80, 92 - u * 40, 18, '#ffd56b'); k.box(0, 70, 160, 20, '#2f7f9a'); k.say(G.hour(u), 80, 18, { size: 9 }); if (u === 1) k.tag('Dawn! Everyone wins', 80, 38, { size: 5 }); } };

export function tutorial(s: G.Settings): Tutorial {
  return {
    goal: `A co-op game of talking. You all run one telephone exchange while a dam fails. Put callers through until dawn, ${s.length / 60} minutes away. **If the flood reaches 100%, everyone loses.**`,
    controls: [['Before you start', 'Get everyone on a voice call'], ['Plug in', 'Click or tap a caller or one of your houses, then a cord'], ['Pick a cord by key', 'Press its first letter: [A] for Anchor, [B] for Bottle…'], ['Unplug', 'Pull'], ['Cancel', '[Esc], or pick the same one again'], ['Controller', 'Stick moves, [A] picks, [B] cancels, right stick scrolls your notebook']],
    chapters: [
      { title: 'Your desk', steps: [
        { title: 'Four things on screen', text: 'The **cords** along the top are shared by everyone. The other three are yours alone: your **headset** (callers waiting on you), your **houses** (the sockets you can reach), and your **notebook** (gossip nobody else has).', picture: desk },
        { title: 'Nobody has the whole picture', text: 'Who lives where, who does what, and who knows whom are split between everyone’s notebooks. Read yours in the first 20 seconds, then ask for what you’re missing out loud.', picture: talk },
      ] },
      { title: 'Putting a call through', steps: [
        { title: '1. Work out who they want, and where', text: 'Read the caller’s words out. Between you, find the person they mean, then the house that person lives in, then who has that house on their board.', picture: chain },
        { title: '2. Plug both ends into one cord', text: 'Agree on a free cord. You plug the **caller** into it, and whoever has the **house** plugs the house into the same one. It’s nearly always two different people. It rings, and if the house is right, they’re through.', picture: plug },
      ] },
      { title: 'The flood', steps: [
        { title: 'A caller gives up', text: `Every caller’s bar runs down. Lose one and the water rises ${G.LOST}%. This is the expensive mistake.`, picture: water('Caller lost', G.LOST, '#ff9d82') },
        { title: 'Wrong number', text: `Connect them to the wrong house and the water rises ${G.WRONG}%. Both ends come unplugged, but the caller is still waiting, so try again.`, picture: water('Wrong number', G.WRONG, '#ff9d82') },
        { title: 'Put through', text: `Every call you get right lowers the water ${G.THROUGH}%. The cord stays in use for ${G.TALK} seconds while they talk.`, picture: water('Put through', -G.THROUGH, '#8ed04b') },
      ] },
      { title: 'The night gets worse', steps: [
        { title: '1. Rain', text: 'Callers ask for people by name. Find the house and connect them.', picture: ask('10:00 PM', '“The bridge has gone. Get me Otto!”', 'Otto lives at Inkwell') },
        { title: '2. Wind', text: 'They start forgetting names, but remember what the person does.', picture: ask('11:40 PM', '“Please, hurry. Get me the locksmith!”', 'Otto cuts keys|Otto lives at Inkwell') },
        { title: '3. The river is up', text: 'Now they want someone’s twin, sweetheart, card partner or worst enemy. That’s one more step to look up.', picture: ask('1:10 AM', '“No time to explain. Get me Ivy’s twin!”', 'Ivy and Otto are twins|Otto lives at Inkwell') },
        ...(s.moves ? [{ title: 'People move house', text: 'From stage 3, people flee to other houses. The old directory still says the old address. One of you gets a “Moved tonight” slip, and the newest slip is always right. Say it out loud when you get one.', picture: moved }] : []),
        ...(s.crossed ? [{ title: '4. Crossed wires', text: 'A caller’s last words may come out on somebody else’s headset, and they can change who’s wanted. If your caller trails off with “I mean…”, ask who heard the rest. If you have a crossed wire, read it out.', picture: crossed }] : [{ title: '4. The dam is cracking', text: 'Calls come faster, and some ask for a relative of someone they can only describe.', picture: ask('3:00 AM', '“Please, hurry. Get me the twin of the locksmith!”', 'Ivy cuts keys|Ivy and Otto are twins|Otto lives at Inkwell') }]),
        { title: '5. The dam has gone', text: 'Up to two cords go underwater and can’t be used. Everything else keeps coming, faster.', picture: sunk },
        { title: 'Dawn', text: 'Hold out until 6:00 AM and you all win, whatever the water level.', picture: dawn },
      ] },
    ],
    tips: ['Say the caller’s name and how long they have left, so everyone knows which call is urgent.', 'When you go to answer, name the cord: “Inkwell is on Bottle.”', 'If your own headset is quiet, listen. Someone needs your notebook.', 'Leave people room to speak. Two callers read out at once helps nobody.', 'If someone drops out, their callers, houses and notes are shared out among the rest of you.'],
  };
}
