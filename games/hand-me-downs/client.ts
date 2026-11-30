import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import * as T from './track.ts';
import { condColor, paintHud } from './hud.ts';
import { drawRide, portrait } from './models.ts';
import { predict, type Ran } from './predict.ts';
import { RIDES, stats } from './rides.ts';
import { INK, grow, makeEye, paintSky, paintWorld, type Eye, type Item, type Land } from './scene.ts';
import { tracks } from './tracks/index.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { fit } from '../../shared/client/draw.ts';
import { Flash, Floats, Particles, Shake, type Bit, type Project } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Owed, ease, glide } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { label, nameTags } from '../../kit/canvas/text.ts';
import { nth } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, axis, button, stick } from '../../kit/input/actions.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { clamp, round, turn } from '../../kit/math.ts';
import { ranked } from '../../kit/match/standings.ts';
import { isRobot } from '../../kit/robots.ts';
import { changed, el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, Card, Dot, Scores, h } from '../../kit/ui/parts.ts';

const BACK = 8.3, UP = 3.9; // behind the middle of something short; longer things are further off
const SPARK = ['#cfc6cf', '#7fd0ff', '#ffd34d', '#ff6ad0'];
/** A line rather than a dot. */
type Puff = { line: boolean };

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, settings } = ctx, board = el('div', 'hm-board'), stage = new Stage(board, 'The race');
  ctx.stage.append(board);
  let snap: G.View | null = null, land: Land | null = null, trackAt = -1, arrived = 0, beeped = 9;
  let cam = { x: 0, y: 0, z: 0, yaw: 0, set: false }, watching = 0, doneAt = 0, hum = 0, saidWrong = -9, flashed = new Map<number, number>();
  const ahead = predict(myId, () => land!.t), owed = new Owed(), shake = new Shake(), headline = new Flash(), honks = new Map<number, number>();
  const puffs = new Particles<Puff>({ max: 320 }), shouts = new Floats({ secs: 0.9, rise: 1.8, size: 0.6 });

  const racer = (id: number) => snap?.racers.find(r => r.id === id);
  const who = (id: number) => (id === myId ? 'You' : racer(id)?.name ?? 'Someone');
  const color = (id: number) => COLORS[racer(id)?.color ?? 0];
  const clock = () => (snap ? snap.clock + performance.now() / 1000 - arrived : 0);
  const shout = (text: string, c = '#ffd34d') => headline.say(text, '', c, 2.4);

  function view(m: G.View, own: G.Own) {
    const was = snap;
    if (trackAt !== m.track) { trackAt = m.track; land = grow(new T.Track(tracks[m.track])); cam.set = false; }
    snap = m; arrived = performance.now() / 1000;
    if (was?.phase !== m.phase || was.lap !== m.lap) {
      beeped = 9; puffs.clear(); shouts.clear(); flashed.clear(); doneAt = 0; watching = 0;
      if (m.phase === 'grid') { cam.set = false; ahead.off.clear(); }
      if (m.phase === 'race' && was) { A.effect(S.go, m.clock); shout(m.lap === m.laps ? 'LAST LAP!' : 'LAST PLACE PICKS FIRST!'); }
    }
    ahead.snap(m.cars, m.t, own.ack, m.phase === 'race');
    if (m.phase === 'grid' && Math.ceil(m.left) < beeped && m.left <= 3) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    for (const e of m.events) event(e);
    page(m);
  }

  // ---- driving ----
  const touch = (label: string, cls: string, text?: string) => ({ label, text, cls: `hm-touch ${cls}` });
  const input = actions(ctx, {
    way: stick({ touch: touch('Steer', 'steer') }),
    drift: button({ keys: ['Space'], pad: ['RB', 'X', 'LB'], touch: touch('Drift', 'drift', 'DRIFT') }),
    gas: axis({ less: { keys: ['KeyS', 'ArrowDown'], pad: ['LT', 'B'], touch: touch('Brake', 'brake', 'BRAKE') }, more: { keys: ['KeyW', 'ArrowUp'], pad: ['RT', 'A'] } }),
    honk: button({ keys: ['KeyH'], pad: ['Y'], touch: touch('Honk', 'honk', 'HONK'), run: () => ctx.send({ a: 'honk' }) }),
    take: button({ keys: ['Space', 'Enter'], pad: ['A'] }),
  });
  function tick() {
    const { way, drift, gas, take } = input.read();
    owed.tick();
    if (!snap || !land) return;
    if (snap.phase === 'race' || snap.phase === 'grid') {
      // Sticks needn't be pushed quite all the way, and thumbs less far still. A thumb is always on the gas.
      const reach = way.from === 'touch' ? 1.4 : way.from === 'pad' ? 1.1 : 1, k = { x: clamp(round(way.x * reach, 10), -1, 1), y: gas || +(device() === 'touch'), d: drift.on };
      const sent = ahead.send(k, !ctx.spectating);
      ctx.send({ a: 'run', ...sent });
      if (snap.phase === 'race') for (const h of ahead.run(sent)) if (h.id === myId && OWN.has(h.e)) feel(h);
      if (way.hit && way.dx && (doneAt || !ahead.find(myId))) {
        const rest = ahead.bodies.filter(q => q.life === 'run'), i = rest.findIndex(q => q.id === watching);
        if (rest.length) watching = rest[(i + way.dx + rest.length) % rest.length].id;
      }
    } else if (myTurn()) {
      if (way.hit) browse(way.dx, way.dy);
      if (take.hit) pick();
    }
    engine();
  }
  /** The engine is a run of short notes, each carrying on from the last. */
  function engine() {
    const c = ahead.find(myId), now = performance.now() / 1000;
    if (!c || !snap || (snap.phase !== 'race' && snap.phase !== 'grid') || c.life !== 'run' || now < hum) return;
    hum = now + 0.09;
    A.effect(S.engine(c.ride, snap.phase === 'race' ? P.speed(c) / RIDES[c.ride].top : 0.12, c.boost > 0, c.drift !== 0 && c.z <= 0, c.cond), clock());
  }

  // ---- what happens ----
  const OWN = new Set<P.Bump>(['pad', 'ramp', 'boost', 'drift', 'slick', 'land']);
  const side = (x: number, y: number) => clamp(((x - cam.x) * Math.cos(cam.yaw) - (y - cam.y) * Math.sin(cam.yaw)) / 12, -1, 1);
  const spray = (x: number, y: number, z: number, n: number, colors: string[], v: number, r = 0.2, life = 0.7) => puffs.burst({ x, y, z }, n, colors, { speed: v * 0.8, up: v, r: r * 1.1, life, gravity: 9 });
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
    const mine = e.id === myId || e.by === myId, z = land ? land.t.height(e.x, e.y) : 0, near = mine || Math.hypot(e.x - cam.x, e.y - cam.y) < 45, x = side(e.x, e.y);
    const say = (text: string, color: string) => shouts.add(text, e.x, e.y, { z: z + 2, color });
    if (e.e === 'finish') {
      const place = snap!.racers.length - snap!.turns.indexOf(e.id);
      ctx.feed(`${who(e.id)} finished ${nth(place)}`);
      if (e.id === myId) { doneAt = now; shout(place === snap!.racers.length && place > 1 ? 'LAST. FIRST PICK!' : `${nth(place)} PLACE!`); A.effect(S.finish(place === 1), t); }
      spray(e.x, e.y, z + 1.5, 26, [color(e.id), '#fff6e0', '#ffd34d'], 7, 0.18, 1.1);
      return;
    }
    if (!near) return;
    if (OWN.has(e.e)) { if (e.id !== myId) sound(e, false); }
    else if (e.e === 'bump') { A.effect(S.crunch(e.n), t, x); spray(e.x, e.y, z + 0.8, Math.min(14, 3 + e.n), ['#ffd34d', '#fff6e0', '#8a98a5'], 4); if (e.n > 8) say('CRUNCH!', '#ffb0a0'); if (mine) shake.hit(Math.min(0.5, e.n * 0.03)); }
    else if (e.e === 'wall' || e.e === 'block' || e.e === 'mover') { A.effect(S.crunch(e.n), t, x); spray(e.x, e.y, z + 0.8, Math.min(14, 3 + e.n * 0.7), ['#fff3dc', color(e.id), '#8a98a5'], 5); if (e.e !== 'wall' || e.n > 12) say(e.e === 'mover' ? 'BONK!' : 'CRASH!', '#ffb0a0'); if (e.id === myId) shake.hit(Math.min(0.5, e.n * 0.03)); }
    else if (e.e === 'mend') { A.effect(S.mend, t, x); if (e.id === myId) say('Repairing', '#8ef06a'); }
    else if (e.e === 'wreck') { A.effect(S.wreck, t, x); spray(e.x, e.y, z + 1, 30, ['#ffd34d', '#ff8a3a', '#5b4a55', color(e.id)], 8, 0.3, 1.2); say('WRECKED!', '#ff6a4d'); if (e.id === myId) shout('YOU WRECKED IT!', '#ff8a70'); }
    else if (e.e === 'rescue' && e.id === myId) { cam.set = false; A.effect(S.rescue, t); shout('BACK ON THE ROAD', '#c4ecfb'); }
  }

  // ---- words and the garage ----
  const myTurn = () => snap?.phase === 'pick' && snap.turns[0] === myId;
  const DRIVE = {
    keys: 'W gas, A/D steer, S brake. Hold Space to drift, let go to boost. H honks.',
    pad: 'RT gas, LT brake, hold RB or X to drift, Y honks.',
    touch: 'Drag on the left to steer. You’re always on the gas. Hold Drift through corners, let go to boost.',
  }, CHOOSE = { keys: 'Arrows choose, Space takes it. Or just click one.', pad: 'Choose with the stick, A takes it.', touch: 'Tap a ride, then tap it again to take it.' };
  function hint(m: G.View) {
    if (ctx.spectating) return m.phase === 'race' && watching ? `Watching ${who(watching)}. Left and right change who you watch.` : '';
    if (!racer(myId)) return 'You’re in from the next lap.';
    if (m.phase === 'pick') return myTurn() ? forDevice(CHOOSE) : m.turns[0] ? `${who(m.turns[0])} is choosing` : '';
    if (m.phase === 'race' && doneAt) return 'You’re over the line. Left and right change who you watch.';
    return m.phase === 'race' || m.phase === 'grid' ? forDevice(DRIVE) : '';
  }
  function page(m: G.View) {
    const t = Math.ceil(m.left), over = m.phase === 'over';
    ctx.clock(over ? '' : m.phase === 'race' && m.rush ? `Hurry! ${t}` : `Lap ${m.lap} of ${m.laps}`);
    ctx.marks(new Map(m.racers.filter(r => !isRobot(r.id)).map(r => [r.id, { note: `${r.score} pts` }])));
    ctx.banner(m.phase === 'grid' && m.left <= 3 ? String(Math.max(1, t)) : m.phase === 'race' && m.t < 0.8 ? 'GO!' : '');
    ctx.hint(hint(m));
    input.show(m.phase === 'race' || m.phase === 'grid');
    card.show(over || m.phase === 'card' ? { over, lap: m.lap, laps: m.laps, racers: over ? m.racers : ranked(m.racers, r => -(r.place || 99)), garage: m.garage, turns: m.turns } : null);
    garage.show(m.phase === 'pick' ? { lap: m.lap, racers: m.racers.map(({ id, color, name }) => ({ id, color, name })), garage: m.garage, turns: m.turns, look: m.look, left: t } : null);
    if (m.phase === 'pick' && m.left <= 3 && myTurn() && t < beeped) { beeped = t; A.effect(S.tick, m.clock); }
    if (!myTurn()) beeped = m.phase === 'pick' ? 9 : beeped;
  }
  type Results = Pick<G.View, 'lap' | 'laps' | 'racers' | 'garage' | 'turns'> & { over: boolean };
  const card = mount<Results>(ctx.stage, signal, ({ over, lap, laps, racers, garage, turns }) => {
    const mine = turns.indexOf(myId) + 1, first = `${racer(turns[0])?.name ?? 'Nobody'} picks first.`;
    return Card({ cls: 'hm-box', title: over ? 'Final standings' : lap === laps - 1 ? 'One lap to go' : `Lap ${lap}`, children: [
      Scores({ rows: racers, id: r => r.id, me: r => r.id === myId, color: r => r.color, columns: [
        { cls: 'place', cell: r => nth(over ? racers.findIndex(q => q.score === r.score) + 1 : r.place) },
        { name: true, cell: r => r.name + (r.id === myId ? ' (you)' : '') },
        { cell: r => (r.time ? `${r.time.toFixed(1)}s` : r.place ? 'not in' : '') },
        { cls: 'ride', cell: r => (garage[r.slot] ? RIDES[garage[r.slot].ride].name.replace('The ', '') : '') },
        { cls: r => (garage[r.slot]?.cond < r.from - 25 ? 'cond bad' : 'cond'), cell: r => (garage[r.slot] && r.place ? `${Math.round(r.from)}% → ${garage[r.slot].cond}%` : '') },
        { cls: 'gain', cell: r => (r.place ? `+${r.gain}` : '') },
        { cls: 'score', cell: r => r.score },
      ] }),
      !over && racers.length > 1 && h('p', null, mine === 1 ? 'You pick first from the garage.' : mine && mine === turns.length ? 'You get whatever is left.' : mine ? `${first} You pick ${nth(mine)}.` : first),
    ] });
  });
  type Garage = Pick<G.View, 'lap' | 'garage' | 'turns' | 'look' | 'left'> & { racers: Pick<G.RacerView, 'id' | 'color' | 'name'>[] };
  const bar = (v: number, background?: string) => h('u', null, h('i', { style: { width: `${v}%`, background } }));
  const garage = mount<Garage>(ctx.stage, signal, ({ lap, racers, garage: rides, turns, look, left }) => {
    const [at = 0] = turns, last = turns.length === 1, mine = at === myId, dot = (id: number) => racers.find(r => r.id === id)?.color ?? 0;
    const title = !at ? 'Everyone to their rides!' : mine ? (last ? 'This is what’s left for you' : 'Your pick!') : `${who(at)} ${last ? 'gets what’s left' : 'is choosing'}`;
    const n = rides.length;
    return [
      h('div', { class: mine ? 'hm-head mine' : 'hm-head' }, title + (at && !last ? ` ${left}` : '')),
      h('div', { class: 'hm-queue' }, turns.map(id => h('span', { key: id, class: id === myId ? 'me' : undefined }, Dot({ color: dot(id) }), who(id)))),
      h('div', { class: 'hm-rides', style: { '--n': n > 6 ? 4 : n > 4 ? 3 : Math.max(2, n) } }, rides.map(({ ride, cond, by }, i) => {
        const r = RIDES[ride], hot = !!at && look === i && !by;
        return h(Button, { keep: true,
          key: `${lap}:${ride}`, cls: ['hm-ride', by && 'taken', hot && 'hot'].filter(Boolean).join(' '), color: dot(by || at), disabled: !!by || !mine,
          act: () => { if (device() === 'touch' && snap!.look !== i) lookAt(i); else pick(i); }, over: () => { if (myTurn()) lookAt(i); },
        }, h('canvas', null), h('strong', null, r.name), h('small', null, r.quirk),
        h('span', { class: 'stats' }, stats(r).map(([name, v]) => h('span', null, name, bar(v * 100)))),
        h('span', { class: 'state' }, 'Condition', bar(cond, condColor(cond)), h('b', null, `${cond}%`)),
        h('span', { class: 'tag' }, by ? who(by) : hot ? (mine ? 'Take it' : `${who(at)}?`) : ''));
      })),
    ];
  }, { cls: 'hm-garage' });
  garage.root.hidden = true;
  const shelf = () => [...garage.root.querySelectorAll<HTMLElement>('.hm-ride')];
  function lookAt(i: number) { if (snap && !snap.garage[i]?.by && snap.look !== i) { snap.look = i; A.click(); ctx.send({ a: 'look', lap: snap.lap, slot: i }); } }
  function pick(i = snap!.look) { if (myTurn()) ctx.send({ a: 'pick', lap: snap!.lap, slot: i }); }
  /** To the nearest ride still going that way on the screen. */
  function browse(dx: number, dy: number) {
    const m = snap!, rides = shelf(), box = (i: number) => { const r = rides[i].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    if (!rides[m.look]) return;
    const from = box(m.look), free = m.garage.map((_, i) => i).filter(i => !m.garage[i].by && i !== m.look), d = (i: number) => { const p = box(i), x = p.x - from.x, y = p.y - from.y, [f, s] = dx ? [x * dx, Math.abs(y)] : [y * dy, Math.abs(x)]; return f > 4 ? f + s * 2 : Infinity; };
    const best = free.sort((a, b) => d(a) - d(b))[0];
    if (best !== undefined && d(best) < Infinity) lookAt(best);
    else if (dx && free.length) { const all = [...free].sort((a, b) => a - b); lookAt(dx > 0 ? all.find(i => i > m.look) ?? all[0] : all.findLast(i => i < m.look) ?? all.at(-1)!); }
  }
  function drawGarage(now: number) {
    const m = snap!, at = racer(m.turns[0])?.color ?? 0;
    shelf().forEach((b, i) => {
      const cv = b.querySelector('canvas')!, { ride, cond, by } = m.garage[i], hot = m.look === i && !by && m.turns.length > 0, c = by ? racer(by)?.color ?? 0 : hot ? at : 6, spin = hot && !still();
      if (!changed(cv, `${ride},${by},${cond},${c},${cv.clientWidth},${cv.clientHeight}`) && !spin) return;
      const g = cv.getContext('2d')!, { w, h } = fit(g);
      if (w && h) portrait(g, 0, 0, w, h, ride, cond, c, spin ? 0.62 + now * 1.4 : Math.PI + 0.62, makeEye, !!by, now);
    });
  }

  // ---- drawing ----
  type Shown = { c: Ran; x: number; y: number; z: number; h: number };
  function frame(now: number, dt: number) {
    const sized = stage.begin(), { g, w, h, dpr } = stage;
    if (!snap || !land || !sized) return;
    ahead.off.fade(dt);
    const t = land.t, part = owed.frame(dt), on = snap.phase === 'race' ? part : 0;
    const shown: Shown[] = ahead.bodies.map(c => { const o = ahead.off.get(c.id), x = c.x + c.vx * on + o.x, y = c.y + c.vy * on + o.y; return { c, x, y, z: t.height(x, y) + Math.max(0, c.z + o.z), h: c.h + o.h }; });
    let focus = shown.find(s => s.c.id === myId);
    if (snap.phase === 'race' && (!focus || (doneAt && now - doneAt > 2.2 && ahead.bodies.some(c => c.life === 'run')))) {
      const run = ranked(shown.filter(s => s.c.life === 'run'), s => s.c.prog);
      if (!run.some(s => s.c.id === watching)) watching = run[0]?.c.id ?? 0;
      const f = shown.find(s => s.c.id === watching);
      if (f && f !== focus) focus = f;
    }
    focus ??= shown[0];
    if (focus) follow(focus, dt);
    const boost = focus && focus.c.boost > 0 && !still() ? 1 : 0;
    fov = glide(fov, 1 - boost * 0.1, 7, dt);
    // A tall, narrow screen sees as much road as a wide one sees of the sides.
    const F = Math.min(h * 1.21, w * 1.15) * fov, jolt = shake.step(dt);
    const mid = h * (w < h ? 0.4 : 0.36) + tilt * F;
    const e = makeEye(g, w, h, cam.x + jolt.x, cam.y, cam.z + jolt.z, cam.yaw, F, mid), shot = { e, land, now, time: ahead.t, still: still() };
    paintSky(shot);
    const items: Item[] = [], front = focus ? e.at(focus.x, focus.y, 0).d : 0;
    for (const s of shown) {
      const d = (s.x - e.x) * e.sin + (s.y - e.y) * e.cos;
      // Whoever is between the camera and us would fill the screen.
      if (s.c.id !== focus?.c.id && d < front - 2.5) continue;
      if (d < 1.2 || d > 230 || Math.abs((s.x - e.x) * e.cos - (s.y - e.y) * e.sin) > d * (w / F) * 0.6 + 8) continue;
      items.push({ x: s.x, y: s.y, h: s.h, w: RIDES[s.c.ride].w / 2, l: RIDES[s.c.ride].l / 2, draw: () => car(e, s, now, s.c.id !== focus?.c.id && d < front - 0.6) });
      trail(s, dt);
    }
    paintPuffs(e, items, dt);
    paintWorld(shot, items);
    names(e, shown.filter(s => s.c.id !== focus?.c.id), now);
    const own = focus && honks.get(focus.c.id);
    if (own && now - own < 0.8 && focus) { const p = e.at(focus.x, focus.y, focus.z + 2.6); label(g, 'HONK!', p.x, p.y, 30 * dpr, { color: '#ffd34d' }); }
    const at: Project = (x, y, z) => { const p = e.at(x, y, z); return p.d > 2 ? p : null; };
    shouts.draw(g, at, now, { min: 16 * dpr, max: 70 });
    if (focus && snap.phase === 'race') { behind(e, shown, focus); if (focus.c.boost > 0 && !still()) rush(now); }
    if (snap.phase !== 'pick' && snap.phase !== 'card' && snap.phase !== 'over') {
      const me = focus && focus.c.id === myId ? focus.c : null;
      if (me && me.life === 'run' && snap.phase === 'race' && P.speed(me) > 3) { const at = t.locate(me.x, me.y, me.s); if (Math.cos(at.h - Math.atan2(me.vx, me.vy)) < -0.4) { if (saidWrong < 0) saidWrong = now; if (now - saidWrong > 0.7) shout('WRONG WAY!', '#ff8a70'); } else saidWrong = -9; }
      paintHud(g, w, h, { m: snap, t, cars: shown, focus: focus?.c ?? null, mine: focus?.c.id === myId, myId, settings, headline, dpr, now, touch: device() === 'touch' });
    }
    if (snap.phase === 'pick') drawGarage(now);
  }
  let fov = 1, tilt = 0;
  function follow(s: Shown, dt: number) {
    const t = land!.t, v = P.speed(s.c), going = v > 4 ? Math.atan2(s.c.vx, s.c.vy) : s.h, back = Math.abs(turn(going - s.h)) > 1.9 ? s.h : s.h + turn(going - s.h) * 0.55;
    const road = t.locate(s.x, s.y, s.c.s), want = s.c.life === 'in' ? road.h : s.c.stun > 0 ? cam.yaw : back, far = Math.hypot(s.x - cam.x, s.y - cam.y) > 40;
    if (!cam.set || far) cam = { x: 0, y: 0, z: s.z + UP, yaw: want, set: true };
    cam.yaw += turn(want - cam.yaw) * ease(8.5, dt);
    const sx = Math.sin(cam.yaw), sy = Math.cos(cam.yaw), ground = s.z - Math.max(0, s.c.z) * 0.55, slope = (t.height(s.x + sx * 14, s.y + sy * 14) - t.height(s.x - sx * 4, s.y - sy * 4)) / 18;
    const off = BACK + Math.max(0, RIDES[s.c.ride].l - 3) * 0.5; cam.x = s.x - sx * off; cam.y = s.y - sy * off;
    const wantZ = Math.max(ground + UP, t.height(cam.x, cam.y) + 1.9);
    cam.z = far ? wantZ : glide(cam.z, wantZ, 14, dt);
    tilt = glide(tilt, clamp(slope * 0.55, -0.12, 0.12), 4, dt);
  }
  function car(e: Eye, s: Shown, now: number, faint: boolean) {
    const { g } = stage, t = land!.t, x = Math.sin(s.h), y = Math.cos(s.h), c = s.c;
    const pitch = c.z > 0.1 ? clamp(c.vz * 0.03, -0.2, 0.25) : (t.height(s.x + x, s.y + y) - t.height(s.x - x, s.y - y)) / 2, roll = (t.height(s.x + y, s.y - x) - t.height(s.x - y, s.y + x)) / 2 + (RIDES[c.ride].turn < 1 ? 0.07 : 0.04) * c.steer * Math.min(1, P.speed(c) / 20);
    const bob = still() ? 0 : Math.sin(now * 31 + c.id) * 0.012 * Math.min(1, P.speed(c) / 8);
    drawRide(e, t, { ride: c.ride, cond: c.cond, color: racer(c.id)?.color ?? 0, x: s.x, y: s.y, z: s.z + bob, h: s.h, pitch, roll, steer: c.steer, now, drift: c.drift, stun: c.stun, driver: true, ghost: c.life === 'in' || faint });
    if (c.boost > 0) for (const i of [-1, 1]) { const b = RIDES[c.ride], px = s.x - x * (b.l / 2 + 0.2) + y * i * b.w * 0.28, py = s.y - y * (b.l / 2 + 0.2) - x * i * b.w * 0.28, p = e.at(px, py, s.z + 0.5); if (p.d > 1.5) for (const [r, col] of [[0.34, '#f08a24'], [0.19, '#fff3b0']] as const) { g.fillStyle = col; g.beginPath(); g.ellipse(p.x, p.y, p.k * r * (0.8 + Math.random() * 0.4), p.k * r, 0, 0, 7); g.fill(); } }
  }
  /** Dust, sparks, smoke and suds left behind. */
  function trail(s: Shown, dt: number) {
    if (still() || !snap || snap.phase !== 'race') return;
    const c = s.c, r = RIDES[c.ride], x = Math.sin(s.h), y = Math.cos(s.h), often = (n: number) => Math.random() < n * dt, v = P.speed(c), tail = (i: number) => ({ x: s.x - x * r.l * 0.45 + y * i * r.w * 0.42, y: s.y - y * r.l * 0.45 - x * i * r.w * 0.42 });
    const put = (i: number, o: Partial<Bit<Puff>>) => puffs.add({ ...tail(i), z: s.z + 0.15, vx: c.vx * 0.25, vy: c.vy * 0.25, vz: 1, life: 0.5, r: 0.2, grow: 0.6, c: '#ffffff88', gravity: o.grow === 0 && !o.more ? 9 : 0, ...o });
    if (c.drift && c.z <= 0) for (const i of [-1, 1]) { if (often(28)) put(i, { c: '#e9e2e599' }); if (often(26)) put(i, { c: SPARK[P.tier(c.charge)], vx: c.vx * 0.5 + (Math.random() - 0.5) * 5, vy: c.vy * 0.5 + (Math.random() - 0.5) * 5, vz: 2 + Math.random() * 3, r: 0.1, grow: 0, life: 0.4 }); }
    else if (v > 8 && c.z <= 0) { const at = land!.t.locate(s.x, s.y, c.s); if (Math.abs(at.x) > at.half + 0.4 && often(22)) put(Math.random() < 0.5 ? -1 : 1, { c: land!.t.def.theme === 'pass' ? '#ffffffcc' : '#c9b58a99' }); }
    if (c.slick > 0 && often(26)) put(Math.random() - 0.5, { c: '#c4ecfbcc', vz: 3, r: 0.12, grow: 0 });
    if (c.cond < 45 && often(6 + (45 - c.cond) * 0.4)) put((Math.random() - 0.5) * 0.8, { z: s.z + 1, vz: 2, c: c.cond < 15 ? '#2b2430aa' : '#6a606699', r: 0.25, grow: 0.9, life: 0.9 });
    if (c.ride === 5 && often(9)) put((Math.random() - 0.5) * 2, { z: s.z + 1.2, c: '#ffffffaa', r: 0.14, grow: 0.05, vz: 1.5, life: 1 });
    if (c.draft > 0.45 && v > 14 && often(16)) put((Math.random() < 0.5 ? -1 : 1) * 1.6, { x: s.x + x * 2 + y * (Math.random() < 0.5 ? -1 : 1) * r.w * 0.7, y: s.y + y * 2 - x * (Math.random() < 0.5 ? -1 : 1) * r.w * 0.7, z: s.z + 0.4 + Math.random(), vx: 0, vy: 0, vz: 0, c: '#ffffffbb', r: 0.05, grow: 0, life: 0.35, more: { line: true } });
    if (c.mend > 0 && often(16)) put((Math.random() - 0.5) * 2, { z: s.z + 1, c: '#8ef06a', r: 0.13, grow: 0, vz: 3, life: 0.6 });
  }
  function paintPuffs(e: Eye, items: Item[], dt: number) {
    const { g } = stage;
    puffs.step(dt);
    for (const p of puffs.bits) {
      const s = e.at(p.x, p.y, p.z), { r, a } = Particles.look(p);
      if (s.d < 1.5 || s.d > 120) continue;
      items.push({ x: p.x, y: p.y, draw: () => { g.globalAlpha = a; g.fillStyle = p.c; if (p.more?.line) { const q = e.at(p.x + e.sin * 1.6, p.y + e.cos * 1.6, p.z); g.strokeStyle = p.c; g.lineWidth = Math.max(1, s.k * 0.05); g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(q.x, q.y); g.stroke(); } else { g.beginPath(); g.arc(s.x, s.y, Math.max(0.5, s.k * r), 0, 7); g.fill(); } g.globalAlpha = 1; } });
    }
  }
  /** Names, nearest first, so one never covers another. */
  function names(e: Eye, others: Shown[], now: number) {
    const { g, dpr } = stage, near = others.map(s => ({ s, p: e.at(s.x, s.y, s.z + (s.c.ride === 6 ? 4.2 : s.c.ride === 4 ? 2.7 : 2.4)) })).filter(({ p }) => p.d >= 7 && p.d <= 70).sort((a, b) => a.p.d - b.p.d);
    nameTags(g, near.map(({ s, p }) => ({ text: racer(s.c.id)?.name ?? '', x: p.x, y: p.y, px: clamp(p.k * 0.42, 11 * dpr, 18 * dpr) })));
    for (const { s, p } of near) if (now - (honks.get(s.c.id) ?? -9) < 0.8) label(g, 'HONK!', p.x, p.y - 20 * dpr, 20 * dpr, { color: '#ffd34d' });
  }
  /** Who is coming up behind, out of sight. */
  function behind(e: Eye, shown: Shown[], me: Shown) {
    const { g, dpr } = stage;
    for (const s of shown) {
      const gap = land!.t.gap(me.c.s, s.c.s);
      if (s === me || s.c.life !== 'run' || gap < 3 || gap > 22) continue;
      const a = land!.t.locate(s.x, s.y, s.c.s).x - land!.t.locate(me.x, me.y, me.c.s).x, x = clamp(e.w / 2 + a * e.w * 0.06, 30 * dpr, e.w - 30 * dpr), r = (14 - gap * 0.35) * dpr;
      g.fillStyle = color(s.c.id); g.strokeStyle = INK; g.lineWidth = 3 * dpr; g.beginPath(); g.moveTo(x, e.h - r * 2.4); g.lineTo(x + r, e.h - r * 0.6); g.lineTo(x - r, e.h - r * 0.6); g.closePath(); g.stroke(); g.fill();
    }
  }
  function rush(now: number) {
    const { g, w, h } = stage;
    g.strokeStyle = '#ffffff55'; g.lineWidth = Math.max(2, h * 0.004);
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283 + i * 0.7, u = (now * 2.6 + i * 0.37) % 1, r0 = 0.42 + u * 0.4; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * w * r0, h * 0.45 + Math.sin(a) * h * r0); g.lineTo(w / 2 + Math.cos(a) * w * (r0 + 0.09), h * 0.45 + Math.sin(a) * h * (r0 + 0.09)); g.stroke(); }
  }
  return { view, tick, frame };
}

export const handMeDowns = G.GAME.client({ art, tutorial, open });
