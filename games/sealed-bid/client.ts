import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { ICONS, PINCH } from './icons.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import * as A from '../../shared/client/audio.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { list } from '../../kit/format.ts';
import { placeOf, ranked } from '../../kit/match/standings.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { drawn, el, replay, text } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, Dot, Fragment, Icon, Scores, h, type ComponentChild } from '../../kit/ui/parts.ts';

const icon = (k: G.Kind) => Icon({ svg: ICONS[k], cls: 'sb-icon' });
const LABEL: Record<G.Kind, string> = { cloth: 'Cloth treasure', metal: 'Metal treasure', china: 'China treasure', junk: 'Junk', moths: 'Moths', brine: 'Brine', goat: 'Goat' };
const does = (k: G.Kind) => (k === 'junk' ? 'worth nothing' : G.RUINS[k] ? `${k === 'goat' ? 'smashes' : k === 'moths' ? 'eat' : 'rusts'} ${G.RUINS[k]}` : '');
const said = (k: G.Kind) => (G.RUINS[k] ? (k === 'goat' ? 'a goat' : k) : k === 'junk' ? 'junk' : `a ${k} treasure`);
const PATTER = ['Smells of money. Or kelp.', 'No refunds, no sniffing.', 'Hardly damp at all!', 'It was rattling. It has stopped.', 'One careful owner, at the bottom of the sea.', 'I have not opened it. I am a professional.', 'Look at that woodwork.', 'Somebody will regret this one.'];
const FIRST = 0.4, NEXT = 0.12; // seconds before a held direction on a controller repeats

type Row = G.PlayerView & { name: string };
type Seat = Row & { away: boolean };
type Item = { it: G.Item | null; mine: boolean; note: string };
/** What the desk shows: whatever this player has to do next, or the standings. */
type Desk = { head?: string; note?: string } & (
  | { k: 'say' | 'wait' | 'sealed' }
  | { k: 'told'; claim: G.Kind }
  | { k: 'claim' }
  | { k: 'bid'; most: number; amount: number }
  | { k: 'next'; label: string; done: boolean }
  | { k: 'table'; rows: Row[]; mine: number });

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, send } = ctx;
  const says = el('p', 'sb-says'), wait = el('p', 'sb-wait'), desk = el('div', 'sb-desk');
  const pinch = drawn('sb-pinch', PINCH), top = el('div', 'sb-top', el('div', 'sb-caller', pinch, says));
  says.setAttribute('role', 'status');
  const root = el('div', 'sb', top, desk);
  ctx.stage.append(root);
  const crate = mount(top, signal, drawCrate, { cls: 'sb-crate' }), panel = mount(desk, signal, drawDesk, { cls: 'sb-panel' }), seats = mount(root, signal, drawSeats, { cls: 'sb-seats', tag: 'ul' });
  desk.append(wait);
  seats.root.setAttribute('aria-label', 'Bidders');

  let m: G.View | null = null, own: G.Own = null, lastHere = 0, amount = 0, bidFor = -1;
  const person = (id: number) => ctx.players().find(p => p.id === id);
  const who = (id: number) => (id === myId ? 'You' : person(id)?.name ?? 'Someone who left');
  const away = (id: number) => !person(id)?.connected;
  const me = () => m?.players.find(p => p.id === myId);

  // Any sign of life from someone the auction stopped waiting for.
  const here = () => { const now = performance.now(); if (me()?.dozing && now - lastHere > 500) { lastHere = now; send({ a: 'here' }); } };
  for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, here, { signal });

  function view(next: G.View, mine: G.Own) {
    const was = m;
    m = next; own = mine;
    if (was) sound(was, next);
    root.dataset.phase = next.phase;
    text(says, caller());
    crate.show({ lot: next.lot, lots: next.lots, items: next.items.map((it, i) => ({ it: it ?? (own?.peek === i ? own.item : null), mine: own?.peek === i, note: next.gap && i === 0 ? 'Everyone sees this' : own?.peek === i ? 'Only you saw this' : '' })) });
    panel.show(todo());
    const { phase, settled, winner, cancelled } = next;
    seats.show({ phase, settled, winner, cancelled, list: next.players.map(p => ({ ...p, name: who(p.id), away: away(p.id) })) });
    const quiet = phase === 'over' || (phase === 'open' && !settled);
    const slow = next.players.filter(p => !p.done && !p.dozing && !away(p.id) && (p.in || phase === 'open')).map(p => who(p.id));
    text(wait, quiet || !slow.length || (slow.includes('You') && slow.length === 1) ? '' : `Waiting for ${list(slow.map(n => (n === 'You' ? 'you' : n)))}`);
    ctx.clock(phase === 'talk' || phase === 'bid' ? `${Math.ceil(next.left)}` : '');
    ctx.hint(ctx.spectating ? '' : phase === 'talk' ? 'Matching bids cancel out. Unspent money counts at the end.' : phase === 'bid' ? 'Highest bid wins and pays. Matching bids cancel out.' : '');
  }

  function sound(a: G.View, b: G.View) {
    const play = (s: Parameters<typeof A.effect>[0]) => A.effect(s, b.clock), knock = () => replay(pinch, 'knock');
    if (a.phase !== b.phase || a.lot !== b.lot) { if (b.phase !== 'over') play(S.gavel); knock(); return; }
    if (b.phase === 'open') {
      const i = b.items.findIndex((x, n) => x && !a.items[n]);
      if (i >= 0) { const x = b.items[i]!; play(G.isTreasure(x) ? S.treasure : x.kind === 'junk' ? S.junk : S.pest); }
      if (!a.settled && b.settled && b.winner) { play(S.gavel); knock(); }
    } else if (b.phase !== 'over') {
      if (b.players.filter(p => p.done).length > a.players.filter(p => p.done).length) play(S.seal);
      if (Math.ceil(b.left) < Math.ceil(a.left) && b.left <= 5 && b.left > 0) play(S.tick);
    }
  }

  function caller() {
    const v = m!;
    if (v.phase === 'talk') return `Off the ${v.wreck}. ${PATTER[(v.lot * 3 + v.wreck.length) % PATTER.length]}`;
    if (v.phase === 'bid') return 'You heard them. Sealed bids, please!';
    if (v.phase === 'over') return 'Auction closed. Pay on your way out.';
    if (!v.settled) return v.winner ? `${who(v.winner)} ${v.winner === myId ? 'take' : 'takes'} it for $${v.price}! Let’s look inside…` : v.cancelled.length ? 'Nothing but matching bids! Back in the sea it goes. First, a look…' : 'No bids? Back in the sea it goes. First, a look…';
    if (!v.winner) return 'And that’s what nobody bought.';
    if (!v.players.some(p => p.id === v.winner)) return 'The buyer has fled. Back in the sea!';
    return `${who(v.winner)} paid $${v.price} for $${v.items.reduce((a, i) => a + (i?.value ?? 0), 0)} of treasure.${v.ruined ? ` Pests ruined $${v.ruined}!` : ''}`;
  }

  function drawCrate({ lot, lots, items }: { lot: number; lots: number; items: Item[] }): ComponentChild {
    return [h('h2', null, `Crate ${lot + 1} of ${lots}`), h('ul', { class: 'sb-items' }, items.map(({ it, mine, note }, i) =>
      h('li', { key: `${lot},${i}`, class: `sb-item ${it ? `${it.kind} ${G.isTreasure(it) ? 'good' : it.kind === 'junk' ? 'dud' : 'pest'}` : 'shut'}${mine ? ' mine' : ''}` },
        it ? icon(it.kind) : h('span', { class: 'sb-q' }, '?'), h('b', null, it?.name ?? 'Hidden'), h('span', null, it ? it.value ? `$${it.value} ${it.kind}` : does(it.kind) : ''), h('small', null, note))))];
  }

  function todo(): Desk {
    const v = m!, p = me(), table = (head?: string): Desk => ({ k: 'table', head, rows: ranked(v.players, q => q.worth).map(q => ({ ...q, name: who(q.id) })), mine: myId });
    if (v.phase === 'over') return table();
    if (v.phase === 'open') {
      if (!v.settled) return { k: 'say', head: 'Opening the bids' };
      return ctx.spectating ? table() : { k: 'next', label: p?.done ? 'Ready' : v.lot + 1 < v.lots ? 'Next crate' : 'Final tally', done: !!p?.done };
    }
    if (ctx.spectating) return table(v.phase === 'talk' ? 'Everyone has peeked at one item. Who will lie about it?' : 'Bids are being sealed');
    if (!own) return { k: 'wait', head: 'You’re in from the next crate', note: 'Wages are paid at the start of each one.' };
    if (v.phase === 'talk') return own.claim ? { k: 'told', claim: own.claim, head: own.claim === own.item.kind ? 'You’re telling the truth' : 'You’re lying', note: 'Everyone hears it once the claims are in.' } : { k: 'claim', head: 'What will you say you saw?' };
    if (own.bid !== null) return { k: 'sealed', head: own.bid ? `Your sealed bid: $${own.bid}` : 'You passed' };
    const cash = p?.cash ?? 0, most = cash - (cash % G.STEP);
    if (!most) return { k: 'wait', head: 'You’re out of money', note: `You get $${G.WAGES} in wages before the next crate.` };
    if (bidFor !== v.lot) { bidFor = v.lot; amount = Math.max(G.STEP, Math.round(most / 4 / G.STEP) * G.STEP); }
    amount = Math.min(most, amount);
    const risk = G.MATERIALS.flatMap((k, i) => (p!.stock[i] ? [`$${p!.stock[i]} of ${k}`] : []));
    return { k: 'bid', head: `Your bid, out of $${cash}`, most, amount, note: risk.length ? `Pests could ruin your ${list(risk)}.` : 'You own nothing a pest could ruin yet.' };
  }
  function bid(n: number) { amount = Math.max(G.STEP, n); if (m) panel.show(todo()); }
  // What isn't the same thing as before is never drawn over it, or a press meant for one could land on the other.
  function drawDesk(d: Desk): ComponentChild { return h(Fragment, { key: d.k }, d.head ? h('h3', null, d.head) : null, doing(d), d.note ? h('p', null, d.note) : null); }
  function doing(d: Desk): ComponentChild {
    switch (d.k) {
      case 'told': return h('p', { class: 'sb-quote' }, icon(d.claim), `“I saw ${said(d.claim)}.”`);
      case 'claim': return h('div', { class: 'sb-opts' }, G.KINDS.map(k => h(Button, { key: k, cls: 'sb-opt', act: () => send({ a: 'claim', lot: m!.lot, kind: k }) }, icon(k), h('b', null, LABEL[k]), h('small', null, does(k)))));
      case 'sealed': return h('span', { class: 'sb-seal', 'aria-hidden': 'true', dangerouslySetInnerHTML: { __html: ENVELOPE } });
      case 'bid': return [
        h('div', { class: 'sb-amount' }, h(Button, { cls: 'sb-step', label: 'Bid less', act: () => bid(amount - G.STEP) }, '−'),
          h('input', { type: 'range', min: G.STEP, max: d.most, step: G.STEP, value: d.amount, 'aria-label': 'Your bid', 'aria-valuetext': `$${d.amount}`, onInput: (e: Event) => bid(Number((e.currentTarget as HTMLInputElement).value)) }),
          h(Button, { cls: 'sb-step', label: 'Bid more', act: () => bid(amount + G.STEP) }, '+'), h('output', null, `$${d.amount}`)),
        h('div', { class: 'sb-acts' }, h(Button, { cls: 'go', act: () => send({ a: 'bid', lot: m!.lot, n: amount }) }, `Seal $${d.amount}`), h(Button, { act: () => send({ a: 'bid', lot: m!.lot, n: 0 }) }, 'Pass')),
      ];
      case 'next': return Button({ cls: 'go', act: () => send({ a: 'ready', lot: m!.lot }), disabled: d.done, children: d.label });
      case 'table': return Scores({ rows: d.rows, id: p => p.id, me: p => p.id === d.mine, color: p => p.color, cls: 'sb-table', columns: [
        { cell: p => placeOf(d.rows, p, q => q.worth) }, { head: 'Bidder', name: true, cell: p => p.name }, { head: 'Money', cell: p => `$${p.cash}` },
        ...['Cloth', 'Metal', 'China'].map((head, i) => ({ head, cell: (p: Row) => `$${p.stock[i]}` })), { head: 'Lies', cell: p => p.fibs }, { head: 'Total', cls: 'sum', cell: p => `$${p.worth}` },
      ] });
      default: return null;
    }
  }

  function drawSeats({ phase, settled, winner, cancelled, list }: { phase: G.Phase; settled: boolean; winner: number; cancelled: number[]; list: Seat[] }): ComponentChild {
    return list.map(p => {
      const state = p.away ? 'Away' : !p.in && phase !== 'over' ? 'In from the next crate' : p.dozing ? 'Dozing' : phase === 'talk' ? (p.done ? 'Has a story' : 'Thinking…') : phase === 'bid' && p.done ? (p.cash < G.STEP ? 'Out of money' : 'Bid sealed') : '';
      const opened = phase === 'open', out = cancelled.includes(p.id), won = opened && p.in && winner === p.id;
      return h('li', { key: p.id, class: `sb-seat${won ? ' won' : ''}${p.away || p.dozing ? ' away' : ''}` },
        h('div', { class: 'sb-name' }, h(Dot, { color: p.color }), h('b', null, p.name), h('strong', null, `$${p.cash}`)),
        h('div', { class: 'sb-goods' }, G.MATERIALS.map((k, i) => h('span', { class: p.stock[i] ? '' : 'none', title: `${LABEL[k]}s` }, icon(k), `$${p.stock[i]}`))),
        phase === 'talk' || phase === 'over' || !p.in ? null : p.claim ? h('p', { class: 'sb-claim' }, icon(p.claim), opened && settled ? LABEL[p.claim] : `“${LABEL[p.claim]}”`) : h('p', { class: 'sb-claim none' }, 'Said nothing'),
        !settled || !opened || !p.saw ? null : p.claim && p.saw !== p.claim ? h('p', { class: 'sb-fib' }, `Lied! Saw ${LABEL[p.saw].toLowerCase()}`) : h('p', { class: 'sb-true' }, p.claim ? 'Honest' : `Saw ${LABEL[p.saw].toLowerCase()}`),
        opened && p.in ? h('p', { class: `sb-bid${won ? ' won' : ''}${out ? ' out' : ''}` }, p.bid ? `$${p.bid}` : 'No bid', out ? h('small', null, 'cancelled') : won ? h('small', null, 'wins') : null) : state ? h('small', { class: 'sb-state' }, state) : null);
    });
  }

  // ---- controller ----
  const pad = actions(ctx, { way: stick({ keys: 'none' }), press: button({ pad: ['A'] }), less: button({ pad: ['LB'] }), more: button({ pad: ['RB'] }) });
  let again = 0;
  function tick() {
    const { way, press, less, more } = pad.read(), now = performance.now() / 1000, { dx, dy } = way;
    if (ctx.spectating || !m) return;
    if (way.from || press.hit || less.hit || more.hit) here();
    const step = way.hit || !!(dx || dy) && now >= again;
    if (step) again = now + (way.hit ? FIRST : NEXT);
    if (!step && !press.hit && !less.hit && !more.hit) return;
    const bidding = panel.root.querySelector<HTMLInputElement>('input');
    if (bidding && (less.hit || more.hit)) bid(amount + G.STEP * (+more.hit - +less.hit));
    const spots = [...panel.root.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button,input')].filter(e => !e.disabled && e.getClientRects().length), at = spots.find(e => e === document.activeElement);
    // Reaching the desk isn't yet doing anything.
    if (!at) { if (step || press.hit) (spots.find(e => e === bidding || e.classList.contains('go')) ?? spots[0])?.focus(); return; }
    if (press.hit) { if (at === bidding) spots.find(e => e.classList.contains('go'))?.focus(); else at.click(); return; }
    if (!step) return;
    if (at === bidding && dx) { bid(amount + G.STEP * dx); return; }
    // Dead ahead beats off to the side.
    const mid = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, from = mid(at);
    const far = (e: Element) => { const to = mid(e), x = to.x - from.x, y = to.y - from.y, [ahead, aside] = dy ? [y * dy, Math.abs(x)] : [x * dx, Math.abs(y)]; return ahead > 4 ? ahead + aside * 2 : Infinity; };
    ranked(spots.filter(e => far(e) < Infinity), e => -far(e))[0]?.focus();
  }
  return { view, tick };
}
const ENVELOPE = '<svg viewBox="0 0 120 76" aria-hidden="true" stroke="#2a1520" stroke-width="3" stroke-linejoin="round"><path fill="#e9cf97" d="M4 4h112v68H4z"/><path fill="#d9b878" d="m4 4 56 40L116 4z"/><circle cx="60" cy="44" r="13" fill="#b3202c"/><path fill="none" stroke="#f2a0a0" d="M55 44l4 4 7-8"/></svg>';

export const sealedBid = G.GAME.client({ art, tutorial, open });
