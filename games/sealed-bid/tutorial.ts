import * as G from './rules.ts';
import { ICONS, PINCH } from './icons.ts';
import { COLORS } from '../../shared/protocol.ts';
import { ramp, type Kit, type Picture, type Tutorial } from '../../shared/client/tutorial.ts';

const CARD = '#f3e0b5', DARK = '#2a1520', VIEW: Picture['view'] = [0, 0, 160], ink = { color: DARK, edge: null };
const images = new Map<string, HTMLImageElement>();
function image(k: Kit, svg: string, x: number, y: number, size: number) {
  let i = images.get(svg);
  if (!i) { images.set(svg, (i = new Image(120, 120))); i.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" ')); }
  if (i.complete && i.naturalWidth) k.g.drawImage(i, x - size / 2, y - size / 2, size, size);
}
const icon = (k: Kit, kind: G.Kind, x: number, y: number, size = 16) => image(k, ICONS[kind], x, y, size);
function wall(k: Kit) { k.box(0, 0, 160, 90, '#3a1830'); for (let i = 0; i < 8; i++) k.box(10 + i * 20, 0, 10, 90, '#2a102480'); }
/** A crate's slots. Without a kind they are shut. */
function slot(k: Kit, x: number, y: number, o: { kind?: G.Kind; text?: string; mine?: boolean; dim?: boolean } = {}) {
  k.pill(x - 13, y - 17, 26, 34, 2, o.kind ? CARD : '#5d381c', o.mine ? '#ffd56b' : DARK, o.mine ? 2 : 1);
  if (o.kind) { icon(k, o.kind, x, y - 5); if (o.text) k.say(o.text, x, y + 10, { ...ink, size: 3.6 }); if (o.dim) k.line(x - 10, y + 12, x + 10, y - 12, '#c22f35', 2); } else k.say('?', x, y, { size: 9, color: '#e8c795', edge: null });
}
function crate(k: Kit, y = 45, h = 48) { k.pill(8, y - h / 2, 144, h, 3, '#b27a45', '#7e4f28', 3); for (let i = 1; i < 3; i++) k.line(10, y - h / 2 + (h * i) / 3, 150, y - h / 2 + (h * i) / 3, '#7e4f2866', 1); }
function person(k: Kit, x: number, y: number, color: number, name: string) { k.disc(x, y, 5.4, DARK); k.disc(x, y, 4.4, COLORS[color]); k.say(name, x, y + 10, { size: 4 }); }
function envelope(k: Kit, x: number, y: number, text: string, o: { out?: boolean; win?: boolean } = {}) {
  k.pill(x - 14, y - 9, 28, 18, 1, o.out ? '#8d7a68' : '#e9cf97', o.win ? '#ffd56b' : DARK, o.win ? 2.2 : 1);
  if (!text) { k.line(x - 14, y - 9, x, y + 1, DARK, 1); k.line(x + 14, y - 9, x, y + 1, DARK, 1); k.disc(x, y + 1, 4, '#b3202c'); } else k.say(text, x, y, { ...ink, size: 6 });
  if (o.out) k.line(x - 12, y, x + 12, y, '#c22f35', 1.6);
}

export function tutorial(s: G.Settings): Tutorial {
  const wreck: Picture = { view: VIEW, loop: 4, still: 1, draw(k, t) {
    wall(k); crate(k, 56, 46); for (let i = 0; i < 5; i++) slot(k, 24 + i * 28, 58, s.gap && !i ? { kind: 'metal', text: '$25' } : {});
    image(k, PINCH, 20, 18, 30); k.bubble(`What’s in it? Place your bids!`, 98, 20 + Math.sin(t * 3) * 0.5, 4); if (s.gap) k.tag('Everyone sees this one', 40, 84);
  } };
  const peek: Picture = { view: VIEW, loop: 5, still: 3, draw(k, t) {
    wall(k); crate(k, 36, 44); const n = [0, 1, 2];
    for (let i = 0; i < 5; i++) slot(k, 24 + i * 28, 36, i === 2 && t > 0.8 ? { kind: 'china', text: '$35', mine: true } : s.gap && !i ? { kind: 'metal', text: '$25' } : {});
    n.forEach(i => { const x = 52 + i * 28; person(k, x, 72, i, ['Ana', 'You', 'Ben'][i]); k.arrow(x, 65, x, 58, COLORS[i]); });
    if (t > 0.8) k.tag('Only you see it', 80, 8);
  } };
  const claim: Picture = { view: VIEW, loop: 6, still: 4.5, draw(k, t) {
    wall(k); person(k, 30, 70, 0, 'Ana'); person(k, 80, 70, 1, 'You'); person(k, 130, 70, 2, 'Ben');
    if (t < 2.4) { k.say('You saw', 80, 12); slot(k, 80, 36, { kind: 'china', text: '$35', mine: true }); }
    else { k.bubble('Metal!', 30, 62, 3.6); k.bubble('Moths, sorry!', 80, 62, 3.6); k.bubble('Just junk', 130, 62, 3.6); if (t > 3.6) { k.tag('Lie', 80, 36, { color: '#c92f35', ink: '#fff' }); k.say('Everyone hears them at once', 80, 14, { size: 4.6 }); } }
  } };
  const kinds: Picture = { view: VIEW, loop: 4, still: 1, draw(k) {
    wall(k);
    G.KINDS.forEach((kind, i) => { const x = 14 + i * 22; k.pill(x - 10, 24, 20, 44, 2, i < 3 ? CARD : kind === 'junk' ? '#ddd2c0' : '#f0b9a8', DARK, 1); icon(k, kind, x, 38, 15); k.say(kind === 'junk' ? 'Junk' : kind[0].toUpperCase() + kind.slice(1), x, 52, { ...ink, size: 3.4 }); k.say(i < 3 ? '$10–40' : kind === 'junk' ? '$0' : `Ruins`, x, 58, { ...ink, size: 2.9 }); if (i > 3) k.say(G.RUINS[kind]!, x, 62.5, { ...ink, size: 2.9 }); });
    k.say('Treasure', 36, 14, { size: 5 }); k.say('Pests', 124, 14, { size: 5, color: '#ff9c86' });
  } };
  const bid: Picture = { view: VIEW, loop: 4, still: 2, draw(k, t) {
    wall(k); const u = ramp(t, 0.4, 1.8), n = 5 + Math.round(u * 7) * 5;
    k.say('Your bid', 80, 14, { size: 5 }); k.pill(26, 34, 108, 5, 2.5, DARK); k.pill(26, 34, 8 + 46 * u, 5, 2.5, '#e9b53c'); k.disc(34 + 46 * u, 36.5, 5, '#fff6e6');
    k.say(`$${n}`, 80, 56, { size: 10 }); k.pill(58, 68, 44, 14, 4, t > 2.4 ? '#7d151d' : '#c92f35'); k.say(t > 2.4 ? 'Sealed' : `Seal $${n}`, 80, 75, { size: 5, edge: null }); k.mouse(t < 2 ? 34 + 46 * u : 92, t < 2 ? 37 : 76, t > 0.4 && (t < 1.8 || (t > 2.3 && t < 2.6)));
  } };
  const cancel: Picture = { view: VIEW, loop: 6, still: 4, draw(k, t) {
    wall(k);
    ([['Ana', '$45'], ['You', '$30'], ['Ben', '$45'], ['Cy', '$20']] as const).forEach(([name, b], i) => { const x = 22 + i * 38.6; person(k, x, 62, [0, 1, 2, 5][i], name); envelope(k, x, 36, t > 1 ? b : '', { out: t > 2.4 && b === '$45', win: t > 3.6 && i === 1 }); });
    if (t > 2.4) k.tag(t < 3.6 ? 'Matching bids cancel out' : 'So you win, and pay $30', 80, 13, { size: 4.6 });
  } };
  const open: Picture = { view: VIEW, loop: 6, still: 5, draw(k, t) {
    wall(k); crate(k, 40, 46); const all: [G.Kind, string][] = [['metal', '$25'], ['cloth', '$20'], ['china', '$35'], ['junk', '$0'], ['goat', 'Goat']];
    all.forEach(([kind, text], i) => slot(k, 24 + i * 28, 40, t > 0.6 + i * 0.7 ? { kind, text, dim: kind === 'china' && t > 4.3 } : {}));
    k.say(t < 4.3 ? 'You paid $30. Let’s see…' : 'The goat breaks the china. You keep $45.', 80, 78, { size: 4.6 });
  } };
  const ruin: Picture = { view: VIEW, loop: 5, still: 3.6, draw(k, t) {
    wall(k); k.say('What you already own', 46, 12, { size: 4.4 }); k.say('New crate', 126, 12, { size: 4.4 });
    const bad = t > 2.4; slot(k, 18, 44, { kind: 'cloth', text: '$40', dim: bad }); slot(k, 46, 44, { kind: 'metal', text: '$30' }); slot(k, 74, 44, { kind: 'cloth', text: '$15', dim: bad }); slot(k, 126, 44, { kind: 'moths', text: 'Moths', mine: true });
    if (t > 1.2) k.arrow(110, 44, 91, 44, '#ff9c86'); if (bad) k.tag('$55 of cloth ruined', 60, 76, { size: 5, color: '#c92f35', ink: '#fff' });
  } };
  const total: Picture = { view: VIEW, loop: 4, still: 1, draw(k) {
    wall(k); k.pill(14, 12, 132, 66, 4, CARD, '#b89458', 2);
    ([['Money left', '$55'], ['Cloth', '$20'], ['Metal', '$85'], ['China, broken', '$0'], ['Total', '$160']] as const).forEach(([a, b], i) => { const y = 21 + i * 12; if (i === 4) k.line(22, y - 6, 138, y - 6, DARK, 0.8); k.say(a, 26, y, { ...ink, align: 'left', size: i === 4 ? 5.4 : 4.4 }); k.say(b, 134, y, { ...ink, align: 'right', size: i === 4 ? 5.4 : 4.4 }); });
  } };
  return {
    goal: `Over ${s.crates} crates, buy treasure for less than it’s worth, and talk other people out of it. **Whoever has the most money plus treasure at the end wins.**`,
    controls: [['Say what you saw', 'Click or tap one of the seven kinds'], ['Bid', 'Drag the slider or press [−] and [+], then Seal'], ['Skip a crate', 'Pass'], ['Move on', 'Next crate, when you’re ready'], ['Keyboard', '[Tab] moves between buttons, [Enter] presses one, arrow keys move the slider'], ['Controller', 'Stick moves between buttons, [A] presses one, [LB] and [RB] change your bid']],
    chapters: [
      { title: 'Each crate', steps: [
        { title: 'A mystery crate arrives', text: `It holds ${s.gap ? 'one item everyone can see, and ' : ''}3 to 5 hidden ones, depending on how many of you there are. You start with $${s.money} and earn $${G.WAGES} before every crate after the first.`, picture: wreck },
        { title: 'You peek at one item', text: 'Everyone gets a secret look at one hidden item. You each see a different one, until there are more people than items.', picture: peek },
        { title: 'Tell everyone what you saw', text: 'Pick a kind to announce. It can be the truth or a lie, and lying costs nothing. Your own treasure could be “moths” to scare people off, and a goat could be “china” to lure them in. All claims are read out together.', picture: claim },
        { title: 'Bid in secret', text: `Bid any multiple of $${G.STEP} you can afford, or pass. Run out of time and you pass.`, picture: bid },
        { title: 'Matching bids cancel out', text: 'This is the rule to remember. If two people bid the same, **both** are struck out. The highest bid left wins, and pays what it bid. Nobody else pays anything.', picture: cancel },
        { title: 'The crate opens', text: 'The winner gets everything in it, good and bad. You also find out who lied. If nobody wins, the crate goes back in the sea.', picture: open },
      ] },
      { title: 'What’s inside', steps: [
        { title: 'Seven kinds of thing', text: 'Cloth, metal and china are **treasure**, worth $10 to $40 each. Junk is worth nothing. Moths, brine and goats are **pests**.', picture: kinds },
        { title: 'Pests ruin what you own', text: '**Moths** eat cloth, **brine** rusts metal, **goats** break china. A pest ruins everything you have of its kind, from this crate and every earlier one. Then it leaves, so treasure you buy later is safe.', picture: ruin },
        { title: 'Counting up', text: 'Your score is the money you still have plus your unruined treasure. Unspent money is worth just as much as treasure.', picture: total },
      ] },
    ],
    tips: ['An unusual amount is safer than an obvious one. Everybody thinks of $50.', 'Own a lot of one material? Crates with its pest are far more dangerous to you than to anyone else.', 'Watch what people own. Someone with no china has no reason to fear a goat.', 'Everyone’s money is on show, so you know the most each person can bid.', `Each step takes up to ${s.time} seconds, and moves on early once everyone has chosen.`],
  };
}
