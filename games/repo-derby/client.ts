import './style.css';
import * as G from './rules.ts';
import * as H from './hud.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import * as T from './track.ts';
import * as V from './scene.ts';
import { tracks } from './tracks/index.ts';
import { rig, type Rig } from './rig.ts';
import { Predictor, WRECK, type Ran } from './predict.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { Flash, Floats, Particles, Shake } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Owed, ease, glide } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { BODY, DISPLAY } from '../../kit/canvas/text.ts';
import { mmss, plural } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, axis, button, stick } from '../../kit/input/actions.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { oneOf, preference } from '../../kit/input/store.ts';
import { angle, clamp, round } from '../../kit/math.ts';
import { isRobot } from '../../kit/robots.ts';
import { el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Card, Intro, Scores } from '../../kit/ui/parts.ts';

const SKIDS = 7, steering = preference('repo-derby:steer', 'turn', oneOf('turn', 'point'));
type Shown = { b: Ran; x: number; y: number; z: number; a: number; floor: number; tilt: number };

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, settings } = ctx, rules = G.rulesFor(settings), board = el('div', 'rd-board'), stage = new Stage(board, 'The track'), { g } = stage;
  ctx.stage.append(board);
  let snap: G.View | null = null, track = new T.Track(tracks[0]), arrived = 0, beeped = 9, watching = 0;
  let cam = { x: 0, y: 0, z: 0, lx: 0, ly: 0, zoom: 1, set: false }, quarters = 0, tugs = 0;
  const ahead = new Predictor(myId, () => track, rules), owed = new Owed(), shake = new Shake();
  // Steering is relative to the truck unless this player would rather point where to go.
  let point = steering.get() === 'point';
  let sounds: Rig | null = null;
  const puffs = new Floats({ secs: 1, rise: 1.6, size: 1 }), bits = new Particles({ max: 320 });
  let skids: V.Skid[] = [], tyres = new Map<number, [number, number, number][]>();
  const horns = new Map<number, number>(), flights = new Map<number, number>(), flash = new Flash();

  const now = () => performance.now() / 1000;
  const clock = () => (snap ? snap.clock + now() - arrived : 0);
  const entry = (id: number) => snap?.players.find(p => p.id === id);
  const who = (id: number) => (id === myId ? 'You' : entry(id)?.bot || ctx.players().find(p => p.id === id)?.name || 'Someone');
  const color = (id: number) => entry(id)?.color ?? 0;
  const me = () => ahead.trucks.find(b => b.id === myId && b.on);
  const say = (text: string, sub: string, c: string, secs = 1.6) => flash.say(text, sub, c, secs);

  function view(m: G.View, own: G.Own) {
    const was = snap;
    if (was?.track !== m.track) { track = new T.Track(tracks[m.track]); cam.set = false; skids = []; }
    snap = m; arrived = now();
    if (was?.phase !== m.phase) {
      if (m.phase === 'grid') { cam.set = false; beeped = 9; }
      if (m.phase === 'race' && was) { A.effect(S.go, m.clock); say('GO!', m.trucks.length > 1 ? 'first to the wreck' : 'hook the wreck', '#8ef06a', 1.2); }
    }
    ahead.see(m.trucks, m.wreck, m.t, own.ack, m.phase === 'race');
    if (m.phase !== 'race') ahead.off.clear();
    if (m.phase === 'grid' && Math.ceil(m.left) < beeped && m.left <= 3) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    if (m.last && !was?.last) say('LAST HAUL!', m.wreck.by ? `${who(m.wreck.by)} can finish this lap` : '', '#ffb45a', 2.4);
    for (const e of m.events) event(e);
    const mine = m.trucks.find(b => b.id === myId), q = mine && m.wreck.by === myId ? Math.floor(mine.tow / track.length * P.QUARTERS) : 0;
    if (q > quarters && rules.keep === 'quarters') { A.effect(S.quarter, m.clock); if (mine) puff(`${q}/4 safe`, mine, '#8ef06a', 0.9); }
    quarters = q;
    words(m);
  }

  // ---- driving ----
  const thumb = (label: string, cls: string, text?: string) => ({ label, text, cls: `rd-thumb ${cls}` });
  const input = actions(ctx, {
    way: stick({ touch: thumb('Steer. Pull down to brake', 'rd-steer') }),
    gas: axis({ less: { keys: ['KeyS', 'ArrowDown'], pad: ['LT', 'B'] }, more: { keys: ['KeyW', 'ArrowUp'], pad: ['RT', 'A'] } }),
    drift: button({ keys: ['ShiftLeft', 'ShiftRight', 'KeyK', 'KeyX'], pad: ['RB', 'Y'], touch: thumb('Drift', 'rd-drift', 'Drift') }),
    hook: button({ keys: ['Space'], pad: ['X', 'LB'], touch: thumb('Fire the hook', 'rd-hook', 'Hook') }),
    swap: button({ keys: ['KeyT'], run() {
      point = !point; steering.set(point ? 'point' : 'turn');
      say(point ? 'Point to drive' : 'Turn to drive', point ? 'the keys point where to go' : 'left and right turn the truck', '#fff', 1.4);
      if (snap) words(snap);
    } }),
  });
  function control({ way, gas, drift, hook }: ReturnType<typeof input.read>): P.Control {
    const finger = device() === 'touch', f = hook.on, j = drift.on, b = me();
    // A thumb is always on the gas.
    if (point && b) {
      if (!way.x && !way.y) return { dx: 0, dy: finger ? -1 : -gas, f, j };
      const off = angle(V.onGround(way.x, way.y) - b.a), forward = b.vx * Math.cos(b.a) + b.vy * Math.sin(b.a), back = Math.abs(off) > 2.5;
      return { dx: clamp(-off * 2.6, -1, 1), dy: back && forward > 5 ? 1 : -1, f, j };
    }
    // Finer near the middle, and a stick needn't be pushed quite all the way.
    const dx = way.from === 'pad' ? Math.sign(way.x) * Math.min(1, Math.abs(way.x) ** 1.4 * 1.05) : way.x;
    return { dx, dy: finger ? (way.y > 0.75 && Math.abs(way.x) < 0.6 ? 1 : -1) : -gas, f, j };
  }
  function tick() {
    const read = input.read(), k = control(read), { way } = read;
    k.dx = round(k.dx, 100);
    owed.tick();
    if (!snap) return;
    if (snap.phase === 'race' || snap.phase === 'grid') {
      const sent = ahead.send(k, !ctx.spectating);
      ctx.send({ a: 'drive', ...sent });
      if (snap.phase === 'race') for (const h of ahead.run(sent)) if (h.id === myId) feel(h);
    }
    const b = me();
    if (!b && way.hit && way.dx) {
      const spots = [0, ...snap.trucks.filter(q => q.on).map(q => q.id)];
      watching = spots[(Math.max(0, spots.indexOf(watching)) + way.dx + spots.length) % spots.length];
      words(snap);
    }
    // Frozen corrections would leave tyres a step behind, so marks are made from where each truck is drawn.
    if (snap.phase === 'race') { for (const q of ahead.trucks) if (q.on) tread(q); if (ahead.wreck.by) tread({ ...ahead.wreck, id: WRECK, drift: 0, air: ahead.wreck.z > track.floor(ahead.wreck) + 0.2, dy: 0 }); }
    if (b && snap.phase === 'race' && read.hook.hit && ahead.wreck.by === myId) { A.effect(S.horn(color(myId)), clock()); horns.set(myId, now()); }
  }
  function tread(b: { id: number; x: number; y: number; z: number; a: number; vx: number; vy: number; drift: number; air: boolean; dy: number; s: number }) {
    const side = Math.abs(b.vx * Math.sin(b.a) - b.vy * Math.cos(b.a)), forward = b.vx * Math.cos(b.a) + b.vy * Math.sin(b.a), on = !b.air && (b.drift !== 0 || side > 4.5 || (b.dy > 0 && forward > 8)), o = ahead.off.get(b.id);
    if (!on) { tyres.delete(b.id); return; }
    const c = Math.cos(b.a), n = Math.sin(b.a), x = b.x + o.x, y = b.y + o.y;
    const at = [-1, 1].map(i => [x - c * 1.4 + i * 0.85 * n, y - n * 1.4 - i * 0.85 * c, track.height(b.s) + 0.02] as [number, number, number]), last = tyres.get(b.id);
    if (last) at.forEach((p, i) => { if (Math.hypot(p[0] - last[i][0], p[1] - last[i][1]) < 3) skids.push({ x: last[i][0], y: last[i][1], z: last[i][2], x2: p[0], y2: p[1], z2: p[2], at: now() }); });
    tyres.set(b.id, at);
    if (skids.length > 900) skids.splice(0, skids.length - 900);
    if (!still() && Math.random() < 0.35) smoke(at[Math.random() < 0.5 ? 0 : 1], '#fff3dc', 0.35);
  }
  // ---- what happened ----
  const pan = (x: number, y: number) => clamp(((x - cam.x) * Math.cos(0.32) + (y - cam.y) * Math.sin(0.32)) / 28, -1, 1);
  const burst = (x: number, y: number, z: number, cs: string[], n: number, v: number) => bits.burst({ x, y, z }, n, cs, { speed: v, up: v, r: 0.15, life: 1, gravity: 14 });
  const smoke = ([x, y, z]: [number, number, number], c: string, r: number) => { r *= 0.6 + Math.random(); bits.add({ x, y, z: z + 0.2, vx: (Math.random() - 0.5) * 1.4, vy: (Math.random() - 0.5) * 1.4, vz: 0.7, life: 0.7, c, r: r * 0.6, grow: r * 1.6, a: 0.55 }); };
  const puff = (text: string, p: { x: number; y: number; z?: number }, color: string, size = 1) => puffs.add(text, p.x, p.y, { z: (p.z ?? track.height(track.locate(p.x, p.y, ahead.wreck.s).s)) + 2.6, color, size });
  /** Our own doings are heard and seen at once, not when the server agrees. */
  function feel(h: P.Hit) {
    if (h.e === 'fire') { A.effect(S.fire, clock()); flights.set(myId, now()); }
    else if (h.e === 'burn' || h.e === 'strip') { A.effect(S.burn, clock()); const b = me(); if (b && !still()) for (let i = 0; i < 6; i++) smoke([b.x - Math.cos(b.a) * 2.3, b.y - Math.sin(b.a) * 2.3, b.z], '#ffb45a', 0.4); }
    else if (h.e === 'land') { A.effect(S.land, clock()); const b = me(); if (b) for (let i = 0; i < 6; i++) smoke([b.x, b.y, b.z], '#ecd0ac', 0.6); }
    else if (h.e === 'scrape') A.effect(S.scrape, clock());
  }
  function event(e: G.GameEvent) {
    const t = snap!.clock, mine = e.id === myId, near = mine || e.by === myId || Math.hypot(e.x - cam.x, e.y - cam.y) < 45, p = pan(e.x, e.y), at = { x: e.x, y: e.y };
    if (e.e === 'lap') {
      A.effect(S.lap(mine), t); burst(e.x, e.y, 1 + track.height(ahead.wreck.s), [COLORS[color(e.id)], '#fff6e0', '#ffd34d'], 30, 8);
      const n = entry(e.id)?.laps ?? 0;
      say(mine ? 'LAP HAULED!' : `${who(e.id)} hauled a lap`, n >= settings.laps ? '' : n === settings.laps - 1 ? 'one more wins it' : `${n} of ${settings.laps}`, COLORS[color(e.id)], 2);
      ctx.feed(`${who(e.id)} hauled a lap`);
      return;
    }
    if (e.e === 'steal') {
      A.effect(S.steal(mine, e.by === myId), t, p); burst(e.x, e.y, 1, [COLORS[color(e.id)], '#ffd34d'], 14, 6);
      if (mine) say('GOT IT!', `stolen from ${who(e.by!)}`, '#8ef06a'); else if (e.by === myId) { say('ROBBED!', `${who(e.id)} has it. Get it back!`, '#ff8a70', 2); shake.hit(0.3); }
      else puff('Stolen!', at, COLORS[color(e.id)], 1.2);
      ctx.feed(`${who(e.id)} stole the wreck from ${e.by === myId ? 'you' : who(e.by!)}`);
      return;
    }
    if (e.e === 'hook') { A.effect(S.hook, t, p); if (mine) say('HOOKED!', 'now haul it', '#8ef06a'); else puff('Hooked!', at, COLORS[color(e.id)]); ctx.feed(`${who(e.id)} hooked the wreck`); return; }
    if (e.e === 'loose') { A.effect(S.loose, t, p); burst(e.x, e.y, 1, ['#d8d2c8', '#ffd34d'], 12, 6); if (mine) { say('IT CAME OFF!', 'hook it again', '#ff8a70'); shake.hit(0.3); } else puff('Loose!', at, '#ffd34d', 1.3); ctx.feed(`${who(e.id)} lost the wreck`); return; }
    if (e.e === 'drop') { A.effect(e.by ? S.airlift : S.drop, t, p); if (e.by) ctx.feed('The wreck was airlifted'); else if (near) for (let i = 0; i < 14; i++) smoke([e.x + (Math.random() - 0.5) * 4, e.y + (Math.random() - 0.5) * 4, track.height(ahead.wreck.s)], '#ecd0ac', 0.9); return; }
    if (!near) return;
    if (e.e === 'line') { A.effect(S.line(e.by === myId), t, p); tugs = now(); if (e.by === myId) say('THEY’VE GOT A LINE ON YOU!', 'swing it, or outrun them', '#ffb45a', 1); }
    else if (e.e === 'snap') { A.effect(S.snap, t, p); puff('Snap!', at, '#c4ecfb'); if (mine) say('THE LINE SNAPPED', '', '#c4ecfb', 0.9); }
    else if (e.e === 'miss') { A.effect(S.miss, t, p); if (mine) puff(ahead.wreck.grip > 0.2 ? 'Too soon!' : 'Missed!', at, '#fff'); }
    else if (e.e === 'fire') { if (!mine) { A.effect(S.fire, t, p); flights.set(e.id, now()); } }
    else if (e.e === 'wham') { A.effect(S.wham, t, p); burst(e.x, e.y, 1, ['#ffd34d', '#fff6e0', COLORS[color(e.id)]], 22, 9); puff('WHAM!', at, '#ffd34d', 1.8); if (mine || e.by === myId) { ctx.feed(e.by === myId ? `You flattened ${who(e.id)}` : `${who(e.by!)} flattened you`); shake.hit(0.35); } }
    else if (e.e === 'bump') A.effect(S.bump, t, p);
    else if (e.e === 'post') { A.effect(S.post, t, p); if (mine) shake.hit(0.2); }
    else if (e.e === 'magnet') { A.effect(S.magnet, t, p); puff('Clang!', at, '#ff8a70', 1.3); if (mine) shake.hit(0.3); }
    else if (e.e === 'scrape') { if (!mine) A.effect(S.scrape, t, p); burst(e.x, e.y, 0.5, ['#ffd34d', '#fff6c8'], 6, 5); }
    else if (e.e === 'burn' || e.e === 'strip') { if (!mine) A.effect(S.burn, t, p); }
    else if (e.e === 'rescue' && mine) { A.effect(S.rescue, t, p); puff('Unstuck!', at, '#c4ecfb'); }
  }

  // ---- words around the screen ----
  function words(m: G.View) {
    const t = Math.ceil(m.left), mine = m.trucks.find(b => b.id === myId && b.on);
    ctx.clock(m.phase === 'race' ? `${m.last ? 'Last haul ' : ''}${mmss(t)}` : m.phase === 'grid' ? `First to ${plural(settings.laps, 'lap')}` : '');
    ctx.marks(new Map(m.players.filter(p => !isRobot(p.id)).map(p => [p.id, { out: !m.trucks.find(b => b.id === p.id)?.on, note: m.wreck.by === p.id && m.phase === 'race' ? 'hauling' : plural(p.laps, 'lap') }])));
    ctx.banner(m.phase === 'grid' && m.left <= 3 ? String(Math.max(1, t)) : '');
    intro.show(m.phase === 'grid' && m.left > 3 ? { track: m.track } : null);
    input.show(m.phase !== 'over');
    const turn = forDevice({ keys: point ? 'WASD points where to go' : 'W gas, S brake, A/D steer', pad: point ? 'Left stick points where to go' : 'Left stick steers, RT gas, LT brake', touch: 'Left thumb steers. Pull down to brake' });
    ctx.hint(m.phase === 'over' ? '' : ctx.spectating ? `Watching ${watching ? who(watching) : 'the wreck'}. Left and right change who you watch.` : !mine ? 'You are in as soon as you reconnect.'
      : m.phase === 'race' && m.wreck.by === myId ? `Keep hold of it for a lap. Swing it into anyone behind you. ${input.name('drift')} drifts.`
      : `${turn}. ${forDevice({ keys: 'Shift drifts, Space fires the hook. T changes steering.', pad: 'RB drifts, X fires the hook.', touch: 'Hold Drift in corners, tap Hook.' })}`);
    card.show(m.phase === 'over' ? m.players.map(p => ({ ...p, name: who(p.id) })) : null);
  }
  const intro = mount<{ track: number }>(ctx.stage, signal, ({ track }) => Intro({ cls: 'rd-intro', name: tracks[track].name, tip: tracks[track].tip }));
  const total = (p: G.PlayerView) => `${p.laps}${['', '¼', '½', '¾'][Math.min(3, Math.floor((p.tow / track.length) * 4 + 1e-6))]}`.replace(/^0(?=[¼½¾])/, '');
  const card = mount<(G.PlayerView & { name: string })[]>(ctx.stage, signal, rows => Card({ cls: 'rd-box', title: 'Final tow sheet', children: Scores({
    rows, id: p => p.id, color: p => p.color,
    columns: [{ name: true, cell: p => p.name }, { head: 'steals', cell: p => p.steals }, { head: 'whams', cell: p => p.whams }, { head: 'laps', cls: 'score', cell: total }],
  }) }));

  // ---- drawing ----
  function frame(_: number, dt: number) {
    const sized = stage.begin(), { w, h, dpr } = stage, n = now();
    if (!snap || !sized) return;
    ahead.off.fade(dt);
    const part = owed.frame(dt), on = snap.phase === 'race' ? part : 0, u = Math.max(0.42 * dpr, Math.min(w / 1200, h / 675));
    const place = <O extends { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; s: number; off: number }>(o: O, id: number, floats: boolean) => {
      const e = ahead.off.get(id), floor = track.floor(o), slope = track.slope(o.s), { tx, ty } = track.way(o.s);
      return { b: o, x: o.x + o.vx * on + e.x, y: o.y + o.vy * on + e.y, z: Math.max(floor, o.z + (floats ? o.vz * on : 0)) + e.z, a: o.a + e.a + ('w' in o ? -(o as unknown as P.Truck).w * on : 0), floor, tilt: floats ? 0.06 : slope * (Math.cos(o.a) * tx + Math.sin(o.a) * ty) };
    };
    const shown: Shown[] = ahead.trucks.filter(b => b.on).map(b => place(b, b.id, b.air)), W = place(ahead.wreck, WRECK, ahead.wreck.z > track.floor(ahead.wreck) + 0.3);
    const mine = shown.find(s => s.b.id === myId), focus = mine ?? shown.find(s => s.b.id === (watching || snap!.wreck.by)) ?? shown.find(s => s.b.id === snap!.wreck.by) ?? W, gapTo = Math.hypot(W.x - focus.x, W.y - focus.y);
    // Look ahead along the way it's going, a little toward a wreck that's close, and from further up when fast.
    const v = P.speed(focus.b), k = ease(3.2, dt), pull = mine && ahead.wreck.by !== myId && gapTo < 34 ? 0.16 * (1 - gapTo / 34) : 0;
    const lx = focus.b.vx * 0.42 + Math.cos(focus.a) * 2.5 + (W.x - focus.x) * pull, ly = focus.b.vy * 0.42 + Math.sin(focus.a) * 2.5 + (W.y - focus.y) * pull;
    if (!cam.set || Math.hypot(cam.x - cam.lx - focus.x, cam.y - cam.ly - focus.y) > 30) cam = { x: focus.x + lx, y: focus.y + ly, z: focus.z, lx, ly, zoom: 1, set: true };
    cam.lx += (lx - cam.lx) * k; cam.ly += (ly - cam.ly) * k; cam.x = focus.x + cam.lx; cam.y = focus.y + cam.ly;
    cam.z = glide(cam.z, track.height(focus.b.s), 4, dt); cam.zoom = glide(cam.zoom, 1.04 - Math.min(0.13, v * 0.0045), 1.5, dt);
    hear(shown, W, focus, dt);
    const jolt = shake.step(dt, 1.6), eye = V.look(w, h, cam.x + jolt.x, cam.y + jolt.y, cam.z, cam.zoom), s: V.Scene = { g, track, eye, now: n, t: ahead.t };
    V.paintGround(s);
    skids = skids.filter(k => n - k.at < SKIDS); V.paintSkids(s, skids, SKIDS);
    const hauler = shown.find(q => q.b.id === ahead.wreck.by), racing = snap.phase === 'race', can = mine && !ahead.wreck.by || ahead.wreck.by !== myId ? mine && P.reach(mine.b, ahead.wreck) : null;
    const free = !!mine && mine.b.cool <= 0 && mine.b.stun <= 0 && ahead.wreck.by !== myId;
    if (mine && racing && ahead.wreck.by !== myId && gapTo < 26) V.paintReach(s, mine, can === 'grip' ? '#c4ecfb' : can === 'yes' && free ? '#8ef06a' : mine.b.cool > 0 ? '#ff8a70' : '#fff3dc', can === 'yes' && free);
    if (mine) ring(s, mine, '#ffffff', 2.9);
    for (const q of shown) if (eye.sees(q.x, q.y, 6)) { V.shadow(s, q, q.floor + 0.02, 1.15, 2.3); wind(s, q); }
    if (eye.sees(W.x, W.y, 6)) { V.shadow(s, W, W.floor + 0.02, 1.2, 2.5); if (!ahead.wreck.by) ring(s, { ...W, z: W.floor }, track.def.wreck.color, 3.4 + Math.sin(n * 5) * 0.3); else if (ahead.wreck.grip > 0) ring(s, W, '#c4ecfb', 3.2); }
    const things = V.standing(s);
    for (const q of shown) if (eye.sees(q.x, q.y, 8)) things.push({ depth: eye.depth(q.x, q.y), draw: () => V.truck(s, { ...q, color: color(q.b.id), spin: q.b.stun > 0 ? q.b.stun * 7 : 0, turn: q.b.dx, brake: q.b.dy > 0, burn: q.b.burn > 0, ghost: q.b.ghost > 0 }) });
    if (eye.sees(W.x, W.y, 8)) things.push({ depth: eye.depth(W.x, W.y), draw: () => V.wreck(s, { ...W, hauled: !!ahead.wreck.by }, track.def.wreck.color) });
    if (hauler) things.push({ depth: Math.min(eye.depth(W.x, W.y), eye.depth(hauler.x, hauler.y)) - 0.1, draw: () => V.tether(s, hauler, W, Math.hypot(W.x - hauler.x, W.y - hauler.y) > P.ROPE + P.HITCH - 1) });
    things.sort((a, b) => b.depth - a.depth);
    for (const t of things) t.draw();
    for (const q of shown) {
      if (q.b.tug > 0) V.thrown(s, q, W, 1, COLORS[color(q.b.id)], true);
      else if (q.b.hook > 0) V.thrown(s, q, { ...aimed(q, W), a: 0 }, 1 - q.b.hook / P.FLIGHT, COLORS[color(q.b.id)], false);
    }
    effects(s, n, dt, u);
    const D = H.hud(g, w, h, u);
    for (const q of shown) {
      const p = eye.at(q.x, q.y, q.z + 2.9), c = horns.get(q.b.id);
      if (q.b.id !== myId && eye.sees(q.x, q.y, 0)) D.text(who(q.b.id), p.x, p.y, 15, COLORS[color(q.b.id)], 'center', BODY);
      if (c && n - c < 0.5) D.text('HOOONK', p.x, p.y - 16 * u, 18, '#ffd34d', 'center');
      if (q.b.tug > 0) { const f = 1 - q.b.tug / P.TUG, a = eye.at(W.x, W.y, W.z + 1); g.beginPath(); g.arc(a.x, a.y, a.k * 2.6, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); g.strokeStyle = INK; g.lineWidth = 12 * u; g.stroke(); g.strokeStyle = COLORS[color(q.b.id)]; g.lineWidth = 7 * u; g.stroke(); }
      // Who is out of view but not far off.
      if (racing && q.b.id !== myId && q.b.id !== ahead.wreck.by && Math.hypot(q.x - focus.x, q.y - focus.y) < 70) D.pointer('', eye.at(q.x, q.y, q.z), COLORS[color(q.b.id)], false);
    }
    if (racing && ahead.wreck.by !== myId) D.pointer(`${Math.round(gapTo)} m`, eye.at(W.x, W.y, W.z), track.def.wreck.color, true);
    if (mine && racing && free && can && can !== 'far') {
      const p = eye.at(W.x, W.y, W.z + 1), pr = p.k * 2.5;
      const spin = still() ? 0 : n * 1.5, c = can === 'yes' ? '#8ef06a' : can === 'grip' ? '#c4ecfb' : '#fff3dc';
      g.setLineDash([15 * u, 9 * u]); g.beginPath(); g.arc(p.x, p.y, pr, spin, spin + 6.283); g.strokeStyle = INK; g.lineWidth = 9 * u; g.stroke(); g.strokeStyle = c; g.lineWidth = 5 * u; g.stroke(); g.setLineDash([]);
      if (can === 'yes' && !mine.b.hook && !mine.b.tug) { const y = Math.max(150 * u, p.y - pr - 44 * u); D.text('HOOK IT!', p.x, y - 22 * u, 32, '#8ef06a', 'center'); D.key(input.name('hook'), 'fire the hook', p.x, y + 12 * u); }
      else if (can === 'grip') D.text(`Locked ${Math.ceil(ahead.wreck.grip)}`, p.x, p.y - pr - 16 * u, 22, '#c4ecfb', 'center');
    }
    overlay(D, w, h, u, n, shown, W, mine, gapTo);
  }
  /** Engines and everything else that goes on sounding. The server going quiet shuts them up. */
  function hear(shown: Shown[], W: { x: number; y: number }, focus: { b: { vx: number; vy: number }; x: number; y: number }, dt: number) {
    if (!sounds) { const bed = A.bed(signal); if (bed) sounds = rig(bed, signal); }
    if (!sounds) return;
    const phase = snap!.phase, racing = phase === 'race', by = ahead.wreck.by, w = ahead.wreck;
    const own = shown.find(q => q.b.id === myId) ?? shown.find(q => q === focus);
    const slip = (o: { vx: number; vy: number; a: number }) => Math.abs(o.vx * Math.sin(o.a) - o.vy * Math.cos(o.a));
    sounds.update(shown.map(({ b, x, y }) => {
      // Robots waiting on the grid blip the throttle, each in its own time.
      const blip = phase === 'grid' && isRobot(b.id) && Math.sin(now() * (2.1 + color(b.id) * 0.13) + color(b.id) * 1.9) > 0.55;
      const forward = b.vx * Math.cos(b.a) + b.vy * Math.sin(b.a);
      return {
        id: b.id, color: color(b.id), x, y, vx: b.vx, vy: b.vy, v: forward, side: slip(b),
        gas: phase !== 'over' && b.stun <= 0 && (b.dy < 0 || b.dy > 0 && forward < -0.5 || blip || b.burn > 0), brake: b.dy > 0, drift: b.drift !== 0, charge: b.gas, burn: b.burn > 0, air: b.air,
        rough: Math.abs(b.off) > track.half, tug: b.tug > 0 ? 1 - b.tug / P.TUG : 0, towing: by === b.id, pan: pan(x, y),
      };
    }), own?.b.id ?? WRECK, { x: focus.x, y: focus.y, vx: focus.b.vx, vy: focus.b.vy }, { x: W.x, y: W.y, v: P.speed(w), side: slip(w), hauled: !!by, air: w.z > track.floor(w) + 0.2, pan: pan(W.x, W.y) }, racing, now() - arrived < 1, dt);
  }
  const INK = V.INK;
  /** A miss flies straight ahead instead of at the wreck. */
  const aimed = (q: Shown, W: { x: number; y: number; z: number }) => (P.reach(q.b, ahead.wreck, 1.12) !== 'far' && P.reach(q.b, ahead.wreck, 1.12) !== 'aim' ? W : { x: q.x + Math.cos(q.a) * P.REACH, y: q.y + Math.sin(q.a) * P.REACH, z: q.z });
  function ring(s: V.Scene, o: { x: number; y: number; z: number }, c: string, r: number) { const p = s.eye.at(o.x, o.y, o.z + 0.03); g.beginPath(); g.ellipse(p.x, p.y, p.k * r, p.k * r * 0.8, 0, 0, 7); g.strokeStyle = c; g.globalAlpha = 0.65; g.lineWidth = p.k * 0.16; g.stroke(); g.globalAlpha = 1; }
  /** Streaks past whoever is in a draft. */
  function wind(s: V.Scene, q: Shown) {
    if (still() || !P.drafting(q.b, { t: 0, trucks: ahead.trucks, wreck: ahead.wreck })) return;
    const c = Math.cos(q.a), n = Math.sin(q.a), run = (s.now * 3 + color(q.b.id) * 0.37) % 1;
    for (const i of [-1, 1]) for (const k of [0, 0.5]) { const f = 2.4 - ((run + k) % 1) * 5.5, a = s.eye.at(q.x + c * f + i * 1.5 * n, q.y + n * f - i * 1.5 * c, q.z + 0.8), b = s.eye.at(q.x + c * (f - 1.5) + i * 1.5 * n, q.y + n * (f - 1.5) - i * 1.5 * c, q.z + 0.8); g.strokeStyle = '#ffffffa0'; g.lineWidth = a.k * 0.09; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
  }
  function effects(s: V.Scene, n: number, dt: number, u: number) {
    if (tugs && n - tugs > 1) tugs = 0;
    const w = ahead.wreck;
    if (!still() && Math.random() < dt * 9) smoke([w.x + Math.cos(w.a) * 1.6, w.y + Math.sin(w.a) * 1.6, w.z + 0.7], '#5b5058', 0.4);
    for (const b of ahead.trucks) if (b.on && b.burn > 0 && !still() && Math.random() < dt * 30) smoke([b.x - Math.cos(b.a) * 2.4, b.y - Math.sin(b.a) * 2.4, b.z], Math.random() < 0.5 ? '#ffb45a' : '#ffe98a', 0.35);
    for (const b of ahead.trucks) if (b.on && !b.air && Math.abs(b.off) > track.half && P.speed(b) > 6 && !still() && Math.random() < dt * 24) smoke([b.x - Math.cos(b.a) * 1.6, b.y - Math.sin(b.a) * 1.6, b.z], V.LOOKS[track.def.theme].rough, 0.5);
    bits.step(dt);
    for (const b of bits.bits) {
      if (b.gravity) b.z = Math.max(w.z - 3, b.z);
      const p = s.eye.at(b.x, b.y, b.z), l = Particles.look(b), r = p.k * l.r;
      g.globalAlpha = l.a; g.fillStyle = b.c; g.beginPath(); g.ellipse(p.x, p.y, r, r * 0.85, 0, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    // The same size however far off they are.
    puffs.draw(g, (x, y, z) => ({ ...s.eye.at(x, y, z), k: 26 * u }), n, { min: 0 });
  }
  function overlay(D: ReturnType<typeof H.hud>, w: number, h: number, u: number, n: number, shown: Shown[], W: { x: number; y: number }, mine: Shown | undefined, gapTo: number) {
    const v = snap!, small = w < 620 * u * 1.5, has = entry(v.wreck.by), rows = v.players.map(p => ({ name: who(p.id), color: p.color, laps: p.laps, tow: p.tow, mine: p.id === myId, has: p.id === v.wreck.by }));
    if (v.phase === 'over') return;
    const marks = shown.map(q => ({ x: q.x, y: q.y, c: COLORS[color(q.b.id)], big: q.b.id === myId })).sort((a, b) => +a.big - +b.big);
    const size = (small ? 78 : 128) * u;
    D.map(track, marks, W, track.def.wreck.color, 14 * u, 14 * u, size);
    D.prize(track, has ? { color: has.color, name: who(has.id), tow: has.tow } : null, v.phase === 'grid' ? 'Up for grabs' : 'Loose! Hook it', ahead.wreck.by ? ahead.wreck.grip : 0, w / 2, 14 * u, Math.min(400 * u, w - (size + 48 * u + 220 * u) - 24 * u > 220 * u ? 400 * u : w * 0.32));
    D.board(small ? rows.filter((r, i) => i < 3 || r.mine) : rows, settings.laps, w - 14 * u, 14 * u, track.length);
    const rank = v.players.findIndex(p => p.id === myId) + 1, touch = device() === 'touch';
    if (rank && v.players.length > 1 && !touch) D.place(rank);
    if (mine && !touch) D.gas(mine.b.gas, mine.b.burn / P.BURN, w - 24 * u, h - 52 * u);
    else if (mine && (mine.b.gas > 0 || mine.b.burn > 0)) { const p = { x: w / 2 + 85 * u, y: h - 40 * u }; D.gas(mine.b.gas, mine.b.burn / P.BURN, p.x, p.y); }
    if (v.phase !== 'race') return;
    if (flash.on(n)) { flash.draw(g, w / 2, h * 0.265, Math.min(46 * u, w / (flash.text.length * 0.62)), n); return; }
    if (!mine) return;
    const b = mine.b, towing = ahead.wreck.by === myId, back = track.length - track.wrap(ahead.wreck.s - b.s), wrong = Math.cos(b.a - track.angle(b.s)) < -0.4 && b.vx * Math.cos(b.a) + b.vy * Math.sin(b.a) > 4;
    const note = wrong && (towing || gapTo > 40) ? 'WRONG WAY!' : !towing && ahead.wreck.by && back < 70 && back > 6 ? 'It’s coming up behind you. Let it pass!' : !towing && !ahead.wreck.by && back < 24 && back > 4 ? 'It’s behind you. Back up!' : '';
    if (note) D.text(note, w / 2, h * 0.27, 26, '#ffd34d', 'center', DISPLAY);
    else if (!towing && b.cool > 1.3) D.text(`Rewinding the hook ${Math.ceil(b.cool)}`, w / 2, h - 40 * u, 20, '#ff8a70', 'center', BODY);
    if (towing && shown.some(q => q.b.tug > 0)) D.text('SWING IT!', w / 2, h * 0.27, 34, Math.floor(n * 6) % 2 ? '#ffb45a' : '#fff', 'center');
  }
  return { view, tick, frame };
}

export const repoDerby = G.GAME.client({ art, tutorial, open });
