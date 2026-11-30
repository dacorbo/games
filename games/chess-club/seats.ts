// Choosing seats, before a match starts.
import { BUGHOUSE, partnerOf, tableOf, teamOf, type Input, type Own, type Settings, type Side, type View } from './rules.ts';
import { TEAMS, badgeSvg, paintBoard, paintPiece, pieceSvg, START } from './board.ts';
import { Btn, Pic } from './parts.ts';
import type { Context } from '../../kit/game.ts';
import { plural } from '../../kit/format.ts';
import { el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Dot, h, type ComponentChild } from '../../kit/ui/parts.ts';

const boardPic = (flip: boolean) => h('canvas', {
  class: 'cc-pic', width: 240, height: 240, 'aria-hidden': 'true',
  ref: (cv: HTMLCanvasElement | null) => {
    const g = cv && !cv.dataset.drawn && cv.getContext('2d');
    if (!g) return;
    cv.dataset.drawn = '1';
    paintBoard(g, 0, 0, 30, flip, false);
    [...START].forEach((ch, i) => { const at = flip ? 63 - i : i; if (ch !== '.') paintPiece(g, ch, ((at & 7) + 0.5) * 30, ((at >> 3) + 0.5) * 30, 30); });
  },
});

type Seat = { n: number; cls: string; name: string | null; color: number; note: string; yes: boolean; off: boolean; label: string };

export function seating(ctx: Context<Settings, Input>) {
  const { myId, send, signal } = ctx, mode = ctx.settings.mode, duo = mode === BUGHOUSE, footer = el('footer');
  const root = el('section', 'cc-seating', el('header', '', el('h2', '', 'Take a seat'), el('p', '', duo ? 'Partners sit side by side and play opposite colors. What one captures, the other may drop.' : 'You play whoever sits across from you.')));
  const tables = mount(root, signal, drawTables, { cls: 'cc-tables' });
  root.append(footer);
  const asks = mount(footer, signal, drawAsks, { cls: 'cc-asks' }), say = mount(footer, signal, drawSay, { cls: 'cc-say', tag: 'p' }), go = mount(footer, signal, drawGo, { cls: 'cc-go' });
  say.root.setAttribute('role', 'status');

  function drawTables({ seats, boards }: { seats: Seat[]; boards: number }): ComponentChild {
    const seat = (n: number) => {
      const s = seats[n];
      return Btn({ key: n, class: s.cls, 'data-seat': n, 'data-focus': `seat ${n}`, disabled: s.off, 'aria-label': s.label, act: () => send({ a: 'sit', seat: n }), children: [
        Pic({ svg: pieceSvg(n & 1 ? 'k' : 'K'), cls: 'cc-man' }),
        h('span', { class: 'cc-who' }, h('b', null, s.name === null ? (ctx.spectating ? 'Open seat' : 'Sit here') : [Dot({ color: s.color, cls: 'cc-dot' }), h('span', null, s.name)]), h('small', { class: s.yes ? 'cc-yes' : '' }, s.note)),
      ] });
    };
    const row = (list: number[], team: number) => h('div', { class: `cc-row team${team}` }, duo ? h('span', { class: 'cc-team' }, Pic({ svg: badgeSvg(team) }), `${TEAMS[team].name} team`) : null, list.map(seat));
    const step = duo ? 2 : 1, list = Array.from({ length: boards / step }, (_, t) => t * step);
    return h('ul', null, list.map(b => h('li', { key: b, class: `cc-table${duo ? ' duo' : ''}` }, boards > step ? h('h3', null, `Table ${tableOf(b, mode) + 1}`) : null,
      row(duo ? [b * 2 + 1, b * 2 + 2] : [b * 2 + 1], 1), h('div', { class: 'cc-pics' }, boardPic(false), duo ? boardPic(true) : null), row(duo ? [b * 2, b * 2 + 3] : [b * 2], 0))));
  }
  function drawAsks(list: { n: number; name: string }[]): ComponentChild {
    return list.map(({ n, name }) => h('p', { key: n }, `${name} wants to swap seats with you.`, Btn({ act: () => send({ a: 'sit', seat: n }), children: 'Swap' })));
  }
  function drawSay({ bold, rest }: { bold: string; rest: string }): ComponentChild { return [bold ? h('b', null, bold) : null, rest]; }
  function drawGo({ stand, ready, on, sitting }: { stand: boolean; ready: boolean; on: boolean; sitting: boolean }): ComponentChild {
    return [
      Btn({ class: 'cc-stand', hidden: !stand, act: () => send({ a: 'sit', seat: -1 }), children: 'Stand up' }),
      Btn({ class: `go cc-ready${on ? ' on' : ''}`, hidden: !ready, 'aria-pressed': sitting ? undefined : String(on), act: () => send({ a: 'ready' }), children: sitting ? (on ? 'Not ready' : 'Ready') : on ? 'Just watching ✓' : 'Just watching' }),
    ];
  }

  let shown = -2;
  function draw(v: View, own: Own) {
    const mine = own?.seat ?? -1, people = ctx.players(), person = (id: number) => people.find(p => p.id === id);
    const iAm = mine >= 0 ? v.seats[mine] : null, me = v.standing.find(s => s.id === myId), sat = v.seats.filter(s => s.id);
    const seat = (n: number): Seat => {
      const s = v.seats[n], side = (n & 1) as Side, p = person(s.id), color = side ? 'Black' : 'White', team = teamOf(n >> 1, side);
      const where = duo ? `${TEAMS[team].name} team, ${color}` : color;
      // A seat with someone in it can be asked for, or taken if they've gone.
      const asked = iAm?.wants === n, asking = !!iAm && s.wants === mine, open = !s.id || (p ? !p.connected || !!iAm : true);
      const note = !p ? `${color}, or a robot will` : asking ? 'Tap to swap with them' : asked ? 'Asked. Tap to cancel' : !p.connected ? 'Away' : s.ready ? 'Ready ✓' : s.wants >= 0 && n !== mine ? `Asking ${person(v.seats[s.wants]?.id)?.name ?? ''} to swap` : `Plays ${color}`;
      return {
        n, note, color: p?.color ?? 0, name: !p ? null : p.id === myId ? `${p.name} (you)` : p.name, yes: !!s.id && s.ready && !asking && !asked, off: ctx.spectating || n === mine || !open,
        cls: 'cc-seat' + (s.id ? ' taken' : '') + (n === mine ? ' mine' : '') + (p && !p.connected ? ' away' : '') + (asking ? ' asking' : asked ? ' asked' : '') + (duo && mine === partnerOf(n) ? ' pal' : ''),
        label: p ? `${where}: ${p.name}. ${n === mine ? 'Your seat' : !iAm ? note : asking ? 'Wants to swap seats with you. Swap' : asked ? 'Take back asking to swap' : `${s.ready ? 'Ready. ' : ''}Ask to swap seats`}` : `Sit down: ${where}`,
      };
    };
    tables.root.dataset.n = String(v.boards.length / (duo ? 2 : 1));
    tables.show({ seats: v.seats.map((_, n) => seat(n)), boards: v.boards.length });
    if (mine !== shown && mine >= 0) requestAnimationFrame(() => {
      // Only this list may scroll, never the page.
      const b = tables.root.querySelector(`[data-seat="${mine}"]`)?.closest('li')?.getBoundingClientRect(), r = tables.root.getBoundingClientRect();
      if (b && (b.bottom > r.bottom || b.top < r.top)) tables.root.scrollTop += b.top + Math.min(0, (b.height - r.height) / 2) - r.top - 4;
    });
    shown = mine;
    const slow = sat.filter(s => !s.ready && person(s.id)?.connected).length + v.standing.filter(s => !s.ready).length;
    const asking = asks.root.contains(document.activeElement);
    asks.show(iAm ? v.seats.flatMap((s, n) => (s.id && s.wants === mine ? [{ n, name: person(s.id)?.name ?? '' }] : [])) : []);
    if (!ctx.spectating) go.show({ stand: !!iAm, ready: !!iAm || !!me, on: iAm ? iAm.ready : !!me?.ready, sitting: !!iAm });
    if (asking && !asks.root.contains(document.activeElement)) (asks.root.querySelector('button') ?? go.root.querySelector<HTMLElement>('.cc-ready'))?.focus();
    ctx.clock(`Starts in ${Math.ceil(v.left)}`);
    const who = (n: number) => person(v.seats[n]?.id)?.name ?? 'a robot', board = mine >> 1;
    const facing = iAm ? who(mine ^ 1) : '', pal = duo && iAm ? who(partnerOf(mine)) : '', watchers = v.standing.filter(s => s.ready && s.id !== myId).map(s => person(s.id)?.name).filter(Boolean);
    const place = duo ? `Board ${(board & 1) + 1}${v.boards.length > 2 ? ` of table ${tableOf(board, mode) + 1}` : ''}, ` : v.boards.length > 1 ? `Table ${board + 1}, ` : '', color = mine & 1 ? 'Black' : 'White';
    say.show({
      bold: iAm ? `${place}${place ? color : `You play ${color}`} against ${facing}${duo ? `, with ${pal}` : ''}. ` : ctx.spectating ? '' : me?.ready ? 'You’re just watching. Tap a seat to play after all. ' : 'Tap a seat to play, or just watch. ',
      rest: (!sat.length ? 'Nobody is sitting down yet.' : !slow ? 'Everyone is ready.' : `Waiting for ${plural(slow, 'person', 'people')}, or the clock.`) + (watchers.length ? ` ${watchers.join(' and ')} will watch.` : ''),
    });
  }
  return { root, draw };
}
