import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { INK, paintBomb, paintCrate, paintSteel, paintTank } from './board.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import { LEAD } from '../../shared/music.ts';
import * as A from '../../shared/client/audio.ts';
import { controls } from '../../shared/client/controls.ts';
import { padReader, slant, steps, usingPad } from '../../shared/client/pad.ts';
import { touchButton, touchStick, usingTouch } from '../../shared/client/touch.ts';
import { fit, hash, pen, shade } from '../../shared/client/draw.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';
import { Timeline } from '../../shared/client/timeline.ts';

const TOUCH_CELL = 14; // page pixels a square keeps on a touch screen; if the map won't fit, the view follows the tank
const RED = '#e2402b';
const DELAY = 0.07; // how far in the past other tanks are drawn: views come every 1/30 s, so one can be a little late
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
type SeenPlayer = G.PlayerView & { name: string; connected: boolean };
type Seen = Omit<G.View, 'players'> & { players: SeenPlayer[] };

// Settings were saved under this key back when this was the only game.
try {
  const old = localStorage.getItem('settings');
  if (old !== null) { localStorage.setItem('settings:' + G.INFO.id, old); localStorage.removeItem('settings'); }
} catch { /* private mode */ }

function open(ctx: GameContext): GameScreen {
  const { myId } = ctx, settings = G.inEffect(ctx.settings as G.Settings);
  let grid = G.makeGrid(0, 0), map: number[] = [], snap: Seen | null = null, gasDist: number[] = [];
  let seq = 0, pending: { seq: number; dx: number; dy: number; fired: boolean }[] = [], body: G.Body | null = null, bodyLife: G.Life = 'spectator';
  let prev: G.Body | null = null, reload = 0, ticks = 0; // the body before the last tick, and when the turret is loaded as far as we know
  // Your own shots show the moment you fire, until the server's copy turns up. `k` is how many moves that copy had made.
  let mine: { seq: number; tick: number; start: G.Flight; id?: number; k?: number; time?: number }[] = [];
  let lags = new Map<number, number>(); // how far in the past each shot is drawn
  const hulls = new Map<number, { angle: number; at: number }>();
  let err = { x: 0, y: 0 }, shake = 0;
  let booms: { cells: number[]; at: number }[] = [], bits: { x: number; y: number; vx: number; vy: number; at: number; r: number }[] = [];
  const timeline = new Timeline<Seen>(), read = controls(ctx.signal), readPad = padReader();
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.setAttribute('aria-label', 'Game board');
  if (settings.turrets && !ctx.spectating) cv.style.cursor = 'crosshair';
  cv.style.userSelect = 'none';
  const board = document.createElement('div'); // WebKit sizes a canvas placed straight in a grid wrongly
  board.className = 'board'; board.append(cv); ctx.stage.append(board);
  const part = (cls: string, label: string) => { const e = document.createElement('div'); e.className = 'thumb ' + cls; e.ariaLabel = label; return e; };
  const driveZone = part('drive', 'Drive'), aimZone = part('aim', 'Aim, let go to fire'), bombZone = part('bomb', 'Bomb'), right = document.createElement('div');
  right.className = 'thumbs';
  if (settings.turrets) right.append(aimZone);
  if (settings.bombs) right.append(bombZone);
  ctx.stage.append(driveZone, right);
  const readDrive = touchStick(driveZone, ctx.signal), readBomb = touchButton(bombZone, ctx.signal);
  const readAim = touchStick(aimZone, ctx.signal, () => { fireTap = true; });
  // The cursor is kept in page pixels, so the turret stays on it while the tank drives.
  // The right stick's last direction takes over from the cursor once a controller is used.
  let cursor: { x: number; y: number } | null = null, padAim: number | null = null, fireTap = false;
  const firing = new Set<'key' | 'mouse'>();
  const eye = { k: 1, x: 0, y: 0 }; // where the board is drawn, without the shake
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch' && (e.movementX || e.movementY)) padAim = null, cursor = { x: e.clientX, y: e.clientY }; }, { signal: ctx.signal });
  addEventListener('keydown', e => {
    // Ctrl+F and the like still belong to the browser.
    if (!settings.turrets || e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('button,input,select'))) return;
    e.preventDefault(); firing.add('key'); fireTap = true;
  }, { signal: ctx.signal });
  addEventListener('keyup', e => { if (e.code === 'KeyF') firing.delete('key'); }, { signal: ctx.signal });
  cv.addEventListener('mousedown', e => {
    if (!settings.turrets || e.button !== 0) return;
    firing.add('mouse'); fireTap = true;
  }, { signal: ctx.signal });
  addEventListener('mouseup', e => { if (e.button === 0) firing.delete('mouse'); }, { signal: ctx.signal });
  addEventListener('blur', () => firing.clear(), { signal: ctx.signal });
  function aimFrom(b: G.Vec): number | null {
    if (!cursor) return padAim;
    const r = cv.getBoundingClientRect(), dpr = cv.width / r.width || 1;
    return Math.atan2(((cursor.y - r.top) * dpr - eye.y) / eye.k - b.y, ((cursor.x - r.left) * dpr - eye.x) / eye.k - b.x);
  }
  const { box, disc, ring, line } = pen(g);

  function view(m: G.View, own: { ack: number }) {
    const now = performance.now() / 1000, room = ctx.players();
    if (m.map) {
      map = m.map.cells;
      if (grid.W !== m.map.w || grid.H !== m.map.h) grid = G.makeGrid(m.map.w, m.map.h);
      gasDist = m.gas ? grid.gasDistances(map, m.gas.center) : [];
    }
    snap = { ...m, players: m.players.map(p => { const who = room.find(q => q.id === p.id); return { ...p, name: who?.name ?? '', connected: !!who?.connected }; }) };
    timeline.push(snap, now);
    for (const e of m.events) onEvent(e, now, m);
    reconcile(snap, own.ack);
    hud(snap);
  }

  function reconcile(m: Seen, ack: number) {
    // A shot the server hasn't confirmed a few ticks after it got the input never happened.
    mine = mine.filter(s => s.id !== undefined || s.seq + 3 > ack);
    const me = m.players.find(p => p.id === myId);
    if (!me || (me.life !== 'alive' && me.life !== 'ghost')) { body = prev = null; pending = []; return; }
    const before = body;
    body = { x: me.x, y: me.y, angle: me.angle, go: me.go }; prev = body; reload = me.reload;
    pending = pending.filter(i => i.seq > ack);
    if (m.phase === 'play') for (const i of pending) {
      prev = { ...body };
      move(body, i.dx, i.dy, me.life, m);
      reload = i.fired ? G.SHOT_RELOAD : Math.max(0, reload - TICK);
    } else pending = [];
    if (before && bodyLife === me.life) {
      err.x += before.x - body.x; err.y += before.y - body.y;
      if (Math.hypot(err.x, err.y) > 1.5) err = { x: 0, y: 0 };
    } else err = { x: 0, y: 0 };
    bodyLife = me.life;
  }
  function move(b: G.Body, dx: number, dy: number, life: G.Life, s: Seen) {
    if (life === 'alive') grid.moveTank(b, dx, dy, myId, map, s.bombs, settings.speed);
    else grid.moveGhost(b, dx, dy);
  }

  function tick() {
    let { dx, dy, a } = read(), f = firing.size > 0 || fireTap;
    fireTap = false;
    const pad = readPad();
    if (pad) {
      if (!dx && !dy) ({ dx, dy } = steps(pad));
      a ||= pad.held('A', 'LB', 'LT'); f ||= pad.held('RB', 'RT');
      if (usingPad()) cursor = null;
      if (pad.right.x || pad.right.y) { cursor = null; padAim = Math.atan2(pad.right.y, pad.right.x); }
    }
    const drive = slant(readDrive()), point = readAim(), drop = readBomb();
    if (drive.dx || drive.dy) ({ dx, dy } = drive);
    a ||= drop;
    if (usingTouch()) cursor = null;
    if (point.x || point.y) padAim = Math.atan2(point.y, point.x);
    if (snap?.phase !== 'play') return;
    const aim = body && aimFrom(body);
    ctx.send({ seq: ++seq, dx, dy, a, f, aim } satisfies G.Input);
    ticks++;
    if (!body) return;
    reload = Math.max(0, reload - TICK);
    const fired = f && !reload && bodyLife === 'alive' && !!settings.turrets;
    pending.push({ seq, dx, dy, fired });
    if (pending.length > 120) pending.shift();
    prev = { ...body };
    move(body, dx, dy, bodyLife, snap);
    if (!fired) return;
    reload = G.SHOT_RELOAD;
    mine.push({ seq, tick: ticks, start: grid.fire(body, aim ?? body.angle, map) });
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

  function hud(s: Seen) {
    const me = s.players.find(p => p.id === myId), win = s.players.find(p => p.id === s.winner), t = Math.ceil(s.left);
    const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
    const gasNote = !s.gas ? '' : s.gas.wait > 0 ? ` · Gas in ${mmss(Math.ceil(s.gas.wait))}` : s.gas.radius > s.gas.next ? ' · Gas closing in!' : '';
    const choking = !!me && !!s.gas && me.life === 'alive' && gasDist[grid.cellOf(me.x, me.y)] > s.gas.radius;
    ctx.clock(s.phase === 'play' ? mmss(t) + gasNote : '');
    const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const note = (p: G.PlayerView) => [
      p.life === 'ghost' ? 'ghost' : '',
      settings.lives > 1 && p.lives ? count(p.lives, 'life', 'lives') : '',
      p.life !== 'spectator' || p.kills ? count(p.kills, 'kill', 'kills') : '', // nothing for those waiting for the next match
    ].filter(Boolean).join(', ');
    ctx.marks(new Map(s.players.map(p => [p.id, { out: p.life !== 'alive' && !p.lives, note: note(p) }])));
    const over = s.phase === 'over' && s.left === 0; // the platform's result panel takes over
    ctx.banner(s.phase === 'countdown' ? String(Math.max(1, t))
      : s.phase === 'over' && !over ? (win ? `${win.name} wins!` : s.solo ? 'Boom! Practice over' : 'Draw!')
      : s.phase === 'play' && s.left > settings.time - 0.8 ? settings.boxes ? 'DIG!' : 'GO!' : '');
    const pad = usingPad(), touch = !pad && usingTouch();
    ctx.stage.dataset.life = me?.life ?? '';
    ctx.hint(!me || over ? '' : choking ? 'You are in the gas! Get back to clear ground.' : me.life === 'alive' ? touch ? ['Left thumb drives.', settings.bombs ? 'Tap the bomb to drop it.' : '', settings.turrets ? 'Drag right to aim, let go to fire.' : ''].filter(Boolean).join(' ') : `${pad ? 'Left stick to drive' : 'WASD or arrows to drive'}. ${settings.bombs ? `${pad ? 'A or LT' : 'Space'} drops a bomb. ` : ''}${settings.turrets ? pad ? 'Aim with the right stick, RT fires. ' : 'Aim with the mouse, click or F fires. ' : ''}${!settings.bombs ? 'Shots bounce!' : settings.friendly ? 'Get out of the marked squares!' : 'Your own bombs can\'t hurt you.'}`
      : me.life === 'ghost' ? (me.cooldown > 0 ? `Next lob in ${Math.ceil(me.cooldown)}` : `You are a ghost. Drive around the rim, hold ${touch ? 'the bomb' : pad ? 'A' : 'Space'} to aim, release to lob.`)
      : me.life === 'dying' ? me.lives ? `You lost a life. ${count(me.lives, 'life', 'lives')} left.` : settings.lobs ? 'You are out. Coming back as a ghost…' : 'You are out.' : 'You are in the next match.');
  }

  // ---- events ----
  const pan = (c: number) => (grid.center(c).x / grid.W) * 2 - 1;
  function debris(cells: number[], count: number, now: number) {
    for (const c of cells) for (let i = 0; i < count; i++) {
      const p = grid.center(c), a = Math.random() * 7, v = 1 + Math.random() * 3;
      bits.push({ ...p, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: now, r: 0.08 + Math.random() * 0.14 });
    }
  }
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
      booms.push({ cells: e.cells, at: now });
      if (!reduced) shake = 0.25;
      A.effect(S.boom(e.boxes.length), clock, pan(e.cells[0]));
      debris(e.boxes, 6, now);
    } else if (e.e === 'crumble') debris(e.cells, 3, now);
    else if (e.e === 'gas') A.effect(S.gas, clock);
    else {
      A.effect(e.id === myId ? S.myDeath : S.dead, clock);
      const find = (id: number) => ctx.players().find(p => p.id === id)?.name ?? 'Someone';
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
    // Canvas spaces letters badly at sub-pixel font sizes, so set the label in real pixels.
    const px = g.getTransform().a;
    g.scale(1 / px, 1 / px);
    g.font = `700 ${Math.max(usingTouch() ? 9 * devicePixelRatio : 12, px * 0.48)}px "Courier Prime"`; g.textAlign = 'center'; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = '#1d1712'; g.fillStyle = '#fff';
    g.strokeText(p.name, 0, -0.55 * px); g.fillText(p.name, 0, -0.55 * px);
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
        box(x, y, 1, 1, `rgba(166,178,44,${0.46 + (reduced ? 0 : Math.sin(now * 1.6 + hash(c) * 7) * 0.08)})`);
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
    if (smooth && h && now - h.at < 0.2) angle = h.angle + Math.atan2(Math.sin(angle - h.angle), Math.cos(angle - h.angle)) * (1 - Math.exp(-dt / 0.035));
    hulls.set(id, { angle, at: now });
    return angle;
  }

  function draw(now: number, dt: number, part = 1) {
    const { w: pw, h: ph } = fit(g);
    if (!snap || !map.length) return;
    const whole = Math.min(pw / (grid.W + 4.4), ph / (grid.H + 4.4));
    // Your own tank moves in ticks, so it is drawn between the last two for screens faster than 60 Hz.
    const own = body && { x: (prev ? prev.x + (body.x - prev.x) * part : body.x) + err.x, y: (prev ? prev.y + (body.y - prev.y) * part : body.y) + err.y };
    // Ghosts and onlookers always see the whole map: lobs can land anywhere on it.
    const focus = own && bodyLife === 'alive' ? own : null;
    const k = focus && usingTouch() ? Math.max(whole, TOUCH_CELL * (devicePixelRatio || 1)) : whole;
    const scroll = (size: number, cells: number, at: number) =>
      (cells + 4.4) * k <= size + 1 ? (size - cells * k) / 2 : Math.max(size - (cells + 2.2) * k, Math.min(2.2 * k, size / 2 - at * k));
    shake = Math.max(0, shake - dt);
    eye.k = k; eye.x = scroll(pw, grid.W, focus?.x ?? 0); eye.y = scroll(ph, grid.H, focus?.y ?? 0);
    g.setTransform(k, 0, 0, k, eye.x + (Math.random() - 0.5) * shake * k * 0.8, eye.y + (Math.random() - 0.5) * shake * k * 0.8);

    g.strokeStyle = '#f0d3a355'; g.lineWidth = 0.06; g.setLineDash([0.3, 0.3]); g.strokeRect(-G.RIM, -G.RIM, grid.W + 2 * G.RIM, grid.H + 2 * G.RIM); g.setLineDash([]);
    box(-0.3, -0.3, grid.W + 0.6, grid.H + 0.6, '#2a2a2a');
    box(0, 0, grid.W, grid.H, '#0e0d0c');
    for (let i = 0; i <= grid.W; i++) for (let j = 0; j <= grid.H; j++) { box(i - 0.07, j - 0.009, 0.14, 0.018, '#f0d3a33d'); box(i - 0.009, j - 0.07, 0.018, 0.14, '#f0d3a33d'); }

    // Squares about to be blasted get red stripes that darken as the fuse runs down.
    const slide = reduced ? 0 : (now * 0.3) % 0.25;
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
    bits = bits.filter(b => now - b.at < 0.7);
    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; box(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2, `rgba(169,122,62,${1 - (now - b.at) / 0.7})`); }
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
    err.x *= Math.exp(-dt * 14); err.y *= Math.exp(-dt * 14);
    for (const p of snap.players) {
      if (p.id === myId) {
        if (own && body) tank({ ...p, reload }, own.x, own.y, hull(p.id, body.angle, p.life === 'alive', now, dt), (p.life === 'alive' ? aimFrom(body) : null) ?? body.angle, now);
        continue;
      }
      const a = A.players.find(q => q.id === p.id) ?? p, b = B.players.find(q => q.id === p.id) ?? a;
      if (a.life === 'spectator' || a.life === 'dying') continue;
      const jump = a.life !== b.life || Math.hypot(a.x - b.x, a.y - b.y) > 2;
      // Reload runs down steadily except when it fires, so it can be worked out for any moment between two views.
      const late = b.reload + B.time - t, loaded = late > G.SHOT_RELOAD ? Math.max(0, a.reload - (t - A.time)) : Math.max(0, late);
      tank({ ...p, life: a.life, reload: loaded }, jump ? a.x : a.x + (b.x - a.x) * f, jump ? a.y : a.y + (b.y - a.y) * f,
        hull(p.id, (jump ? a : b).angle, a.life === 'alive', now, dt), a.aim + (jump ? 0 : Math.atan2(Math.sin(b.aim - a.aim), Math.cos(b.aim - a.aim)) * f), now);
    }
    for (const l of snap.lobs) {
      const to = grid.center(l.cell), u = 1 - l.left / G.LOB_FLIGHT;
      g.save(); g.shadowColor = '#ff4d3d'; g.shadowBlur = 0.14 * k; g.setLineDash([0.16, 0.1]); g.lineDashOffset = reduced ? 0 : -now * 0.5;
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

export const boomParty: ClientGame = { info: G.INFO, art, tutorial, open };
