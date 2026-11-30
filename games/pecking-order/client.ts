import './style.css';
import * as C from './course.ts';
import * as E from './edit.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { courses } from './courses/index.ts';
import { predict, type Ran } from './predict.ts';
import { INK, chaseEye, chicken, mapEye, paintDraft, paintGround, paintStrokes, standing, type Eye, type Pose, type Scene } from './scene.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { Floats, Particles, Shake } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Owed, ease, glide } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { BODY, DISPLAY, label } from '../../kit/canvas/text.ts';
import { mmss, nth, plural } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, axis, button, stick } from '../../kit/input/actions.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { onKey } from '../../kit/input/guard.ts';
import { areas, pointIn } from '../../kit/input/pointer.ts';
import { clamp, round } from '../../kit/math.ts';
import { ranked } from '../../kit/match/standings.ts';
import { el, show, text } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, Card, Intro, Scores, h } from '../../kit/ui/parts.ts';

const WIDE = 36; // how much hill is across the screen while editing, at least
const STRIP = 34; // how tall the strip under the map is, on the page
/** What the controller draws with, where a finger or mouse has its own number. */
const PEN = -2;

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, settings } = ctx, board = el('div', 'po-board'), stage = new Stage(board, 'The hill'), { cv, g } = stage, note = el('div', 'po-note');
  ctx.stage.append(board);
  let snap: G.View | null = null, strokes: C.Stroke[] = [], course = C.build(courses[0]), arrived = 0;
  let camX = 0, camY = C.START, watching = 0, beeped = 9;
  const ahead = predict(myId, () => course, () => rules()), owed = new Owed(), shake = new Shake();
  const puffs = new Floats({ secs: 0.9, rise: 1.1, size: 0.6 }), bits = new Particles({ floor: true });
  const clucks = new Map<number, number>(), gait = new Map<number, number>();
  // Editing.
  let brush: E.Brush = 'hedge', pts: C.Pt[] = [], down: number | null = null, strip: number | null = null, bad = false, lookY = 50, cursor = { x: 0, y: 0 }, scale = 10, sentDraft = 0, flash = { text: '', at: -9 }, pan = 0;

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? (id ? 'Someone' : 'The farmer');
  const color = (id: number) => COLORS[snap?.players.find(p => p.id === id)?.color ?? 0];
  const me = () => ahead.find(myId);
  const rules = (): P.Rules => ({ lap: snap!.lap, pass: !!settings.pass, bump: !!settings.bump, catchUp: !!settings.catchUp });
  const clock = () => (snap ? snap.clock + performance.now() / 1000 - arrived : 0);
  const drawing = () => snap?.phase === 'edit' && snap.editor === myId;
  const editing = () => drawing() && snap!.used < settings.strokes;
  const passing = (st: C.Stroke) => !!settings.pass && st.by === myId && st.lap === snap!.lap && (st.kind === 'hedge' || st.kind === 'log' || st.kind === 'mud' || st.kind === 'ice');

  function view(m: G.View, own: G.Own) {
    const was = snap;
    if (m.strokes) strokes = m.strokes;
    if (m.strokes || was?.course !== m.course) course = C.build(courses[m.course], strokes);
    snap = m; arrived = performance.now() / 1000;
    if (was?.phase !== m.phase) {
      cancel(); strip = null; puffs.clear(); watching = 0; beeped = 9; if (m.phase === 'grid') downs.clear();
      if (m.phase === 'grid') { ahead.off.clear(); const b = m.birds.find(q => q.id === myId); camX = course.middle(C.START); camY = b && b.life !== 'out' ? b.y : C.START; }
      if (m.phase === 'edit') { lookY = 50; cursor = { x: course.middle(50), y: 50 }; }
      if (m.phase === 'race' && was) A.effect(S.go, m.clock);
    }
    ahead.snap(m.birds, m.t, own.ack, m.phase === 'race');
    if (m.phase !== 'race') ahead.off.clear();
    if (m.phase === 'grid' && Math.ceil(m.left) < beeped && m.left <= 3) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    for (const e of m.events) event(e);
    hud(m);
  }

  // ---- racing ----
  // On a touch screen: the sides steer, the middle flaps.
  const part = areas(cv, signal, (x, y) => (editing() || drawing() && inStrip(y) ? null : x < 0.33 ? 'left' : x > 0.67 ? 'right' : 'middle'));
  const left = part('left'), right = part('right'), sides = () => ({ x: +right() - +left(), y: 0 });
  const input = actions(ctx, {
    way: stick({ across: true, touch: sides }),
    pace: axis({
      less: { keys: ['KeyS', 'ArrowDown'], pad: ['LT', 'B', 'down'], touch: { label: 'Brake', text: 'Brake', cls: 'po-pedal brake' } },
      more: { keys: ['KeyW', 'ArrowUp'], pad: ['RT', 'up'], touch: { label: 'Tuck for speed', text: 'Tuck', cls: 'po-pedal tuck' } },
    }),
    flap: button({ keys: ['Space'], pad: ['A', 'X'], touch: part('middle') }),
    // For the map.
    look: stick({ pad: 'right', dpad: false }),
    pen: stick({ keys: 'none' }),
    draw: button({ pad: ['A', 'RT'] }),
    undo: button({ pad: ['B'] }),
    done: button({ pad: ['Y'] }),
    prev: button({ pad: ['LB'] }),
    next: button({ pad: ['RB'] }),
  });
  let wasSide = 0;
  function tick() {
    const read = input.read(), { way, pace, flap, look } = read;
    owed.tick();
    if (!snap) return;
    if (snap.phase === 'race' || snap.phase === 'grid') {
      const sent = ahead.send({ dx: way.dx, dy: -pace || 0, f: flap.on }, !ctx.spectating);
      ctx.send({ a: 'run', ...sent });
      if (snap.phase === 'race') for (const h of ahead.run(sent)) if (h.id === myId && h.e === 'flap') feel(h);
    }
    const mine = me();
    if (drawing()) {
      pan = look.from === 'pad' ? look.x : look.dx || look.dy || (way.from === 'touch' ? way.dx : 0);
      pen(read);
      if (editing()) share();
    }
    // Flapping is a cluck whenever there is nothing to flap over.
    if (flap.hit && !drawing() && (snap.phase !== 'race' || mine?.life !== 'run')) ctx.send({ a: 'cluck' });
    // Someone watching has no touch controls, but may still tap the sides.
    const side = ctx.spectating ? sides().x : 0, to = way.hit ? way.dx : side !== wasSide ? side : 0;
    wasSide = side;
    if (to && mine?.life !== 'run') {
      const rest = racing().filter(b => b.life === 'run'), i = rest.findIndex(b => b.id === watching);
      if (rest.length) watching = rest[(i + to + rest.length) % rest.length].id;
    }
  }

  // ---- editing ----
  const toHill = (e: { clientX: number; clientY: number }): C.Pt => {
    const p = pointIn(cv, e);
    return [(p.y - stage.h / 2) / scale + course.middle(lookY), (p.x - stage.w / 2) / scale + lookY];
  };
  const tidy = ([x, y]: C.Pt): C.Pt => [round(x, 100), round(y, 100)];
  const say = (text: string) => { flash = { text, at: performance.now() / 1000 }; };
  function cancel() { pts = []; down = null; bad = false; }
  function begin(by: number, p: C.Pt) {
    if (!E.drawable(course, ...p)) return say('Draw on the run, away from the start and the finish.');
    down = by; pts = [tidy(p)]; bad = false;
  }
  function extend([x, y]: C.Pt) {
    const had = pts.length;
    // Long moves are filled in, and the line simply stops at the edge or when the brush runs out.
    for (;;) {
      const [ax, ay] = pts.at(-1)!, d = Math.hypot(x - ax, y - ay), gap = Math.min(0.6, E.REACH[brush] - E.lengthOf(pts));
      if (d < 0.6 || gap < 0.02 || pts.length >= E.MAX_POINTS) break;
      const next: C.Pt = [ax + (x - ax) / d * gap, ay + (y - ay) / d * gap];
      if (!E.drawable(course, ...next)) break;
      pts.push(tidy(next));
    }
    if (brush === 'hedge' && pts.length > had) { const s = E.clean(course, brush, pts); bad = !!s && !E.tryEdit(course, s, myId, snap!.lap + 1); }
  }
  function finish() {
    const s = editing() ? E.clean(course, brush, pts) : null;
    if (bad) say('That would block the hill.');
    else if (s) ctx.send({ a: 'place', lap: snap!.lap, brush, pts: pts as [number, number][] });
    else if (pts.length) say('Drag to draw a longer line.');
    cancel();
  }
  function choose(b: E.Brush) { brush = b; cancel(); toolbar(); }
  function undo() { ctx.send({ a: 'undo', lap: snap!.lap }); }
  function done() { ctx.send({ a: 'done', lap: snap!.lap }); }
  function lookTo(y: number) { lookY = clamp(y, 10, course.length - 5); }
  /** The strip of hill along the bottom. A press there goes straight to that part, and it can be slid along. */
  const inStrip = (y: number) => (1 - y) * cv.clientHeight <= STRIP;
  const slide = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); lookTo(((e.clientX - r.left) / r.width - 0.05) / 0.9 * course.length); };
  cv.addEventListener('pointerdown', e => {
    if (!drawing()) return;
    if (e.button !== 0 || down !== null) return cancel(); // a second finger or button calls it off
    const r = cv.getBoundingClientRect();
    if (inStrip((e.clientY - r.top) / r.height)) { strip = e.pointerId; slide(e); return; }
    if (!editing()) return;
    const p = toHill(e);
    cursor = { x: p[0], y: p[1] };
    begin(e.pointerId, p);
  }, { signal });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId === strip) return drawing() ? slide(e) : undefined;
    if (!editing() || device() === 'pad') return;
    const [x, y] = toHill(e);
    if (e.pointerId === down && pts.length) extend([x, y]); else if (down !== null) return;
    cursor = { x, y };
  }, { signal });
  for (const n of ['pointerup', 'pointercancel'] as const) addEventListener(n, e => {
    if (e.pointerId === strip) strip = null;
    if (e.pointerId === down) { if (n === 'pointerup') finish(); else cancel(); }
  }, { signal });
  cv.addEventListener('wheel', e => { if (drawing()) { e.preventDefault(); lookTo(lookY + (e.deltaY + e.deltaX) * 0.06); } }, { signal, passive: false });
  cv.addEventListener('contextmenu', e => { if (snap?.phase === 'edit') { e.preventDefault(); if (device() !== 'touch') cancel(); } }, { signal });
  // Even while a button of the toolbar has focus.
  onKey(signal, Object.fromEntries(E.BRUSHES.flatMap((b, i) => ['Digit', 'Numpad'].map(k => [`${k}${i + 1}`, () => editing() && choose(b)]))), { buttons: true });
  /** With a controller a stick moves the brush about, and holding a button draws. */
  function pen({ pen, draw, undo: back, done: over, prev, next }: ReturnType<typeof input.read>) {
    const at = E.BRUSHES.indexOf(brush), to = +next.hit - +prev.hit, n = E.BRUSHES.length;
    if (to && editing()) choose(E.BRUSHES[(at + to + n) % n]);
    if (back.hit) { if (down !== null) cancel(); else if (snap!.used) undo(); }
    if (over.hit && snap!.used) done();
    if (device() !== 'pad') { if (down === PEN) cancel(); return; }
    const v = 13 * TICK;
    cursor.y = clamp(cursor.y + pen.x * v, C.SAFE_START, course.length - C.SAFE_END);
    const mid = course.middle(cursor.y), half = course.half(cursor.y);
    cursor.x = clamp(cursor.x + pen.y * v, mid - half, mid + half);
    // The map comes along when the brush nears its edge.
    const span = stage.w / scale / 2 * 0.75;
    if (pen.x) lookTo(clamp(lookY, cursor.y - span, cursor.y + span));
    if (draw.hit && editing() && down === null) begin(PEN, [cursor.x, cursor.y]);
    else if (down === PEN) { if (draw.on) extend([cursor.x, cursor.y]); else finish(); }
  }
  function share() {
    const now = performance.now();
    if (now - sentDraft < 50) return;
    sentDraft = now;
    ctx.send({ a: 'draft', brush, pts: pts as [number, number][], x: round(cursor.x, 10), y: round(lookY, 10) });
  }
  function toolbar() { tools.show(drawing() && snap!.left > 0 ? { brush, used: snap!.used, lap: snap!.lap, on: device() } : null); }

  // ---- words ----
  function hud(m: G.View) {
    const t = Math.ceil(m.left), solo = m.players.length === 1, mine = m.birds.find(b => b.id === myId);
    ctx.clock(m.phase === 'over' ? '' : m.phase === 'edit' ? `Editing ${mmss(m.left)}` : `Lap ${m.lap} of ${m.laps}${m.phase === 'race' && m.rush ? ` · Hurry! ${t}` : ''}`);
    ctx.marks(new Map(m.players.map(p => {
      const b = m.birds.find(q => q.id === p.id);
      return [p.id, { out: m.phase === 'race' && b?.life === 'out', note: [m.phase === 'edit' && p.id === m.editor ? 'editing' : '', m.phase === 'race' && b?.life === 'in' ? 'down!' : '', solo ? (p.best ? `best ${p.best.toFixed(1)}s` : '') : `${p.score} pts`].filter(Boolean).join(', ') }];
    })));
    ctx.banner(m.phase === 'grid' && m.left <= 3 ? String(Math.max(1, t)) : m.phase === 'race' && m.t < 0.8 ? 'GO!' : '');
    const double = m.lap === m.laps && !solo;
    intro.show(m.phase === 'grid' && m.left > 3 ? m.lap === 1 ? { name: course.def.name, tip: course.def.tip } : { name: double ? 'Last lap!' : `Lap ${m.lap}`, tip: double ? 'Points count double.' : m.editor ? `Redrawn by ${who(m.editor)}` : 'Redrawn by the farmer' } : null);
    input.show(m.phase === 'grid' || m.phase === 'race');
    const own = drawing();
    show(note, m.phase === 'edit');
    if (m.phase === 'edit') {
      const fresh = performance.now() / 1000 - flash.at < 1.8 ? flash.text : '', leftover = settings.strokes - m.used, brushNow = own ? brush : m.draft?.brush;
      text(note, fresh || (own ? (leftover ? `${G.BRUSH[brush][1]} ${plural(leftover, 'edit')} left.` : 'All drawn. Undo, or Done to race.')
        : `${who(m.editor)} ${m.editor ? 'is redrawing the hill' : 'is out with the tractor'}${brushNow && m.editor && leftover ? `: ${G.BRUSH[brushNow][0].toLowerCase()}` : ''}`));
    }
    toolbar();
    ctx.hint(hint(m, mine));
    const place = racing().findIndex(b => b.id === myId) + 1;
    rank.show(m.phase === 'race' && place && !solo ? nth(place) : null);
    card.show(m.phase === 'card' || m.phase === 'over' ? { over: m.phase === 'over', lap: m.lap, players: m.players.map(p => ({ ...p, name: who(p.id) })), editor: m.editor, by: who(m.editor) } : null);
  }
  function hint(m: G.View, mine?: Ran) {
    const change = forDevice({ keys: 'Left and right', touch: 'Tap the sides to' }), running = m.phase === 'race';
    if (ctx.spectating) return running && racing().filter(b => b.life === 'run').length > 1 ? `Watching ${who(watching)}. ${change} change who you watch.` : '';
    if (m.phase === 'edit') return drawing() ? forDevice({
      keys: 'Drag to draw. Scroll, arrows or the strip below move along the hill. 1 to 7 change brush, right-click cancels.',
      pad: 'Left stick moves the brush, hold A to draw. LB and RB change brush, right stick looks along the hill, B undoes, Y is done.',
      touch: 'Drag to draw. Slide along the strip below to move along the hill. A second finger cancels.',
    }) : forDevice({ keys: 'Space to cluck at them.', pad: 'A to cluck at them.', touch: 'Tap the middle to cluck at them.' });
    if (running && mine?.life === 'in') return `You are down. ${change} change who you watch. ${forDevice({ keys: 'Space clucks.', pad: 'A clucks.', touch: 'The middle clucks.' })}`;
    if (running && mine?.life !== 'run') return 'You are in from the next lap.';
    return running || m.phase === 'grid' ? forDevice({ keys: 'A/D steer, W tucks for speed, S brakes, Space flaps (hold to glide).', pad: 'Left stick steers, RT tucks for speed, LT brakes, A flaps (hold to glide).', touch: 'Hold the sides to steer. Tap the middle to flap.' }) : '';
  }
  const intro = mount<{ name: string; tip: string }>(ctx.stage, signal, d => Intro({ cls: 'po-intro', ...d }));
  const rank = mount<string>(ctx.stage, signal, n => [n.slice(0, -2), h('small', null, n.slice(-2))], { cls: 'po-rank' });
  ctx.stage.append(note);
  const tools = mount<{ brush: E.Brush; used: number; lap: number; on: string }>(ctx.stage, signal, ({ brush, used, on }) => [
    ...E.BRUSHES.map((b, i) => h(Button, { key: b, act: () => choose(b), pressed: b === brush, title: G.BRUSH[b][1], disabled: used >= settings.strokes }, on === 'keys' && h('kbd', null, i + 1), G.BRUSH[b][0])),
    h(Button, { key: 'undo', act: undo, disabled: !used }, on === 'pad' && h('kbd', null, 'B'), 'Undo'), h(Button, { key: 'done', act: done, disabled: !used }, on === 'pad' && h('kbd', null, 'Y'), 'Done'),
  ], { cls: 'po-tools' });
  type Results = { over: boolean; lap: number; players: (G.PlayerView & { name: string })[]; editor: number; by: string };
  const card = mount<Results>(ctx.stage, signal, ({ over, lap, players, editor, by }) => {
    const solo = players.length === 1;
    return Card({ cls: 'po-box', title: over ? 'Final pecking order' : `Lap ${lap}`, children: [
      Scores({ rows: players, id: p => p.id, color: p => p.color, columns: [
        { name: true, cls: p => (!over && p.id === editor ? 'last' : ''), cell: p => p.name },
        { cell: p => (!p.place ? '' : p.time ? `${p.time.toFixed(1)}s` : 'still up there') },
        ...(solo ? [{ cls: 'score', cell: (p: G.PlayerView) => (p.best ? `best ${p.best.toFixed(1)}s` : '') }] : [
          { cell: (p: G.PlayerView) => nth(p.place) }, { cls: 'gain', cell: (p: G.PlayerView) => (p.gain ? `+${p.gain}` : '') }, { cls: 'score', cell: (p: G.PlayerView) => p.score },
        ]),
      ] }),
      h('p', null, over ? '' : editor === myId ? (solo ? 'Now redraw the hill.' : 'You are last, so the hill is yours to redraw.') : `${by} redraws the hill.`),
    ] });
  });
  for (const m of [rank, tools]) m.root.hidden = true;
  note.hidden = true;
  const racing = () => ranked(ahead.bodies.filter(b => b.life !== 'out'), b => -finishedAt(b), b => b.y);
  const downs = new Map<number, number>();
  const finishedAt = (b: Ran) => (b.life === 'in' ? downs.get(b.id) ?? 0 : 1e6);

  // ---- events ----
  const pan2 = (x: number) => clamp((x - camX) / 10, -1, 1);
  const burst = (x: number, y: number, z: number, cs: string[], n: number, v: number) => bits.burst({ x, y, z }, n, cs, { speed: v * 0.9, up: v, r: 0.1, life: 0.95, gravity: 7 });
  /** Our own flaps are heard and seen at once, not when the server agrees. */
  function feel(h: P.Hit) { A.effect(S.flap, clock(), pan2(h.x)); }
  function event(e: G.GameEvent) {
    const now = performance.now() / 1000, t = snap!.clock;
    if (e.e === 'cluck') { clucks.set(e.id, now); A.effect(S.cluck(e.id), t); return; }
    if (e.e === 'drew') { A.effect(S.drew(e.brush), t); ctx.feed(`${who(e.by)} ${e.brush === 'rake' ? 'raked the hill' : `drew ${({ hedge: 'a hedge', log: 'a log', mud: 'some mud', ice: 'some ice', gale: 'a gale', ramp: 'a ramp' })[e.brush]}`}`); return; }
    if (!('x' in e)) { if (e.e === 'refused' && snap!.editor === myId) { say('That can\'t go there.'); A.effect(S.refused, t); } return; }
    const mine = e.id === myId || ('by' in e && e.by === myId), near = mine || Math.abs(e.y - camY) < 45, p = pan2(e.x), shout = (text: string, color: string) => puffs.add(text, e.x, e.y, { z: 1.6, color });
    if (e.e === 'finish') {
      const first = !snap!.birds.some(b => b.life === 'in' && b.id !== e.id && downs.has(b.id));
      downs.set(e.id, snap!.t);
      A.effect(S.finish(first), t); burst(e.x, e.y, 0.8, [color(e.id), '#fff6e0', '#f0a04b'], 24, 5);
      ctx.feed(`${who(e.id)} made it down`);
      return;
    }
    if (!near) return;
    if (e.e === 'flap') { if (!mine) A.effect(S.flap, t, p); }
    else if (e.e === 'land') { if (mine) A.effect(S.land, t, p); }
    else if (e.e === 'ramp') A.effect(S.ramp, t, p);
    else if (e.e === 'peck') { A.effect(S.peck, t, p); A.effect(S.squawk(e.id), t, p); burst(e.x, e.y, 0.7, [color(e.id), '#fff6e0'], 8, 3); shout('Peck!', '#ffd34d'); if (mine) ctx.feed(`${who(e.by!)} pecked ${who(e.id)}`); }
    else if (e.e === 'squash') { A.effect(S.squash, t, p); burst(e.x, e.y, 0.4, [color(e.id)], 8, 3); shout('Squash!', '#ffb0a0'); if (mine) ctx.feed(`${who(e.by!)} landed on ${who(e.id)}`); }
    else if (e.e === 'trip') { A.effect(S.trip, t, p); burst(e.x, e.y, 0.4, [color(e.id), '#c98a5e'], 7, 3); }
    else if (e.e === 'bale') { A.effect(S.thud, t, p); burst(e.x, e.y, 0.5, ['#e8bd55', color(e.id)], 12, 4); }
    else if (e.e === 'thud') { if (mine || Math.abs(e.y - camY) < 15) A.effect(S.thud, t, p); if (mine) shake.hit(0.18); }
    else if (e.e === 'bump') { if (mine) A.effect(S.cluck(e.id, 0.08), t, p); }
    else if (e.e === 'rescue') { A.effect(S.rescue, t, p); if (mine) shout('Unstuck!', '#c4ecfb'); }
    if (e.id === myId && (e.e === 'peck' || e.e === 'squash' || e.e === 'trip' || e.e === 'bale')) shake.hit(0.22);
  }

  // ---- drawing ----
  const write = (s: string, x: number, y: number, px: number, color: string, font = BODY) => label(g, s, x, y, px, { color, edge: INK, thick: Math.max(0.25, 3 / px), font, weight: 700, base: 'alphabetic' });
  function frame(now: number, dt: number) {
    const sized = stage.begin(), { w, h, dpr } = stage;
    if (!snap || !sized) return;
    ahead.off.fade(dt);
    if (snap.phase === 'edit') return map(w, h, dpr, now, dt);
    const part = owed.frame(dt), on = snap.phase === 'race' ? part : 0;
    const shown = ahead.bodies.filter(b => b.life !== 'out').map(b => { const o = ahead.off.get(b.id); return { b, x: b.x + b.vx * on + o.x, y: b.y + b.vy * on + o.y, z: Math.max(0, b.z + o.z) }; });
    const mine = shown.find(s => s.b.id === myId);
    let focus = mine;
    if (snap.phase === 'race' && mine?.b.life !== 'run') {
      const rest = racing().filter(b => b.life === 'run');
      if (!rest.some(b => b.id === watching)) watching = rest[0]?.id ?? 0;
      focus = shown.find(s => s.b.id === watching) ?? mine;
    }
    const tx = focus?.x ?? course.middle(camY), ty = focus ? Math.min(focus.y, course.length + 5) : C.START;
    const follow = ease(9, dt), jumpTo = Math.abs(ty - camY) > 25;
    camX = jumpTo ? tx : camX + (tx * 0.85 + course.middle(ty + 8) * 0.15 - camX) * follow;
    camY = jumpTo ? ty : glide(camY, ty, 22, dt);
    const eye = chaseEye(course, w, h, camX + shake.step(dt).x, camY);
    const s: Scene = { g, course, eye, y0: camY - 6, y1: Math.min(camY + 85, course.length + 60), flat: false, now, still: still() };
    paintGround(s, w, h);
    paintStrokes(s, strokes, passing);
    for (const { b, x, y } of shown) if (b.life === 'run' && snap.phase === 'race' && !still()) wake(s, b, x, y);
    const things = standing(s, strokes, ahead.t, passing);
    for (const q of shown) things.push({ y: q.y, draw: () => bird(s, q.b, q.x, q.y, q.z, now, dt) });
    things.sort((a, b) => b.y - a.y);
    for (const t of things) t.draw();
    effects(s, now, dt);
    for (const { b, x, y, z } of shown) {
      const p = eye(x, y, z + 1.55), c = clucks.get(b.id);
      if (!p || y < camY - 4 || y > camY + 60) continue;
      if (b.id !== myId) write(who(b.id), p.x, p.y, Math.max(11 * dpr, Math.min(17 * dpr, p.k * 0.34)), '#fff');
      if (c && now - c < 0.9) write('Cluck!', p.x, p.y - 18 * dpr, 18 * dpr, '#ffd34d', DISPLAY);
    }
    behind(shown, w, h, dpr, mine?.b.life === 'run' ? mine.y : null, eye);
    if (snap.phase === 'race' || snap.phase === 'grid') progress(w, h, dpr);
  }
  function bird(s: Scene, b: Ran, x: number, y: number, z: number, now: number, dt: number) {
    const run = (gait.get(b.id) ?? b.id) + (z > 0 ? 0 : Math.hypot(b.vx, b.vy) * dt * 0.55);
    gait.set(b.id, run);
    const pose: Pose = { color: snap!.players.find(p => p.id === b.id)?.color ?? 0, run, lean: b.vx / 8, z, flap: z > 0.05, stun: b.stun > 0, tuck: b.dy < 0 && z <= 0, ghost: b.ghost || b.peckSafe > 1.2 && Math.floor(now * 10) % 2 === 0, mine: b.id === myId };
    chicken(s, x, y, z, pose);
  }
  /** Speed lines for whoever is in someone's draft, and dust for everyone else. */
  function wake(s: Scene, b: Ran, x: number, y: number) {
    const draft = ahead.bodies.some(o => o.id !== b.id && o.life === 'run' && o.y - b.y > 1 && o.y - b.y < 7 && Math.abs(o.x - b.x) < 1);
    if (draft && b.vy > 8) for (const l of [-0.6, 0.6]) {
      const p = s.eye(x + l, y - 0.4, 0.4), q = s.eye(x + l, y + 1.6, 0.4);
      if (p && q) { g.strokeStyle = '#ffffffb0'; g.lineWidth = Math.max(1, p.k * 0.05); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
    }
    if (b.z <= 0 && b.vy > 6 && Math.random() < 0.18) bits.add({ x: x + (Math.random() - 0.5) * 0.4, y: y - 0.3, z: 0.1, vy: b.vy * 0.2, vz: 1 + Math.random(), life: 0.6, a: 0.67, c: '#fff3dc', r: 0.07, gravity: 7 });
  }
  function effects(s: Scene, now: number, dt: number) {
    bits.step(dt);
    for (const b of bits.bits) {
      const p = s.eye(b.x, b.y, b.z), l = Particles.look(b);
      if (p) { g.globalAlpha = l.a; g.fillStyle = b.c; g.beginPath(); g.ellipse(p.x, p.y, p.k * l.r * 1.5, p.k * l.r, b.r * 99 + now * 5, 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
    puffs.draw(g, s.eye, now, { edge: INK, weight: 700, min: 0, max: 60 });
  }
  /** Who is coming up behind, out of sight. */
  function behind(shown: { b: Ran; x: number; y: number }[], w: number, h: number, dpr: number, y: number | null, eye: Eye) {
    if (y === null) return;
    for (const s of shown) {
      const gap = y - s.y, p = eye(s.x, camY - 3, 0);
      if (s.b.life !== 'run' || s.b.id === myId || gap < 4.5 || gap > 16 || !p) continue;
      const x = clamp(p.x, 20 * dpr, w - 20 * dpr), r = (9 - gap * 0.3) * dpr;
      g.fillStyle = color(s.b.id); g.strokeStyle = INK; g.lineWidth = 3 * dpr;
      g.beginPath(); g.moveTo(x, h - r * 3); g.lineTo(x + r, h - r * 1.2); g.lineTo(x - r, h - r * 1.2); g.closePath(); g.stroke(); g.fill();
    }
  }
  function progress(w: number, h: number, dpr: number) {
    const x = 22 * dpr, top = h * 0.12, len = h * 0.72, at = (y: number) => top + len * (1 - clamp(y / course.length, 0, 1));
    g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 10 * dpr; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + len); g.stroke();
    g.strokeStyle = '#ffeed2'; g.lineWidth = 5 * dpr; g.stroke();
    for (const st of strokes) if (st.by && st.lap === snap!.lap) { g.fillStyle = '#d9304c'; g.fillRect(x - 6 * dpr, at(st.pts[0][1]) - 2 * dpr, 12 * dpr, 4 * dpr); }
    for (const b of [...ahead.bodies].sort((a, c) => +(a.id === myId) - +(c.id === myId))) if (b.life !== 'out') {
      g.beginPath(); g.arc(x, at(b.y), (b.id === myId ? 8 : 6) * dpr, 0, 7); g.fillStyle = color(b.id); g.fill(); g.strokeStyle = b.id === myId ? '#fff' : INK; g.lineWidth = 2.5 * dpr; g.stroke();
    }
  }
  // ---- the hill from above, while it is redrawn ----
  function map(w: number, h: number, dpr: number, now: number, dt: number) {
    const v = snap!, mine = v.editor === myId;
    if (mine) { if (pan) { const was = lookY; lookTo(lookY + pan * dt * 55); if (device() === 'pad') cursor.y += lookY - was; } }
    else if (v.draft) lookY = glide(lookY, v.draft.y, 8, dt);
    else if (!v.editor) { const st = strokes.at(-1); if (st?.lap === v.lap + 1) lookY = glide(lookY, st.pts[0][1], 5, dt); }
    scale = Math.min(h / WIDE, Math.max(w / 110, h / 46));
    const mid = course.middle(lookY), s: Scene = { g, course, eye: mapEye(w, h, mid, lookY, scale), y0: lookY - w / scale / 2 - 2, y1: lookY + w / scale / 2 + 2, flat: true, now, still: still() };
    paintGround(s, w, h);
    const fresh = (st: C.Stroke) => st.lap === v.lap + 1;
    paintStrokes(s, strokes, () => false);
    for (const t of standing(s, strokes, v.time, () => false)) t.draw();
    // Where drawing is off limits.
    for (const [a, b] of [[-20, C.SAFE_START], [course.length - C.SAFE_END, course.length + 40]]) {
      const p = s.eye(mid, a, 0)!, q = s.eye(mid, b, 0)!;
      g.fillStyle = '#33202a66'; g.fillRect(p.x, 0, q.x - p.x, h);
    }
    for (const st of strokes) if (fresh(st)) { const p = s.eye(...st.pts[Math.floor(st.pts.length / 2)], 2.2)!; write('New', p.x, p.y, 15 * dpr, '#ffd34d', DISPLAY); }
    if (mine) {
      paintDraft(s, brush, pts, bad);
      // A finger covers where it draws, so it only has a ring while it does.
      if (editing() && (down !== null || device() !== 'touch')) {
        const p = s.eye(cursor.x, cursor.y, 0)!, left = 1 - E.lengthOf(pts) / E.REACH[brush], r = (brush === 'rake' ? E.RAKE : C.WIDTH[brush]) * scale;
        g.strokeStyle = INK; g.lineWidth = 5 * dpr; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.stroke();
        g.strokeStyle = '#fff'; g.lineWidth = 2.5 * dpr; g.beginPath(); g.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, left)); g.stroke();
      }
    } else if (v.draft) paintDraft(s, v.draft.brush, v.draft.pts, false);
    // The whole hill along the bottom.
    const bar = STRIP * dpr, x0 = w * 0.05, len = w * 0.9, at = (y: number) => x0 + len * clamp(y / course.length, 0, 1);
    g.fillStyle = '#33202ae0'; g.fillRect(0, h - bar, w, bar);
    g.lineCap = 'round'; g.strokeStyle = '#ffeed2'; g.lineWidth = 7 * dpr; g.beginPath(); g.moveTo(x0, h - bar / 2); g.lineTo(x0 + len, h - bar / 2); g.stroke();
    for (const st of strokes) { g.fillStyle = fresh(st) ? '#d9304c' : '#9b7a63'; g.fillRect(at(st.pts[0][1]) - 2 * dpr, h - bar / 2 - 5 * dpr, 4 * dpr, 10 * dpr); }
    const span = w / scale; g.strokeStyle = '#f0a04b'; g.lineWidth = 3 * dpr;
    g.strokeRect(at(lookY - span / 2), h - bar + 4 * dpr, at(lookY + span / 2) - at(lookY - span / 2), bar - 8 * dpr);
    const loud = [...clucks].filter(([, t]) => now - t < 0.9);
    loud.forEach(([id], i) => { write(`${who(id)}: Cluck!`, w / 2, h - bar - (16 + i * 22) * dpr, 16 * dpr, color(id)); });
  }
  return { view, tick, frame };
}

export const peckingOrder = G.GAME.client({ art, tutorial, open });
