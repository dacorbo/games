import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import { spoken } from './robot.ts';
import * as S from './sounds.ts';
import * as T from './track.ts';
import { NAMES } from './tracks/names.ts';
import { Predictor } from './predict.ts';
import { ink, paintChart, paper, type Drawn } from './chart.ts';
import { DISPLAY, INK, LOOKS, eyeAt, mirrorBox, paintCabin, paintGlass, paintMirror, paintWorld, write, type Cabin, type Head } from './scene.ts';
import { GEAR } from './gear.ts';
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
const nth = (n: number) => ['', '1st', '2nd', '3rd'][n] ?? `${n}th`;
const EMPTY = T.partial(1000, 1, [], []);
const ROBOT = '#8a98a5';
const CALL_KEYS: Record<string, G.Call> = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'go', ArrowUp: 'go', KeyS: 'slow', ArrowDown: 'slow', KeyQ: 'lane', KeyE: 'look', Space: 'look' };
const CALL_LABELS: [G.Call, string, string][] = [['left', 'A', 'Left'], ['right', 'D', 'Right'], ['go', 'W', 'Floor it'], ['slow', 'S', 'Slow'], ['lane', 'Q', 'Shortcut'], ['look', 'E', 'Look out']];

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  const card = el('div', 'bd-box'), intro = el('div', 'bd-intro'), dash = el('div', 'bd-dash');
  const part = (cls: string, text: string, label: string) => { const e = el('div', 'bd-thumb ' + cls, text); e.ariaLabel = label; return e; };
  const steerZone = part('bd-steer', '', 'Steer'), driftZone = part('bd-push bd-drift', 'Drift', 'Drift'), brakeZone = part('bd-push bd-brake', 'Brake', 'Brake');
  for (const e of [card, intro, dash]) e.hidden = true;
  ctx.stage.append(cv, ...(ctx.spectating ? [] : [steerZone, driftZone, brakeZone, dash]), intro, card);
  const read = controls(signal), readPad = padReader(), readStick = touchStick(steerZone, signal), readDrift = touchButton(driftZone, signal), readBrake = touchButton(brakeZone, signal);
  signal.addEventListener('abort', A.hush);
  const ahead = new Predictor();
  let view: G.View | null = null, own: G.Own = null, road: T.Road = EMPTY, drawn: Drawn | null = null, arrived = 0;
  let yaw = 0, pitch = 0, sway = 0, bounce = 0, lift = 0, owed = 0, lead = 0, steer = 0, shake = 0, brake = false, ouch = -9, cheer = -9, beeped = 9, putt = 0, heard = 0, saidAt = -9, cardKey = '', wheel = { m: 0, x: 0, y: 0, init: false };
  const lamps: Record<G.Gadget, number> = { horn: -9, wipers: -9, nitro: -9, anchor: -9 }, dots = new Map<number, { x: number; y: number; m: number }>();

  const who = (id: number) => (id ? ctx.players().find(p => p.id === id)?.name ?? 'Someone' : 'Robot');
  const paint = (car: number) => COLORS[view?.cars.find(c => c.id === car)?.color ?? 0];
  const head = (id: number): NonNullable<Head> => { const p = view?.players.find(q => q.id === id), here = ctx.players().find(q => q.id === id)?.connected; return id && here ? { color: p ? COLORS[p.color] : '#fff', robot: false } : { color: ROBOT, robot: true }; };
  const clock = () => (view ? view.clock + performance.now() / 1000 - arrived : 0);
  const mineNow = () => ahead.cars.find(c => c.id === ahead.me);
  const going = () => !ctx.spectating && view?.phase === 'race' && own?.role === 'driver' && own.auto <= 0;

  function receive(v: G.View, o: G.Own) {
    const was = view, role = own?.role, car = own?.car;
    view = v; own = o; arrived = performance.now() / 1000;
    if (was && (was.race !== v.race || was.phase !== v.phase && v.phase === 'grid')) beeped = 9;
    if (o?.role !== role || ctx.spectating && o?.car !== car) {
      // A new seat starts with nothing of what the last one knew.
      A.hush();
      ahead.cars = []; ahead.off.clear(); road = EMPTY; drawn = null; dots.clear(); wheel.init = false; dash.hidden = o?.role !== 'nav'; saidAt = -9;
      steerZone.hidden = driftZone.hidden = brakeZone.hidden = o?.role !== 'driver';
      cv.setAttribute('aria-label', o?.role === 'nav' ? 'The map' : 'The road, through fog');
    }
    if (o?.role === 'driver') {
      road = T.partial(o.length, o.count, o.road, o.pads);
      const jump = wheel.init && Math.hypot(wheel.x - o.me.x, wheel.y - o.me.y) > 20;
      ahead.snap(road, [o.me, ...o.rivals], o.hazards, o.me.id, o.ack, going());
      if (!wheel.init || jump) { yaw = o.me.m; lift = o.me.z; wheel.init = true; }
      wheel.x = o.me.x; wheel.y = o.me.y;
    } else if (o?.role === 'nav') {
      if (o.chart) drawn = ink(o.chart);
      const me = o.cars.find(c => c.id === o.car);
      if (me && !wheel.init) { wheel.m = me.m; wheel.init = true; }
      gadgets(o);
    }
    if (v.phase === 'grid' && v.left <= 3 && Math.ceil(v.left) < beeped) { beeped = Math.ceil(v.left); A.effect(S.tick, v.clock); }
    if (was?.phase === 'race' && v.phase !== 'race') A.hush();
    if (was?.phase === 'grid' && v.phase === 'race') A.effect(S.go, v.clock);
    if (o?.said && o.said.n !== heard) {
      heard = o.said.n; saidAt = arrived;
      const mate = v.cars.find(c => c.id === o!.car);
      if (mate && head(mate.nav).robot) { const { text } = o.said; A.speak(spoken(text), () => A.effect(S.speak(/!$/.test(text), text.split(' ').length), clock(), 0.5)); }
    }
    for (const e of o?.events ?? []) event(e);
    hud();
  }

  function event(e: G.GameEvent) {
    const t = view!.clock, now = performance.now() / 1000, mine = e.id === own!.car, hurt = mine || 'by' in e && e.by === own!.car;
    if (e.e === 'finish') { const c = view!.cars.find(q => q.id === e.id)!; A.effect(S.finish(c.place === 1), t); ctx.feed(`${crew(c)} finished ${nth(c.place)}`); return; }
    if (e.e === 'swap') { if (mine) A.effect(S.swap, t); return; }
    if (!('x' in e)) return;
    const me = own!.role === 'driver' ? own!.me : own!.cars.find(c => c.id === own!.car)!;
    const dx = e.x - me.x, dy = e.y - me.y, d = Math.hypot(dx, dy), pan = d < 1 ? 0 : Math.max(-1, Math.min(1, (dx * Math.cos(me.m) - dy * Math.sin(me.m)) / 15));
    if (!hurt && d > 60) return;
    if (e.e === 'horn') { A.effect(S.horn(e.id, 0.22 * Math.max(0.2, 1 - d / 70)), t, pan); if (mine) lamps.horn = now; }
    else if (e.e === 'moo') A.effect(S.moo, t, pan);
    else if (!hurt && d > 30) return;
    else if (e.e === 'wipers' || e.e === 'nitro' || e.e === 'anchor') { if (mine) { A.effect(S[e.e], t); lamps[e.e] = now; if (e.e === 'nitro') cheer = now; } }
    else if (e.e === 'rescue') { if (mine) A.effect(S.rescue, t); }
    else if (own!.role === 'driver' && mine && (e.e === 'drift' || e.e === 'turbo') && !ctx.spectating) { /* felt already, when we did it */ }
    else feel(e as P.Hit, pan, hurt);
  }
  /** What a knock sounds and feels like. Our own drifting is felt at once; anything else when the server says so. */
  function feel(e: P.Hit, pan = 0, mine = true) {
    const t = clock(), now = performance.now() / 1000;
    if (e.e === 'drift') A.effect(S.drift, t, pan);
    else if (e.e === 'turbo') { A.effect(S.turbo(e.n === 2), t, pan); if (mine) cheer = now; }
    else if (e.e === 'pad') { if (mine) { A.effect(S.pad, t, pan); cheer = now; } }
    else if (e.e === 'oil') A.effect(S.oil, t, pan);
    else if (e.e === 'mud') A.effect(S.splat, t, pan);
    else if (e.e === 'cones') A.effect(S.cones, t, pan);
    else if (e.e === 'yank') A.effect(S.clank, t, pan);
    else if (e.e === 'land') { if (mine) A.effect(S.land, t, pan); }
    else A.effect(S.thud, t, pan);
    if (mine && ['oil', 'cow', 'bales', 'wall', 'bump', 'yank', 'cones'].includes(e.e)) { ouch = now; if (!still) shake = 0.25; }
    if (mine && e.e === 'land') bounce = 0.03;
  }

  // ---- hands ----
  let touchHint = usingTouch();
  function tick() {
    if (!view || !own) { read(); return; }
    owed = Math.max(0, owed - TICK);
    const k = read(), pad = readPad();
    if (ctx.spectating) { /* nothing to hold */ }
    else if (own.role === 'driver') {
      let dx = k.dx, dy = k.dy, f = k.a;
      if (pad) { const s = pad.left.x || +pad.held('right') - +pad.held('left'); if (!dx) dx = s; if (pad.held('RT', 'A')) dy = -1; else if (pad.held('LT', 'B')) dy = 1; f ||= pad.held('X', 'RB', 'LB'); }
      if (usingTouch()) { const s = readStick(); if (!dx && s.x) dx = Math.max(-1, Math.min(1, s.x * 1.25)); f = readDrift() || f; dy = readBrake() ? 1 : dy || -1; }
      dx = Math.round(dx * 100) / 100; brake = dy > 0; steer = dx;
      const { run, hits } = ahead.tick(road, { dx, dy, f }, own.hazards, going());
      ctx.send({ a: 'drive', ...run } satisfies G.Input);
      for (const h of hits) if (h.id === own.car && (h.e === 'drift' || h.e === 'turbo')) feel(h);
      if (!going()) steer = 0;
    } else if (pad && usingPad()) {
      const s = steps(pad), key = `${s.dx},${s.dy}`;
      if (key !== lastStick) { lastStick = key; const c = s.dx < 0 ? 'left' : s.dx > 0 ? 'right' : s.dy < 0 ? 'go' : s.dy > 0 ? 'slow' : null; if (c) call(c); }
      (['A', 'X', 'B', 'Y'] as const).forEach((b, i) => { if (pad.hit(b)) use(G.GADGETS[i]); });
      if (pad.hit('LB')) call('lane'); if (pad.hit('RB')) call('look');
    }
    engine();
    if (usingTouch() !== touchHint) { touchHint = usingTouch(); hud(); }
  }
  let lastStick = '0,0';
  function engine() {
    const v = own!.role === 'driver' ? mineNow()?.v ?? 0 : own!.speed, c = mineNow();
    if (view!.phase !== 'race' && view!.phase !== 'grid') return;
    putt -= TICK;
    if (putt > 0) return;
    putt = 0.13 - Math.min(0.065, Math.abs(v) * 0.0024);
    A.effect(S.putt(Math.abs(v), (c?.boost ?? 0) > 0, !!c?.drift), clock());
  }
  function use(gadget: G.Gadget) {
    if (own?.role !== 'nav') return;
    ctx.send({ a: 'use', gadget } satisfies G.Input);
    press(gear[gadget]);
    if (!ready(gadget, own)) A.effect(S.no, clock());
  }
  function call(c: G.Call) { if (own?.role !== 'nav') return; ctx.send({ a: 'call', call: c } satisfies G.Input); press(calls[c]); }
  const press = (b: HTMLElement) => { b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 220); };
  addEventListener('keydown', e => {
    if (own?.role !== 'nav' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('input,select'))) return;
    const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (n) use(G.GADGETS[Number(n[1]) - 1]);
    else if (CALL_KEYS[e.code] && !(e.target instanceof Element && e.target.closest('button'))) call(CALL_KEYS[e.code]);
  }, { signal });
  const button = (cls: string, run: () => void, ...kids: (Node | string)[]) => { const b = el('button', cls, ...kids) as HTMLButtonElement; b.onclick = () => { b.blur(); run(); }; return b; };
  const calls = Object.fromEntries(CALL_LABELS.map(([c, k, text]) => [c, button(c, () => call(c), el('kbd', '', k), text)])) as Record<G.Call, HTMLButtonElement>;
  const gear = Object.fromEntries(G.GADGETS.map((n, i) => { const b = button(n, () => use(n)); b.innerHTML = GEAR[n] + `<i></i><span><kbd>${i + 1}</kbd>${n[0].toUpperCase() + n.slice(1)}</span>`; return [n, b]; })) as Record<G.Gadget, HTMLButtonElement>;
  dash.append(el('div', 'bd-calls', ...Object.values(calls)), el('div', 'bd-gear', ...Object.values(gear)));
  const ready = (n: G.Gadget, o: G.NavView) => o.cool[n] <= 0 && (n !== 'nitro' || o.nitro >= 1) && view!.phase === 'race';
  function gadgets(o: G.NavView) {
    for (const n of G.GADGETS) {
      const b = gear[n], off = n === 'nitro' && o.nitro < 1 ? 1 - o.nitro : o.cool[n] / G.COOLDOWN[n];
      b.style.setProperty('--off', String(Math.max(0, Math.min(1, off))));
      b.classList.toggle('ready', ready(n, o));
      b.classList.toggle('want', n === 'wipers' && ready(n, o) && (o.mist > 0.5 || o.splats.length > 2));
    }
    const liquid = gear.nitro.querySelector<SVGElement>('.liquid');
    if (liquid) { const f = Math.min(1, o.nitro); liquid.setAttribute('y', String(58 - 40 * f)); liquid.setAttribute('height', String(40 * f)); }
    gear.nitro.querySelector('.two')?.setAttribute('visibility', o.nitro >= 2 ? 'visible' : 'hidden');
  }

  // ---- words ----
  const crew = (c: G.CarView) => c.pair.some(id => id) ? c.pair.map(id => (id ? who(id) : '')).filter(Boolean).join(' & ') + (c.pair.includes(0) ? ' & robot' : '') : `Robots ${c.id + 1}`;
  function hud() {
    const v = view!, mine = v.cars.find(c => c.id === own?.car), t = Math.ceil(v.left);
    ctx.clock(v.phase === 'over' || !mine ? '' : `${v.races > 1 ? `Race ${v.race} of ${v.races} · ` : ''}Lap ${Math.min(mine.lap, v.laps)} of ${v.laps}${v.phase === 'race' && v.rush ? ` · Hurry! ${t}` : ''}`);
    ctx.marks(new Map(v.players.map(p => { const c = v.cars.find(q => q.id === p.car); return [p.id, { note: [c ? c.driver === p.id ? 'driving' : 'map' : '', c ? nth(c.place) : '', v.races > 1 ? `${p.score} pts` : ''].filter(Boolean).join(', ') }]; })));
    const auto = own && own.auto > 0 && own.auto < 50, last = v.phase === 'race' && mine && mine.done === null && mine.lap === v.laps;
    ctx.banner(v.phase === 'grid' && v.left <= 3 ? String(Math.max(1, t)) : v.phase !== 'race' ? '' : v.t < 0.8 ? 'GO!' : ctx.spectating ? '' : mine?.done != null ? `${nth(mine.place)}!` : auto ? (own!.role === 'driver' ? 'You drive!' : 'You have the map!') + (last ? ' Last lap!' : '') : own?.wrong ? 'Wrong way!' : '');
    intro.hidden = v.phase !== 'grid' || v.left <= 3 || !mine;
    if (!intro.hidden) {
      const mate = mine!.pair.find(id => id !== myId) ?? 0, key = [v.race, own!.role, mate, who(mate)].join();
      if (intro.dataset.key !== key) { intro.dataset.key = key; intro.replaceChildren(el('b', '', NAMES[v.track]), el('p', '', ctx.spectating ? 'You ride with whoever is last, and see no more than their driver does.' : own!.role === 'driver' ? `You drive first. ${mate ? who(mate) : 'Your robot'} has the map: listen to them.` : `${mate ? who(mate) : 'Your robot'} drives first, and can't see a thing. You have the map: talk to them.`), el('p', '', v.tip)); }
    }
    const pad = usingPad();
    ctx.hint(v.phase !== 'grid' && v.phase !== 'race' || !own ? '' : ctx.spectating ? `Riding with ${mine ? crew(mine) : 'the last car'}, in ${mine ? nth(mine.place) : 'last'}.` : own.role === 'driver'
      ? touchHint ? 'Drag on the left to steer. The car goes by itself. Hold Drift in bends.' : pad ? 'Stick steers, RT or A gas, LT or B brake, hold X or RB in a bend to drift.' : 'A/D steer, W gas, S brake, hold Space in a bend to drift. Drifting fills the nitro.'
      : touchHint ? 'Talk! Tap the gadgets, or a note to shout it.' : pad ? 'A horn, X wipers, B nitro, Y anchor. Stick shouts left, right, floor it, slow. LB shortcut, RB look out.' : 'Talk! 1 to 4 work the gadgets. A, D, W, S, Q and E shout for you.');
    card.hidden = v.phase !== 'card' && v.phase !== 'over';
    if (!card.hidden) results(v);
  }
  function results(v: G.View) {
    const key = JSON.stringify([v.phase, v.race, v.players, v.cars.map(c => [c.place, c.done, crew(c)])]);
    if (key === cardKey) return;
    cardKey = key;
    const dot = (color: number) => { const i = el('i', ''); i.style.background = COLORS[color]; return i; };
    const cars = el('table', '', ...[...v.cars].sort((a, b) => a.place - b.place).map(c => { const r = el('tr', c.pair.includes(myId) ? 'mine' : '', el('td', '', nth(c.place)), el('th', '', dot(c.color), crew(c)), el('td', '', c.done === null ? 'still out there' : `${Math.floor(c.done / 60)}:${(c.done % 60).toFixed(1).padStart(4, '0')}`)); if (v.races > 1) r.append(el('td', 'gain', `+${G.points(c.place, v.cars.length)}`)); return r; }));
    const kids: Node[] = [el('h2', '', v.races > 1 ? `Race ${v.race}` : 'Home at last'), cars];
    if (v.races > 1) kids.push(el('h2', '', v.phase === 'over' ? 'Final scores' : 'So far'), el('table', '', ...v.players.map(p => el('tr', p.id === myId ? 'mine' : '', el('th', '', dot(p.color), who(p.id)), el('td', '', `${p.score} pts`)))));
    card.replaceChildren(...kids);
  }

  // ---- drawing ----
  function frame(now: number, dt: number) {
    const { w, h } = fit(g);
    if (!view || !own) return;
    owed = Math.min(TICK, owed + dt);
    if (own.role === 'driver') cockpit(own, w, h, now, dt); else map(own, w, h, now, dt);
  }
  function cockpit(o: G.DriverView, w: number, h: number, now: number, dt: number) {
    ahead.fade(dt);
    const on = going() ? owed : ctx.spectating && view?.phase === 'race' ? Math.min(0.1, now - arrived) : 0, c = mineNow();
    if (!c || !view) return;
    const off = (id: number) => ahead.off.get(id) ?? { x: 0, y: 0, z: 0 }, at = (q: P.Car) => ({ x: q.x + Math.sin(q.m) * q.v * on + off(q.id).x, y: q.y + Math.cos(q.m) * q.v * on + off(q.id).y, z: q.z + off(q.id).z });
    const me = at(c), want = c.m + c.drift * 0.2 + (c.slip > 0 ? Math.sin(c.slip * 13) * 0.35 : 0), turn = T.wrap(want - yaw);
    yaw = T.wrap(yaw + turn * (1 - Math.exp(-dt * 16)));
    lift += (me.z - lift) * (Math.abs(me.z - lift) > 3 ? 1 : 1 - Math.exp(-dt * 20));
    const w0 = T.locate(road, me.x, me.y), up = w0 ? w0.slope * (w0.tx * Math.sin(yaw) + w0.ty * Math.cos(yaw)) : 0;
    pitch += ((c.z - (w0?.z ?? c.z) > 0.15 ? -c.vz * 0.006 : up * 0.35) - pitch) * (1 - Math.exp(-dt * 6));
    sway += (Math.max(-1, Math.min(1, (c.st * 0.7 + c.drift * 0.5) * Math.min(1, Math.abs(c.v) / 15))) - sway) * (1 - Math.exp(-dt * 7));
    bounce *= Math.exp(-dt * 9);
    shake = Math.max(0, shake - dt);
    // The road was cut off where the server last had us, so anything we have driven since comes off how far we see.
    lead += (Math.hypot(me.x - o.me.x, me.y - o.me.y) - lead) * (1 - Math.exp(-dt * 12));
    const sight = Math.max(12, o.sight - Math.max(0, lead)), theme = view.theme, rumble = still ? 0 : Math.sin(now * 61) * Math.min(1, Math.abs(c.v) / 25) * (w0 && w0.off > 0 ? 3.5 : 0.7);
    const roll = still ? 0 : sway * -0.028, jx = still ? 0 : (Math.random() - 0.5) * shake * 40, jy = rumble + (still ? 0 : (Math.random() - 0.5) * shake * 40), F = Math.max(h * 0.86, w * 0.42);
    const world = {
      road, hazards: o.hazards, marks: o.marks, now, still,
      cars: ahead.cars.filter(q => q.id !== c.id).map(q => { const v = view!.cars.find(k => k.id === q.id); return { car: q, ...at(q), paint: paint(q.id), heads: [head(v?.driver ?? 0), head(v?.nav ?? 0)] as [Head, Head], brake: q.anchor > 0 }; }),
    };
    const eye = (o: { cx: number; hor: number; F: number; yaw: number }) => eyeAt(g, { ...o, x: me.x, y: me.y, z: lift + 1.62, fx: me.x, fy: me.y, sight, theme });
    g.save(); g.translate(w / 2 + jx, h * 0.45 + jy); g.rotate(roll); g.translate(-w / 2, -h * 0.45);
    paintWorld(eye({ cx: w * 0.46, hor: h * (0.42 + pitch), F, yaw }), world, { x: -w * 0.1, y: -h * 0.1, w: w * 1.2, h: h * 1.1 });
    g.restore();
    fogBanks(w, h, now, LOOKS[theme].fog);
    paintGlass(g, w, h * 1, { mist: o.mist, rain: view.rain, splats: o.splats, wipe: o.wipe, now, fog: LOOKS[theme].fog, still });
    const mine = view.cars.find(q => q.id === o.car)!, age = now - saidAt, said = o.said && age < 1.7 ? o.said.text : '';
    const cabin: Cabin = {
      paint: paint(o.car), driver: head(ctx.spectating ? mine.driver : myId), partner: head(mine.nav), partnerName: who(mine.nav), speed: Math.abs(c.v), steer: c.st, nitro: c.nitro, boost: c.boost > 0, place: nth(mine.place), lap: `Lap ${Math.min(mine.lap, view.laps)} of ${view.laps}`,
      swap: o.swap === null ? 'last lap' : `swap in ${o.swap} m`, drift: c.drift, charge: c.charge, mood: now - ouch < 0.8 ? 'ouch' : said ? (/!/.test(said) ? 'yell' : 'talk') : now - cheer < 1 ? 'cheer' : 'calm', said, saidAge: age,
      lamps: G.GADGETS.map(n => now - lamps[n] < 1.2), sway, bounce: bounce + rumble * 0.0006, now, still,
    };
    paintCabin(g, w, h, cabin);
    const m = mirrorBox(w, h);
    g.save(); g.beginPath(); g.roundRect(m.x, m.y, m.w, m.h, m.h * 0.2); g.clip();
    g.translate(m.x + m.w / 2, 0); g.scale(-1, 1); g.translate(-(m.x + m.w / 2), 0);
    paintWorld(eye({ cx: m.x + m.w / 2, hor: m.y + m.h * 0.36, F: m.h * 1.15, yaw: yaw + Math.PI }), world, m);
    g.restore();
    paintMirror(g, w, h, cabin);
    if (view.phase === 'grid' && view.left <= 3) write(g, 'you can see this far', w * 0.46, h * 0.36, Math.min(h * 0.032, w * 0.03), '#fff', { font: DISPLAY });
    if (c.draft && view.phase === 'race') write(g, 'Slipstream!', w * 0.46, h * 0.66, h * 0.034, '#9ff5ea', { font: DISPLAY });
  }
  /** Shreds of fog blowing past. */
  function fogBanks(w: number, h: number, now: number, fog: string) {
    for (let i = 0; i < 6; i++) {
      const t = still ? i * 0.3 : (now * (0.02 + i * 0.007) + i * 0.37) % 1.6 - 0.3, x = w * (i % 2 ? t : 1 - t), y = h * (0.36 + (i % 3) * 0.06), r = w * (0.2 + (i % 4) * 0.05), q = g.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, fog + '66'); q.addColorStop(1, fog + '00');
      g.save(); g.translate(0, y); g.scale(1, 0.28); g.translate(0, -y); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
    }
  }
  function map(o: G.NavView, w: number, h: number, now: number, dt: number) {
    const dpr = w / cv.clientWidth || 1, v = view!, look = LOOKS[v.theme], since = v.phase === 'race' ? Math.min(0.2, now - arrived) : 0;
    for (const c of o.cars) {
      const x = c.x + Math.sin(c.m) * c.v * since, y = c.y + Math.cos(c.m) * c.v * since, d = dots.get(c.id);
      if (!d || Math.hypot(d.x - x, d.y - y) > 15) dots.set(c.id, { x, y, m: c.m });
      else { const k = 1 - Math.exp(-dt * 18); d.x += (x - d.x) * k; d.y += (y - d.y) * k; d.m = T.wrap(d.m + T.wrap(c.m - d.m) * k); }
    }
    const me = dots.get(o.car), mine = v.cars.find(c => c.id === o!.car);
    // The dashboard, with a slice of fog over the top of the map.
    const top = Math.max(34 * dpr, h * 0.075), low = Math.min(h * 0.4, dash.offsetHeight * dpr);
    const sky = g.createLinearGradient(0, 0, 0, top); sky.addColorStop(0, look.sky); sky.addColorStop(1, look.fog); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = look.fog; for (let i = 0; i < 4; i++) { g.globalAlpha = 0.5; g.beginPath(); g.ellipse(w * ((still ? 0 : now * 0.012 * (i + 1)) + i * 0.3) % (w * 1.2), top * 0.8, w * 0.16, top * 0.5, 0, 0, 7); g.fill(); } g.globalAlpha = 1;
    const wood = g.createLinearGradient(0, top * 0.7, 0, h); wood.addColorStop(0, '#a06a44'); wood.addColorStop(0.1, '#8a5636'); wood.addColorStop(1, '#4f2f24');
    g.beginPath(); g.moveTo(0, top * 0.95); g.quadraticCurveTo(w / 2, top * 0.55, w, top * 0.95); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fillStyle = wood; g.fill(); g.strokeStyle = INK; g.lineWidth = 5 * dpr; g.stroke();
    g.strokeStyle = '#6f452d66'; g.lineWidth = 2 * dpr; for (let y = top * 1.3; y < h; y += 15 * dpr) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y - 10 * dpr, w * 0.6, y + 12 * dpr, w, y); g.stroke(); }
    const px = Math.max(10 * dpr, w * 0.025), py = top * 1.15, pw = w - px * 2, ph = h - low - py - 6 * dpr;
    const done = paper(g, px, py, pw, ph, dpr);
    if (drawn && me) {
      wheel.m = T.wrap(wheel.m + T.wrap(me.m - wheel.m) * (1 - Math.exp(-dt * 3.2)));
      g.translate(px, py);
      paintChart(g, drawn, {
        w: pw, h: ph, dpr, x: me.x, y: me.y, m: wheel.m, now, still, sight: o.sight, lookAhead: ph / dpr < 260 ? 125 : 155, hazards: o.hazards, closed: o.closed,
        cars: o.cars.map(c => ({ id: c.id, ...dots.get(c.id)!, color: paint(c.id), name: (q => (q ? (q.driver ? who(q.driver) : q.nav ? who(q.nav) : 'Robots') : ''))(v.cars.find(k => k.id === c.id)), mine: c.id === o.car, boost: c.boost })),
      });
      inset(drawn, pw, ph, dpr, o);
      g.translate(-px, -py);
    }
    done();
    // A note pinned to the corner: how we are doing, and how long until it is our turn.
    const f = Math.min(1, w / dpr / 620), nw = 168 * dpr * f, nh = 84 * dpr * f;
    g.save(); g.translate(px + nw * 0.5 + 8 * dpr, py + nh * 0.5 + 8 * dpr); g.scale(f, f); g.rotate(-0.035);
    g.fillStyle = '#fff6e0'; g.strokeStyle = INK; g.lineWidth = 3 * dpr; g.beginPath(); g.rect(-84 * dpr, -42 * dpr, 168 * dpr, 84 * dpr); g.fill(); g.stroke();
    write(g, 'NAVIGATOR', 0, -25 * dpr, 20 * dpr, '#d8487f', { edge: null, font: DISPLAY });
    write(g, mine ? `${nth(mine.place)} · lap ${Math.min(mine.lap, v.laps)}/${v.laps} · ${Math.round(o.speed * 3.2)}` : '', 0, -1 * dpr, 15 * dpr, INK, { edge: null });
    write(g, o.swap === null ? 'last lap' : `seats swap in ${o.swap} m`, 0, 22 * dpr, 15 * dpr, '#7a5a3a', { edge: null });
    g.restore();
    const age = now - saidAt, alarm = o.mist > 0.5 || o.splats.length > 2;
    if (o.said && age < 1.4) write(g, `“${o.said.text}”`, w / 2, py + ph - 26 * dpr, 26 * dpr, '#b5302a', { edge: '#fff6e0', font: DISPLAY });
    else if (alarm && v.phase === 'race') write(g, 'They can barely see! Wipers!', w / 2, py + ph - 26 * dpr, 20 * dpr, '#2f6f96', { edge: '#fff6e0', font: DISPLAY });
  }
  /** The whole circuit, in the corner of the sheet. */
  function inset(d: Drawn, w: number, h: number, dpr: number, o: G.NavView) {
    const s = Math.min(104 * dpr, h * 0.34, w * 0.24), pts = d.chart.strips[0].pts, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), k = (s * 0.82) / Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0), ox = w - s - 10 * dpr + s * 0.09, oy = 10 * dpr + s * 0.91;
    const at = (x: number, y: number) => [ox + (x - x0) * k, oy - (y - y0) * k] as const;
    g.fillStyle = '#fff6e0e6'; g.strokeStyle = INK; g.lineWidth = 2.5 * dpr; g.beginPath(); g.rect(w - s - 10 * dpr, 10 * dpr, s, s); g.fill(); g.stroke();
    g.beginPath(); pts.forEach(([x, y], i) => { const q = at(x, y); if (i) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = '#8a7a66'; g.lineWidth = 4 * dpr; g.stroke();
    for (const c of [...o.cars].sort((a, b) => +(a.id === o.car) - +(b.id === o.car))) { const q = dots.get(c.id)!; g.beginPath(); g.arc(...at(q.x, q.y), (c.id === o.car ? 5.5 : 4) * dpr, 0, 7); g.fillStyle = paint(c.id); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5 * dpr; g.stroke(); }
  }
  return { view: receive, tick, frame };
}

export const backseatDrivers: ClientGame = { info: G.INFO, art, tutorial, open };
