import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { maps } from './maps/index.ts';
import type { Vec } from './map.ts';
import { paintBadger, paintBars, paintLoot, paintMuseum, paintRaccoon } from './paint.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import icon from './icon.svg';
import { TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { pen } from '../../shared/client/draw.ts';
import { Timeline } from '../../shared/client/timeline.ts';
import { Floats } from '../../kit/canvas/fx.ts';
import { still } from '../../kit/canvas/motion.ts';
import { mixPoint } from '../../kit/canvas/smooth.ts';
import { Stage } from '../../kit/canvas/stage.ts';
import { BODY, labelAt, widthOf, type Ink } from '../../kit/canvas/text.ts';
import { View, fitWorld } from '../../kit/canvas/view.ts';
import { mmss } from '../../kit/format.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, aim, aimAngle, button, stick } from '../../kit/input/actions.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { pointIn } from '../../kit/input/pointer.ts';
import { clamp } from '../../kit/math.ts';
import { ranked } from '../../kit/match/standings.ts';
import { Predictor } from '../../kit/net/predictor.ts';
import { Smooth } from '../../kit/net/smooth.ts';
import { el, show, text } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Icon, Scores, h } from '../../kit/ui/parts.ts';

type Snap = { time: number; v: G.View; own: G.Own };
const INK: Ink = { font: BODY, edge: '#0c0d1c', base: 'alphabetic' };

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, settings } = ctx;
  const room = el('div', 'ns-room'), stage = new Stage(room, 'Museum floor'), { g } = stage;
  ctx.stage.append(room);
  const { box, ring } = pen(g);
  const timeline = new Timeline<Snap>(), keys = new Predictor<{ dx: number; dy: number }>(120), off = new Smooth<'x' | 'y'>({ axes: ['x', 'y'], jump: 1.2, rate: 14 });

  let snap: Snap | null = null, role = '';
  let body: Vec | null = null;
  let heading = Math.PI / 2, lastSeen = new Set<number>(), beat = 0, rattled = 0, said = '', saidUntil = 0, started = 0;
  const puffs = new Floats({ secs: 1.4, rise: 0.7, size: 0.46 });
  let eye = new View(1, 0, 0);
  // Walking animation and which way each raccoon faces. Emptied of anyone who can't be seen, so it never outlives them.
  const gaits = new Map<number, { x: number; y: number; walk: number; flip: boolean }>();

  // ---- input ----
  const act = (label: string, text: string) => ({ label, text, cls: 'ns-act', in: 'ns-acts' });
  const input = actions(ctx, {
    move: stick({ touch: { label: 'Move', cls: 'ns-thumb ns-move' } }),
    aim: aim({ touch: { label: 'Aim the flashlight', cls: 'ns-thumb ns-aim' } }),
    c: button({ keys: ['KeyQ'], pad: ['Y'], touch: act('Hop down and leave a decoy', 'Decoy') }),
    b: button({ keys: ['KeyE'], pad: ['X', 'LT'], mouse: 2, touch: act('Pose, or room lights', 'Pose') }),
    a: button({ keys: ['Space'], pad: ['A', 'RT'], mouse: 0, touch: act('Grab, steal or rescue', 'Steal') }),
  }, { surface: stage.cv });
  let aiming: Parameters<typeof aimAngle>[0] = { cursor: null, way: null, released: false };
  const aimFrom = (b: Vec) => aimAngle(aiming, b, p => eye.world(pointIn(stage.cv, { clientX: p.x, clientY: p.y })));
  let armed = '';
  /** Only the touch controls there is a use for, under the names that use has. */
  function arm(v: G.View, own: G.Own) {
    const guard = role === 'guard', on = v.phase === 'play' && role !== 'spectator', steal = own.me?.status === 'jailed' ? 'Rattle' : 'Steal', key = `${on},${role},${steal}`;
    if (key === armed || ctx.spectating) return;
    armed = key;
    input.show(on);
    if (!on) return;
    show(input.zone('aim')!, guard); show(input.zone('b')!, !guard || !!settings.lights); show(input.zone('c')!, !guard && !!settings.decoys);
    text(input.zone('a')!, guard ? 'Grab' : steal); text(input.zone('b')!, guard ? 'Lights' : 'Pose');
  }

  // ---- views ----
  const nameOf = (id: number) => ctx.players().find(p => p.id === id)?.name ?? 'Someone';
  const guardName = (v: G.View) => (v.guard.id && !v.guard.bot ? nameOf(v.guard.id) : 'The night manager');
  const lootName = (v: G.View, i: number) => G.LOOT[(i + v.loot) % G.LOOT.length];

  function view(v: G.View, own: G.Own) {
    const now = performance.now() / 1000, first = !snap;
    if (snap && snap.v.phase === 'intro' && v.phase === 'play') { started = now; A.effect(S.bell, v.clock); }
    snap = { time: v.time, v, own }; role = own.role;
    timeline.push(snap, now);
    reconcile(v, own);
    for (const e of own.events) onEvent(e, v, own, now);
    if (role === 'guard' && v.phase === 'play') {
      const seen = new Set(own.seen.map(t => t.id));
      if ([...seen].some(id => !lastSeen.has(id))) A.effect(S.spotted, v.clock);
      lastSeen = seen;
    }
    for (const id of gaits.keys()) if (id !== -1 && !own.seen.some(t => t.id === id)) gaits.delete(id);
    hud(v, own, now, first);
  }
  const mine = (v: G.View, own: G.Own): Vec | null =>
    role === 'guard' ? (v.guard.bot ? null : v.guard) : role === 'thief' ? own.seen.find(t => t.id === myId) ?? null : null;
  function reconcile(v: G.View, own: G.Own) {
    const me = mine(v, own), before = body;
    if (!me) { body = null; keys.clear(); off.clear(); return; }
    const b = body = { x: me.x, y: me.y };
    keys.snap(own.ack, v.phase === 'play' ? i => move(b, i.dx, i.dy) : null);
    if (v.phase !== 'play') keys.clear();
    if (before) off.shift(myId, before, b);
  }
  function move(b: Vec, dx: number, dy: number) {
    const { v, own } = snap!;
    if (role === 'guard' && v.guard.stun > 0) return;
    maps[v.map].walk(b, dx, dy, (role === 'guard' ? G.GUARD_SPEED : own.me && own.me.carry >= 0 ? G.carrySpeed(v.thieves.length) : G.THIEF_SPEED) * TICK);
  }
  function tick() {
    const { move: { dx, dy }, a, b, c, aim } = input.read();
    aiming = aim;
    if (!snap || snap.v.phase !== 'play' || role === 'spectator') return;
    if (role === 'guard' && snap.v.guard.stun === 0) heading = (body && aimFrom(body)) ?? (dx || dy ? Math.atan2(dy, dx) : heading);
    ctx.send({ ...keys.send({ dx, dy }, !!body), a: a.on, b: b.on, c: c.on, aim: role === 'guard' ? heading : null });
    if (!body) return;
    move(body, dx, dy);
  }

  function onEvent(e: G.GameEvent, v: G.View, own: G.Own, now: number) {
    const m = maps[v.map], pan = (p: Vec) => (p.x / m.W) * 2 - 1;
    const say = (text: string) => { said = text; saidUntil = now + 2.2; };
    const puff = (p: Vec, text: string, color = '#fff') => puffs.add(text, p.x, p.y, { z: 0.9, color });
    if (e.e === 'grab') A.effect(S.grab, v.clock, pan(e));
    else if (e.e === 'caught') {
      A.effect(S.caught, v.clock, pan(m.cell));
      ctx.feed(`${guardName(v)} caught ${nameOf(e.id)}${e.posed ? ' posing' : ''}`);
      if (e.id === myId) say('Caught!'); else if (role === 'guard') say(`Got ${nameOf(e.id)}!`);
    } else if (e.e === 'fooled') {
      A.effect(S.fooled, v.clock, pan(m.plinths[e.plinth]));
      puff(m.plinths[e.plinth], e.decoy ? 'Cardboard!' : 'Real art!', '#ff9a8a');
      ctx.feed(`${guardName(v)} grabbed ${e.decoy ? 'a decoy' : 'a real statue'}`);
      if (role === 'guard') say(e.decoy ? 'Cardboard!' : 'That one is real!');
    } else if (e.e === 'lights') A.effect(S.lights, v.clock);
    else if (e.e === 'freed') {
      A.effect(S.freed, v.clock, pan(m.door)); ctx.feed(`${nameOf(e.by)} freed ${e.ids.length === 1 ? nameOf(e.ids[0]) : e.ids.length + ' raccoons'}`);
      if (e.ids.includes(myId)) say('You are free!');
    } else if (e.e === 'bail') { A.effect(S.freed, v.clock); ctx.feed(`${nameOf(e.id)} picked the lock`); if (e.id === myId) say('You picked the lock!'); }
    else if (e.e === 'rattle') { rattled = now; A.effect(S.rattle, v.clock, pan(m.cell)); }
    else if (e.e === 'alarm') { A.effect(S.alarm, v.clock); ctx.feed(`Alarm: ${m.galleries[e.gallery]?.[0] ?? 'somewhere'}`); }
    else if (e.e === 'ledger') { if (role !== 'thief') ctx.feed(`Treasures out of the building: ${e.total}`); }
    else if (e.e === 'manager') ctx.feed(e.on ? 'The night manager takes over' : 'The guard is back');
    else if (e.e === 'stole') { A.effect(S.stole, v.clock); ctx.feed(`${nameOf(e.id)} has the ${lootName(v, e.loot)}`); if (e.id === myId) puff(m.cases[e.loot], lootName(v, e.loot), '#f5c65a'); }
    else if (e.e === 'delivered') { A.effect(S.delivered, v.clock); ctx.feed(`${nameOf(e.id)} got the ${lootName(v, e.loot)} out`); if (e.id === myId) say('Got away with it!'); }
    else if (e.e === 'pose') { if (own.me?.posed) A.effect(S.pose, v.clock, pan(m.plinths[e.plinth])); }
    else if (e.decoy) puff(m.plinths[e.plinth], 'Decoy', '#8fe3ff'); else A.effect(S.hop, v.clock, pan(m.plinths[e.plinth]) * 0.5);
  }

  // ---- words ----
  function hud(v: G.View, own: G.Own, now: number, first: boolean) {
    const m = maps[v.map];
    ctx.clock(v.phase === 'play' ? `${mmss(v.left)} · ${own.delivered} of ${v.target} stolen` : '');
    const note = (id: number) => (id === v.guard.id ? 'guard' : { free: '', jailed: 'caught' }[v.thieves.find(t => t.id === id)?.status ?? 'free']);
    ctx.marks(new Map(ctx.players().map(p => [p.id, { note: note(p.id) || (v.guard.id === p.id || v.thieves.some(t => t.id === p.id) ? '' : 'watching'), out: v.thieves.find(t => t.id === p.id)?.status === 'jailed' }])));
    arm(v, own);
    intro.show(v.phase === 'intro' ? { role, map: m.name, target: v.target, many: v.thieves.length > 1, with: device() } : null);
    report.show(v.report && { ...v.report, rows: v.report.rows.map(r => ({ ...r, who: r.id ? nameOf(r.id) : 'Night manager', color: ctx.players().find(p => p.id === r.id)?.color ?? 6 })), next: v.report.next ? nameOf(v.report.next) : '' });
    ctx.banner(v.phase !== 'play' ? '' : now < saidUntil ? said : started && now - started < 1.2 ? 'Lights out!' : '');
    ctx.hint(v.phase !== 'play' ? '' : hint(v, own));
    if (first && !ctx.spectating && role === 'spectator' && v.phase === 'play') ctx.feed('You will play in the next match');
  }
  const intro = mount<{ role: string; map: string; target: number; many: boolean; with: string }>(room, signal, ({ role, map, target, many }) => {
    const [a, b, c] = [input.name('a'), input.name('b'), input.name('c')];
    const list = (title: string, words: string, ...items: string[]) => [h('b', null, title), h('small', null, words), items.length ? h('ul', null, items.map(t => h('li', null, t))) : null];
    return [Icon({ svg: icon, cls: 'ns-icon' }), ...(role === 'guard' ? list('You are the guard', `${map}. Keep the raccoons from stealing ${target} treasures before dawn.`,
      'Only your light shows what is there. ' + forDevice({ keys: 'Aim it with the mouse, walk with WASD.', pad: 'Aim it with the right stick, walk with the left.', touch: 'Aim it with your right thumb, walk with your left.' }),
      `${forDevice({ keys: 'Click or Space', pad: a, touch: 'Grab' })} grabs whatever is in front of you.`, 'Raccoons pose on empty plinths. Remember which were empty: grabbing real art stuns you.',
      ...(settings.lights ? [`${forDevice({ keys: 'E or right click', pad: b, touch: 'Lights' })} turns on the lights in your gallery.`] : []))
      : role === 'thief' ? list('You are a raccoon', `${map}. Steal ${target} treasures between you.`,
        `Hold ${a} beside a case to steal, then carry it to a green exit. A used exit jams for a while.`, `${b} beside an empty plinth turns you into a statue. ${b} again to hop down.`,
        ...(settings.decoys ? [`${c} while posing hops down and leaves a decoy behind.`] : []), !settings.rescue ? 'Getting caught is for good.' : many ? `Hold ${a} at the cell door to free everyone in it.` : 'You can pick the cell’s lock once.')
      : list(map, ctx.spectating ? 'You see what the guard sees. The rest stays in the dark until it is over.' : 'You are watching tonight. You will play in the next match.'))];
  }, { cls: 'ns-card' });
  type Row = G.Report['rows'][number] & { who: string; color: number };
  const report = mount<Omit<G.Report, 'rows' | 'next'> & { rows: Row[]; next: string }>(room, signal, r => [
    h('b', null, r.title),
    Scores({ rows: r.rows, id: p => p.id, color: p => p.color, columns: [{ name: true, cell: p => p.who }, { cell: p => p.text }] }),
    r.awards.map(a => h('p', null, a)), h('p', null, r.tally), r.next ? h('p', { class: 'next' }, `Next on guard: ${r.next}`) : null,
  ], { cls: 'ns-card ns-report' });
  intro.show(null); report.show(null);
  function hint(v: G.View, own: G.Own) {
    const m = maps[v.map], alarm = own.alarm >= 0 ? `Alarm in the ${m.galleries[own.alarm][0].replace(/^The /, '')}! ` : '';
    const [a, b, c] = [own.me?.status === 'jailed' ? forDevice({ keys: 'Space', pad: 'A', touch: 'Rattle' }) : input.name('a'), input.name('b'), input.name('c')];
    if (role === 'spectator') return alarm + 'You see what the guard sees.' + (ctx.spectating ? '' : ' You will play in the next match.');
    if (role === 'guard') return v.guard.stun > 0 ? 'Embarrassing. You grabbed real art.' : `${alarm}${forDevice({ keys: 'Click or Space to grab.', pad: `${a} to grab.`, touch: 'Light them up, then Grab.' })}${!settings.lights ? '' : v.guard.lightsIn > 0 ? ` Room lights in ${Math.ceil(v.guard.lightsIn)}.` : forDevice({ keys: ' E for room lights.', pad: ` ${b} for room lights.`, touch: ' Room lights are ready.' })}`;
    const me = own.me!;
    if (me.status === 'jailed') return `You are in the cell ${settings.rescue ? 'until someone frees you' : 'for the night'}. ${a} rattles the bars.`;
    if (me.posed) return `You are art. Hold still. ${b} to hop down${me.decoys ? `, ${c} to leave a decoy (${me.decoys} left)` : ''}.`;
    if (!body) return '';
    if (me.goal) return me.goal === 'steal' ? 'Keep holding…' : 'Picking the lock…';
    const job = jobHere(v, own);
    if (job === 'rescue') return `Hold ${a} to free everyone in the cell.`;
    if (job) return `Hold ${a} to steal the ${lootName(v, job.case)}.`;
    const pose = plinthHere(v, own) >= 0 ? ` ${b} to pose here.` : '';
    return (me.carry >= 0 ? `Carry the ${lootName(v, me.carry)} to an exit that isn’t jammed.` : `${forDevice({ keys: 'WASD or arrows', pad: 'Left stick', touch: 'Left thumb' })} to sneak. Find a treasure.`) + pose;
  }
  const near = (p: Vec, reach: number) => !!body && Math.hypot(p.x - body.x, p.y - body.y) <= reach;
  function jobHere(v: G.View, own: G.Own) {
    const m = maps[v.map];
    if (!body) return null;
    if (settings.rescue && v.thieves.some(t => t.status === 'jailed') && near(m.door, G.RESCUE_REACH)) return 'rescue' as const;
    if (own.me!.carry >= 0) return null;
    const i = ranked(own.cases.filter(([i, full]) => full && near(m.cases[i], G.STEAL_REACH) && m.clear(body!, m.cases[i])), ([i]) => -away(m.cases[i]))[0];
    return i ? { case: i[0] } : null;
  }
  const away = (p: Vec) => Math.hypot(p.x - body!.x, p.y - body!.y);
  function plinthHere(v: G.View, own: G.Own) {
    const m = maps[v.map], taken = new Set(own.statues.map(s => s[0]));
    return !body ? -1 : ranked([...m.plinths.keys()].filter(i => !taken.has(i) && near(m.plinths[i], G.POSE_REACH) && m.clear(body!, m.plinths[i])), i => -away(m.plinths[i]))[0] ?? -1;
  }

  // ---- drawing ----
  /** The museum as it is in the light, or in the dark. */
  function museum(v: G.View, dark: boolean) {
    const m = maps[v.map];
    stage.still(String(v.map), eye, b => {
      paintMuseum(b, m);
      if (!dark) return;
      b.globalCompositeOperation = 'saturation'; b.fillStyle = '#777'; b.globalAlpha = 0.65; b.fillRect(0, 0, m.W, m.H);
      b.globalCompositeOperation = 'multiply'; b.globalAlpha = 1; b.fillStyle = '#7d86d6'; b.fillRect(0, 0, m.W, m.H);
    }, dark ? 'dark' : 'lit');
  }
  /** Traces everything the guard's light touches. */
  function trace(v: G.View, at: Vec, aim: number) {
    const m = maps[v.map];
    g.beginPath();
    if (v.guard.stun === 0) {
      const half = (settings.beam * Math.PI) / 180, n = 70;
      g.moveTo(at.x, at.y);
      for (let i = 0; i <= n; i++) { const a = aim - half + (2 * half * i) / n, d = reach(m.ray(at, a, G.RANGE), G.RANGE); g.lineTo(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d); }
      g.closePath();
    }
    for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, d = reach(m.ray(at, a, G.GLOW), G.GLOW), x = at.x + Math.cos(a) * d, y = at.y + Math.sin(a) * d; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath();
    const room = m.galleries[v.guard.lit];
    if (room) g.rect(room[1] - 0.02, room[2] - 0.8, room[3] + 0.04, room[4] + 0.82);
  }
  /** Light spills a little way up whatever wall it hits, so the wall shows. */
  const reach = (d: number, max: number) => Math.min(max, d + (d < max ? 0.55 : 0));

  /** Names by the doors would run off the edge of a small screen. */
  function label(p: Vec, s: string, color: string, size = 0.42) {
    const half = widthOf(g, s, Math.max(12, size * eye.k), INK) / 2 + 3, x = stage.w > half * 2 ? clamp(eye.at(p.x, p.y).x, half, stage.w - half) : stage.w / 2;
    labelAt(g, s, eye.world({ x, y: 0 }).x, p.y, size, { ...INK, color, min: 12 });
  }

  function draw(now: number, dt: number) {
    if (!stage.begin() || !snap) return;
    const { v, own } = snap, m = maps[v.map], { a: before, b: after, f } = timeline.at(now), reduced = still();
    eye = fitWorld(stage, { x: 0, y: 0, w: m.W, h: m.H }, { room: 0.2 });
    const all = role === 'thief' || v.phase === 'over';
    off.fade(dt);
    const o = off.get(myId), me = body && { x: body.x + o.x, y: body.y + o.y };
    const mix = (a: Vec, b: Vec): Vec => mixPoint(a, b, f, 1.5);
    const iGuard = role === 'guard' && !v.guard.bot, gp = iGuard && me ? me : mix(before.v.guard, after.v.guard);
    const aim = iGuard && v.phase === 'play' && v.guard.stun === 0 ? (me && aimFrom(me)) ?? heading : before.v.guard.aim + G.turn(before.v.guard.aim, after.v.guard.aim) * f;

    eye.apply(g);
    g.globalAlpha = all ? 0.95 : 0.2; museum(v, true); g.globalAlpha = 1;
    // The light itself.
    g.save(); trace(v, gp, aim); g.clip();
    museum(v, false);
    const glow = g.createRadialGradient(gp.x, gp.y, 0.5, gp.x, gp.y, G.RANGE);
    glow.addColorStop(0, '#ffe9a855'); glow.addColorStop(0.6, '#ffd97822'); glow.addColorStop(1, v.guard.lit >= 0 ? '#ffd97811' : '#060714aa');
    g.fillStyle = glow; g.fillRect(0, 0, m.W, m.H);
    g.restore();
    if (own.alarm >= 0 && m.galleries[own.alarm]) {
      const [, x, y, gw, gh] = m.galleries[own.alarm], a = reduced ? 0.6 : 0.35 + 0.35 * Math.sin(now * 9);
      g.strokeStyle = `rgba(255,70,50,${a})`; g.lineWidth = 0.14; g.strokeRect(x + 0.1, y + 0.1, gw - 0.2, gh - 0.2);
      g.fillStyle = `rgba(255,60,40,${a * 0.16})`; g.fillRect(x, y, gw, gh);
      label({ x: x + gw / 2, y: y + gh / 2 + 0.15 }, m.galleries[own.alarm][0], '#ffb3a6', 0.5);
    }
    if (own.me && own.me.carry >= 0 && me) m.exits.forEach((e, i) => { if (!own.jams?.[i]) ring(e.x, e.y, 0.55 + (reduced ? 0 : Math.sin(now * 5) * 0.08), '#5ad08f', 0.07); });
    own.jams?.forEach((s, i) => { if (s) { const e = m.exits[i]; box(e.x - 0.5, e.y - 0.5, 1, 1, '#1a0c14cc'); label({ x: e.x, y: e.y + 0.17 }, String(s), '#ff9a8a', 0.5); } });
    if (all) m.exits.forEach((e, i) => { if (!own.jams?.[i]) { g.strokeStyle = '#5ad08f'; g.lineWidth = 0.06; g.strokeRect(e.x - 0.45, e.y - 0.45, 0.9, 0.9); } });
    // Things that can be used from here.
    if (role === 'thief' && v.phase === 'play' && me) {
      const job = jobHere(v, own), spot = plinthHere(v, own);
      const at = job === 'rescue' ? m.door : job ? m.cases[job.case] : null;
      if (at) ring(at.x, at.y, 0.58, '#f5c65a', 0.07);
      if (spot >= 0) { g.setLineDash([0.14, 0.1]); ring(m.plinths[spot].x, m.plinths[spot].y, 0.56, '#8fe3ff', 0.06); g.setLineDash([]); }
    }

    // Everything standing up, from the back to the front.
    const things: { y: number; paint: () => void }[] = [];
    for (const [i, full] of own.cases) if (full) { const c = m.cases[i]; things.push({ y: c.y, paint: () => { paintLoot(g, i + v.loot, c.x, c.y - 0.2, 0.52); box(c.x - 0.32, c.y - 0.38, 0.06, 0.3, '#fff4'); } }); }
    for (const [i, pose] of own.statues) {
      const p = m.plinths[i], who = own.posed?.find(q => q.plinth === i);
      things.push({ y: p.y, paint: () => {
        paintRaccoon(g, p, { pose, color: who?.color, lift: 0.36, flip: i % 2 === 1 });
        if (who) { if (who.id === myId) ring(p.x, p.y, 0.6, '#f5c65a', 0.07); label({ x: p.x, y: p.y - 1.1 }, who.id === myId ? 'You' : nameOf(who.id), '#fff', 0.36); if (who.carry >= 0) paintLoot(g, who.carry + v.loot, p.x + 0.36, p.y - 0.3, 0.38); }
        else if (own.decoys?.includes(i)) label({ x: p.x, y: p.y - 1.02 }, 'decoy', '#8fe3ff', 0.32);
      } });
    }
    // Only those in the newest view, so nobody lingers once they are out of the light.
    for (const t of own.seen) {
      const a = before.own.seen.find(q => q.id === t.id), b = after.own.seen.find(q => q.id === t.id);
      const p = t.id === myId && me ? me : a && b ? mix(a, b) : t;
      const was = gaits.get(t.id) ?? { x: p.x, y: p.y, walk: 0, flip: false }, dx = p.x - was.x, dy = p.y - was.y, d = Math.hypot(dx, dy);
      const gait = { x: p.x, y: p.y, walk: d > 0.004 && d < 0.5 ? was.walk + d * 9 : 0, flip: dx < -0.008 ? true : dx > 0.008 ? false : was.flip };
      gaits.set(t.id, gait);
      things.push({ y: p.y, paint: () => {
        g.globalAlpha = t.safe && !reduced && Math.floor(now * 10) % 2 ? 0.45 : 1;
        paintRaccoon(g, p, { color: t.color, walk: gait.walk, flip: gait.flip });
        if (t.carry >= 0) paintLoot(g, t.carry + v.loot, p.x, p.y - 0.85, 0.48);
        g.globalAlpha = 1;
        label({ x: p.x, y: p.y - (t.carry >= 0 ? 1.15 : 0.82) }, nameOf(t.id), '#fff', 0.36);
        if (t.id === myId && own.me && own.me.work > 0) { ring(p.x, p.y, 0.5, '#0008', 0.14); ring(p.x, p.y, 0.5, '#f5c65a', 0.1, -Math.PI / 2, -Math.PI / 2 + own.me.work * Math.PI * 2); }
      } });
    }
    const jailed = v.thieves.filter(t => t.status === 'jailed');
    things.push({ y: m.cell.y, paint: () => {
      jailed.forEach((t, i) => paintRaccoon(g, { x: m.cell.x + (jailed.length > 1 ? (i / (jailed.length - 1) - 0.5) * 1.1 : 0), y: m.cell.y + 0.2 + (i % 2) * 0.4 }, { color: t.color }));
      g.globalAlpha = all || jailed.length ? 1 : 0.4; paintBars(g, m, now - rattled < 0.4 && !reduced ? Math.sin(now * 70) * 0.05 : 0); g.globalAlpha = 1;
    } });
    things.push({ y: gp.y, paint: () => {
      const gait = gaits.get(-1) ?? { x: gp.x, y: gp.y, walk: 0, flip: false }, d = Math.hypot(gp.x - gait.x, gp.y - gait.y);
      const walk = d > 0.004 && d < 0.5 ? gait.walk + d * 8 : 0;
      gaits.set(-1, { x: gp.x, y: gp.y, walk, flip: false });
      paintBadger(g, gp, { aim, color: ctx.players().find(p => p.id === v.guard.id)?.color ?? 6, walk, stunned: v.guard.stun > 0, now });
      if (!iGuard) label({ x: gp.x, y: gp.y - 0.98 }, guardName(v), '#ffe9a8', 0.36);
    } });
    for (const t of things.sort((a, b) => a.y - b.y)) t.paint();
    puffs.draw(g, eye.at, now, { ...INK, min: 12 });

    // A thief hears their own heart when the light is on them, or close.
    const self = own.posed?.find(p => p.id === myId), spot = self ? m.plinths[self.plinth] : me;
    if (role === 'thief' && spot && v.phase === 'play' && own.me?.status === 'free') {
      const lit = G.inLight(m, v.guard, spot, settings.beam), d = Math.hypot(spot.x - v.guard.x, spot.y - v.guard.y), gap = lit ? 0.55 : d < 5 ? 0.95 : 0;
      if (gap && now > beat + gap) { beat = now; A.effect(S.heartbeat, v.clock); }
      if (lit) { stage.pixels(); g.strokeStyle = '#ffd97866'; g.lineWidth = eye.k * 0.35; g.strokeRect(0, 0, stage.w, stage.h); }
    }
  }

  return { view, tick, frame: draw };
}

export const nightShift = G.GAME.client({ art, tutorial, open });
