import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { levels } from './levels/index.ts';
import { paintCourse, paintFlag, paintGround, paintPart, paintRails } from './board.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { asNow, replaying } from '../../shared/client/replay.ts';
import { pen, shade } from '../../shared/client/draw.ts';
import { Timeline } from '../../shared/client/timeline.ts';
import { Floats, Particles } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { mixPoint } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { BODY, label } from '../../kit/canvas/text.ts';
import { View, fitWorld } from '../../kit/canvas/view.ts';
import { mmss } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { forDevice } from '../../kit/input/device.ts';
import { pointIn } from '../../kit/input/pointer.ts';
import { angle as short, clamp } from '../../kit/math.ts';
import { ranked } from '../../kit/match/standings.ts';
import { el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, Card, Dot, Intro, Scores, h, type Column } from '../../kit/ui/parts.ts';

const INK = '#2b2118', FULL_PULL = 5, MIN_POWER = 0.04, SWING = 0.12, BEHIND = 0.1;
const PERK: Record<G.Perk, [name: string, note: string]> = {
  big: ['Bowling ball', 'Your next putt is huge and heavy'], magnet: ['Magnet', 'The cup pulls in your next putt'], dizzy: ['Dizzy spell', 'Everyone else aims crooked'],
};

const AIM = { keys: 'Drag back anywhere and let go. Or arrows to aim, Space to putt.', pad: 'Left stick to aim, right stick for power and fine aim, A to putt.', touch: 'Drag back anywhere and let go.' };
const HECKLE = { keys: 'keys 1 to 4', pad: 'X, Y, LB and RB', touch: 'the buttons below' };

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, null> {
  const { myId, signal, settings } = ctx;
  const room = el('div', 'dd-hole'), stage = new Stage(room, 'Mini golf hole'), { cv, g } = stage;
  ctx.stage.append(room);
  const intro = mount<{ over: string; name: string; tip: string }>(ctx.stage, signal, i => Intro({ cls: 'dd-intro', ...i }));
  const card = mount<Standings>(ctx.stage, signal, scorecard), taunt = (n: number) => ctx.send({ a: 'taunt', n });
  const taunts = mount<true>(ctx.stage, signal, () => G.TAUNTS.map((text, n) => h(Button, { key: n, title: `Say it (${n + 1})`, act: () => taunt(n) }, text)), { cls: 'dd-taunts' });
  taunts.root.hidden = true;
  const { disc, ring, line, pill } = pen(g), timeline = new Timeline<G.View>();
  let snap: G.View | null = null, course = P.compile(levels[0]);
  // On a tall screen a wide hole is turned on its side.
  let cam = new View(1, 0, 0);
  // Aiming: a pull away from the ball, in level units. Shots go the opposite way.
  let pull: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  let keyAim = -Math.PI / 4, keyPower = 0.5, keys = false, sent = '';
  let swing: { at: number; x: number; y: number; angle: number; power: number } | null = null;
  const bits = new Particles(), puffs = new Floats({ secs: 1.6, rise: 1.1, size: 0.7 });
  let bubbles = new Map<number, { text: string; at: number }>(), trails = new Map<number, [number, number][]>(), sinks = new Map<number, number>();
  let hits = new Map<string, number>(), later: { at: number; run: () => void }[] = [];

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? 'Someone';
  const mine = () => snap?.players.find(p => p.id === myId);
  const ready = () => { const p = mine(); return !!p && snap!.phase === 'play' && p.life === 'play' && !p.moving && sent !== `${snap!.hole},${p.strokes}`; };

  function view(m: G.View) {
    const now = performance.now() / 1000;
    if (!snap || snap.hole !== m.hole) { pull = null; swing = null; sent = ''; trails.clear(); sinks.clear(); bits.clear(); puffs.clear(); later = []; keys = false; }
    snap = m;
    course = P.compile(levels[m.holes[m.hole]]);
    timeline.push(m, now);
    // Effects wait for the balls, which are drawn a moment in the past.
    for (const e of m.events) { sound(e, m.clock); later.push({ at: now + BEHIND, run: asNow(() => show(e, performance.now() / 1000)) }); }
    hud(m);
  }

  // ---- aiming ----
  const level = (e: PointerEvent) => cam.world(pointIn(cv, e));
  cv.addEventListener('pointerdown', e => {
    if (pull) { pull = null; return; } // a second finger or button calls it off
    if (e.button !== 0 || !snap || snap.phase !== 'play') return;
    const { x, y } = level(e);
    cv.setPointerCapture(e.pointerId);
    pull = { id: e.pointerId, x0: x, y0: y, x, y }; keys = false;
  }, { signal });
  cv.addEventListener('pointermove', e => { if (pull?.id === e.pointerId) Object.assign(pull, level(e)); }, { signal });
  cv.addEventListener('pointerup', e => {
    if (pull?.id !== e.pointerId) return;
    const a = aim(performance.now() / 1000);
    pull = null;
    if (a && a.power >= MIN_POWER) fire(a);
  }, { signal });
  cv.addEventListener('pointercancel', () => (pull = null), { signal });
  cv.addEventListener('contextmenu', e => { e.preventDefault(); pull = null; }, { signal });
  const heckle = (n: number, key: string, pad: 'X' | 'Y' | 'LB' | 'RB') => button({ keys: [key], pad: [pad], run: () => taunt(n) });
  const input = actions(ctx, {
    nudge: stick({ pad: 'none' }),
    way: stick({ keys: 'none', dpad: false }),
    fine: stick({ keys: 'none', pad: 'right', dpad: true }),
    putt: button({ keys: ['Space'], pad: ['A', 'RT'] }),
    stop: button({ keys: ['Escape'], pad: ['B'], run: () => { pull = null; keys = false; } }),
    one: heckle(0, 'Digit1', 'X'), two: heckle(1, 'Digit2', 'Y'), three: heckle(2, 'Digit3', 'LB'), four: heckle(3, 'Digit4', 'RB'),
  });

  /** Where the shot would go right now, or nothing if it can't be taken. */
  function aim(now: number) {
    if (!ready()) return null;
    let angle = keyAim, power = keyPower;
    if (pull) {
      const dx = pull.x0 - pull.x, dy = pull.y0 - pull.y;
      angle = Math.atan2(dy, dx); power = Math.min(1, Math.hypot(dx, dy) / FULL_PULL);
    } else if (!keys) return null;
    if (mine()!.dizzy) angle += Math.sin(now * 3.4) * 0.45;
    return { angle, power };
  }
  function fire({ angle, power }: { angle: number; power: number }) {
    const p = mine()!;
    ctx.send({ a: 'shot', hole: snap!.hole, strokes: p.strokes, angle, power });
    sent = `${snap!.hole},${p.strokes}`; keys = false;
    // The putter's swing covers the trip to the server and back.
    swing = { at: performance.now() / 1000, x: p.x, y: p.y, angle, power };
  }
  function tick() {
    const { nudge, way, fine, putt } = input.read();
    if (!ready() || pull) return;
    if (nudge.dx || nudge.dy) { startAim(); keyAim += nudge.dx * 0.028; power(-nudge.dy * 0.012); }
    // The line swings toward the stick and ignores light pushes, so letting go doesn't spoil the aim.
    if (Math.hypot(way.x, way.y) > 0.6) { startAim(); keyAim += short(Math.atan2(way.y, way.x) - (cam.turned ? Math.PI / 2 : 0) - keyAim) * 0.15; }
    if (fine.x || fine.y) {
      // Mostly sideways turns and mostly up or down sets power, so one doesn't nudge the other.
      startAim();
      if (Math.abs(fine.x) >= Math.abs(fine.y)) keyAim += fine.x * 0.016;
      else power(-fine.y * 0.012);
    }
    if (!putt.hit) return;
    const a = aim(performance.now() / 1000);
    if (a) fire(a); else startAim();
  }
  const power = (by: number) => { keyPower = clamp(keyPower + by, 0.05, 1); };
  /** Starts by pointing at the cup. */
  function startAim() {
    if (!keys) { const p = mine()!; keyAim = Math.atan2(course.level.cup[1] - p.y, course.level.cup[0] - p.x); }
    keys = true;
  }
  // ---- words ----
  function hud(m: G.View) {
    const me = mine(), L = course.level;
    // A shot lost on the way to the server can be taken again.
    if (swing && performance.now() / 1000 - swing.at > 1.5 && me && sent === `${m.hole},${me.strokes}`) sent = '';
    ctx.clock(m.phase === 'play' ? `${mmss(m.left)}${m.rush ? ' · Hurry up!' : ''}` : `Hole ${m.hole + 1} of ${m.holes.length}`);
    const pars = m.holes.slice(0, me?.scores.length ?? 0).reduce((a, h) => a + levels[h].par, 0);
    ctx.marks(new Map(m.players.map(p => {
      const d = p.total - pars, score = !p.scores.length ? '' : settings.scoring ? `${p.total} pts` : d ? (d > 0 ? `+${d}` : `${d}`) : 'even';
      return [p.id, { out: p.life === 'failed' || p.life === 'out', note: [m.phase === 'play' ? (p.life === 'in' ? 'in!' : p.life === 'play' ? `${p.strokes}` : '') : '', score].filter(Boolean).join(', ') }];
    })));
    intro.show(m.phase === 'intro' ? { over: `Hole ${m.hole + 1} of ${m.holes.length} · Par ${L.par}`, name: L.name, tip: L.tip } : null);
    ctx.banner(m.phase === 'play' && m.left > settings.time - 0.8 ? 'Putt!' : '');
    const perk = me?.perk ? `${PERK[me.perk][0]}: ${PERK[me.perk][1].toLowerCase()}. ` : '';
    ctx.hint(!me || m.phase === 'over' || m.phase === 'card' ? '' : me.life === 'out' ? 'You are in from the next hole.'
      : me.life === 'in' ? `You are in. Heckle freely: ${forDevice(HECKLE)}.` : me.life === 'failed' ? `Out of strokes. Heckle with ${forDevice(HECKLE)}.`
      : `Stroke ${me.strokes + (me.moving ? 0 : 1)} of ${settings.limit}. ` + (me.dizzy ? 'You are dizzy! Time your shot.' : perk || forDevice(AIM)));
    const over = m.phase === 'over', rows = ranked(m.players, p => -p.total);
    taunts.show(ctx.spectating || over && m.left === 0 ? null : true);
    card.show(m.phase === 'card' || over && m.left > 0 ? {
      title: over ? 'Final scores' : L.name, holes: m.holes.slice(0, m.hole + 1),
      rows: rows.map(p => ({ id: p.id, color: p.color, name: who(p.id), scores: p.scores, total: p.total, lead: p.total === rows[0].total })),
    } : null);
  }
  /** The par for each hole is a row too. */
  type Line = { id: number; color: number; name: string; scores: number[]; total: number; lead: boolean };
  type Standings = { title: string; holes: number[]; rows: Line[] };
  function scorecard({ title, holes, rows }: Standings) {
    const pars = holes.map(h => levels[h].par), par: Line = { id: 0, color: -1, name: 'Par', scores: pars, total: pars.reduce((a, b) => a + b, 0), lead: false };
    const good = (p: Line, i: number) => p.id !== 0 && (settings.scoring ? p.scores[i] === 1 : p.scores[i] < pars[i]);
    return Card({ cls: 'dd-card', title, children: [
      Scores({ rows: settings.scoring ? rows : [par, ...rows], id: p => p.id, columns: [
        { head: 'Hole', name: true, cls: p => (p.lead ? 'lead' : ''), cell: p => [p.id ? Dot({ color: p.color }) : null, p.name] },
        ...pars.map((_, i): Column<Line> => ({ head: String(i + 1), cls: p => (good(p, i) ? 'good' : ''), cell: p => p.scores[i] })),
        { head: 'Total', cls: 'sum', cell: p => p.total },
      ] }),
      h('small', null, settings.scoring ? 'Points for finishing place. Lowest wins.' : 'Fewest strokes wins.'),
    ] });
  }

  // ---- events ----
  const pan = (x: number) => ((x - course.min[0]) / (course.max[0] - course.min[0])) * 2 - 1;
  function sound(e: G.GameEvent, clock: number) {
    if (e.e === 'shot') A.effect(S.putt(e.power), clock, pan(snap!.players.find(p => p.id === e.id)?.x ?? 0));
    else if (e.e === 'rail') A.effect(S.rail(e.v), clock, pan(e.x));
    else if (e.e === 'bump') A.effect(S.bump, clock, pan(e.x));
    else if (e.e === 'knock') A.effect(S.knock(e.v), clock, pan(e.x));
    else if (e.e === 'sink') A.effect(e.strokes === 1 ? S.ace : S.sink, clock, pan(e.x));
    else if (e.e === 'splash' || e.e === 'lost') A.effect(S.splash, clock, pan(e.x));
    else if (e.e === 'burrow') A.effect(S.burrow, clock, pan(e.x));
    else if (e.e === 'perk') A.effect(e.perk === 'dizzy' ? S.dizzy : S.goody, clock);
    else if (e.e === 'failed') { if (e.id === myId) A.effect(S.failed, clock); }
    else if (e.e === 'taunt') A.effect(S.taunt(e.n), clock);
  }
  const burst = (x: number, y: number, colors: string[], n: number, speed: number) => bits.burst({ x, y }, n, colors, { speed: speed * 1.25, up: 1, r: 0.09, life: 1, gravity: 5 });
  const puff = (text: string, x: number, y: number, z: number, color: string) => puffs.add(text, x, y, { z, color });
  function show(e: G.GameEvent, now: number) {
    const p = 'id' in e ? snap!.players.find(q => q.id === e.id) : undefined, c = COLORS[p?.color ?? 0];
    if (e.e === 'sink') {
      const name = G.scoreName(e.strokes, course.level.par);
      sinks.set(e.id, now);
      burst(e.x, e.y, [c, '#f7c531', '#fff6e0', '#e2402b'], e.strokes === 1 ? 60 : 28, e.strokes === 1 ? 6 : 4);
      puff(name, e.x, e.y, 0.6, c);
      ctx.feed(`${who(e.id)} is in with ${e.strokes}${e.first && snap!.players.length > 1 ? ', first!' : ''}`);
    } else if (e.e === 'splash') {
      burst(e.x, e.y, ['#d9f1fb', '#3f9fd8', '#8fd0f0'], 22, 3.5);
      puff('Splash! +1', e.x, e.y, 0.4, '#d9f1fb');
      ctx.feed(`${who(e.id)} found the water`);
      trails.delete(e.id);
    } else if (e.e === 'lost') { puff('Free drop', e.x, e.y, 0, '#fff6e0'); trails.delete(e.id); }
    else if (e.e === 'bump') { hits.set(`${e.x},${e.y}`, now); burst(e.x, e.y, ['#fff6b0'], 5, 3); }
    else if (e.e === 'knock') burst(e.x, e.y, ['#ffffff'], Math.min(10, 2 + e.v), 2.4);
    else if (e.e === 'rail') { if (e.v > 6) burst(e.x, e.y, ['#fff6e0'], 3, 1.6); }
    else if (e.e === 'burrow') { trails.delete(e.id); burst(e.x, e.y, ['#8a5a33'], 8, 2); burst(e.toX, e.toY, ['#8a5a33'], 10, 2.4); }
    else if (e.e === 'perk') {
      if (p) puff(PERK[e.perk][0] + '!', p.x, p.y, 0.5, '#e8c8ff');
      ctx.feed(e.perk === 'dizzy' ? `${who(e.id)} made everyone dizzy` : `${who(e.id)} got a ${PERK[e.perk][0].toLowerCase()}`);
    } else if (e.e === 'failed') { ctx.feed(`${who(e.id)} gave up`); if (p) puff('Picked up', p.x, p.y, 0.5, '#fff6e0'); }
    else if (e.e === 'taunt' && !replaying()) bubbles.set(e.id, { text: G.TAUNTS[e.n], at: now });
  }

  // ---- drawing ----
  function ball(p: G.PlayerView, x: number, y: number, now: number, scale: number) {
    const c = COLORS[p.color], r = P.BALL * (p.big ? P.BIG : 1) * scale;
    if (p.magnet || p.perk === 'magnet') ring(x, y, r + 0.14 + Math.sin(now * 8) * 0.03, '#e2402baa', 0.06);
    if (p.perk === 'big') ring(x, y, r + 0.16, '#2b2118aa', 0.1);
    disc(x + 0.05, y + 0.1 * scale, r, '#0004'); disc(x, y, r, INK); disc(x, y, r - 0.045, c);
    disc(x - r * 0.3, y - r * 0.35, r * 0.26, '#fffb');
    if (p.dizzy) for (let i = 0; i < 3; i++) { const a = now * 4 + i * 2.1; disc(x + Math.cos(a) * 0.36, y - 0.3 + Math.sin(a) * 0.12, 0.06, '#f7c531'); }
  }
  function putter(x: number, y: number, angle: number, back: number) {
    g.save(); g.translate(x, y); g.rotate(angle); g.translate(-P.BALL - 0.12 - back, 0); g.lineCap = 'round';
    line(0, 0, -0.5, -1.5, INK, 0.13); line(0, 0, -0.5, -1.5, '#d9dde0', 0.06);
    pill(-0.1, -0.3, 0.2, 0.6, 0.07, '#8b98a3', INK, 0.05);
    g.restore();
  }
  function drawAim(p: G.PlayerView, now: number) {
    const a = aim(now);
    if (!a) return;
    const ux = Math.cos(a.angle), uy = Math.sin(a.angle), live = a.power >= MIN_POWER;
    const heat = a.power < 0.5 ? '#ffffff' : a.power < 0.8 ? '#f7c531' : '#f0542e';
    if (live) {
      const n = 4 + Math.round(a.power * 10);
      for (let i = 1; i <= n; i++) { const d = 0.25 + i * 0.36; disc(p.x + ux * d, p.y + uy * d, 0.12 - i * 0.004, INK); disc(p.x + ux * d, p.y + uy * d, 0.085 - i * 0.003, heat); }
    }
    ring(p.x, p.y, 0.56, '#0006', 0.16); ring(p.x, p.y, 0.56, heat, 0.11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * a.power);
    putter(p.x, p.y, a.angle, 0.06 + a.power * 1.1);
  }

  function frame(now: number, dt: number) {
    if (!stage.begin() || !snap) return;
    const due = later.filter(l => l.at <= now);
    later = later.filter(l => l.at > now);
    for (const l of due) l.run();
    const [x0, y0] = course.min, [x1, y1] = course.max;
    // Room for the flag above and the taunts below.
    cam = fitWorld(stage, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, { room: { left: 0.8, right: 0.8, top: 1.9, bottom: 1 }, px: { bottom: 44 * stage.dpr }, turn: 1.15 });
    stage.still(String(snap.holes[snap.hole]), cam, g => paintCourse(g, course));
    cam.apply(g);

    const { a: va, b: vb, f } = timeline.at(now, BEHIND), same = va.hole === vb.hole, t = same ? va.t + (vb.t - va.t) * f : vb.t;
    const shown = (p: G.PlayerView) => {
      const A0 = same ? va.players.find(q => q.id === p.id) ?? p : p, B0 = vb.players.find(q => q.id === p.id) ?? A0;
      return mixPoint(A0, B0, f, 1.6);
    };
    paintGround(g, course, still() ? 0 : now); paintRails(g, course);
    const spots = snap.players.filter(p => p.life !== 'out').map(p => ({ p, ...shown(p) }));
    // On the cup's floor first, so nothing it covers shows through.
    for (const s of spots) if (s.p.life === 'in') {
      const u = Math.min(1, (now - (sinks.get(s.p.id) ?? now)) / 0.35);
      if (u < 1) ball(s.p, s.x + (course.level.cup[0] - s.x) * u, s.y + (course.level.cup[1] - s.y) * u, now, 1 - u * 0.6);
    }
    course.parts.forEach((p, i) => { if (p.kind === 'goody') paintPart(g, p, t, now, 0, snap!.taken.includes(i), cam.turned); });
    for (const { p, x, y } of spots) if (p.life === 'play') {
      const tr = trails.get(p.id) ?? [];
      if (p.moving) tr.push([x, y]); else tr.shift();
      if (tr.length > 14) tr.shift();
      trails.set(p.id, tr);
      if (!still()) tr.forEach(([tx, ty], i) => disc(tx, ty, P.BALL * (p.big ? P.BIG : 1) * (i / 14) * 0.8, shade(COLORS[p.color], 0.4).replace('rgb', 'rgba').replace(')', `,${i / 40})`)));
    }
    const mineLast = [...spots].sort((p, q) => +(p.p.id === myId) - +(q.p.id === myId));
    for (const s of mineLast) if (s.p.life === 'play' || (s.p.life === 'failed' && snap.phase === 'play')) {
      g.globalAlpha = s.p.life === 'failed' ? 0.4 : 1;
      if (s.p.id === myId && ready() && !pull && !keys) ring(s.x, s.y, 0.42 + (still() ? 0 : Math.sin(now * 5) * 0.06), '#fff', 0.06);
      ball(s.p, s.x, s.y, now, 1);
      g.globalAlpha = 1;
    }
    for (const p of course.parts) if (p.kind !== 'goody') paintPart(g, p, t, now, p.kind === 'bumper' ? hits.get(`${p.at[0]},${p.at[1]}`) ?? -9 : -9, false, cam.turned);
    const [cx, cy] = course.level.cup;
    paintFlag(g, course.level.cup, still() ? 0 : now, Math.min(9, ...spots.filter(s => s.p.life === 'play').map(s => Math.hypot(s.x - cx, s.y - cy))), cam.turned);

    const me = mine();
    if (me) drawAim(me, now);
    if (swing && now - swing.at < SWING * 2) {
      const u = (now - swing.at) / SWING;
      putter(swing.x, swing.y, swing.angle, u < 1 ? (0.06 + swing.power * 1.1) * (1 - u * u) : -0.1 - (u - 1) * 0.4);
    }
    stage.pixels();
    const k = cam.k, px = Math.max(12, k * 0.36);
    for (const { p, x, y } of spots) if (p.life === 'play' && p.id !== myId) { const at = cam.at(x, y, 0.42); label(g, who(p.id), at.x, at.y, px, { font: BODY, edge: INK, thick: Math.max(4 / px, 0.24), base: 'alphabetic' }); }
    bits.step(dt); bits.draw(g, cam.at);
    puffs.draw(g, cam.at, now, { edge: INK, base: 'alphabetic' });
    for (const { p, x, y } of spots) {
      const b = bubbles.get(p.id);
      if (!b || now - b.at > 2) continue;
      const [ox, oy, lift] = p.life === 'in' ? [cx, cy, 1.7 + (p.id % 4) * 0.8] : [x, y, 0.75], size = Math.max(12, k * 0.42);
      const at = cam.at(ox, oy, lift);
      g.save(); g.translate(at.x, at.y);
      g.font = `700 ${size}px "${BODY}"`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      const bw = g.measureText(b.text).width + size;
      pill(-bw / 2, -size * 1.3, bw, size * 1.7, size * 0.45, '#fff6e0', COLORS[p.color], size * 0.2);
      g.fillStyle = INK; g.fillText(b.text, 0, 0);
      g.restore();
    }
  }
  return { view, tick, frame };
}

export const divotDerby = G.GAME.client({ art, tutorial, open });
