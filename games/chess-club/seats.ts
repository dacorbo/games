// Choosing seats, before a match starts.
import { BUGHOUSE, partnerOf, tableOf, teamOf, type Own, type Settings, type Side, type View } from './rules.ts';
import { TEAMS, badgeSvg, paintBoard, paintPiece, pieceSvg, START } from './board.ts';
import { COLORS } from '../../shared/protocol.ts';
import type { GameContext } from '../../shared/client/game.ts';

export const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
export const drawn = (cls: string, svg: string) => { const e = el('i', cls); e.innerHTML = svg; return e; }; // our own art only
export const button = (cls: string, act: () => void, ...kids: (Node | string)[]) => { const b = el('button', cls, ...kids) as HTMLButtonElement; b.type = 'button'; b.onclick = e => { if (e.detail) b.blur(); act(); }; return b; };
export const dot = (color: number) => { const i = el('i', 'cc-dot'); i.style.background = COLORS[color]; return i; };
/** Only redraws a piece of the page when what it shows has changed. */
export function keyed() {
  const keys = new Map<string, string>();
  return (name: string, from: unknown, draw: () => void) => { const k = JSON.stringify(from); if (keys.get(name) !== k) { keys.set(name, k); draw(); } };
}

const boardPic = (flip: boolean) => {
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.width = cv.height = 240; cv.ariaHidden = 'true'; cv.className = 'cc-pic';
  paintBoard(g, 0, 0, 30, flip, false);
  [...START].forEach((ch, i) => { const at = flip ? 63 - i : i; if (ch !== '.') paintPiece(g, ch, ((at & 7) + 0.5) * 30, ((at >> 3) + 0.5) * 30, 30); });
  return cv;
};

export function seating(ctx: GameContext, send: (i: { a: 'sit'; seat: number } | { a: 'ready' }) => void) {
  const { myId } = ctx, mode = (ctx.settings as Settings).mode, duo = mode === BUGHOUSE, when = keyed();
  const tables = el('div', 'cc-tables'), say = el('p', 'cc-say'), ready = button('go cc-ready', () => send({ a: 'ready' }), 'Ready'), stand = button('cc-stand', () => send({ a: 'sit', seat: -1 }), 'Stand up');
  const asks = el('div', 'cc-asks');
  const root = el('section', 'cc-seating', el('header', '', el('h2', '', 'Take a seat'), el('p', '', duo ? 'Partners sit side by side and play opposite colors. What one captures, the other may drop.' : 'You play whoever sits across from you.')), tables, el('footer', '', asks, say, el('div', 'cc-go', stand, ready)));
  say.setAttribute('role', 'status');
  if (ctx.spectating) ready.parentElement!.hidden = true;

  let shown = -2;
  function draw(v: View, own: Own) {
    const mine = own?.seat ?? -1, people = ctx.players();
    when('tables', [v.seats.map(s => [s.id, s.ready, s.wants]), mine, people.map(p => [p.id, p.name, p.connected])], () => {
      // Redrawing keeps the keyboard or controller on the same seat.
      const at = (document.activeElement as HTMLElement | null)?.dataset.seat;
      const seat = (n: number) => {
        const s = v.seats[n], side = (n & 1) as Side, p = people.find(q => q.id === s.id), color = side ? 'Black' : 'White', team = teamOf(n >> 1, side);
        const where = duo ? `${TEAMS[team].name} team, ${color}` : color;
        // A seat with someone in it can be asked for, or taken if they've gone.
        const me = mine >= 0 ? v.seats[mine] : null, asked = me?.wants === n, asking = !!me && s.wants === mine, open = !s.id || (p ? !p.connected || !!me : true);
        const note = !p ? `${color}, or a robot will` : asking ? 'Tap to swap with them' : asked ? 'Asked. Tap to cancel' : !p.connected ? 'Away' : s.ready ? 'Ready ✓' : s.wants >= 0 && n !== mine ? `Asking ${people.find(q => q.id === v.seats[s.wants]?.id)?.name ?? ''} to swap` : `Plays ${color}`;
        const b = button('cc-seat' + (s.id ? ' taken' : '') + (n === mine ? ' mine' : '') + (p && !p.connected ? ' away' : '') + (asking ? ' asking' : asked ? ' asked' : ''), () => send({ a: 'sit', seat: n }),
          drawn('cc-man', pieceSvg(side ? 'k' : 'K')),
          el('span', 'cc-who', el('b', '', ...(p ? [dot(p.color), el('span', '', p.id === myId ? `${p.name} (you)` : p.name)] : [ctx.spectating ? 'Open seat' : 'Sit here'])),
            el('small', s.id && s.ready && !asking && !asked ? 'cc-yes' : '', note)));
        b.dataset.seat = String(n); b.disabled = ctx.spectating || n === mine || !open;
        b.ariaLabel = p ? `${where}: ${p.name}. ${n === mine ? 'Your seat' : !me ? note : asking ? 'Wants to swap seats with you. Swap' : asked ? 'Take back asking to swap' : `${s.ready ? 'Ready. ' : ''}Ask to swap seats`}` : `Sit down: ${where}`;
        if (duo && mine === partnerOf(n)) b.classList.add('pal');
        return b;
      };
      const row = (seats: number[], team: number) => {
        const r = el('div', `cc-row team${team}`, ...seats.map(seat));
        if (duo) r.prepend(el('span', 'cc-team', drawn('', badgeSvg(team)), `${TEAMS[team].name} team`));
        return r;
      };
      const step = duo ? 2 : 1, list: HTMLElement[] = [];
      for (let b = 0; b < v.boards.length; b += step) {
        const head = v.boards.length > step ? el('h3', '', `Table ${tableOf(b, mode) + 1}`) : '';
        list.push(duo
          ? el('li', 'cc-table duo', head, row([b * 2 + 1, b * 2 + 2], 1), el('div', 'cc-pics', boardPic(false), boardPic(true)), row([b * 2, b * 2 + 3], 0))
          : el('li', 'cc-table', head, row([b * 2 + 1], 1), el('div', 'cc-pics', boardPic(false)), row([b * 2], 0)));
      }
      tables.replaceChildren(el('ul', '', ...list));
      tables.dataset.n = String(list.length);
      if (at) tables.querySelector<HTMLElement>(`[data-seat="${at}"]`)?.focus({ preventScroll: true });
      if (mine !== shown && mine >= 0) requestAnimationFrame(() => {
        // Only this list may scroll, never the page.
        const b = tables.querySelector(`[data-seat="${mine}"]`)?.closest('li')?.getBoundingClientRect(), r = tables.getBoundingClientRect();
        if (b && (b.bottom > r.bottom || b.top < r.top)) tables.scrollTop += b.top + Math.min(0, (b.height - r.height) / 2) - r.top - 4;
      });
      shown = mine;
    });
    const iAm = mine >= 0 ? v.seats[mine] : null, me = v.standing.find(s => s.id === myId), sat = v.seats.filter(s => s.id);
    const slow = sat.filter(s => !s.ready && people.find(p => p.id === s.id)?.connected).length + v.standing.filter(s => !s.ready).length;
    when('asks', [iAm && v.seats.map(s => [s.id, s.wants]), mine, people.map(p => [p.id, p.name])], () => {
      const from = iAm ? v.seats.flatMap((s, n) => (s.id && s.wants === mine ? [n] : [])) : [], at = asks.contains(document.activeElement);
      asks.replaceChildren(...from.map(n => el('p', '', `${people.find(p => p.id === v.seats[n].id)?.name ?? ''} wants to swap seats with you.`, button('', () => send({ a: 'sit', seat: n }), 'Swap'))));
      if (at) (asks.querySelector('button') ?? ready).focus();
    });
    const t = `Starts in ${Math.ceil(v.left)}`;
    ctx.clock(t);
    const who = (n: number) => people.find(p => p.id === v.seats[n]?.id)?.name ?? 'a robot', board = mine >> 1;
    const facing = iAm ? who(mine ^ 1) : '', pal = duo && iAm ? who(partnerOf(mine)) : '', watchers = v.standing.filter(s => s.ready && s.id !== myId).map(s => people.find(p => p.id === s.id)?.name).filter(Boolean);
    when('say', [mine, pal, facing, slow, iAm?.ready, me?.ready, sat.length, watchers, v.boards.length], () => {
      const place = duo ? `Board ${(board & 1) + 1}${v.boards.length > 2 ? ` of table ${tableOf(board, mode) + 1}` : ''}, ` : v.boards.length > 1 ? `Table ${board + 1}, ` : '', color = mine & 1 ? 'Black' : 'White';
      say.replaceChildren(iAm ? el('b', '', `${place}${place ? color : `You play ${color}`} against ${facing}${duo ? `, with ${pal}` : ''}. `) : ctx.spectating ? '' : el('b', '', me?.ready ? 'You’re just watching. Tap a seat to play after all. ' : 'Tap a seat to play, or just watch. '),
        !sat.length ? 'Nobody is sitting down yet.' : !slow ? 'Everyone is ready.' : `Waiting for ${slow} ${slow === 1 ? 'person' : 'people'}, or the clock.`, watchers.length ? ` ${watchers.join(' and ')} will watch.` : '');
    });
    when('go', [iAm?.ready, me?.ready, mine], () => {
      stand.hidden = !iAm; ready.hidden = !iAm && !me;
      const on = iAm ? iAm.ready : !!me?.ready;
      ready.textContent = iAm ? (on ? 'Not ready' : 'Ready') : on ? 'Just watching ✓' : 'Just watching'; ready.classList.toggle('on', on);
      if (!iAm) ready.setAttribute('aria-pressed', String(on)); else ready.removeAttribute('aria-pressed');
    });
  }
  return { root, draw };
}
