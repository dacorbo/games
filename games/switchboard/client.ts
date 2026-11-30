import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import * as A from '../../shared/client/audio.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { mmss } from '../../kit/format.ts';
import { ranked } from '../../kit/match/standings.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { forDevice } from '../../kit/input/device.ts';
import { onKey } from '../../kit/input/guard.ts';
import { el, replay, same, text } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, h, type ComponentChild } from '../../kit/ui/parts.ts';

const TINT = ['#f2a93b', '#7fc6e8', '#e8865a', '#b9a2f0', '#f2745f', '#a8d672', '#f0d264', '#f09ac0']; // the letter and name say which cord it is; this only helps
const STATE: Record<G.Cord, string> = { free: 'Free', caller: 'Caller on', house: 'House on', ringing: 'Ringing', talking: 'In use', dead: 'Underwater' };
const GROUPS: [string, (n: G.Note) => boolean][] = [['Who lives where', n => n.k === 'lives'], ['Who does what', n => n.k === 'trade'], ['Who knows whom', n => n.k === 'kin']];
const FIRST = 0.4, NEXT = 0.14; // seconds before a held direction on a controller repeats
const svgNS = 'http://www.w3.org/2000/svg';
type End = { on: 'call' | 'house'; id: number };
/** A caller or a house. How long a caller has left is written straight in, as it never stops changing. */
type Row = End & { label: string; sub: string; note: string; cord: number | null; talking: boolean; picked: boolean; urgent: boolean };
type Line = { at: string; name: string; rest: string; fresh: boolean };
type Notes = { title: string; moved: boolean; lines: Line[] }[];

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { signal, settings, spectating, send } = ctx;
  const water = el('div', 'sw-water'), stage = el('b'), what = el('span'), gauge = el('i'), level = el('b');
  const meter = el('div', 'sw-gauge', el('span', '', 'Flood'), el('div', '', gauge), level);
  const root = el('div', 'sw', water, el('header', 'sw-top', el('div', 'sw-stage', stage, what), meter));
  const rack = mount(root, signal, drawCords, { cls: 'sw-cords' });
  const col = (cls: string, title: string) => { const pane = el('div', 'sw-scroll'); desk.append(el('section', cls, el('h2', '', title), pane)); return pane; };
  const desk = el('div', 'sw-desk'), headset = col('sw-calls', 'Your headset'), board = col('sw-board', 'Your houses'), book = col('sw-book', 'Your notebook');
  const idle = mount(headset, signal, drawIdle, { cls: 'sw-idle' }), calls = mount(headset, signal, drawRows, { cls: 'sw-list' }), scraps = mount(headset, signal, drawScraps, { cls: 'sw-scraps' });
  const houses = mount(board, signal, drawRows, { cls: 'sw-list sw-houses' }), notes = mount(book, signal, drawNotes, { cls: 'sw-notes' });
  const cables = document.createElementNS(svgNS, 'svg'); cables.setAttribute('class', 'sw-cables'); cables.setAttribute('aria-hidden', 'true');
  const say = el('p', 'sw-say'); say.setAttribute('role', 'status');
  // Spectators get the state of the exchange: what anyone was told is in somebody's notebook, and stays there.
  const tallies = (['Callers waiting', 'Put through', 'Hung up', 'Wrong numbers'] as const).map(t => ({ t, n: el('b', '', '0') }));
  if (spectating) root.classList.add('sw-watch');
  root.append(!spectating ? desk : el('div', 'sw-floor', el('div', 'sw-tallies', ...tallies.map(({ t, n }) => el('div', '', n, el('span', '', t)))), el('p', '', 'Only the operators can hear the callers and read the notebooks. Listen in.')), say, cables);
  const report = mount(root, signal, drawReport, { cls: 'sw-report' });
  report.root.hidden = true;
  ctx.stage.append(root);

  let snap: G.View | null = null, own: G.Own | null = null, picked: End | null = null, seen: Set<string> | null = null, notesKey = '', sayUntil = 0;
  const is = (a: End | null, b: End) => a?.on === b.on && a.id === b.id;
  const tell = (s: string, secs = 4) => { text(say, s); sayUntil = performance.now() + secs * 1000; };

  function pick(e: End | null) { picked = e && is(picked, e) ? null : e; lists(); }
  function plug(cord: number) {
    if (!snap || snap.phase !== 'play' || spectating) return;
    if (!picked) return tell('Pick a caller or one of your houses first, then a cord.');
    const s = snap.cords[cord];
    if (s === 'dead') return tell(`${G.CORDS[cord]} is underwater.`);
    if (s === 'talking' || s === 'ringing' || s === (picked.on === 'call' ? 'caller' : 'house')) return tell(`${G.CORDS[cord]} already has a ${picked.on === 'call' ? 'caller' : 'house'} on it. Try another.`);
    send({ a: 'plug', ...picked, cord });
    pick(null);
  }
  onKey(signal, {
    Escape: () => { pick(null); return false; },
    ...Object.fromEntries(G.CORDS.map((c, i) => ['Key' + c[0], () => { if (!snap || i >= snap.cords.length) return false; plug(i); }])),
  }, { buttons: true });

  /** Callers and houses, with whichever is picked up marked. */
  function lists() {
    if (!snap || !own) return;
    const { cords, phase } = snap;
    if (picked && !(picked.on === 'call' ? own.calls.some(c => c.id === picked!.id) : own.houses.some(x => x.house === picked!.id))) picked = null;
    const row = (end: End, cord: number | null, o: { label: string; sub?: string; urgent?: boolean }): Row => {
      const talking = cord !== null && cords[cord] === 'talking';
      return { ...end, cord, talking, picked: is(picked, end), urgent: !!o.urgent, label: o.label, sub: o.sub ?? '', note: end.on === 'call' || cord === null ? '' : `${talking ? 'Talking on' : 'On'} ${G.CORDS[cord]}` };
    };
    calls.show(own.calls.map(c => row({ on: 'call', id: c.id }, c.cord, { label: G.CALLERS[c.caller], sub: `“${G.words(c)}”`, urgent: c.left / c.full < 0.3 })));
    // Houses handed over mid-match still go in order.
    houses.show([...own.houses].sort((a, b) => a.house - b.house).map(x => row({ on: 'house', id: x.house }, x.cord, { label: G.HOUSES[x.house] })));
    own.calls.forEach((c, i) => {
      const box = calls.root.children[i], secs = `${Math.ceil(c.left)}s`;
      text(box.querySelector('small')!, c.cord === null ? secs : cords[c.cord] === 'ringing' ? 'Ringing…' : `On ${G.CORDS[c.cord]}. ${secs}`);
      box.querySelector<HTMLElement>('.sw-bar')!.style.scale = `${Math.max(0, c.left / c.full)} 1`;
    });
    rack.root.classList.toggle('ready', !!picked);
    ctx.hint(phase !== 'play' || spectating ? '' : picked ? forDevice({ keys: 'Now pick a cord, or press its letter. Esc cancels.', pad: 'Now pick a cord and press A. B cancels.', touch: 'Now tap a cord. Tap your pick again to cancel.' }) : 'Pick a caller or a house, then a cord. The caller and the house must be on the same one.');
  }
  function drawRows(list: Row[]): ComponentChild {
    return list.map(({ on, id, label, sub, note, cord, talking, picked, urgent }) =>
      h('div', { key: id, class: `sw-row${cord === null ? '' : ' on'}${picked ? ' picked' : ''}${urgent ? ' urgent' : ''}`, 'data-cord': cord ?? undefined, style: { '--cord': cord === null ? '' : TINT[cord] } },
        h(Button, { cls: 'sw-main', pressed: picked, disabled: talking, focus: `${on} ${id}`, act: () => pick({ on, id }) }, h('i', { class: 'sw-jack' }), h('div', null, h('b', null, label), h('span', null, sub)), on === 'call' ? h('small', null) : h('small', null, note)),
        cord === null || talking ? null : h(Button, { cls: 'sw-pull', act: () => send({ a: 'pull', on, id }) }, 'Pull'),
        on === 'call' ? h('i', { class: 'sw-bar' }) : null));
  }
  function drawCords(list: G.Cord[]): ComponentChild {
    return list.map((s, i) => h('button', { type: 'button', key: i, class: 'sw-cord', 'data-s': s, disabled: spectating, style: { '--cord': TINT[i] }, onClick: () => plug(i) },
      h('i', null, G.CORDS[i][0]), h('span', null, h('b', null, G.CORDS[i]), h('small', null, STATE[s]))));
  }
  function drawScraps(list: G.Own['scraps']): ComponentChild {
    return list.map(s => h('div', { key: s.caller, class: 'sw-scrap' }, h('small', null, 'Crossed wire'), h('b', null, `${G.CALLERS[s.caller]}, on someone’s line`), h('span', null, `“${G.scrapWords(s.kin)}”`)));
  }
  function drawIdle(mode: 'intro' | 'quiet'): ComponentChild {
    if (mode === 'quiet') return h('p', null, 'No one on your line. Someone else may need your notebook.');
    return [
      h('p', null, 'You need to hear each other. If you aren’t on a voice call, start one.'),
      h('ol', null, ['A caller asks for someone. Read it out.', 'Between you, work out who they want and which house that person is in.', 'Agree on a cord. You plug the caller into it. Whoever has the house on their board plugs the house into the same cord.', 'Lost callers and wrong numbers raise the water. At 100% the exchange floods.'].map(t => h('li', null, t))),
    ];
  }

  function notebook(list: G.Note[]) {
    const key = same(list);
    if (key === notesKey) return;
    notesKey = key;
    const words = new Set(list.map(G.noteWords)), fresh = seen ? [...words].filter(w => !seen!.has(w)) : [];
    if (fresh.length) tell(fresh.length === 1 ? `New in your notebook: ${fresh[0]}` : `${fresh.length} new lines in your notebook`, 7);
    seen = words;
    const line = (n: G.Note): Line => { const w = G.noteWords(n), name = G.NAMES[n.who]; return { at: n.k === 'moved' ? n.at : '', name, rest: w.slice(name.length), fresh: fresh.includes(w) }; };
    const moved = list.filter(n => n.k === 'moved').reverse();
    notes.show([
      ...(moved.length ? [{ title: 'Moved tonight', moved: true, lines: moved.map(line) }] : []),
      ...GROUPS.flatMap(([title, has]) => {
        const some = list.filter(has).sort((a, b) => G.noteWords(a).localeCompare(G.noteWords(b)));
        return some.length ? [{ title, moved: false, lines: some.map(line) }] : [];
      })]);
    if (fresh.length) book.scrollTop = 0;
  }
  function drawNotes(groups: Notes): ComponentChild {
    return groups.map(g => h('div', { key: g.title, class: g.moved ? 'sw-slip' : undefined }, h('h3', null, g.title),
      g.lines.map(l => h('p', { key: l.name + l.rest, class: l.fresh ? 'new' : '' }, l.at ? h('small', null, l.at) : null, h('b', null, l.name), l.rest))));
  }

  function drawReport(r: G.Report): ComponentChild {
    const sum = (i: number) => r.stages.reduce((a, s) => a + s[i], 0), lost = sum(1), wrong = sum(2);
    const row = (name: string, cells: number[], cls?: string) => h('tr', { class: cls }, h('th', { scope: 'row' }, name), cells.map(n => h('td', null, n)));
    const verdict = !r.won ? `The water reached the exchange at ${r.hour}.` : !lost && !wrong ? 'A perfect night. Nobody was cut off and no wire was crossed.' : !lost ? 'Nobody was left hanging. The valley is safe.' : 'The water never reached the exchange.';
    return [h('h2', null, r.won ? 'Dawn' : 'Flooded'), h('p', null, verdict),
      h('table', null, h('thead', null, h('tr', null, ['', 'Put through', 'Hung up', 'Wrong number'].map(t => h('th', { scope: 'col' }, t)))),
        h('tbody', null, r.stages.map((s, i) => (s.some(Boolean) ? row(G.STAGES[i][0], s) : null)), row('All night', [0, 1, 2].map(sum), 'sum'))),
      h('p', null, `Best run ${r.streak} in a row` + (r.fastest === null ? '' : `. Fastest call ${Math.round(r.fastest)} seconds`))];
  }

  function view(v: G.View, mine: G.Own) {
    snap = v; own = mine;
    const left = Math.max(0, v.left);
    ctx.clock(v.phase === 'intro' ? `Lines open in ${Math.ceil(left)}` : v.phase === 'play' ? `${G.hour(v.done)} (${mmss(left)} to dawn)` : '');
    text(stage, v.phase === 'intro' ? spectating ? 'The operators are reading their notebooks' : 'Read your notebook' : G.STAGES[v.stage][0]);
    text(what, v.phase === 'intro' ? spectating ? 'Each has a different one' : 'Nobody else can see it' : G.stageText(settings, v.stage));
    text(level, `${Math.round(v.water)}%`); gauge.style.scale = `${v.water / G.FULL} 1`; meter.classList.toggle('high', v.water >= 65);
    water.style.height = `${v.water}%`;
    rack.show(v.cords);
    [v.waiting, v.through, v.lost, v.wrong].forEach((n, i) => text(tallies[i].n, String(n)));
    idle.show(v.phase === 'intro' ? 'intro' : mine.calls.length || mine.scraps.length ? null : 'quiet');
    lists();
    scraps.show(mine.scraps);
    notebook(mine.notes);
    report.show(v.report);
    for (const e of v.events) heard(e, v);
  }
  function heard(e: G.GameEvent, v: G.View) {
    const play = (s: (k: A.Kit) => void) => A.effect(s, v.clock);
    if (e.e === 'seats') {
      const name = ctx.players().find(p => p.id === e.id)?.name ?? 'Someone';
      ctx.feed(e.here ? `${name} took a seat` : `${name} dropped. Their lines and notes were shared out`);
      return;
    }
    switch (e.e) {
      case 'call': play(S.bell); break;
      case 'plug': play(S.plug); break;
      case 'pull': play(S.pull); break;
      case 'through': play(S.through); break;
      case 'wrong': play(S.wrong); ctx.feed(`Wrong number. Water +${G.WRONG}%`); tell('Wrong number! That house didn’t have who they wanted.'); break;
      case 'lost': play(S.lost); ctx.feed(`A caller was lost. Water +${G.LOST}%`); tell('A caller was lost. The water is rising.'); break;
      case 'moved': play(S.slip); ctx.feed('Someone moved house. One of you has the slip'); break;
      case 'dead': play(S.fizz); ctx.feed('A cord went underwater'); tell('A cord went underwater.'); break;
      case 'stage':
        play(S.thunder); ctx.feed(`${G.STAGES[v.stage][0]}: ${G.stageText(settings, v.stage)}`);
        replay(root, 'flash');
    }
  }

  // ---- controller ----
  const pad = actions(ctx, { way: stick({ keys: 'none' }), read: stick({ keys: 'none', pad: 'right' }), press: button({ pad: ['A'] }), back: button({ pad: ['B'] }) });
  let again = 0;
  function tick() {
    const { way, read, press, back } = pad.read(), now = performance.now() / 1000, { dx, dy } = way;
    if (spectating || !snap) return;
    if (read.y) book.scrollTop += read.y * 18;
    const step = way.hit || !!(dx || dy) && now >= again;
    if (step) again = now + (way.hit ? FIRST : NEXT);
    if (!step && !press.hit && !back.hit) return;
    const spots = [...root.querySelectorAll<HTMLButtonElement>('button')].filter(e => !e.disabled && e.getClientRects().length), at = spots.find(e => e === document.activeElement);
    const main = (e: End) => [...root.querySelectorAll<HTMLElement>('.sw-main')].find(b => b.dataset.focus === `${e.on} ${e.id}`);
    if (back.hit && picked) { const was = picked; pick(null); main(was)?.focus(); return; }
    if (!at) { if (step || press.hit) (spots.find(e => e.classList.contains('sw-main')) ?? spots[0])?.focus(); return; }
    if (press.hit) {
      const was = picked;
      at.click();
      // Straight on to the cords, and back once it is plugged in.
      if (picked && !was) rack.root.querySelector<HTMLElement>('[data-s=free]')?.focus();
      else if (was && !picked && at.parentElement === rack.root) main(was)?.focus();
      return;
    }
    if (!step) return;
    // Dead ahead beats off to the side.
    const mid = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, from = mid(at);
    const far = (e: Element) => { const to = mid(e), x = to.x - from.x, y = to.y - from.y, [ahead, aside] = dy ? [y * dy, Math.abs(x)] : [x * dx, Math.abs(y)]; return ahead > 4 ? ahead + aside * 2 : Infinity; };
    ranked(spots.filter(e => far(e) < Infinity), e => -far(e))[0]?.focus();
  }

  let drawn = '';
  function frame() {
    if (sayUntil && performance.now() > sayUntil) { sayUntil = 0; text(say, ''); }
    if (!snap || !own) return;
    const base = root.getBoundingClientRect(), paths: string[] = [];
    for (const list of [calls, houses]) for (const box of list.root.querySelectorAll<HTMLElement>('.sw-row.on')) {
      const cord = Number(box.dataset.cord), a = box.querySelector('.sw-jack')!.getBoundingClientRect(), b = rack.root.children[cord].getBoundingClientRect(), pane = box.closest('.sw-scroll')!.getBoundingClientRect();
      const x = a.left + a.width / 2, y = a.top + a.height / 2;
      if (y < pane.top || y > pane.bottom) continue; // scrolled out of sight
      const x1 = x - base.left, y1 = y - base.top, x2 = b.left + b.width / 2 - base.left + (list === calls ? -8 : 8), y2 = b.bottom - base.top - 3, top = Math.min(y1, pane.top - base.top); // straight up past the other rows, then across
      paths.push(`${TINT[cord]}|M${x1.toFixed(0)} ${y1.toFixed(0)}V${top.toFixed(0)}C${x1.toFixed(0)} ${(top - 40).toFixed(0)} ${x2.toFixed(0)} ${(y2 + 40).toFixed(0)} ${x2.toFixed(0)} ${y2.toFixed(0)}`);
    }
    const key = paths.join();
    if (key === drawn) return;
    drawn = key;
    cables.replaceChildren(...paths.flatMap(p => {
      const [c, d] = p.split('|');
      return [['#0b1220', 9], [c, 5]].map(([stroke, w]) => { const e = document.createElementNS(svgNS, 'path'); e.setAttribute('d', d); e.setAttribute('stroke', String(stroke)); e.setAttribute('stroke-width', String(w)); return e; });
    }));
  }
  return { view, tick, frame };
}

export const switchboard = G.GAME.client({ art, tutorial, open });
