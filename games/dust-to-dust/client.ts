import './style.css';
import * as C from './course.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { landing } from './bot.ts';
import { courses } from './courses/index.ts';
import { Predictor, type Ran } from './predict.ts';
import { CREAM, GOLD, INK, coffin, hearse, landingMark, loose, paint, proscenium, stage, sx, sy, type Stage } from './scene.ts';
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
const nth = (n: number) => ['', '1st', '2nd', '3rd'][n] ?? `${n}th`;
const COLOR_NAMES = ['Red', 'Blue', 'Yellow', 'Purple', 'Pink', 'Green', 'White', 'Orange'];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Felt at once when they happen to us, and not again when the server agrees. */
const OWN = new Set<string>(['log', 'grave', 'petals', 'boost', 'clean', 'land', 'crash', 'blocked']);

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx, rules = G.physicsRules(ctx.settings as G.Settings);
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.setAttribute('aria-label', 'The road to the graveside');
  const card = el('div', 'dd-box'), intro = el('div', 'dd-intro');
  const drive = el('div', 'dd-touch drive'), press = el('div', 'dd-touch press', 'Candle'), brake = el('div', 'dd-touch press brake', 'Brake');
  card.hidden = intro.hidden = true;
  ctx.stage.append(cv, intro, ...(ctx.spectating ? [] : [drive, press, brake]), card);
  const read = controls(signal), readPad = padReader(), readStick = touchStick(drive, signal), readPress = touchButton(press, signal), readBrake = touchButton(brake, signal), ahead = new Predictor(myId);
  let snap: G.View | null = null, course = C.build(courses[0]), shown = -1, arrived = 0, owed = 0, camX = C.START, camZ = 0, zoom = 1, shake = 0, beeped = 9, watching = 0, wasX = 0, cardKey = '', putted = 0, creaked = 0, wasB = 0, msg = { text: '', sub: '', at: -9, c: GOLD };
  const rolls = new Map<number, number>(), bobs = new Map<number, { y: number; v: number; z: number }>(), horns = new Map<number, number>();
  let bits: { x: number; z: number; lane: number; vx: number; vz: number; at: number; c: string; r: number; life: number }[] = [], words: { text: string; x: number; z: number; lane: number; at: number; c: string }[] = [];

  const player = (id: number) => snap?.players.find(p => p.id === id);
  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? player(id)?.name ?? 'Someone';
  const colorOf = (id: number) => player(id)?.color ?? 0;
  const me = () => ahead.cars.find(b => b.id === myId);
  const clock = () => (snap ? snap.clock + performance.now() / 1000 - arrived : 0);
  const dead = (id: number) => player(id)?.deceased || 'someone';

  function view(m: G.View, own: { ack: number }) {
    const was = snap;
    if (shown !== m.course) { shown = m.course; course = C.build(courses[m.course]); }
    snap = m; arrived = performance.now() / 1000;
    if (was?.phase !== m.phase) {
      words = []; watching = 0; beeped = 9;
      if (m.phase === 'grid') { bits = []; ahead.off.clear(); ahead.boxOff.clear(); rolls.clear(); msg.at = -9; }
      if (m.phase === 'race' && was) A.effect(S.go, m.clock);
    }
    ahead.snap(course, m.cars, m.coffins, own.ack, rules, m.phase === 'race');
    if (m.phase === 'grid' && Math.ceil(m.left) < beeped && m.left <= 3) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    for (const e of m.events) event(e);
    hud(m);
  }

  // ---- driving ----
  addEventListener('keydown', e => { if (e.code === 'KeyH' && !e.repeat && !(e.target instanceof Element && e.target.closest('input,select'))) ctx.send({ a: 'horn' } satisfies G.Input); }, { signal });
  function tick() {
    const k = read(), pad = readPad(), stick = readStick(), candle = readPress(), slow = readBrake(), mine = me();
    owed = Math.max(0, owed - TICK);
    // Keys are the driver's: left is the lane behind. Someone watching picks who with left and right.
    let { dx, dy, a } = mine?.life === 'run' ? { dx: -k.dy, dy: k.dx, a: k.a } : k;
    if (pad && usingPad()) {
      const lean = +pad.held('right') - +pad.held('left') || (Math.abs(pad.left.x) > 0.4 ? Math.sign(pad.left.x) : 0);
      dy ||= +pad.held('down') - +pad.held('up') || (Math.abs(pad.left.y) > 0.6 ? Math.sign(pad.left.y) : 0);
      // In the air the triggers do nothing, so gas can be held through a jump.
      dx ||= lean || (mine?.air ? 0 : +pad.held('RT') - +pad.held('LT'));
      a ||= pad.held('A', 'RB');
      if (pad.hit('Y', 'X')) ctx.send({ a: 'horn' } satisfies G.Input);
    } else if (usingTouch() && !ctx.spectating) {
      // Hearses drive themselves under a thumb, which chooses lanes and leans.
      dy ||= Math.abs(stick.y) > 0.5 ? Math.sign(stick.y) : 0;
      dx ||= mine?.air ? (Math.abs(stick.x) > 0.35 ? Math.sign(stick.x) : 0) : slow ? -1 : stick.x < -0.4 ? 0 : 1;
      a ||= candle;
    }
    if (!snap) return;
    if (snap.phase === 'race' || snap.phase === 'grid') {
      // The server never answers a spectator, so nothing of theirs waits to be used.
      const c = { dx, dy, f: a }, run = ctx.spectating ? { ...c, seq: 0 } : ahead.send(c);
      ctx.send({ a: 'run', ...run } satisfies G.Input);
      if (snap.phase === 'race') for (const h of ahead.tick(course, run, rules)) if (h.id === myId && OWN.has(h.e)) feel(h);
    }
    if (dx && dx !== wasX && mine?.life !== 'run') {
      const rest = racing().filter(b => b.life === 'run'), i = rest.findIndex(b => b.id === watching);
      if (rest.length) watching = rest[(i + dx + rest.length) % rest.length].id;
    }
    wasX = dx;
    if (mine?.life === 'run' && snap.phase === 'race') noises(mine);
  }
  function noises(q: Ran) {
    const now = performance.now() / 1000, v = Math.hypot(q.vx, q.vz);
    if (now - putted > 0.17 - Math.min(0.09, v * 0.004)) { putted = now; A.effect(S.putt(v, q.boost > 0), clock()); }
    if (q.coffin && q.slip > 0.08 && now - creaked > 0.16) { creaked = now; A.effect(S.creak(q.slip), clock()); }
    if (q.coffin && (wasB > 0.9) !== (q.b > 0.9) && q.b > 0.9) A.effect(S.slide(Math.abs(q.bv)), clock());
    if (q.coffin && wasB > -0.95 && q.b <= -0.95) A.effect(S.slide(Math.abs(q.bv) + 1), clock());
    wasB = q.b;
  }
  const racing = () => [...ahead.cars].filter(b => b.life !== 'out').sort((a, b) => finished(a) - finished(b) || b.x - a.x);
  const finished = (b: Ran) => { const i = arrivals.indexOf(b.id); return i < 0 ? 99 : i; };
  let arrivals: number[] = [];

  // ---- what happened ----
  const pan = (x: number) => clamp((x - camX) / 22, -1, 1);
  const say = (text: string, x: number, lane: number, c: string) => { words.push({ text, x, z: C.height(course, x, lane) + 2.6, lane, at: performance.now() / 1000, c }); if (words.length > 10) words.shift(); };
  function burst(x: number, lane: number, up: number, cs: string[], n: number, v: number) {
    if (still) return;
    const at = performance.now() / 1000, z = C.height(course, x, lane) + up;
    for (let i = 0; i < n; i++) { const a = Math.random() * 7; bits.push({ x, z, lane, vx: Math.cos(a) * v * Math.random(), vz: 1.5 + Math.random() * v, at, c: cs[i % cs.length], r: 0.1 + Math.random() * 0.12, life: 0.9 }); }
    if (bits.length > 260) bits.splice(0, bits.length - 260);
  }
  const tell = (text: string, sub: string, c = GOLD) => { msg = { text, sub, at: performance.now() / 1000, c }; };
  function feel(h: P.Hit) { act(h, clock()); }
  function act(h: P.Hit, t: number) {
    const mine = h.id === myId || h.by === myId, p = pan(h.x), at = h.x, v = h.v ?? 5;
    if (!mine && Math.abs(h.x - camX) > 45) return;
    if (h.e === 'boost') { A.effect(S.boost, t, p); if (h.id === myId) tell('Candle burning!', ''); }
    else if (h.e === 'petals') { A.effect(S.petals, t, p); burst(at, h.lane, 0.4, ['#ff8ab5', '#ffd0e0', CREAM], 14, 5); }
    else if (h.e === 'clean') { A.effect(S.clean(v > 1), t, p); say(v > 1 ? 'Flip! +2 candles' : 'Clean! +1 candle', at, h.lane, '#b8f08a'); }
    else if (h.e === 'land') { A.effect(S.thud(v), t, p); burst(at, h.lane, 0.1, ['#e0bd8c', '#a8763f'], 6, 3); if (h.id === myId && !still && v > 6) shake = 0.18; }
    else if (h.e === 'crash') { A.effect(S.crash, t, p); burst(at, h.lane, 0.6, [CREAM, COLORS[colorOf(h.id)], '#8a5230'], 18, 6); say('Crunch!', at, h.lane, '#ffb0a0'); if (h.id === myId && !still) shake = 0.35; }
    else if (h.e === 'log') { A.effect(S.log, t, p); burst(at, h.lane, 0.2, ['#7a4c33', '#c98f5e'], 8, 4); }
    else if (h.e === 'grave') { A.effect(S.grave, t, p); burst(at, h.lane, 0.2, ['#6b4630', '#4a2d22'], 14, 4); say('Wrong grave!', at, h.lane, '#ffb0a0'); if (h.id === myId && !still) shake = 0.3; }
    else if (h.e === 'blocked') { if (h.id === myId) A.effect(S.thud(3), t, p); }
    else if (h.e === 'ram') { A.effect(S.ram(v), t, p); burst(at, h.lane, 0.8, [CREAM, GOLD], 7, 4); if (v > 4) say('Wham!', at, h.lane, GOLD); if (mine && !still) shake = 0.2; }
    else if (h.e === 'shove') { A.effect(S.ram(6), t, p); say('Shove!', at, h.lane, GOLD); if (mine && !still) shake = 0.16; }
    else if (h.e === 'stomp') { A.effect(S.boing, t, p); say('Boing!', at, h.lane, GOLD); }
    else if (h.e === 'knock') { A.effect(S.knock, t, p); say('Bonk!', at, h.lane, CREAM); if (mine) ctx.feed(`${who(h.id)} ran into ${dead(h.coffin!)}`); }
    else if (h.e === 'rescue') { A.effect(S.rescue, t, p); if (h.id === myId) tell('Unstuck!', ''); }
  }
  function event(e: G.GameEvent) {
    const t = snap!.clock, now = performance.now() / 1000;
    if (e.e === 'horn') { horns.set(e.id, now); const b = ahead.cars.find(q => q.id === e.id); A.effect(S.horn(e.id), t, b ? pan(b.x) : 0); return; }
    if (e.e === 'sexton') { if (e.coffin === myId) { A.effect(S.sexton, t); tell('The sexton helps', `${dead(myId)} is waiting up ahead`, '#b8f08a'); } return; }
    if (e.e === 'finish') {
      if (!arrivals.includes(e.id)) arrivals.push(e.id);
      const b = ahead.cars.find(q => q.id === e.id), cargo = b ? ahead.shown(b).coffin : e.id;
      A.effect(S.bell(arrivals.length === 1), t); burst(e.x, e.lane, 2, [COLORS[colorOf(e.id)], CREAM, '#ff8ab5'], 22, 6);
      ctx.feed(`${who(e.id)} arrived ${!cargo ? 'with nobody' : cargo === e.id ? `with ${dead(e.id)}` : `with ${dead(cargo)} by mistake`}`);
      if (e.id === myId) tell(`${nth(arrivals.length)} to the graveside`, !cargo ? 'but where is the coffin?' : cargo === e.id ? `${dead(myId)} made it` : `that isn’t ${dead(myId)}`, cargo === e.id ? '#b8f08a' : GOLD);
    } else if (e.e === 'drop') {
      A.effect(S.drop, t, pan(e.x)); burst(e.x, e.lane, 1, [WOODS, CREAM], 12, 5);
      const own = e.coffin === e.id;
      ctx.feed(`${who(e.id)} lost ${dead(e.coffin!)}`);
      if (e.id === myId) { tell(`${dead(e.coffin!)} got away!`, 'stop beside the coffin to load it', '#ff9c8a'); if (!still) shake = 0.25; } else if (Math.abs(e.x - camX) < 45) say(own ? `Bye, ${dead(e.coffin!)}!` : 'Whoops!', e.x, e.lane, '#ffb0a0');
    } else if (e.e === 'load') {
      A.effect(S.load, t, pan(e.x)); burst(e.x, e.lane, 1, ['#b8f08a', CREAM], 10, 4);
      if (e.id === myId) tell(e.coffin === myId ? `${dead(myId)} is back!` : `That’s ${dead(e.coffin!)}…`, e.coffin === myId ? 'strapped in for a moment' : 'the wrong body is worth less', e.coffin === myId ? '#b8f08a' : GOLD);
      else if (e.coffin === myId) tell(`${who(e.id)} took ${dead(myId)}!`, 'ram to get them back, or take any coffin', '#ff9c8a');
      if (e.coffin !== e.id) ctx.feed(`${who(e.id)} made off with ${dead(e.coffin!)}`);
    } else if (!(e.id === myId && OWN.has(e.e))) {
      act(e, t);
      if (e.e === 'ram' && e.id === myId && e.by && (e.v ?? 0) > 3) ctx.feed(`${who(e.by)} rammed you`);
    }
  }
  const WOODS = '#b9743f';

  // ---- words ----
  function hud(m: G.View) {
    if (m.phase === 'grid' || m.phase === 'race' && m.t < 0.1) arrivals = [];
    const mine = m.cars.find(b => b.id === myId);
    ctx.clock(m.phase === 'over' ? '' : `Funeral ${m.race} of ${m.races}${m.phase === 'race' && m.rush ? ` · ${Math.ceil(m.left)} sec left` : ''}`);
    ctx.marks(new Map(m.players.map(p => [p.id, { out: m.phase === 'race' && !m.cars.some(c => c.id === p.id), note: `${p.score} pts` }])));
    ctx.banner(m.phase === 'grid' && m.left <= 3 ? String(Math.max(1, Math.ceil(m.left))) : m.phase === 'race' && m.t < 0.8 ? 'Drive on!' : '');
    intro.hidden = m.phase !== 'grid' || m.left <= 3;
    const key = `${m.race},${player(myId)?.deceased}`;
    if (!intro.hidden && intro.dataset.key !== key) {
      intro.dataset.key = key;
      intro.replaceChildren(el('b', '', course.def.name), el('p', '', course.def.tip), ...(mine ? [el('p', '', `In the back: ${dead(myId)}`)] : []));
    }
    ctx.hint(ctx.spectating ? (m.phase === 'race' ? 'Left and right change who you watch.' : '') : m.phase === 'race' && mine?.life === 'in' ? 'You’re there. Left and right change who you watch. H honks.'
      : m.phase === 'race' && mine?.life !== 'run' ? 'You’re in from the next funeral.'
      : m.phase === 'race' || m.phase === 'grid' ? usingPad() ? 'RT gas, LT brake, stick up and down changes lane. In the air, stick left and right leans. A burns a candle.'
        : usingTouch() ? 'Stick up or down changes lane, left eases off. In the air, left and right lean.'
        : 'W gas, S brake and reverse, A/D change lane. In the air, W and S lean. Space burns a candle. H honks.' : '');
    card.hidden = m.phase !== 'card' && m.phase !== 'over';
    if (!card.hidden) standings(m);
  }
  const CARGO = { own: 'right one', wrong: 'wrong one', none: 'nobody', late: 'too late', '': '' };
  function standings(m: G.View) {
    const key = `${m.phase},${m.race},${m.players.map(p => [p.id, p.score, who(p.id)]).join()}`;
    if (key === cardKey) return;
    cardKey = key;
    card.replaceChildren(el('h2', '', m.phase === 'over' ? 'Final accounts' : `Funeral ${m.race} of ${m.races}`), el('table', '', ...m.players.map(p => {
      const dot = el('i', ''); dot.style.background = COLORS[p.color];
      const cargo = el('td', `who ${p.cargo === 'late' ? 'none' : p.cargo}`, p.cargo === 'own' ? `✓ ${p.deceased}` : p.cargo ? `✗ ${CARGO[p.cargo]}` : '');
      const r = el('tr', p.id === myId ? 'you' : '', el('th', '', dot, who(p.id)), el('td', '', p.place ? nth(p.place) : ''), el('td', '', p.time ? `${p.time.toFixed(1)}s` : ''), cargo, el('td', 'gain', p.place ? `+${p.gain}` : ''), el('td', 'score', String(p.score)));
      return r;
    })), el('p', '', m.phase === 'over' ? '' : 'Next one soon. People are dying to meet you.'));
  }

  // ---- drawing ----
  function label(text: string, x: number, y: number, px: number, c = '#fff', font = 'Bricolage Grotesque', align: CanvasTextAlign = 'center', edge: string | null = INK) {
    g.font = `700 ${px}px "${font}"`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (edge) { g.lineWidth = Math.max(2, px * 0.24); g.strokeStyle = edge; g.strokeText(text, x, y); }
    g.fillStyle = c; g.fillText(text, x, y);
  }
  function frame(now: number, dt: number) {
    const { w, h } = fit(g);
    if (!snap || !w || !h) return;
    const dpr = w / cv.clientWidth || 1, u = Math.max(Math.min(w / 1200, h / 675), 0.56 * dpr);
    ahead.fade(dt);
    // Frames rarely line up with ticks. Everything carries on at its own speed for the time between.
    owed = Math.min(TICK, owed + dt);
    const running = snap.phase === 'race', step = running ? owed : 0;
    const cars = ahead.cars.filter(b => b.life !== 'out').map(b => {
      const o = ahead.off.get(b.id), lane = clamp(b.lane + (o?.lane ?? 0) + (b.lane < b.to ? 1 : b.lane > b.to ? -1 : 0) * Math.min(Math.abs(b.to - b.lane), step * 4.2), 0, C.LANES - 1), x = b.x + b.vx * step + (o?.x ?? 0);
      const z = b.air ? b.z + b.vz * step + (o?.z ?? 0) : C.height(course, x, lane) + (o && Math.abs(o.z) > 0.6 ? Math.max(0, o.z) : 0);
      return { b: ahead.shown(b), x, lane, z: Math.max(z, C.height(course, x, lane) - 0.05), a: b.a + (b.air ? b.w * step : 0) + (o?.a ?? 0) };
    });
    const mine = cars.find(q => q.b.id === myId);
    let focus = mine;
    if (running && mine?.b.life !== 'run' && (mine === undefined || now - msg.at > 2.5)) {
      const rest = racing().filter(b => b.life === 'run');
      if (!rest.some(b => b.id === watching)) watching = rest[0]?.id ?? 0;
      focus = cars.find(q => q.b.id === watching) ?? mine;
    }
    else if (!mine && snap.phase !== 'grid') focus = cars.find(q => q.b.id === watching);
    else if (!mine) focus = [...cars].sort((a, b) => b.x - a.x)[0];
    // Looks a little further ahead the faster it goes, and back when reversing.
    const lead = focus ? clamp(focus.b.vx * 0.16, -7, 4) : 0, tx = (focus?.x ?? C.START) + lead, l = focus ? Math.round(focus.lane) : 0, ground = focus ? [4, 12, 20, 28].reduce((n, d) => n + C.height(course, focus!.x + d, l) / 4, 0) : 0, tz = focus ? focus.z * 0.55 + clamp(ground, focus.z - 9, focus.z + 9) * 0.45 : 0;
    const jump = Math.abs(tx - camX) > 40;
    camX = jump ? tx : camX + (tx - camX) * (1 - Math.exp(-dt * 14)); camZ = jump ? tz : camZ + (tz - camZ) * (1 - Math.exp(-dt * 5));
    zoom += ((focus?.b.air ? 0.94 : 1) - zoom) * (1 - Math.exp(-dt * 2));
    shake = Math.max(0, shake - dt);
    const j = () => (Math.random() - 0.5) * shake * 0.8, s = stage(g, w, h, course, camX + j(), camZ + j(), now, still, zoom);
    const things: { lane: number; x: number; draw: () => void }[] = [];
    for (const q of cars) things.push({ lane: q.lane, x: q.x, draw: () => puppet(s, q, now, dt, running) });
    const boxes = ahead.coffins.filter(f => ahead.loose(f)).map(f => {
      const o = ahead.boxOff.get(f.id), x = f.x + f.v * step + (o?.x ?? 0), lane = clamp(f.lane + (o?.lane ?? 0), 0, C.LANES - 1);
      return { f, x, lane, z: Math.max(f.z + (o?.z ?? 0), C.height(course, x, lane) - 0.1), a: f.a + (o?.a ?? 0) };
    });
    for (const q of boxes) things.push({ lane: q.lane, x: q.x, draw: () => loose(s, q.x, q.z, q.lane, q.a, colorOf(q.f.id)) });
    if (focus?.b.air && focus.b.life === 'run' && focus === mine) { const l = landing(course, focus.b); if (l && l.t > 0.12) things.push({ lane: focus.b.to, x: l.x, draw: () => landingMark(s, l, focus!.b) }); }
    paint(s, things);
    effects(s, now, dt);
    names(s, cars, boxes, now, u, dpr);
    proscenium(g, w, h, u);
    display(s, cars, mine, now, u, w, h, dpr);
  }
  type Shown = { b: Ran; x: number; z: number; lane: number; a: number };
  function puppet(s: Stage, q: Shown, now: number, dt: number, running: boolean) {
    const { b } = q, roll = (rolls.get(b.id) ?? 0) + (running ? b.vx * dt / 0.43 : 0), m = bobs.get(b.id) ?? { y: 0, v: 0, z: q.z };
    rolls.set(b.id, roll);
    // The body rides on springs, and takes a moment to agree with the wheels.
    const vz = clamp((q.z - m.z) / Math.max(dt, 0.004), -12, 12); m.z = q.z;
    m.v += (-m.y * 190 - m.v * 13 + (b.air ? 0 : -vz * 5)) * Math.min(dt, 0.03); m.y = clamp(m.y + m.v * Math.min(dt, 0.03), -0.16, 0.16); bobs.set(b.id, m);
    if (running && !still && !b.air && b.vx > 6 && Math.random() < dt * 16) bits.push({ x: q.x - 2, z: q.z + 0.1, lane: q.lane, vx: b.vx * 0.25, vz: 0.8 + Math.random() * 1.2, at: now, c: '#e8cfa6', r: 0.1 + Math.random() * 0.16, life: 0.6 });
    if (running && b.draft > 0.4 && !b.air) { g.strokeStyle = '#ffffffa0'; g.lineWidth = s.k * 0.06; for (let i = 0; i < 4; i++) { const y = sy(s, q.z + 0.4 + i * 0.5, q.lane), x = sx(s, q.x + 2.6) + ((now * 320 + i * 47) % 90) * -0.5 * s.k / 26; g.beginPath(); g.moveTo(x, y); g.lineTo(x - s.k * 1.8, y); g.stroke(); } }
    hearse(s, q.x, q.z, q.lane, { color: colorOf(b.id), a: q.a, roll, b: b.coffin ? b.b : null, slip: b.slip, cargo: colorOf(b.coffin), boost: b.boost, air: b.air > 0, ghost: b.ghost, mine: b.id === myId, safe: b.safe > 0 && !!b.coffin && running, load: b.load, bob: still ? 0 : m.y });
    // Wrong body aboard.
    if (b.coffin && b.coffin !== b.id) label('?', sx(s, q.x - 0.9), sy(s, q.z + 2.6, q.lane), s.k * 0.8, GOLD, 'Bagel Fat One');
  }
  function effects(s: Stage, now: number, dt: number) {
    bits = bits.filter(b => now - b.at < b.life);
    for (const b of bits) {
      b.x += b.vx * dt; b.vz -= (b.life > 0.7 ? 9 : 2) * dt; b.z = Math.max(C.height(course, b.x, Math.round(b.lane)) + 0.02, b.z + b.vz * dt);
      const f = (now - b.at) / b.life; g.globalAlpha = (1 - f) * (b.life > 0.7 ? 1 : 0.6); g.fillStyle = b.c; g.save(); g.translate(sx(s, b.x), sy(s, b.z, b.lane)); g.rotate(b.at * 9 + now * (b.life > 0.7 ? 6 : 0)); g.beginPath();
      if (b.life > 0.7) g.rect(-b.r * s.k, -b.r * s.k * 0.6, b.r * s.k * 2, b.r * s.k * 1.2); else g.ellipse(0, 0, s.k * b.r * (1 + f * 2), s.k * b.r * (1 + f * 2), 0, 0, 7);
      g.fill(); g.restore();
    }
    words = words.filter(p => now - p.at < 1.1);
    for (const f of words) { g.globalAlpha = Math.min(1, 2.2 - (now - f.at) * 2); label(f.text, sx(s, f.x), sy(s, f.z + (still ? 0 : (now - f.at) * 1.4), f.lane), s.k * 0.95, f.c, 'Bagel Fat One'); }
    g.globalAlpha = 1;
  }
  type Box = { f: P.Coffin; x: number; z: number; lane: number; a: number };
  function names(s: Stage, cars: Shown[], boxes: Box[], now: number, u: number, dpr: number) {
    const size = Math.max(11 * dpr, Math.min(17 * dpr, s.k * 0.62)), used: [number, number][] = [];
    for (const q of [...cars].sort((a, b) => b.lane - a.lane)) {
      const honk = horns.get(q.b.id), x = sx(s, q.x - 0.6);
      let y = sy(s, q.z + 2.45, q.lane) - Math.max(0, q.a) * s.k * 0.5;
      if (honk && now - honk < 0.9) label('Honk…', x, y - size * 1.1, size * 1.4, GOLD, 'Bagel Fat One');
      if (q.b.id === myId || x < 0 || x > s.w) continue;
      for (let i = 0; i < 3 && used.some(([ux, uy]) => Math.abs(ux - x) < size * 4 && Math.abs(uy - y) < size); i++) y -= size;
      used.push([x, y]); label(who(q.b.id), x, y, size, '#fff');
    }
    for (const box of boxes) {
      const { f } = box;
      const mine = f.id === myId, c = COLORS[colorOf(f.id)], m = me(), q = m && ahead.shown(m), take = q && P.wants(q, f), x = sx(s, box.x), y = sy(s, box.z + 2.2, box.lane), pulse = still ? 0 : Math.sin(now * 6) * 4 * u;
      if (x > 20 * u && x < s.w - 20 * u) {
        if (mine || take || Math.abs(f.x - camX) < 12) label(mine ? `Your ${dead(f.id).replace(/^Your /, '')}` : `${COLOR_NAMES[colorOf(f.id)]}’s ${dead(f.id)}`, x, y - 12 * u, size * (mine ? 1.15 : 1), mine ? '#fff' : c);
        if (mine || take) { g.beginPath(); g.moveTo(x - 10 * u, y + pulse); g.lineTo(x + 10 * u, y + pulse); g.lineTo(x, y + 13 * u + pulse); g.closePath(); g.lineWidth = 5 * u; g.strokeStyle = INK; g.stroke(); g.fillStyle = c; g.fill(); }
      } else if (mine && q?.life === 'run' && q.coffin !== myId) {
        // Off the edge: which way, how far and in which lane.
        const right = x > s.w / 2, ex = right ? s.w - 62 * u : 62 * u, ey = clamp(sy(s, C.height(course, camX, f.lane), f.lane) - 20 * u, 160 * u, s.h - 120 * u);
        g.beginPath(); const d = right ? 1 : -1; g.moveTo(ex + d * 34 * u + pulse * d, ey); g.lineTo(ex + d * 10 * u + pulse * d, ey - 17 * u); g.lineTo(ex + d * 10 * u + pulse * d, ey + 17 * u); g.closePath(); g.lineWidth = 6 * u; g.strokeStyle = INK; g.stroke(); g.fillStyle = c; g.fill();
        g.save(); g.translate(ex - d * 8 * u, ey + 6 * u); g.scale(24 * u, -24 * u); coffin(g, colorOf(f.id), 1); g.restore();
        label(`${Math.round(Math.abs(f.x - q.x))} m`, ex, ey + 26 * u, 18 * u, '#fff');
      }
    }
  }
  const panel = (x: number, y: number, w: number, h: number, u: number) => { g.beginPath(); g.roundRect(x, y, w, h, 14 * u); g.fillStyle = '#33202ae6'; g.fill(); g.lineWidth = 3.5 * u; g.strokeStyle = CREAM; g.stroke(); };
  function display(s: Stage, cars: Shown[], mine: Shown | undefined, now: number, u: number, w: number, h: number, dpr: number) {
    if (!snap || (snap.phase !== 'race' && snap.phase !== 'grid')) return;
    const q = mine?.b, narrow = w < 760 * u;
    // The balance meter: doors on the left, driver on the right, just like the hearse.
    if (q && q.life === 'run') {
      const bw = Math.min(400 * u, w * 0.52), x = w / 2 - bw / 2 + (narrow ? -20 * u : 0), y = 40 * u, bx = x + 18 * u, len = bw - 36 * u, at = (b: number) => bx + len * (clamp(b, -1, 1) + 1) / 2;
      panel(x, y, bw, 80 * u, u);
      const own = q.coffin === myId, near = P.within(ahead, q), f = near && ahead.loose(near) ? near : undefined;
      const state = !q.coffin ? (q.load > 0 ? 'LOADING' : 'GONE') : q.safe > 0 ? 'STRAPPED IN' : q.slip > 0.25 ? 'SLIPPING!' : q.b < -0.55 ? 'SLIDING' : 'SECURE';
      const title = `${dead(q.coffin || myId).toUpperCase()} · ${state}`, col = !q.coffin || q.slip > 0.25 ? '#ff9c8a' : own ? '#fff' : GOLD;
      g.font = `700 ${18 * u}px "Bricolage Grotesque"`; label(title, x + bw / 2, y + 20 * u, 18 * u * Math.min(1, (bw - 24 * u) / Math.max(1, g.measureText(title).width)), col, 'Bricolage Grotesque', 'center', null);
      const by = y + 38 * u, bh = 22 * u;
      g.save(); g.beginPath(); g.roundRect(bx, by, len, bh, bh / 2); g.clip();
      g.fillStyle = '#8ed04b'; g.fillRect(bx, by, len, bh); g.fillStyle = '#f2c230'; g.fillRect(bx, by, at(-0.55) - bx, bh); g.fillRect(at(0.8), by, len, bh);
      g.fillStyle = '#e2402b'; g.fillRect(bx, by, at(-P.DANGER) - bx, bh);
      if (q.slip > 0) { g.fillStyle = '#5d0f1a'; g.fillRect(bx, by, (at(-P.DANGER) - bx) * q.slip, bh); }
      g.restore();
      g.beginPath(); g.roundRect(bx, by, len, bh, bh / 2); g.lineWidth = 3 * u; g.strokeStyle = INK; g.stroke();
      if (q.coffin) { g.save(); g.translate(at(q.b), by + bh / 2 + 12 * u); g.scale(40 * u, -40 * u); coffin(g, colorOf(q.coffin)); g.restore(); }
      label('doors', bx, y + 70 * u, 13 * u, '#ffb0a0', 'Bricolage Grotesque', 'left', null); label('driver', bx + len, y + 70 * u, 13 * u, '#e8d9b4', 'Bricolage Grotesque', 'right', null);
      // What to do about it, and what has just happened.
      const fresh = now - msg.at < 2.2, warn = q.coffin && q.slip > 0.12 && q.safe <= 0, my = y + 122 * u, big = Math.min(42 * u, w * 0.06);
      if (warn) { const up = C.slope(course, q.x, q.to, 2) > 0.1; label(`${dead(q.coffin).split(' ').pop()!.length > 12 ? 'It' : dead(q.coffin)} is slipping!`, w / 2, my, big, GOLD, 'Bagel Fat One'); label(q.boost > 0 || !up ? 'let go of the gas' : 'ease off up the hill', w / 2, my + 34 * u, 21 * u, '#fff'); }
      else if (f && !q.load && Math.abs(q.vx) > P.SLOW) { label('Stop!', w / 2, my, big, '#8ef06a', 'Bagel Fat One'); label(f.id === myId ? 'and load them up' : `and take ${dead(f.id)}`, w / 2, my + 34 * u, 21 * u, '#fff'); }
      else if (fresh) { label(msg.text, w / 2, my, big, msg.c, 'Bagel Fat One'); if (msg.sub) label(msg.sub, w / 2, my + 34 * u, 21 * u, '#fff'); }
      else if (!q.coffin) { const own = ahead.coffins.find(o => o.id === myId && ahead.loose(o)), d = own ? own.x - q.x : 0; label(own ? d > 0 ? `${dead(myId)} is ahead` : `${dead(myId)} is behind` : `${who(ahead.aboard.get(myId) ?? 0)} has ${dead(myId)}`, w / 2, my, 26 * u, '#fff', 'Bagel Fat One'); }
      // Candles.
      const n = usingTouch() && !usingPad(), cx = n ? 154 * u : w - 60 * u, cy = n ? 140 * u : h - 50 * u;
      for (let i = 0; i < P.CANDLES; i++) candle(cx - (P.CANDLES - 1 - i) * 44 * u, cy, u, i < q.candles, now + i);
      if (!n) label(usingPad() ? 'A' : 'Space', cx - 44 * u, cy + 30 * u, 16 * u, CREAM);
    } else if (now - msg.at < 4) { label(msg.text, w / 2, 110 * u, Math.min(44 * u, w * 0.06), msg.c, 'Bagel Fat One'); if (msg.sub) label(msg.sub, w / 2, 148 * u, 23 * u, '#fff'); }
    if (q?.life !== 'run' && snap.phase === 'race' && watching && now - msg.at >= 4) label(`Watching ${who(watching)}`, w / 2, 70 * u, 24 * u, '#fff', 'Bagel Fat One');
    const order = racing();
    if (!narrow && (h > 480 * u || !usingTouch())) {
      const rows = order.slice(0, 8).map(b => ahead.shown(b)), rh = 25 * u, pw = 206 * u, x = w - pw - 44 * u, y = 40 * u;
      panel(x, y, pw, rows.length * rh + 40 * u, u); label('COFFINS', x + pw / 2, y + 18 * u, 16 * u, GOLD, 'Bricolage Grotesque', 'center', null);
      rows.forEach((b, i) => {
        const yy = y + 46 * u + i * rh, p = player(b.id); g.beginPath(); g.arc(x + 19 * u, yy, 8 * u, 0, 7); g.fillStyle = COLORS[p?.color ?? 0]; g.fill(); g.lineWidth = 2 * u; g.strokeStyle = INK; g.stroke();
        g.save(); g.beginPath(); g.rect(x, yy - rh, pw - 46 * u, rh * 2); g.clip(); label(b.id === myId ? 'You' : who(b.id), x + 34 * u, yy, 16 * u, b.id === myId ? GOLD : '#fff', 'Bricolage Grotesque', 'left', null); g.restore();
        const [t, c] = !b.coffin ? ['lost', '#ff9c8a'] : b.coffin !== b.id ? ['wrong', GOLD] : b.slip > 0.2 ? ['!', '#ff9c8a'] : ['✓', '#8ef06a'];
        label(t, x + pw - 12 * u, yy, 16 * u, c, 'Bricolage Grotesque', 'right', null);
      });
    }
    const place = order.findIndex(b => b.id === myId) + 1;
    if (place && snap.phase === 'race' && order.length > 1 && !(usingTouch() && !usingPad())) { const n = nth(place), big = 92 * u; label(n.slice(0, -2), 48 * u, h - 62 * u, big, GOLD, 'Bagel Fat One', 'left'); g.font = `700 ${big}px "Bagel Fat One"`; const tw = g.measureText(n.slice(0, -2)).width; label(n.slice(-2), 50 * u + tw, h - 84 * u, 36 * u, GOLD, 'Bagel Fat One', 'left'); }
    else if (place && snap.phase === 'race' && order.length > 1) label(nth(place), 44 * u, 62 * u, 44 * u, GOLD, 'Bagel Fat One', 'left');
    // The whole way there, along the bottom.
    const len = Math.min(440 * u, w * 0.4), x0 = w / 2 - len / 2, y = h - 24 * u, px = (x: number) => x0 + len * clamp((x - C.START) / (course.length - C.START), 0, 1);
    g.lineCap = 'round'; for (const [c, lw] of [[INK, 15], [CREAM, 8]] as const) { g.strokeStyle = c; g.lineWidth = lw * u; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + len, y); g.stroke(); }
    g.save(); g.translate(x0 + len + 12 * u, y + 8 * u); g.fillStyle = CREAM; g.strokeStyle = INK; g.lineWidth = 3 * u; g.beginPath(); g.roundRect(-9 * u, -24 * u, 18 * u, 26 * u, [9 * u, 9 * u, 0, 0]); g.stroke(); g.fill(); g.restore();
    for (const f of ahead.coffins) if (ahead.loose(f)) { g.save(); g.translate(px(f.x), y - 13 * u); g.scale(15 * u, -15 * u); coffin(g, colorOf(f.id)); g.restore(); }
    for (const b of [...order].sort((a, c) => +(a.id === myId) - +(c.id === myId))) { g.beginPath(); g.arc(px(b.x), y, (b.id === myId ? 9 : 6.5) * u, 0, 7); g.fillStyle = COLORS[colorOf(b.id)]; g.fill(); g.strokeStyle = b.id === myId ? '#fff' : INK; g.lineWidth = 2.5 * u; g.stroke(); }
  }
  function candle(x: number, y: number, u: number, lit: boolean, now: number) {
    g.globalAlpha = lit ? 1 : 0.4; g.lineWidth = 3 * u; g.strokeStyle = INK;
    g.beginPath(); g.roundRect(x - 9 * u, y - 24 * u, 18 * u, 40 * u, 4 * u); g.fillStyle = CREAM; g.fill(); g.stroke();
    if (lit) { const f = still ? 0 : Math.sin(now * 9) * 2 * u; g.beginPath(); g.moveTo(x, y - 52 * u + f); g.quadraticCurveTo(x + 13 * u, y - 34 * u, x, y - 25 * u); g.quadraticCurveTo(x - 13 * u, y - 34 * u, x, y - 52 * u + f); g.fillStyle = GOLD; g.fill(); g.stroke(); }
    g.globalAlpha = 1;
  }
  return { view, tick, frame };
}

export const dustToDust: ClientGame = { info: G.INFO, art, tutorial, open };
