// Everything written over the mine: the bell, the cage's scales, who leads, what you carry, and the pay packets.
import * as G from './rules.ts';
import { oreSprite, paintMiner, paintOperator } from './folk.ts';
import { COLORS } from '../../shared/protocol.ts';

export const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
const show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; };
export const nth = (n: number) => ['', '1st', '2nd', '3rd'][n] ?? `${n}th`;

const heads = new Map<string, string>();
/** Somebody's face, as a picture. */
export function face(id: number, color: number) {
  const key = `${id},${color}`;
  let url = heads.get(key);
  if (!url) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 96;
    const g = cv.getContext('2d')!; g.translate(45, 66); g.scale(57, 57); g.beginPath(); g.rect(-1, -1.3, 2, 1.8); g.clip();
    paintMiner(g, { color: COLORS[color], who: id, face: 1, walk: 0, speed: 0, vy: 0, dig: false, dx: 0, dy: 0, climb: false, ram: false, stun: false, now: 0, still: true });
    heads.set(key, url = cv.toDataURL());
  }
  const i = document.createElement('img'); i.src = url; i.alt = ''; i.draggable = false;
  return i;
}
export const orePic = (kind: number) => { const i = document.createElement('img'); i.src = (icons[kind] ??= oreSprite(kind).toDataURL()); i.alt = G.ORE[kind]; i.draggable = false; return i; };
const icons: string[] = [];
export type Doom = { id: number; name: string; color: number; load: number; mine: boolean } | null;
export type Now = {
  v: G.View; myId: number; name: (id: number) => string; watching: boolean;
  cart: readonly number[] | null; load: number; sticks: number; aboard: boolean; cool: number;
  /** Whose cart would be cut, if we can see the carts. */
  doom: Doom; coach: string; touch: boolean; pad: boolean;
};

export class Hud {
  readonly root = el('div', 'lc-hud');
  private clock = el('b', 'lc-left'); private trip = el('span', 'lc-trip'); private state = el('span', 'lc-state');
  private fill = el('i', ''); private scale = el('b', 'lc-kg'); private riders = el('span', 'lc-riders'); private cage = el('div', 'lc-cage', el('div', 'lc-bar', this.fill), this.scale);
  private sign = el('div', 'lc-sign', this.trip, this.clock, this.state, this.cage, this.riders);
  private board = el('ol', 'lc-board');
  readonly map = document.createElement('canvas');
  private depth = el('span', 'lc-depth');
  private mapBox = el('div', 'lc-map', this.map, this.depth);
  private pile = el('div', 'lc-pile'); private kg = el('b', ''); private worth = el('span', 'lc-worth'); private gauge = el('i', ''); private tnt = el('span', 'lc-tnt'); private ram = el('span', 'lc-ram');
  private cart = el('div', 'lc-cart', this.pile, el('div', 'lc-gauge', this.gauge), el('div', 'lc-nums', this.kg, this.worth, this.tnt, this.ram));
  private opFace = document.createElement('canvas'); private opText = el('p', '');
  private op = el('div', 'lc-op', this.opFace, this.opText);
  private coach = el('div', 'lc-coach');
  private shout = el('div', 'lc-shout');
  private overNum = el('b', ''); private overWho = el('div', 'lc-who'); private overHow = el('p', ''); private overSec = el('div', 'lc-sec');
  private over = el('div', 'lc-over', el('strong', '', 'Too heavy!'), this.overNum, this.overSec, this.overWho, this.overHow);
  private slip = el('div', 'lc-slip'); private slipUntil = 0;
  private ledger = el('div', 'lc-ledger');
  private keys: Record<string, string> = {};
  private opUntil = 0; private shoutUntil = 0; private talk = 0;

  constructor(watching: boolean) {
    this.root.append(this.sign, this.board, this.mapBox, ...(watching ? [] : [this.cart, this.coach]), this.op, this.shout, this.over, this.slip, this.ledger);
    if (watching) this.root.classList.add('wide');
    this.map.ariaLabel = 'Map'; this.opFace.width = this.opFace.height = 120;
    this.slip.setAttribute('role', 'status'); this.over.setAttribute('role', 'alert');
    for (const e of [this.over, this.slip, this.ledger, this.op, this.shout, this.coach]) e.hidden = true;
  }
  private changed(what: string, key: string) { if (this.keys[what] === key) return false; this.keys[what] = key; return true; }

  /** The operator passes a remark. */
  say(s: string, now: number, secs = 4.5) { text(this.opText, s); this.op.hidden = false; this.opUntil = now + secs; this.talk = now + Math.min(2.2, 0.4 + s.length * 0.035); this.op.classList.remove('in'); void this.op.offsetWidth; this.op.classList.add('in'); }
  /** Big words across the middle. */
  call(s: string, color: string, now: number, small = '', secs = 2) {
    this.shout.replaceChildren(el('b', '', s), ...(small ? [el('span', '', small)] : []));
    this.shout.style.setProperty('--c', color); this.shout.hidden = false; this.shoutUntil = now + secs;
    this.shout.classList.remove('in'); void this.shout.offsetWidth; this.shout.classList.add('in');
  }
  /** Counts down in place, without starting over. */
  hush() { this.shout.hidden = true; }

  update(n: Now, now: number) {
    const { v } = n, c = v.cage, secs = Math.ceil(v.left), boarding = c.state === 'boarding', rush = boarding && v.left <= 6;
    const play = v.phase === 'play';
    show(this.sign, v.phase !== 'over' && !(c.state === 'overload' && (n.aboard || n.watching)));
    text(this.trip, v.phase === 'intro' ? 'Get ready' : c.state === 'rising' || c.state === 'unloading' ? `Trip ${c.state === 'unloading' && v.left ? v.trip - 1 : v.trip} of ${v.trips} done` : v.trip === v.trips ? 'Last trip!' : `Trip ${v.trip} of ${v.trips}`);
    text(this.clock, v.phase === 'intro' ? String(Math.max(1, secs)) : c.state === 'overload' ? c.left.toFixed(1) : v.left ? String(secs) : '–');
    text(this.state, v.phase === 'intro' ? 'until you’re let loose' : c.state === 'parked' ? `Cage comes down in ${Math.max(0, Math.ceil(v.left - G.BOARD - G.LOWER))}` : c.state === 'moving' ? 'Cage coming down' : boarding ? (n.aboard ? 'You’re aboard. Bell in' : rush ? n.watching ? 'Last call. Bell in' : 'Get to the cage!' : 'Cage is in. Bell in') : c.state === 'overload' ? 'Doors shut. Too heavy!' : c.state === 'rising' ? 'Cage going up' : 'Paying out');
    this.sign.classList.toggle('rush', rush && play); this.sign.classList.toggle('late', rush && !n.aboard && !n.watching); this.sign.classList.toggle('over', c.state === 'overload');
    this.fill.style.width = `${Math.min(100, c.weight / c.limit * 100)}%`;
    this.cage.classList.toggle('heavy', c.weight > c.limit); this.cage.classList.toggle('near', c.weight > c.limit * 0.8 && c.weight <= c.limit);
    text(this.scale, `${c.weight} / ${c.limit}`);
    if (this.changed('riders', c.aboard.join() + '|' + c.cut.join() + v.players.map(p => p.color).join(''))) this.riders.replaceChildren(...(c.aboard.length ? c.aboard.map(id => { const p = v.players.find(q => q.id === id), i = face(id, p?.color ?? 0); i.title = n.name(id); i.className = c.cut.includes(id) ? 'cut' : ''; return i; }) : [el('em', '', 'Nobody aboard')]));
    const key = v.players.map(p => `${p.id},${p.banked},${p.place},${p.color},${n.name(p.id)},${c.aboard.includes(p.id)}`).join('|');
    if (this.changed('board', key)) this.board.replaceChildren(...v.players.map((p, i) => {
      const li = el('li', [p.id === n.myId ? 'me' : '', p.place === 1 && p.banked ? 'first' : '', c.aboard.includes(p.id) ? 'on' : ''].join(' ').trim(), face(p.id, p.color), el('span', '', n.name(p.id), ...(p.id === n.myId && !n.watching ? [el('small', '', ' you')] : [])), el('b', '', String(p.banked)));
      li.style.setProperty('--c', COLORS[p.color]); li.style.setProperty('--i', String(i));
      return li;
    }));
    show(this.board, v.phase !== 'over');
    show(this.cart, !!n.cart && v.phase !== 'over');
    if (n.cart && this.changed('cart', n.cart.join(''))) {
      const count = [0, 0, 0, 0, 0, 0]; for (const k of n.cart) count[k]++;
      const kinds = [5, 4, 3, 2, 1].filter(k => count[k]);
      this.pile.replaceChildren(...(kinds.length ? kinds.map(k => el('span', '', orePic(k), `${count[k]}`)) : [el('em', '', 'Empty cart')]));
      this.gauge.style.width = `${n.load * 5}%`; this.gauge.className = n.load >= 20 ? 'full' : n.load > 12 ? 'heavy' : '';
      text(this.kg, `${n.load}/20`); text(this.worth, `worth ${G.worth(n.cart)}`);
      this.cart.classList.remove('bump'); void this.cart.offsetWidth; this.cart.classList.add('bump');
    }
    if (this.changed('tnt', String(n.sticks))) { this.tnt.replaceChildren(...Array.from({ length: n.sticks }, () => el('i', ''))); this.tnt.title = `${n.sticks} dynamite`; }
    if (this.changed('ram', n.cool > 0 ? 'no' : 'yes')) this.ram.classList.toggle('wait', n.cool > 0);
    text(this.depth, v.phase === 'over' ? '' : this.depth.dataset.v ?? '');
    show(this.mapBox, v.phase !== 'over');
    show(this.coach, !!n.coach && play); if (n.coach && this.changed('coach', n.coach)) { this.coach.replaceChildren(...rich(n.coach)); this.coach.classList.remove('in'); void this.coach.offsetWidth; this.coach.classList.add('in'); }
    this.overload(n);
    show(this.op, now < this.opUntil && v.phase !== 'over'); show(this.shout, now < this.shoutUntil); show(this.slip, now < this.slipUntil && v.phase !== 'over');
    if (!this.op.hidden) { const g = this.opFace.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 120, 120); g.setTransform(74, 0, 0, 74, 58, 92); paintOperator(g, now < this.talk, now, true); }
  }
  setDepth(s: string) { this.depth.dataset.v = s; }
  private overload({ v, doom, aboard, cart, touch, pad, watching }: Now) {
    const c = v.cage, on = v.phase === 'play' && c.state === 'overload', hold = touch ? 'Hold DUMP' : pad ? 'Hold B' : 'Hold E';
    // Anyone elsewhere has the sign to tell them.
    show(this.over, on && (aboard || watching));
    if (this.over.hidden) return;
    this.over.classList.toggle('mine', !!doom?.mine);
    text(this.overNum, `${c.weight} / ${c.limit}`);
    text(this.overSec, c.weight > c.limit ? c.left.toFixed(1) : 'It lifts!');
    if (this.changed('doom', doom ? `${doom.id},${doom.load},${doom.color}` : 'none')) {
      this.overWho.replaceChildren(...(doom ? [face(doom.id, doom.color), el('span', '', el('em', '', doom.mine ? 'Your cart gets cut' : `${doom.name}’s cart gets cut`), el('small', '', `heaviest, at ${doom.load}`)), el('i', 'lc-snip')] : [el('span', '', el('em', '', 'The heaviest cart gets cut'))]));
      this.overWho.style.setProperty('--c', doom ? COLORS[doom.color] : '#ffcf3a');
    }
    text(this.overHow, aboard && cart?.length ? doom && !doom.mine ? `Not yours, yet. ${hold} to lighten the load.` : `${hold} to throw ore out!` : aboard ? 'Your cart’s empty. Enjoy the show.' : `${c.weight - c.limit > 0 ? c.weight - c.limit : 0} over`);
  }
  /** What each rider got, and what the rest didn't. */
  pay(lines: G.Line[], v: G.View, n: { myId: number; name: (id: number) => string; watching: boolean }, trip: number, now: number) {
    const rows = [...lines].sort((a, b) => b.ore + b.bonus + b.split - a.ore - a.bonus - a.split), me = lines.find(l => l.id === n.myId);
    const head = n.watching ? `Trip ${trip} paid out` : !me ? 'You missed it' : me.ore + me.split ? `You banked ${me.ore + me.bonus + me.split}` : 'Nothing to bank';
    this.slip.replaceChildren(el('h3', '', head), el('ul', '', ...rows.map((l, i) => {
      const p = v.players.find(q => q.id === l.id), li = el('li', l.id === n.myId ? 'me' : '', face(l.id, p?.color ?? 0), el('span', '', n.name(l.id)), el('small', '', [l.bonus ? `greediest +${l.bonus}` : '', l.split ? `cut share +${l.split}` : ''].filter(Boolean).join(' ')), el('b', '', `+${l.ore + l.bonus + l.split}`));
      li.style.setProperty('--i', String(i)); return li;
    }), ...v.players.filter(p => !lines.some(l => l.id === p.id)).map((p, i) => { const li = el('li', 'no' + (p.id === n.myId ? ' me' : ''), face(p.id, p.color), el('span', '', n.name(p.id)), el('small', '', trip === v.trips ? 'left below' : 'still below'), el('b', '', '–')); li.style.setProperty('--i', String(rows.length + i)); return li; })));
    if (!n.watching && !me && trip < v.trips) this.slip.append(el('p', '', 'You keep your cart for the next one.'));
    this.slip.hidden = false; this.slipUntil = now + 5; this.slip.classList.remove('in'); void this.slip.offsetWidth; this.slip.classList.add('in');
  }
  finish(v: G.View, myId: number) {
    if (!v.report || !this.changed('ledger', JSON.stringify(v.report))) return;
    const r = v.report, color = (id: number) => r.find(p => p.id === id)!.color, most = (k: 'best' | 'stolen' | 'cuts' | 'missed') => { const s = [...r].sort((a, b) => b[k] - a[k]); return s[0]?.[k] && (s.length < 2 || s[0][k] > s[1][k]) ? s[0] : null; };
    const awards: [string, G.Report[number] | null, string][] = [
      ['Fattest haul', most('best'), `${most('best')?.best} in one trip`], ['Light fingers', most('stolen'), `${most('stolen')?.stolen} stolen`],
      ['The scissors’ favorite', most('cuts'), `cut ${most('cuts')?.cuts === 1 ? 'once' : `${most('cuts')?.cuts} times`}`], ['Likes it down here', most('missed'), `missed ${most('missed')?.missed}`],
    ];
    this.ledger.replaceChildren(el('h3', '', 'The ledger'), el('table', '', ...r.map(p => {
      const place = r.findIndex(q => q.banked === p.banked) + 1, row = el('tr', (p.id === myId ? 'me ' : '') + (place === 1 ? 'first' : '')), who = el('th', '', face(p.id, color(p.id)), el('span', '', p.name));
      row.append(el('td', 'place', nth(place)), who, el('td', 'gold', String(p.banked)), el('td', 'more', p.best ? `best trip ${p.best}` : ''));
      return row;
    })), el('div', 'lc-awards', ...awards.filter(a => a[1]).map(([what, p, why], i) => { const d = el('div', '', face(p!.id, color(p!.id)), el('b', '', what), el('span', '', `${p!.name}, ${why}`)); d.style.setProperty('--i', String(i)); return d; })));
    this.ledger.hidden = false;
  }
}
/** [Space] is drawn as a key. */
const rich = (s: string) => s.split(/(\[[^\]]+\])/).filter(Boolean).map(x => (x[0] === '[' ? el('kbd', '', x.slice(1, -1)) : x));
