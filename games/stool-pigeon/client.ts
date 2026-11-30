import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { FEATHER, INK, LAMP, glyph, icon, paintCat, paintLetter, paintPigeon, paintRoom, paintVote, stationSvg, svg } from './board.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { replaying } from '../../shared/client/replay.ts';
import { pen } from '../../shared/client/draw.ts';
import { Timeline } from '../../shared/client/timeline.ts';
import { Floats } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { mixPoint } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { BODY, DISPLAY, labelAt, type Ink } from '../../kit/canvas/text.ts';
import { View, fitWorld } from '../../kit/canvas/view.ts';
import { mmss } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { device, forDevice, onDevice } from '../../kit/input/device.ts';
import { onKey } from '../../kit/input/guard.ts';
import { pointIn } from '../../kit/input/pointer.ts';
import { mod } from '../../kit/math.ts';
import { Predictor } from '../../kit/net/predictor.ts';
import { Smooth } from '../../kit/net/smooth.ts';
import { button as pageButton, el, show, text } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, Dot, Icon, h } from '../../kit/ui/parts.ts';

const EDGE: Ink = { edge: INK, base: 'alphabetic' };
const CALLS = ['Not me', 'Saw something', 'Was fouled', 'Was clean'];

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal } = ctx;
  const timeline = new Timeline<G.View>(), keys = new Predictor<{ dx: number; dy: number }>(120), off = new Smooth<'x' | 'y'>({ axes: ['x', 'y'], jump: 1.5, rate: 12 });

  // ---- the page ----
  const root = el('div', 'sp');
  ctx.stage.append(root);
  type Tally = { done: number; of: number; strikes: number; limit: number; flying: number };
  const status = mount<Tally>(root, signal, t => [
    h('span', null, 'Delivered ', h('b', null, `${t.done} of ${t.of}`)),
    h('span', null, 'Strikes ', h('b', { class: 'sp-x' }, '✕'.repeat(Math.min(t.strikes, t.limit))), h('b', { class: 'sp-o' }, '✕'.repeat(Math.max(0, t.limit - t.strikes)))),
    h('span', { class: 'sp-air' }, t.flying ? `${t.flying} in the air` : ''),
  ], { cls: 'sp-status' });
  const room = el('div', 'sp-view'), stage = new Stage(room, 'The post loft'), { g } = stage;
  root.append(room);
  const { disc, ring, pill, box } = pen(g);
  const secret = pageButton('sp-secret', () => { covered = !covered; });
  room.append(secret);
  type Card = { title: string; body: string; small: string; cat: boolean; color: number; lines: string[] };
  const card = mount<Card>(room, signal, c => [
    h('h2', null, c.color >= 0 ? h(Dot, { color: c.color }) : null, c.title), h('p', null, c.body),
    c.small ? h('small', null, c.small) : null, c.lines.length ? h('ul', null, c.lines.map(l => h('li', null, l))) : null,
  ], { cls: 'sp-card' });
  card.show(null);
  const files = mount<G.Case[]>(root, signal, all => [h('b', null, 'Caught by the cat'), all.map((c, i) => h('span', { class: 'sp-case' }, `${i + 1}`, c.prints.map(({ station, print }) => {
    const words = `${G.TITLES[station]}: ${print ? `${print.name}’s feather was on it` : 'no feather on it'}`;
    return h('i', { role: 'img', title: words, 'aria-label': words }, Icon({ svg: stationSvg(station) }), print ? Icon({ svg: svg(FEATHER, COLORS[print.color]) }) : h('em', null, 'none'));
  })))], { cls: 'sp-files' });
  files.show(null);
  type Suspect = { id: number; who: string; color: number; note: string; on: boolean; no: boolean; at: boolean };
  const line = mount<{ title: string; list: Suspect[] }>(root, signal, ({ title, list }) => [h('b', null, title), list.map((p, i) => h(Button, {
    key: p.id, focus: `${p.id}`, act: () => point(p.id), pressed: p.on, disabled: p.no, cls: p.at ? 'at' : '',
    children: [h('small', { class: 'sp-k' }, `${i + 1}`), h(Dot, { color: p.color }), h('span', null, p.who), h('small', { class: 'sp-n' }, p.note)],
  }))], { cls: 'sp-line' });
  const field = el('input'), form = el('form', '', field);
  Object.assign(field, { maxLength: G.TALK_MAX, autocomplete: 'off', ariaLabel: 'Say something' });
  form.onsubmit = e => {
    e.preventDefault();
    if (field.value.trim()) ctx.send({ a: 'talk', text: field.value });
    field.value = ''; field.blur();
  };
  field.onkeydown = e => { if (e.code === 'Escape') field.blur(); };
  const call = (n: number) => ctx.send({ a: 'call', n }), calls = CALLS.map((_, n) => pageButton('', () => call(n))), acts = el('div', 'sp-acts', ...calls, form);
  onDevice(() => {
    calls.forEach((b, n) => text(b, forDevice({ keys: `${'ZXCV'[n]}  `, pad: `${'↑→↓←'[n]}  `, touch: '' }) + CALLS[n]));
    field.placeholder = forDevice({ keys: 'Say something (Enter)', pad: 'Say something', touch: 'Say something' });
  }, signal);
  acts.hidden = ctx.spectating;
  root.append(acts);

  let snap: G.View | null = null, own: G.Own | null = null, eye = new View(1, 0, 0), body: G.Body | null = null, chosen = 0, dirtyOn = false, showing: boolean | null = null;
  let target: { x: number; y: number } | null = null, foundSeen: number | null = null, covered = false;
  let faces = new Map<number, { x: number; y: number; face: number; step: number }>(), says = new Map<number, { text: string; at: number }>();
  const puffs = new Floats({ secs: 2.2, rise: 0.6, size: 0.5 });
  let birds: { at: number; y: number }[] = [], flash = -9;

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? 'A pigeon';
  const mine = () => snap?.players.find(p => p.id === myId);
  const free = () => { const p = mine(); return !!p && !p.caged && (snap!.phase === 'play' || (snap!.phase === 'grill' && snap!.trial?.id !== myId)); };

  function view(m: G.View, o: G.Own) {
    const now = performance.now() / 1000;
    snap = m; own = o;
    timeline.push(m, now);
    reconcile(m, o.ack);
    // What a wipe found is said only on screen, and only to whoever wiped.
    if (o.found && foundSeen !== null && o.found.n !== foundSeen) {
      const [x, y] = G.SPOTS[o.found.station];
      puffs.add(o.found.fouled ? 'It was fouled!' : 'It was clean', x, y - 0.7, { color: o.found.fouled ? '#ff8f7a' : '#a9f0c8' });
    }
    foundSeen = o.found?.n ?? 0;
    for (const e of m.events) onEvent(e, m, now);
    hud(m, o);
  }
  function reconcile(m: G.View, ack: number) {
    const me = mine(), before = body;
    body = me ? { x: me.x, y: me.y } : null;
    keys.snap(ack, body && free() ? k => G.walk(body!, k.dx, k.dy, TICK) : null);
    if (!free()) keys.clear();
    if (body && before) off.shift(myId, before, body);
  }

  // ---- controls ----
  function point(id: number) {
    if (!snap || id === myId) return;
    if (snap.phase === 'grill' && snap.trial?.id === myId) ctx.send({ a: 'sing', id });
    else ctx.send({ a: 'eye', id: mine()?.eye === id ? 0 : id });
  }
  /** With a controller, one suspect at a time is picked out, and a trigger stares at them. */
  function choose(by: number) {
    const n = snap?.players.length ?? 0;
    for (let i = 0; i < n; i++) { chosen = mod(chosen + by, n); if (snap!.players[chosen].id !== myId) return; }
  }
  const act = (label: string, text: string) => ({ label, text, cls: 'sp-act', in: 'sp-pad' });
  const input = actions(ctx, {
    walk: stick({ dpad: false, touch: { label: 'Walk', cls: 'sp-walk' } }),
    wipe: button({ keys: ['KeyE'], pad: ['X', 'B'], touch: act('Wipe the tool', 'Wipe') }),
    act: button({ keys: ['Space'], pad: ['A'], touch: act('Pick up, put down or work', 'Work') }),
    dirty: button({ keys: ['KeyF'], pad: ['Y'], touch: act('Foul the next tool', 'Foul'), run: () => ctx.send({ a: 'dirty' }) }),
    hide: button({ keys: ['KeyQ'], pad: ['LT'], run: () => { covered = !covered; } }),
    before: button({ pad: ['LB'], run: () => choose(-1) }), after: button({ pad: ['RB'], run: () => choose(1) }),
    stare: button({ pad: ['RT'], run: () => { const p = snap?.players[chosen]; if (p) point(p.id); } }),
    ...Object.fromEntries(CALLS.map((_, n) => [`call${n}`, button({ keys: [`Key${'ZXCV'[n]}`], pad: [(['up', 'right', 'down', 'left'] as const)[n]], run: () => call(n) })])),
    ...Object.fromEntries([...Array(8).keys()].map(n => [`eye${n}`, button({ keys: [`Digit${n + 1}`], run: () => { const p = snap?.players[n]; if (p) point(p.id); } })])),
  }, { into: root });
  if (!ctx.spectating) onKey(signal, { Enter: () => { if (snap?.phase === 'over') return false; field.focus(); } });
  stage.cv.addEventListener('pointerdown', e => { if (e.button === 0) target = eye.world(pointIn(stage.cv, e)); }, { signal });
  function tick() {
    const { walk, act, wipe } = input.read();
    let { x: dx, y: dy } = walk;
    if (dx || dy) target = null;
    else if (target && body) {
      const x = target.x - body.x, y = target.y - body.y, d = Math.hypot(x, y);
      const near = G.spotAt(body), same = near >= 0 && near === G.spotAt(target) && Math.hypot(body.x - G.SPOTS[near][0], body.y - G.SPOTS[near][1]) < 1.3;
      if (d < 0.12 || (same && snap?.phase === 'play')) target = null; else { dx = x / Math.max(d, 0.1); dy = y / Math.max(d, 0.1); }
    }
    if (!own || own.role === 'watching' || snap?.phase === 'over') return;
    const go = free() && !!body;
    ctx.send({ a: 'move', ...keys.send({ dx, dy }, go), act: act.on, wipe: wipe.on });
    if (!go) { target = null; return; }
    G.walk(body!, dx, dy, TICK);
  }

  // ---- words ----
  function hud(m: G.View, o: G.Own) {
    const me = mine();
    ctx.clock(m.phase === 'over' ? '' : m.phase === 'grill' ? `Grilling ${mmss(m.left)}` : mmss(m.shift));
    status.show({ done: m.delivered, of: m.quota, strikes: m.strikes, limit: m.limit, flying: m.flying });
    ctx.marks(new Map(m.players.map(p => [p.id, { out: p.caged > 0, note: p.caged ? `caged ${Math.ceil(p.caged)}` : p.cleared ? 'cleared' : '' }])));
    ctx.banner(m.phase !== 'verdict' || !m.trial ? '' : m.trial.caged ? `${who(m.trial.id)} was innocent. Strike!` : `${who(m.trial.id)} walks free`);
    secrets(m, o); lineup(m); cards(m, o);
    files.show(m.cases.length ? m.cases : null);
    const on = !!me && m.phase !== 'over', zone = input.zone('dirty');
    if (on !== showing) input.show(showing = on);
    if (zone) show(zone, on && dirtyOn);
    calls.forEach(b => (b.disabled = !me));
    field.disabled = !me;
    ctx.hint(hint(m, o));
  }
  function hint(m: G.View, o: G.Own): string {
    const me = mine();
    if (o.role === 'watching' || !me) return ctx.spectating ? '' : 'You are watching. You play from the next match.';
    if (m.phase === 'grill') {
      if (m.trial!.id === myId) return 'You are on the stool. ' + forDevice({ keys: 'Press a number to sing on someone, or Enter to talk your way out.', pad: 'LB and RB pick someone, RT sings on them.', touch: 'Tap a name to sing on them, or talk your way out.' });
      return me.caged ? 'You are in the cage, so you have no vote.' : `Stand left to cage ${who(m.trial!.id)}, right to let them go.`;
    }
    if (m.phase !== 'play') return '';
    if (me.caged) return `You are caged for ${Math.ceil(me.caged)} more seconds.`;
    if (!m.shift) return 'The shift is over. Waiting for the last letters.';
    const at = G.spotAt(me), st = m.stations[at], work = input.name('act'), wipe = input.name('wipe'), l = me.carry;
    if (l) {
      if (l.done === G.STEPS) return at === G.WINDOW ? `${work} sends the letter out.` : 'This letter is done. Take it to the window on the right.';
      const next = l.steps[l.done];
      if (at === G.TRAY) return `Take this to ${G.TITLES[next].toLowerCase()}. ${work} puts it back in the tray.`;
      if (at !== next) return `This letter needs ${G.TITLES[next].toLowerCase()} next.`;
      return st.letter && st.letter.steps[st.letter.done] === at ? `The ${G.TITLES[at].toLowerCase()} is taken. Wait, or put yours back in the tray.` : `${work} puts the letter down here.`;
    }
    if (me.job) return 'Keep holding…';
    if (at === G.TRAY) return m.tray ? `${work} takes a letter.` : 'No letters waiting. Finish the ones already out.';
    if (st?.letter) {
      if (st.letter.steps[st.letter.done] !== at) return `${work} picks up the letter. Hold ${wipe} to wipe the tool.`;
      if (st.letter.last === myId) return `You did the last job on this one, so someone else does this. Hold ${wipe} to wipe.`;
      return `Hold ${work} to work on it. Hold ${wipe} to wipe the tool first.`;
    }
    if (st) return `Nothing to work on here. Hold ${wipe} to wipe the tool.`;
    return forDevice({ keys: 'WASD or arrows to walk, or click. Get letters from the tray on the left. Press 1 to 8 to stare at a suspect.', pad: 'Get letters from the tray on the left. LB and RB pick a suspect, RT stares.', touch: 'Tap the room to walk, or use your left thumb. Get letters from the tray on the left.' });
  }
  function secrets(m: G.View, o: G.Own) {
    const d = o.dirty, hide = covered && m.phase !== 'over';
    const label = hide ? `Role hidden (${forDevice({ keys: 'Q', pad: 'LT', touch: 'tap' })})` : o.role === 'watching' ? 'Watching' : o.role === 'crew' ? 'Honest pigeon' : !d ? '' : d.armed ? 'Stool pigeon: your next job fouls the tool' : d.wait > 0 ? `Stool pigeon: dirty work in ${Math.ceil(d.wait)}` : `Stool pigeon: press ${input.name('dirty')} for dirty work`;
    text(secret, label);
    secret.classList.toggle('cat', !hide && o.role === 'cat'); secret.classList.toggle('armed', !hide && !!d?.armed);
    show(secret, !ctx.spectating && m.phase !== 'intro' && m.phase !== 'over');
    dirtyOn = o.role === 'cat' && !hide;
  }
  function lineup(m: G.View) {
    const singing = m.phase === 'grill' && m.trial?.id === myId, me = mine(), n = new Map<number, number>();
    for (const p of m.players) if (p.eye) n.set(p.eye, (n.get(p.eye) ?? 0) + 1);
    const here = m.players.filter(p => ctx.players().find(q => q.id === p.id)?.connected).length, pad = device() === 'pad' && !!me;
    if (pad && m.players[chosen]?.id === myId) choose(1);
    line.show(m.phase === 'over' ? null : { title: ctx.spectating ? 'Stares' : singing ? 'Sing on' : 'Stare at', list: m.players.map((p, i) => ({
      id: p.id, who: who(p.id), color: p.color, note: p.cleared ? 'cleared' : n.get(p.id) ? `${n.get(p.id)}/${G.needed(here - 1)}` : '',
      on: singing ? m.trial!.sing === p.id : me?.eye === p.id, no: p.id === myId || !me || (singing ? false : p.cleared || m.phase !== 'play'), at: pad && i === chosen,
    })) });
  }
  const SECRET = (role: G.Own['role']): [title: string, text: string] => ({
    crew: ['You are an honest pigeon', 'Get the letters out. One of you is fouling the tools, so watch who was where. Wipe a tool if you don’t trust it.'],
    cat: ['You are the stool pigeon', `Press ${input.name('dirty')}, then do a job or wipe a tool. It looks the same, but that tool ruins the next letter. Working leaves your feather on it. Wiping doesn’t.`],
    watching: ['Who is the stool pigeon?', 'One of these pigeons is secretly fouling the tools. Keep an eye on who works where.'],
  } satisfies Record<G.Own['role'], [string, string]>)[role];
  function cards(m: G.View, o: G.Own) {
    let c: Card | null = null;
    if (m.phase === 'intro') {
      const [title, body] = covered ? ['Role hidden', `Press ${forDevice({ keys: 'Q', pad: 'LT' })} to look.`] : SECRET(o.role);
      c = { title, body, cat: o.role === 'cat' && !covered, color: -1, lines: [], small: `Each letter needs three jobs, and nobody does two in a row. Send ${m.quota} before the shift ends. ${m.limit} strikes and the cat wins.` };
    } else if (m.phase === 'over' && m.left > 0 && m.reveal) {
      const r = m.reveal;
      c = {
        title: `${r.name} was the stool pigeon`, body: `${r.why} ${r.win === 'crew' ? 'The crew wins!' : r.win === 'cat' ? 'The stool pigeon wins!' : 'No winner.'}`, cat: false, color: r.color, small: '',
        lines: r.fouls.length ? r.fouls.slice(-7).map(f => `${mmss(f.at)}  Fouled the ${G.TITLES[f.station].toLowerCase()} while ${f.how === 'work' ? 'working' : 'wiping'}${f.hit ? ', and it spoiled a letter' : ''}`) : ['They never fouled a thing.'],
      };
    }
    card.root.classList.toggle('cat', !!c?.cat);
    card.show(c);
  }

  // ---- events ----
  function onEvent(e: G.GameEvent, m: G.View, now: number) {
    const p = 'id' in e ? m.players.find(q => q.id === e.id) : undefined, pan = p ? (p.x / G.W) * 2 - 1 : 0;
    const play = (s: (k: A.Kit) => void) => A.effect(s, m.clock, pan);
    const say = (id: number, s: string) => { if (!replaying()) says.set(id, { text: s, at: now }); ctx.feed(`${who(id)}: ${s}`); play(S.coo(p?.color ?? 0)); };
    switch (e.e) {
      case 'take': play(S.take); break;
      case 'put': play(S.put); break;
      case 'stamp': play(S.stamp); break;
      case 'wiped': play(S.wiped); break;
      case 'launch': play(S.launch); if (!replaying()) birds.push({ at: now, y: 5 }); break;
      case 'home': play(S.home); puffs.add('Delivered!', 16.2, 3.4, { color: '#a9f0c8' }); break;
      case 'caught': play(S.caught); if (!replaying()) flash = now; puffs.add('The cat got it!', 15.6, 3.4, { color: '#ff8f7a' }); ctx.feed('The cat caught a letter'); break;
      case 'call': say(e.id, e.n >= 2 ? `The ${G.TITLES[e.station].toLowerCase()} ${G.CALLS[e.n]}` : G.CALLS[e.n]); break;
      case 'talk': say(e.id, e.text); break;
      case 'grill': play(S.grill); target = null; ctx.feed(`${who(e.id)} is on the stool`); break;
      case 'sing': says.set(e.id, { text: `It was ${who(e.on)}!`, at: now }); ctx.feed(`${who(e.id)} sings on ${who(e.on)}`); play(S.coo(p?.color ?? 0)); break;
      case 'verdict': play(e.caged ? S.cage : S.spring); ctx.feed(e.caged ? `${who(e.id)} was caged` : `${who(e.id)} walks free`); break;
      case 'freed': play(S.spring); ctx.feed(`${who(e.id)} is out, and cleared`); break;
    }
  }

  // ---- drawing ----
  const label = (s: string, x: number, y: number, size: number, color: string, font = BODY) => labelAt(g, s, x, y, size, { ...EDGE, color, font });
  function steps(l: G.LetterView, x: number, y: number) {
    pill(x - 0.72, y - 0.23, 1.44, 0.46, 0.2, '#1a1626dd');
    l.steps.forEach((s, i) => {
      const cx = x + (i - 1) * 0.45;
      if (i === l.done) disc(cx, y, 0.24, '#fff5');
      icon(g, s, cx, y, 0.34, i < l.done);
      if (i < l.done) { g.strokeStyle = '#a9f0c8'; g.lineWidth = 0.07; g.beginPath(); g.moveTo(cx - 0.12, y); g.lineTo(cx - 0.03, y + 0.1); g.lineTo(cx + 0.14, y - 0.12); g.stroke(); }
    });
  }
  function bubble(s: string, x: number, y: number) {
    const cam = eye, cv = stage.cv;
    g.save(); g.translate(x, y);
    const size = Math.max(12, cam.k * 0.34), words = s.split(' '), lines: string[] = [''];
    for (const w of words) for (const part of w.match(/.{1,26}/gu) ?? []) { const t = lines.at(-1)! + (lines.at(-1) ? ' ' : '') + part; if (t.length > 26 && lines.at(-1)) lines.push(part); else lines[lines.length - 1] = t; }
    g.scale(1 / cam.k, 1 / cam.k); g.font = `700 ${size}px "Bricolage Grotesque"`; g.textAlign = 'center';
    const w = Math.max(...lines.map(l => g.measureText(l).width)) + size, h = lines.length * size * 1.2 + size * 0.6;
    const cx = Math.max(w / 2 + 4 - (x * cam.k + cam.x), Math.min(0, cv.width - w / 2 - 4 - (x * cam.k + cam.x))) || 0, top = Math.max(-h, 4 - (y * cam.k + cam.y));
    pill(cx - w / 2, top, w, h, size * 0.45, '#fff6e0', INK, size * 0.14);
    g.fillStyle = INK; lines.forEach((l, i) => g.fillText(l, cx, top + size * (1.2 + i * 1.2)));
    g.restore();
  }
  function frame(now: number, dt: number) {
    if (!stage.begin() || !snap || !own) return;
    const m = snap, reduced = still();
    eye = fitWorld(stage, { x: 0, y: 0, w: G.W, h: G.H }, { room: { left: 0.5, right: 0.5, top: 0.8, bottom: 0.6 } });
    stage.still('room', eye, paintRoom);
    eye.apply(g);
    paintCat(g, Math.min(1, m.strikes / m.limit), reduced ? 1 : now);
    if (m.phase === 'grill' || m.phase === 'verdict') {
      paintVote(g);
      label('Cage them', 3.5, 5.2, 0.8, '#ff9d8c', DISPLAY); label('Let them go', 13.8, 5.2, 0.8, '#9ff0c4', DISPLAY);
      label(String(m.trial?.cage ?? 0), 3.5, 6.5, 1.1, '#fff', DISPLAY); label(String(m.trial?.spring ?? 0), 13.8, 6.5, 1.1, '#fff', DISPLAY);
    }
    for (let i = 0; i < Math.min(5, m.tray); i++) paintLetter(g, 0.72 + (i % 2) * 0.06, 5.45 - i * 0.22, 0);
    label('In', 0.72, 3.95, 0.4, '#fff'); label('Out', 17.4, 3.3, 0.4, '#fff');
    m.stations.forEach((s, i) => {
      const [x, y] = G.SPOTS[i];
      if (s.print) glyph(g, FEATHER, x + 0.68, y + 0.16, 0.42, COLORS[s.print.color]);
      if (s.letter) { paintLetter(g, x + 0.26, y - 0.12, s.letter.done); steps(s.letter, x + 0.1, y - 0.78); }
      if (!covered && own!.dirty?.stations.includes(i)) { ring(x - 0.48, y - 0.08, 0.5, '#b7ff4a', 0.07); label('fouled', x, y + 0.95, 0.32, '#c9ff7a'); }
    });

    off.fade(dt);
    const { a, b, f } = timeline.at(now, 0.1), o = off.get(myId);
    const spots = m.players.map(p => {
      const P = a.players.find(q => q.id === p.id) ?? p, Q = b.players.find(q => q.id === p.id) ?? P;
      const at = p.id === myId && body && free() ? { x: body.x + o.x, y: body.y + o.y } : mixPoint(P, Q, f, 1.5);
      const s = faces.get(p.id) ?? { ...at, face: at.x < 9 ? 1 : -1, step: 0 }, vx = at.x - s.x, d = Math.hypot(vx, at.y - s.y);
      if (Math.abs(vx) > 0.008) s.face = Math.sign(vx);
      s.step = d > 0.004 ? s.step + d * 5 : 0;
      Object.assign(s, at); faces.set(p.id, s);
      return { p, ...at, s };
    }).sort((p, q) => p.y - q.y);
    for (const { p, x, y } of spots) {
      const t = spots.find(q => q.p.id === p.eye);
      if (!t) continue;
      g.setLineDash([0.12, 0.16]); g.strokeStyle = COLORS[p.color] + 'bb'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(x, y - 0.3); g.lineTo(t.x, t.y - 0.3); g.stroke(); g.setLineDash([]);
    }
    for (const { p, x, y, s } of spots) {
      const t = spots.find(q => q.p.id === p.eye), d = t ? Math.hypot(t.x - x, t.y - y) || 1 : 1;
      const on = m.trial?.id === p.id && m.phase === 'grill', away = !ctx.players().find(q => q.id === p.id)?.connected;
      g.globalAlpha = away ? 0.4 : 1;
      if (p.id === myId) { g.strokeStyle = '#fff'; g.lineWidth = 0.06; g.beginPath(); g.ellipse(x, y + 0.42, 0.52, 0.19, 0, 0, 7); g.stroke(); }
      if (p.cleared) ring(x, y - 0.1, 0.72, '#a9f0c8', 0.06);
      paintPigeon(g, COLORS[p.color], { x, y, face: s.face, step: reduced ? 0 : s.step, peck: p.job?.kind === 'work' ? (reduced ? 1 : Math.abs(Math.sin(now * 9))) : 0, wipe: p.job?.kind === 'wipe' && !reduced, look: t ? [(t.x - x) / d, (t.y - y) / d] : null, now });
      if (p.carry) { paintLetter(g, x + s.face * 0.66, y - 0.28, p.carry.done); steps(p.carry, x, y - 1.15); }
      if (p.job) { box(x - 0.55, y - 1.02, 1.1, 0.17, INK); box(x - 0.5, y - 0.98, p.job.u, 0.09, p.job.kind === 'work' ? LAMP : '#8fd7ff'); }
      if (m.heat?.id === p.id) ring(x, y - 0.1, 0.85, '#ff5a48', 0.12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m.heat.u);
      if (on) ring(x, y - 0.1, 0.85, LAMP, 0.07);
      if (p.caged) { g.strokeStyle = '#d8c9a8'; g.lineWidth = 0.06; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(x + i * 0.3, 0.4 + Math.abs(i) * 0.1); g.lineTo(x + i * 0.3, 2.1); g.stroke(); } }
      label(who(p.id), x, y + 0.82, 0.32, p.id === myId ? LAMP : '#fff');
      g.globalAlpha = 1;
    }
    birds = birds.filter(q => now - q.at < 0.9);
    for (const q of birds) { const u = (now - q.at) / 0.9; g.globalAlpha = 1 - u; paintPigeon(g, '#cfd3de', { x: 16.6 + u * 1.2, y: q.y - u * 2.2, face: 1, step: 0, peck: 0, wipe: !reduced, look: null, now }); paintLetter(g, 17.2 + u * 1.2, q.y - u * 2.2, G.STEPS, 0.7); g.globalAlpha = 1; }
    puffs.draw(g, eye.at, now, EDGE);
    for (const { p, x, y } of spots) {
      const s = says.get(p.id);
      if (s && now - s.at < 2.5 + s.text.length * 0.06) bubble(s.text, x, y - 1.3);
    }
    if (now - flash < 0.5 && !reduced) { stage.pixels(); g.fillStyle = `rgba(217,56,43,${0.3 * (1 - (now - flash) / 0.5)})`; g.fillRect(0, 0, stage.w, stage.h); }
  }
  return { view, tick, frame };
}

export const stoolPigeon = G.GAME.client({ art, tutorial, open });
