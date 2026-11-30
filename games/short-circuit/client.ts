import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import * as T from './track.ts';
import { tracks } from './tracks/index.ts';
import { predict, type Ran } from './predict.ts';
import { Scene, type Arc, type Shown } from './scene.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { replaying } from '../../shared/client/replay.ts';
import { Flash, Floats, Particles, Shake } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Owed, glide } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { label } from '../../kit/canvas/text.ts';
import { fitWorld } from '../../kit/canvas/view.ts';
import { nth, plural } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, axis, button, stick } from '../../kit/input/actions.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { areas } from '../../kit/input/pointer.ts';
import { numberIn, preference } from '../../kit/input/store.ts';
import { clamp, round, turn } from '../../kit/math.ts';
import { ranked } from '../../kit/match/standings.ts';
import { lapsDone } from '../../kit/racing/race.ts';
import { isRobot } from '../../kit/robots.ts';
import { el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Card, Intro, Meter, Scores, h, type Column } from '../../kit/ui/parts.ts';

const GOLD = '#ffd34d', RED = '#ff8a70';
/** More pixels than this is work nobody can see. */
const WIDEST = 1920;

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, settings } = ctx;
  let snap: G.View | null = null, track = new T.Track(tracks[0]), scene: Scene | null = null, arrived = 0, dark = 0;
  let sizeKey = '', sizedAt = 0, beeped = 9, whirred = 0, sipped = 0, wrong = 0, arcs: (Arc & { at: number; by: number; id: number })[] = [];
  const rules = (): P.Rules => ({ drain: settings.battery, bump: !!settings.bump, catchUp: !!settings.catchUp, dark: !!snap?.lights.off });
  const ahead = predict(myId, () => ({ track, rules: rules() })), owed = new Owed(), shake = new Shake(), news = new Flash(), honks = new Map<number, number>();
  const sparks = new Particles({ max: 160, calm: 3, floor: true }), words = new Floats({ rise: 3.3, size: 1.9 });

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? (snap?.players.find(p => p.id === id)?.name || 'Someone');
  const color = (id: number) => snap?.players.find(p => p.id === id)?.color ?? 0;
  const clock = () => (snap ? snap.clock + performance.now() / 1000 - arrived : 0);
  const best = () => preference(`short-circuit:best:${track.def.name}`, 0, numberIn(0, 1e6));
  const say = (text: string, sub = '', c = GOLD, secs = 1.6) => news.say(text, sub, c, secs);

  // ---- the page ----
  type Hud = { place: string; lap: string; car: { charge: number; coil: number; power: string; boost: string } | null };
  const hud = mount<Hud>(ctx.stage, signal, ({ place, lap, car }) => [
    place ? h('div', { class: 'sc-place' }, place.slice(0, -2), h('small', null, place.slice(-2))) : null,
    h('div', { class: 'sc-lap' }, lap),
    car && Meter({ cls: 'sc-bar', label: 'Battery', text: car.power, value: car.charge / 100, low: car.charge < 20, color: car.charge > 50 ? '#8ed04b' : car.charge > 22 ? '#f2c230' : '#ff5a4a' }),
    car && Meter({ cls: 'sc-bar sc-coil', label: 'Boost', text: car.boost, value: car.coil / 100, color: '#6ac8ff' }),
  ], { cls: 'sc-me' });
  type Entry = { id: number; name: string; color: number; charge: number; done: boolean };
  const board = mount<Entry[]>(ctx.stage, signal, list => list.map(c =>
    h('li', { key: c.id, class: [c.id === myId && 'me', c.done && 'out'].filter(Boolean).join(' '), style: { '--c': COLORS[c.color] }, title: c.name }, h('span', null, c.id === myId ? 'You' : c.name), h('em', null, c.done ? '✓' : `${c.charge}%`))), { tag: 'ol', cls: 'sc-board' });
  const box = el('div', 'sc-room'), stage = new Stage(box, 'The room', { opaque: true });
  ctx.stage.append(box);
  const toast = mount<{ text: string; sub: string; color: string }>(box, signal, t => [h('b', { style: { color: t.color } }, t.text), h('span', null, t.sub)], { cls: 'sc-toast' });
  const intro = mount<{ name: string; tip: string; line: string }>(box, signal, i => Intro({ name: i.name, tip: i.tip, children: h('p', null, i.line) }));
  type Row = G.PlayerView & { who: string };
  const card = mount<{ title: string; rows: Row[]; tour: boolean; next: string }>(box, signal, ({ title, rows, tour, next }) => Card({ cls: 'sc-card', title, children: [
    Scores({ rows, id: p => p.id, me: p => p.id === myId, color: p => p.color, columns: [
      { name: true, cell: p => p.who },
      { cell: p => (p.time ? `${p.time.toFixed(1)}s` : p.place ? 'on the road' : '') },
      { cell: p => (p.best ? `best ${p.best.toFixed(2)}` : '') },
      ...(tour ? [{ cls: 'gain', cell: p => (p.gain ? `+${p.gain}` : '') }, { cls: 'score', cell: p => p.score }] : [{ cls: 'score', cell: p => nth(p.place) }]) satisfies Column<Row>[],
    ] }),
    next && h('p', null, `Next: ${next}. Last place starts at the front.`),
  ] }));

  // ---- controls ----
  const ACTS = 'sc-thumb sc-acts', honk = () => ctx.send({ a: 'honk' });
  const input = actions(ctx, {
    steer: stick({ across: true, touch: { label: 'Steer', cls: 'sc-thumb sc-drive' } }),
    gas: axis({ less: { keys: ['KeyS', 'ArrowDown'], pad: ['B', 'LT', 'down'] }, more: { keys: ['KeyW', 'ArrowUp'], pad: ['A', 'RT'] } }),
    push: button({ keys: ['ShiftLeft', 'ShiftRight', 'KeyE'], pad: ['Y', 'LB'], touch: { label: 'Boost', text: 'Boost', cls: 'sc-act sc-boost', in: ACTS } }),
    slide: button({ keys: ['Space'], pad: ['X', 'RB'], touch: { label: 'Drift', text: 'Drift', cls: 'sc-act sc-drift', in: ACTS } }),
    honk: button({ keys: ['KeyH'], pad: ['up'], mouse: 0, touch: areas(stage.cv, signal, () => 'honk')('honk'), run: honk }),
  }, { surface: stage.cv });
  function control(): P.Control {
    const { steer: { x, y, from }, gas, push, slide } = input.read(), touch = device() === 'touch';
    // A thumb drives by itself; pulling the stick right back brakes.
    const back = touch && y > 0.75 && Math.abs(x) < 0.5, st = back ? 0 : from === 'pad' ? Math.sign(x) * Math.abs(x) ** 1.4 : from === 'touch' ? x * 1.5 : x;
    return { st: round(clamp(st, -1, 1), 16), gas: gas || (touch ? (back ? -1 : 1) : 0), slide: slide.on, push: push.on };
  }
  function tick() {
    owed.tick();
    const k = control();
    if (!snap) return;
    const sent = ahead.send(k, !ctx.spectating);
    ctx.send({ a: 'run', ...sent });
    if (snap.phase !== 'race') return;
    ahead.run(sent);
    const c = ahead.find(myId), now = performance.now() / 1000;
    if (c && !c.out && !c.done) {
      const v = Math.hypot(c.vx, c.vy);
      if (now - whirred > 0.13) { whirred = now; A.effect(S.whirr(Math.min(1, v / P.BOOST), c.boost, !c.charge), clock(), pan(c.x) * 0.4); }
      if (c.pad && c.charge < 1 && now - sipped > 0.16) { sipped = now; A.effect(S.sip(c.charge), clock(), pan(c.x)); }
      else if (!c.pad && c.charge > 0 && c.charge < 0.15 && now - sipped > 1.1) { sipped = now; A.effect(S.low, clock(), pan(c.x)); }
      const off = Math.abs(turn(track.at(c.s).a - Math.atan2(c.vx, c.vy)));
      wrong = v > 4 && off > 2.1 ? wrong + TICK : 0;
    }
    // Tyres.
    for (const q of ahead.bodies) if (!q.out && !q.air && q.drift) scene?.mark(q.x, q.y, q.a);
  }

  function view(m: G.View, own: G.Own) {
    const was = snap;
    if (!was || was.track !== m.track) { track = new T.Track(tracks[m.track]); scene = null; sizeKey = ''; }
    snap = m; arrived = performance.now() / 1000;
    if (was?.phase !== m.phase) {
      beeped = 9; news.stop();
      if (m.phase === 'grid') { scene?.clearMarks(); dark = 0; sparks.clear(); arcs = []; }
      if (m.phase === 'race' && was) A.effect(S.go, m.clock);
    }
    ahead.snap(m.cars, m.t, own.ack, m.phase === 'race');
    if (m.phase === 'grid') ahead.off.clear();
    if (m.phase === 'grid' && m.left <= 3 && Math.ceil(m.left) < beeped) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    for (const e of m.events) event(e);
    page(m);
  }

  // ---- events ----
  const pan = (x: number) => Math.max(-1, Math.min(1, (x / T.W) * 2 - 1));
  const FALL = { gravity: 14, drag: 2.5 };
  const burst = (x: number, y: number, z: number, cs: string[], n: number, speed: number, life = 0.6) => sparks.burst({ x, y, z }, n, cs, { speed: speed * 1.25, up: 7, r: 0.33, life: life * 1.1, ...FALL });
  const word = (s: string, x: number, y: number, c: string) => words.add(s, x, y + 3, { color: c });
  function event(e: G.GameEvent) {
    const t = snap!.clock, now = performance.now() / 1000;
    if (e.e === 'back') { A.effect(S.lightsOn, t); return; }
    if (e.e === 'lap') {
      if (e.id !== myId) return;
      const left = snap!.laps - e.n, was = best().get(), record = !was || e.time < was;
      if (record) best().set(e.time);
      A.effect(S.lap(e.best), t); say(left === 1 ? 'Last lap!' : `Lap ${e.n + 1}`, `${e.time.toFixed(2)} sec${record ? ', your best here' : ''}`);
      return;
    }
    if (e.e === 'finish') {
      const c = ahead.find(e.id);
      A.effect(S.finish(e.place === 1), t);
      if (c) burst(c.x, c.y, 1, [COLORS[color(e.id)], '#fff6e0', GOLD], 24, 12, 1);
      ctx.feed(`${who(e.id)} finished ${nth(e.place)}`);
      if (e.id === myId) say(nth(e.place) + '!', e.place === 1 ? 'You won the race' : 'You made it home', GOLD, 5);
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
      const by = e.by!, thief = ahead.find(by), mark = ahead.find(e.id), pct = Math.round(e.n! * 100);
      if (thief && mark && !replaying()) arcs.push({ x: mark.x, y: mark.y, x2: thief.x, y2: thief.y, a: 1, at: now, by, id: e.id });
      burst(e.x, e.y, 0.5, ['#fff59a', '#ffffff', GOLD], mine ? 16 : 8, 11, 0.5);
      if (mine) { A.effect(S.steal(by === myId), t, p); word(by === myId ? `+${pct}%` : `-${pct}%`, e.x, e.y + 2, by === myId ? '#9dffa5' : RED); ctx.feed(by === myId ? `You took ${pct}% off ${who(e.id)}` : `${who(by)} took ${pct}% off you`); if (e.id === myId) shake.hit(0.25); }
      else A.effect(S.bump, t, p);
    } else if (e.e === 'bump') { burst(e.x, e.y, 0.5, ['#ffe0a0'], 4, 7, 0.3); if (mine) A.effect(S.bump, t, p); }
    else if (e.e === 'thud') { burst(e.x, e.y, 0.5, ['#ffd9a0', '#ffffff'], mine ? 7 : 4, 8, 0.35); if (mine) { A.effect(S.thud, t, p); shake.hit(0.12); } }
    else if (e.e === 'zip') { if (mine) A.effect(S.zip, t, p); burst(e.x, e.y, 0.2, ['#ff9a3a', '#ffe08a'], 5, 6, 0.4); }
    else if (e.e === 'jump') { if (mine) A.effect(S.jump, t, p); }
    else if (e.e === 'land') { burst(e.x, e.y, 0.1, ['#d8c8b0'], 5, 6, 0.3); if (mine) A.effect(S.land, t, p); }
    else if (e.e === 'plug') { if (mine) A.effect(S.plug, t, p); }
    else if (e.e === 'dead') { burst(e.x, e.y, 1, ['#8a8296', '#5a5566'], 8, 4, 0.9); if (mine) { A.effect(S.dead, t, p); say('Flat battery!', 'Crawl to a green pad, or bump someone', RED, 2.4); } ctx.feed(`${who(e.id)} ran flat`); }
    else if (e.e === 'rescue') { if (mine) { A.effect(S.rescue, t, p); word('Unstuck!', e.x, e.y, '#c4ecfb'); } }
  }

  // ---- words ----
  const racing = () => ranked(ahead.bodies.filter(c => !c.out), c => -(c.done || 1e9), c => c.prog);
  const HINT = {
    keys: 'W drives, A/D steer, S brakes, hold Space to drift, Shift boosts, H honks.',
    pad: 'Stick steers, RT or A drives, LT or B brakes, RB or X drifts, LB or Y boosts.',
    touch: 'Slide to steer, pull back to brake. Drifting fills your boost.',
  };
  function page(m: G.View) {
    const t = Math.ceil(m.left), mine = m.cars.find(c => c.id === myId), order = racing(), at = order.findIndex(c => c.id === myId) + 1, grid = m.phase === 'grid', over = m.phase === 'over', tour = m.races > 1;
    ctx.clock(over ? '' : [tour ? `Room ${m.race} of ${m.races}` : track.def.name, m.phase === 'race' && m.lights.off ? `Dark ${Math.ceil(m.lights.off)}` : '', m.phase === 'race' && m.rush ? `Hurry! ${t}` : ''].filter(Boolean).join(' · '));
    ctx.marks(new Map(m.players.filter(p => !isRobot(p.id)).map(p => {
      const c = m.cars.find(q => q.id === p.id);
      return [p.id, { out: !!c?.out, note: c?.out ? 'in next race' : tour ? `${p.score} pts` : p.best ? `best ${p.best.toFixed(1)}s` : '' }];
    })));
    ctx.banner(grid && m.left <= 3 ? String(Math.max(1, t)) : m.phase === 'race' && m.t < 0.8 ? 'GO!' : '');
    const record = grid ? best().get() : 0;
    intro.show(grid && m.left > 3 ? { name: track.def.name, tip: track.def.tip, line: record ? `Your best lap: ${record.toFixed(2)} sec` : plural(m.laps, 'lap') } : null);
    const alive = !!mine && !mine.out, now = ahead.find(myId) ?? mine, lap = (...cars: Ran[]) => `Lap ${Math.min(m.laps, Math.max(0, ...cars.map(c => lapsDone(c.prog, track.length))) + 1)}/${m.laps}`;
    const charge = now ? Math.ceil(now.charge * 100) : 0;
    hud.show({
      place: order.length > 1 && !grid ? nth(at) : '', lap: ctx.spectating ? lap(...order) : !alive ? 'You are in from the next race' : mine.done ? 'Finished' : lap(mine),
      car: alive && now ? { charge, coil: Math.round(now.coil * 100), power: now.pad && charge < 100 ? `Charging ${charge}%` : charge ? `Battery ${charge}%` : 'Battery flat', boost: now.boost ? 'Boosting!' : now.draft ? 'Drafting' : now.drift ? 'Drifting' : 'Boost' } : null,
    });
    board.show(order.map(c => ({ id: c.id, name: who(c.id), color: color(c.id), charge: Math.ceil(c.charge * 100), done: !!c.done })));
    const turned = wrong > 0.7, said = turned ? { text: 'Wrong way!', sub: 'Turn around', color: RED } : news;
    toast.show(m.phase === 'race' && m.t >= 0.8 && (turned || news.on()) ? { text: said.text, sub: said.sub, color: said.color } : null);
    ctx.hint(over || ctx.spectating ? '' : !alive ? 'A race is on. You are in from the next one.' : mine.done ? 'You are home. H honks.' : forDevice(HINT));
    const total = over && tour;
    card.show(m.phase !== 'card' && !over ? null : {
      title: total ? 'House tour' : track.def.name, tour, next: over ? '' : tracks[(m.track + 1) % tracks.length].name,
      rows: ranked(m.players.filter(p => p.place || p.score), p => (total ? p.score : -p.place)).map(p => ({ ...p, who: who(p.id) })),
    });
  }

  // ---- drawing ----
  function frame(now: number, dt: number) {
    if (!stage.begin()) return;
    const { g, w, h } = stage;
    g.fillStyle = '#1d1933'; g.fillRect(0, 0, w, h);
    if (!snap) return;
    const room = fitWorld(stage, { x: 0, y: 0, w: T.W, h: T.H }), k = Math.min(room.k, WIDEST / T.W), key = `${w},${h}`;
    // The room is painted again for a new size only once the size stops changing.
    if (key !== sizeKey) { sizeKey = key; sizedAt = now; }
    if (!scene || (scene.k !== k && now - sizedAt > 0.15)) scene = new Scene(track, k);
    ahead.off.fade(dt);
    const part = owed.frame(dt), on = snap.phase === 'race' ? part : 0;
    const cars = ahead.bodies.filter(c => !c.out).map(c => show(c, on));
    const off = snap.lights.off > 0;
    dark = glide(dark, +off, off ? 16 : 7, dt);
    // The lamps stutter as they come back on.
    const flick = !off && dark > 0.12 && dark < 0.85 && !still() && Math.sin(now * 46) > 0.55 ? 0.35 : 0;
    move(now, dt, cars);
    const jolt = shake.step(dt, room.k * 2), x = room.x + jolt.x, y = room.y + jolt.y;
    const armed = snap.phase === 'race' && settings.lights > 0 && !off && !snap.lights.rest && snap.t > G.FIRST;
    scene.draw(g, { now, t: ahead.t + on, cars, dark: Math.min(1, dark + flick), beams: snap.lights.by, armed, sparks: sparks.bits, arcs, still: still() }, x, y, room.k);
    // Words go on top of everything, whatever the light. The room's y runs up.
    const at = (px: number, py: number, z = 0) => ({ x: x + px * room.k, y: y + (T.H - py - z) * room.k, k: room.k }), size = Math.max(13 * stage.dpr, room.k * 1.9);
    stage.pixels();
    words.draw(g, at, now, { min: 13 * stage.dpr, base: 'alphabetic' });
    for (const c of cars) if (now - (honks.get(c.id) ?? -9) < 0.7) { const p = at(c.x, c.y + 5.6); label(g, 'Beep!', p.x, p.y, size, { color: '#fff6e0', base: 'alphabetic' }); }
  }
  function show(c: Ran, on: number): Shown {
    const o = ahead.off.get(c.id);
    return { id: c.id, x: c.x + c.vx * on + o.x, y: c.y + c.vy * on + o.y, z: Math.max(0, c.z + o.z), a: c.a + o.a, steer: c.steer, color: color(c.id), charge: c.charge, coil: c.coil, boost: c.boost, drift: !!c.drift, brake: c.gas < 0, pad: c.pad, ghost: !!c.done, mine: c.id === myId, speed: Math.hypot(c.vx, c.vy), ...(snap!.phase === 'grid' && c.id === myId ? { label: 'You' } : {}) };
  }
  function move(now: number, dt: number, cars: Shown[]) {
    sparks.step(dt);
    arcs = arcs.filter(a => now - a.at < 0.4);
    for (const a of arcs) { const p = cars.find(c => c.id === a.id), q = cars.find(c => c.id === a.by); if (p && q) Object.assign(a, { x: p.x, y: p.y, x2: q.x, y2: q.y }); a.a = 1 - (now - a.at) / 0.4; }
    for (const c of cars) {
      if (still() || Math.random() > dt * 60) continue;
      const bx = c.x - Math.sin(c.a) * 1.8, by = c.y - Math.cos(c.a) * 1.8;
      if (c.drift && Math.random() < 0.5) sparks.add({ x: bx + (Math.random() - 0.5) * 1.6, y: by + (Math.random() - 0.5) * 1.6, z: 0, r: 0.16, c: '#8ad4ff', vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 5, vz: 3, ...FALL, life: 0.3 });
      if (c.pad && Math.random() < 0.2) sparks.add({ x: c.x + (Math.random() - 0.5) * 2, y: c.y + (Math.random() - 0.5) * 3, z: 0, r: 0.18, c: '#7dff9a', vx: 0, vy: 2, vz: 4, ...FALL, life: 0.4 });
      if (!c.charge && c.speed > 2 && Math.random() < 0.15) sparks.add({ x: c.x, y: c.y, z: 1, r: 0.3, c: '#6a6478', a: 0.7, vx: 0, vy: 3, vz: 3, ...FALL, life: 0.8 });
    }
  }
  return { view, tick, frame };
}

export const shortCircuit = G.GAME.client({ art, tutorial, open });
