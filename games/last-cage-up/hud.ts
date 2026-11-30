// Everything written over the mine: the bell, the cage's scales, who leads, what you carry, and the pay packets.
import * as G from './rules.ts';
import { oreSprite, paintMiner, paintOperator } from './folk.ts';
import { replaying } from '../../shared/client/replay.ts';
import { COLORS } from '../../shared/protocol.ts';
import { nth } from '../../kit/format.ts';
import { placeOf, ranked } from '../../kit/match/standings.ts';
import { changed, el, replay, show } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Scores, h } from '../../kit/ui/parts.ts';

const heads = new Map<string, string>();
/** Somebody's face, as a picture. */
function face(id: number, color: number, more: { title?: string; class?: string } = {}) {
  const key = `${id},${color}`;
  let url = heads.get(key);
  if (!url) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 96;
    const g = cv.getContext('2d')!; g.translate(45, 66); g.scale(57, 57); g.beginPath(); g.rect(-1, -1.3, 2, 1.8); g.clip();
    paintMiner(g, { color: COLORS[color], who: id, face: 1, walk: 0, speed: 0, vy: 0, dig: false, dx: 0, dy: 0, climb: false, ram: false, stun: false, now: 0, still: true });
    heads.set(key, url = cv.toDataURL());
  }
  return h('img', { src: url, alt: '', draggable: false, ...more });
}
const icons: string[] = [];
const orePic = (kind: number) => h('img', { src: (icons[kind] ??= oreSprite(kind).toDataURL()), alt: G.ORE[kind], draggable: false });
export type Doom = { id: number; name: string; color: number; load: number; mine: boolean } | null;
export type Now = {
  v: G.View; myId: number; name: (id: number) => string; watching: boolean;
  cart: readonly number[] | null; load: number; sticks: number; aboard: boolean; cool: number;
  /** Whose cart would be cut, if we can see the carts. */
  doom: Doom; coach: string; touch: boolean; pad: boolean;
};

type Sign = { trip: string; clock: string; state: string; weight: number; limit: number; aboard: { id: number; color: number; name: string; cut: boolean }[] };
type Row = { id: number; color: number; name: string; banked: number; cls: string; you: boolean };
type Over = { weight: string; secs: string; doom: Doom; how: string };
type Slip = { trip: number; head: string; rows: { id: number; color: number; name: string; why: string; sum: string; cls: string }[]; kept: boolean };
const style = (o: Record<string, string | number>) => o as Record<string, string>;

export class Hud {
  readonly root = el('div', 'lc-hud');
  private sign; private board; private cart; private coach; private shout; private over; private slip; private ledger;
  readonly map = el('canvas');
  private depth = el('span', 'lc-depth');
  private mapBox = el('div', 'lc-map', this.map, this.depth);
  private opFace = el('canvas'); private opText = el('p');
  private op = el('div', 'lc-op', this.opFace, this.opText);
  private opUntil = 0; private shoutUntil = 0; private slipUntil = 0; private talk = 0;

  constructor(stage: HTMLElement, signal: AbortSignal, watching: boolean) {
    const { root } = this;
    stage.append(root);
    this.sign = mount<Sign>(root, signal, ({ trip, clock, state, weight, limit, aboard }) => [
      h('span', { class: 'lc-trip' }, trip), h('b', { class: 'lc-left' }, clock), h('span', { class: 'lc-state' }, state),
      h('div', { class: 'lc-cage' + (weight > limit ? ' heavy' : weight > limit * 0.8 ? ' near' : '') }, h('div', { class: 'lc-bar' }, h('i', { style: { width: `${Math.min(100, weight / limit * 100)}%` } })), h('b', { class: 'lc-kg' }, `${weight} / ${limit}`)),
      h('span', { class: 'lc-riders' }, aboard.length ? aboard.map(p => face(p.id, p.color, { title: p.name, class: p.cut ? 'cut' : '' })) : h('em', null, 'Nobody aboard')),
    ], { cls: 'lc-sign' });
    this.board = mount<Row[]>(root, signal, rows => rows.map((p, i) =>
      h('li', { key: p.id, class: p.cls, style: style({ '--c': COLORS[p.color], '--i': i }) }, face(p.id, p.color), h('span', null, p.name, p.you && h('small', null, ' you')), h('b', null, p.banked))), { cls: 'lc-board', tag: 'ol' });
    root.append(this.mapBox);
    const { cart, coach } = watching ? { cart: null, coach: null } : {
      cart: mount<{ count: number[]; load: number; worth: number; sticks: number; cool: boolean }>(root, signal, ({ count, load, worth, sticks, cool }) => {
        const kinds = [5, 4, 3, 2, 1].filter(k => count[k]);
        return [
          h('div', { class: 'lc-pile' }, kinds.length ? kinds.map(k => h('span', { key: k }, orePic(k), count[k])) : h('em', null, 'Empty cart')),
          h('div', { class: 'lc-gauge' }, h('i', { class: load >= 20 ? 'full' : load > 12 ? 'heavy' : '', style: { width: `${load * 5}%` } })),
          h('div', { class: 'lc-nums' }, h('b', null, `${load}/20`), h('span', { class: 'lc-worth' }, `worth ${worth}`),
            h('span', { class: 'lc-tnt', title: `${sticks} dynamite` }, Array.from({ length: sticks }, () => h('i', null))), h('span', { class: cool ? 'lc-ram wait' : 'lc-ram' })),
        ];
      }, { cls: 'lc-cart' }),
      coach: mount<string>(root, signal, rich, { cls: 'lc-coach' }),
    };
    this.cart = cart; this.coach = coach;
    root.append(this.op);
    this.shout = mount<{ s: string; small: string }>(root, signal, ({ s, small }) => [h('b', null, s), small && h('span', null, small)], { cls: 'lc-shout' });
    this.over = mount<Over>(root, signal, ({ weight, secs, doom, how }) => [
      h('strong', null, 'Too heavy!'), h('b', null, weight), h('div', { class: 'lc-sec' }, secs),
      h('div', { class: 'lc-who', style: style({ '--c': doom ? COLORS[doom.color] : '#ffcf3a' }) }, doom
        ? [face(doom.id, doom.color), h('span', null, h('em', null, doom.mine ? 'Your cart gets cut' : `${doom.name}’s cart gets cut`), h('small', null, `heaviest, at ${doom.load}`)), h('i', { class: 'lc-snip' })]
        : h('span', null, h('em', null, 'The heaviest cart gets cut'))),
      h('p', null, how),
    ], { cls: 'lc-over' });
    this.slip = mount<Slip>(root, signal, ({ trip, head, rows, kept }) => [
      h('h3', null, head),
      // New rows each trip, so that they come in one by one again.
      h('ul', null, rows.map((r, i) => h('li', { key: `${trip},${r.id}`, class: r.cls, style: style({ '--i': i }) }, face(r.id, r.color), h('span', null, r.name), h('small', null, r.why), h('b', null, r.sum)))),
      kept && h('p', null, 'You keep your cart for the next one.'),
    ], { cls: 'lc-slip' });
    this.ledger = mount<{ r: G.Report; myId: number }>(root, signal, ({ r, myId }) => ledger(r, myId), { cls: 'lc-ledger' });
    if (watching) root.classList.add('wide');
    this.map.ariaLabel = 'Map'; this.opFace.width = this.opFace.height = 120;
    this.slip.root.setAttribute('role', 'status'); this.over.root.setAttribute('role', 'alert');
    for (const e of [this.over.root, this.slip.root, this.ledger.root, this.op, this.shout.root, ...(coach ? [coach.root] : [])]) e.hidden = true;
  }

  /** The operator passes a remark. */
  say(s: string, now: number, secs = 4.5) { if (replaying()) return; this.opText.textContent = s; this.op.hidden = false; this.opUntil = now + secs; this.talk = now + Math.min(2.2, 0.4 + s.length * 0.035); replay(this.op, 'in'); }
  /** Big words across the middle. */
  call(s: string, color: string, now: number, small = '', secs = 2) {
    if (replaying()) return;
    this.shout.show({ s, small }); this.shoutUntil = now + secs;
    this.shout.root.style.setProperty('--c', color); replay(this.shout.root, 'in');
  }
  /** Counts down in place, without starting over. */
  hush() { this.shout.root.hidden = true; }

  update(n: Now, now: number) {
    const { v } = n, c = v.cage, secs = Math.ceil(v.left), boarding = c.state === 'boarding', rush = boarding && v.left <= 6;
    const play = v.phase === 'play', color = (id: number) => v.players.find(q => q.id === id)?.color ?? 0;
    this.sign.show(v.phase === 'over' || c.state === 'overload' && (n.aboard || n.watching) ? null : {
      trip: v.phase === 'intro' ? 'Get ready' : c.state === 'rising' || c.state === 'unloading' ? `Trip ${c.state === 'unloading' && v.left ? v.trip - 1 : v.trip} of ${v.trips} done` : v.trip === v.trips ? 'Last trip!' : `Trip ${v.trip} of ${v.trips}`,
      clock: v.phase === 'intro' ? String(Math.max(1, secs)) : c.state === 'overload' ? c.left.toFixed(1) : v.left ? String(secs) : '–',
      state: v.phase === 'intro' ? 'until you’re let loose' : c.state === 'parked' ? `Cage comes down in ${Math.max(0, Math.ceil(v.left - G.BOARD - G.LOWER))}` : c.state === 'moving' ? 'Cage coming down' : boarding ? (n.aboard ? 'You’re aboard. Bell in' : rush ? n.watching ? 'Last call. Bell in' : 'Get to the cage!' : 'Cage is in. Bell in') : c.state === 'overload' ? 'Doors shut. Too heavy!' : c.state === 'rising' ? 'Cage going up' : 'Paying out',
      weight: c.weight, limit: c.limit, aboard: c.aboard.map(id => ({ id, color: color(id), name: n.name(id), cut: c.cut.includes(id) })),
    });
    const sign = this.sign.root.classList;
    sign.toggle('rush', rush && play); sign.toggle('late', rush && !n.aboard && !n.watching); sign.toggle('over', c.state === 'overload');
    this.board.show(v.phase === 'over' ? null : v.players.map(p => ({ id: p.id, color: p.color, name: n.name(p.id), banked: p.banked, you: p.id === n.myId && !n.watching, cls: [p.id === n.myId ? 'me' : '', p.place === 1 && p.banked ? 'first' : '', c.aboard.includes(p.id) ? 'on' : ''].join(' ').trim() })));
    if (this.cart) {
      const count = [0, 0, 0, 0, 0, 0]; for (const k of n.cart ?? []) count[k]++;
      this.cart.show(n.cart && v.phase !== 'over' ? { count, load: n.load, worth: G.worth(n.cart), sticks: n.sticks, cool: n.cool > 0 } : null);
      if (n.cart && changed(this.cart.root, n.cart.join(''))) replay(this.cart.root, 'bump');
    }
    const depth = v.phase === 'over' ? '' : this.depth.dataset.v ?? '';
    if (this.depth.textContent !== depth) this.depth.textContent = depth;
    show(this.mapBox, v.phase !== 'over');
    if (this.coach?.show(play && n.coach ? n.coach : null)) replay(this.coach.root, 'in');
    this.overload(n);
    show(this.op, now < this.opUntil && v.phase !== 'over'); show(this.shout.root, now < this.shoutUntil); show(this.slip.root, now < this.slipUntil && v.phase !== 'over');
    if (!this.op.hidden) { const g = this.opFace.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 120, 120); g.setTransform(74, 0, 0, 74, 58, 92); paintOperator(g, now < this.talk, now, true); }
  }
  setDepth(s: string) { this.depth.dataset.v = s; }
  private overload({ v, doom, aboard, cart, touch, pad, watching }: Now) {
    const c = v.cage, hold = touch ? 'Hold DUMP' : pad ? 'Hold B' : 'Hold E';
    this.over.root.classList.toggle('mine', !!doom?.mine);
    // Anyone elsewhere has the sign to tell them.
    this.over.show(v.phase === 'play' && c.state === 'overload' && (aboard || watching) ? {
      weight: `${c.weight} / ${c.limit}`, secs: c.weight > c.limit ? c.left.toFixed(1) : 'It lifts!', doom,
      how: aboard && cart?.length ? doom && !doom.mine ? `Not yours, yet. ${hold} to lighten the load.` : `${hold} to throw ore out!` : aboard ? 'Your cart’s empty. Enjoy the show.' : `${Math.max(0, c.weight - c.limit)} over`,
    } : null);
  }
  /** What each rider got, and what the rest didn't. */
  pay(lines: G.Line[], v: G.View, n: { myId: number; name: (id: number) => string; watching: boolean }, trip: number, now: number) {
    if (replaying()) return;
    const sum = (l: G.Line) => l.ore + l.bonus + l.split, me = lines.find(l => l.id === n.myId);
    const who = (id: number) => ({ id, color: v.players.find(q => q.id === id)?.color ?? 0, name: n.name(id) }), mine = (id: number) => (id === n.myId ? 'me' : '');
    this.slip.show({
      trip, kept: !n.watching && !me && trip < v.trips,
      head: n.watching ? `Trip ${trip} paid out` : !me ? 'You missed it' : me.ore + me.split ? `You banked ${sum(me)}` : 'Nothing to bank',
      rows: [
        ...ranked(lines, sum).map(l => ({ ...who(l.id), cls: mine(l.id), why: [l.bonus ? `greediest +${l.bonus}` : '', l.split ? `cut share +${l.split}` : ''].filter(Boolean).join(' '), sum: `+${sum(l)}` })),
        ...v.players.filter(p => !lines.some(l => l.id === p.id)).map(p => ({ ...who(p.id), cls: `no ${mine(p.id)}`.trim(), why: trip === v.trips ? 'left below' : 'still below', sum: '–' })),
      ],
    });
    this.slipUntil = now + 5; replay(this.slip.root, 'in');
  }
  finish(v: G.View, myId: number) { this.ledger.show(v.report && { r: v.report, myId }); }
}
function ledger(r: G.Report, myId: number) {
  const most = (k: 'best' | 'stolen' | 'cuts' | 'missed') => { const s = ranked(r, p => p[k]); return s[0]?.[k] && (s.length < 2 || s[0][k] > s[1][k]) ? s[0] : null; };
  const awards: [string, G.Report[number] | null, string][] = [
    ['Fattest haul', most('best'), `${most('best')?.best} in one trip`], ['Light fingers', most('stolen'), `${most('stolen')?.stolen} stolen`],
    ['The scissors’ favorite', most('cuts'), `cut ${most('cuts')?.cuts === 1 ? 'once' : `${most('cuts')?.cuts} times`}`], ['Likes it down here', most('missed'), `missed ${most('missed')?.missed}`],
  ];
  return [
    h('h3', null, 'The ledger'),
    Scores({ rows: r, id: p => p.id, me: p => p.id === myId, columns: [
      { cls: 'place', cell: p => nth(placeOf(r, p, q => q.banked)) },
      { name: true, cell: p => [face(p.id, p.color), h('span', null, p.name)] },
      { cls: p => (placeOf(r, p, q => q.banked) === 1 ? 'gold first' : 'gold'), cell: p => p.banked },
      { cls: 'more', cell: p => (p.best ? `best trip ${p.best}` : '') },
    ] }),
    h('div', { class: 'lc-awards' }, awards.map(([what, p, why], i) => p && h('div', { style: style({ '--i': i }) }, face(p.id, p.color), h('b', null, what), h('span', null, `${p.name}, ${why}`)))),
  ];
}
/** [Space] is drawn as a key. */
const rich = (s: string) => s.split(/(\[[^\]]+\])/).filter(Boolean).map(x => (x[0] === '[' ? h('kbd', null, x.slice(1, -1)) : x));
