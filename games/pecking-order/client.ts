import './style.css';
import * as C from './course.ts';
import * as E from './edit.ts';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { courses } from './courses/index.ts';
import { Predictor, type Ran } from './predict.ts';
import { INK, chaseEye, chicken, mapEye, paintDraft, paintGround, paintStrokes, standing, type Pose, type Scene } from './scene.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { controls } from '../../shared/client/controls.ts';
import { fit } from '../../shared/client/draw.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const nth = (n: number) => ['', '1st', '2nd', '3rd'][n] ?? `${n}th`;
const WIDE = 36; // how much hill is across the screen while editing, at least

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx, settings = ctx.settings as G.Settings;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.setAttribute('aria-label', 'The hill');
  const card = el('div', 'po-box'), intro = el('div', 'po-intro'), rank = el('div', 'po-rank'), tools = el('div', 'po-tools'), note = el('div', 'po-note');
  for (const e of [card, intro, rank, tools, note]) e.hidden = true;
  ctx.stage.append(cv, intro, rank, note, tools, card);
  const read = controls(signal), ahead = new Predictor(myId);
  let snap: G.View | null = null, strokes: C.Stroke[] = [], course = C.build(courses[0]), cardKey = '', arrived = 0;
  let camX = 0, camY = C.START, shake = 0, watching = 0, owed = 0, wasA = false, wasX = 0, beeped = 9;
  let puffs: { text: string; x: number; y: number; z: number; at: number; c: string }[] = [];
  let bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; at: number; c: string; r: number }[] = [];
  const clucks = new Map<number, number>(), gait = new Map<number, number>();
  // Editing.
  let brush: E.Brush = 'hedge', pts: C.Pt[] = [], down = 0, bad = false, lookY = 50, cursor = { x: 0, y: 0 }, scale = 10, sentDraft = 0, flash = { text: '', at: -9 }, pan = 0;
  let touches = new Map<number, number>();

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? (id ? 'Someone' : 'The farmer');
  const color = (id: number) => COLORS[snap?.players.find(p => p.id === id)?.color ?? 0];
  const me = () => ahead.birds.find(b => b.id === myId);
  const rules = (): P.Rules => ({ lap: snap!.lap, pass: !!settings.pass, bump: !!settings.bump, catchUp: !!settings.catchUp });
  const clock = () => (snap ? snap.clock + performance.now() / 1000 - arrived : 0);
  const editing = () => snap?.phase === 'edit' && snap.editor === myId && snap.used < settings.strokes;
  const passing = (st: C.Stroke) => !!settings.pass && st.by === myId && st.lap === snap!.lap && (st.kind === 'hedge' || st.kind === 'log' || st.kind === 'mud' || st.kind === 'ice');

  function view(m: G.View, own: { ack: number }) {
    const was = snap;
    if (m.strokes) strokes = m.strokes;
    if (m.strokes || was?.course !== m.course) course = C.build(courses[m.course], strokes);
    snap = m; arrived = performance.now() / 1000;
    if (was?.phase !== m.phase) {
      pts = []; down = 0; puffs = []; watching = 0; beeped = 9; if (m.phase === 'grid') downs.clear();
      if (m.phase === 'grid') { ahead.off.clear(); const b = m.birds.find(q => q.id === myId); camX = course.middle(C.START); camY = b && b.life !== 'out' ? b.y : C.START; }
      if (m.phase === 'edit') { lookY = 50; }
      if (m.phase === 'race' && was) A.effect(S.go, m.clock);
    }
    ahead.snap(course, m.birds, m.t, own.ack, rules(), m.phase === 'race');
    if (m.phase !== 'race') ahead.off.clear();
    if (m.phase === 'grid' && Math.ceil(m.left) < beeped && m.left <= 3) { beeped = Math.ceil(m.left); A.effect(S.tick, m.clock); }
    for (const e of m.events) event(e);
    hud(m);
  }

  // ---- racing ----
  function tick() {
    const k = read();
    owed = Math.max(0, owed - TICK);
    for (const side of touches.values()) { if (side === 0) k.a = true; else k.dx = side; }
    const press = k.a && !wasA;
    wasA = k.a;
    if (!snap) return;
    if (snap.phase === 'race' || snap.phase === 'grid') {
      // The server never answers a spectator, so nothing of theirs waits to be used.
      const c = { dx: k.dx, dy: k.dy, f: k.a }, run = ctx.spectating ? { ...c, seq: 0 } : ahead.send(c);
      ctx.send({ a: 'run', ...run } satisfies G.Input);
      if (snap.phase === 'race') for (const h of ahead.tick(course, run, rules())) if (h.id === myId && h.e === 'flap') feel(h);
    }
    const mine = me();
    if (snap.phase === 'edit') {
      if (snap.editor === myId) pan = k.dx || k.dy;
      if (editing()) share();
    }
    // Space is a cluck whenever there is nothing to flap over.
    if (press && (snap.phase !== 'race' || mine?.life !== 'run')) ctx.send({ a: 'cluck' } satisfies G.Input);
    if (k.dx && k.dx !== wasX && mine?.life !== 'run') {
      const rest = racing().filter(b => b.life === 'run'), i = rest.findIndex(b => b.id === watching);
      if (rest.length) watching = rest[(i + k.dx + rest.length) % rest.length].id;
    }
    wasX = k.dx;
  }
  // On a touch screen: the sides steer, the middle flaps.
  // Keeps iOS from selecting text or showing its magnifier under a held finger.
  cv.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false, signal });
  cv.addEventListener('pointerdown', e => {
    if (editing()) return startStroke(e);
    if (e.pointerType !== 'touch') return;
    const r = cv.getBoundingClientRect(), f = (e.clientX - r.left) / r.width;
    touches.set(e.pointerId, f < 0.33 ? -1 : f > 0.67 ? 1 : 0);
  }, { signal });
  for (const n of ['pointerup', 'pointercancel'] as const) addEventListener(n, e => { touches.delete(e.pointerId); if (n === 'pointerup') endStroke(e); else if (e.pointerId === down) { pts = []; down = 0; } }, { signal });

  // ---- editing ----
  const toHill = (e: { clientX: number; clientY: number }): C.Pt => {
    const r = cv.getBoundingClientRect(), d = cv.width / r.width;
    return [((e.clientY - r.top) * d - cv.height / 2) / scale + course.middle(lookY), ((e.clientX - r.left) * d - cv.width / 2) / scale + lookY];
  };
  const tidy = ([x, y]: C.Pt): C.Pt => [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
  function startStroke(e: PointerEvent) {
    if (e.button !== 0 || down) { pts = []; down = 0; return; } // a second finger or button calls it off
    const p = toHill(e);
    if (jump(e)) return;
    if (!E.drawable(course, ...p)) { flash = { text: 'Draw on the run, away from the start and the finish.', at: performance.now() / 1000 }; return; }
    down = e.pointerId; pts = [tidy(p)]; bad = false;
  }
  cv.addEventListener('pointermove', e => {
    if (!editing()) return;
    const [x, y] = toHill(e);
    cursor = { x, y };
    if (e.pointerId !== down || !pts.length) return;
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
  }, { signal });
  function endStroke(e: PointerEvent) {
    if (e.pointerId !== down) return;
    down = 0;
    const s = editing() ? E.clean(course, brush, pts) : null, at = performance.now() / 1000;
    if (bad) flash = { text: 'That would block the hill.', at };
    else if (s) ctx.send({ a: 'place', lap: snap!.lap, brush, pts: pts as [number, number][] } satisfies G.Input);
    else if (pts.length) flash = { text: 'Drag to draw a longer line.', at };
    pts = []; bad = false;
  }
  cv.addEventListener('wheel', e => { if (snap?.phase === 'edit' && snap.editor === myId) { e.preventDefault(); lookTo(lookY + (e.deltaY + e.deltaX) * 0.06); } }, { signal, passive: false });
  cv.addEventListener('contextmenu', e => { if (snap?.phase === 'edit') { e.preventDefault(); pts = []; down = 0; } }, { signal });
  addEventListener('keydown', e => {
    if (!editing() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = Number(e.key);
    if (E.BRUSHES[n - 1]) { brush = E.BRUSHES[n - 1]; pts = []; down = 0; toolbar(); }
  }, { signal });
  function lookTo(y: number) { lookY = Math.max(10, Math.min(course.length - 5, y)); }
  /** The strip of hill along the bottom. A click there goes straight to that part. */
  function jump(e: PointerEvent): boolean {
    const r = cv.getBoundingClientRect(), f = (e.clientX - r.left) / r.width;
    if (e.clientY < r.bottom - 34) return false;
    lookTo(((f - 0.05) / 0.9) * course.length);
    return true;
  }
  function share() {
    const now = performance.now();
    if (now - sentDraft < 50) return;
    sentDraft = now;
    ctx.send({ a: 'draft', brush, pts: pts as [number, number][], x: Math.round(cursor.x * 10) / 10, y: Math.round(lookY * 10) / 10 } satisfies G.Input);
  }
  let toolKey = '';
  function toolbar() {
    const show = snap?.phase === 'edit' && snap.editor === myId && snap.left > 0;
    tools.hidden = !show;
    if (!show) return;
    const key = `${brush},${snap!.used},${snap!.lap}`;
    if (key === toolKey) return;
    toolKey = key;
    const button = (label: (Node | string)[], run: () => void, off = false) => { const b = el('button', '', ...label) as HTMLButtonElement; b.disabled = off; b.onclick = () => { b.blur(); run(); }; return b; };
    tools.replaceChildren(...E.BRUSHES.map((k, i) => {
      const b = button([el('kbd', '', String(i + 1)), G.BRUSH[k][0]], () => { brush = k; toolbar(); }, snap!.used >= settings.strokes);
      b.setAttribute('aria-pressed', String(k === brush)); b.title = G.BRUSH[k][1];
      return b;
    }), button(['Undo'], () => ctx.send({ a: 'undo', lap: snap!.lap } satisfies G.Input), !snap!.used), button(['Done'], () => ctx.send({ a: 'done', lap: snap!.lap } satisfies G.Input), !snap!.used));
  }

  // ---- words ----
  function hud(m: G.View) {
    const t = Math.ceil(m.left), solo = m.players.length === 1, mine = m.birds.find(b => b.id === myId);
    ctx.clock(m.phase === 'over' ? '' : m.phase === 'edit' ? `Editing 0:${String(t).padStart(2, '0')}` : `Lap ${m.lap} of ${m.laps}${m.phase === 'race' && m.rush ? ` · Hurry! ${t}` : ''}`);
    ctx.marks(new Map(m.players.map(p => {
      const b = m.birds.find(q => q.id === p.id);
      return [p.id, { out: m.phase === 'race' && b?.life === 'out', note: [m.phase === 'edit' && p.id === m.editor ? 'editing' : '', m.phase === 'race' && b?.life === 'in' ? 'down!' : '', solo ? (p.best ? `best ${p.best.toFixed(1)}s` : '') : `${p.score} pts`].filter(Boolean).join(', ') }];
    })));
    ctx.banner(m.phase === 'grid' && m.left <= 3 ? String(Math.max(1, t)) : m.phase === 'race' && m.t < 0.8 ? 'GO!' : '');
    const double = m.lap === m.laps && !solo;
    intro.hidden = m.phase !== 'grid' || m.left <= 3;
    if (!intro.hidden && intro.dataset.lap !== String(m.lap)) {
      intro.dataset.lap = String(m.lap);
      intro.replaceChildren(el('b', '', m.lap === 1 ? course.def.name : double ? 'Last lap!' : `Lap ${m.lap}`), el('p', '', m.lap === 1 ? course.def.tip : double ? 'Points count double.' : m.editor ? `Redrawn by ${who(m.editor)}` : 'Redrawn by the farmer'));
    }
    const drawing = m.phase === 'edit' && m.editor === myId;
    note.hidden = m.phase !== 'edit';
    if (!note.hidden) {
      const fresh = performance.now() / 1000 - flash.at < 1.8 ? flash.text : '', leftover = settings.strokes - m.used, brushNow = drawing ? brush : m.draft?.brush;
      note.textContent = fresh || (drawing ? (leftover ? `${G.BRUSH[brush][1]} ${leftover} ${leftover === 1 ? 'edit' : 'edits'} left.` : 'All drawn. Undo, or Done to race.')
        : `${who(m.editor)} ${m.editor ? 'is redrawing the hill' : 'is out with the tractor'}${brushNow && m.editor && leftover ? `: ${G.BRUSH[brushNow][0].toLowerCase()}` : ''}`);
    }
    toolbar();
    ctx.hint(ctx.spectating ? (m.phase === 'race' && racing().filter(b => b.life === 'run').length > 1 ? `Watching ${who(watching)}. ${touch ? 'Tap the sides' : 'Left and right'} to change who you watch.` : '') : m.phase === 'edit' ? drawing ? 'Drag to draw. Scroll, arrows or the strip below move along the hill. 1 to 7 change brush, right-click cancels.' : 'Space to cluck at them.'
      : m.phase === 'race' && mine?.life === 'in' ? 'You are down. Left and right change who you watch. Space clucks.'
      : m.phase === 'race' && mine?.life !== 'run' ? 'You are in from the next lap.'
      : m.phase === 'race' || m.phase === 'grid' ? (touch ? 'Hold the sides to steer. Tap the middle to flap.' : 'A/D steer, W tucks for speed, S brakes, Space flaps (hold to glide).') : '');
    const place = racing().findIndex(b => b.id === myId) + 1;
    rank.hidden = m.phase !== 'race' || !place || solo;
    if (!rank.hidden) { const n = nth(place); rank.replaceChildren(n.slice(0, -2), el('small', '', n.slice(-2))); }
    card.hidden = m.phase !== 'card' && m.phase !== 'over';
    if (!card.hidden) standings(m);
  }
  const racing = () => ahead.birds.filter(b => b.life !== 'out').sort((a, b) => finishedAt(a) - finishedAt(b) || b.y - a.y);
  const downs = new Map<number, number>();
  const finishedAt = (b: Ran) => (b.life === 'in' ? downs.get(b.id) ?? 0 : 1e6);
  function standings(m: G.View) {
    const key = `${m.phase},${m.lap},${m.players.map(p => [p.id, p.score, who(p.id)]).join()},${m.editor}`;
    if (key === cardKey) return;
    cardKey = key;
    const solo = m.players.length === 1, row = (...c: HTMLElement[]) => el('tr', '', ...c);
    card.replaceChildren(el('h2', '', m.phase === 'over' ? 'Final pecking order' : `Lap ${m.lap}`), el('table', '', ...m.players.map(p => {
      const dot = el('i', ''); dot.style.background = COLORS[p.color];
      const r = row(el('th', '', dot, who(p.id)), el('td', '', !p.place ? '' : p.time ? `${p.time.toFixed(1)}s` : 'still up there'), ...(solo ? [el('td', 'score', p.best ? `best ${p.best.toFixed(1)}s` : '')] : [el('td', '', p.place ? nth(p.place) : ''), el('td', 'gain', p.gain ? `+${p.gain}` : ''), el('td', 'score', String(p.score))]));
      if (m.phase === 'card' && p.id === m.editor) r.className = 'last';
      return r;
    })), el('p', '', m.phase === 'over' ? '' : m.editor === myId ? (solo ? 'Now redraw the hill.' : 'You are last, so the hill is yours to redraw.') : `${who(m.editor)} redraws the hill.`));
  }

  // ---- events ----
  const pan2 = (x: number) => Math.max(-1, Math.min(1, (x - camX) / 10));
  function burst(x: number, y: number, z: number, cs: string[], n: number, v: number) {
    if (still) return;
    const at = performance.now() / 1000;
    for (let i = 0; i < n; i++) { const a = Math.random() * 7; bits.push({ x, y, z, vx: Math.cos(a) * v * Math.random(), vy: Math.sin(a) * v * Math.random(), vz: 1 + Math.random() * v, at, c: cs[i % cs.length], r: 0.06 + Math.random() * 0.08 }); }
  }
  /** Our own flaps are heard and seen at once, not when the server agrees. */
  function feel(h: P.Hit) { A.effect(S.flap, clock(), pan2(h.x)); }
  function event(e: G.GameEvent) {
    const now = performance.now() / 1000, t = snap!.clock;
    if (e.e === 'cluck') { clucks.set(e.id, now); A.effect(S.cluck(e.id), t); return; }
    if (e.e === 'drew') { A.effect(S.drew(e.brush), t); ctx.feed(`${who(e.by)} ${e.brush === 'rake' ? 'raked the hill' : `drew ${({ hedge: 'a hedge', log: 'a log', mud: 'some mud', ice: 'some ice', gale: 'a gale', ramp: 'a ramp' })[e.brush]}`}`); return; }
    if (!('x' in e)) { if (e.e === 'refused' && snap!.editor === myId) { flash = { text: 'That can\'t go there.', at: now }; A.effect(S.refused, t); } return; }
    const mine = e.id === myId || ('by' in e && e.by === myId), near = mine || Math.abs(e.y - camY) < 45, p = pan2(e.x), say = (text: string, c: string) => puffs.push({ text, x: e.x, y: e.y, z: 1.6, at: now, c });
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
    else if (e.e === 'peck') { A.effect(S.peck, t, p); A.effect(S.squawk(e.id), t, p); burst(e.x, e.y, 0.7, [color(e.id), '#fff6e0'], 8, 3); say('Peck!', '#ffd34d'); if (mine) ctx.feed(`${who(e.by!)} pecked ${who(e.id)}`); }
    else if (e.e === 'squash') { A.effect(S.squash, t, p); burst(e.x, e.y, 0.4, [color(e.id)], 8, 3); say('Squash!', '#ffb0a0'); if (mine) ctx.feed(`${who(e.by!)} landed on ${who(e.id)}`); }
    else if (e.e === 'trip') { A.effect(S.trip, t, p); burst(e.x, e.y, 0.4, [color(e.id), '#c98a5e'], 7, 3); }
    else if (e.e === 'bale') { A.effect(S.thud, t, p); burst(e.x, e.y, 0.5, ['#e8bd55', color(e.id)], 12, 4); }
    else if (e.e === 'thud') { if (mine || Math.abs(e.y - camY) < 15) A.effect(S.thud, t, p); if (mine && !still) shake = 0.18; }
    else if (e.e === 'bump') { if (mine) A.effect(S.cluck(e.id, 0.08), t, p); }
    else if (e.e === 'rescue') { A.effect(S.rescue, t, p); if (mine) say('Unstuck!', '#c4ecfb'); }
    if (e.id === myId && (e.e === 'peck' || e.e === 'squash' || e.e === 'trip' || e.e === 'bale') && !still) shake = 0.22;
  }

  // ---- drawing ----
  function label(text: string, x: number, y: number, px: number, c: string, font = 'Bricolage Grotesque') {
    g.font = `700 ${px}px "${font}"`; g.textAlign = 'center'; g.lineJoin = 'round';
    g.lineWidth = Math.max(3, px * 0.25); g.strokeStyle = INK; g.fillStyle = c;
    g.strokeText(text, x, y); g.fillText(text, x, y);
  }
  function frame(now: number, dt: number) {
    const { w, h } = fit(g), dpr = w / cv.clientWidth || 1;
    if (!snap) return;
    ahead.fade(dt);
    if (snap.phase === 'edit') return map(w, h, dpr, now, dt);
    // Frames rarely line up with ticks. Each bird carries on at its own speed for the time between.
    owed = Math.min(TICK, owed + dt);
    const on = snap.phase === 'race' ? owed : 0;
    const shown = ahead.birds.filter(b => b.life !== 'out').map(b => { const o = ahead.off.get(b.id); return { b, x: b.x + b.vx * on + (o?.x ?? 0), y: b.y + b.vy * on + (o?.y ?? 0), z: Math.max(0, b.z + (o?.z ?? 0)) }; });
    const mine = shown.find(s => s.b.id === myId);
    let focus = mine;
    if (snap.phase === 'race' && mine?.b.life !== 'run') {
      const rest = racing().filter(b => b.life === 'run');
      if (!rest.some(b => b.id === watching)) watching = rest[0]?.id ?? 0;
      focus = shown.find(s => s.b.id === watching) ?? mine;
    }
    const tx = focus?.x ?? course.middle(camY), ty = focus ? Math.min(focus.y, course.length + 5) : C.START;
    const follow = 1 - Math.exp(-dt * 9), jumpTo = Math.abs(ty - camY) > 25;
    camX = jumpTo ? tx : camX + (tx * 0.85 + course.middle(ty + 8) * 0.15 - camX) * follow;
    camY = jumpTo ? ty : camY + (ty - camY) * (1 - Math.exp(-dt * 22));
    shake = Math.max(0, shake - dt);
    const eye = chaseEye(course, w, h, camX + (Math.random() - 0.5) * shake, camY);
    const s: Scene = { g, course, eye, y0: camY - 6, y1: Math.min(camY + 85, course.length + 60), flat: false, now, still };
    paintGround(s, w, h);
    paintStrokes(s, strokes, passing);
    for (const { b, x, y } of shown) if (b.life === 'run' && snap.phase === 'race' && !still) wake(s, b, x, y);
    const things = standing(s, strokes, ahead.t, passing);
    for (const q of shown) things.push({ y: q.y, draw: () => bird(s, q.b, q.x, q.y, q.z, now, dt) });
    things.sort((a, b) => b.y - a.y);
    for (const t of things) t.draw();
    effects(s, now, dt);
    for (const { b, x, y, z } of shown) {
      const p = eye(x, y, z + 1.55), c = clucks.get(b.id);
      if (!p || y < camY - 4 || y > camY + 60) continue;
      if (b.id !== myId) label(who(b.id), p.x, p.y, Math.max(11 * dpr, Math.min(17 * dpr, p.k * 0.34)), '#fff');
      if (c && now - c < 0.9) label('Cluck!', p.x, p.y - 18 * dpr, 18 * dpr, '#ffd34d', 'Bagel Fat One');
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
    const draft = ahead.birds.some(o => o.id !== b.id && o.life === 'run' && o.y - b.y > 1 && o.y - b.y < 7 && Math.abs(o.x - b.x) < 1);
    if (draft && b.vy > 8) for (const l of [-0.6, 0.6]) {
      const p = s.eye(x + l, y - 0.4, 0.4), q = s.eye(x + l, y + 1.6, 0.4);
      if (p && q) { g.strokeStyle = '#ffffffb0'; g.lineWidth = Math.max(1, p.k * 0.05); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
    }
    if (b.z <= 0 && b.vy > 6 && Math.random() < 0.18) bits.push({ x: x + (Math.random() - 0.5) * 0.4, y: y - 0.3, z: 0.1, vx: 0, vy: b.vy * 0.2, vz: 1 + Math.random(), at: performance.now() / 1000 - 0.3, c: '#fff3dc', r: 0.07 });
  }
  function effects(s: Scene, now: number, dt: number) {
    bits = bits.filter(b => now - b.at < 0.9);
    for (const b of bits) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.vz -= 7 * dt; b.z = Math.max(0.03, b.z + b.vz * dt);
      const p = s.eye(b.x, b.y, b.z);
      if (p) { g.globalAlpha = 1 - (now - b.at) / 0.9; g.fillStyle = b.c; g.beginPath(); g.ellipse(p.x, p.y, p.k * b.r * 1.5, p.k * b.r, b.at * 9 + now * 5, 0, 7); g.fill(); }
    }
    puffs = puffs.filter(p => now - p.at < 0.9);
    for (const f of puffs) { const p = s.eye(f.x, f.y, f.z + (still ? 0 : (now - f.at) * 1.2)); if (p) { g.globalAlpha = 1 - (now - f.at) / 0.9; label(f.text, p.x, p.y, Math.min(60, p.k * 0.6), f.c, 'Bagel Fat One'); } }
    g.globalAlpha = 1;
  }
  /** Who is coming up behind, out of sight. */
  function behind(shown: { b: Ran; x: number; y: number }[], w: number, h: number, dpr: number, y: number | null, eye: ReturnType<typeof chaseEye>) {
    if (y === null) return;
    for (const s of shown) {
      const gap = y - s.y, p = eye(s.x, camY - 3, 0);
      if (s.b.life !== 'run' || s.b.id === myId || gap < 4.5 || gap > 16 || !p) continue;
      const x = Math.max(20 * dpr, Math.min(w - 20 * dpr, p.x)), r = (9 - gap * 0.3) * dpr;
      g.fillStyle = color(s.b.id); g.strokeStyle = INK; g.lineWidth = 3 * dpr;
      g.beginPath(); g.moveTo(x, h - r * 3); g.lineTo(x + r, h - r * 1.2); g.lineTo(x - r, h - r * 1.2); g.closePath(); g.stroke(); g.fill();
    }
  }
  function progress(w: number, h: number, dpr: number) {
    const x = 22 * dpr, top = h * 0.12, len = h * 0.72, at = (y: number) => top + len * (1 - Math.max(0, Math.min(1, y / course.length)));
    g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 10 * dpr; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + len); g.stroke();
    g.strokeStyle = '#ffeed2'; g.lineWidth = 5 * dpr; g.stroke();
    for (const st of strokes) if (st.by && st.lap === snap!.lap) { g.fillStyle = '#d9304c'; g.fillRect(x - 6 * dpr, at(st.pts[0][1]) - 2 * dpr, 12 * dpr, 4 * dpr); }
    for (const b of [...ahead.birds].sort((a, c) => +(a.id === myId) - +(c.id === myId))) if (b.life !== 'out') {
      g.beginPath(); g.arc(x, at(b.y), (b.id === myId ? 8 : 6) * dpr, 0, 7); g.fillStyle = color(b.id); g.fill(); g.strokeStyle = b.id === myId ? '#fff' : INK; g.lineWidth = 2.5 * dpr; g.stroke();
    }
  }
  // ---- the hill from above, while it is redrawn ----
  function map(w: number, h: number, dpr: number, now: number, dt: number) {
    const v = snap!, mine = v.editor === myId;
    if (mine) { if (pan) lookTo(lookY + pan * dt * 55); }
    else if (v.draft) lookY += (v.draft.y - lookY) * (1 - Math.exp(-dt * 8));
    else if (!v.editor) { const st = strokes.at(-1); if (st?.lap === v.lap + 1) lookY += (st.pts[0][1] - lookY) * (1 - Math.exp(-dt * 5)); }
    scale = Math.min(h / WIDE, Math.max(w / 110, h / 46));
    const mid = course.middle(lookY), s: Scene = { g, course, eye: mapEye(w, h, mid, lookY, scale), y0: lookY - w / scale / 2 - 2, y1: lookY + w / scale / 2 + 2, flat: true, now, still };
    paintGround(s, w, h);
    const fresh = (st: C.Stroke) => st.lap === v.lap + 1;
    paintStrokes(s, strokes, () => false);
    for (const t of standing(s, strokes, v.time, () => false)) t.draw();
    // Where drawing is off limits.
    for (const [a, b] of [[-20, C.SAFE_START], [course.length - C.SAFE_END, course.length + 40]]) {
      const p = s.eye(mid, a, 0)!, q = s.eye(mid, b, 0)!;
      g.fillStyle = '#33202a66'; g.fillRect(p.x, 0, q.x - p.x, h);
    }
    for (const st of strokes) if (fresh(st)) { const p = s.eye(...st.pts[Math.floor(st.pts.length / 2)], 2.2)!; label('New', p.x, p.y, 15 * dpr, '#ffd34d', 'Bagel Fat One'); }
    if (mine) {
      paintDraft(s, brush, pts, bad);
      if (editing()) {
        const p = s.eye(cursor.x, cursor.y, 0)!, left = 1 - E.lengthOf(pts) / E.REACH[brush], r = (brush === 'rake' ? E.RAKE : C.WIDTH[brush]) * scale;
        g.strokeStyle = INK; g.lineWidth = 5 * dpr; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.stroke();
        g.strokeStyle = '#fff'; g.lineWidth = 2.5 * dpr; g.beginPath(); g.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, left)); g.stroke();
      }
    } else if (v.draft) paintDraft(s, v.draft.brush, v.draft.pts, false);
    // The whole hill along the bottom.
    const bar = 34 * dpr, x0 = w * 0.05, len = w * 0.9, at = (y: number) => x0 + len * Math.max(0, Math.min(1, y / course.length));
    g.fillStyle = '#33202ae0'; g.fillRect(0, h - bar, w, bar);
    g.lineCap = 'round'; g.strokeStyle = '#ffeed2'; g.lineWidth = 7 * dpr; g.beginPath(); g.moveTo(x0, h - bar / 2); g.lineTo(x0 + len, h - bar / 2); g.stroke();
    for (const st of strokes) { g.fillStyle = fresh(st) ? '#d9304c' : '#9b7a63'; g.fillRect(at(st.pts[0][1]) - 2 * dpr, h - bar / 2 - 5 * dpr, 4 * dpr, 10 * dpr); }
    const span = w / scale; g.strokeStyle = '#f0a04b'; g.lineWidth = 3 * dpr;
    g.strokeRect(at(lookY - span / 2), h - bar + 4 * dpr, at(lookY + span / 2) - at(lookY - span / 2), bar - 8 * dpr);
    const loud = [...clucks].filter(([, t]) => now - t < 0.9);
    loud.forEach(([id], i) => { g.textAlign = 'center'; label(`${who(id)}: Cluck!`, w / 2, h - bar - (16 + i * 22) * dpr, 16 * dpr, color(id)); });
  }
  return { view, tick, frame };
}

export const peckingOrder: ClientGame = { info: G.INFO, art, tutorial, open };
