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
import { controls } from '../../shared/client/controls.ts';
import { fit, pen } from '../../shared/client/draw.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const BAD: Record<Exclude<G.Outcome, 'delivered'>, string> = { ruined: 'Ruined!', late: 'Too late!' };
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
/** Anything bigger than this jumps instead of gliding. */
const JUMP = 2.5;

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.setAttribute('aria-label', 'Moving job');
  const intro = el('div', 'dw-intro'), card = el('div', 'dw-card'), bar = el('div', 'dw-hp'), hpName = el('b', ''), hpFill = el('i', ''), hpText = el('span', '');
  bar.append(hpName, el('div', '', hpFill), hpText);
  intro.hidden = card.hidden = true;
  ctx.stage.append(cv, bar, intro, card);
  const { disc, ring } = pen(g), read = controls(signal);
  const still = document.createElement('canvas'), sg = still.getContext('2d')!;
  let stillKey = '', snap: G.View | null = null, course = P.compile(levels[0]);
  // What is on screen: the server's last word, run forward by this player's inputs it hasn't seen yet.
  let sim: P.World | null = null, ticked = 0, jobKey = '', cardKey = '', introKey = '', lastTick = 0, lastCreak = 0;
  let seq = 0, presses = 0, applied = 0, held = false, pending: G.Input[] = [];
  let off = { x: 0, y: 0, a: 0 };
  const offs = new Map<number, { x: number; y: number }>(), faces = new Map<number, number>(), steps = new Map<number, number>();
  let bits: { x: number; y: number; vx: number; vy: number; at: number; r: number; c: string }[] = [], words: { text: string; x: number; y: number; at: number; c: string }[] = [], shake = 0;

  const who = (id: number) => ctx.players().find(p => p.id === id)?.name ?? 'Someone';
  const me = () => sim?.movers.find(m => m.id === myId);

  function act(w: P.World, i: G.Input) {
    const m = w.movers.find(q => q.id === myId);
    if (m && !m.away) {
      m.dx = i.dx; m.dy = i.dy;
      if (i.g !== applied) P.grab(course, w, m);
    }
    applied = i.g;
    P.step(course, w, TICK);
  }
  function view(m: G.View, own: G.Own) {
    const now = performance.now() / 1000, key = `${m.job},${m.attempt}`, before = key === jobKey ? sim : null, phaseBefore = snap?.phase;
    snap = m;
    if (key !== jobKey) { jobKey = key; course = P.compile(levels[m.jobs[m.job]]); bits = []; words = []; offs.clear(); off = { x: 0, y: 0, a: 0 }; }
    pending = pending.filter(i => i.seq > own.ack);
    const w = P.copy(m.world);
    applied = own.g;
    if (m.phase === 'play') for (const i of pending) act(w, i); else pending = [];
    if (before) {
      // Any surprise is hidden in an offset that melts away.
      off = { x: off.x + before.load.x - w.load.x, y: off.y + before.load.y - w.load.y, a: off.a + before.load.a - w.load.a };
      if (Math.hypot(off.x, off.y) > JUMP || Math.abs(off.a) > 2) off = { x: 0, y: 0, a: 0 };
      for (const q of w.movers) {
        const b = before.movers.find(o => o.id === q.id), o = offs.get(q.id) ?? { x: 0, y: 0 };
        if (!b) continue;
        o.x += b.x - q.x; o.y += b.y - q.y;
        offs.set(q.id, Math.hypot(o.x, o.y) > JUMP ? { x: 0, y: 0 } : o);
      }
    }
    sim = w; ticked = now;
    for (const e of m.events) show(e, m);
    if (phaseBefore === 'intro' && m.phase === 'play') A.effect(S.start, m.clock);
    if (phaseBefore === 'play' && m.phase !== 'play') ended(m);
    hud(m);
  }

  function tick() {
    const k = read();
    if (!snap || !sim || snap.phase !== 'play') { held = k.a; return; }
    if (k.a && !held) presses++;
    held = k.a;
    const i: G.Input = { seq: ++seq, dx: k.dx, dy: k.dy, g: presses };
    ctx.send(i);
    if (!ctx.spectating) pending.push(i); // the server never answers a spectator
    if (pending.length > 60) pending.shift();
    act(sim, i);
    ticked = performance.now() / 1000;
    const m = me();
    if (m && m.strain > 0.7 && ticked - lastCreak > 0.55) { lastCreak = ticked; A.effect(S.creak(m.strain), snap.clock); }
  }

  // ---- what happened ----
  const pan = (x: number) => x / course.W * 2 - 1;
  function show(e: G.View['events'][number], m: G.View) {
    const now = performance.now() / 1000, c = m.clock;
    if (e.e === 'bump') {
      A.effect(S.bump(course.level.load, e.v), c, pan(e.x));
      if (!reduced) shake = Math.max(shake, Math.min(0.3, e.v * 0.07));
      const n = Math.min(26, 5 + e.v * 5);
      for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = 1 + Math.random() * 3; bits.push({ x: e.x, y: e.y, vx: Math.cos(a) * v + e.nx * 2, vy: Math.sin(a) * v + e.ny * 2, at: now, r: 0.05 + Math.random() * 0.1, c: ['#fff', '#f2c230', HIVIS][i % 3] }); }
      const lost = Math.round(e.damage ?? 0);
      if (lost) words.push({ text: `−${lost}%`, x: e.x, y: e.y, at: now, c: '#ff5a43' });
      return;
    }
    const p = m.world.movers.find(q => q.id === e.id), x = p ? pan(p.x) : 0;
    if (e.e === 'grab') A.effect(S.grab, c, x);
    else if (e.e === 'drop') A.effect(S.drop, c, x);
    else if (e.e === 'miss') { if (e.id === myId) { A.effect(S.miss, c, x); if (p) words.push({ text: p.stun > 0 ? 'Dizzy!' : 'Too far', x: p.x, y: p.y - 0.4, at: now, c: PAPER }); } }
    else {
      A.effect(e.e === 'flat' ? S.flat : S.knock, c, x);
      if (p) words.push({ text: e.e === 'flat' ? 'Squash!' : 'Bonk!', x: p.x, y: p.y - 0.4, at: now, c: '#ffe14d' });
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
    ctx.clock(playing ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : `Job ${m.job + 1} of ${m.jobs.length}`);
    if (playing && t <= 10 && t !== lastTick) A.effect(S.tick, m.clock);
    lastTick = t;
    ctx.marks(new Map(ctx.players().map(p => [p.id, { out: !m.world.movers.some(q => q.id === p.id), note: m.world.movers.some(q => q.id === p.id) ? '' : 'watching' }])));
    const set = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
    set(hpName, course.load.name); set(hpText, `${Math.ceil(m.hp)}%`);
    hpFill.style.width = `${m.hp}%`; hpFill.className = m.hp > 60 ? '' : m.hp > 30 ? 'worn' : 'bad';
    bar.hidden = !playing;
    ctx.banner('');
    const extra = ctx.players().filter(p => p.connected).length > G.CREW;
    if (m.phase === 'over') ctx.hint(extra ? `Dead Weight fits ${G.CREW} players, so a rematch has to wait for someone to leave` : '');
    else if (ctx.spectating) ctx.hint('');
    else if (!mine) ctx.hint('The crew is full, so you’re watching. You’re next if someone leaves.');
    else { const h = sim?.movers.find(q => q.id === myId)?.hold; ctx.hint(h ? 'Pull with WASD or arrows. Stand still to brake. Space lets go.' : 'Walk with WASD or arrows. Space grabs a rope next to the load.'); }
    intro.hidden = m.phase !== 'intro';
    if (!intro.hidden && introKey !== jobKey) {
      introKey = jobKey;
      const tries = m.retries >= G.FOREVER ? '' : m.retries === 0 ? ' · Last chance' : ` · ${m.retries} second ${m.retries === 1 ? 'chance' : 'chances'} left`;
      intro.replaceChildren(el('small', '', `Job ${m.job + 1} of ${m.jobs.length}${tries}`), el('b', '', L.name), el('p', '', `${course.load.name}. ${L.tip}`));
    }
    card.hidden = m.phase !== 'card' && m.phase !== 'over';
    const key = card.hidden ? '' : JSON.stringify([m.phase, m.log.length, m.retries, m.tally, ctx.players().map(p => p.name)]);
    if (key && key !== cardKey) { cardKey = key; fill(m); }
  }
  function fill(m: G.View) {
    const r = m.log.at(-1)!, won = r.outcome === 'delivered', over = m.phase === 'over';
    const kids: (Node | string)[] = [el('h3', won ? 'good' : 'bad', won ? 'Delivered!' : r.outcome === 'ruined' ? `${course.load.ruined}!`.replace('!!', '!') : BAD.late)];
    if (won) kids.push(el('p', 'stars', stars(r.stars)), el('p', '', `${r.seconds.toFixed(1)} sec + ${r.damage}% damage = ${r.score} points${r.stars < 3 ? `, three stars at ${course.level.par}` : ''}`));
    else if (!over) kids.push(el('p', '', m.retries >= G.FOREVER ? 'Everyone back to the start.' : `Using a second chance. ${m.retries - 1} left after this one.`));
    if (over) {
      const done = m.log.filter(e => e.outcome === 'delivered');
      if (m.jobs.length > 1) kids.push(el('p', '', `${done.length} of ${m.jobs.length} jobs delivered, ${done.reduce((n, e) => n + e.score, 0)} points in all`));
      const list = el('ul', 'awards');
      for (const a of G.awards(m.tally)) {
        const names = el('b', '');
        a.ids.forEach((id, i) => {
          const dot = el('i', ''); dot.style.background = COLORS[m.tally.find(t => t.id === id)?.color ?? 0];
          if (i) names.append(', ');
          names.append(dot, who(id));
        });
        list.append(el('li', '', el('small', '', a.title), names, el('span', '', a.note)));
      }
      kids.push(list);
    }
    card.replaceChildren(...kids);
  }

  // ---- drawing ----
  function frame(now: number, dt: number) {
    const { w, h } = fit(g);
    if (!snap || !sim || !w || !h) return;
    const c = course, k = Math.min(w / c.W, h / c.H), x = (w - k * c.W) / 2, y = (h - k * c.H) / 2, level = snap.jobs[snap.job];
    const key = `${level},${w},${h}`;
    if (key !== stillKey) {
      stillKey = key; still.width = w; still.height = h;
      sg.setTransform(k, 0, 0, k, x, y); paintCourse(sg, c);
    }
    g.drawImage(still, 0, 0);
    shake = Math.max(0, shake - dt);
    g.setTransform(k, 0, 0, k, x + Math.sin(now * 70) * shake * k * 0.4, y + Math.cos(now * 57) * shake * k * 0.4);
    // Screens faster than the simulation see it glide on between ticks.
    const on = snap.phase === 'play' ? Math.max(0, Math.min(TICK, now - ticked)) : 0, fade = Math.exp(-dt * 11);
    off.x *= fade; off.y *= fade; off.a *= fade;
    const s = sim.load, l = { ...s, x: s.x + s.vx * on + off.x, y: s.y + s.vy * on + off.y, a: s.a + s.w * on + off.a };
    const crew = sim.movers.map(m => {
      const o = offs.get(m.id) ?? { x: 0, y: 0 };
      o.x *= fade; o.y *= fade;
      return { ...m, x: m.x + m.vx * on + o.x, y: m.y + m.vy * on + o.y };
    });
    const hp = snap.hp, ruined = snap.phase !== 'play' && snap.phase !== 'intro' && snap.log.at(-1)?.outcome === 'ruined';
    paintBelts(g, c, sim.t);
    // The drop-off calls out when the load is getting near.
    if (P.outline(c, l).every(p => c.tile(...p) === 'D') && snap.phase === 'play') {
      g.fillStyle = `rgba(160,255,140,${0.3 + Math.sin(now * 14) * 0.15})`;
      for (let j = 0; j < c.H; j++) for (let i = 0; i < c.W; i++) if (c.tile(i, j) === 'D') g.fillRect(i, j, 1, 1);
    }
    const draw = (m: P.Mover) => {
      const v = Math.hypot(m.vx, m.vy), to = m.hold && v < 0.3 ? Math.atan2(l.y - m.y, l.x - m.x) : v > 0.3 ? Math.atan2(m.vy, m.vx) : faces.get(m.id) ?? 0;
      const was = faces.get(m.id) ?? to, turn = Math.atan2(Math.sin(to - was), Math.cos(to - was));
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
    if (shake === 0 && !reduced && Math.hypot(l.vx, l.vy) > 1.6 && Math.random() < dt * 25) { const p = P.toWorld(l, c.shape[Math.floor(Math.random() * c.shape.length)]); bits.push({ x: p[0], y: p[1], vx: -l.vx * 0.2, vy: -l.vy * 0.2, at: now, r: 0.08, c: c.tile(...p) === '~' ? '#ffffff' : '#e8dcc0' }); }
    bits = bits.filter(b => now - b.at < 0.6);
    for (const b of bits) { const f = (now - b.at) / 0.6; g.globalAlpha = 1 - f; disc(b.x + b.vx * (now - b.at), b.y + b.vy * (now - b.at), b.r, b.c); }
    g.globalAlpha = 1; g.textAlign = 'center'; g.lineJoin = 'round';
    const label = (text: string, px: number, py: number, size: number, color: string) => { g.font = `700 ${size}px "Bricolage Grotesque",sans-serif`; g.strokeStyle = INK; g.lineWidth = size * 0.3; g.strokeText(text, px, py); g.fillStyle = color; g.fillText(text, px, py); };
    const size = Math.max(0.36, 11 * (devicePixelRatio || 1) / k);
    for (const m of crew) if (!m.away) label(who(m.id), m.x, m.y - 0.6, size, m.id === myId ? '#fff' : PAPER);
    words = words.filter(q => now - q.at < 1.1);
    for (const q of words) { const f = (now - q.at) / 1.1; g.globalAlpha = Math.min(1, 2 - f * 2); label(q.text, q.x, q.y - f * 0.9, Math.max(0.7, size * 1.4), q.c); }
    g.globalAlpha = 1;
  }
  return { view, tick, frame };
}

export const deadWeight: ClientGame = { info: G.INFO, art, tutorial, open };
