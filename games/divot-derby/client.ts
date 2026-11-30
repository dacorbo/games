import './style.css';
import * as G from './rules.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { levels } from './levels/index.ts';
import { paintCourse, paintFlag, paintGround, paintPart, paintRails, upright } from './board.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { controls } from '../../shared/client/controls.ts';
import { padReader, usingPad, type Pad } from '../../shared/client/pad.ts';
import { fit, pen, shade } from '../../shared/client/draw.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';
import { Timeline } from '../../shared/client/timeline.ts';

const INK = '#2b2118', FULL_PULL = 5, MIN_POWER = 0.04, SWING = 0.12, BEHIND = 0.1;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PERK: Record<G.Perk, [name: string, note: string]> = {
  big: ['Bowling ball', 'Your next putt is huge and heavy'], magnet: ['Magnet', 'The cup pulls in your next putt'], dizzy: ['Dizzy spell', 'Everyone else aims crooked'],
};
const touch = matchMedia('(pointer: coarse)').matches;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx, settings = ctx.settings as G.Settings;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.setAttribute('aria-label', 'Mini golf hole');
  const card = el('div', 'dd-card'), taunts = el('div', 'dd-taunts'), intro = el('div', 'dd-intro');
  card.hidden = intro.hidden = true;
  G.TAUNTS.forEach((text, n) => {
    const b = el('button', '', text) as HTMLButtonElement;
    b.title = `Say it (${n + 1})`;
    b.onclick = () => { b.blur(); ctx.send({ a: 'taunt', n } satisfies G.Input); };
    taunts.append(b);
  });
  ctx.stage.append(cv, intro, card);
  if (!ctx.spectating) ctx.stage.append(taunts);
  const { disc, ring, line, pill } = pen(g), read = controls(signal), readPad = padReader(), timeline = new Timeline<G.View>();
  const still = document.createElement('canvas'), sg = still.getContext('2d')!;
  let stillKey = '', snap: G.View | null = null, course = P.compile(levels[0]);
  // On a tall screen a wide hole is turned on its side.
  let cam = { k: 1, x: 0, y: 0, turned: false };
  // Aiming: a pull away from the ball, in level units. Shots go the opposite way.
  let pull: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  let keyAim = -Math.PI / 4, keyPower = 0.5, keys = false, wasFiring = false, sent = '';
  let swing: { at: number; x: number; y: number; angle: number; power: number } | null = null;
  let bits: { x: number; y: number; vx: number; vy: number; at: number; c: string; r: number }[] = [];
  let puffs: { text: string; x: number; y: number; at: number; c: string }[] = [];
  let bubbles = new Map<number, { text: string; at: number }>(), trails = new Map<number, [number, number][]>(), sinks = new Map<number, number>();
  let hits = new Map<string, number>(), later: { at: number; run: () => void }[] = [], cardKey = '';

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? 'Someone';
  const mine = () => snap?.players.find(p => p.id === myId);
  const ready = () => { const p = mine(); return !!p && snap!.phase === 'play' && p.life === 'play' && !p.moving && sent !== `${snap!.hole},${p.strokes}`; };

  function view(m: G.View) {
    const now = performance.now() / 1000;
    if (!snap || snap.hole !== m.hole) { pull = null; swing = null; sent = ''; trails.clear(); sinks.clear(); bits = []; puffs = []; later = []; keys = false; }
    snap = m;
    course = P.compile(levels[m.holes[m.hole]]);
    timeline.push(m, now);
    // Effects wait for the balls, which are drawn a moment in the past.
    for (const e of m.events) { sound(e, m.clock); later.push({ at: now + BEHIND, run: () => show(e, performance.now() / 1000) }); }
    hud(m);
  }

  // ---- aiming ----
  const level = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect(), d = cv.width / r.width, x = ((e.clientX - r.left) * d - cam.x) / cam.k, y = ((e.clientY - r.top) * d - cam.y) / cam.k;
    return cam.turned ? { x: y, y: -x } : { x, y };
  };
  const toScreen = (c: CanvasRenderingContext2D) => (cam.turned ? c.setTransform(0, cam.k, -cam.k, 0, cam.x, cam.y) : c.setTransform(cam.k, 0, 0, cam.k, cam.x, cam.y));
  /** Draws something upright about a spot, whichever way the hole is turned. */
  const above = (x: number, y: number, draw: () => void) => { g.save(); upright(g, x, y, cam.turned); draw(); g.restore(); };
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
  addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.repeat) return;
    if (e.code === 'Escape') { pull = null; keys = false; }
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (n >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) ctx.send({ a: 'taunt', n } satisfies G.Input);
  }, { signal });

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
    ctx.send({ a: 'shot', hole: snap!.hole, strokes: p.strokes, angle, power } satisfies G.Input);
    sent = `${snap!.hole},${p.strokes}`; keys = false;
    // The putter's swing covers the trip to the server and back.
    swing = { at: performance.now() / 1000, x: p.x, y: p.y, angle, power };
  }
  function tick() {
    const k = read(), pad = readPad();
    const taunt = pad ? [pad.hit('X'), pad.hit('Y'), pad.hit('LB'), pad.hit('RB')].indexOf(true) : -1;
    if (taunt >= 0) ctx.send({ a: 'taunt', n: taunt } satisfies G.Input);
    if (!ready()) { wasFiring = k.a; return; }
    if ((k.dx || k.dy) && !pull) {
      startAim(); keyAim += k.dx * 0.028; keyPower = Math.max(0.05, Math.min(1, keyPower - k.dy * 0.012));
    }
    if (k.a && !wasFiring && keys) { const a = aim(performance.now() / 1000); if (a) fire(a); }
    wasFiring = k.a;
    if (pad && !pull) padPutt(pad);
  }
  /** Starts by pointing at the cup. */
  function startAim() {
    if (!keys) { const p = mine()!; keyAim = Math.atan2(course.level.cup[1] - p.y, course.level.cup[0] - p.x); }
    keys = true;
  }
  function padPutt(pad: Pad) {
    if (pad.hit('B')) { keys = false; return; }
    const { x, y } = pad.left, push = Math.hypot(x, y);
    // The line swings toward the stick and ignores light pushes, so letting go doesn't spoil the aim.
    if (push > 0.6) {
      startAim();
      const off = Math.atan2(y, x) - (cam.turned ? Math.PI / 2 : 0) - keyAim;
      keyAim += Math.atan2(Math.sin(off), Math.cos(off)) * 0.15;
    }
    const turn = pad.right.x + +pad.held('right') - +pad.held('left'), more = -pad.right.y + +pad.held('up') - +pad.held('down');
    if (turn || more) {
      // Mostly sideways turns and mostly up or down sets power, so one doesn't nudge the other.
      startAim();
      if (Math.abs(turn) >= Math.abs(more)) keyAim += turn * 0.016;
      else keyPower = Math.max(0.05, Math.min(1, keyPower + more * 0.012));
    }
    if (!pad.hit('A', 'RT')) return;
    const a = aim(performance.now() / 1000);
    if (a) fire(a); else startAim();
  }

  // ---- words ----
  function hud(m: G.View) {
    const me = mine(), t = Math.ceil(m.left), L = course.level;
    // A shot lost on the way to the server can be taken again.
    if (swing && performance.now() / 1000 - swing.at > 1.5 && me && sent === `${m.hole},${me.strokes}`) sent = '';
    ctx.clock(m.phase === 'play' ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}${m.rush ? ' · Hurry up!' : ''}` : `Hole ${m.hole + 1} of ${m.holes.length}`);
    const pars = m.holes.slice(0, me?.scores.length ?? 0).reduce((a, h) => a + levels[h].par, 0);
    ctx.marks(new Map(m.players.map(p => {
      const d = p.total - pars, score = !p.scores.length ? '' : settings.scoring ? `${p.total} pts` : d ? (d > 0 ? `+${d}` : `${d}`) : 'even';
      return [p.id, { out: p.life === 'failed' || p.life === 'out', note: [m.phase === 'play' ? (p.life === 'in' ? 'in!' : p.life === 'play' ? `${p.strokes}` : '') : '', score].filter(Boolean).join(', ') }];
    })));
    intro.hidden = m.phase !== 'intro';
    if (!intro.hidden) {
      const key = String(m.hole);
      if (intro.dataset.key !== key) { intro.dataset.key = key; intro.replaceChildren(el('small', '', `Hole ${m.hole + 1} of ${m.holes.length} · Par ${L.par}`), el('b', '', L.name), el('p', '', L.tip)); }
    }
    ctx.banner(m.phase === 'play' && m.left > settings.time - 0.8 ? 'Putt!' : '');
    const heckle = usingPad() ? 'X, Y, LB and RB' : 'keys 1 to 4';
    const perk = me?.perk ? `${PERK[me.perk][0]}: ${PERK[me.perk][1].toLowerCase()}. ` : '';
    ctx.hint(!me || m.phase === 'over' || m.phase === 'card' ? '' : me.life === 'out' ? 'You are in from the next hole.'
      : me.life === 'in' ? `You are in. Heckle freely: ${heckle}.` : me.life === 'failed' ? `Out of strokes. Heckle with ${heckle}.`
      : `Stroke ${me.strokes + (me.moving ? 0 : 1)} of ${settings.limit}. ` + (me.dizzy ? 'You are dizzy! Time your shot.' : perk || (usingPad() ? 'Left stick to aim, right stick for power and fine aim, A to putt.' : touch ? 'Drag back anywhere and let go.' : 'Drag back anywhere and let go. Or arrows to aim, Space to putt.')));
    taunts.hidden = m.phase === 'over' && m.left === 0;
    const showCard = m.phase === 'card' || (m.phase === 'over' && m.left > 0);
    card.hidden = !showCard;
    if (showCard) scorecard(m);
  }
  function scorecard(m: G.View) {
    const key = `${m.phase},${m.hole},${m.players.map(p => [p.id, who(p.id), p.total]).join()}`;
    if (key === cardKey) return;
    cardKey = key;
    const done = m.holes.slice(0, m.hole + 1), rows = [...m.players].sort((a, b) => a.total - b.total), best = rows[0]?.total;
    const table = el('table', ''), row = (...cells: HTMLElement[]) => el('tr', '', ...cells);
    const parRow = settings.scoring ? [] : [row(el('th', '', 'Par'), ...done.map(h => el('td', '', String(levels[h].par))), el('td', 'sum', String(done.reduce((a, h) => a + levels[h].par, 0))))];
    table.append(row(el('th', '', 'Hole'), ...done.map((_, i) => el('td', '', String(i + 1))), el('td', 'sum', 'Total')), ...parRow, ...rows.map(p => {
      const dot = el('i', ''); dot.style.background = COLORS[p.color];
      return row(el('th', p.total === best ? 'lead' : '', dot, who(p.id)), ...p.scores.map((s, i) => {
        const under = settings.scoring ? s === 1 : s < levels[done[i]]?.par;
        return el('td', under ? 'good' : '', String(s));
      }), el('td', 'sum', String(p.total)));
    }));
    card.replaceChildren(el('h2', '', m.phase === 'over' ? 'Final scores' : course.level.name), table, el('small', '', settings.scoring ? 'Points for finishing place. Lowest wins.' : 'Fewest strokes wins.'));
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
  function burst(x: number, y: number, colors: string[], n: number, speed: number, now: number) {
    if (reduced) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = speed * (0.3 + Math.random()); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, at: now, c: colors[i % colors.length], r: 0.05 + Math.random() * 0.08 }); }
  }
  function show(e: G.GameEvent, now: number) {
    const p = 'id' in e ? snap!.players.find(q => q.id === e.id) : undefined, c = COLORS[p?.color ?? 0];
    if (e.e === 'sink') {
      const name = G.scoreName(e.strokes, course.level.par);
      sinks.set(e.id, now);
      burst(e.x, e.y, [c, '#f7c531', '#fff6e0', '#e2402b'], e.strokes === 1 ? 60 : 28, e.strokes === 1 ? 6 : 4, now);
      puffs.push({ text: name, x: e.x, y: e.y - 0.6, at: now, c });
      ctx.feed(`${who(e.id)} is in with ${e.strokes}${e.first && snap!.players.length > 1 ? ', first!' : ''}`);
    } else if (e.e === 'splash') {
      burst(e.x, e.y, ['#d9f1fb', '#3f9fd8', '#8fd0f0'], 22, 3.5, now);
      puffs.push({ text: 'Splash! +1', x: e.x, y: e.y - 0.4, at: now, c: '#d9f1fb' });
      ctx.feed(`${who(e.id)} found the water`);
      trails.delete(e.id);
    } else if (e.e === 'lost') { puffs.push({ text: 'Free drop', x: e.x, y: e.y, at: now, c: '#fff6e0' }); trails.delete(e.id); }
    else if (e.e === 'bump') { hits.set(`${e.x},${e.y}`, now); burst(e.x, e.y, ['#fff6b0'], 5, 3, now); }
    else if (e.e === 'knock') burst(e.x, e.y, ['#ffffff'], Math.min(10, 2 + e.v), 2.4, now);
    else if (e.e === 'rail') { if (e.v > 6) burst(e.x, e.y, ['#fff6e0'], 3, 1.6, now); }
    else if (e.e === 'burrow') { trails.delete(e.id); burst(e.x, e.y, ['#8a5a33'], 8, 2, now); burst(e.toX, e.toY, ['#8a5a33'], 10, 2.4, now); }
    else if (e.e === 'perk') {
      if (p) puffs.push({ text: PERK[e.perk][0] + '!', x: p.x, y: p.y - 0.5, at: now, c: '#e8c8ff' });
      ctx.feed(e.perk === 'dizzy' ? `${who(e.id)} made everyone dizzy` : `${who(e.id)} got a ${PERK[e.perk][0].toLowerCase()}`);
    } else if (e.e === 'failed') { ctx.feed(`${who(e.id)} gave up`); if (p) puffs.push({ text: 'Picked up', x: p.x, y: p.y - 0.5, at: now, c: '#fff6e0' }); }
    else if (e.e === 'taunt') bubbles.set(e.id, { text: G.TAUNTS[e.n], at: now });
  }

  // ---- drawing ----
  /** Canvas spaces letters badly at sub-pixel font sizes, so text is set in real pixels. */
  function label(text: string, x: number, y: number, size: number, color: string, font = 'Bricolage Grotesque') {
    const px = cam.k;
    g.save(); g.translate(x, y); g.scale(1 / px, 1 / px);
    g.font = `700 ${Math.max(12, px * size)}px "${font}"`; g.textAlign = 'center'; g.lineJoin = 'round';
    g.lineWidth = Math.max(4, px * size * 0.24); g.strokeStyle = INK; g.fillStyle = color;
    g.strokeText(text, 0, 0); g.fillText(text, 0, 0);
    g.restore();
  }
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
    const { w, h } = fit(g);
    if (!snap) return;
    const due = later.filter(l => l.at <= now);
    later = later.filter(l => l.at > now);
    for (const l of due) l.run();
    const [x0, y0] = course.min, [x1, y1] = course.max, dpr = w / cv.clientWidth || 1;
    const pad = { x: 0.8, top: 1.9, bottom: 1 }, foot = 44 * dpr; // room for the flag above and the taunts below
    const size = (a: number, b: number) => Math.min(w / (a + pad.x * 2), (h - foot) / (b + pad.top + pad.bottom));
    const turned = size(y1 - y0, x1 - x0) > size(x1 - x0, y1 - y0) * 1.15, W = turned ? y1 - y0 : x1 - x0, H = turned ? x1 - x0 : y1 - y0, k = size(W, H);
    const left = (w - W * k) / 2, top = (h - foot - (H + pad.top + pad.bottom) * k) / 2 + pad.top * k;
    cam = { k, turned, x: turned ? left + y1 * k : left - x0 * k, y: top - (turned ? x0 : y0) * k };
    const key = [snap.holes[snap.hole], w, h].join();
    if (key !== stillKey) {
      stillKey = key; still.width = w; still.height = h;
      toScreen(sg); paintCourse(sg, course);
    }
    g.drawImage(still, 0, 0);
    toScreen(g);

    const { a: va, b: vb, f } = timeline.at(now, BEHIND), same = va.hole === vb.hole, t = same ? va.t + (vb.t - va.t) * f : vb.t;
    const shown = (p: G.PlayerView) => {
      const A0 = same ? va.players.find(q => q.id === p.id) ?? p : p, B0 = vb.players.find(q => q.id === p.id) ?? A0;
      const jump = Math.hypot(A0.x - B0.x, A0.y - B0.y) > 1.6;
      return { x: jump ? A0.x : A0.x + (B0.x - A0.x) * f, y: jump ? A0.y : A0.y + (B0.y - A0.y) * f };
    };
    paintGround(g, course, reduced ? 0 : now); paintRails(g, course);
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
      if (!reduced) tr.forEach(([tx, ty], i) => disc(tx, ty, P.BALL * (p.big ? P.BIG : 1) * (i / 14) * 0.8, shade(COLORS[p.color], 0.4).replace('rgb', 'rgba').replace(')', `,${i / 40})`)));
    }
    const mineLast = [...spots].sort((p, q) => +(p.p.id === myId) - +(q.p.id === myId));
    for (const s of mineLast) if (s.p.life === 'play' || (s.p.life === 'failed' && snap.phase === 'play')) {
      g.globalAlpha = s.p.life === 'failed' ? 0.4 : 1;
      if (s.p.id === myId && ready() && !pull && !keys) ring(s.x, s.y, 0.42 + (reduced ? 0 : Math.sin(now * 5) * 0.06), '#fff', 0.06);
      ball(s.p, s.x, s.y, now, 1);
      g.globalAlpha = 1;
    }
    for (const p of course.parts) if (p.kind !== 'goody') paintPart(g, p, t, now, p.kind === 'bumper' ? hits.get(`${p.at[0]},${p.at[1]}`) ?? -9 : -9, false, cam.turned);
    const [cx, cy] = course.level.cup;
    paintFlag(g, course.level.cup, reduced ? 0 : now, Math.min(9, ...spots.filter(s => s.p.life === 'play').map(s => Math.hypot(s.x - cx, s.y - cy))), cam.turned);

    const me = mine();
    if (me) drawAim(me, now);
    if (swing && now - swing.at < SWING * 2) {
      const u = (now - swing.at) / SWING;
      putter(swing.x, swing.y, swing.angle, u < 1 ? (0.06 + swing.power * 1.1) * (1 - u * u) : -0.1 - (u - 1) * 0.4);
    }
    for (const { p, x, y } of spots) if (p.life === 'play' && p.id !== myId) above(x, y, () => label(who(p.id), x, y - 0.42, 0.36, '#fff'));
    bits = bits.filter(b => now - b.at < 0.9);
    for (const b of bits) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 5 * dt;
      g.globalAlpha = 1 - (now - b.at) / 0.9; g.fillStyle = b.c; g.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
    g.globalAlpha = 1;
    puffs = puffs.filter(p => now - p.at < 1.6);
    puffs.forEach(p => { const u = (now - p.at) / 1.6; g.globalAlpha = Math.min(1, (1 - u) * 3); above(p.x, p.y, () => label(p.text, p.x, p.y - (reduced ? 0.4 : u * 1.1), 0.7, p.c, 'Bagel Fat One')); });
    g.globalAlpha = 1;
    for (const { p, x, y } of spots) {
      const b = bubbles.get(p.id);
      if (!b || now - b.at > 2) continue;
      const [ox, oy, lift] = p.life === 'in' ? [cx, cy, 1.7 + (p.id % 4) * 0.8] : [x, y, 0.75], size = Math.max(12, k * 0.42);
      above(ox, oy, () => {
        g.translate(ox, oy - lift); g.scale(1 / k, 1 / k);
        g.font = `700 ${size}px "Bricolage Grotesque"`; g.textAlign = 'center';
        const bw = g.measureText(b.text).width + size;
        pill(-bw / 2, -size * 1.3, bw, size * 1.7, size * 0.45, '#fff6e0', COLORS[p.color], size * 0.2);
        g.fillStyle = INK; g.fillText(b.text, 0, 0);
      });
    }
  }
  return { view, tick, frame };
}

export const divotDerby: ClientGame = { info: G.INFO, art, tutorial, open };
