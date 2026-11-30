import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { INK, KINDS, instrument } from './fighters.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { LEAD } from '../../shared/music.ts';
import { COLORS } from '../../shared/protocol.ts';
import { BRAWLS } from './music.ts';
import * as A from '../../shared/client/audio.ts';
import { replaying } from '../../shared/client/replay.ts';
import { pen, shade } from '../../shared/client/draw.ts';
import { Floats, Shake } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { BODY, DISPLAY, labelAt } from '../../kit/canvas/text.ts';
import { fitWorld } from '../../kit/canvas/view.ts';
import { mmss, plural } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { forDevice } from '../../kit/input/device.ts';
import { onKey } from '../../kit/input/guard.ts';
import { numberIn, preference } from '../../kit/input/store.ts';
import { clamp, round } from '../../kit/math.ts';
import { outcome } from '../../kit/match/standings.ts';
import { isRobot, robotName } from '../../kit/robots.ts';
import { el } from '../../kit/ui/dom.ts';

type Press = 'step' | 'strike' | 'block';
const KEYS: Record<string, [a: Press, d: number]> = {
  KeyW: ['step', 0], KeyD: ['step', 1], KeyS: ['step', 2], KeyA: ['step', 3],
  ArrowUp: ['strike', 0], ArrowRight: ['strike', 1], ArrowDown: ['strike', 2], ArrowLeft: ['strike', 3], Space: ['block', -1],
};
const TINT: Record<G.Form, string> = { check: '#a79bb8', open: '#ff8a4d', spin: '#35c9c0', break: '#8b96ff', strobe: '#ffe14d', drop: '#ff4f7b' };
const CREAM = '#fff1d8', HOP = 0.11, MOVE = 0.2; // seconds a hop and a swing take to draw

/** Seconds this player hears the beat late, for speakers whose delay the browser can't see. */
const saved = preference('off-beat:shift', 0, numberIn(G.MIN_SHIFT, G.MAX_SHIFT));
let shift = saved.get();
function setShift(v: number) { saved.set(shift = clamp(round(v), G.MIN_SHIFT, G.MAX_SHIFT)); }
const ms = (s: number) => `${s > 0 ? '+' : ''}${Math.round(s * 1000)} ms`;

type Look = { x: number; y: number; fx: number; fy: number; at: number; act: G.Act; d: number; solo: boolean; actAt: number; hitAt: number; gone: number; how: string };
function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, settings, signal } = ctx;
  const room = el('div', 'ob-room'), stage = new Stage(room, 'The floor and the beat'), { g } = stage;
  ctx.stage.append(room);
  const { box, disc, ring, pill, line } = pen(g), shake = new Shake(), words = new Floats({ secs: 0.6, rise: 0.42, size: 0.32 });
  let snap: G.View | null = null, T: G.Timing = G.timingOf(0, 0, settings), floor = G.floorFor(0, 9, 7), seenSection = -1, sent = 0, wasReady = false;
  const looks = new Map<number, Look>(), used = new Map<number, { ok: boolean; a: G.Act; d: number }>();
  let predicted: { beat: number; x: number; y: number } | null = null;
  let judged: { text: string; color: string; at: number; off: number } | null = null, passed = -1;
  let errors: number[] = []; // how far off each soundcheck press was, for shifting the beat to fit
  let bursts: { x: number; y: number; at: number; color: string; big: boolean }[] = [];
  const spark = (b: (typeof bursts)[number]) => { if (!replaying()) bursts.push(b); };

  const name = (id: number) => (isRobot(id) ? robotName(G.BOT_NAMES, id) : ctx.players().find(p => p.id === id)?.name ?? 'Someone');
  const me = () => snap?.fighters.find(f => f.id === myId);
  /** The moment in the song this player is hearing and seeing. */
  const heard = (at = performance.now() / 1000) => { const t = A.serverTime(at); return t === null ? null : t - shift; };
  const formAt = (b: number) => G.formAt(snap!.song, b, settings);
  const say = (text: string, color: string, off = 0) => { judged = { text, color, at: performance.now() / 1000, off }; };
  const play = (s: Parameters<typeof A.effect>[0], x = 0) => { const t = A.serverTime(); if (t !== null) A.effect(s, t - LEAD, x); };
  /** Other people's moves land on the next 16th, so a crowd sounds like a band. */
  const playInTime = (s: Parameters<typeof A.effect>[0], x: number) => {
    const t = A.serverTime(), q = T.period / 4;
    if (t !== null) A.effect(s, T.base + Math.ceil((t + 0.01 - T.base) / q) * q - LEAD, x);
  };
  const pan = (x: number) => (x / Math.max(1, floor.w - 1)) * 2 - 1;

  // ---- controls ----
  // When it happened, not when the page got round to it: keys and fingers say so themselves.
  function press(a: Press, d: number, stamp: number) {
    if (ctx.spectating || !snap || snap.phase !== 'play') return;
    const now = performance.now() / 1000, at = heard(now - stamp >= 0 && now - stamp < 0.25 ? stamp : now), f = me();
    if (at === null || !f || f.life !== 'in') return;
    if (f.dazed) { say('Dazed', '#b9a9c9'); return; }
    act(a, d < 0 ? f.face : d, at, f);
  }
  const nudge = (by: number) => { if (ctx.spectating) return; setShift(shift + by); errors = []; say(`Beat ${ms(shift)}`, CREAM); };
  onKey(signal, {
    ...Object.fromEntries(Object.entries(KEYS).map(([code, [a, d]]) => [code, (e: KeyboardEvent) => { if (ctx.spectating) return false; if (!e.repeat) press(a, d, e.timeStamp / 1000); }])),
    BracketLeft: () => nudge(-0.01), BracketRight: () => nudge(0.01),
  }, { repeat: true });
  const pads = { up: 0, right: 1, down: 2, left: 3 } as const, faces = { Y: 0, B: 1, A: 2, X: 3 } as const;
  const input = actions(ctx, {
    up: button({ pad: ['up'] }), right: button({ pad: ['right'] }), down: button({ pad: ['down'] }), left: button({ pad: ['left'] }),
    Y: button({ pad: ['Y'] }), B: button({ pad: ['B'] }), A: button({ pad: ['A'] }), X: button({ pad: ['X'] }),
    block: button({ pad: ['LB', 'RB', 'LT', 'RT'] }),
    flick: stick({ keys: 'none', dpad: false }),
    // Only drawn here. A finger's own listener below knows just when it landed.
    stepPad: button({ touch: { label: 'Step: tap the side to go to', cls: 'ob-pad ob-step' } }),
    blockPad: button({ touch: { label: 'Block', text: 'Block', cls: 'ob-block' } }),
    strikePad: button({ touch: { label: 'Strike: tap the side to hit', cls: 'ob-pad ob-strike' } }),
  });
  for (const [zone, a] of [['stepPad', 'step'], ['blockPad', 'block'], ['strikePad', 'strike']] as const) {
    const z = input.zone(zone);
    if (!z) continue;
    if (a !== 'block') z.append(...G.DIRS.map(() => el('i', 'ob-way')), el('b', '', a === 'step' ? 'Step' : 'Strike'));
    z.addEventListener('pointerdown', e => {
      const r = z.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      const d = a === 'block' ? -1 : Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y < 0 ? 0 : 2;
      z.dataset.d = String(d);
      press(a, d, e.timeStamp / 1000);
    }, { signal });
  }
  let polled = 0, pushed = false;
  /**
   * A controller never says when a button went down, only whether it is. Since it can have been at any moment since the last look,
   * it counts as halfway: out by half a frame at most, about 8 ms at 60 a second, and by nothing on average.
   */
  function poll(now: number) {
    const i = input.read(), gap = now - polled, at = now - (gap < 0.05 ? gap / 2 : 0);
    polled = now;
    for (const [k, d] of Object.entries(pads)) if (i[k as keyof typeof pads].hit) press('step', d, at);
    for (const [k, d] of Object.entries(faces)) if (i[k as keyof typeof faces].hit) press('strike', d, at);
    if (i.block.hit) press('block', -1, at);
    // One step for each push of the stick, which has to come back before the next, or rolling it round would trip them.
    const { x, y, from } = i.flick, far = from === 'pad' ? Math.hypot(x, y) : 0;
    if (far < 0.4) pushed = false;
    else if (far > 0.6 && !pushed) { pushed = true; press('step', Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y < 0 ? 0 : 2, at); }
  }

  function act(a: Press, d: number, at: number, f: G.FighterView) {
    // While this player's clock is shifted, the server still judges the same moment it shows them.
    ctx.send({ a, d, t: at });
    const j = G.press(T, at, snap!.next, b => used.has(b)), now = performance.now() / 1000;
    const near = G.judge({ ...T, live: () => true }, at).off;
    if (formAt(snap!.next) === 'check') errors.push(near);
    if (!j) return;
    used.set(j.beat, { ok: j.ok, a, d });
    const l = look(f);
    if (!j.ok) {
      const off = G.judge(T, at).off;
      say(off < 0 ? 'Too early' : 'Too late', '#ff7d6b', off);
      Object.assign(l, { act: 'trip', actAt: now }); play(S.trip, pan(l.x));
      return;
    }
    say(j.perfect ? 'Perfect' : j.off < 0 ? 'A bit early' : 'A bit late', j.perfect ? '#8dffb0' : '#ffe08a', j.off);
    if (a === 'block' && f.weary) { say('Can’t block twice running', '#b9a9c9'); return; }
    Object.assign(l, { act: a, d, actAt: now, solo: a === 'strike' && f.groove >= G.SOLO });
    play(S.voice(f.color), pan(l.x));
    if (a !== 'step') return;
    // Hop at once if nobody is in the way. The server has the last word when the beat settles.
    const [dx, dy] = G.DIRS[d], x = f.x + dx, y = f.y + dy, c = y * floor.w + x;
    const gone = G.hazards(floor, formAt(j.beat - 1), j.beat - 1, snap!.seed).gone;
    if (x < 0 || y < 0 || x >= floor.w || y >= floor.h || !floor.pads[c] || gone.has(c) || snap!.fighters.some(o => o.life === 'in' && o.x === x && o.y === y)) return;
    predicted = { beat: j.beat, x, y };
    moveTo(l, x, y, now);
  }
  function look(f: G.FighterView): Look {
    let l = looks.get(f.id);
    if (!l) looks.set(f.id, (l = { x: f.x, y: f.y, fx: f.x, fy: f.y, at: -9, act: 'rest', d: f.face, solo: false, actAt: -9, hitAt: -9, gone: f.life === 'in' ? Infinity : 0, how: '' }));
    return l;
  }
  function where(l: Look, now: number) {
    const u = Math.min(1, Math.max(0, (now - l.at) / HOP)), e = 1 - (1 - u) ** 2;
    return { x: l.fx + (l.x - l.fx) * e, y: l.fy + (l.y - l.fy) * e, hop: u < 1 ? Math.sin(u * Math.PI) * 0.18 : 0 };
  }
  function moveTo(l: Look, x: number, y: number, now: number) {
    if (l.x === x && l.y === y) return;
    const from = where(l, now);
    Object.assign(l, { fx: from.x, fy: from.y, x, y, at: now });
  }

  function view(m: G.View) {
    const now = performance.now() / 1000;
    if (!snap || snap.base !== m.base) { T = G.timingOf(m.song, m.base, settings); floor = G.floorFor(m.song, m.w, m.h); }
    const before = snap;
    snap = m;
    for (const e of m.events) onEvent(e, now);
    for (const f of m.fighters) {
      const l = look(f), old = before?.fighters.find(o => o.id === f.id);
      if (f.life !== 'in') { if (l.gone === Infinity) l.gone = now; continue; }
      if (l.gone !== Infinity) { Object.assign(l, { gone: Infinity, x: f.x, y: f.y, fx: f.x, fy: f.y, at: -9, act: 'rest' }); spark({ x: f.x, y: f.y, at: now, color: COLORS[f.color], big: false }); }
      // Until the beat a hop was for has settled, the hop stands.
      if (f.id === myId && predicted && predicted.beat >= m.next) continue;
      if (old || f.id === myId) moveTo(l, f.x, f.y, now);
    }
    if (predicted && predicted.beat < m.next) predicted = null;
    for (const id of looks.keys()) if (!m.fighters.some(f => f.id === id)) looks.delete(id);
    // A beat this player used, settled without them: it arrived too late.
    if (before) for (let b = before.next; b < m.next; b++) {
      const u = used.get(b), f = me();
      if (u?.ok && f?.life === 'in' && !f.dazed && u.a !== 'block' && !m.events.some(e => e.e === 'act' && e.id === myId && e.beat === b) && before.fighters.some(o => o.id === myId && o.life === 'in' && !o.dazed)) say('Your connection was too slow', '#ff7d6b');
    }
    for (const b of used.keys()) if (b < m.next - 8) used.delete(b);
    const f = me(), ready = !!f && f.groove >= G.SOLO;
    if (ready && !wasReady) play(S.ready);
    wasReady = ready;
    const section = Math.floor(m.next / G.BEATS);
    if (section !== seenSection && m.phase === 'play') {
      if (seenSection >= 0) play(S.section);
      if (section === 1) fitBeat();
      seenSection = section;
    }
    hud(m);
  }
  /** Someone steadily early or late in the soundcheck is hearing the beat early or late, so move it to them. */
  function fitBeat() {
    const list = [...errors].sort((a, b) => a - b), mid = list[list.length >> 1];
    errors = [];
    if (list.length < 6 || Math.abs(mid) < 0.015) return;
    const spread = list.map(v => Math.abs(v - mid)).sort((a, b) => a - b)[list.length >> 1];
    if (spread > 0.045 || Math.abs(mid) > 0.18) return;
    const was = shift;
    setShift(shift + mid);
    ctx.feed(`Your beat moved ${ms(shift - was)} to match your timing.${forDevice({ keys: ' Change it with [ and ].', pad: '', touch: '' })}`);
  }

  const word = (l: Look, s: string) => words.add(s, l.x + 0.5, l.y - 0.1);
  function onEvent(e: G.GameEvent, now: number) {
    const f = snap!.fighters.find(q => q.id === e.id);
    if (!f) return;
    const l = look(f), x = pan(l.x);
    if (e.e === 'act') {
      if (e.id === myId && used.has(e.beat)) return; // already drawn and heard when they pressed it
      Object.assign(l, { act: e.act, d: e.d, solo: e.solo, actAt: now });
      playInTime(e.act === 'trip' ? S.trip : S.voice(f.color), x);
    } else if (e.e === 'hit') {
      l.hitAt = now; spark({ x: l.x, y: l.y, at: now, color: '#fff3b0', big: e.solo });
      if (e.id === myId || e.solo) shake.hit(0.18);
      playInTime(e.by ? S.hit(e.solo) : S.lights, x);
      word(l, e.solo ? 'Solo!' : 'Hit');
    } else if (e.e === 'blocked') { word(l, 'Blocked'); playInTime(S.blocked, x); }
    else if (e.e === 'clash') { word(l, 'Clash'); playInTime(S.blocked, x); }
    else if (e.e === 'shove') { word(l, 'Shove'); playInTime(S.shove, x); }
    else if (e.e === 'out') {
      Object.assign(l, { gone: now, how: e.how });
      spark({ x: l.x, y: l.y, at: now, color: COLORS[f.color], big: true });
      playInTime(S.out(e.id === myId), x);
      ctx.feed(e.by ? `${name(e.by)} ${e.how === 'hit' ? 'knocked out' : 'sent off'} ${name(e.id)}` : e.how === 'lights' ? `The lights got ${name(e.id)}` : `${name(e.id)} fell`);
    }
  }

  /** Once a beat's window shuts unused, say so, and the server needn't wait. */
  function tick() {
    const at = heard();
    if (at === null || !snap || snap.phase !== 'play' || ctx.spectating) return;
    // Even while knocked out, so the server waits for them as soon as they are back.
    if (performance.now() - sent > 500) { sent = performance.now(); ctx.send({ a: 'here' }); }
    if (me()?.life !== 'in') return;
    const b = G.nextLive(T, snap.next);
    if (b !== passed && !used.has(b) && at > G.beatTime(T, b) + T.window) { passed = b; used.set(b, { ok: false, a: 'rest', d: 0 }); ctx.send({ a: 'pass', b }); }
  }

  function hud(m: G.View) {
    const f = me();
    ctx.clock(m.phase === 'play' ? mmss(m.left) : '');
    ctx.marks(new Map(m.fighters.map(p => [p.id, {
      out: p.life === 'bench' || (settings.win === 1 && !p.lives),
      note: [settings.win ? (p.lives ? plural(p.lives, 'life', 'lives') : 'out') : '', plural(p.kos, 'KO')].filter(Boolean).join(', '),
    }])));
    const at = heard() ?? 0, b = Math.floor((at - T.base) / T.period), toGo = G.BEATS - b;
    ctx.banner(m.phase === 'over' ? (m.left > 0 ? outcome(m.winners.map(name), { pair: () => 'Tie!', tie: () => 'Tie!' }) : '')
      : toGo > 0 && toGo <= 4 ? String(toGo) : b === G.BEATS ? 'Fight!' : '');
    ctx.hint(m.phase === 'over' ? '' : !f ? '' : f.life === 'in' ? forDevice({ keys: 'WASD steps and shoves, arrows strike, Space blocks.', pad: 'D-pad or stick steps and shoves, A B X Y strike, bumpers block.', touch: 'Left steps and shoves, right strikes.' }) + ' Strike beats shove, shove beats block, block beats strike.'
      : settings.win && !f.lives ? (f.falls ? 'You are out.' : 'You are in the next match.') : `Back in ${G.BACK} beats.`);
  }

  // ---- drawing ----
  const text = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center', font = BODY, edge: string | null = null) =>
    labelAt(g, s, x, y, size, { color, align, font, edge, thick: 0.09 / size });
  function frame(now: number, dt: number) {
    poll(now);
    if (!stage.begin() || !snap) return;
    const at = heard(now) ?? snap.clock, beat = (at - T.base) / T.period, b = Math.floor(beat), phase = beat - b;
    const W = floor.w + 1.2, H = floor.h + 4.1, v = fitWorld(stage, { x: -0.6, y: -1.55, w: W, h: H });
    v.apply(g, shake.step(dt, v.k));
    const pulse = Math.exp(-phase * 5), form = formAt(Math.max(G.FIRST, Math.min(snap.end - 1, b))), tint = TINT[form];
    pill(-0.6, -1.42, W, H - 0.08, 0.35, '#100b16'); pill(-0.6, -1.5, W, H - 0.15, 0.35, '#2a1f36', INK, 0.06);
    setlist(beat, form);
    drawPads(b, phase, pulse, form, tint);
    for (const s of bursts) {
      const a = (now - s.at) / 0.4;
      for (let i = 0; i < 8; i++) { const r = (s.big ? 1.1 : 0.6) * a + 0.15, u = i * 0.785 + 0.3; line(s.x + 0.5 + Math.cos(u) * r * 0.6, s.y + 0.5 + Math.sin(u) * r * 0.6, s.x + 0.5 + Math.cos(u) * r, s.y + 0.5 + Math.sin(u) * r, s.color, 0.1 * (1 - a)); }
    }
    bursts = bursts.filter(s => now - s.at < 0.38);
    for (const f of [...snap.fighters].sort((p, q) => look(p).y - look(q).y)) fighter(f, now, beat, pulse);
    words.draw(g, v.at, now, { color: '#fff3b0', edge: INK, thick: 0.28, min: 11 });
    v.apply(g);
    lane(beat, now, tint);
  }

  /** The song across the top, section by section, with the rule now in force. */
  function setlist(beat: number, form: G.Form) {
    const s = snap!, n = settings.length, left = G.nextLive({ ...T, live: () => true }, s.end) - beat, section = Math.max(0, Math.floor(beat / G.BEATS)), into = beat - section * G.BEATS;
    text(G.FORMS[form].name, 0, -0.97, 0.46, TINT[form], 'left', DISPLAY);
    const tip = G.FORMS[form].tip, size = Math.min(0.28, floor.w / 34);
    const next = section < n ? G.formOf(s.song, section + 1, settings) : null, soon = into > G.BEATS - 8 && left > 8;
    if (soon && next) text(`Next: ${G.FORMS[next].name}`, floor.w, -0.97, 0.34, Math.floor(beat) % 2 ? CREAM : TINT[next], 'right', DISPLAY);
    else text(form === 'check' || into < 12 ? tip : BRAWLS[s.song].name, floor.w, -0.95, size, CREAM, 'right');
    const gap = 0.1, total = n + 0.5, u = (floor.w - gap * n) / total;
    for (let i = 0, x = 0; i <= n; i++) {
      const wide = u * (i ? 1 : 0.5), done = Math.max(0, Math.min(1, i ? (beat - i * G.BEATS) / G.BEATS : (beat - G.FIRST) / (G.BEATS - G.FIRST))), c = TINT[G.formOf(s.song, i, settings)];
      pill(x, -0.52, wide, 0.22, 0.08, shade(c, -0.68));
      if (done > 0) pill(x, -0.52, wide * done, 0.22, Math.min(0.08, wide * done / 2), c);
      x += wide + gap;
    }
  }

  function drawPads(b: number, phase: number, pulse: number, form: G.Form, tint: string) {
    if (b >= snap!.end) { b = snap!.end - 1; phase = 1; } // the song is over, so the floor holds still
    const now = G.hazards(floor, form, b, snap!.seed), live = T.live(b), rings = form === 'spin' ? G.turning(floor) : [];
    // A pad that goes on this beat stays until the beat has settled, so it doesn't vanish under a late press.
    const last = G.hazards(floor, formAt(Math.max(G.FIRST, b - 1)), b - 1, snap!.seed), gone = snap!.next <= b ? last.gone : now.gone;
    floor.pads.forEach((solid, c) => {
      const x = c % floor.w, y = Math.floor(c / floor.w);
      if (!solid || gone.has(c)) { pill(x + 0.05, y + 0.05, 0.9, 0.9, 0.14, '#0b0710'); return; }
      const lit = live && (x + y + b) % 2 === 0, ringed = rings.some(r => r.includes(c));
      pill(x + 0.04, y + 0.1, 0.92, 0.88, 0.14, '#15101c');
      pill(x + 0.04, y + 0.04, 0.92, 0.88, 0.14, ringed ? '#2e5560' : '#4b3f5c');
      g.globalAlpha = (lit ? 0.08 + 0.34 * pulse : 0.04); pill(x + 0.04, y + 0.04, 0.92, 0.88, 0.14, tint); g.globalAlpha = 1;
      if (ringed) {
        const loop = rings.find(r => r.includes(c))!, to = loop[(loop.indexOf(c) + 1) % loop.length], a = Math.atan2(Math.floor(to / floor.w) - y, (to % floor.w) - x);
        g.save(); g.translate(x + 0.5, y + 0.5); g.rotate(a); const hot = (b % 4) === 3;
        g.globalAlpha = hot ? 0.5 + 0.5 * phase : 0.4; line(-0.08, -0.16, 0.1, 0, TINT.spin, 0.07); line(-0.08, 0.16, 0.1, 0, TINT.spin, 0.07); g.restore();
      }
      if (now.warn.has(c)) {
        const count = b % 4;
        g.save(); g.beginPath(); g.roundRect(x + 0.04, y + 0.04, 0.92, 0.88, 0.14); g.clip();
        g.globalAlpha = 0.2 + count * 0.18;
        if (form === 'drop') for (let i = -4; i < 4; i++) line(x + i * 0.3, y + 1, x + i * 0.3 + 1, y, TINT.drop, 0.12);
        else { g.globalAlpha = 0.3 + count * 0.16; box(x, y, 1, 1, TINT.strobe); g.globalAlpha = 1; text(String(3 - count), x + 0.5, y + 0.5, 0.36, INK, 'center', DISPLAY); }
        g.restore();
      }
      if (now.hot.has(c)) { g.globalAlpha = Math.max(0.15, 1 - phase * 1.3); pill(x + 0.04, y + 0.04, 0.92, 0.88, 0.14, still() ? TINT.strobe : '#fffbe0'); g.globalAlpha = 1; }
    });
  }

  function fighter(f: G.FighterView, now: number, beat: number, pulse: number) {
    const l = look(f), p = where(l, now), gone = now - l.gone;
    if (f.life !== 'in' && !(gone >= 0 && gone < 0.45)) return;
    const mine = f.id === myId, acting = (now - l.actAt) / MOVE, [dx, dy] = G.DIRS[l.d] ?? G.DIRS[f.face], face = G.DIRS[f.face], c = COLORS[f.color];
    g.save(); g.translate(p.x + 0.5, p.y + 0.5);
    if (gone >= 0) { const u = gone / 0.45; g.globalAlpha = 1 - u; g.rotate(u * 4); g.scale(l.how === 'fall' ? 1 - u : 1 + u * 0.4, l.how === 'fall' ? 1 - u : 1 + u * 0.4); }
    else if (mine) {
      // A ring closes on you and lands exactly on the next beat that counts.
      const at = G.nextLive(T, Math.ceil(beat - 0.02)), far = at - beat;
      ring(0, 0.06, 0.45, CREAM, 0.045);
      if (far < 1.05) { g.globalAlpha = Math.max(0, 1 - far); ring(0, 0.06, 0.45 + far * 0.75, used.has(at) ? '#7b6d8c' : '#8dffb0', 0.07); g.globalAlpha = 1; }
    }
    if (f.groove >= G.SOLO && gone < 0) for (let i = 0; i < 6; i++) { const a = i * 1.047 + (still() ? 0 : now * 3); disc(Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.055, '#ffe14d'); }
    if (l.act === 'strike' && acting < 1) {
      const u = Math.sin(Math.min(1, acting * 1.2) * Math.PI), reach = l.solo ? 3 : 0.95;
      if (l.solo) { g.globalAlpha = 1 - acting; line(dx * 0.4, dy * 0.4, dx * reach, dy * reach, '#ffe14d', 0.55); line(dx * 0.4, dy * 0.4, dx * reach, dy * reach, '#fff', 0.2); g.globalAlpha = 1; }
      line(0, 0, dx * 0.95 * u, dy * 0.95 * u, '#caa06a', 0.09); disc(dx * 0.95 * u, dy * 0.95 * u, 0.17, INK); disc(dx * 0.95 * u, dy * 0.95 * u, 0.13, shade(c, 0.3));
    }
    g.save();
    if (l.act === 'trip' && acting < 2) g.rotate(Math.sin(Math.min(1, acting / 2) * Math.PI) * 1.3);
    else if (!still()) g.scale(1 + pulse * 0.05, 1 - pulse * 0.07);
    if (f.id !== myId && l.act === 'step' && acting < 1 && where(l, now).hop === 0) g.translate(dx * 0.12 * Math.sin(acting * Math.PI), dy * 0.12 * Math.sin(acting * Math.PI));
    if (!ctx.players().some(q => q.id === f.id && q.connected) && !isRobot(f.id)) g.globalAlpha *= 0.5;
    instrument(g, f.color, face[0], face[1], p.hop, f.dazed || gone >= 0 || (l.act === 'trip' && acting < 2));
    if (now - l.hitAt < 0.1) { g.globalAlpha = 0.6; disc(0, 0, 0.38, '#fff'); }
    g.restore();
    if (gone < 0) {
      if (l.act === 'block' && acting < 1.5) { ring(0, 0, 0.5, INK, 0.16); ring(0, 0, 0.5, '#9fe8ff', 0.09); }
      if (f.shield) { g.setLineDash([0.12, 0.1]); ring(0, 0, 0.49, '#9fe8ff', 0.05); g.setLineDash([]); }
      if (f.dazed) for (let i = 0; i < 3; i++) { const a = now * 5 + i * 2.1; disc(Math.cos(a) * 0.3, -0.42 + Math.sin(a) * 0.09, 0.055, '#ffe14d'); }
      const hp = settings.hearts, s = Math.min(0.15, 0.8 / hp);
      for (let i = 0; i < hp; i++) { const x = (i - (hp - 1) / 2) * s; disc(x, 0.45, 0.07, INK); disc(x, 0.45, 0.048, i < f.hp ? '#ff6b5e' : '#5d5068'); }
      text(isRobot(f.id) ? `${name(f.id)} ${f.kos}` : name(f.id), 0, -0.56, 0.22, mine ? '#fff' : CREAM, 'center', BODY, INK);
    }
    g.restore();
  }

  /** The beat itself: marks slide in from both sides and meet in the middle on time. */
  function lane(beat: number, now: number, tint: string) {
    const y = floor.h + 0.95, cx = floor.w / 2, half = cx - 0.2, perBeat = half / 3.4, near = T.window / T.period * perBeat;
    pill(0, y - 0.42, floor.w, 0.84, 0.2, '#15101c');
    pill(cx - near, y - 0.42, near * 2, 0.84, 0.12, '#3d4a45');
    for (let b = Math.ceil(beat - 0.3); b < beat + 3.4; b++) {
      if (b < G.FIRST || b >= snap!.end) continue;
      const far = (b - beat) * perBeat, live = T.live(b), u = used.get(b), down = b % 4 === 0;
      g.globalAlpha = Math.max(0, Math.min(1, far < 0 ? 1 + (b - beat) * 4 : (half - far) * 2));
      for (const s of [-1, 1]) {
        if (!live) disc(cx + s * far, y, 0.05, '#6d607c');
        else pill(cx + s * far - 0.07, y - (down ? 0.32 : 0.23), 0.14, down ? 0.64 : 0.46, 0.07, u && b > beat - 0.3 ? (u.ok ? '#8dffb0' : '#ff7d6b') : down ? tint : CREAM);
      }
      g.globalAlpha = 1;
    }
    const since = Math.abs(beat - Math.round(beat)), on = T.live(Math.round(beat)) ? Math.max(0, 1 - since * 5) : 0;
    ring(cx, y, 0.34 + on * 0.08, on ? '#fff' : '#8b7d9b', 0.06 + on * 0.05);
    if (judged && now - judged.at < 0.9) {
      const x = cx + Math.max(-half, Math.min(half, judged.off / T.period * perBeat));
      if (judged.off) line(x, y - 0.42, x, y + 0.42, judged.color, 0.06);
      text(judged.text + (judged.off && Math.abs(judged.off) < 1 ? ` ${ms(judged.off)}` : ''), cx, y + 0.8, 0.36, judged.color, 'center', DISPLAY);
    } else {
      const f = me();
      if (f) text(f.life !== 'in' ? '' : f.groove >= G.SOLO ? 'Solo ready: strike!' : `${KINDS[f.color]} · solo in ${G.SOLO - f.groove} groove`, cx, y + 0.8, 0.28, f.groove >= G.SOLO ? '#ffe14d' : '#b9a9c9');
    }
  }
  return { view, tick, frame };
}

export const offBeat = G.GAME.client({ art, tutorial, open });
