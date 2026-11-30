import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { ICONS, PINCH } from './icons.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';

const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const drawn = (cls: string, svg: string) => { const e = el('span', cls); e.innerHTML = svg; return e; }; // our own art only
const icon = (k: G.Kind) => drawn('sb-icon', ICONS[k]);
const LABEL: Record<G.Kind, string> = { cloth: 'Cloth treasure', metal: 'Metal treasure', china: 'China treasure', junk: 'Junk', moths: 'Moths', brine: 'Brine', goat: 'Goat' };
const does = (k: G.Kind) => (k === 'junk' ? 'worth nothing' : G.RUINS[k] ? `${k === 'goat' ? 'smashes' : k === 'moths' ? 'eat' : 'rusts'} ${G.RUINS[k]}` : '');
const list = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const PATTER = ['Smells of money. Or kelp.', 'No refunds, no sniffing.', 'Hardly damp at all!', 'It was rattling. It has stopped.', 'One careful owner, at the bottom of the sea.', 'I have not opened it. I am a professional.', 'Look at that woodwork.', 'Somebody will regret this one.'];

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx;
  const says = el('p', 'sb-says'), crate = el('div', 'sb-crate'), panel = el('div', 'sb-panel'), wait = el('p', 'sb-wait'), seats = el('ul', 'sb-seats');
  const pinch = drawn('sb-pinch', PINCH), desk = el('div', 'sb-desk', panel, wait);
  says.setAttribute('role', 'status');
  seats.setAttribute('aria-label', 'Bidders');
  const root = el('div', 'sb', el('div', 'sb-top', el('div', 'sb-caller', pinch, says), crate), desk, seats);
  ctx.stage.append(root);

  let m: G.View | null = null, own: G.Own = null, lastHere = 0, amount = 0, bidFor = -1;
  const keys = new Map<string, string>();
  /** Runs only when what it draws from has changed, so buttons keep their focus and clicks. */
  const when = (name: string, from: unknown, draw: () => void) => { const k = JSON.stringify(from); if (keys.get(name) !== k) { keys.set(name, k); draw(); } };
  const who = (id: number) => (id === myId ? 'You' : ctx.players().find(p => p.id === id)?.name ?? 'Someone who left');
  const away = (id: number) => !ctx.players().find(p => p.id === id)?.connected;
  const me = () => m?.players.find(p => p.id === myId);
  const send = (i: G.Input) => ctx.send(i);
  const button = (cls: string, act: () => void, ...kids: (Node | string)[]) => { const b = el('button', cls, ...kids) as HTMLButtonElement; b.type = 'button'; b.onclick = act; return b; };

  // Any sign of life from someone the auction stopped waiting for.
  const here = () => { const now = performance.now(); if (me()?.dozing && now - lastHere > 500) { lastHere = now; send({ a: 'here' }); } };
  for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, here, { signal });

  function view(next: G.View, mine: G.Own) {
    const was = m;
    m = next; own = mine;
    if (was) sound(was, next);
    const names = ctx.players().map(p => [p.id, p.name, p.connected]);
    root.dataset.phase = next.phase;
    when('says', [next.phase, next.lot, next.settled, next.winner, next.price, next.ruined, names], caller);
    when('crate', [next.lot, next.items, own?.peek, next.phase], drawCrate);
    when('panel', [next.phase, next.lot, own?.claim, own?.bid, !!own, ctx.spectating && [next.players, names], next.settled, me()?.cash, me()?.in, next.phase === 'open' ? me()?.done : 0, next.phase === 'over' ? [next.players, names] : 0], drawPanel);
    when('seats', [next.players, next.phase, next.settled, next.winner, next.cancelled, names], drawSeats);
    const quiet = next.phase === 'over' || (next.phase === 'open' && !next.settled);
    const slow = next.players.filter(p => !p.done && !p.dozing && !away(p.id) && (p.in || next.phase === 'open')).map(p => who(p.id));
    const text = quiet || !slow.length || (slow.includes('You') && slow.length === 1) ? '' : `Waiting for ${list(slow.map(n => (n === 'You' ? 'you' : n)))}`;
    if (wait.textContent !== text) wait.textContent = text;
    ctx.clock(next.phase === 'talk' || next.phase === 'bid' ? `${Math.ceil(next.left)}` : '');
    when('hint', next.phase, () => ctx.hint(ctx.spectating ? '' : next.phase === 'talk' ? 'Matching bids cancel out. Unspent money counts at the end.' : next.phase === 'bid' ? 'Highest bid wins and pays. Matching bids cancel out.' : ''));
  }

  function sound(a: G.View, b: G.View) {
    const play = (s: Parameters<typeof A.effect>[0]) => A.effect(s, b.clock);
    if (a.phase !== b.phase || a.lot !== b.lot) { if (b.phase !== 'over') play(S.gavel); knockGavel(); return; }
    if (b.phase === 'open') {
      const i = b.items.findIndex((x, n) => x && !a.items[n]);
      if (i >= 0) { const x = b.items[i]!; play(G.isTreasure(x) ? S.treasure : x.kind === 'junk' ? S.junk : S.pest); }
      if (!a.settled && b.settled && b.winner) { play(S.gavel); knockGavel(); }
    } else if (b.phase !== 'over') {
      if (b.players.filter(p => p.done).length > a.players.filter(p => p.done).length) play(S.seal);
      if (Math.ceil(b.left) < Math.ceil(a.left) && b.left <= 5 && b.left > 0) play(S.tick);
    }
  }
  function knockGavel() { pinch.classList.remove('knock'); void pinch.offsetWidth; pinch.classList.add('knock'); }

  function caller() {
    const v = m!, lines: string[] = [];
    if (v.phase === 'talk') lines.push(`Off the ${v.wreck}. ${PATTER[(v.lot * 3 + v.wreck.length) % PATTER.length]}`);
    else if (v.phase === 'bid') lines.push('You heard them. Sealed bids, please!');
    else if (v.phase === 'over') lines.push('Auction closed. Pay on your way out.');
    else if (!v.settled) lines.push(v.winner ? `${who(v.winner)} ${v.winner === myId ? 'take' : 'takes'} it for $${v.price}! Let’s look inside…` : v.cancelled.length ? 'Nothing but matching bids! Back in the sea it goes. First, a look…' : 'No bids? Back in the sea it goes. First, a look…');
    else if (!v.winner) lines.push('And that’s what nobody bought.');
    else if (!v.players.some(p => p.id === v.winner)) lines.push('The buyer has fled. Back in the sea!');
    else {
      const worth = v.items.reduce((a, i) => a + (i?.value ?? 0), 0);
      lines.push(`${who(v.winner)} paid $${v.price} for $${worth} of treasure.`, v.ruined ? `Pests ruined $${v.ruined}!` : '');
    }
    says.textContent = lines.filter(Boolean).join(' ');
  }

  function drawCrate() {
    const v = m!;
    const slots = v.items.map((it, i) => {
      const mine = own?.peek === i, shown = it ?? (mine ? own!.item : null), note = v.gap && i === 0 ? 'Everyone sees this' : mine ? 'Only you saw this' : '';
      const worth = shown ? (shown.value ? `$${shown.value} ${shown.kind}` : does(shown.kind)) : '';
      const li = el('li', `sb-item ${shown ? shown.kind : 'shut'}${mine ? ' mine' : ''}`, shown ? icon(shown.kind) : el('span', 'sb-q', '?'), el('b', '', shown?.name ?? 'Hidden'), el('span', '', worth), el('small', '', note));
      if (shown) li.classList.add(G.isTreasure(shown) ? 'good' : shown.kind === 'junk' ? 'dud' : 'pest');
      return li;
    });
    crate.replaceChildren(el('h2', '', `Crate ${v.lot + 1} of ${v.lots}`), el('ul', 'sb-items', ...slots));
  }

  function drawPanel() {
    const v = m!, p = me(), mark = (...kids: (Node | string)[]) => panel.replaceChildren(...kids);
    if (v.phase === 'over') return mark(standings(v));
    if (v.phase === 'open') {
      if (!v.settled) return mark(el('h3', '', 'Opening the bids'));
      if (ctx.spectating) return mark(standings(v));
      const next = v.lot + 1 < v.lots ? 'Next crate' : 'Final tally';
      const b = button('go', () => send({ a: 'ready', lot: m!.lot }), p?.done ? 'Ready' : next);
      b.disabled = !!p?.done;
      return mark(b);
    }
    if (ctx.spectating) return mark(el('h3', '', v.phase === 'talk' ? 'Everyone has peeked at one item. Who will lie about it?' : 'Bids are being sealed'), standings(v));
    if (!own) return mark(el('h3', '', 'You’re in from the next crate'), el('p', '', 'Wages are paid at the start of each one.'));
    if (v.phase === 'talk') {
      if (own.claim) return mark(el('h3', '', own.claim === own.item.kind ? 'You’re telling the truth' : 'You’re lying'), el('p', 'sb-quote', icon(own.claim), `“I saw ${said(own.claim)}.”`), el('p', '', 'Everyone hears it once the claims are in.'));
      const opts = G.KINDS.map(k => button('sb-opt', () => send({ a: 'claim', lot: m!.lot, kind: k }), icon(k), el('b', '', LABEL[k]), el('small', '', does(k))));
      return mark(el('h3', '', 'What will you say you saw?'), el('div', 'sb-opts', ...opts));
    }
    if (own.bid !== null) return mark(el('h3', '', own.bid ? `Your sealed bid: $${own.bid}` : 'You passed'), drawn('sb-seal', ENVELOPE));
    const cash = p?.cash ?? 0, most = cash - (cash % G.STEP);
    if (!most) return mark(el('h3', '', 'You’re out of money'), el('p', '', `You get $${G.WAGES} in wages before the next crate.`));
    if (bidFor !== v.lot) { bidFor = v.lot; amount = Math.min(most, Math.max(G.STEP, Math.round(most / 4 / G.STEP) * G.STEP)); }
    const range = document.createElement('input'), out = el('output', ''), seal = button('go', () => send({ a: 'bid', lot: m!.lot, n: amount }));
    Object.assign(range, { type: 'range', min: String(G.STEP), max: String(most), step: String(G.STEP) });
    range.setAttribute('aria-label', 'Your bid');
    const set = (n: number) => {
      amount = Math.max(G.STEP, Math.min(most, n));
      range.value = String(amount); range.setAttribute('aria-valuetext', `$${amount}`);
      out.textContent = `$${amount}`; seal.textContent = `Seal $${amount}`;
    };
    range.oninput = () => set(Number(range.value));
    const less = button('sb-step', () => set(amount - G.STEP), '−'), more = button('sb-step', () => set(amount + G.STEP), '+');
    less.ariaLabel = 'Bid less'; more.ariaLabel = 'Bid more';
    set(amount);
    const risk = G.MATERIALS.flatMap((k, i) => (p!.stock[i] ? [`$${p!.stock[i]} of ${k}`] : []));
    mark(el('h3', '', `Your bid, out of $${cash}`), el('div', 'sb-amount', less, range, more, out),
      el('div', 'sb-acts', seal, button('', () => send({ a: 'bid', lot: m!.lot, n: 0 }), 'Pass')),
      el('p', '', risk.length ? `Pests could ruin your ${list(risk)}.` : 'You own nothing a pest could ruin yet.'));
  }
  const said = (k: G.Kind) => (G.RUINS[k] ? (k === 'goat' ? 'a goat' : k) : k === 'junk' ? 'junk' : `a ${k} treasure`);
  function standings(v: G.View) {
    const rows = [...v.players].sort((a, b) => b.worth - a.worth).map(p => {
      const dot = el('i', ''); dot.style.background = COLORS[p.color];
      const place = 1 + v.players.filter(q => q.worth > p.worth).length;
      return el('tr', p.id === myId ? 'me' : '', el('td', '', `${place}`), el('th', '', dot, who(p.id)), el('td', '', `$${p.cash}`), ...p.stock.map(n => el('td', '', `$${n}`)), el('td', '', `${p.fibs}`), el('td', 'sum', `$${p.worth}`));
    });
    const head = el('tr', '', ...['', 'Bidder', 'Money', 'Cloth', 'Metal', 'China', 'Lies', 'Total'].map(t => el('th', '', t)));
    return el('table', 'sb-table', el('thead', '', head), el('tbody', '', ...rows));
  }

  function drawSeats() {
    const v = m!;
    seats.replaceChildren(...v.players.map(p => {
      const dot = el('i', ''); dot.style.background = COLORS[p.color];
      const li = el('li', 'sb-seat', el('div', 'sb-name', dot, el('b', '', who(p.id)), el('strong', '', `$${p.cash}`)));
      const goods = el('div', 'sb-goods', ...G.MATERIALS.map((k, i) => { const e = el('span', p.stock[i] ? '' : 'none', icon(k), `$${p.stock[i]}`); e.title = `${LABEL[k]}s`; return e; }));
      li.append(goods);
      const state = away(p.id) ? 'Away' : !p.in && v.phase !== 'over' ? 'In from the next crate' : p.dozing ? 'Dozing' : v.phase === 'talk' ? (p.done ? 'Has a story' : 'Thinking…') : v.phase === 'bid' && p.done ? (p.cash < G.STEP ? 'Out of money' : 'Bid sealed') : '';
      if (v.phase !== 'talk' && v.phase !== 'over' && p.in) li.append(p.claim ? el('p', 'sb-claim', icon(p.claim), v.phase === 'open' && v.settled ? LABEL[p.claim] : `“${LABEL[p.claim]}”`) : el('p', 'sb-claim none', 'Said nothing'));
      if (v.settled && v.phase === 'open' && p.saw && p.claim) li.append(el('p', p.saw === p.claim ? 'sb-true' : 'sb-fib', p.saw === p.claim ? 'Honest' : `Lied! Saw ${LABEL[p.saw].toLowerCase()}`));
      else if (v.settled && v.phase === 'open' && p.saw) li.append(el('p', 'sb-true', `Saw ${LABEL[p.saw].toLowerCase()}`));
      if (v.phase === 'open' && p.in) {
        const out = v.cancelled.includes(p.id), won = v.winner === p.id;
        li.append(el('p', `sb-bid${won ? ' won' : ''}${out ? ' out' : ''}`, p.bid ? `$${p.bid}` : 'No bid', out ? el('small', '', 'cancelled') : won ? el('small', '', 'wins') : ''));
        if (won) li.classList.add('won');
      } else if (state) li.append(el('small', 'sb-state', state));
      if (away(p.id) || p.dozing) li.classList.add('away');
      return li;
    }));
  }
  return { view };
}
const ENVELOPE = '<svg viewBox="0 0 120 76" aria-hidden="true" stroke="#2a1520" stroke-width="3" stroke-linejoin="round"><path fill="#e9cf97" d="M4 4h112v68H4z"/><path fill="#d9b878" d="m4 4 56 40L116 4z"/><circle cx="60" cy="44" r="13" fill="#b3202c"/><path fill="none" stroke="#f2a0a0" d="M55 44l4 4 7-8"/></svg>';

export const sealedBid: ClientGame = { info: G.INFO, art, tutorial, open };
