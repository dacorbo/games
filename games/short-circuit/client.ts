import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import * as T from './track.ts';
import { tracks } from './tracks/index.ts';
import { Predictor, type Ran } from './predict.ts';
import { Stage, type Arc, type Shown, type Spark } from './scene.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { controls } from '../../shared/client/controls.ts';
import { fit } from '../../shared/client/draw.ts';
import { padReader, usingPad } from '../../shared/client/pad.ts';
import { touchButton, touchStick, usingTouch } from '../../shared/client/touch.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const text = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; };
const nth = (n: number) => ['', '1st', '2nd', '3rd'][n] ?? `${n}th`;
/** More pixels than this is work nobody can see. */
const WIDEST = 1920;

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx, settings = ctx.settings as G.Settings;
  const cv = document.createElement('canvas'), g = cv.getContext('2d', { alpha: false })!;
  cv.setAttribute('aria-label', 'The room');
  const room = el('div', 'sc-room', cv), toast = el('div', 'sc-toast', el('b', ''), el('span', '')), intro = el('div', 'sc-intro'), card = el('div', 'sc-card');
  const place = el('div', 'sc-place'), lap = el('div', 'sc-lap'), power = el('div', 'sc-bar', el('span', '', 'Battery'), el('i', '', el('b', ''))), coil = el('div', 'sc-bar sc-coil', el('span', '', 'Boost'), el('i', '', el('b', '')));
  const board = el('ol', 'sc-board'), drive = el('div', 'sc-thumb sc-drive'), drift = el('div', 'sc-act sc-drift', 'Drift'), boost = el('div', 'sc-act sc-boost', 'Boost');
  for (const e of [toast, intro, card]) e.hidden = true;
  drive.ariaLabel = 'Steer'; drift.ariaLabel = 'Drift'; boost.ariaLabel = 'Boost';
  room.append(toast, intro, card);
  ctx.stage.append(el('div', 'sc-me', place, lap, power, coil), board, room, ...(ctx.spectating ? [] : [drive, el('div', 'sc-thumb sc-acts', boost, drift)]));
  const read = controls(signal), readPad = padReader(), stick = touchStick(drive, signal), readDrift = touchButton(drift, signal), readBoost = touchButton(boost, signal);
  const ahead = new Predictor(myId);
  let snap: G.View | null = null, track = T.build(tracks[0]), stage: Stage | null = null, arrived = 0, owed = 0, dark = 0, shake = 0;
  let sizeKey = '', sizedAt = 0, beeped = 9, cardKey = '', boardKey = '', news = { b: '', s: '', c: '#ffd34d', until: 0 }, whirred = 0, sipped = 0, wrong = 0;
  let sparks: (Spark & { vx: number; vy: number; vz: number; at: number; life: number })[] = [], arcs: (Arc & { at: number; by: number; id: number })[] = [], honks = new Map<number, number>(), words: { s: string; x: number; y: number; c: string; at: number }[] = [];
  const shift = new Set<string>();

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? (snap?.players.find(p => p.id === id)?.name || 'Someone');
  const color = (id: number) => snap?.players.find(p => p.id === id)?.color ?? 0;
  const me = () => ahead.cars.find(c => c.id === myId);
  const rules = (): P.Rules => ({ drain: settings.battery, bump: !!settings.bump, catchUp: !!settings.catchUp, dark: !!snap?.lights.off });
  const going = () => !!snap && snap.phase !== 'grid';
  const clock = () => (snap ? snap.clock + performance.now() / 1000 - arrived : 0);
  const bestKey = () => `short-circuit:best:${track.def.name}`;
  const best = () => { try { return Number(localStorage.getItem(bestKey())) || 0; } catch { return 0; } };
  const say = (b: string, s = '', c = '#ffd34d', secs = 1.6) => { news = { b, s, c, until: performance.now() / 1000 + secs }; };

  // ---- controls ----
  for (const type of ['keydown', 'keyup'] as const) addEventListener(type, e => {
    if (e.target instanceof Element && e.target.closest('button,input,select')) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') { if (type === 'keydown') shift.add(e.code); else shift.delete(e.code); }
    else if (e.code === 'KeyH' && type === 'keydown' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) honk();
  }, { signal });
  addEventListener('blur', () => shift.clear(), { signal });
  cv.addEventListener('pointerdown', () => honk(), { signal });
  const honk = () => ctx.send({ a: 'honk' } satisfies G.Input);
  function control(): P.Control {
    const k = read(), p = readPad(), s = stick(), hold = readDrift(), push = readBoost();
    let c: P.Control = { st: k.dx, gas: -k.dy, slide: k.a, push: shift.size > 0 };
    if (p && usingPad()) {
      const x = p.held('right') ? 1 : p.held('left') ? -1 : p.left.x;
      c = { st: Math.sign(x) * Math.abs(x) ** 1.4, gas: p.held('B', 'LT') || p.held('down') ? -1 : p.held('A', 'RT') ? 1 : 0, slide: p.held('X', 'RB'), push: p.held('Y', 'LB') };
      if (p.hit('up')) honk();
    } else if (usingTouch()) {
      // A thumb drives by itself; pulling the stick right back brakes.
      const back = s.y > 0.75 && Math.abs(s.x) < 0.5;
      c = { st: back ? 0 : Math.max(-1, Math.min(1, s.x * 1.5)), gas: back ? -1 : 1, slide: hold, push };
    }
    return { ...c, st: Math.round(Math.max(-1, Math.min(1, c.st)) * 16) / 16 };
  }
  function tick() {
    owed = Math.max(0, owed - TICK);
    const k = control();
    if (!snap) return;
    // The server never answers a spectator, so nothing of theirs waits to be used.
    const run = ctx.spectating ? { ...k, seq: 0 } : ahead.send(k);
    ctx.send({ a: 'run', ...run } satisfies G.Input);
    if (snap.phase === 'race') {
      ahead.tick(track, run, rules());
      const c = me(), now = performance.now() / 1000;
      if (c && !c.out && !c.done) {
        const v = Math.hypot(c.vx, c.vy);
        if (now - whirred > 0.13) { whirred = now; A.effect(S.whirr(Math.min(1, v / P.BOOST), c.boost, !c.charge), clock(), pan(c.x) * 0.4); }
        if (c.pad && c.charge < 1 && now - sipped > 0.16) { sipped = now; A.effect(S.sip(c.charge), clock(), pan(c.x)); }
        else if (!c.pad && c.charge > 0 && c.charge < 0.15 && now - sipped > 1.1) { sipped = now; A.effect(S.low, clock(), pan(c.x)); }
        const off = Math.abs(T.turn(track.at(c.s).a - Math.atan2(c.vx, c.vy)));
        wrong = v > 4 && off > 2.1 ? wrong + TICK : 0;
      }
      // Tyres.
      for (const q of ahead.cars) if (!q.out && !q.air && q.drift) stage?.mark(q.x, q.y, q.a);
    }
  }

  function view(m: G.View, own: { ack: number }) {
    const was = snap;
    if (!was || was.track !== m.track) { track = T.build(tracks[m.track]); stage = null; sizeKey = ''; }
    snap = m; arrived = performance.now() / 1000;
    if (was?.phase !== m.phase) {
      beeped = 9; cardKey = ''; news.until = 0;
      if (m.phase === 'grid') { ahead.off.clear(); stage?.clearMarks(); dark = 0; sparks = []; arcs = []; }
      if (m.phase === 'race' && was) A.effect(S.go, m.clock);
    }
    ahead.snap(track, m.cars, m.t, own.ack, rules(), m.phase === 'race');
    if (m.phase === 'grid') ahead.off.clear();
    if (m.phase === 'grid' && m.left <= 3 && Math.ceil(m.left) < beeped) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    for (const e of m.events) event(e);
    hud(m);
  }

  // ---- events ----
  const pan = (x: number) => Math.max(-1, Math.min(1, (x / T.W) * 2 - 1));
  function burst(x: number, y: number, z: number, cs: string[], n: number, v: number, life = 0.6) {
    if (still) n = Math.min(n, 3);
    const at = performance.now() / 1000;
    for (let i = 0; i < n; i++) { const a = Math.random() * 7, u = v * (0.3 + Math.random()); sparks.push({ x, y, z, r: 0.22 + Math.random() * 0.22, c: cs[i % cs.length], a: 1, vx: Math.cos(a) * u, vy: Math.sin(a) * u, vz: 2 + Math.random() * 6, at, life: life * (0.5 + Math.random()) }); }
    if (sparks.length > 160) sparks.splice(0, sparks.length - 160);
  }
  const word = (s: string, x: number, y: number, c: string) => words.push({ s, x, y, c, at: performance.now() / 1000 });
  function event(e: G.GameEvent) {
    const t = snap!.clock, now = performance.now() / 1000;
    if (e.e === 'back') { A.effect(S.lightsOn, t); return; }
    if (e.e === 'lap') {
      if (e.id !== myId) return;
      const left = snap!.laps - e.n, was = best(), record = !was || e.time < was;
      if (record) try { localStorage.setItem(bestKey(), String(e.time)); } catch { /* private mode */ }
      A.effect(S.lap(e.best), t); say(left === 1 ? 'Last lap!' : `Lap ${e.n + 1}`, `${e.time.toFixed(2)} sec${record ? ', your best here' : ''}`);
      return;
    }
    if (e.e === 'finish') {
      const c = ahead.cars.find(q => q.id === e.id);
      A.effect(S.finish(e.place === 1), t);
      if (c) burst(c.x, c.y, 1, [COLORS[color(e.id)], '#fff6e0', '#ffd34d'], 24, 12, 1);
      ctx.feed(`${who(e.id)} finished ${nth(e.place)}`);
      if (e.id === myId) say(nth(e.place) + '!', e.place === 1 ? 'You won the race' : 'You made it home', '#ffd34d', 5);
      return;
    }
    const mine = e.id === myId || ('by' in e && e.by === myId), p = pan(e.x);
    if (e.e === 'lights') {
      A.effect(S.lightsOut, t, p); burst(e.x, e.y, 1, ['#ffd27a'], 10, 8);
      say('Lights out!', e.id === myId ? 'You have long headlights. Steals count double.' : `${who(e.id)} hit the switch. Steals count double.`, '#b9a8ff', 1.8);
      ctx.feed(`${who(e.id)} turned off the lights`);
    } else if (e.e === 'dud') { if (mine) { A.effect(S.dud, t, p); word(snap!.lights.rest || snap!.t <= G.FIRST ? 'Not yet' : 'Not for the leader', e.x, e.y, '#d8d0e8'); } }
    else if (e.e === 'honk') { honks.set(e.id, now); A.effect(S.honk(color(e.id)), t, p); }
    else if (e.e === 'steal') {
      const by = e.by!, thief = ahead.cars.find(c => c.id === by), mark = ahead.cars.find(c => c.id === e.id), pct = Math.round(e.n! * 100);
      if (thief && mark) arcs.push({ x: mark.x, y: mark.y, x2: thief.x, y2: thief.y, a: 1, at: now, by, id: e.id });
      burst(e.x, e.y, 0.5, ['#fff59a', '#ffffff', '#ffd34d'], mine ? 16 : 8, 11, 0.5);
      if (mine) { A.effect(S.steal(by === myId), t, p); word(by === myId ? `+${pct}%` : `-${pct}%`, e.x, e.y + 2, by === myId ? '#9dffa5' : '#ff8a70'); ctx.feed(by === myId ? `You took ${pct}% off ${who(e.id)}` : `${who(by)} took ${pct}% off you`); if (!still && e.id === myId) shake = 0.25; }
      else A.effect(S.bump, t, p);
    } else if (e.e === 'bump') { burst(e.x, e.y, 0.5, ['#ffe0a0'], 4, 7, 0.3); if (mine) A.effect(S.bump, t, p); }
    else if (e.e === 'thud') { burst(e.x, e.y, 0.5, ['#ffd9a0', '#ffffff'], mine ? 7 : 4, 8, 0.35); if (mine) { A.effect(S.thud, t, p); if (!still) shake = 0.12; } }
    else if (e.e === 'zip') { if (mine) A.effect(S.zip, t, p); burst(e.x, e.y, 0.2, ['#ff9a3a', '#ffe08a'], 5, 6, 0.4); }
    else if (e.e === 'jump') { if (mine) A.effect(S.jump, t, p); }
    else if (e.e === 'land') { burst(e.x, e.y, 0.1, ['#d8c8b0'], 5, 6, 0.3); if (mine) A.effect(S.land, t, p); }
    else if (e.e === 'plug') { if (mine) A.effect(S.plug, t, p); }
    else if (e.e === 'dead') { burst(e.x, e.y, 1, ['#8a8296', '#5a5566'], 8, 4, 0.9); if (mine) { A.effect(S.dead, t, p); say('Flat battery!', 'Crawl to a green pad, or bump someone', '#ff8a70', 2.4); } ctx.feed(`${who(e.id)} ran flat`); }
    else if (e.e === 'rescue') { if (mine) { A.effect(S.rescue, t, p); word('Unstuck!', e.x, e.y, '#c4ecfb'); } }
  }

  // ---- words ----
  const racing = () => ahead.cars.filter(c => !c.out).sort((a, b) => (a.done || 1e9) - (b.done || 1e9) || b.prog - a.prog);
  function hud(m: G.View) {
    const t = Math.ceil(m.left), mine = m.cars.find(c => c.id === myId), order = racing(), at = order.findIndex(c => c.id === myId) + 1, alone = order.length === 1;
    ctx.clock(m.phase === 'over' ? '' : [m.races > 1 ? `Room ${m.race} of ${m.races}` : track.def.name, m.phase === 'race' && m.lights.off ? `Dark ${Math.ceil(m.lights.off)}` : '', m.phase === 'race' && m.rush ? `Hurry! ${t}` : ''].filter(Boolean).join(' · '));
    ctx.marks(new Map(m.players.filter(p => p.id > 0).map(p => {
      const c = m.cars.find(q => q.id === p.id);
      return [p.id, { out: !!c?.out, note: c?.out ? 'in next race' : m.races > 1 ? `${p.score} pts` : p.best ? `best ${p.best.toFixed(1)}s` : '' }];
    })));
    ctx.banner(m.phase === 'grid' && m.left <= 3 ? String(Math.max(1, t)) : m.phase === 'race' && m.t < 0.8 ? 'GO!' : '');
    intro.hidden = m.phase !== 'grid' || m.left <= 3;
    if (!intro.hidden && intro.dataset.race !== String(m.race)) {
      intro.dataset.race = String(m.race);
      intro.replaceChildren(el('b', '', track.def.name), el('p', '', track.def.tip), el('p', '', best() ? `Your best lap: ${best().toFixed(2)} sec` : `${m.laps} laps`));
    }
    place.hidden = !at || alone || m.phase === 'grid';
    if (!place.hidden && place.dataset.n !== String(at)) { place.dataset.n = String(at); const n = nth(at); place.replaceChildren(n.slice(0, -2), el('small', '', n.slice(-2))); }
    const laps = mine ? Math.min(m.laps, G.lapsDone(mine.prog, track.len) + 1) : 0;
    text(lap, ctx.spectating ? `Lap ${Math.min(m.laps, Math.max(0, ...order.map(c => G.lapsDone(c.prog, track.len))) + 1)}/${m.laps}` : !mine || mine.out ? 'You are in from the next race' : mine.done ? 'Finished' : `Lap ${laps}/${m.laps}`);
    const alive = !!mine && !mine.out;
    power.hidden = coil.hidden = !alive;
    if (alive) {
      const now = me() ?? mine!, pct = Math.ceil(now.charge * 100);
      text(power.firstElementChild!, now.pad && pct < 100 ? `Charging ${pct}%` : now.charge ? `Battery ${pct}%` : 'Battery flat');
      power.classList.toggle('sc-low', now.charge < 0.2);
      const bar = power.querySelector('b')!, c2 = coil.querySelector('b')!;
      bar.style.width = `${pct}%`; bar.style.background = now.charge > 0.5 ? '#8ed04b' : now.charge > 0.22 ? '#f2c230' : '#ff5a4a';
      c2.style.width = `${now.coil * 100}%`;
      text(coil.firstElementChild!, now.boost ? 'Boosting!' : now.draft ? 'Drafting' : now.drift ? 'Drifting' : 'Boost');
    }
    const key = JSON.stringify(order.map(c => [c.id, Math.ceil(c.charge * 100), !!c.done]));
    if (key !== boardKey) {
      boardKey = key;
      board.replaceChildren(...order.map(c => { const li = el('li', [c.id === myId ? 'me' : '', c.done ? 'out' : ''].join(' '), el('span', '', c.id === myId ? 'You' : who(c.id)), el('em', '', c.done ? '✓' : `${Math.ceil(c.charge * 100)}%`)); li.style.setProperty('--c', COLORS[color(c.id)]); li.title = who(c.id); return li; }));
    }
    const now = performance.now() / 1000, turned = wrong > 0.7 && m.phase === 'race';
    toast.hidden = m.phase !== 'race' || m.t < 0.8 || (now > news.until && !turned);
    if (!toast.hidden) {
      const [b, s, c] = turned ? ['Wrong way!', 'Turn around', '#ff8a70'] : [news.b, news.s, news.c];
      text(toast.firstElementChild!, b); text(toast.lastElementChild!, s); toast.style.setProperty('--c', c);
    }
    ctx.hint(m.phase === 'over' || ctx.spectating ? '' : !alive ? 'A race is on. You are in from the next one.' : mine!.done ? 'You are home. H honks.' : usingPad() ? 'Stick steers, RT or A drives, LT or B brakes, RB or X drifts, LB or Y boosts.' : usingTouch() ? 'Slide to steer, pull back to brake. Drifting fills your boost.' : 'W drives, A/D steer, S brakes, hold Space to drift, Shift boosts, H honks.');
    card.hidden = m.phase !== 'card' && m.phase !== 'over';
    if (!card.hidden) standings(m);
  }
  function standings(m: G.View) {
    const key = `${m.phase},${m.race},${m.players.map(p => [p.id, who(p.id), p.score]).join()}`;
    if (key === cardKey) return;
    cardKey = key;
    const tour = m.races > 1, laid = [...m.players].filter(p => p.place || p.score).sort((a, b) => (m.phase === 'over' && tour ? b.score - a.score : a.place - b.place));
    card.replaceChildren(el('h2', '', m.phase === 'over' && tour ? 'House tour' : track.def.name), el('table', '', ...laid.map(p => {
      const dot = el('i', ''); dot.style.background = COLORS[p.color];
      return el('tr', p.id === myId ? 'me' : '', el('th', '', dot, who(p.id)), el('td', '', p.time ? `${p.time.toFixed(1)}s` : p.place ? 'on the road' : ''), el('td', '', p.best ? `best ${p.best.toFixed(2)}` : ''), el('td', tour ? 'gain' : 'score', tour ? (p.gain ? `+${p.gain}` : '') : p.place ? nth(p.place) : ''), ...(tour ? [el('td', 'score', String(p.score))] : []));
    })), ...(m.phase === 'card' ? [el('p', '', `Next: ${tracks[(m.track + 1) % tracks.length].name}. ${'Last place starts at the front.'}`)] : []));
  }

  // ---- drawing ----
  function frame(now: number, dt: number) {
    const { w, h } = fit(g);
    g.fillStyle = '#1d1933'; g.fillRect(0, 0, w, h);
    if (!snap || !w || !h) return;
    const fits = Math.min(w / T.W, h / T.H), k = Math.min(fits, WIDEST / T.W), key = `${w},${h}`;
    // The room is painted again for a new size only once the size stops changing.
    if (key !== sizeKey) { sizeKey = key; sizedAt = now; }
    if (!stage || (stage.k !== k && now - sizedAt > 0.15)) stage = new Stage(track, k);
    ahead.fade(dt);
    owed = Math.min(TICK, owed + dt);
    const on = snap.phase === 'race' ? owed : 0;
    const cars = ahead.cars.filter(c => !c.out).map(c => show(c, on));
    const off = snap.lights.off > 0;
    dark += ((off ? 1 : 0) - dark) * (1 - Math.exp(-dt * (off ? 16 : 7)));
    // The lamps stutter as they come back on.
    const flick = !off && dark > 0.12 && dark < 0.85 && !still && Math.sin(now * 46) > 0.55 ? 0.35 : 0;
    move(now, dt, cars);
    shake = Math.max(0, shake - dt);
    const ox = (w - T.W * fits) / 2 + (Math.random() - 0.5) * shake * fits * 2, oy = (h - T.H * fits) / 2 + (Math.random() - 0.5) * shake * fits * 2;
    const armed = snap.phase === 'race' && settings.lights > 0 && !off && !snap.lights.rest && snap.t > G.FIRST;
    stage.draw(g, { now, t: ahead.t + on, cars, dark: Math.min(1, dark + flick), beams: snap.lights.by, armed, sparks, arcs, still }, ox, oy, fits);
    over(now, ox, oy, fits, cars);
  }
  function show(c: Ran, on: number): Shown {
    const o = ahead.off.get(c.id), grid = snap!.phase === 'grid';
    return { id: c.id, x: c.x + c.vx * on + (o?.x ?? 0), y: c.y + c.vy * on + (o?.y ?? 0), z: Math.max(0, c.z + (o?.z ?? 0)), a: c.a + (o?.a ?? 0), steer: c.steer, color: color(c.id), charge: c.charge, coil: c.coil, boost: c.boost, drift: !!c.drift, brake: c.gas < 0, pad: c.pad, ghost: !!c.done, mine: c.id === myId, speed: Math.hypot(c.vx, c.vy), ...(grid && c.id === myId ? { label: 'You' } : {}) };
  }
  function move(now: number, dt: number, cars: Shown[]) {
    sparks = sparks.filter(s => now - s.at < s.life);
    for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vz -= 14 * dt; s.z = Math.max(0, (s.z ?? 0) + s.vz * dt); s.vx *= 1 - 2.5 * dt; s.vy *= 1 - 2.5 * dt; s.a = 1 - (now - s.at) / s.life; }
    arcs = arcs.filter(a => now - a.at < 0.4);
    for (const a of arcs) { const p = cars.find(c => c.id === a.id), q = cars.find(c => c.id === a.by); if (p && q) Object.assign(a, { x: p.x, y: p.y, x2: q.x, y2: q.y }); a.a = 1 - (now - a.at) / 0.4; }
    for (const c of cars) {
      if (still || Math.random() > dt * 60) continue;
      const bx = c.x - Math.sin(c.a) * 1.8, by = c.y - Math.cos(c.a) * 1.8;
      if (c.drift && Math.random() < 0.5) sparks.push({ x: bx + (Math.random() - 0.5) * 1.6, y: by + (Math.random() - 0.5) * 1.6, z: 0, r: 0.16, c: '#8ad4ff', a: 1, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 5, vz: 3, at: now, life: 0.3 });
      if (c.pad && Math.random() < 0.2) sparks.push({ x: c.x + (Math.random() - 0.5) * 2, y: c.y + (Math.random() - 0.5) * 3, z: 0, r: 0.18, c: '#7dff9a', a: 1, vx: 0, vy: 2, vz: 4, at: now, life: 0.4 });
      if (!c.charge && c.speed > 2 && Math.random() < 0.15) sparks.push({ x: c.x, y: c.y, z: 1, r: 0.3, c: '#6a6478', a: 0.7, vx: 0, vy: 3, vz: 3, at: now, life: 0.8 });
    }
  }
  /** Words on top of everything, whatever the light. */
  function over(now: number, ox: number, oy: number, k: number, cars: Shown[]) {
    const px = Math.max(13 * devicePixelRatio, k * 1.9), write = (s: string, x: number, y: number, c: string, font = 'Bagel Fat One') => { g.font = `${px}px "${font}"`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = px * 0.28; g.strokeStyle = '#33202a'; g.fillStyle = c; const X = ox + x * k, Y = oy + (T.H - y) * k; g.strokeText(s, X, Y); g.fillText(s, X, Y); };
    g.setTransform(1, 0, 0, 1, 0, 0);
    words = words.filter(w => now - w.at < 1.1);
    for (const w of words) { g.globalAlpha = Math.min(1, 2.2 - (now - w.at) * 2); write(w.s, w.x, w.y + 3 + (still ? 0 : (now - w.at) * 3), w.c); }
    g.globalAlpha = 1;
    for (const c of cars) if (now - (honks.get(c.id) ?? -9) < 0.7) write('Beep!', c.x, c.y + 5.6, '#fff6e0');
  }
  return { view, tick, frame };
}

export const shortCircuit: ClientGame = { info: G.INFO, art, tutorial, open };
