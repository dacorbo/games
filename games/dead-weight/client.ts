import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { levels } from './levels/index.ts';
import { HIVIS, INK, PAPER, paintBelts, paintCourse, paintLoad, paintMover, paintPart, paintRope } from './board.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { pen } from '../../shared/client/draw.ts';
import { Floats, Particles, Shake } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Owed } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { BODY, labelAt } from '../../kit/canvas/text.ts';
import { fitWorld } from '../../kit/canvas/view.ts';
import { mmss, plural } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { forDevice } from '../../kit/input/device.ts';
import { angle } from '../../kit/math.ts';
import { Predictor } from '../../kit/net/predictor.ts';
import { Smooth } from '../../kit/net/smooth.ts';
import { el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Card, Dot, Intro, Meter, h } from '../../kit/ui/parts.ts';

const BAD: Record<Exclude<G.Outcome, 'delivered'>, string> = { ruined: 'Ruined!', late: 'Too late!' };
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const PULL = { keys: 'Pull with WASD or arrows. Stand still to brake. Space lets go.', pad: 'Pull with the left stick. Stand still to brake. A lets go.', touch: 'Drag to pull. Lift your thumb to brake. Rope lets go.' };
const WALK = { keys: 'Walk with WASD or arrows. Space grabs a rope next to the load.', pad: 'Walk with the left stick. A grabs a rope next to the load.', touch: 'Drag on the left to walk. Tap Rope next to the load to tie on.' };
/** Anything bigger than this jumps instead of gliding. */
const JUMP = 2.5, LOAD = 0;

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal } = ctx;
  const site = el('div', 'dw-site'), stage = new Stage(site, 'Moving job'), { g } = stage;
  ctx.stage.append(site);
  const bar = mount<{ name: string; hp: number }>(site, signal, ({ name, hp }) => [
    h('b', null, name), Meter({ label: 'Condition', value: hp / 100, text: `${hp}%`, color: hp > 60 ? '#8ed04b' : hp > 30 ? '#f2c230' : '#ff5a43' }),
  ], { cls: 'dw-hp' });
  bar.root.hidden = true;
  const intro = mount<{ over: string; name: string; tip: string }>(ctx.stage, signal, i => Intro({ cls: 'dw-intro', ...i }));
  const card = mount<Report>(ctx.stage, signal, report);
  const input = actions(ctx, {
    way: stick({ touch: { label: 'Walk and pull' } }),
    grab: button({ keys: ['Space'], pad: ['A', 'RB', 'RT'], touch: { label: 'Tie on or let go', text: 'Rope' } }),
  });
  const { disc, ring } = pen(g);
  let snap: G.View | null = null, course = P.compile(levels[0]);
  // What is on screen: the server's last word, run forward by this player's inputs it hasn't seen yet.
  let sim: P.World | null = null, jobKey = '', lastTick = 0, lastCreak = 0, presses = 0, applied = 0;
  const keys = new Predictor<Omit<G.Input, 'seq'>>(60), owed = new Owed(TICK);
  const off = new Smooth({ axes: ['x', 'y', 'a'], far: o => Math.hypot(o.x, o.y) > JUMP || Math.abs(o.a) > 2, rate: 11 }), offs = new Smooth({ axes: ['x', 'y'], jump: JUMP, rate: 11 });
  const faces = new Map<number, number>(), steps = new Map<number, number>();
  const bits = new Particles({ calm: 4 }), words = new Floats({ secs: 1.1, rise: 0.9, size: 0.7 }), shake = new Shake();

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? 'Someone';
  const me = () => sim?.movers.find(m => m.id === myId);

  function act(w: P.World, i: Omit<G.Input, 'seq'>) {
    const m = w.movers.find(q => q.id === myId);
    if (m && !m.away) {
      m.dx = i.dx; m.dy = i.dy;
      if (i.g !== applied) P.grab(course, w, m);
    }
    applied = i.g;
    P.step(course, w, TICK);
  }
  function view(m: G.View, own: G.Own) {
    const key = `${m.job},${m.attempt}`, before = key === jobKey ? sim : null, phaseBefore = snap?.phase, w = P.copy(m.world);
    snap = m;
    if (key !== jobKey) { jobKey = key; course = P.compile(levels[m.jobs[m.job]]); bits.clear(); words.clear(); }
    applied = own.g;
    if (m.phase === 'play') keys.snap(own.ack, i => act(w, i)); else keys.clear();
    // Any surprise is hidden in an offset that melts away.
    off.shift(LOAD, before?.load, w.load);
    offs.shiftAll(before?.movers ?? [], w.movers);
    sim = w;
    for (const e of m.events) show(e, m);
    if (phaseBefore === 'intro' && m.phase === 'play') A.effect(S.start, m.clock);
    if (phaseBefore === 'play' && m.phase !== 'play') ended(m);
    hud(m);
  }

  function tick() {
    const { way, grab } = input.read();
    owed.tick();
    if (!snap || !sim || snap.phase !== 'play') return;
    if (grab.hit) presses++;
    const i = keys.send({ dx: way.dx, dy: way.dy, g: presses }, !ctx.spectating); // the server never answers a spectator
    ctx.send(i);
    act(sim, i);
    const m = me(), now = performance.now() / 1000;
    if (m && m.strain > 0.7 && now - lastCreak > 0.55) { lastCreak = now; A.effect(S.creak(m.strain), snap.clock); }
  }

  // ---- what happened ----
  const pan = (x: number) => x / course.W * 2 - 1;
  function show(e: G.View['events'][number], m: G.View) {
    const c = m.clock, say = (text: string, x: number, y: number, color: string) => words.add(text, x, y, { color });
    if (e.e === 'bump') {
      A.effect(S.bump(course.level.load, e.v), c, pan(e.x));
      shake.hit(Math.min(0.3, e.v * 0.07));
      bits.burst({ x: e.x + e.nx * 0.3, y: e.y + e.ny * 0.3 }, Math.min(26, 5 + Math.floor(e.v * 5)), ['#fff', '#f2c230', HIVIS], { speed: 4, r: 0.1, life: 0.65 });
      const lost = Math.round(e.damage ?? 0);
      if (lost) say(`−${lost}%`, e.x, e.y, '#ff5a43');
      return;
    }
    const p = m.world.movers.find(q => q.id === e.id), x = p ? pan(p.x) : 0;
    if (e.e === 'grab') A.effect(S.grab, c, x);
    else if (e.e === 'drop') A.effect(S.drop, c, x);
    else if (e.e === 'miss') { if (e.id === myId) { A.effect(S.miss, c, x); if (p) say(p.stun > 0 ? 'Dizzy!' : 'Too far', p.x, p.y - 0.4, PAPER); } }
    else {
      A.effect(e.e === 'flat' ? S.flat : S.knock, c, x);
      if (p) say(e.e === 'flat' ? 'Squash!' : 'Bonk!', p.x, p.y - 0.4, '#ffe14d');
      if (e.e === 'flat') ctx.feed(`${who(e.id)} got squashed`);
    }
  }
  function ended(m: G.View) {
    const r = m.log.at(-1)!, L = course.load;
    A.effect(r.outcome === 'delivered' ? S.delivered : S.failed, m.clock);
    ctx.feed(r.outcome === 'delivered' ? `${L.name} delivered: ${stars(r.stars)}` : `${L.name}: ${BAD[r.outcome].toLowerCase()}`);
  }

  // ---- words ----
  function hud(m: G.View) {
    const L = course.level, t = Math.ceil(m.left), playing = m.phase === 'play', mine = m.world.movers.some(q => q.id === myId);
    ctx.clock(playing ? mmss(m.left) : `Job ${m.job + 1} of ${m.jobs.length}`);
    if (playing && t <= 10 && t !== lastTick) A.effect(S.tick, m.clock);
    lastTick = t;
    ctx.marks(new Map(ctx.players().map(p => [p.id, { out: !m.world.movers.some(q => q.id === p.id), note: m.world.movers.some(q => q.id === p.id) ? '' : 'watching' }])));
    bar.show(playing ? { name: course.load.name, hp: Math.ceil(m.hp) } : null);
    input.show(playing);
    ctx.banner('');
    const extra = ctx.players().filter(p => p.connected).length > G.CREW;
    if (m.phase === 'over') ctx.hint(extra ? `Dead Weight fits ${G.CREW} players, so a rematch has to wait for someone to leave` : '');
    else if (ctx.spectating) ctx.hint('');
    else if (!mine) ctx.hint('The crew is full, so you’re watching. You’re next if someone leaves.');
    else { const hold = sim?.movers.find(q => q.id === myId)?.hold; ctx.hint(forDevice(hold ? PULL : WALK)); }
    const tries = m.retries >= G.FOREVER ? '' : m.retries === 0 ? ' · Last chance' : ` · ${plural(m.retries, 'second chance')} left`;
    intro.show(m.phase === 'intro' ? { over: `Job ${m.job + 1} of ${m.jobs.length}${tries}`, name: L.name, tip: `${course.load.name}. ${L.tip}` } : null);
    const over = m.phase === 'over';
    card.show(over || m.phase === 'card' ? { load: course.load.ruined, par: L.par, log: m.log, jobs: m.jobs.length, retries: m.retries, awards: over ? G.awards(m.tally).map(a => ({ title: a.title, note: a.note, who: a.ids.map(id => ({ name: who(id), color: m.tally.find(t => t.id === id)?.color ?? 0 })) })) : null } : null);
  }
  type Report = { load: string; par: number; log: G.Entry[]; jobs: number; retries: number; awards: { title: string; note: string; who: { name: string; color: number }[] }[] | null };
  function report({ load, par, log, jobs, retries, awards }: Report) {
    const r = log.at(-1)!, won = r.outcome === 'delivered', done = log.filter(e => e.outcome === 'delivered');
    return Card({ cls: 'dw-card', children: [
      h('h3', { class: won ? 'good' : 'bad' }, won ? 'Delivered!' : r.outcome === 'ruined' ? `${load}!`.replace('!!', '!') : BAD.late),
      won && [h('p', { class: 'stars' }, stars(r.stars)), h('p', null, `${r.seconds.toFixed(1)} sec + ${r.damage}% damage = ${r.score} points${r.stars < 3 ? `, three stars at ${par}` : ''}`)],
      !won && !awards && h('p', null, retries >= G.FOREVER ? 'Everyone back to the start.' : `Using a second chance. ${retries - 1} left after this one.`),
      awards && jobs > 1 && h('p', null, `${done.length} of ${jobs} jobs delivered, ${done.reduce((n, e) => n + e.score, 0)} points in all`),
      awards && h('ul', { class: 'awards' }, awards.map(a => h('li', null, h('small', null, a.title), h('b', null, a.who.map((w, i) => [i ? ', ' : '', Dot({ color: w.color }), w.name])), h('span', null, a.note)))),
    ] });
  }

  // ---- drawing ----
  function frame(now: number, dt: number) {
    if (!stage.begin() || !snap || !sim) return;
    const c = course, v = fitWorld(stage, { x: 0, y: 0, w: c.W, h: c.H });
    stage.still(String(snap.jobs[snap.job]), v, g => paintCourse(g, c));
    v.apply(g, shake.step(dt, v.k * 0.8));
    // Screens faster than the simulation see it glide on between ticks.
    const part = owed.frame(dt), on = snap.phase === 'play' ? part : 0;
    off.fade(dt); offs.fade(dt);
    const s = sim.load, slip = off.get(LOAD), l = { ...s, x: s.x + s.vx * on + slip.x, y: s.y + s.vy * on + slip.y, a: s.a + s.w * on + slip.a };
    const crew = sim.movers.map(m => { const o = offs.get(m.id); return { ...m, x: m.x + m.vx * on + o.x, y: m.y + m.vy * on + o.y }; });
    const hp = snap.hp, ruined = snap.phase !== 'play' && snap.phase !== 'intro' && snap.log.at(-1)?.outcome === 'ruined';
    paintBelts(g, c, sim.t);
    // The drop-off calls out when the load is getting near.
    if (P.outline(c, l).every(p => c.tile(...p) === 'D') && snap.phase === 'play') {
      g.fillStyle = `rgba(160,255,140,${0.3 + Math.sin(now * 14) * 0.15})`;
      for (let j = 0; j < c.H; j++) for (let i = 0; i < c.W; i++) if (c.tile(i, j) === 'D') g.fillRect(i, j, 1, 1);
    }
    const draw = (m: P.Mover) => {
      const v = Math.hypot(m.vx, m.vy), to = m.hold && v < 0.3 ? Math.atan2(l.y - m.y, l.x - m.x) : v > 0.3 ? Math.atan2(m.vy, m.vx) : faces.get(m.id) ?? 0;
      const was = faces.get(m.id) ?? to, turn = angle(to - was);
      faces.set(m.id, was + turn * Math.min(1, dt * 14));
      const walking = m.dx || m.dy ? Math.max(v, 1.5) : v;
      steps.set(m.id, (steps.get(m.id) ?? 0) + walking * dt * 4);
      paintMover(g, l, m, ctx.players().find(p => p.id === m.id)?.color ?? 0, faces.get(m.id)!, steps.get(m.id)!, now, m.id === myId);
    };
    for (const m of crew) if (m.flat) draw(m);
    paintLoad(g, c, l, hp, now, ruined);
    for (const m of crew) if (!m.flat) paintRope(g, l, m);
    for (const p of c.parts) paintPart(g, p, sim.t);
    for (const m of crew) if (!m.flat) draw(m);
    const mine = crew.find(m => m.id === myId);
    if (mine && !mine.hold && snap.phase === 'play' && mine.stun === 0) {
      const [lx, ly] = P.toLocal(l, mine.x, mine.y), n = P.nearest(c.shape, lx, ly);
      if (n.d < P.REACH) { const [px, py] = P.toWorld(l, [n.qx, n.qy]); ring(px, py, 0.2 + Math.sin(now * 8) * 0.03, '#fff', 0.08); disc(px, py, 0.07, '#fff'); }
    }
    if (!shake.left && !still() && Math.hypot(l.vx, l.vy) > 1.6 && Math.random() < dt * 25) { const [x, y] = P.toWorld(l, c.shape[Math.floor(Math.random() * c.shape.length)]); bits.add({ x, y, vx: -l.vx * 0.2, vy: -l.vy * 0.2, r: 0.08, c: c.tile(x, y) === '~' ? '#ffffff' : '#e8dcc0' }); }
    bits.step(dt); bits.draw(g, v.at);
    const ink = { font: BODY, edge: INK, thick: 0.3, base: 'alphabetic', min: 11 * stage.dpr } as const;
    for (const m of crew) if (!m.away) labelAt(g, who(m.id), m.x, m.y - 0.6, 0.36, { ...ink, color: m.id === myId ? '#fff' : PAPER });
    words.draw(g, v.at, now, { ...ink, min: 15 * stage.dpr });
  }
  return { view, tick, frame };
}

export const deadWeight = G.GAME.client({ art, tutorial, open });
