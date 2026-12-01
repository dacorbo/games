// The game on screen. Fetched with three.js the first time it is opened, so nothing else may import it.
import * as G from './rules.ts';
import * as L from './land.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { Ahead } from './predict.ts';
import { Director } from './director.ts';
import { Engine } from './engine.ts';
import { GAP, LEAD, Trail, falling } from './line.ts';
import { World, build, type Built } from './scene.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import { effect, type Kit } from '../../shared/client/audio.ts';
import { padReader } from '../../shared/client/pad.ts';
import { replaying } from '../../shared/client/replay.ts';
import { Timeline } from '../../shared/client/timeline.ts';
import { still } from '../../kit/canvas/motion.ts';
import { mmss, nth, plural } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, aim, button, stick } from '../../kit/input/actions.ts';
import { capture } from '../../kit/input/capture.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { onKey } from '../../kit/input/guard.ts';
import { preference } from '../../kit/input/store.ts';
import { placeOf, ranked } from '../../kit/match/standings.ts';
import { angle, clamp, lerp } from '../../kit/math.ts';
import { isRobot, robotName } from '../../kit/robots.ts';
import { Vector3 } from 'three';
import { el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, Card, Countdown, Intro, Scores, h } from '../../kit/ui/parts.ts';

/** Others are drawn this far behind. */
const BEHIND = 0.1;
/** Where the camera is from the plane, how quickly it follows, how much of the plane's lean and pitch it shares, and how far down it looks. */
const BACK = 23, UP = 5.4, FOLLOW = 7, TILT = 0.07, NOD = 0.42, DOWN = 0.14, FOV = 57, FOV_BOOST = 8;
/** Your own laundry shrinks away from here to here as it nears the camera. */
const HIDE = [7, 13] as const;
/** `pull` is whether S and the down arrow climb. `invert` is for everything but keys.
 * Kept before version 2, both were about pulling back to climb being usual, so they are let go and only the mouse is kept. */
type Prefs = { invert: boolean; mouse: boolean; pull: boolean };
const kept = preference<Prefs>('hung-out-to-dry:prefs', { invert: false, mouse: false, pull: false }, v => { const p = (v ?? {}) as Partial<Prefs & { version: number }>, now = p.version === 2; return { invert: now && p.invert === true, mouse: p.mouse === true, pull: now && p.pull === true }; });
const HINT = { keys: 'WASD or arrows steer, Shift boosts, Space fires, Q or E rolls. I swaps up and down, T steers with the mouse, and Esc lets go of it.', pad: 'Left stick steers, A or RT boosts, X fires, LB or RB rolls. Menu inverts up and down.', touch: '' };
type Drawn = { x: number; y: number; z: number; yaw: number; pitch: number; w: number; roll: number; side: number; v: number; f: number; on: boolean; life: number; trail: Trail; hang: number[]; /** Where each wingtip has been lately, while boosting. */ tips: number[][] };
type Scrap = { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; spin: number; t: number; life: number; c: string };
type Shot = { by: number; x: number; y: number; z: number; v: G.Vec; t: number; said: boolean };
type Flying = { n: number; p: G.Vec; kind: number; t: number; to: number };

export async function flight(ctx: Context<G.Settings, G.Input>, say: (words: string | null) => void): Promise<Screen<G.View, G.Own> | null> {
  const { myId, signal, spectating } = ctx;
  // ---- the world, a slice at a time, so the page stays alive ----
  const canvas = document.createElement('canvas');
  canvas.tabIndex = -1; canvas.setAttribute('aria-label', 'Planes over an island');
  const world = new World(canvas, on => say(on ? 'The graphics stopped. Waiting for them to come back…' : null));
  signal.addEventListener('abort', () => world.dispose());
  say('Hanging out the washing…');
  const it = build();
  let land: Built | null = null;
  for (let t = performance.now(); !land;) {
    const r = it.next();
    if (r.done) { land = r.value; break; }
    if (performance.now() - t > 24) { say(`Hanging out the washing… ${Math.round(r.value * 100)}%`); await new Promise(f => setTimeout(f)); t = performance.now(); if (signal.aborted) return null; }
  }
  if (signal.aborted) return null;
  world.setLand(land);
  const box = el('div', 'hd-box', canvas), hud = el('div', 'hd-hud');
  ctx.stage.append(box);
  let prefs = { ...kept.get() };
  const set = (p: Partial<Prefs>, words: string) => { prefs = { ...prefs, ...p }; kept.set({ ...prefs, version: 2 } as Prefs); toast(words); gear.show(opts()); };
  const pull = () => set({ pull: !prefs.pull }, prefs.pull ? 'W goes up, S goes down' : 'S goes up, W goes down');
  const invert = () => set({ invert: !prefs.invert }, prefs.invert ? 'Up and down are the usual way' : 'Up and down are inverted');
  const mouse = () => { set({ mouse: !prefs.mouse }, prefs.mouse ? 'Keys steer' : 'The mouse steers'); grab(); };
  // ---- the mouse, held while it steers ----
  /** Where the crosshair is, -1 to 1 each way from the middle, where the plane flies straight. */
  const point = { x: 0, y: 0 }, center = () => { point.x = point.y = 0; };
  /** How far from the middle the crosshair goes, on the page. */
  const reach = () => Math.max(1, Math.min(box.clientWidth, box.clientHeight) * 0.42);
  const wanted = () => prefs.mouse && !spectating && !!snap && snap.phase !== 'over';
  const push = (x: number, y: number) => { point.x = clamp(x, -1, 1); point.y = clamp(y, -1, 1); };
  const held = capture(canvas, {
    moved: (x, y) => push(point.x + x / reach(), point.y + y / reach()),
    changed: () => { center(); if (!held.locked) return; if (wanted()) canvas.focus({ preventScroll: true }); else held.free(); },
  }, signal);
  const steering = () => wanted() && device() === 'keys' && (held.locked || held.loose);
  /** Takes the mouse if it is to steer, and otherwise lets it go. Call from a click or a key. */
  const grab = () => { if (!wanted()) held.free(); else if (device() === 'keys') { canvas.focus({ preventScroll: true }); held.take(); } };
  // The click that takes the mouse isn't one to fire with.
  const toTake = () => wanted() && device() === 'keys' && !held.locked && !held.loose;
  canvas.addEventListener('mousedown', e => { if (e.button === 0 && toTake()) { e.stopImmediatePropagation(); e.preventDefault(); } }, { signal, capture: true });
  canvas.addEventListener('click', () => { if (toTake()) grab(); }, { signal });
  const input = actions(ctx, {
    way: stick({ touch: { label: 'Steer' } }),
    aim: aim({ pad: 'none' }),
    boost: button({ keys: ['ShiftLeft', 'ShiftRight'], pad: ['A', 'RT'], mouse: 2, touch: { label: 'Boost', text: 'Boost', in: 'hd-pads', cls: 'hd-pad hd-boost' } }),
    fire: button({ keys: ['Space'], pad: ['X'], mouse: 0, touch: { label: 'Fire a clothespin', text: 'Pin', in: 'hd-pads', cls: 'hd-pad hd-fire' } }),
    roll: button({ keys: ['KeyQ', 'KeyE'], pad: ['LB', 'RB', 'B'], touch: { label: 'Barrel roll', text: 'Roll', in: 'hd-pads', cls: 'hd-pad hd-roll' } }),
    invert: button({ keys: ['KeyI'], pad: ['menu'], run: () => (device() === 'keys' && !prefs.mouse ? pull() : invert()) }),
    mouse: button({ keys: ['KeyT'], run: mouse }),
  }, { surface: canvas });

  // ---- the panels ----
  ctx.stage.append(hud);
  const tags = el('div', 'hd-tags'); hud.append(tags);
  const lineBox = mount<{ n: number }>(hud, signal, m => [h('b', null, m.n), ' on your line'], { cls: 'hd-line' });
  const board = mount<{ clock: string; hurry: boolean; teams: number[]; mine: number; rows: { id: number; name: string; score: number; color: number; team: number }[] }>(hud, signal, m => [h('b', { class: m.hurry ? 'hurry' : '' }, m.clock), m.teams.map((n, i) => h('div', { key: `t${i}`, class: i === m.mine ? 'hd-team mine' : 'hd-team', style: { '--t': G.TEAM_COLORS[i] } }, G.TEAM_NAMES[i], h('b', null, n))), m.rows.map(r => h('p', { key: r.id, class: r.id === myId ? 'me' : '' }, h('i', { style: { background: COLORS[r.color] } }), h('span', null, r.name), ` ${r.score}`))], { cls: 'hd-board' });
  const fuel = mount<{ fuel: number; dry: boolean; pins: number; next: number }>(hud, signal, m => [
    h('div', { class: m.dry ? 'dry' : '' }, 'Boost', h('s', null, h('u', { style: { width: `${m.fuel}%` } }))),
    h('div', null, 'Pins', h('em', { role: 'img', 'aria-label': plural(m.pins, 'clothespin') }, Array.from({ length: G.PINS }, (_, i) => h('i', { key: i, style: { '--f': i < m.pins ? 1 : i === m.pins ? m.next : 0 } })))),
  ], { cls: 'hd-fuel' });
  const word = el('div', 'hd-word'), small = el('div', 'hd-toast'); hud.append(word, small);
  const cross = el('div', 'hd-cross'), middle = el('div', 'hd-middle'), ask = el('div', 'hd-ask', 'Click to steer with the mouse'); cross.hidden = middle.hidden = ask.hidden = true; hud.append(middle, cross, ask);
  type Opts = { invert: boolean; mouse: boolean; pull: boolean; open: boolean };
  let opened = false;
  const opts = (): Opts => ({ invert: prefs.invert, mouse: prefs.mouse, pull: prefs.pull, open: opened });
  const gear = mount<Opts>(ctx.stage, signal, o => [
    h(Button, { cls: 'hd-gear', label: 'Options', pressed: o.open, act: () => { opened = !opened; gear.show(opts()); }, children: '⚙︎' }),
    o.open && h('div', { class: 'hd-opts' }, device() === 'keys' && h(Button, { act: pull, pressed: o.pull, children: `S goes up, W goes down: ${o.pull ? 'on' : 'off'}` }), (device() !== 'keys' || o.mouse) && h(Button, { act: invert, pressed: o.invert, children: `Invert ${device() === 'keys' ? 'the mouse' : 'up and down'}: ${o.invert ? 'on' : 'off'}` }), device() !== 'touch' && h(Button, { act: mouse, pressed: o.mouse, children: `Mouse steers: ${o.mouse ? 'on' : 'off'}` })),
  ], { cls: 'hd-menu' });
  if (!spectating) gear.show(opts());
  const intro = mount<{ left: number; team: number }>(ctx.stage, signal, ({ left, team }) => [left > 1 ? Intro({ over: team >= 0 ? `You are on the ${G.TEAM_NAMES[team]} team` : undefined, name: 'Fill your line. Fly it through the hoop.', tip: spectating ? '' : forDevice({ keys: 'Cut other lines with your wing, or fire pins with Space.', pad: 'Cut other lines with your wing, or fire pins with X.', touch: 'Cut other lines with your wing, or tap Pin.' }) }) : null, Countdown({ left, from: 3 })], { cls: 'hd-intro' });
  type Row = { id: number; place: number; name: string; color: number; score: number; team: number };
  const card = mount<{ rows: Row[]; teams: number[] }>(ctx.stage, signal, ({ rows, teams }) => Card({ title: 'Delivered', children: [
    teams.length > 0 && h('div', { class: 'hd-result' }, teams.map((n, i) => h('span', { key: i, style: { '--t': G.TEAM_COLORS[i] } }, G.TEAM_NAMES[i], h('b', null, n)))),
    Scores({ rows, id: r => r.id, me: r => r.id === myId, color: r => r.color, columns: [{ cell: r => (teams.length ? h('i', { class: 'hd-dot', style: { '--t': G.TEAM_COLORS[r.team] } }) : nth(r.place)) }, { name: true, cell: r => r.name }, { cell: r => r.score }] }),
  ] }));
  let wordTill = 0, toastTill = 0;
  const shout = (s: string, bad = false) => { if (replaying()) return; word.textContent = s; word.classList.toggle('bad', bad); word.classList.remove('on'); void word.offsetWidth; word.classList.add('on'); wordTill = performance.now() + 1700; };
  const toast = (s: string) => { if (replaying()) return; small.textContent = s; small.classList.add('on'); toastTill = performance.now() + 2600; };

  // ---- state ----
  const ahead = new Ahead(), past = new Timeline<{ time: number; v: G.View }>(), all = new Map<number, Drawn>(), engine = new Engine(signal), director = new Director(), pegs = L.pegs();
  let snap: G.View | null = null, own: G.Own = { ack: 0, me: null, pins: 0, pinIn: 0, out: 0, life: 0 }, loose: G.Loose[] = [], scraps: Scrap[] = [], shots: Shot[] = [], flying: Flying[] = [];
  let lastTick = 0, wasBoost = false, wasRoll = 0, wasDry = false, wasPins = G.PINS, wasSafe = false, watched = 0, shake = 0, orbit = 0, ready = false;
  const cam = { x: 0, y: 90, z: 620, yaw: 0, pitch: -0.1, lean: 0, fov: FOV, seen: 0, room: 1 }, spot3 = new Vector3();
  const who = (id: number) => (isRobot(id) ? robotName(G.NAMES, id) : ctx.players().find(p => p.id === id)?.name ?? 'Someone');
  const you = (id: number) => (id === myId ? 'You' : who(id)), plane = (id: number) => snap?.players.find(p => p.id === id);
  const drawn = (id: number) => { let d = all.get(id); if (!d) all.set(id, d = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, w: 0, roll: 0, side: 1, v: P.CRUISE, f: 0, on: false, life: -1, trail: new Trail(), hang: [], tips: [] }); return d; };
  /** Heard at once, quieter the further off. */
  function sound(make: (vol: number) => (k: Kit) => void, p: readonly number[], reach = 260) {
    const dx = p[0] - cam.x, dy = p[1] - cam.y, dz = p[2] - cam.z, d = Math.hypot(dx, dy, dz), vol = (1 - d / reach) ** 1.5;
    if (d < reach && vol > 0.04) effect(make(vol), snap!.clock - 0.2, (dx * Math.cos(cam.yaw) - dz * Math.sin(cam.yaw)) / Math.max(1, d));
  }
  const tell = (s: (k: Kit) => void) => effect(s, snap!.clock - 0.2);

  function view(v: G.View, o: G.Own) {
    const was = snap, now = performance.now() / 1000, going = v.phase === 'play';
    snap = v; own = o;
    if (v.loose) loose = v.loose;
    past.push({ time: v.time, v }, now);
    if (v.trails && !replaying()) for (const t of v.trails) { const d = drawn(t.id); d.trail.pts = []; for (let i = 0; i + 2 < t.pts.length; i += 3) d.trail.pts.push({ x: t.pts[i], y: t.pts[i + 1], z: t.pts[i + 2] }); d.life = plane(t.id)?.life ?? -1; }
    const life = ahead.life;
    ahead.snap(o, going && !spectating);
    if (o.life !== life && o.me) { cam.seen = 0; if (life) tell(S.back); }
    for (const e of v.events) happen(e);
    for (const id of all.keys()) if (!v.players.some(p => p.id === id)) all.delete(id);
    const left = Math.ceil(v.left);
    if ((going && left <= 10 || v.phase === 'ready') && left !== lastTick) tell(S.tick);
    lastTick = left;
    if (was?.phase === 'ready' && going) ctx.banner('Go!'); else if (!going || v.left < ctx.settings.minutes * 60 - 1) ctx.banner('');
    const table = ranked(v.players, p => p.score);
    board.show({ clock: mmss(going ? v.left : v.phase === 'ready' ? ctx.settings.minutes * 60 : 0), hurry: going && v.left <= G.HURRY, teams: v.teams, mine: plane(myId)?.team ?? -1, rows: table.slice(0, v.teams.length ? 0 : 8).map(p => ({ id: p.id, name: p.id === myId ? 'You' : who(p.id), score: p.score, color: p.color, team: p.team })) });
    const mine = plane(myId);
    lineBox.show(mine ? { n: mine.kinds.length } : null);
    ctx.hint(spectating ? `${director.hoop ? 'The hoop' : `Watching ${who(watched)}`}. ${forDevice({ keys: `Left and right change who you watch.${director.auto ? '' : ' Space goes back to choosing for you.'}`, pad: `Left and right change who you watch.${director.auto ? '' : ' A goes back to choosing for you.'}`, touch: 'Tap to change who you watch.' })}` : going ? forDevice(HINT) : '');
    ctx.marks(new Map(v.players.map(p => [p.id, { note: String(p.score) }])));
    intro.show(v.phase === 'ready' ? { left, team: mine?.team ?? -1 } : null);
    card.show(v.phase === 'over' ? { teams: v.teams, rows: (v.teams.length ? ranked(v.players, p => v.teams[p.team], p => -p.team, p => p.score) : table).map(p => ({ id: p.id, color: p.color, score: p.score, team: p.team, name: who(p.id), place: placeOf(v.players, p, q => q.score) })) } : null);
    input.show(going);
    if (!wanted()) held.free();
  }
  function burst(p: G.Vec, n: number, c: string, speed: number, r: number) {
    if (replaying()) return;
    for (let i = 0; i < (still() ? Math.min(n, 4) : n) && scraps.length < 250; i++) scraps.push({ x: p[0], y: p[1], z: p[2], vx: (Math.random() - 0.5) * speed * 2, vy: (Math.random() - 0.2) * speed, vz: (Math.random() - 0.5) * speed * 2, r: r * (0.5 + Math.random()), spin: 4 + Math.random() * 9, t: 0, life: 0.5 + Math.random() * 0.7, c });
  }
  function happen(e: G.Event) {
    if (e.e === 'take' || e.e === 'catch') { const n = plane(e.id)?.kinds.length ?? 1; const what = e.e === 'take' ? S.take : S.grab; if (e.id === myId) tell(what(n)); else sound(v => what(n, v * 0.5), e.p, 120); burst(e.p, 4, '#fff6e0', 5, 0.3); }
    else if (e.e === 'cut') {
      if (e.on === myId || e.by === myId) tell(S.cut(e.on === myId)); else sound(v => S.cut(false, v), e.p);
      burst(e.p, 14, '#ffe27a', 13, 0.5); burst(e.p, 12, '#ffffff', 8, 0.55);
      if (e.by === myId) shout(`Cut! ${e.n} off ${who(e.on)}`); else if (e.on === myId) { shout(`${who(e.by)} cut ${e.n} off you`, true); shake = 0.6; }
      if (!replaying()) ctx.feed(`${you(e.by)} cut ${e.n} off ${e.on === myId ? 'you' : who(e.on)}`);
      director.happened(e.by);
    } else if (e.e === 'crash') {
      if (e.id === myId) { tell(S.crash()); shake = 1; shout(e.n ? `Crashed! ${e.n} lost` : 'Crashed!', true); } else sound(S.crash, e.p, 340);
      burst(e.p, 26, '#6b4a30', 14, 1); burst(e.p, 20, '#fff0d2', 11, 0.9);
    } else if (e.e === 'bank') {
      if (e.id === myId) { tell(S.bank(e.n)); shout(`+${e.n} delivered`); } else sound(v => S.bank(e.n, v), e.p, 400);
      burst(e.p, 24, COLORS[plane(e.id)?.color ?? 0], 14, 0.6);
      if (!replaying()) { ctx.feed(`${you(e.id)} delivered ${e.n}`); const d = all.get(e.id); if (d) for (let i = 0; i < e.n; i++) flying.push({ n: i, p: [d.hang[3 + i * 3] ?? d.x, d.hang[4 + i * 3] ?? d.y, d.hang[5 + i * 3] ?? d.z], kind: i, t: 0, to: snap!.hoop.at }); }
    } else if (e.e === 'pin') { if (e.id === myId) tell(S.pin()); else sound(S.pin, e.p); if (!replaying()) shots.push({ by: e.id, x: e.p[0], y: e.p[1], z: e.p[2], v: e.v, t: 0, said: false }); }
    else if (e.e === 'warn') { tell(S.warn); toast('The hoop is about to move'); }
    else if (e.e === 'move') { tell(S.move); shout('The hoop has moved'); }
    else if (e.e === 'scrape') { if (e.id === myId) { tell(S.scrape()); shake = 0.35; } else sound(S.scrape, e.p, 140); burst(e.p, 8, '#8a6b4a', 6, 0.35); }
    else if (e.e === 'splash') { if (e.id === myId) tell(S.splash()); else sound(S.splash, e.p, 160); burst(e.p, 12, '#dff3f2', 7, 0.35); }
  }

  /** The controls as they are this tick. */
  function controls(): P.Control {
    const { way, aim: at, boost, fire, roll } = input.read();
    // Up goes up on everything, unless the keys are set to pull back to climb.
    let x = way.x, y = way.from === 'keys' && prefs.pull ? way.y : -way.y;
    if (held.loose && at.cursor) { const r = canvas.getBoundingClientRect(); push((at.cursor.x - r.left - r.width / 2) / reach(), (at.cursor.y - r.top - r.height / 2) / reach()); }
    // Near enough the middle is straight on.
    if (steering() && !way.x && !way.y) { const ease = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.06) / 0.94; x = ease(point.x); y = -ease(point.y); }
    if (prefs.invert && way.from !== 'keys') y = -y;
    if (fire.hit && !own.pins && own.me) tell(S.empty);
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), boost: boost.on, fire: fire.on, roll: roll.on };
  }
  const round = (v: number) => Math.round(v * 64) / 64;
  function tick() {
    const k = controls();
    if (spectating) { const pad = pads(); if (pad?.hit('right', 'RB')) cycle(1)(); else if (pad?.hit('left', 'LB')) cycle(-1)(); else if (pad?.hit('A')) free(); }
    if (spectating || !snap) return;
    const c = { ...k, x: round(k.x), y: round(k.y) };
    const going = snap.phase === 'play';
    if (!going) return;
    ctx.send(ahead.tick(c, true));
    const me = ahead.me;
    if (!me) { wasBoost = false; wasRoll = 0; return; }
    const on = P.boosting(me, k);
    if (on && !wasBoost) tell(S.boost);
    if (me.roll > wasRoll + 0.5) tell(S.roll);
    if (me.dry && !wasDry) tell(S.spent);
    if (own.pins > wasPins) tell(S.reload);
    const safe = !!((plane(myId)?.f ?? 0) & G.SAFE);
    if (wasSafe && !safe) tell(S.bare);
    wasBoost = on; wasRoll = me.roll; wasDry = me.dry; wasPins = own.pins; wasSafe = safe;
  }

  // ---- every frame ----
  function place(now: number, dt: number, part: number) {
    const { a, b, f } = past.at(performance.now() / 1000, BEHIND);
    for (const p of snap!.players) {
      const d = drawn(p.id), mine = p.id === myId && !spectating ? ahead.at(part) : null;
      if (mine) {
        if (d.life !== ahead.life) { d.trail.reset(); d.life = ahead.life; }
        Object.assign(d, { x: mine.x, y: mine.y, z: mine.z, yaw: mine.yaw, pitch: mine.pitch, w: mine.w, roll: mine.roll, side: mine.side, v: mine.v, f: p.f, on: true });
      } else if (p.id === myId && !spectating) d.on = false;
      else {
        const pa = a.v.players.find(q => q.id === p.id), pb = b.v.players.find(q => q.id === p.id), to = pb ?? pa ?? p, from = pa && pa.life === to.life ? pa : to;
        d.on = !((from.f | (f > 0.5 ? to.f : 0)) & G.IS_OUT) && !!(pa ?? pb);
        if (d.life !== to.life) { d.trail.reset(); d.life = to.life; }
        const x = lerp(from.p[0], to.p[0], f), y = lerp(from.p[1], to.p[1], f), z = lerp(from.p[2], to.p[2], f);
        if (dt) d.v += (clamp(Math.hypot(x - d.x, y - d.y, z - d.z) / dt, 0, 120) - d.v) * Math.min(1, dt * 4);
        const r0 = from.p[6], r1 = to.p[6];
        Object.assign(d, { x, y, z, yaw: from.p[3] + angle(to.p[3] - from.p[3]) * f, pitch: lerp(from.p[4], to.p[4], f), w: lerp(from.p[5], to.p[5], f), roll: r1 > r0 ? r1 : lerp(r0, r1, f), side: to.f & G.LEFT ? -1 : 1, f: to.f });
      }
      if (!d.on) continue;
      d.trail.push(d.x, d.y, d.z, LEAD + GAP * G.FULL);
      d.trail.hang(d.x, d.y, d.z, p.kinds.length, d.hang);
    }
    void now;
  }
  function paint(now: number, dt: number) {
    world.begin();
    for (const p of snap!.players) {
      const d = drawn(p.id);
      if (!d.on) continue;
      const lean = P.lean(d), safe = !!(d.f & G.SAFE);
      world.craft(p.id, p.color, p.team, d.x, d.y, d.z, d.yaw, d.pitch, lean, safe);
      const own = p.id === watched, fast = !!(d.f & G.BOOSTING) || own && !spectating && wasBoost, s = Math.sin(d.yaw), c = Math.cos(d.yaw);
      for (const q of [-1, 1]) if (fast && !still()) { const l = 4.4 * Math.cos(lean); d.tips.unshift([d.x + c * q * l, d.y + 0.9 + Math.sin(lean) * q * 4.4, d.z - s * q * l]); }
      if (!fast) d.tips.splice(-2);
      if (d.tips.length > 12) d.tips.length = 12;
      for (let i = 0; i + 2 < d.tips.length; i++) { const [a, b] = [d.tips[i], d.tips[i + 2]]; world.rope(a[0], a[1], a[2], b[0], b[1], b[2], 0.04 * (1 - i / 12)); }
      // From the tail, down to the line and along it.
      const tail = 3.5, cp = Math.cos(d.pitch);
      let x = d.x + s * cp * tail, y = d.y - Math.sin(d.pitch) * tail + 0.05, z = d.z + c * cp * tail;
      const n = p.kinds.length;
      for (let i = 0; i < n; i++) {
        const o = 3 + i * 3, hx = d.hang[o], hy = d.hang[o + 1] + Math.sin(now * 5 - i * 0.9) * 0.12, hz = d.hang[o + 2], far = own ? Math.hypot(hx - cam.x, hy - cam.y, hz - cam.z) : 99, k = clamp((far - HIDE[0]) / (HIDE[1] - HIDE[0]), 0, 1);
        if (k > 0.02) {
          world.rope(x, y, z, hx, hy, hz, 0.03 + 0.03 * k);
          // It turns on the line to show whoever is looking its face, and never edge on.
          const yaw = Math.atan2(cam.x - hx, cam.z - hz) + Math.sin(now * 2.1 + i * 1.7) * 0.22;
          world.laundry({ kind: +p.kinds[i], x: hx, y: hy, z: hz, yaw, size: 1.5 * k, seed: Math.imul(i * 5 + +p.kinds[i] + p.color + 1, 2654435761) >>> 24, blow: -0.5 });
        }
        x = hx; y = hy; z = hz;
      }
    }
    const { hoop, pegs: bits, time } = snap!, t = past.time(performance.now() / 1000);
    for (let i = 0; i < pegs.length; i++) if (parseInt(bits[Math.floor(i / L.PEGS)] ?? '0', 32) >> i % L.PEGS & 1) {
      const g = pegs[i], s = L.strung()[Math.floor(i / L.PEGS)];
      world.laundry({ kind: g.kind, x: g.x, y: g.y, z: g.z, yaw: s.yaw, size: 2.7, seed: i, blow: 0.15 });
    }
    for (const l of loose) {
      const a = falling(l, Math.max(t, time - 0.2));
      world.laundry({ kind: l.kind, x: a.x, y: a.y + 1.2, z: a.z, yaw: l.id + now * 0.9, roll: Math.sin(now * 2 + l.id) * 0.5, size: 2.1, seed: l.id, blow: 0.5 });
    }
    flying = flying.filter(f => (f.t += dt) < 0.7 + f.n * 0.03);
    for (const f of flying) { const u = clamp((f.t - f.n * 0.03) / 0.7, 0, 1), to = L.spots()[f.to], x = lerp(f.p[0], to.x, u), y = lerp(f.p[1], to.y, u) + Math.sin(u * Math.PI) * 5, z = lerp(f.p[2], to.z, u), far = Math.hypot(x - cam.x, y - cam.y, z - cam.z), k = clamp((far - HIDE[0]) / (HIDE[1] - HIDE[0]), 0, 1); if (k > 0.02) world.laundry({ kind: f.kind, x, y, z, yaw: now * 5 + f.n, size: 1.5 * (1 - u * 0.7) * k, seed: f.n * 7 + f.kind, blow: 0 }); }
    shots = shots.filter(s => (s.t += dt) < G.PIN_LIFE);
    for (const s of shots) { const k = s.t; world.clothespin(s.x + s.v[0] * k, s.y + s.v[1] * k, s.z + s.v[2] * k, Math.atan2(-s.v[0], -s.v[2]), Math.atan2(s.v[1], Math.hypot(s.v[0], s.v[2])), now * 14); }
    scraps = scraps.filter(p => (p.t += dt) < p.life);
    for (const p of scraps) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 1 - 1.6 * dt; p.vz *= 1 - 1.6 * dt; p.vy -= 6 * dt;
      // None across the view.
      if (Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z) > 12) world.scrap(p.x, p.y, p.z, p.r * Math.min(1, (p.life - p.t) * 4), p.spin * p.t, p.c);
    }
    world.ring(0, L.spots()[hoop.at], now);
    world.ring(1, hoop.left < G.WARN ? L.spots()[hoop.next] : null, now);
  }
  /** Pushes the camera off the hoop's rim, so it never goes through it. */
  function clearOfHoop(c: { x: number; y: number; z: number }) {
    const h = L.spots()[snap!.hoop.at], s = Math.sin(h.yaw), q = Math.cos(h.yaw), dx = c.x - h.x, dz = c.z - h.z, y = c.y - h.y, x = dx * q - dz * s, z = dx * s + dz * q, r = Math.hypot(x, y) || 1e-3, R = L.HOOP - 1.5, off = Math.hypot(r - R, z), room = 5.5;
    if (off >= room) return;
    // Toward the middle or outward, whichever it is nearer.
    const k = r < R ? -1 : 1, to = Math.sqrt(Math.max(0, room * room - z * z)), n = R + k * to;
    c.x = h.x + x / r * n * q + z * s; c.y = h.y + y / r * n; c.z = h.z - x / r * n * s + z * q;
  }
  /** Behind and above, along the way the plane points, so its line stays under the view. */
  const subjects = () => snap!.players.map(p => { const d = all.get(p.id); return { id: p.id, n: p.kinds.length, x: d?.x ?? p.p[0], y: d?.y ?? p.p[1], z: d?.z ?? p.p[2], on: !!d?.on }; });
  function camera(now: number, dt: number) {
    const over = snap!.phase === 'over', best = ranked(snap!.players, p => p.score)[0];
    if (!spectating) watched = over && best ? best.id : myId;
    else {
      const hoop = L.spots()[snap!.hoop.at];
      director.watch(subjects(), hoop, now);
      watched = director.who;
      if (director.hoop && !over) {
        // From a little above, across the way they come.
        const d = all.get(watched), c = cam, look = world.cam, a = hoop.yaw + 0.9;
        c.seen = 0; c.x = hoop.x + Math.sin(a) * 62; c.z = hoop.z + Math.cos(a) * 62; c.y = Math.max(hoop.y + 12, L.highest(c.x, c.z, -Math.sin(a), -Math.cos(a), 30, 6) + 6);
        look.fov = c.fov = 54; look.position.set(c.x, c.y, c.z);
        const to = d?.on ? { x: lerp(hoop.x, d.x, 0.4), y: lerp(hoop.y, d.y, 0.4), z: lerp(hoop.z, d.z, 0.4) } : hoop;
        look.rotation.order = 'YXZ'; c.yaw = Math.atan2(c.x - to.x, c.z - to.z); c.pitch = Math.atan2(to.y - c.y, Math.hypot(to.x - c.x, to.z - c.z)); look.rotation.set(c.pitch, c.yaw, 0); look.updateMatrixWorld();
        return;
      }
    }
    const d = all.get(watched), c = cam;
    if (d?.on) {
      const cut = c.seen !== watched + 0.5 || !dt, k = cut ? 1 : 1 - Math.exp(-dt * FOLLOW);
      c.seen = watched + 0.5;
      if (over && !still()) orbit += dt * 0.25; else orbit = 0;
      c.yaw += angle(d.yaw + orbit - c.yaw) * (cut ? 1 : 1 - Math.exp(-dt * (FOLLOW * 0.75)));
      c.pitch += (d.pitch * NOD - c.pitch) * k; c.lean += ((still() ? 0 : d.w / P.TURN * TILT) - c.lean) * k;
      // Tall screens see less to the sides, so they stand further off.
      const wide = clamp(world.cam.aspect / 1.5, 0.55, 1), back = BACK / Math.sqrt(wide), s = Math.sin(c.yaw), q = Math.cos(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
      // Closer in, if the ground or something built is in the way of it.
      const right = clamp(1 - world.cam.aspect, 0, 0.5) * 6;
      let want = 1;
      const at = (f: number) => { c.x = d.x + (s * (cp * back + sp * UP) + q * right) * f; c.z = d.z + (q * (cp * back + sp * UP) - s * right) * f; c.y = d.y + (-sp * back + cp * UP) * f; };
      for (; want > 0.25; want -= 0.08) { at(want); if (c.y > L.surface(c.x, c.z) + 2 && !L.blocked(c.x, c.y, c.z, 1.2)) { const m = want * 0.6; if (d.y + (c.y - d.y) * 0.6 > L.surface(d.x + (c.x - d.x) * 0.6, d.z + (c.z - d.z) * 0.6) + 0.8 || m < 0.2) break; } }
      c.room = cut || want < c.room ? want : Math.min(want, c.room + dt * 0.8);
      at(c.room);
      c.y = Math.max(c.y, L.surface(c.x, c.z) + 1.6);
      clearOfHoop(c);
      const fast = watched === myId && !spectating ? wasBoost : !!(d.f & G.BOOSTING);
      c.fov += (FOV + (fast && !still() ? FOV_BOOST : 0) - c.fov) * (1 - Math.exp(-dt * 5));
      const look = world.cam;
      look.fov = c.fov; look.position.set(c.x, c.y, c.z); look.rotation.order = 'YXZ';
      look.rotation.set(c.pitch - DOWN, c.yaw, c.lean);
    }
    if (shake > 0 && !still()) { shake = Math.max(0, shake - dt * 2); world.cam.position.x += Math.sin(shake * 60) * shake * 0.5; world.cam.position.y += Math.cos(shake * 47) * shake * 0.5; }
    world.cam.updateMatrixWorld();
  }
  // ---- over it all ----
  const gaps = new Map<number, { far: number; said: boolean }>();
  const labels = new Map<string, HTMLElement>(), used = new Set<string>();
  type Rect = { l: number; r: number; t: number; b: number };
  /** Where the panels and buttons are, looked at now and then, and the hoop's tag. The hoops' tags keep clear of them. */
  let panels: Rect[] = [], panelsAt = 0, hoopAt: Rect | null = null;
  function measure() {
    const now = performance.now();
    hoopAt = null;
    if (now < panelsAt) return;
    panelsAt = now + 500;
    const o = hud.getBoundingClientRect();
    panels = [...ctx.stage.querySelectorAll('.hd-line,.hd-board,.hd-fuel,.hd-gear,.hd-opts,.hd-pad'), ...document.querySelectorAll('#tools button')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0).map(r => ({ l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }));
  }
  function tag(key: string, words: string, x: number, y: number, z: number, cls: string, w: number, ht: number, edge = false) {
    spot3.set(x, y, z).applyMatrix4(world.cam.matrixWorldInverse);
    const behind = spot3.z > -0.5;
    spot3.applyMatrix4(world.cam.projectionMatrix);
    let sx = (spot3.x * (behind ? -1 : 1) + 1) * w / 2, sy = (1 - spot3.y * (behind ? -1 : 1)) * ht / 2;
    const off = behind || sx < 80 || sx > w - 80 || sy < 60 || sy > ht - 60;
    if (off && !edge) return;
    let way = '';
    if (off) {
      const cx = w / 2, cy = ht / 2, dx = sx - cx, dy = behind ? Math.abs(sy - cy) + 1 : sy - cy, k = Math.min((cx - 90 - notch) / Math.max(1, Math.abs(dx)), (cy - 74) / Math.max(1, Math.abs(dy)));
      sx = cx + dx * k; sy = cy + dy * k;
      // Clear of the panels in the corners.
      if (Math.abs(sx - cx) > cx - 250) sy = clamp(sy, Math.min(ht * 0.5, 230), Math.max(ht * 0.5, ht - 260));
      way = Math.abs(dx) / cx > Math.abs(dy) / cy ? (dx < 0 ? '◀ ' : '▶ ') : dy < 0 ? '▲ ' : '▼ ';
    }
    let e = labels.get(key);
    if (!e) { e = el('span', cls); labels.set(key, e); tags.append(e); }
    used.add(key);
    if (e.className !== cls) e.className = cls;
    const text = way + words; if (e.textContent !== text) e.textContent = text;
    e.hidden = false;
    if (cls.startsWith('hd-hoop')) {
      const tw = e.offsetWidth, th = e.offsetHeight;
      // Whole, though it is held by its middle.
      sx = clamp(sx, Math.min(w / 2, tw / 2 + 12 + notch), Math.max(w / 2, w - tw / 2 - 12 - notch));
      // Up or down to the nearest room there is, clear of the panels and of the other hoop's. Where there is none, further in.
      const others = [...panels, ...(hoopAt && key !== 'hoop' ? [hoopAt] : [])], from = sx;
      for (let i = 0; i < 12; i++) {
        const x = from + Math.sign(w / 2 - from) * Math.min(i * 40, Math.abs(w / 2 - from)), hits = others.filter(p => x - tw / 2 < p.r + 6 && x + tw / 2 > p.l - 6);
        const free = (y: number) => y - th >= 4 && y <= ht - 4 && hits.every(p => y - th >= p.b + 5 || y <= p.t - 5), ys = [sy, ...hits.flatMap(p => [p.b + th + 6, p.t - 6])].filter(free);
        if (ys.length) { sx = x; sy = ys.reduce((a, b) => (Math.abs(b - sy) < Math.abs(a - sy) ? b : a)); break; }
      }
      const l = sx - tw / 2;
      if (key === 'hoop') hoopAt = { l, r: l + tw, t: sy - th, b: sy };
    }
    e.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%)`;
  }
  let notch = 0, notchAt = 0;
  function overlay(w: number, ht: number) {
    if (w !== notchAt) { notchAt = w; notch = parseFloat(getComputedStyle(tags).paddingLeft) || 0; }
    used.clear(); measure();
    const { hoop } = snap!, at = L.spots()[hoop.at], to = L.spots()[hoop.next], far = (s: { x: number; y: number; z: number }) => Math.round(Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z) / 10) * 10, going = snap!.phase !== 'over';
    for (const p of snap!.players) {
      const d = all.get(p.id);
      if (!d?.on || p.id === watched || Math.hypot(d.x - cam.x, d.z - cam.z) > 620) continue;
      tag('p' + p.id, p.kinds.length ? `${who(p.id)} · ${p.kinds.length}` : who(p.id), d.x, d.y + 3.2, d.z, p.team < 0 ? 'hd-name' : `hd-name t${p.team}`, w, ht);
    }
    if (going) {
      tag('hoop', `${hoop.left < G.WARN ? `Moves in ${Math.ceil(hoop.left)} · ` : 'Deliver · '}${far(at)} m`, at.x, at.y + L.HOOP + 3, at.z, 'hd-hoop', w, ht, true);
      if (hoop.left < G.WARN) tag('next', `Next · ${far(to)} m`, to.x, to.y + L.HOOP + 3, to.z, 'hd-hoop next', w, ht, true);
    }
    for (const [k, e] of labels) if (!used.has(k)) { e.hidden = true; if (k[0] === 'p' && !plane(+k.slice(1))) { e.remove(); labels.delete(k); } }
    const me = ahead.me, show = !spectating && going && !!me;
    fuel.show(show ? { fuel: Math.round(me!.fuel * 50) * 2, dry: me!.dry, pins: own.pins, next: Math.round(own.pinIn * 10) / 10 } : null);
    const t = performance.now();
    if (t > wordTill) word.classList.remove('on');
    if (t > toastTill) small.classList.remove('on');
    cross.hidden = middle.hidden = !steering() || !me && snap!.phase === 'play'; ask.hidden = !toTake();
    canvas.style.cursor = cross.hidden ? '' : 'none';
    if (!cross.hidden) cross.style.transform = `translate(${(w / 2 + point.x * reach()).toFixed(1)}px,${(ht / 2 + point.y * reach()).toFixed(1)}px)`;
  }
  function frame(now: number, dt: number, part: number) {
    if (!snap || signal.aborted) return;
    const w = box.clientWidth, ht = box.clientHeight;
    ahead.fade(dt);
    place(now, dt, part); camera(now, dt); paint(now, dt);
    world.render(dt, w, ht);
    overlay(w, ht);
    const d = all.get(watched);
    engine.set(d?.on && snap.phase === 'play' && !director.hoop ? d.v / P.CRUISE : 0, wasBoost || !!((d?.f ?? 0) & G.BOOSTING), plane(watched)?.kinds.length ?? 0);
    for (const p of snap.players) {
      // Heard as it goes by, at its nearest.
      const o = all.get(p.id);
      if (!o?.on || p.id === watched) { gaps.delete(p.id); continue; }
      const far = Math.hypot(o.x - cam.x, o.y - cam.y, o.z - cam.z), was = gaps.get(p.id);
      if (was && was.far < 42 && far > was.far && !was.said) { was.said = true; sound(v => S.pass(Math.min(1, v * 1.3)), [o.x, o.y, o.z], 70); }
      gaps.set(p.id, { far, said: !!was?.said && far < 80 });
    }
    for (const q of shots) if (!q.said && q.by !== myId) { const k = q.t, x = q.x + q.v[0] * k, y = q.y + q.v[1] * k, z = q.z + q.v[2] * k; if (Math.hypot(x - cam.x, y - cam.y, z - cam.z) < 22) { q.said = true; sound(S.whizz, [x, y, z], 60); } }
    if (!ready) { ready = true; say(null); }
  }
  const cycle = (by: number) => () => { if (snap) director.step(subjects(), by); }, free = () => director.free();
  if (spectating) { onKey(signal, { ArrowRight: cycle(1), KeyD: cycle(1), ArrowLeft: cycle(-1), KeyA: cycle(-1), Space: free }); canvas.addEventListener('click', cycle(1), { signal }); }
  const pads = padReader();
  // For measuring from outside.
  (globalThis as { hungOutToDry?: unknown }).hungOutToDry = { stats: () => world.stats() };
  return { view, tick, frame };
}
