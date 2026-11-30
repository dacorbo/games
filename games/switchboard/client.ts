import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import * as A from '../../shared/client/audio.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';

const TINT = ['#f2a93b', '#7fc6e8', '#e8865a', '#b9a2f0', '#f2745f', '#a8d672', '#f0d264', '#f09ac0']; // the letter and name say which cord it is; this only helps
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const btn = (cls: string, ...kids: (Node | string)[]) => { const b = el('button', cls, ...kids) as HTMLButtonElement; b.type = 'button'; return b; };
const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
const STATE: Record<G.Cord, string> = { free: 'Free', caller: 'Caller on', house: 'House on', ringing: 'Ringing', talking: 'In use', dead: 'Underwater' };
const svgNS = 'http://www.w3.org/2000/svg';
type End = { on: 'call' | 'house'; id: number };
type Row = { box: HTMLElement; main: HTMLButtonElement; label: HTMLElement; sub: HTMLElement; bar: HTMLElement | null; secs: HTMLElement; pull: HTMLButtonElement; end: End; cord: number | null };

function open(ctx: GameContext): GameScreen {
  const { signal } = ctx, settings = ctx.settings as G.Settings;
  const root = el('div', 'sw'), water = el('div', 'sw-water');
  const stage = el('b', ''), what = el('span', ''), gauge = el('i', ''), level = el('b', '');
  const meter = el('div', 'sw-gauge', el('span', '', 'Flood'), el('div', '', gauge), level);
  const rack = el('div', 'sw-cords'), calls = el('div', 'sw-list'), scraps = el('div', 'sw-scraps'), houses = el('div', 'sw-list sw-houses'), notes = el('div', 'sw-notes'), idle = el('div', 'sw-idle');
  const col = (cls: string, title: string, ...kids: Node[]) => el('section', cls, el('h2', '', title), el('div', 'sw-scroll', ...kids));
  const report = el('div', 'sw-report'); report.hidden = true;
  const cables = document.createElementNS(svgNS, 'svg'); cables.setAttribute('class', 'sw-cables'); cables.setAttribute('aria-hidden', 'true');
  const say = el('p', 'sw-say'); say.setAttribute('role', 'status');
  root.append(water, el('header', 'sw-top', el('div', 'sw-stage', stage, what), meter), rack,
    el('div', 'sw-desk', col('sw-calls', 'Your headset', idle, calls, scraps), col('sw-board', 'Your houses', houses), col('sw-book', 'Your notebook', notes)), say, cables, report);
  // Spectators get the state of the exchange: what anyone was told is in somebody's notebook, and stays there.
  const tallies = (['Callers waiting', 'Put through', 'Hung up', 'Wrong numbers'] as const).map(t => ({ t, n: el('b', '', '0') }));
  if (ctx.spectating) {
    const floor = el('div', 'sw-floor', el('div', 'sw-tallies', ...tallies.map(({ t, n }) => el('div', '', n, el('span', '', t)))), el('p', '', 'Only the operators can hear the callers and read the notebooks. Listen in.'));
    root.querySelector('.sw-desk')!.replaceWith(floor); root.classList.add('sw-watch');
  }
  ctx.stage.append(root);

  let snap: G.View | null = null, own: G.Own | null = null, picked: End | null = null, cordCount = -1, notesKey: string | null = null, seen: Set<string> | null = null, sayUntil = 0;
  let cordBtns: { b: HTMLButtonElement; state: HTMLElement }[] = [];
  const rows = { call: new Map<number, Row>(), house: new Map<number, Row>() };
  const same = (a: End | null, b: End) => a?.on === b.on && a.id === b.id;
  const tell = (s: string, secs = 4) => { text(say, s); sayUntil = performance.now() + secs * 1000; };

  function choose(e: End) { picked = same(picked, e) ? null : e; mark(); }
  function plug(cord: number) {
    if (!snap || snap.phase !== 'play' || ctx.spectating) return;
    if (!picked) return tell('Pick a caller or one of your houses first, then a cord.');
    const s = snap.cords[cord];
    if (s === 'dead') return tell(`${G.CORDS[cord]} is underwater.`);
    if (s === 'talking' || s === 'ringing' || s === (picked.on === 'call' ? 'caller' : 'house')) return tell(`${G.CORDS[cord]} already has a ${picked.on === 'call' ? 'caller' : 'house'} on it. Try another.`);
    ctx.send({ a: 'plug', ...picked, cord } satisfies G.Input);
    picked = null; mark();
  }
  function mark() {
    for (const kind of ['call', 'house'] as const) for (const r of rows[kind].values()) { const on = same(picked, r.end); r.box.classList.toggle('picked', on); r.main.setAttribute('aria-pressed', String(on)); }
    rack.classList.toggle('ready', !!picked);
    ctx.hint(snap?.phase !== 'play' || ctx.spectating ? '' : picked ? 'Now pick a cord, or press its letter. Esc cancels.' : 'Pick a caller or a house, then a cord. The caller and the house must be on the same one.');
  }
  addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') { picked = null; mark(); return; }
    const i = G.CORDS.findIndex(c => e.code === 'Key' + c[0]);
    if (i >= 0 && snap && i < snap.cords.length) plug(i);
  }, { signal });

  function row(end: End): Row {
    const label = el('b', ''), sub = el('span', ''), secs = el('small', ''), bar = end.on === 'call' ? el('i', 'sw-bar') : null;
    const main = btn('sw-main', el('i', 'sw-jack'), el('div', '', label, sub), secs), pull = btn('sw-pull', 'Pull');
    const box = el('div', 'sw-row', main, pull, ...(bar ? [bar] : []));
    main.onclick = () => choose(end);
    pull.onclick = () => ctx.send({ a: 'pull', ...end } satisfies G.Input);
    return { box, main, label, sub, bar, secs, pull, end, cord: null };
  }
  function sync(kind: 'call' | 'house', list: { id: number; cord: number | null; label: string; sub: string; secs: string; frac: number }[], into: HTMLElement) {
    const map = rows[kind];
    for (const [id, r] of map) if (!list.some(x => x.id === id)) { r.box.remove(); map.delete(id); if (same(picked, r.end)) { picked = null; mark(); } }
    for (const x of list) {
      let r = map.get(x.id);
      if (!r) { map.set(x.id, (r = row({ on: kind, id: x.id }))); into.append(r.box); }
      const talking = x.cord !== null && snap!.cords[x.cord] === 'talking';
      text(r.label, x.label); text(r.sub, x.sub);
      text(r.secs, kind === 'house' ? (x.cord === null ? '' : talking ? `Talking on ${G.CORDS[x.cord]}` : `On ${G.CORDS[x.cord]}`) : x.secs);
      r.cord = x.cord; r.pull.hidden = x.cord === null || talking; r.main.disabled = talking;
      r.box.style.setProperty('--cord', x.cord === null ? '' : TINT[x.cord]);
      r.box.classList.toggle('on', x.cord !== null);
      if (r.bar) { r.bar.style.scale = `${Math.max(0, x.frac)} 1`; r.box.classList.toggle('urgent', x.frac < 0.3); }
    }
  }

  const GROUPS: [string, (n: G.Note) => boolean][] = [['Who lives where', n => n.k === 'lives'], ['Who does what', n => n.k === 'trade'], ['Who knows whom', n => n.k === 'kin']];
  function notebook(list: G.Note[]) {
    const key = JSON.stringify(list);
    if (key === notesKey) return;
    notesKey = key;
    const words = new Set(list.map(G.noteWords)), fresh = seen ? [...words].filter(w => !seen!.has(w)) : [];
    if (fresh.length) tell(fresh.length === 1 ? `New in your notebook: ${fresh[0]}` : `${fresh.length} new lines in your notebook`, 7);
    seen = words;
    const line = (n: G.Note) => {
      const w = G.noteWords(n), p = el('p', fresh.includes(w) ? 'new' : '');
      const i = w.startsWith(G.NAMES[n.who]) ? G.NAMES[n.who].length : 0;
      p.append(...(n.k === 'moved' ? [el('small', '', n.at)] : []), el('b', '', w.slice(0, i)), w.slice(i));
      return p;
    };
    const moved = list.filter(n => n.k === 'moved').reverse();
    notes.replaceChildren(
      ...(moved.length ? [el('div', 'sw-slip', el('h3', '', 'Moved tonight'), ...moved.map(line))] : []),
      ...GROUPS.flatMap(([title, has]) => {
        const some = list.filter(has).sort((a, b) => G.noteWords(a).localeCompare(G.noteWords(b)));
        return some.length ? [el('div', '', el('h3', '', title), ...some.map(line))] : [];
      }));
    if (fresh.length) notes.parentElement!.scrollTop = 0;
  }

  function cords(list: G.Cord[]) {
    if (cordCount !== list.length) {
      cordCount = list.length;
      cordBtns = list.map((_, i) => {
        const state = el('small', ''), b = btn('sw-cord', el('i', '', G.CORDS[i][0]), el('span', '', el('b', '', G.CORDS[i]), state));
        b.style.setProperty('--cord', TINT[i]);
        b.onclick = () => plug(i); b.disabled = ctx.spectating;
        return { b, state };
      });
      rack.replaceChildren(...cordBtns.map(c => c.b));
    }
    list.forEach((s, i) => { const { b, state } = cordBtns[i]; if (b.dataset.s !== s) b.dataset.s = s; text(state, STATE[s]); });
  }

  function showReport(r: G.Report) {
    const sum = (i: number) => r.stages.reduce((a, s) => a + s[i], 0), head = el('tr', '');
    for (const h of ['', 'Put through', 'Hung up', 'Wrong number']) head.append(el('th', '', h));
    const body = r.stages.flatMap((s, i) => {
      if (!s.some(Boolean)) return [];
      const tr = el('tr', '', el('th', '', G.STAGES[i][0]));
      for (const v of s) tr.append(el('td', '', String(v)));
      return [tr];
    });
    const total = el('tr', 'sum', el('th', '', 'All night'), ...[0, 1, 2].map(i => el('td', '', String(sum(i)))));
    const lost = sum(1), wrong = sum(2);
    const verdict = !r.won ? `The water reached the exchange at ${r.hour}.` : !lost && !wrong ? 'A perfect night. Nobody was cut off and no wire was crossed.' : !lost ? 'Nobody was left hanging. The valley is safe.' : 'The water never reached the exchange.';
    report.replaceChildren(el('h2', '', r.won ? 'Dawn' : 'Flooded'), el('p', '', verdict), el('table', '', head, ...body, total),
      el('p', '', `Best run ${r.streak} in a row` + (r.fastest === null ? '' : `. Fastest call ${Math.round(r.fastest)} seconds`)));
    report.hidden = false;
  }

  function view(v: G.View, mine: G.Own) {
    const first = !snap, before = snap?.phase;
    snap = v; own = mine;
    const left = Math.max(0, Math.ceil(v.left));
    ctx.clock(v.phase === 'intro' ? `Lines open in ${left}` : v.phase === 'play' ? `${G.hour(v.done)} (${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} to dawn)` : '');
    text(stage, v.phase === 'intro' ? ctx.spectating ? 'The operators are reading their notebooks' : 'Read your notebook' : G.STAGES[v.stage][0]);
    text(what, v.phase === 'intro' ? ctx.spectating ? 'Each has a different one' : 'Nobody else can see it' : G.stageText(settings, v.stage));
    text(level, `${Math.round(v.water)}%`); gauge.style.scale = `${v.water / G.FULL} 1`; meter.classList.toggle('high', v.water >= 65);
    water.style.height = `${v.water}%`;
    cords(v.cords);
    [v.waiting, v.through, v.lost, v.wrong].forEach((n, i) => text(tallies[i].n, String(n)));
    sync('call', mine.calls.map(c => ({ id: c.id, cord: c.cord, label: G.CALLERS[c.caller], sub: `“${G.words(c)}”`, frac: c.left / c.full,
      secs: c.cord !== null ? (v.cords[c.cord] === 'ringing' ? 'Ringing…' : `On ${G.CORDS[c.cord]}. ${Math.ceil(c.left)}s`) : `${Math.ceil(c.left)}s` })), calls);
    sync('house', [...mine.houses].sort((a, b) => a.house - b.house).map(h => ({ id: h.house, cord: h.cord, label: G.HOUSES[h.house], sub: '', secs: '', frac: 1 })), houses);
    // Houses handed over mid-match still go in order.
    const order = [...rows.house.values()].sort((a, b) => a.end.id - b.end.id);
    order.forEach((r, i) => { if (houses.children[i] !== r.box) houses.insertBefore(r.box, houses.children[i] ?? null); });
    const sk = JSON.stringify(mine.scraps);
    if (scraps.dataset.k !== sk) {
      scraps.dataset.k = sk;
      scraps.replaceChildren(...mine.scraps.map(s => el('div', 'sw-scrap', el('small', '', 'Crossed wire'), el('b', '', `${G.CALLERS[s.caller]}, on someone’s line`), el('span', '', `“${G.scrapWords(s.kin)}”`))));
    }
    const mode = v.phase === 'intro' ? 'intro' : mine.calls.length || mine.scraps.length ? '' : 'quiet';
    if (idle.dataset.m !== mode) {
      idle.dataset.m = mode;
      idle.replaceChildren(...(mode === 'intro' ? [
        el('p', '', 'You need to hear each other. If you aren’t on a voice call, start one.'),
        el('ol', '', ...['A caller asks for someone. Read it out.', 'Between you, work out who they want and which house that person is in.', 'Agree on a cord. You plug the caller into it. Whoever has the house on their board plugs the house into the same cord.', 'Lost callers and wrong numbers raise the water. At 100% the exchange floods.'].map(t => el('li', '', t))),
      ] : mode === 'quiet' ? [el('p', '', 'No one on your line. Someone else may need your notebook.')] : []));
    }
    notebook(mine.notes);
    if (first || before !== v.phase) mark();
    if (v.report && before !== 'over') showReport(v.report);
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
        root.classList.remove('flash'); void root.offsetWidth; root.classList.add('flash');
    }
  }

  let drawn = '';
  function frame() {
    if (sayUntil && performance.now() > sayUntil) { sayUntil = 0; text(say, ''); }
    if (!snap || !own) return;
    const base = root.getBoundingClientRect(), paths: string[] = [];
    for (const kind of ['call', 'house'] as const) for (const r of rows[kind].values()) {
      if (r.cord === null) continue;
      const a = r.main.querySelector('.sw-jack')!.getBoundingClientRect(), b = cordBtns[r.cord].b.getBoundingClientRect(), pane = r.box.closest('.sw-scroll')!.getBoundingClientRect();
      const x = a.left + a.width / 2, y = a.top + a.height / 2;
      if (y < pane.top || y > pane.bottom) continue; // scrolled out of sight
      const x1 = x - base.left, y1 = y - base.top, x2 = b.left + b.width / 2 - base.left + (kind === 'call' ? -8 : 8), y2 = b.bottom - base.top - 3, top = Math.min(y1, pane.top - base.top); // straight up past the other rows, then across
      paths.push(`${TINT[r.cord]}|M${x1.toFixed(0)} ${y1.toFixed(0)}V${top.toFixed(0)}C${x1.toFixed(0)} ${(top - 40).toFixed(0)} ${x2.toFixed(0)} ${(y2 + 40).toFixed(0)} ${x2.toFixed(0)} ${y2.toFixed(0)}`);
    }
    const key = paths.join();
    if (key === drawn) return;
    drawn = key;
    cables.replaceChildren(...paths.flatMap(p => {
      const [c, d] = p.split('|');
      return [['#0b1220', 9], [c, 5]].map(([stroke, w]) => { const e = document.createElementNS(svgNS, 'path'); e.setAttribute('d', d); e.setAttribute('stroke', String(stroke)); e.setAttribute('stroke-width', String(w)); return e; });
    }));
  }
  return { view, frame };
}

export const switchboard: ClientGame = { info: G.INFO, art, tutorial, open };
