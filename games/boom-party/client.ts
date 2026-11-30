import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { INK, paintBomb, paintCrate, paintSteel, paintTank } from './board.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import { LEAD } from '../../shared/music.ts';
import * as A from '../../shared/client/audio.ts';
import { replaying } from '../../shared/client/replay.ts';
import { hash, pen, shade } from '../../shared/client/draw.ts';
import { Timeline } from '../../shared/client/timeline.ts';
import { Particles, Shake } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { glideAngle, mixAngle, mixPoint } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { labelAt } from '../../kit/canvas/text.ts';
import { View, fitWorld, within } from '../../kit/canvas/view.ts';
import { mmss, plural } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, aim, aimAngle, button, stick, type Aim } from '../../kit/input/actions.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { pointIn } from '../../kit/input/pointer.ts';
import { Predictor, type Sent } from '../../kit/net/predictor.ts';
import { Smooth } from '../../kit/net/smooth.ts';
import { isRobot, robotName } from '../../kit/robots.ts';
import { el } from '../../kit/ui/dom.ts';

const TOUCH_CELL = 14; // page pixels a square keeps on a touch screen; if the map won't fit, the view follows the tank
const RED = '#e2402b';
const DELAY = 0.07; // how far in the past other tanks are drawn: views come every 1/30 s, so one can be a little late
const EDGE = 2.2; // squares kept around the map, for the rim
type SeenPlayer = G.PlayerView & { name: string; connected: boolean };
type Seen = Omit<G.View, 'players'> & { players: SeenPlayer[] };

// Settings were saved under this key back when this was the only game.
try {
  const old = localStorage.getItem('settings');
  if (old !== null) { localStorage.setItem('settings:' + G.INFO.id, old); localStorage.removeItem('settings'); }
} catch { /* private mode */ }

/** What we did in a tick, to do again on top of what the server says. */
type Done = { dx: number; dy: number; fired: boolean };

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId } = ctx, settings = G.inEffect(ctx.settings);
  let grid = G.makeGrid(0, 0), map: number[] = [], snap: Seen | null = null, gasDist: number[] = [];
  let body: G.Body | null = null, bodyLife: G.Life = 'spectator';
  let prev: G.Body | null = null, reload = 0, ticks = 0; // the body before the last tick, and when the turret is loaded as far as we know
  // Your own shots show the moment you fire, until the server's copy turns up. `k` is how many moves that copy had made.
  let mine: { seq: number; tick: number; start: G.Flight; id?: number; k?: number; time?: number }[] = [];
  let lags = new Map<number, number>(); // how far in the past each shot is drawn
  const hulls = new Map<number, { angle: number; at: number }>();
  const keys = new Predictor<Done>(120), off = new Smooth({ axes: ['x', 'y'], jump: 1.5, rate: 14 });
  const shake = new Shake(), bits = new Particles({ max: 400, calm: 3 });
  let booms: { cells: number[]; at: number }[] = [];
  const timeline = new Timeline<Seen>(), board = el('div', 'board'), stage = new Stage(board, 'Game board'), { cv, g } = stage;
  if (settings.turrets && !ctx.spectating) cv.style.cursor = 'crosshair';
  ctx.stage.append(board);
  const input = actions(ctx, {
    drive: stick({ touch: { label: 'Drive', cls: 'thumb drive' } }),
    aim: aim(settings.turrets ? { touch: { label: 'Aim, let go to fire', cls: 'thumb aim', in: 'thumbs' } } : {}),
    fire: button(settings.turrets ? { keys: ['KeyF'], pad: ['RB', 'RT'], mouse: 0 } : {}),
    bomb: button({ keys: ['Space'], pad: ['A', 'LB', 'LT'], ...(settings.bombs ? { touch: { label: 'Bomb', cls: 'thumb bomb', in: 'thumbs' } } : {}) }),
  }, { surface: cv });
  // The cursor is kept in page pixels, so the turret stays on it while the tank drives.
  let pointing: Aim = { cursor: null, way: null, released: false };
  let eye = new View(1, 0, 0); // where the board is drawn, without the shake
  const aimFrom = (b: G.Vec) => aimAngle(pointing, b, p => eye.world(pointIn(cv, { clientX: p.x, clientY: p.y })));
  const { box, disc, ring, line } = pen(g);

  const nameOf = (id: number) => (isRobot(id) ? robotName(G.ROBOTS, id) : ctx.players().find(p => p.id === id)?.name ?? '');

  function view(m: G.View, own: { ack: number }) {
    const now = performance.now() / 1000, room = ctx.players();
    if (m.map) {
      map = m.map.cells;
      if (grid.W !== m.map.w || grid.H !== m.map.h) grid = G.makeGrid(m.map.w, m.map.h);
      gasDist = m.gas ? grid.gasDistances(map, m.gas.center) : [];
    }
    snap = { ...m, players: m.players.map(p => { const who = room.find(q => q.id === p.id); return { ...p, name: nameOf(p.id), connected: isRobot(p.id) || !!who?.connected }; }) };
    timeline.push(snap, now);
    for (const e of m.events) onEvent(e, now, m);
    reconcile(snap, own.ack);
    hud(snap);
  }

  function reconcile(m: Seen, ack: number) {
    // A shot the server hasn't confirmed a few ticks after it got the input never happened.
    mine = mine.filter(s => s.id !== undefined || s.seq + 3 > ack);
    const me = m.players.find(p => p.id === myId);
    if (!me || (me.life !== 'alive' && me.life !== 'ghost')) { body = prev = null; keys.clear(); off.clear(); return; }
    const before = body, now = body = { x: me.x, y: me.y, angle: me.angle, go: me.go };
    prev = body; reload = me.reload;
    if (m.phase === 'play') keys.snap(ack, i => {
      prev = { ...now };
      move(now, i.dx, i.dy, me.life, m);
      reload = i.fired ? G.SHOT_RELOAD : Math.max(0, reload - TICK);
    }); else keys.clear();
    off.shift(myId, bodyLife === me.life ? before : null, body);
    bodyLife = me.life;
  }
  function move(b: G.Body, dx: number, dy: number, life: G.Life, s: Seen) {
    if (life === 'alive') grid.moveTank(b, dx, dy, myId, map, s.bombs, settings.speed);
    else grid.moveGhost(b, dx, dy);
  }

  function tick() {
    const { drive: { dx, dy }, aim, fire, bomb } = input.read(), f = fire.on || aim.released;
    pointing = aim;
    if (snap?.phase !== 'play') return;
    const at = body && aimFrom(body);
    reload = Math.max(0, reload - TICK);
    const fired = f && !reload && !!body && bodyLife === 'alive' && !!settings.turrets, sent: Sent<Done> = keys.send({ dx, dy, fired }, !!body);
    ctx.send({ seq: sent.seq, dx, dy, a: bomb.on, f, aim: at });
    ticks++;
    if (!body) return;
    prev = { ...body };
    move(body, dx, dy, bodyLife, snap);
    if (!fired) return;
    reload = G.SHOT_RELOAD;
    mine.push({ seq: sent.seq, tick: ticks, start: grid.fire(body, at ?? body.angle, map) });
    A.effect(S.shot, (A.serverTime() ?? snap.clock) - LEAD, pan(grid.cellOf(body.x, body.y))); // now, not after the music's lead
  }
  /** Hands a shot fired here over to the server's copy of it, working out how far along that copy is. */
  function confirm(guess: typeof mine[number], id: number, m: G.View) {
    const real = m.shots.find(s => s.id === id), s = { ...guess.start };
    if (!real) { mine = mine.filter(q => q !== guess); return; } // it hit something straight away
    let best = Infinity;
    for (let k = 0; k <= 6; k++, grid.moveShot(s, TICK, map)) {
      const d = Math.hypot(s.x - real.x, s.y - real.y);
      if (d < best) { best = d; guess.k = k; }
    }
    guess.id = id; guess.time = m.time;
  }

  const { bombs, turrets } = settings, warning = !bombs ? 'Shots bounce!' : settings.friendly ? 'Get out of the marked squares!' : 'Your own bombs can\'t hurt you.';
  const words = (...parts: (string | false)[]) => parts.filter(Boolean).join(' ');
  const PLAY = {
    keys: words('WASD or arrows to drive.', !!bombs && 'Space drops a bomb.', !!turrets && 'Aim with the mouse, click or F fires.', warning),
    pad: words('Left stick to drive.', !!bombs && 'A or LT drops a bomb.', !!turrets && 'Aim with the right stick, RT fires.', warning),
    touch: words('Left thumb drives.', !!bombs && 'Tap the bomb to drop it.', !!turrets && 'Drag right to aim, let go to fire.'),
  };
  function hud(s: Seen) {
    const me = s.players.find(p => p.id === myId), win = s.players.find(p => p.id === s.winner), t = Math.ceil(s.left);
    const gasNote = !s.gas ? '' : s.gas.wait > 0 ? ` · Gas in ${mmss(s.gas.wait)}` : s.gas.radius > s.gas.next ? ' · Gas closing in!' : '';
    const choking = !!me && !!s.gas && me.life === 'alive' && gasDist[grid.cellOf(me.x, me.y)] > s.gas.radius;
    ctx.clock(s.phase === 'play' ? mmss(s.left) + gasNote : '');
    const note = (p: G.PlayerView) => [
      p.life === 'ghost' ? 'ghost' : '',
      settings.lives > 1 && p.lives ? plural(p.lives, 'life', 'lives') : '',
      p.life !== 'spectator' || p.kills ? plural(p.kills, 'kill') : '', // nothing for those waiting for the next match
    ].filter(Boolean).join(', ');
    ctx.marks(new Map(s.players.map(p => [p.id, { out: p.life !== 'alive' && !p.lives, note: note(p) }])));
    const over = s.phase === 'over' && s.left === 0; // the platform's result panel takes over
    ctx.banner(s.phase === 'countdown' ? String(Math.max(1, t))
      : s.phase === 'over' && !over ? (win ? `${win.name} wins!` : s.solo ? 'Boom! Practice over' : 'Draw!')
      : s.phase === 'play' && s.left > settings.time - 0.8 ? settings.boxes ? 'DIG!' : 'GO!' : '');
    ctx.stage.dataset.life = me?.life ?? '';
    ctx.hint(!me || over ? '' : choking ? 'You are in the gas! Get back to clear ground.' : me.life === 'alive' ? forDevice(PLAY)
      : me.life === 'ghost' ? (me.cooldown > 0 ? `Next lob in ${Math.ceil(me.cooldown)}` : `You are a ghost. Drive around the rim, hold ${forDevice({ keys: 'Space', pad: 'A', touch: 'the bomb' })} to aim, release to lob.`)
      : me.life === 'dying' ? me.lives ? `You lost a life. ${plural(me.lives, 'life', 'lives')} left.` : settings.lobs ? 'You are out. Coming back as a ghost…' : 'You are out.' : 'You are in the next match.');
  }

  // ---- events ----
  const pan = (c: number) => (grid.center(c).x / grid.W) * 2 - 1;
  const debris = (cells: number[], count: number) => { for (const c of cells) bits.burst(grid.center(c), count, ['#a97a3e'], { speed: 4, r: 0.15, life: 0.75 }); };
  function onEvent(e: G.GameEvent, now: number, m: G.View) {
    const { clock } = m;
    if (e.e === 'drop') A.effect(S.drop, clock, pan(e.cell));
    else if (e.e === 'lob') A.effect(S.lob, clock, pan(e.cell));
    else if (e.e === 'shot') {
      const guess = e.by === myId ? mine.find(s => s.id === undefined) : undefined;
      if (guess) confirm(guess, e.id, m); else A.effect(S.shot, clock, pan(e.cell)); // a guessed shot was heard already
    }
    else if (e.e === 'bounce') A.effect(S.bounce, clock, pan(e.cell));
    else if (e.e === 'boom') {
      if (!replaying()) booms.push({ cells: e.cells, at: now });
      shake.hit(0.25);
      A.effect(S.boom(e.boxes.length), clock, pan(e.cells[0]));
      debris(e.boxes, 6);
    } else if (e.e === 'crumble') debris(e.cells, 3);
    else if (e.e === 'gas') A.effect(S.gas, clock);
    else {
      A.effect(e.id === myId ? S.myDeath : S.dead, clock);
      const find = (id: number) => nameOf(id) || 'Someone';
      ctx.feed(!e.by ? `The gas got ${find(e.id)}` : e.id === e.by ? `${find(e.id)} ${e.shot ? 'shot' : 'blew up'} themselves` : `${find(e.by)} ${e.shot ? 'shot' : 'got'} ${find(e.id)}`);
    }
  }

  // ---- drawing ----
  function tank(p: SeenPlayer, x: number, y: number, angle: number, aim: number, now: number) {
    g.save();
    g.translate(x, y + (p.life === 'ghost' ? Math.sin(now * 3 + p.id) * 0.08 : 0));
    paintTank(g, p, angle, aim, now, !!settings.turrets, p.id === myId);
    g.globalAlpha = p.connected ? 1 : 0.5;
    if (p.shield > 0) { disc(0, 0, 0.6, '#8fe3ff33'); ring(0, 0, 0.6, p.shield < 0.6 && Math.floor(now * 8) % 2 ? '#8fe3ff44' : '#8fe3ff', 0.06); }
    if (p.gas > 0 && p.life === 'alive') { box(-0.42, 0.46, 0.84, 0.16, '#1d1712'); box(-0.38, 0.5, 0.76 * Math.max(0, 1 - p.gas / G.GAS_LIMIT), 0.08, '#d6e04f'); }
    const min = device() === 'touch' ? 9 * stage.dpr : 12;
    labelAt(g, p.name, 0, -0.55, 0.48, { font: 'Courier Prime', edge: INK, thick: 4 / Math.max(min, eye.k * 0.48), min, base: 'alphabetic' });
    g.restore();
  }
  function drawGas(gas: G.Gas, now: number) {
    const closing = gas.wait === 0 && gas.radius > gas.next;
    g.beginPath();
    map.forEach((_, c) => {
      const x = c % grid.W, y = Math.floor(c / grid.W), d = gasDist[c];
      // The next squares to go fill up gradually, so the edge reads as moving.
      const a = Math.max(0, Math.min(1, d - gas.radius + (closing ? 1 : 0)));
      if (d > gas.radius) {
        box(x, y, 1, 1, `rgba(166,178,44,${0.46 + (still() ? 0 : Math.sin(now * 1.6 + hash(c) * 7) * 0.08)})`);
        g.fillStyle = '#e6ec8b2e';
        g.fillRect(x + 0.15 + hash(c) * 0.3, y + 0.15 + hash(c + 999) * 0.3, 0.4, 0.4);
      } else if (a) box(x, y, 1, 1, `rgba(214,224,79,${a * 0.3})`);
      // Outline of where the gas will stop: every side between a square that stays clear and one that doesn't.
      if (d > gas.next) return;
      const out = (cx: number, cy: number) => cx < 0 || cy < 0 || cx >= grid.W || cy >= grid.H || gasDist[cy * grid.W + cx] > gas.next;
      if (out(x, y - 1)) { g.moveTo(x, y); g.lineTo(x + 1, y); }
      if (out(x, y + 1)) { g.moveTo(x, y + 1); g.lineTo(x + 1, y + 1); }
      if (out(x - 1, y)) { g.moveTo(x, y); g.lineTo(x, y + 1); }
      if (out(x + 1, y)) { g.moveTo(x + 1, y); g.lineTo(x + 1, y + 1); }
    });
    g.strokeStyle = '#1d1712'; g.lineWidth = 0.2; g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 0.09; g.stroke();
  }

  /** A shot as it was at server time `t`, stepped on from the last view before then that has it. */
  function shotAt(id: number, t: number): G.Flight | null {
    const { seen } = timeline;
    let i = seen.length - 1;
    while (i > 0 && seen[i].time > t) i--;
    const v = seen[i], from = v.shots.find(s => s.id === id), next = seen[i + 1];
    if (!from || v.time > t) return null; // not fired yet
    // Gone from the next view means it hit something within a tick or two.
    let left = Math.min(t - v.time, next && !next.shots.some(s => s.id === id) ? TICK : 0.4);
    const s = { ...from };
    if (v.phase === 'play') for (; left > 1e-6 && s.bounces >= 0; left -= TICK) grid.moveShot(s, Math.min(left, TICK), map);
    return s.bounces >= 0 ? s : null;
  }
  /** Hull angles turn quickly rather than snap. Ghosts and tanks that just showed up snap. */
  function hull(id: number, angle: number, smooth: boolean, now: number, dt: number) {
    const h = hulls.get(id);
    if (smooth && h && now - h.at < 0.2) angle = glideAngle(h.angle, angle, 1 / 0.035, dt);
    hulls.set(id, { angle, at: now });
    return angle;
  }

  function draw(now: number, dt: number, part = 1) {
    if (!stage.begin() || !snap || !map.length) return;
    const whole = fitWorld(stage, { x: 0, y: 0, w: grid.W, h: grid.H }, { room: EDGE }).k;
    // Your own tank moves in ticks, so it is drawn between the last two for screens faster than 60 Hz.
    const at = body && mixPoint(prev ?? body, body, part), slip = off.get(myId), own = at && { x: at.x + slip.x, y: at.y + slip.y };
    // Ghosts and onlookers always see the whole map: lobs can land anywhere on it.
    const focus = own && bodyLife === 'alive' ? own : null;
    const k = focus && device() === 'touch' ? Math.max(whole, TOUCH_CELL * stage.dpr) : whole;
    const mid = within(focus ?? { x: 0, y: 0 }, stage, k, { x: -EDGE, y: -EDGE, w: grid.W + EDGE * 2, h: grid.H + EDGE * 2 });
    eye = new View(k, stage.w / 2 - mid.x * k, stage.h / 2 - mid.y * k);
    eye.apply(g, shake.step(dt, k * 0.8));

    g.strokeStyle = '#f0d3a355'; g.lineWidth = 0.06; g.setLineDash([0.3, 0.3]); g.strokeRect(-G.RIM, -G.RIM, grid.W + 2 * G.RIM, grid.H + 2 * G.RIM); g.setLineDash([]);
    box(-0.3, -0.3, grid.W + 0.6, grid.H + 0.6, '#2a2a2a');
    box(0, 0, grid.W, grid.H, '#0e0d0c');
    for (let i = 0; i <= grid.W; i++) for (let j = 0; j <= grid.H; j++) { box(i - 0.07, j - 0.009, 0.14, 0.018, '#f0d3a33d'); box(i - 0.009, j - 0.07, 0.018, 0.14, '#f0d3a33d'); }

    // Squares about to be blasted get red stripes that darken as the fuse runs down.
    const slide = still() ? 0 : (now * 0.3) % 0.25;
    const myColor = ctx.players().find(p => p.id === myId)?.color;
    for (const b of snap.bombs) for (const c of grid.blast(map, b.cell, b.range).cells) {
      const x = c % grid.W, y = Math.floor(c / grid.W);
      g.save(); g.beginPath(); g.rect(x, y, 1, 1); g.clip();
      g.globalAlpha = 0.35 + (1 - b.fuse / settings.fuse) * 0.6; g.fillStyle = RED;
      if (!settings.friendly && b.color === myColor) { g.globalAlpha *= 0.4; g.fillStyle = COLORS[b.color]; } // harmless to you
      for (let i = -6; i < 6; i++) { const l = x + i * 0.25 + slide; g.beginPath(); g.moveTo(l, y); g.lineTo(l + 0.12, y); g.lineTo(l + 1.12, y + 1); g.lineTo(l + 1, y + 1); g.fill(); }
      g.restore();
    }
    map.forEach((v, c) => {
      if (v === G.FLOOR) return;
      const x = c % grid.W, y = Math.floor(c / grid.W);
      if (v === G.BOX) paintCrate(g, x, y);
      else paintSteel(g, x, y);
    });
    booms = booms.filter(b => now - b.at < 0.4);
    for (const b of booms) {
      const a = 1 - (now - b.at) / 0.4;
      for (const c of b.cells) { const p = grid.center(c), s = 0.5 * (0.6 + a * 0.4); box(p.x - s, p.y - s, s * 2, s * 2, `rgba(242,138,36,${a})`); box(p.x - s / 2, p.y - s / 2, s, s, `rgba(255,243,200,${a})`); }
    }
    bits.step(dt);
    for (const b of bits.bits) { g.globalAlpha = Particles.look(b).a; box(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2, b.c); }
    g.globalAlpha = 1;
    if (snap.gas) drawGas(snap.gas, now);
    for (const b of snap.bombs) { const p = grid.center(b.cell); paintBomb(g, p.x, p.y, b.fuse, b.ghost ? G.LOB_FUSE : settings.fuse, b.ghost, b.color); }

    // Shots near your own tank are drawn in the present, so you can dodge what you see. Further off they ease back
    // to the moment other tanks are drawn at, so they hit what they seem to hit. Your own start out ahead, as fired.
    const server = timeline.time(now), from = own && bodyLife === 'alive' ? own : null;
    const shot = (s: G.Vec & { vx: number; vy: number }, color: number) => {
      line(s.x - s.vx * 0.02, s.y - s.vy * 0.02, s.x, s.y, COLORS[color] + '88', 0.1);
      disc(s.x, s.y, G.SHOT_RADIUS + 0.04, INK); disc(s.x, s.y, G.SHOT_RADIUS, shade(COLORS[color], 0.4));
    };
    for (const p of mine) {
      const moves = ticks - p.tick + part;
      if (p.id !== undefined) { lags.set(p.id, server - p.time! - (moves - p.k!) * TICK); continue; }
      const s = { ...p.start };
      for (let left = moves * TICK; left > 1e-6 && s.bounces >= 0; left -= TICK) grid.moveShot(s, Math.min(left, TICK), map);
      if (s.bounces >= 0) shot(s, myColor ?? 0);
    }
    mine = mine.filter(p => p.id === undefined);
    const newest = new Map<number, G.ShotView>(), was = lags;
    for (const v of timeline.seen) if (v.time > server - DELAY - 0.2) for (const s of v.shots) newest.set(s.id, s);
    lags = new Map();
    for (const [id, s] of newest) {
      const want = from ? DELAY * Math.max(0, Math.min(1, (Math.hypot(s.x - from.x, s.y - from.y) - 2) / 5)) : DELAY;
      // Changing slowly keeps a shot's speed on screen within a third of its real one.
      const old = was.get(id) ?? want, lag = old + Math.max(-0.3 * dt, Math.min(0.3 * dt, want - old));
      lags.set(id, lag);
      const at = shotAt(id, server - lag);
      if (at) shot(at, s.color);
    }

    // Others are drawn as they were a moment ago, including when they die, so a shot reaches them before they go.
    const t = server - DELAY, { a: A, b: B, f } = timeline.at(now, DELAY);
    off.fade(dt);
    for (const p of snap.players) {
      if (p.id === myId) {
        if (own && body) tank({ ...p, reload }, own.x, own.y, hull(p.id, body.angle, p.life === 'alive', now, dt), (p.life === 'alive' ? aimFrom(body) : null) ?? body.angle, now);
        continue;
      }
      const a = A.players.find(q => q.id === p.id) ?? p, b = B.players.find(q => q.id === p.id) ?? a;
      if (a.life === 'spectator' || a.life === 'dying') continue;
      const jump = a.life !== b.life || Math.hypot(a.x - b.x, a.y - b.y) > 2, at = mixPoint(a, b, jump ? 0 : f);
      // Reload runs down steadily except when it fires, so it can be worked out for any moment between two views.
      const late = b.reload + B.time - t, loaded = late > G.SHOT_RELOAD ? Math.max(0, a.reload - (t - A.time)) : Math.max(0, late);
      tank({ ...p, life: a.life, reload: loaded }, at.x, at.y,
        hull(p.id, (jump ? a : b).angle, a.life === 'alive', now, dt), mixAngle(a.aim, b.aim, jump ? 0 : f), now);
    }
    for (const l of snap.lobs) {
      const to = grid.center(l.cell), u = 1 - l.left / G.LOB_FLIGHT;
      g.save(); g.shadowColor = '#ff4d3d'; g.shadowBlur = 0.14 * k; g.setLineDash([0.16, 0.1]); g.lineDashOffset = still() ? 0 : -now * 0.5;
      ring(to.x, to.y, 0.36, '#ff4d3d', 0.05); disc(to.x, to.y, 0.05, '#ff4d3d'); g.restore();
      paintBomb(g, l.from.x + (to.x - l.from.x) * u, l.from.y + (to.y - l.from.y) * u - Math.sin(u * Math.PI) * 2, G.LOB_FUSE, G.LOB_FUSE, true, l.color, 1 + Math.sin(u * Math.PI) * 0.5);
    }
    const me = snap.players.find(p => p.id === myId);
    if (me?.life === 'ghost' && me.charge && body) {
      const c = grid.lobTarget(body, me.charge, map);
      if (c >= 0) { const p = grid.center(c); g.setLineDash([0.1, 0.08]); ring(p.x, p.y, 0.38, '#fff', 0.06); g.setLineDash([]); disc(p.x, p.y, 0.05, '#fff'); }
    }
  }

  return { view, tick, frame: draw };
}

export const boomParty = G.GAME.client({ art, tutorial, open });
