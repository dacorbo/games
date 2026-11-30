import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import * as T from './track.ts';
import { paintHud, type Hud } from './hud.ts';
import { drawRide, portrait } from './models.ts';
import { Predictor, type Ran } from './predict.ts';
import { RIDES, stats } from './rides.ts';
import { INK, grow, makeEye, paintSky, paintWorld, words, type Eye, type Item, type Land } from './scene.ts';
import { tracks } from './tracks/index.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { controls } from '../../shared/client/controls.ts';
import { fit } from '../../shared/client/draw.ts';
import { padReader, steps, usingPad } from '../../shared/client/pad.ts';
import { touchButton, touchStick, usingTouch } from '../../shared/client/touch.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
export const nth = (n: number) => ['', '1st', '2nd', '3rd'][n] ?? `${n}th`;
const BACK = 8.3, UP = 3.9; // behind the middle of something short; longer things are further off
const SPARK = ['#cfc6cf', '#7fd0ff', '#ffd34d', '#ff6ad0'];

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx, settings = ctx.settings as G.Settings;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!, board = el('div', 'hm-board', cv), card = el('div', 'hm-box'), garage = el('div', 'hm-garage');
  cv.setAttribute('aria-label', 'The race');
  card.hidden = garage.hidden = true;
  const part = (cls: string, label: string, text = '') => { const e = el('div', 'hm-touch ' + cls, text); e.ariaLabel = label; return e; };
  const zSteer = part('steer', 'Steer'), zDrift = part('drift', 'Drift', 'DRIFT'), zBrake = part('brake', 'Brake', 'BRAKE'), zHonk = part('honk', 'Honk', 'HONK');
  ctx.stage.append(board, ...(ctx.spectating ? [] : [zSteer, zDrift, zBrake, zHonk]), card, garage);
  const read = controls(signal), readPad = padReader(), stick = touchStick(zSteer, signal), tDrift = touchButton(zDrift, signal), tBrake = touchButton(zBrake, signal), tHonk = touchButton(zHonk, signal);
  const ahead = new Predictor(myId);
  let snap: G.View | null = null, land: Land | null = null, trackAt = -1, arrived = 0, owed = 0, beeped = 9, cardKey = '', wasA = false, wasStep = 0, honk = false;
  let cam = { x: 0, y: 0, z: 0, yaw: 0, set: false }, shake = 0, watching = 0, doneAt = 0, hum = 0, headline = { text: '', c: '', at: -9 }, flashed = new Map<number, number>(), saidWrong = -9;
  let puffs: { x: number; y: number; z: number; vx: number; vy: number; vz: number; at: number; life: number; r: number; grow: number; c: string; line?: boolean }[] = [];
  let shouts: { text: string; x: number; y: number; z: number; at: number; c: string }[] = [];
  const honks = new Map<number, number>();

  const racer = (id: number) => snap?.racers.find(r => r.id === id);
  const who = (id: number) => (id === myId ? 'You' : racer(id)?.name ?? 'Someone');
  const color = (id: number) => COLORS[racer(id)?.color ?? 0];
  const clock = () => (snap ? snap.clock + performance.now() / 1000 - arrived : 0);
  const shout = (text: string, c = '#ffd34d') => { headline = { text, c, at: performance.now() / 1000 }; };

  function view(m: G.View, own: { ack: number }) {
    const was = snap;
    if (trackAt !== m.track) { trackAt = m.track; land = grow(T.build(tracks[m.track])); cam.set = false; }
    snap = m; arrived = performance.now() / 1000;
    if (was?.phase !== m.phase || was.lap !== m.lap) {
      beeped = 9; puffs = []; shouts = []; flashed.clear(); doneAt = 0; watching = 0;
      if (m.phase === 'grid') { cam.set = false; ahead.off.clear(); }
      if (m.phase === 'race' && was) { A.effect(S.go, m.clock); shout(m.lap === m.laps ? 'LAST LAP!' : 'LAST PLACE PICKS FIRST!'); }
    }
    ahead.snap(land!.t, m.cars, m.t, own.ack, m.phase === 'race');
    if (m.phase === 'grid' && Math.ceil(m.left) < beeped && m.left <= 3) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    for (const e of m.events) event(e);
    page(m);
  }

  // ---- driving ----
  addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('input,select'))) return;
    if (e.code === 'KeyH') honk = true;
    else if (e.code === 'Enter' && myTurn() && !(e.target instanceof Element && e.target.closest('button'))) pick();
  }, { signal });
  function tick() {
    const k = read(), pad = readPad(), ts = stick(), touch = usingTouch() && !usingPad();
    owed = Math.max(0, owed - TICK);
    const c: P.Control = { x: k.dx, y: -k.dy, d: k.a };
    if (pad) {
      const d = steps(pad), gas = pad.held('RT', 'A'), brake = pad.held('LT', 'B');
      const sx = pad.held('left', 'right') ? d.dx : pad.left.x;
      if (sx) c.x = Math.max(-1, Math.min(1, Math.round(sx * 11) / 10));
      if (brake) c.y = -1; else if (gas) c.y = 1;
      if (pad.held('RB', 'X', 'LB')) c.d = true;
      if (pad.hit('Y')) honk = true;
    }
    const td = tDrift(), tb = tBrake(), th = tHonk();
    if (touch) { if (ts.x) c.x = Math.max(-1, Math.min(1, Math.round(ts.x * 14) / 10)); c.y = tb ? -1 : k.dy ? c.y : 1; c.d ||= td; if (th && !wasHonk) honk = true; wasHonk = th; }
    if (!snap || !land) return;
    if (snap.phase === 'race' || snap.phase === 'grid') {
      // The server never answers a spectator, so nothing of theirs waits to be used.
      const run = ctx.spectating ? { ...c, seq: 0 } : ahead.send(c);
      ctx.send({ a: 'run', ...run } satisfies G.Input);
      if (snap.phase === 'race') for (const h of ahead.tick(land.t, run)) if (h.id === myId && OWN.has(h.e)) feel(h);
    } else if (snap.phase === 'pick' && myTurn()) {
      const s = pad ? steps(pad) : { dx: 0, dy: 0 }, step = (k.dx || s.dx) + (k.dy || s.dy) * 10;
      if (step && step !== wasStep) browse(k.dx || s.dx, k.dy || s.dy);
      wasStep = step;
      if ((k.a && !wasA && !(document.activeElement instanceof HTMLButtonElement)) || pad?.hit('A')) pick();
    }
    wasA = k.a;
    if (honk) { honk = false; ctx.send({ a: 'honk' } satisfies G.Input); }
    const sx = k.dx || (pad ? steps(pad).dx : 0);
    if ((doneAt || !ahead.cars.some(q => q.id === myId)) && sx && sx !== wasX) { const rest = ahead.cars.filter(q => q.life === 'run'), i = rest.findIndex(q => q.id === watching); if (rest.length) watching = rest[(i + sx + rest.length) % rest.length].id; }
    wasX = sx;
    engine();
  }
  let wasX = 0, wasHonk = false;
  /** The engine is a run of short notes, each carrying on from the last. */
  function engine() {
    const c = ahead.cars.find(q => q.id === myId), now = performance.now() / 1000;
    if (!c || !snap || (snap.phase !== 'race' && snap.phase !== 'grid') || c.life !== 'run' || now < hum) return;
    hum = now + 0.09;
    A.effect(S.engine(c.ride, snap.phase === 'race' ? P.speed(c) / RIDES[c.ride].top : 0.12, c.boost > 0, c.drift !== 0 && c.z <= 0, c.cond), clock());
  }

  // ---- what happens ----
  const OWN = new Set<P.Bump>(['pad', 'ramp', 'boost', 'drift', 'slick', 'land']);
  const side = (x: number, y: number) => Math.max(-1, Math.min(1, ((x - cam.x) * Math.cos(cam.yaw) - (y - cam.y) * Math.sin(cam.yaw)) / 12));
  const spray = (x: number, y: number, z: number, n: number, c: string[], v: number, r = 0.2, life = 0.7) => { if (!still) for (let i = 0; i < n; i++) { const a = Math.random() * 7; puffs.push({ x, y, z, vx: Math.cos(a) * v * Math.random(), vy: Math.sin(a) * v * Math.random(), vz: 1 + Math.random() * v, at: performance.now() / 1000, life: life * (0.6 + Math.random() * 0.6), r: r * (0.5 + Math.random()), grow: 0, c: c[i % c.length] }); } };
  /** Our own are heard and seen at once, not when the server agrees. */
  function feel(h: P.Hit) {
    // Corrections can replay a moment, and once is enough.
    const now = performance.now() / 1000, code = h.e.charCodeAt(0) * 131 + h.e.charCodeAt(1);
    if (now - (flashed.get(code) ?? -9) < 0.25) return;
    flashed.set(code, now);
    sound(h, true);
    if (h.e === 'boost') shout(['', 'NICE DRIFT!', 'GREAT DRIFT!', 'MONSTER DRIFT!'][h.n], SPARK[h.n]);
  }
  function sound(h: P.Hit, mine: boolean) {
    const t = clock(), x = mine ? 0 : side(h.x, h.y), vol = mine ? 1 : 0.5;
    if (h.e === 'pad') A.effect(S.pad(vol), t, x); else if (h.e === 'ramp') A.effect(S.ramp(vol), t, x); else if (h.e === 'boost') A.effect(S.boost(h.n, vol), t, x);
    else if (h.e === 'drift') A.effect(S.skid(vol), t, x); else if (h.e === 'slick') A.effect(S.splash(vol), t, x); else if (h.e === 'land') A.effect(S.land(vol), t, x);
  }
  function event(e: G.GameEvent) {
    const now = performance.now() / 1000, t = snap!.clock;
    if (e.e === 'honk') { honks.set(e.id, now); A.effect(S.honk(snap!.cars.find(c => c.id === e.id)?.ride ?? 0), t); return; }
    if (e.e === 'took') { A.effect(S.took, t); ctx.feed(`${who(e.id)} took ${RIDES[snap!.garage[e.slot].ride].name}`); return; }
    const mine = e.id === myId || e.by === myId, z = land ? T.height(land.t, e.x, e.y) : 0, near = mine || Math.hypot(e.x - cam.x, e.y - cam.y) < 45, x = side(e.x, e.y);
    const say = (text: string, c: string) => shouts.push({ text, x: e.x, y: e.y, z: z + 2, at: now, c });
    if (e.e === 'finish') {
      const place = snap!.racers.length - snap!.turns.indexOf(e.id);
      ctx.feed(`${who(e.id)} finished ${nth(place)}`);
      if (e.id === myId) { doneAt = now; shout(place === snap!.racers.length && place > 1 ? 'LAST. FIRST PICK!' : `${nth(place)} PLACE!`); A.effect(S.finish(place === 1), t); }
      spray(e.x, e.y, z + 1.5, 26, [color(e.id), '#fff6e0', '#ffd34d'], 7, 0.18, 1.1);
      return;
    }
    if (!near) return;
    if (OWN.has(e.e)) { if (e.id !== myId) sound(e, false); }
    else if (e.e === 'bump') { A.effect(S.crunch(e.n), t, x); spray(e.x, e.y, z + 0.8, Math.min(14, 3 + e.n), ['#ffd34d', '#fff6e0', '#8a98a5'], 4); if (e.n > 8) say('CRUNCH!', '#ffb0a0'); if (mine && !still) shake = Math.min(0.5, e.n * 0.03); }
    else if (e.e === 'wall' || e.e === 'block' || e.e === 'mover') { A.effect(S.crunch(e.n), t, x); spray(e.x, e.y, z + 0.8, Math.min(14, 3 + e.n * 0.7), ['#fff3dc', color(e.id), '#8a98a5'], 5); if (e.e !== 'wall' || e.n > 12) say(e.e === 'mover' ? 'BONK!' : 'CRASH!', '#ffb0a0'); if (e.id === myId && !still) shake = Math.min(0.5, e.n * 0.03); }
    else if (e.e === 'mend') { A.effect(S.mend, t, x); if (e.id === myId) say('Repairing', '#8ef06a'); }
    else if (e.e === 'wreck') { A.effect(S.wreck, t, x); spray(e.x, e.y, z + 1, 30, ['#ffd34d', '#ff8a3a', '#5b4a55', color(e.id)], 8, 0.3, 1.2); say('WRECKED!', '#ff6a4d'); if (e.id === myId) shout('YOU WRECKED IT!', '#ff8a70'); }
    else if (e.e === 'rescue' && e.id === myId) { cam.set = false; A.effect(S.rescue, t); shout('BACK ON THE ROAD', '#c4ecfb'); }
  }

  // ---- words and the garage ----
  const myTurn = () => snap?.phase === 'pick' && snap.turns[0] === myId;
  function page(m: G.View) {
    const t = Math.ceil(m.left), mine = racer(myId);
    ctx.clock(m.phase === 'over' ? '' : m.phase === 'race' && m.rush ? `Hurry! ${t}` : `Lap ${m.lap} of ${m.laps}`);
    ctx.marks(new Map(m.racers.filter(r => !r.bot).map(r => [r.id, { note: `${r.score} pts` }])));
    ctx.banner(m.phase === 'grid' && m.left <= 3 ? String(Math.max(1, t)) : m.phase === 'race' && m.t < 0.8 ? 'GO!' : '');
    const touch = usingTouch() && !usingPad(), pad = usingPad();
    ctx.hint(ctx.spectating ? (m.phase === 'race' && watching ? `Watching ${who(watching)}. Left and right change who you watch.` : '') : !mine ? 'You’re in from the next lap.' : m.phase === 'pick' ? myTurn() ? (touch ? 'Tap a ride, then tap it again to take it.' : pad ? 'Choose with the stick, A takes it.' : 'Arrows choose, Space takes it. Or just click one.') : `${who(m.turns[0] ?? 0)} ${m.turns[0] ? 'is choosing' : ''}`
      : m.phase === 'race' && doneAt ? 'You’re over the line. Left and right change who you watch.'
      : m.phase === 'race' || m.phase === 'grid' ? touch ? 'Drag on the left to steer. You’re always on the gas. Hold Drift through corners, let go to boost.' : pad ? 'RT gas, LT brake, hold RB or X to drift, Y honks.' : 'W gas, A/D steer, S brake. Hold Space to drift, let go to boost. H honks.' : '');
    card.hidden = m.phase !== 'card' && m.phase !== 'over';
    if (!card.hidden) results(m);
    garage.hidden = m.phase !== 'pick';
    if (!garage.hidden) showGarage(m);
    if (m.phase === 'pick' && m.left <= 3 && myTurn() && Math.ceil(m.left) < beeped) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    if (!myTurn()) beeped = m.phase === 'pick' ? 9 : beeped;
  }
  function results(m: G.View) {
    const key = JSON.stringify([m.phase, m.lap, m.racers.map(r => [r.id, r.score, r.gain, r.name])]);
    if (key === cardKey) return;
    cardKey = key;
    const over = m.phase === 'over', list = over ? m.racers : [...m.racers].sort((a, b) => (a.place || 99) - (b.place || 99)), n = list.length;
    card.replaceChildren(el('h2', '', over ? 'Final standings' : m.lap === m.laps - 1 ? 'One lap to go' : `Lap ${m.lap}`), el('table', '', ...list.map(r => {
      const dot = el('i', ''), slot = m.garage[r.slot], row = el('tr', r.id === myId ? 'me' : ''); dot.style.background = COLORS[r.color];
      row.append(el('td', 'place', over ? nth(list.findIndex(q => q.score === r.score) + 1) : r.place ? nth(r.place) : ''), el('th', '', dot, r.name + (r.id === myId ? ' (you)' : '')), el('td', '', r.time ? `${r.time.toFixed(1)}s` : r.place ? 'not in' : ''),
        el('td', 'ride', slot ? RIDES[slot.ride].name.replace('The ', '') : ''), el('td', slot && slot.cond < r.from - 25 ? 'cond bad' : 'cond', slot && r.place ? `${Math.round(r.from)}% → ${slot.cond}%` : ''), el('td', 'gain', r.place ? `+${r.gain}` : ''), el('td', 'score', String(r.score)));
      return row;
    })), el('p', '', over || n < 2 ? '' : m.turns[0] === myId ? 'You pick first from the garage.' : m.turns.at(-1) === myId ? 'You get whatever is left.' : `${racer(m.turns[0])?.name ?? 'Nobody'} picks first. You pick ${nth(m.turns.indexOf(myId) + 1)}.`.replace(/ You pick 0th\.$| You pick \.$/, '')));
  }
  let shelf: { key: string; cv: HTMLCanvasElement; b: HTMLButtonElement; tag: HTMLElement; bar: HTMLElement; pct: HTMLElement; drawn: string }[] = [], list = el('div', 'hm-rides'), head = el('div', 'hm-head'), queue = el('div', 'hm-queue'), shelfKey = '';
  garage.append(head, queue, list);
  function showGarage(m: G.View) {
    const key = `${m.lap}:${m.garage.map(s => s.ride).join()}`;
    if (key !== shelfKey) {
      shelfKey = key;
      shelf = m.garage.map((s, i) => {
        const cv = document.createElement('canvas'), tag = el('span', 'tag'), bar = el('i', ''), pct = el('b', ''), r = RIDES[s.ride];
        const b = el('button', 'hm-ride', cv, el('strong', '', r.name), el('small', '', r.quirk), el('span', 'stats', ...stats(r).map(([name, v]) => { const i = el('i', ''); i.style.width = `${v * 100}%`; return el('span', '', name, el('u', '', i)); })), el('span', 'state', 'Condition', el('u', '', bar), pct), tag) as HTMLButtonElement;
        b.onclick = () => { if (!myTurn()) return; const hot = snap!.look === i; b.blur(); if (!hot && usingTouch()) lookAt(i); else pick(i); };
        b.onpointerenter = e => { if (e.pointerType === 'mouse' && myTurn() && (e.movementX || e.movementY)) lookAt(i); };
        return { key, cv, b, tag, bar, pct, drawn: '' };
      });
      list.replaceChildren(...shelf.map(s => s.b));
      list.style.setProperty('--n', String(m.garage.length > 6 ? 4 : m.garage.length > 4 ? 3 : Math.max(2, Math.min(4, m.garage.length))));
    }
    const at = m.turns[0], mine = at === myId, c = color(at ?? 0);
    const title = !at ? 'Everyone to their rides!' : mine ? m.turns.length === 1 ? 'This is what’s left for you' : 'Your pick!' : `${who(at)} ${m.turns.length === 1 ? 'gets what’s left' : 'is choosing'}`;
    const count = at && m.turns.length > 1 ? ` ${Math.ceil(m.left)}` : '';
    if (head.textContent !== title + count) head.textContent = title + count;
    head.classList.toggle('mine', mine);
    const q = m.turns.map(id => `${id}:${racer(id)?.color}`).join();
    if (queue.dataset.q !== q) { queue.dataset.q = q; queue.replaceChildren(...m.turns.map(id => { const i = el('i', ''), s = el('span', id === myId ? 'me' : '', i, who(id)); i.style.background = color(id); return s; })); }
    m.garage.forEach((s, i) => {
      const u = shelf[i], hot = !!at && m.look === i && !s.by;
      u.b.classList.toggle('taken', !!s.by); u.b.classList.toggle('hot', hot); u.b.disabled = !!s.by || !mine;
      u.b.style.setProperty('--c', s.by ? color(s.by) : c);
      const tag = s.by ? who(s.by) : hot ? (mine ? 'Take it' : `${who(at!)}?`) : '';
      if (u.tag.textContent !== tag) u.tag.textContent = tag;
      u.bar.style.width = `${s.cond}%`; u.bar.style.background = s.cond > 60 ? '#8ed04b' : s.cond > 30 ? '#f08a24' : '#e2402b';
      if (u.pct.textContent !== `${s.cond}%`) u.pct.textContent = `${s.cond}%`;
    });
  }
  function lookAt(i: number) { if (snap && !snap.garage[i]?.by && snap.look !== i) { snap.look = i; A.click(); ctx.send({ a: 'look', lap: snap.lap, slot: i } satisfies G.Input); } }
  function pick(i = snap!.look) { if (myTurn()) ctx.send({ a: 'pick', lap: snap!.lap, slot: i } satisfies G.Input); }
  /** To the nearest ride still going that way on the screen. */
  function browse(dx: number, dy: number) {
    const m = snap!, box = (i: number) => { const r = shelf[i].b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    if (!shelf[m.look]) return;
    const from = box(m.look), free = m.garage.map((_, i) => i).filter(i => !m.garage[i].by && i !== m.look), d = (i: number) => { const p = box(i), x = p.x - from.x, y = p.y - from.y, [f, s] = dx ? [x * dx, Math.abs(y)] : [y * dy, Math.abs(x)]; return f > 4 ? f + s * 2 : Infinity; };
    const best = free.sort((a, b) => d(a) - d(b))[0];
    if (best !== undefined && d(best) < Infinity) lookAt(best);
    else if (dx && free.length) { const all = [...free].sort((a, b) => a - b); lookAt(dx > 0 ? all.find(i => i > m.look) ?? all[0] : all.findLast(i => i < m.look) ?? all.at(-1)!); }
  }
  function drawGarage(now: number) {
    snap!.garage.forEach((s, i) => {
      const u = shelf[i], hot = snap!.look === i && !s.by && !!snap!.turns.length, col = s.by ? racer(s.by)?.color ?? 0 : snap!.turns[0] ? racer(snap!.turns[0])?.color ?? 0 : 0;
      const key = `${s.by},${s.cond},${hot ? col : s.by ? col : 6},${u.cv.clientWidth},${u.cv.clientHeight}`;
      if (!(hot && !still) && u.drawn === key) return;
      u.drawn = key;
      const c = u.cv.getContext('2d')!, { w, h } = fit(c);
      if (w && h) portrait(c, 0, 0, w, h, s.ride, s.cond, hot || s.by ? col : 6, hot && !still ? 0.62 + now * 1.4 : Math.PI + 0.62, makeEye, !!s.by, now);
    });
  }

  // ---- drawing ----
  type Shown = { c: Ran; x: number; y: number; z: number; h: number };
  function frame(now: number, dt: number) {
    const { w, h } = fit(g), dpr = w / cv.clientWidth || 1;
    if (!snap || !land) return;
    ahead.fade(dt);
    const t = land.t;
    owed = Math.min(TICK, owed + dt);
    const on = snap.phase === 'race' ? owed : 0;
    const shown: Shown[] = ahead.cars.map(c => { const o = ahead.off.get(c.id); const x = c.x + c.vx * on + (o?.x ?? 0), y = c.y + c.vy * on + (o?.y ?? 0); return { c, x, y, z: T.height(t, x, y) + Math.max(0, c.z + (o?.z ?? 0)), h: c.h + (o?.h ?? 0) }; });
    let focus = shown.find(s => s.c.id === myId);
    if (snap.phase === 'race' && (!focus || (doneAt && now - doneAt > 2.2 && ahead.cars.some(c => c.life === 'run')))) {
      const run = shown.filter(s => s.c.life === 'run').sort((a, b) => b.c.prog - a.c.prog);
      if (!run.some(s => s.c.id === watching)) watching = run[0]?.c.id ?? 0;
      const f = shown.find(s => s.c.id === watching);
      if (f && f !== focus) focus = f;
    }
    focus ??= shown[0];
    if (focus) follow(focus, dt);
    shake = Math.max(0, shake - dt);
    const boost = focus && focus.c.boost > 0 && !still ? 1 : 0;
    fov += (1 - boost * 0.1 - fov) * (1 - Math.exp(-dt * 7));
    // A tall, narrow screen sees as much road as a wide one sees of the sides.
    const F = Math.min(h * 1.21, w * 1.15) * fov, jolt = () => (Math.random() - 0.5) * shake;
    const mid = h * (w < h ? 0.4 : 0.36) + tilt * F;
    const e = makeEye(g, w, h, cam.x + jolt(), cam.y, cam.z + jolt(), cam.yaw, F, mid), shot = { e, land, now, time: ahead.t, still };
    paintSky(shot);
    const items: Item[] = [], front = focus ? e.at(focus.x, focus.y, 0).d : 0;
    for (const s of shown) {
      const d = (s.x - e.x) * e.sin + (s.y - e.y) * e.cos;
      // Whoever is between the camera and us would fill the screen.
      if (s.c.id !== focus?.c.id && d < front - 2.5) continue;
      if (d < 1.2 || d > 230 || Math.abs((s.x - e.x) * e.cos - (s.y - e.y) * e.sin) > d * (w / F) * 0.6 + 8) continue;
      items.push({ d: d - 0.3, at: [s.x, s.y], draw: () => car(e, s, now, s.c.id !== focus?.c.id && d < front - 0.6) });
      trail(s, now, dt);
    }
    paintPuffs(e, items, now, dt);
    paintWorld(shot, items);
    const labels: { x: number; y: number; w: number }[] = []; // nearest first, so one name never covers another
    for (const s of shown.filter(s => s.c.id !== focus?.c.id).sort((a, b) => e.at(a.x, a.y, 0).d - e.at(b.x, b.y, 0).d)) name(e, s, now, dpr, labels);
    const own = focus && honks.get(focus.c.id);
    if (own && now - own < 0.8 && focus) { const p = e.at(focus.x, focus.y, focus.z + 2.6); words(g, 'HONK!', p.x, p.y, 30 * dpr, '#ffd34d', INK); }
    shouts = shouts.filter(s => now - s.at < 0.9);
    for (const s of shouts) { const p = e.at(s.x, s.y, s.z + (still ? 0 : (now - s.at) * 2)); if (p.d > 2) { g.globalAlpha = 1 - (now - s.at) / 0.9; words(g, s.text, p.x, p.y, Math.min(70, Math.max(16 * dpr, p.k * 0.6)), s.c, INK); g.globalAlpha = 1; } }
    if (focus && snap.phase === 'race') { behind(e, shown, focus, dpr); if (focus.c.boost > 0 && !still) rush(w, h, now); }
    if (snap.phase !== 'pick' && snap.phase !== 'card' && snap.phase !== 'over') {
      const me = focus && focus.c.id === myId ? focus.c : null;
      if (me && me.life === 'run' && snap.phase === 'race' && P.speed(me) > 3) { const at = T.locate(t, me.x, me.y, me.s); if (Math.cos(at.h - Math.atan2(me.vx, me.vy)) < -0.4) { if (saidWrong < 0) saidWrong = now; if (now - saidWrong > 0.7) shout('WRONG WAY!', '#ff8a70'); } else saidWrong = -9; }
      const hud: Hud = { m: snap, t, cars: shown, focus: focus?.c ?? null, mine: focus?.c.id === myId, myId, settings, headline: now - headline.at < 2.4 ? headline : null, dpr, now, still, touch: usingTouch() && !usingPad() };
      paintHud(g, w, h, hud);
    }
    if (snap.phase === 'pick') drawGarage(now);
  }
  let fov = 1, tilt = 0;
  function follow(s: Shown, dt: number) {
    const t = land!.t, v = P.speed(s.c), going = v > 4 ? Math.atan2(s.c.vx, s.c.vy) : s.h, back = Math.abs(T.turn(going - s.h)) > 1.9 ? s.h : s.h + T.turn(going - s.h) * 0.55;
    const road = T.locate(t, s.x, s.y, s.c.s), want = s.c.life === 'in' ? road.h : s.c.stun > 0 ? cam.yaw : back, far = Math.hypot(s.x - cam.x, s.y - cam.y) > 40;
    if (!cam.set || far) cam = { x: 0, y: 0, z: s.z + UP, yaw: want, set: true };
    cam.yaw += T.turn(want - cam.yaw) * (1 - Math.exp(-dt * 8.5));
    const sx = Math.sin(cam.yaw), sy = Math.cos(cam.yaw), ground = s.z - Math.max(0, s.c.z) * 0.55, slope = (T.height(t, s.x + sx * 14, s.y + sy * 14) - T.height(t, s.x - sx * 4, s.y - sy * 4)) / 18;
    const off = BACK + Math.max(0, RIDES[s.c.ride].l - 3) * 0.5; cam.x = s.x - sx * off; cam.y = s.y - sy * off;
    const wantZ = Math.max(ground + UP, T.height(t, cam.x, cam.y) + 1.9);
    cam.z += (wantZ - cam.z) * (far ? 1 : 1 - Math.exp(-dt * 14));
    tilt += (Math.max(-0.12, Math.min(0.12, slope * 0.55)) - tilt) * (1 - Math.exp(-dt * 4));
  }
  function car(e: Eye, s: Shown, now: number, faint: boolean) {
    const t = land!.t, x = Math.sin(s.h), y = Math.cos(s.h), c = s.c;
    const pitch = c.z > 0.1 ? Math.max(-0.2, Math.min(0.25, c.vz * 0.03)) : (T.height(t, s.x + x, s.y + y) - T.height(t, s.x - x, s.y - y)) / 2, roll = (T.height(t, s.x + y, s.y - x) - T.height(t, s.x - y, s.y + x)) / 2 + (RIDES[c.ride].turn < 1 ? 0.07 : 0.04) * c.steer * Math.min(1, P.speed(c) / 20);
    const bob = still ? 0 : Math.sin(now * 31 + c.id) * 0.012 * Math.min(1, P.speed(c) / 8);
    drawRide(e, t, { ride: c.ride, cond: c.cond, color: racer(c.id)?.color ?? 0, x: s.x, y: s.y, z: s.z + bob, h: s.h, pitch, roll, steer: c.steer, now, drift: c.drift, stun: c.stun, driver: true, ghost: c.life === 'in' || faint });
    if (c.boost > 0) for (const i of [-1, 1]) { const b = RIDES[c.ride], px = s.x - x * (b.l / 2 + 0.2) + y * i * b.w * 0.28, py = s.y - y * (b.l / 2 + 0.2) - x * i * b.w * 0.28, p = e.at(px, py, s.z + 0.5); if (p.d > 1.5) for (const [r, col] of [[0.34, '#f08a24'], [0.19, '#fff3b0']] as const) { g.fillStyle = col; g.beginPath(); g.ellipse(p.x, p.y, p.k * r * (0.8 + Math.random() * 0.4), p.k * r, 0, 0, 7); g.fill(); } }
  }
  /** Dust, sparks, smoke and suds left behind. */
  function trail(s: Shown, now: number, dt: number) {
    if (still || !snap || snap.phase !== 'race') return;
    const c = s.c, r = RIDES[c.ride], x = Math.sin(s.h), y = Math.cos(s.h), often = (n: number) => Math.random() < n * dt, v = P.speed(c), tail = (i: number) => ({ x: s.x - x * r.l * 0.45 + y * i * r.w * 0.42, y: s.y - y * r.l * 0.45 - x * i * r.w * 0.42 });
    const put = (i: number, o: Partial<typeof puffs[number]>) => puffs.push({ ...tail(i), z: s.z + 0.15, vx: c.vx * 0.25, vy: c.vy * 0.25, vz: 1, at: now, life: 0.5, r: 0.2, grow: 0.6, c: '#ffffff88', ...o });
    if (c.drift && c.z <= 0) for (const i of [-1, 1]) { if (often(28)) put(i, { c: '#e9e2e599' }); if (often(26)) put(i, { c: SPARK[P.tier(c.charge)], vx: c.vx * 0.5 + (Math.random() - 0.5) * 5, vy: c.vy * 0.5 + (Math.random() - 0.5) * 5, vz: 2 + Math.random() * 3, r: 0.1, grow: 0, life: 0.4 }); }
    else if (v > 8 && c.z <= 0) { const at = T.locate(land!.t, s.x, s.y, c.s); if (Math.abs(at.x) > at.half + 0.4 && often(22)) put(Math.random() < 0.5 ? -1 : 1, { c: land!.t.def.theme === 'pass' ? '#ffffffcc' : '#c9b58a99' }); }
    if (c.slick > 0 && often(26)) put(Math.random() - 0.5, { c: '#c4ecfbcc', vz: 3, r: 0.12, grow: 0 });
    if (c.cond < 45 && often(6 + (45 - c.cond) * 0.4)) put((Math.random() - 0.5) * 0.8, { z: s.z + 1, vz: 2, c: c.cond < 15 ? '#2b2430aa' : '#6a606699', r: 0.25, grow: 0.9, life: 0.9 });
    if (c.ride === 5 && often(9)) put((Math.random() - 0.5) * 2, { z: s.z + 1.2, c: '#ffffffaa', r: 0.14, grow: 0.05, vz: 1.5, life: 1 });
    if (c.draft > 0.45 && v > 14 && often(16)) put((Math.random() < 0.5 ? -1 : 1) * 1.6, { x: s.x + x * 2 + y * (Math.random() < 0.5 ? -1 : 1) * r.w * 0.7, y: s.y + y * 2 - x * (Math.random() < 0.5 ? -1 : 1) * r.w * 0.7, z: s.z + 0.4 + Math.random(), vx: 0, vy: 0, vz: 0, c: '#ffffffbb', r: 0.05, grow: 0, life: 0.35, line: true });
    if (c.mend > 0 && often(16)) put((Math.random() - 0.5) * 2, { z: s.z + 1, c: '#8ef06a', r: 0.13, grow: 0, vz: 3, life: 0.6 });
  }
  function paintPuffs(e: Eye, items: Item[], now: number, dt: number) {
    if (puffs.length > 320) puffs.splice(0, puffs.length - 320);
    puffs = puffs.filter(p => now - p.at < p.life);
    for (const p of puffs) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (!p.grow && !p.line) p.vz -= 9 * dt;
      const s = e.at(p.x, p.y, p.z), u = (now - p.at) / p.life;
      if (s.d < 1.5 || s.d > 120) continue;
      items.push({ d: s.d - 0.1, at: [p.x, p.y], draw: () => { g.globalAlpha = 1 - u; g.fillStyle = p.c; if (p.line) { const q = e.at(p.x + e.sin * 1.6, p.y + e.cos * 1.6, p.z); g.strokeStyle = p.c; g.lineWidth = Math.max(1, s.k * 0.05); g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(q.x, q.y); g.stroke(); } else { g.beginPath(); g.arc(s.x, s.y, Math.max(0.5, s.k * (p.r + p.grow * u)), 0, 7); g.fill(); } g.globalAlpha = 1; } });
    }
  }
  function name(e: Eye, s: Shown, now: number, dpr: number, labels: { x: number; y: number; w: number }[]) {
    const p = e.at(s.x, s.y, s.z + (s.c.ride === 6 ? 4.2 : s.c.ride === 4 ? 2.7 : 2.4)), honked = honks.get(s.c.id) ?? -9;
    if (p.d < 7 || p.d > 70) return;
    const px = Math.max(11 * dpr, Math.min(18 * dpr, p.k * 0.42)), text = racer(s.c.id)?.name ?? '', wide = text.length * px * 0.3;
    if (!labels.some(q => Math.abs(q.x - p.x) < q.w + wide && Math.abs(q.y - p.y) < px * 1.1)) { labels.push({ x: p.x, y: p.y, w: wide }); words(g, text, p.x, p.y, px, '#fff', INK, 'center', 'Bricolage Grotesque'); }
    if (now - honked < 0.8) words(g, 'HONK!', p.x, p.y - 20 * dpr, 20 * dpr, '#ffd34d', INK);
  }
  /** Who is coming up behind, out of sight. */
  function behind(e: Eye, shown: Shown[], me: Shown, dpr: number) {
    for (const s of shown) {
      const gap = T.ahead(land!.t, me.c.s, s.c.s);
      if (s === me || s.c.life !== 'run' || gap < 3 || gap > 22) continue;
      const a = T.locate(land!.t, s.x, s.y, s.c.s).x - T.locate(land!.t, me.x, me.y, me.c.s).x, x = Math.max(30 * dpr, Math.min(e.w - 30 * dpr, e.w / 2 + a * e.w * 0.06)), r = (14 - gap * 0.35) * dpr;
      g.fillStyle = color(s.c.id); g.strokeStyle = INK; g.lineWidth = 3 * dpr; g.beginPath(); g.moveTo(x, e.h - r * 2.4); g.lineTo(x + r, e.h - r * 0.6); g.lineTo(x - r, e.h - r * 0.6); g.closePath(); g.stroke(); g.fill();
    }
  }
  function rush(w: number, h: number, now: number) {
    g.strokeStyle = '#ffffff55'; g.lineWidth = Math.max(2, h * 0.004);
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283 + i * 0.7, u = (now * 2.6 + i * 0.37) % 1, r0 = 0.42 + u * 0.4; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * w * r0, h * 0.45 + Math.sin(a) * h * r0); g.lineTo(w / 2 + Math.cos(a) * w * (r0 + 0.09), h * 0.45 + Math.sin(a) * h * (r0 + 0.09)); g.stroke(); }
  }
  return { view, tick, frame };
}

export const handMeDowns: ClientGame = { info: G.INFO, art, tutorial, open };
