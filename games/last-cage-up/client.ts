import './style.css';
import * as G from './rules.ts';
import * as M from './mine.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import { FONT, Fx, words } from './fx.ts';
import { INK, ORE_COLOR, glint, oreSprite, paintCart, paintMiner, paintOperator } from './folk.ts';
import { Hud, el, type Doom } from './hud.ts';
import { Predictor } from './predict.ts';
import { Dark, World, bandAt, glowSprite, paintCageBack, paintCageFront, paintPithead, paintShed, paintSky, paintWater, type Eye, type Lamp } from './scene.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { controls } from '../../shared/client/controls.ts';
import { fit } from '../../shared/client/draw.ts';
import { padReader, steps, usingPad } from '../../shared/client/pad.ts';
import { Timeline } from '../../shared/client/timeline.ts';
import { touchButton, touchStick, usingTouch } from '../../shared/client/touch.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BEHIND = 0.085;
type Snap = { time: number; v: G.View; own: G.Own; loot: Map<number, G.Loot> };
/** Someone as drawn. The cart trails after them on its rope. */
type Actor = { id: number; x: number; y: number; vx: number; vy: number; a: number; here: boolean; walk: number; face: number; load: number; dig: boolean; dx: number; dy: number; climb: boolean; ram: boolean; stun: boolean; safe: boolean; ride: boolean; kinds: number[]; cart: { x: number; y: number; vy: number; roll: number; tilt: number; set: boolean } };
const newActor = (id: number): Actor => ({ id, x: 0, y: 0, vx: 0, vy: 0, a: 0, here: false, walk: 0, face: 1, load: 0, dig: false, dx: 0, dy: 0, climb: false, ram: false, stun: false, safe: false, ride: false, kinds: [], cart: { x: 0, y: 0, vy: 0, roll: 0, tilt: 0, set: false } });

// What the operator has to say.
const SAY = {
  down: ['Coming down. Try not to look so greedy.', 'Down again. My knees, your fortune.', 'Cage is on its way. Wipe your boots.'],
  arrive: ['Doors are open. She lifts {limit}. I don’t do exceptions.', '{limit}, that’s the limit. I can count. Can you?', 'All aboard. Breathe in.'],
  near: ['That’s near enough the limit, that is.', 'Hm. Getting snug.', 'One more nugget and I’ll sigh.'],
  heavy: ['Too heavy. Somebody’s been at the gold.', 'I’m not lifting that.', 'Too much. No, I won’t say who. …All right, I will, at the bell.'],
  over: ['Scissors, please.', 'Right. Who’s been greedy? I’ve all day. Five seconds, actually.', 'Too heavy. I’ve got shears and no feelings.'],
  cut: ['Snip. Nothing personal, {name}.', 'There goes {name}’s lot. Mind your toes.', '{name} was the heaviest. They usually are.'],
  saved: ['Sensible. Up we go.', 'See? Wasn’t so hard.', 'Lighter. Lovely. Up.'],
  rise: ['Going up. Keep your beards inside.', 'Up we go. Next stop, daylight.', 'Nobody got cut. How dull.'],
  empty: ['Nobody? Suits me.', 'An empty cage. Bliss.'],
  missed: ['{name} missed it again. Deaf as a post.', 'That’s {name} left behind. Shame.'],
  mother: ['Feel that? Something big’s come loose. Five of something.'],
};

function open(ctx: GameContext): GameScreen {
  const { myId, signal, spectating } = ctx;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!, hud = new Hud(spectating);
  const edge = el('div', 'lc-red');
  let reddened = 0;
  cv.ariaLabel = 'The mine';
  const part = (cls: string, label: string, text = '') => { const e = el('div', 'lc-touch ' + cls, text); e.ariaLabel = label; return e; };
  const zMove = part('move', 'Move and dig'), zRam = part('ram', 'Ram', 'RAM'), zDump = part('dump', 'Dump ore', 'DUMP'), zDyn = part('dyn', 'Dynamite', 'TNT');
  ctx.stage.append(cv, el('div', 'lc-dim'), edge, hud.root, ...(spectating ? [] : [zMove, zRam, zDump, zDyn]));
  const read = controls(signal), readPad = padReader(), stick = touchStick(zMove, signal), tRam = touchButton(zRam, signal), tDump = touchButton(zDump, signal), tDyn = touchButton(zDyn, signal);
  const me = new Predictor(), world = new World(), dark = new Dark(), fx = new Fx(still), timeline = new Timeline<Snap>();
  if (spectating) world.dark = 96;
  let snap: Snap | null = null, arrived = 0, role: 'miner' | 'spectator' = spectating ? 'spectator' : 'miner';
  const actors = new Map<number, Actor>(), mine = newActor(myId);
  let acc = 0, prev = { x: 0, y: 0 }, ctl = { dx: 0, dy: 0 };
  let cam = { x: 0, y: 0, k: 0, set: false }, shake = 0, floor = M.SKY, water = 1e9, wheel = 0, sway = 0, flash = 0, hurt = 0;
  let beeped = 99, chipped = 0, stepped = 0, dumped = 0, dug = 0, got = 0, missedBy = false, wasHeavy = 0, creaked = 0, hudAt = 0, mapAt = 0, rammed = false, lastCall = 99;
  const ownDug = new Map<number, number>(), ownTook = new Map<number, number>();
  let later: { at: number; run: () => void }[] = [];
  let noises: { dir: number; loud: number; k: G.Noise['k']; at: number }[] = [];
  let falling: { x: number; y: number; vy: number; a: number; va: number; color: string; kinds: number[] }[] = [];
  let sheds: { x: number; id: number }[] = [];

  const now0 = () => performance.now() / 1000;
  const player = (id: number) => snap?.v.players.find(p => p.id === id);
  const name = (id: number) => player(id)?.name || ctx.players().find(p => p.id === id)?.name || 'Someone';
  const color = (id: number) => COLORS[player(id)?.color ?? 0];
  const clock = () => (snap ? snap.v.clock + now0() - arrived : 0);
  const play = (s: Parameters<typeof A.effect>[0], x = cam.x) => A.effect(s, clock(), Math.max(-1, Math.min(1, (x - cam.x) / 14)));
  let said = 0, saidAt = -9;
  const op = (what: keyof typeof SAY, fill: Record<string, string | number> = {}, always = true) => {
    const now = now0();
    if (!always && now - saidAt < 6) return;
    saidAt = now;
    hud.say(SAY[what][said++ % SAY[what].length].replace(/\{(\w+)\}/g, (_, k) => String(fill[k] ?? '')), now);
  };

  // ---- what the server says ----
  function view(v: G.View, own: G.Own) {
    const now = now0(), first = !snap, was = snap?.v, b0 = me.body;
    role = own.role;
    const old = b0 && { x: b0.x, y: b0.y };
    me.snap(v, own);
    if (me.body) { if (old && me.body) { prev.x += me.body.x - old.x; prev.y += me.body.y - old.y; } else prev = { x: me.body.x, y: me.body.y }; }
    snap = { time: v.time, v, own, loot: new Map(own.loot.map(l => [l[0], l])) };
    arrived = now;
    timeline.push(snap, now);
    if (!me.changed) { world.set({ ...me.ground, cx: v.mine.cx, stops: v.mine.stops }, me.known); me.changed = new Set(); }
    sheds = v.players.filter(p => p.claim >= 0).map(p => ({ x: p.claim + 0.5, id: p.id }));
    for (const e of v.events) publicly(e, v, now);
    for (const e of own.events) event(e, v, now);
    for (const n of own.noise) { noises.push({ ...n, at: now }); if (noises.length > 24) noises.shift(); const x = cam.x + Math.cos(n.dir * Math.PI / 4) * 14; play(S.far(n.k, n.loud), x); if (n.k === 'blast' && !still) shake = Math.max(shake, 0.08 * n.loud); }
    if (was?.phase === 'intro' && v.phase === 'play') { play(S.go); hud.call('DIG!', '#ffcf3a', now, 'Ore in your cart, and your cart in the cage'); }
    if (v.phase === 'intro' && Math.ceil(v.left) < beeped && v.left <= 3) { beeped = Math.ceil(v.left); play(S.tick(11 - beeped, false)); }
    const c = v.cage, secs = Math.ceil(v.left);
    if (v.phase === 'play' && c.state === 'boarding' && v.left <= 10 && secs < beeped) { beeped = secs; const aboard = c.aboard.includes(myId); play(S.tick(secs, !aboard)); if (secs <= 3 && secs > 0 && !spectating && role === 'miner') hud.call(String(secs), aboard ? '#ffcf3a' : '#ff6a4a', now, aboard ? '' : 'Get to the cage!', 0.95); }
    if (c.state !== 'boarding' && v.phase === 'play') beeped = 99;
    if (was?.cage.state === 'parked' && c.state === 'moving') op('down', {}, false);
    if (c.state === 'boarding') { const h = c.weight > c.limit ? 2 : c.weight > c.limit * 0.88 ? 1 : 0; if (h > wasHeavy) op(h === 2 ? 'heavy' : 'near', {}, h === 2); if (h === 2 && wasHeavy < 2) play(S.creak); wasHeavy = h; } else wasHeavy = 0;
    if (was && was.cage.state !== 'overload' && c.state === 'overload') { play(S.overload); op('over'); hud.hush(); if (!still) shake = 0.35; lastCall = 99; }
    if (c.state === 'overload') { if (now > creaked) { creaked = now + 0.8; play(S.creak); } const n = Math.ceil(c.left); if (n < lastCall) { lastCall = n; play(S.tick(Math.max(1, n + 1), true)); } } else lastCall = 99;
    if (was?.cage.state === 'overload' && c.state === 'rising' && !c.cut.length) op('saved');
    if (v.phase === 'over') hud.finish(v, myId);
    if (was && was.phase !== 'over' && v.phase === 'over') play(S.award);
    if (first) { cam.set = false; floor = c.floor; water = v.water; }
    paintHud(now);
    ctx.hint(spectating ? '' : role === 'spectator' ? 'You’re in from the next match.' : v.phase === 'over' ? '' : usingTouch() && !usingPad() ? 'Drag on the left to move, dig and climb.' : usingPad() ? 'Left stick moves and digs, A rams, B throws out your cheapest ore, Y drops dynamite.' : 'WASD moves, digs and climbs. Space rams. E throws out your cheapest ore. Q drops dynamite.');
  }
  function publicly(e: G.GameEvent, v: G.View, now: number) {
    const c = v.cage;
    // Payday has the screen to itself first.
    if (e.e === 'trip' && e.n > 1) { later.push({ at: now + 1.5, run: () => hud.call(e.n === v.trips ? 'LAST TRIP' : `TRIP ${e.n}`, '#ffcf3a', now0(), e.n === v.trips ? 'The mine is flooding. What you leave below is lost.' : `The cage only lifts ${c.limit} now`, 2.4) }); if (e.n === v.trips) { play(S.mother); op('mother'); if (!still) shake = 0.5; } else play(S.go); }
    else if (e.e === 'arrive') { play(S.arrive); op('arrive', { limit: c.limit }); if (!still) fx.dust(v.mine.cx + 0.5, v.mine.stops[v.trip - 1], 16, '#c9a98a', 6); }
    else if (e.e === 'board') { play(S.board); if (e.id === myId) fx.say(mine.x, mine.y - 2.4, 'Aboard', '#8ef06a', now, 1.4); }
    else if (e.e === 'off') play(S.off);
    else if (e.e === 'bell') { play(S.bell); missedBy = role === 'miner' && !c.aboard.includes(myId); if (missedBy) { hud.call('MISSED IT!', '#ff6a4a', now, v.trip === v.trips ? 'That was the last cage up' : 'You keep your cart. Another cage comes next trip.', 2.6); play(S.missed); } }
    else if (e.e === 'cut') snip(e.id, e.value, v, now);
    else if (e.e === 'rise') { play(S.rise); if (!c.cut.length) op(c.aboard.length ? 'rise' : 'empty', {}, false); }
    else if (e.e === 'bank') {
      hud.pay(e.lines, v, { myId, name, watching: spectating || role === 'spectator' }, e.trip, now);
      const own = e.lines.find(l => l.id === myId);
      if (own && own.ore + own.split) { play(S.bank); const sum = own.ore + own.bonus + own.split; fx.say(mine.x, mine.y - 2, `+${sum} banked`, '#ffcf3a', now, 2, 0, 2); fx.coins(mine.x, mine.y, 16); } else play(S.award);
      const out = v.players.filter(p => !e.lines.some(l => l.id === p.id));
      if (out.length === 1 && out[0].id !== myId) op('missed', { name: name(out[0].id) }, false);
    }
  }
  function snip(id: number, value: number, v: G.View, now: number) {
    const own = id === myId, a = own ? mine : actors.get(id);
    play(S.cut); const who = name(id);
    hud.call(own ? 'SNIP! YOURS.' : 'SNIP!', color(id), now, own ? `${value} of ore, gone. You still ride up.` : `${who}’s cart is gone. ${value} of ore with it.`, 2.4);
    op('cut', { name: who });
    if (!still) shake = 0.7;
    flash = own ? 0.8 : 0.35;
    const x = a?.cart.x ?? v.mine.cx + 0.5, y = v.cage.floor;
    falling.push({ x, y: y - 0.1, vy: 1, a: 0, va: (Math.random() - 0.5) * 9, color: color(id), kinds: a?.kinds.length ? [...a.kinds] : [0, 0, 0] });
    fx.chips(x, y - 1, 22, ['#8d7d88', color(id), '#ffcf3a'], 9);
  }
  function event(e: G.GameEvent, v: G.View, now: number) {
    if (e.e === 'dug') { const i = Math.floor(e.y) * v.mine.W + Math.floor(e.x); if (now - (ownDug.get(i) ?? -9) < 1.2) return; crumble(e.x, e.y, e.m, e.k); play(S.crumble(e.m, 0.5), e.x); }
    else if (e.e === 'ram') { if (e.id !== myId) play(S.ram, e.x); }
    else if (e.e === 'hit') {
      play(S.hit, e.x); fx.ring(e.x, e.y, '#fff0c8', now); fx.chips(e.x, e.y, 14, [color(e.id), '#ffcf3a', '#fff0c8'], 9);
      const own = e.id === myId, by = e.by === myId;
      if (own) { hurt = 1; if (!still) shake = 0.45; if (!v.cage.aboard.includes(myId)) hud.call('RAMMED!', '#ff6a4a', now, e.n ? `${name(e.by)} knocked ${e.value} out of your cart` : `by ${name(e.by)}`, 1.4); }
      else if (by) { if (!still) shake = 0.25; rammed = true; }
      fx.say(e.x, v.cage.aboard.includes(e.id) ? e.y + 2.6 : e.y - 1.5, e.n ? `−${e.value}` : 'BONK', own ? '#ff6a4a' : by ? '#ffcf3a' : '#fff0c8', now, by || own ? 1.5 : 1.1);
    } else if (e.e === 'spill') {
      if (e.id === myId && e.n === 1 && now - dumped < 0.5) return;
      play(S.spill, e.x); if (e.n > 1) fx.say(e.x, e.y - 1.4, `spilled ${e.n}`, e.id === myId ? '#ff9a6a' : '#e9d6a8', now, 0.9);
    } else if (e.e === 'fuse') play(S.fuse, e.x);
    else if (e.e === 'blast') { play(S.blast, e.x); if (!still) { const d = Math.hypot(e.x - cam.x, e.y - cam.y); shake = Math.max(shake, Math.min(1, 9 / (d + 4))); flash = Math.max(flash, Math.min(0.75, 7 / (d + 4))); } fx.boom(e.x, e.y, now); }
    else if (e.e === 'take') { const early = now - (ownTook.get(e.id) ?? -9) < 1.5; if (early && !e.from) return; if (!early) got++; if (!early || e.from) play(e.from ? S.steal : S.ore(e.kind)); fx.say(mine.x, v.cage.aboard.includes(myId) ? mine.y + 2 : mine.y - 1.2, e.from ? `+${G.VALUE[e.kind]} stolen from ${name(e.from)}` : `+${G.VALUE[e.kind]}`, e.from ? '#8ef06a' : ORE_COLOR[e.kind], now, e.from ? 1.15 : 1, e.kind); }
    else if (e.e === 'full') { play(S.full); fx.say(mine.x, mine.y - 1.9, 'Cart full', '#ff9a6a', now, 1.1); }
  }
  const crumble = (x: number, y: number, m: number, k: number) => { const b = bandAt(x, y); fx.chips(x, y, m === M.DIRT || m === M.RUBBLE ? 7 : 10, [m === M.HARD ? b.hard : m === M.ROCK ? b.stone : b.fill, b.lit], 5); fx.dust(x, y, 2, b.lit, 1.6); if (k && k <= 5) fx.chips(x, y, 5, [ORE_COLOR[k]], 6); };

  // ---- playing ----
  const keys = new Set<string>(), tapped = new Set<string>();
  addEventListener('keydown', e => {
    if (!['KeyE', 'KeyQ'].includes(e.code) || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('button,input,select'))) return;
    e.preventDefault(); keys.add(e.code); tapped.add(e.code);
  }, { signal });
  addEventListener('keyup', e => keys.delete(e.code), { signal });
  addEventListener('blur', () => keys.clear(), { signal });
  function tick() {
    acc -= TICK;
    const k = read(), pad = readPad(), s = stick(), on = (c: string) => keys.has(c) || tapped.has(c);
    const c = { dx: k.dx, dy: k.dy, ram: k.a, dump: on('KeyE'), dyn: on('KeyQ') };
    tapped.clear();
    if (pad) { const d = steps(pad); if (d.dx || d.dy) Object.assign(c, d); c.ram ||= pad.held('A', 'RB', 'RT'); c.dump ||= pad.held('B', 'X'); c.dyn ||= pad.held('Y', 'LT'); }
    const r = tRam(), d = tDump(), y = tDyn();
    if (usingTouch() && !usingPad()) { const n = Math.hypot(s.x, s.y); if (n) { c.dx = Math.abs(s.x / n) > 0.42 ? Math.sign(s.x) : 0; c.dy = Math.abs(s.y / n) > 0.42 ? Math.sign(s.y) : 0; } c.ram ||= r; c.dump ||= d; c.dyn ||= y; }
    if (!snap || role !== 'miner' || spectating) return;
    ctl.dx = c.dx; ctl.dy = c.dy;
    const b = me.body;
    if (b) { prev.x = b.x; prev.y = b.y; }
    const { input, hits } = me.tick(c);
    if (input) ctx.send(input);
    const now = now0();
    for (const h of hits) {
      if (h.e === 'dug') {
        const x = h.i % me.ground.W + 0.5, y2 = Math.floor(h.i / me.ground.W) + 0.5, m = M.matOf(h.v), o = M.oreOf(h.v);
        if (now - (ownDug.get(h.i) ?? -9) < 0.6) continue; // dug again after a correction
        ownDug.set(h.i, now); if (ownDug.size > 200) ownDug.delete(ownDug.keys().next().value!);
        if (me.known[h.i]) { crumble(x, y2, m, o); dug++; play(S.crumble(m)); if (m === M.HARD && !still) shake = Math.max(shake, 0.1); }
        if (o && h.kept) { got++; play(S.ore(o)); fx.say(x, y2 - 0.6, `+${G.VALUE[o]}`, ORE_COLOR[o], now, o === 1 ? 0.85 : 1.1, o); }
      } else if (h.e === 'land') { if (h.drop > 3) { play(S.land(h.drop)); if (b) fx.dust(b.x, b.y + 0.7, Math.min(10, h.drop), '#c9a98a', 3); if (h.drop > 10 && !still) shake = Math.max(shake, 0.15); } }
      else if (h.e === 'ram') { play(S.ram); if (b) fx.dust(b.x - b.rx * 0.6, b.y + 0.4, 6, '#e9d6a8', 3); }
      else if (h.e === 'take') { if (now - (ownTook.get(h.id) ?? -9) > 1.5) { got++; play(S.ore(h.kind)); fx.say(mine.x, mine.y + (snap.v.cage.aboard.includes(myId) ? 2 : -1.2), `+${G.VALUE[h.kind]}`, ORE_COLOR[h.kind], now, 1, h.kind); } ownTook.set(h.id, now); if (ownTook.size > 80) ownTook.delete(ownTook.keys().next().value!); }
      else { dumped = now; play(S.dump); fx.say(mine.x, mine.y - 1.2, `−${G.VALUE[h.kind]}`, '#e9d6a8', now, 0.9, h.kind); }
    }
    const after = me.body;
    if (after?.dig.length && now > chipped) {
      chipped = now + 0.15;
      const i = after.dig[0], v = me.ground.cells[i], m = M.matOf(v), x = i % me.ground.W + 0.5, yy = Math.floor(i / me.ground.W) + 0.5, t = bandAt(x, yy);
      play(S.chip(m)); fx.chips(x - Math.sign(x - after.x) * 0.4, yy - Math.sign(yy - after.y) * 0.3, 3, [m === M.HARD ? t.hard : m === M.ROCK ? t.stone : t.fill, t.lit], 4);
    }
    if (after && (after.ground || after.grip) && Math.hypot(after.vx, after.vy) > 2 && now > stepped) { stepped = now + 0.19 / P.pace(P.load(after)); play(S.step); if (after.cart.length && Math.random() < 0.6) play(S.squeak(P.load(after) / 20)); }
  }
  const snapBodyLoad = () => (me.body ? P.load(me.body) : 0);

  /** The heaviest cart aboard, if all of them can be seen. */
  function doom(): Doom {
    if (!snap) return null;
    const { v, own } = snap, list = v.cage.aboard.map((id, i) => ({ id, i, load: id === myId && me.body ? P.load(me.body) : own.seen.find(s => s.id === id)?.load ?? -1 }));
    if (!list.length || list.some(l => l.load < 0)) return null;
    const d = list.sort((a, b) => b.load - a.load || b.i - a.i)[0];
    return d.load ? { id: d.id, name: name(d.id), color: player(d.id)?.color ?? 0, load: d.load, mine: d.id === myId } : null;
  }
  const touching = () => usingTouch() && !usingPad();
  function coach(v: G.View) {
    if (role !== 'miner' || !me.body) return '';
    const c = v.cage, aboard = c.aboard.includes(myId), t = touching(), pad = usingPad(), down = t ? 'the stick' : pad ? 'the left stick' : '[S]', ram = t ? 'RAM' : pad ? '[A]' : '[Space]', near = snap!.own.seen.find(s => Math.hypot(s.x - mine.x, s.y - mine.y) < 6 && !s.ride);
    if (v.trip === v.trips && !v.left && !aboard && c.state !== 'boarding') return 'That was the last cage. What’s in your cart is the mountain’s now.';
    if (c.state === 'overload') return '';
    if (v.trip > 2 && !(c.state === 'boarding' && c.weight > c.limit && aboard)) return '';
    if (c.state === 'boarding') {
      if (aboard) return c.weight > c.limit ? `Too heavy! Stay put and hope, or throw some out with ${t ? 'DUMP' : pad ? '[B]' : '[E]'}.` : 'Good. Only ore that’s aboard when it leaves is yours.';
      return v.trip === 1 || v.left < 10 ? 'Follow the arrow into the cage before the bell.' : '';
    }
    if (c.state === 'rising') return v.trip === 1 && !c.cut.includes(myId) ? missedBy ? 'You missed it. Keep your cart: another cage comes next trip.' : 'Everything in your cart gets banked up top.' : '';
    if (near && !rammed) return `${name(near.id)}! Press ${ram} to ram them and grab what spills.`;
    if (v.trip > 1) return '';
    if (c.state === 'moving') return 'The cage is coming down. Follow the arrow.';
    if (dug < 5) return `Dig down with ${down}. Just push into the ground.`;
    if (got < 2) return 'Glinting things are ore. Dig into them to fill your cart.';
    if (me.body && P.load(me.body) >= 18) return `Cart’s full. Hold ${t ? 'DUMP' : pad ? '[B]' : '[E]'} to throw out the cheapest, and make room for better.`;
    if (got < 5) return 'Gold pays most and weighs most. A heavy cart is slow and loud.';
    return snapBodyLoad() > 12 ? 'Heavy cart! The cage has a limit, and the heaviest cart gets cut.' : 'Climb any wall by pushing into it and up. Be near the arrow when the cage comes.';
  }
  function paintHud(now: number) {
    const { v, own } = snap!;
    hudAt = now;
    const b = me.body;
    hud.setDepth(b ? (b.y < M.SKY ? 'Surface' : `${Math.round((b.y - M.SKY) * 2)} ft down`) : `Cage ${v.cage.floor <= M.SKY ? 'up top' : `${Math.round((v.cage.floor - M.SKY) * 2)} ft down`}`);
    const line = coach(v);
    hud.update({ v, myId, name, watching: spectating || role === 'spectator', cart: b ? b.cart : null, load: b ? P.load(b) : 0, sticks: own.sticks, aboard: v.cage.aboard.includes(myId), cool: b?.cool ?? 0, doom: v.cage.state === 'overload' || v.cage.state === 'boarding' ? doom() : null, coach: line, touch: touching(), pad: usingPad() }, now);
    if (now > mapAt) { mapAt = now + 0.12; minimap(v); }
  }
  function minimap(v: G.View) {
    const m = hud.map, c = m.getContext('2d')!, { W, H, cx } = v.mine;
    const r = m.clientWidth * (devicePixelRatio || 1), px = Math.max(1, r / W), mw = Math.round(W * px), mh = Math.round((H - M.SKY + 8) * px);
    if (!m.clientWidth) return;
    if (m.width !== mw || m.height !== mh) { m.width = mw; m.height = mh; }
    c.imageSmoothingEnabled = false; c.drawImage(world.map, 0, M.SKY - 8, W, H - M.SKY + 8, 0, 0, mw, mh);
    const X = (x: number) => x * px, Y = (y: number) => (y - M.SKY + 8) * px, trip = v.cage.state === 'rising' ? Math.min(v.trips, v.trip + 1) : v.trip, stop = v.mine.stops[trip - 1], d = Math.max(3, mw / 40);
    c.fillStyle = '#ffcf3a'; c.fillRect(X(cx - 9), Y(stop - 5), X(19), Y(6) - Y(0)); c.fillStyle = '#26131a'; c.fillRect(X(cx - 8), Y(stop - 4), X(17), Y(4) - Y(0));
    c.fillStyle = v.cage.state === 'overload' ? '#ff4a30' : '#ffcf3a'; c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.roundRect(X(cx + 0.5) - d * 0.8, Y(v.cage.floor) - d * 1.5, d * 1.6, d * 1.5, 2); c.fill(); c.stroke();
    if (v.water < H) { c.fillStyle = '#3fa7b8aa'; c.fillRect(0, Y(v.water), mw, mh); }
    for (const a of actors.values()) if (a.here) { c.fillStyle = color(a.id); c.beginPath(); c.arc(X(a.x), Y(a.y), d * 0.6, 0, 7); c.fill(); c.stroke(); }
    if (me.body) { const pulse = still ? 0 : Math.sin(now0() * 6) * 0.5 + 0.5; c.strokeStyle = '#fff8ea'; c.lineWidth = 2; c.beginPath(); c.arc(X(mine.x), Y(mine.y), d * (1 + pulse * 0.5), 0, 7); c.stroke(); c.fillStyle = color(myId); c.beginPath(); c.arc(X(mine.x), Y(mine.y), d * 0.8, 0, 7); c.fill(); }
  }

  // ---- drawing ----
  const lamps: Lamp[] = [], pool: Lamp[] = [];
  const lamp = (x: number, y: number, r: number, a: number, warm: number, cast = false) => { const l = pool[lamps.length] ?? (pool[lamps.length] = { x, y, r, a, warm, cast }); l.x = x; l.y = y; l.r = r; l.a = a; l.warm = warm; l.cast = cast; lamps.push(l); };
  const open = (x: number, y: number) => { if (y < M.SKY) return true; const { W, H, cells } = me.ground, i = Math.floor(x), j = Math.floor(y); return i >= 0 && j >= 0 && i < W && j < H && M.matOf(cells[j * W + i]) === M.AIR; };
  /** The cart is dragged on its rope, falls, and rests on what it is on. */
  function drag(a: Actor, dt: number) {
    const c = a.cart, rope = 1.12, hx = a.x, hy = a.y + 0.35;
    if (!c.set || Math.hypot(c.x - hx, c.y - hy) > 4) { c.x = hx - a.face * 0.9; c.y = hy + 0.3; c.vy = 0; c.set = true; if (!open(c.x, c.y)) c.x = hx; }
    const n = Math.max(1, Math.ceil(dt / 0.02)), d = dt / n, x0 = c.x;
    for (let i = 0; i < n; i++) {
      c.vy = Math.min(16, c.vy + 34 * d);
      let ny = c.y + c.vy * d;
      if (a.ride && ny + 0.16 > floor) { ny = floor - 0.16; c.vy = 0; } else if (!a.ride && !open(c.x, ny + 0.1)) { ny = Math.min(c.y, Math.floor(ny + 0.1) - 0.1); if (!open(c.x, ny)) ny = c.y; c.vy = 0; }
      c.y = ny;
      const dx = c.x - hx, dy = c.y - hy, far = Math.hypot(dx, dy);
      if (far > rope) { const nx = hx + dx / far * rope, ny = hy + dy / far * rope; if (a.ride || open(nx, c.y) || !open(c.x, c.y)) c.x = nx; if (a.ride ? ny < floor - 0.05 : open(c.x, ny) || !open(c.x, c.y)) { if (ny < c.y) c.vy = Math.min(0, c.vy); c.y = ny; } if (Math.hypot(c.x - hx, c.y - hy) > rope * 1.35) { c.x += (nx - c.x) * 0.3; c.y += (ny - c.y) * 0.3; } }
    }
    c.roll += (c.x - x0) * 5;
    const hang = c.y - hy > 0.75 && !a.ride && open(c.x, c.y + 0.3), want = hang ? Math.max(-0.5, Math.min(0.5, (hx - c.x) * 0.9)) : 0;
    c.tilt += (want - c.tilt) * Math.min(1, dt * 12);
  }
  function drawActor(e: Eye, a: Actor, now: number, who: number) {
    const cut = snap!.v.cage.cut.includes(who) && a.ride, c = a.cart, k = e.k, X = (x: number) => (x - e.x) * k + e.w / 2, Y = (y: number) => (y - e.y) * k + e.h / 2, col = color(who);
    g.globalAlpha = a.a;
    if (!cut) {
      g.strokeStyle = INK; g.lineWidth = k * 0.08; g.lineCap = 'round'; g.beginPath(); g.moveTo(X(a.x - a.face * 0.1), Y(a.y + 0.25)); g.quadraticCurveTo(X((a.x + c.x) / 2), Y((a.y + c.y) / 2 + 0.25), X(c.x), Y(c.y - 0.5)); g.stroke(); g.strokeStyle = '#c9a06a'; g.lineWidth = k * 0.035; g.stroke();
      g.save(); g.translate(X(c.x), Y(c.y + 0.1)); g.scale(k, k); if (c.tilt) g.rotate(c.tilt); paintCart(g, a.kinds, col, c.roll); g.restore();
    }
    if (a.ram && !still) for (let i = 1; i < 4; i++) { g.globalAlpha = a.a * 0.16 * (4 - i); g.save(); g.translate(X(a.x - a.vx * 0.02 * i), Y(a.y - a.vy * 0.02 * i)); g.scale(k, k); paintMiner(g, { ...pose(a, who, now) }); g.restore(); }
    g.globalAlpha = a.a;
    g.save(); g.translate(X(a.x), Y(a.y)); g.scale(k, k);
    if (a.safe && !a.ride && snap!.v.phase === 'play') { g.strokeStyle = '#fff3c4'; g.globalAlpha = a.a * (0.4 + (still ? 0 : Math.sin(now * 12) * 0.2)); g.lineWidth = 0.08; g.setLineDash([0.3, 0.2]); g.beginPath(); g.ellipse(0, -0.1, 0.92, 1.12, 0, 0, 7); g.stroke(); g.setLineDash([]); g.globalAlpha = a.a; }
    paintMiner(g, pose(a, who, now));
    g.restore(); g.globalAlpha = 1;
  }
  const posed = { color: '', who: 0, face: 1, walk: 0, speed: 0, vy: 0, dig: false, dx: 0, dy: 0, climb: false, ram: false, stun: false, now: 0, still };
  function pose(a: Actor, who: number, now: number) { posed.color = color(who); posed.who = who; posed.face = a.face; posed.walk = a.walk; posed.speed = Math.abs(a.vx); posed.vy = a.vy; posed.dig = a.dig; posed.dx = a.dx; posed.dy = a.dy; posed.climb = a.climb; posed.ram = a.ram; posed.stun = a.stun; posed.now = now; return posed; }
  /** What is in a cart nobody has looked into: lumps, by weight. */
  const lumps = (load: number, have: number[]) => { const n = Math.ceil(load / 1.6); while (have.length < n) have.push(0); if (have.length > n) have.length = n; return have; };

  function frame(now: number, dt: number) {
    const { w, h } = fit(g);
    if (!snap || !w || !h) return;
    const { v } = snap, dpr = w / cv.clientWidth || 1, { W, H, cx, stops } = v.mine;
    if (later.length) { const due = later.filter(l => l.at <= now); later = later.filter(l => l.at > now); for (const l of due) l.run(); }
    acc = Math.min(TICK, acc + dt); me.fade(dt);
    const { a: s0, b: s1, f } = timeline.at(now, BEHIND);
    const lerp = (a: number, b: number) => a + (b - a) * f, jump = Math.abs(s1.v.cage.floor - s0.v.cage.floor) > 6, wasFloor = floor;
    floor = jump ? s1.v.cage.floor : lerp(s0.v.cage.floor, s1.v.cage.floor);
    wheel += (floor - wasFloor) * 0.9; sway = Math.max(-0.35, Math.min(0.35, sway)); sway += ((still ? 0 : Math.sin(now * 1.7) * 0.1 + (floor - wasFloor) * 0.4) - sway) * Math.min(1, dt * 4);
    water = lerp(s0.v.water, s1.v.water);
    if (me.changed?.size) { world.touch(me.changed); me.changed.clear(); }
    else if (!me.changed) { world.set({ ...me.ground, cx, stops }, me.known); me.changed = new Set(); }

    // Where everybody is.
    const b = me.body;
    if (b) {
      const t = Math.max(0, Math.min(1, acc / TICK)), far = Math.hypot(b.x - prev.x, b.y - prev.y) > 2;
      mine.x = (far ? b.x : prev.x + (b.x - prev.x) * t) + me.off.x; mine.y = b.ride ? floor - P.HH : (far ? b.y : prev.y + (b.y - prev.y) * t) + me.off.y;
      mine.vx = b.vx; mine.vy = b.ride ? 0 : b.vy; mine.face = b.face || 1; mine.load = P.load(b); mine.dig = b.dig.length > 0; mine.dx = ctl.dx; mine.dy = ctl.dy; mine.climb = b.grip && !b.ground; mine.ram = b.ram > 0; mine.stun = b.stun > 0; mine.safe = b.safe > 0; mine.ride = b.ride; mine.kinds = b.cart; mine.a = 1; mine.here = true;
      mine.walk += (Math.abs(b.vx) + (mine.climb ? Math.abs(b.vy) : 0)) * dt; drag(mine, dt);
    } else mine.a = 0;
    for (const a of actors.values()) a.here = false;
    for (const p of s1.own.seen) {
      let a = actors.get(p.id);
      if (!a) actors.set(p.id, (a = newActor(p.id)));
      const q = s0.own.seen.find(o => o.id === p.id) ?? p, leap = Math.hypot(p.x - q.x, p.y - q.y) > 3;
      if (leap || a.a === 0) a.cart.set = a.cart.set && !leap;
      a.x = leap ? p.x : lerp(q.x, p.x); a.y = p.ride ? floor - P.HH : leap ? p.y : lerp(q.y, p.y); a.vx = p.vx; a.vy = p.ride ? 0 : p.vy; a.face = p.face || 1; a.load = p.load; a.dig = p.dig; a.ram = p.ram; a.stun = p.stun; a.safe = p.safe; a.ride = p.ride; a.here = true; a.a = Math.min(1, a.a + dt * 8);
      a.dx = Math.abs(p.vx) > 0.5 || Math.abs(p.vy) < 0.5 ? a.face : 0; a.dy = Math.abs(p.vy) > 1 ? Math.sign(p.vy) : 0;
      a.climb = !p.ride && open(a.x, a.y + 1.05) && Math.abs(p.vy) < 9 && (!open(a.x - 1.2, a.y) || !open(a.x + 1.2, a.y)) && a.y > M.SKY;
      a.walk += (Math.abs(p.vx) + (a.climb ? Math.abs(p.vy) : 0)) * dt; lumps(p.load, a.kinds); drag(a, dt);
    }
    for (const a of actors.values()) if (!a.here && (a.a -= dt * 4) <= 0) actors.delete(a.id);

    // The camera.
    const base = Math.round(Math.sqrt(w * h / (28 * 15.5))), riding = !!b?.ride;
    let tx: number, ty: number, tk = base;
    if (b) { tx = mine.x + mine.vx * 0.22; ty = mine.y + (riding ? 0 : Math.max(-2.2, Math.min(2.8, mine.vy * 0.16))) - 0.2; if (riding && v.cage.state === 'overload') { tx = cx + 0.5; const low = cv.clientHeight < 480; ty = floor - (low ? 2.2 : 3.4); tk = base * (low ? 0.92 : 1.16); } if (!riding && v.cage.aboard.includes(myId)) ty = floor - 2.9; else if (riding) ty -= 1.9; if (v.phase === 'intro') ty -= 1.4; }
    else { tx = cx + 0.5; tk = base * 0.8; const up = v.cage.state === 'parked' && v.phase === 'play' && v.left < 34; ty = (up ? stops[v.trip - 1] : floor) - 2.2; if (floor < M.SKY + 1 && !up) ty = M.SKY - 1.5; if (v.cage.state === 'overload') { ty = floor - 3.8; tk = base; } }
    const wide = w / tk, high = h / tk;
    if (wide < W) tx = Math.max(wide / 2 - 1.5, Math.min(W + 1.5 - wide / 2, tx)); else tx = W / 2;
    ty = Math.max(high / 2 - 4, Math.min(H + 2 - high / 2, ty));
    if (!cam.set || Math.hypot(tx - cam.x, ty - cam.y) > 45) cam = { x: tx, y: ty, k: tk, set: true };
    const ease = 1 - Math.exp(-dt * (b ? 7 : 2.4)); cam.x += (tx - cam.x) * ease; cam.y += (ty - cam.y) * ((riding || !b) && v.cage.state === 'rising' ? 1 - Math.exp(-dt * 14) : ease); cam.k += (tk - cam.k) * (1 - Math.exp(-dt * 5)); if (Math.abs(cam.k - tk) < 0.05) cam.k = tk;
    shake = Math.max(0, shake - dt * 1.4); flash = Math.max(0, flash - dt * 2.2); hurt = Math.max(0, hurt - dt * 2);
    const e: Eye = { x: cam.x + (Math.random() - 0.5) * shake * 0.7, y: cam.y + (Math.random() - 0.5) * shake * 0.7, k: cam.k, w, h };
    const k = e.k, X = (x: number) => (x - e.x) * k + w / 2, Y = (y: number) => (y - e.y) * k + h / 2, units = () => g.setTransform(k, 0, 0, k, w / 2 - e.x * k, h / 2 - e.y * k), pixels = () => g.setTransform(1, 0, 0, 1, 0, 0);
    const left = e.x - w / 2 / k, right = e.x + w / 2 / k, top = e.y - h / 2 / k, bottom = e.y + h / 2 / k;

    g.fillStyle = '#140a12'; g.fillRect(0, 0, w, h);
    if (top < M.SKY) {
      paintSky(g, e, (v.trip - 1) / Math.max(1, v.trips - 1));
      units();
      if (right > cx - 6 && left < cx + 16) paintPithead(g, cx, wheel);
      for (const s of sheds) if (s.x > left - 6 && s.x < right + 4) { const p = player(s.id); paintShed(g, s.x + (s.x < cx ? -3.2 : 3.2), p ? COLORS[p.color] : '#8d7a68', p ? name(p.id) : '', p?.banked ?? 0); }
      pixels();
    }
    world.draw(g, e, base);
    // Ore winks, each bit in its own time.
    if (!still) for (let y = Math.max(M.SKY, Math.floor(top)); y <= bottom; y++) for (let x = Math.max(0, Math.floor(left)); x <= right; x++) {
      const i = y * W + x;
      if (y >= H || x >= W || !me.known[i] || !M.oreOf(me.ground.cells[i])) continue;
      const s = Math.sin(now * 1.7 + x * 2.3 + y * 1.1);
      if (s > 0.86) glint(g, X(x + 0.62), Y(y + 0.34), k * 0.42 * (s - 0.86) / 0.14);
    }
    if (b) cracks(b, X, Y, k);
    // The next stop calls attention to itself.
    const trip = v.cage.state === 'rising' ? Math.min(v.trips, v.trip + 1) : v.trip, stop = stops[trip - 1];
    const overCage = v.cage.state === 'overload' || v.cage.weight > v.cage.limit, pulse = overCage && !still ? (Math.sin(now * 14) + 1) / 2 : +overCage;
    units();
    if (right > cx - 6 && left < cx + 7) { paintCageBack(g, cx, floor, pulse, sway); g.save(); g.translate(cx - 1.5, floor - 0.8); paintOperator(g, now - saidAt < 2, now); g.restore(); }
    pixels();

    // Loose ore.
    for (const l of s1.own.loot) {
      if (now - (ownTook.get(l[0]) ?? -9) < 0.35) continue; // in the cart already, as far as we know
      const q = s0.loot.get(l[0]) ?? l, x = lerp(q[2], l[2]), y = lerp(q[3], l[3]), r = l[1] === 5 ? 1 : l[1] === 3 ? 0.66 : 0.56, bob = still ? 0 : Math.sin(now * 3 + l[0] % 7) * 0.04;
      if (x < left - 1 || x > right + 1 || y < top - 1 || y > bottom + 1) continue;
      if (l[1] === 5) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.7; g.drawImage(glowSprite('#ffd060'), X(x - 2), Y(y - 2), k * 4, k * 4); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
      g.globalAlpha = l[4] > 0.4 ? 0.45 : 1; // not ours to pick up yet
      g.drawImage(oreSprite(l[1]), X(x - r / 2), Y(y - r / 2 + 0.02 + bob - (r - 0.4) * 0.3), r * k, r * k); g.globalAlpha = 1;
    }
    for (const a of actors.values()) drawActor(e, a, now, a.id);
    if (b) drawActor(e, mine, now, myId);
    falling = falling.filter(q => q.y < bottom + 4);
    for (const q of falling) { q.vy += 30 * dt; q.y += q.vy * dt; q.a += q.va * dt; g.save(); g.translate(X(q.x), Y(q.y)); g.scale(k, k); g.rotate(q.a); paintCart(g, q.kinds, q.color, q.a); g.restore(); if (!still) fx.chips(q.x, q.y, 1, ['#ffcf3a', '#e4eef2'], 3); }
    for (const s of snap.own.lit) stickOf(s, X, Y, k, now);
    units();
    if (right > cx - 6 && left < cx + 7) paintCageFront(g, cx, floor, v.cage.state === 'overload' || v.cage.state === 'rising', v.cage.weight, v.cage.limit, pulse, sway);
    pixels();
    fx.draw(g, e, dt, now);
    if (water < H) { paintWater(g, e, water, now, still); if (b && mine.y + 0.8 > water) { mine.a = 0.6; drawActor(e, mine, now, myId); mine.a = 1; } }

    // Light.
    lamps.length = 0;
    const flick = still ? 0 : Math.sin(now * 9) * 0.12 + Math.sin(now * 23) * 0.06;
    if (b) lamp(mine.x, mine.y - 0.3, G.LAMP + 1.6 + flick, 1, 0.09, true);
    for (const a of actors.values()) lamp(a.x, a.y - 0.3, 6 + flick, a.a, v.cage.aboard.includes(a.id) ? 0 : 0.07 * a.a);
    lamp(cx + 0.5 + sway, floor - M.TALL + 0.9, 8 + flick, 1, overCage ? 0.2 : 0.12);
    for (const s of stops) if (Math.abs(s - e.y) < 24) for (const dx of [-7.4, 8.4]) { lamp(cx + dx, s - 3.2, s === stop ? 6.5 + flick : 4, s === stop ? 0.95 : 0.5, s === stop ? 0.12 : 0.04); }
    for (const s of snap.own.lit) lamp(s[0], s[1], 7 + flick * 3, 1, 0.3);
    for (const l of s1.own.loot) if (l[1] === 5) lamp(l[2], l[3], 4, 0.9, 0.2);
    for (const q of fx.booms) lamp(q.x, q.y, 14 * (1 - (now - q.at) / 0.7), 1, 0.6);
    dark.paint(g, e, world.land, lamps, spectating || role === 'spectator' ? 0.5 : 0.74);

    labels(e, X, Y, now, dpr);
    fx.words(g, e, now, dpr);
    // Over everything: the edges of the screen.
    const boarding = v.phase === 'play' && v.cage.state === 'boarding', rush = boarding && v.left < 6 && role === 'miner', out = rush && !v.cage.aboard.includes(myId);
    const beat = still ? 0.5 : 0.5 + 0.5 * Math.sin(now * (v.left < 4 ? 18 : 10));
    const alarm = v.cage.state === 'overload' && v.phase === 'play' && (v.cage.aboard.includes(myId) || spectating);
    const red = Math.round(50 * Math.max(out ? (0.3 + 0.6 * (1 - v.left / 6)) * (0.5 + beat * 0.5) : 0, alarm ? 0.45 + beat * 0.3 : 0, hurt * 0.9)) / 50;
    if (red !== reddened) edge.style.opacity = String(reddened = red);
    if (flash) { g.globalAlpha = flash; g.fillStyle = '#fff3d0'; g.fillRect(0, 0, w, h); }
    g.globalAlpha = 1;
    ripples(w, h, dpr, now);
    const gone = v.trip === v.trips && v.left === 0; // no cage is coming back
    if (b && !b.ride && v.phase !== 'over' && !gone) { const far = Math.abs(mine.y - stop + 2) > 4.5; arrow(e, cx + 0.5 + (far ? Math.sign(mine.x - cx - 0.5) * 7.5 : 0), stop - 1.6, now, dpr, out, boarding); } // by way of the door on our side
    if (now - hudAt > 0.25) paintHud(now);
  }
  function cracks(b: P.Body, X: (x: number) => number, Y: (y: number) => number, k: number) {
    for (let i = 0; i < b.dig.length; i += 2) {
      const c = b.dig[i], f = b.dig[i + 1], x = c % me.ground.W, y = Math.floor(c / me.ground.W), n = 1 + Math.floor(f * 5);
      if (!me.known[c]) continue;
      g.strokeStyle = '#1a0a10d0'; g.lineWidth = k * 0.07; g.lineCap = 'round'; g.beginPath();
      for (let j = 0; j < n; j++) { const a = j * 2.4 + c, r = 0.16 + 0.34 * f; g.moveTo(X(x + 0.5), Y(y + 0.5)); g.lineTo(X(x + 0.5 + Math.cos(a) * r * 0.55 + 0.06), Y(y + 0.5 + Math.sin(a) * r * 0.55)); g.lineTo(X(x + 0.5 + Math.cos(a + 0.3) * r * 1.4), Y(y + 0.5 + Math.sin(a + 0.3) * r * 1.4)); }
      g.stroke();
      if (P.digTime(me.ground.cells[c]) > 0.35) { g.strokeStyle = '#26131a'; g.lineWidth = k * 0.2; g.beginPath(); g.arc(X(x + 0.5), Y(y + 0.5), k * 0.55, -Math.PI / 2, 4.8); g.stroke(); g.strokeStyle = ORE_COLOR[M.oreOf(me.ground.cells[c])] ?? '#fff0c8'; g.lineWidth = k * 0.11; g.beginPath(); g.arc(X(x + 0.5), Y(y + 0.5), k * 0.55, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); g.stroke(); }
    }
  }
  function stickOf([x, y, t]: [number, number, number], X: (x: number) => number, Y: (y: number) => number, k: number, now: number) {
    g.save(); g.translate(X(x), Y(y)); g.scale(k, k); g.rotate(-0.4); const grow = 1 + (still ? 0 : Math.sin(now * (30 - t * 12)) * 0.12); g.scale(grow, grow);
    for (const o of [-0.16, 0, 0.16]) { g.fillStyle = '#d8402b'; g.strokeStyle = INK; g.lineWidth = 0.06; g.beginPath(); g.roundRect(o - 0.08, -0.32, 0.16, 0.64, 0.04); g.fill(); g.stroke(); }
    g.fillStyle = INK; g.fillRect(-0.28, -0.06, 0.56, 0.12); g.strokeStyle = '#e9d6a8'; g.lineWidth = 0.05; g.beginPath(); g.moveTo(0, -0.32); g.quadraticCurveTo(0.3, -0.5, 0.2 * t, -0.7); g.stroke();
    glint(g, 0.2 * t, -0.7, 0.24 + (still ? 0 : Math.random() * 0.14)); g.restore();
    if (!still) fx.spark(x + 0.2, y - 0.6);
    words(g, t.toFixed(1), X(x), Y(y - 1.3), k * 0.55, '#ffcf3a');
  }
  function labels(e: Eye, X: (x: number) => number, Y: (y: number) => number, now: number, dpr: number) {
    const v = snap!.v, d = v.cage.state === 'overload' || (v.cage.state === 'boarding' && v.cage.weight > v.cage.limit) ? doom() : null, tag = Math.max(13 * dpr, e.k * 0.34);
    const aboard = v.cage.aboard, weigh = aboard.length > 0;
    const list = [...actors.values(), ...(me.body ? [mine] : [])].sort((a, b) => a.x - b.x), crew = weigh ? list.filter(a => aboard.includes(a === mine ? myId : a.id)) : [];
    // In the cage everyone's weight gets a place of its own above them, however they crowd.
    const gap = Math.min(1.55, 6.4 / Math.max(1, crew.length)), spots: number[] = [];
    crew.forEach((a, i) => spots.push(Math.max(a.x, i ? spots[i - 1] + gap : -1e9)));
    const past = Math.max(0, (spots.at(-1) ?? 0) - (v.mine.cx + 0.5 + 3)); spots.forEach((s, i) => { spots[i] = s - past; });
    for (let i = spots.length - 2; i >= 0; i--) spots[i] = Math.min(spots[i], spots[i + 1] - gap);
    const tags: [x: number, y: number, w: number][] = [];
    for (const a of list) {
      const who = a === mine ? myId : a.id, x = X(a.x), y = Y(a.y - 1.45), seat = crew.indexOf(a);
      g.globalAlpha = a.a;
      if (seat >= 0) {
        const hot = d?.id === who, beat = hot && !still ? 1 + Math.sin(now * 12) * 0.1 : 1, sx = X(spots[seat]), up = y - (seat % 2 && gap < 1.5 ? e.k * 0.95 : 0) - e.k * 0.2;
        words(g, String(a.load), sx, up, e.k * (hot ? 0.9 : 0.6) * beat, hot ? '#ff5a3a' : '#ffe2a6');
        words(g, who === myId ? 'You' : name(who), sx, up - e.k * (hot ? 0.68 : 0.52), tag * 0.86, who === myId ? '#ffcf3a' : '#fff6e0');
        if (hot) { g.strokeStyle = '#ff3a1c'; g.lineWidth = e.k * 0.12; g.setLineDash([e.k * 0.3, e.k * 0.16]); g.lineDashOffset = still ? 0 : now * e.k; g.beginPath(); g.ellipse(X((a.x + a.cart.x) / 2), Y(a.y + 0.05), e.k * 1.35, e.k * 1.2, 0, 0, 7); g.stroke(); g.setLineDash([]); if (v.cage.state === 'overload') shears(X(a.cart.x), Y(a.cart.y - 0.9), e.k * 0.8, now); }
        g.globalAlpha = 1;
        continue;
      }
      if (who === myId) { const bob = still ? 0 : Math.sin(now * 4) * 0.06 * e.k; g.fillStyle = color(who); g.strokeStyle = INK; g.lineWidth = e.k * 0.08; g.beginPath(); g.moveTo(x - e.k * 0.26, y - e.k * 0.22 + bob); g.lineTo(x + e.k * 0.26, y - e.k * 0.22 + bob); g.lineTo(x, y + e.k * 0.08 + bob); g.closePath(); g.stroke(); g.fill(); }
      else { // names stack up rather than pile up
        g.font = `${Math.round(tag)}px ${FONT}`;
        const wide = g.measureText(name(who)).width + tag * 0.5;
        let ny = y;
        for (let n = 0; n < 8 && tags.some(([tx, ty, tw]) => Math.abs(tx - x) < (tw + wide) / 2 && Math.abs(ty - ny) < tag * 1.15); n++) ny -= tag * 1.2;
        tags.push([x, ny, wide]); words(g, name(who), x, ny, tag, '#fff6e0');
      }
      // How heavy they are.
      if (a.load) { const bw = e.k * 1.1, bh = e.k * 0.15, by = y + e.k * (who === myId ? 0.2 : 0.24), full = a.load / 20; g.fillStyle = INK; g.fillRect(x - bw / 2 - 2 * dpr, by - 2 * dpr, bw + 4 * dpr, bh + 4 * dpr); g.fillStyle = full >= 1 ? '#ff5a3a' : full > 0.6 ? '#ffa23a' : '#8ed04b'; g.fillRect(x - bw / 2, by, bw * full, bh); }
      g.globalAlpha = 1;
    }
  }
  function shears(x: number, y: number, s: number, now: number) {
    const a = still ? 0.4 : 0.15 + Math.abs(Math.sin(now * 6)) * 0.45;
    g.save(); g.translate(x, y); g.scale(s, s); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const m of [-1, 1]) { g.save(); g.rotate(m * a); g.fillStyle = '#dfe6ee'; g.strokeStyle = INK; g.lineWidth = 0.12; g.beginPath(); g.moveTo(0, 0); g.lineTo(m * 0.16, 0.2); g.lineTo(0, 1.1); g.lineTo(m * -0.06, 0.1); g.closePath(); g.stroke(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.24; g.beginPath(); g.ellipse(m * -0.22, -0.36, 0.18, 0.26, m * 0.5, 0, 7); g.stroke(); g.strokeStyle = '#d8402b'; g.lineWidth = 0.12; g.stroke(); g.restore(); }
    g.restore();
  }
  /** Sounds through the rock: rings at the edge they came from, more of them the louder. */
  const HUES = { dig: '#ffcf8a', cart: '#d9e4ec', blast: '#ff7a4a' };
  function ripples(w: number, h: number, dpr: number, now: number) {
    noises = noises.filter(n => now - n.at < 1);
    const rx = w / 2 - 26 * dpr, ry = h / 2 - 26 * dpr;
    for (const n of noises) {
      const t = now - n.at, a = n.dir * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), q = 1 / Math.max(Math.abs(c) / rx, Math.abs(s) / ry), x = w / 2 + c * q, y = h / 2 + s * q, r0 = (n.k === 'blast' ? 60 : 30) * dpr;
      g.lineCap = 'round';
      for (let i = 0; i < n.loud; i++) {
        const u = still ? 0.4 : t * 1.3 - i * 0.14;
        if (u < 0 || u > 1) continue;
        g.globalAlpha = (1 - (still ? t : u)) * (0.45 + n.loud * 0.18);
        const r = r0 * (0.35 + u * 1.25) + i * 9 * dpr;
        for (const [col, lw] of [[INK, 8], [HUES[n.k], 4.5]] as const) { g.strokeStyle = col; g.lineWidth = lw * dpr * (0.7 + n.loud * 0.2); g.beginPath(); g.arc(x, y, r, a + Math.PI - 0.95, a + Math.PI + 0.95); g.stroke(); }
      }
      g.globalAlpha = Math.max(0, 1 - t); const s2 = (12 + n.loud * 4) * dpr; g.save(); g.translate(x, y); g.scale(s2, s2); sign(n.k); g.restore();
      g.globalAlpha = 1;
    }
  }
  function sign(k: G.Noise['k']) {
    g.lineCap = g.lineJoin = 'round';
    if (k === 'blast') { g.fillStyle = '#ff7a4a'; g.strokeStyle = INK; g.lineWidth = 0.16; g.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, r = i % 2 ? 0.5 : 1; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.stroke(); g.fill(); return; }
    for (const [c, lw] of [[INK, 0.42], [HUES[k], 0.2]] as const) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); if (k === 'dig') { g.moveTo(-0.6, 0.6); g.lineTo(0.4, -0.4); g.moveTo(-0.15, -0.7); g.quadraticCurveTo(0.6, -0.6, 0.7, 0.15); } else { g.arc(0, 0, 0.6, 0, 7); g.moveTo(-0.4, 0); g.lineTo(0.4, 0); g.moveTo(0, -0.4); g.lineTo(0, 0.4); } g.stroke(); }
  }
  /** Always points at the cage, or where it will stop. */
  function arrow(e: Eye, tx: number, ty: number, now: number, dpr: number, urgent: boolean, boarding: boolean) {
    const { w, h, k } = e, x = (tx - e.x) * k + w / 2, y = (ty - e.y) * k + h / 2, small = cv.clientWidth < 600 || cv.clientHeight < 480, tall = h > w, t = touching(), far = Math.round(Math.hypot(tx - mine.x, ty - mine.y));
    // Clear of the sign, the cart and the thumbs.
    const r = (t ? tall ? 58 : 205 : 62) * dpr, topPad = (t ? tall ? 190 : 112 : small ? 92 : 190) * dpr, lowPad = (t ? tall ? 275 : 70 : small ? 80 : 170) * dpr;
    const inside = x > 40 * dpr && x < w - 40 * dpr && y > 40 * dpr && y < h - 40 * dpr, bob = still ? 0 : Math.sin(now * (urgent ? 12 : 5)) * (urgent ? 8 : 4) * dpr, size = (urgent ? 1.35 : 1) * (small || t ? 20 : 26) * dpr;
    const col = urgent ? '#ff5a3a' : boarding ? '#8ef06a' : '#ffcf3a';
    const tip = (px: number, py: number, a: number, s: number) => { g.save(); g.translate(px, py); g.rotate(a); g.lineJoin = 'round'; g.beginPath(); g.moveTo(s, 0); g.lineTo(-s * 0.35, -s * 0.85); g.lineTo(-s * 0.1, -s * 0.3); g.lineTo(-s, -s * 0.3); g.lineTo(-s, s * 0.3); g.lineTo(-s * 0.1, s * 0.3); g.lineTo(-s * 0.35, s * 0.85); g.closePath(); g.lineWidth = s * 0.32; g.strokeStyle = INK; g.stroke(); g.fillStyle = col; g.fill(); g.restore(); };
    if (inside) { if (Math.abs(mine.x - tx) > 3.4 || Math.abs(mine.y - ty) > 3) tip(x, Math.max(topPad * 0.85, y - k * 4.6) + bob, Math.PI / 2, size * 0.8); return; }
    const a = Math.atan2(y - h / 2, x - w / 2), rx = w / 2 - r, up = h / 2 - topPad, dn = h / 2 - lowPad, c = Math.cos(a), s = Math.sin(a), q = 1 / Math.max(Math.abs(c) / rx, s < 0 ? -s / up : s / dn), py = h / 2 + s * (q + bob * 0.6), low = !t && py > h - 300 * dpr, left = w / 2 + c * (q + bob * 0.6), px = low ? Math.max(Math.min(390 * dpr, w / 2), Math.min(Math.max(w - 330 * dpr, w / 2), left)) : left;
    tip(px, py, a, size);
    const lx = px - c * size * 2.9, ly = py - s * size * 2;
    words(g, urgent ? 'CAGE!' : boarding ? 'Cage' : 'Next stop', lx, ly - size * 0.32, size * 0.56, '#fff6e0'); words(g, `${far * 2} ft`, lx, ly + size * 0.32, size * 0.52, col);
  }
  return { view, tick, frame };
}

export const lastCageUp: ClientGame = { info: G.INFO, art, tutorial, open };
