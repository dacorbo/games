import './style.css';
import * as G from './rules.ts';
import * as S from './sounds.ts';
import { maps } from './maps/index.ts';
import type { Vec } from './map.ts';
import { paintBadger, paintBars, paintLoot, paintMuseum, paintRaccoon } from './paint.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import icon from './icon.svg';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import { controls } from '../../shared/client/controls.ts';
import { fit, pen } from '../../shared/client/draw.ts';
import type { ClientGame, GameContext, GameScreen } from '../../shared/client/game.ts';
import { Timeline } from '../../shared/client/timeline.ts';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const list = (...items: string[]) => el('ul', '', ...items.map(t => el('li', '', t)));
type Snap = { time: number; v: G.View; own: G.Own };

function open(ctx: GameContext): GameScreen {
  const { myId, signal } = ctx, settings = ctx.settings as G.Settings;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.setAttribute('aria-label', 'Museum floor');
  const intro = el('div', 'ns-card'), report = el('div', 'ns-card ns-report');
  intro.hidden = report.hidden = true;
  ctx.stage.append(cv, intro, report);
  const { box, disc, ring } = pen(g);
  const timeline = new Timeline<Snap>(), read = controls(signal);

  let snap: Snap | null = null, role = '';
  let seq = 0, pending: { seq: number; dx: number; dy: number }[] = [], body: Vec | null = null, err = { x: 0, y: 0 };
  let heading = Math.PI / 2, lastSeen = new Set<number>(), beat = 0, rattled = 0, said = '', saidUntil = 0, started = 0;
  let puffs: { x: number; y: number; at: number; text: string; color: string }[] = [];
  let layers: { k: number; map: number; lit: HTMLCanvasElement; dark: HTMLCanvasElement } | null = null;
  const eye = { k: 1, x: 0, y: 0 };
  // Walking animation and which way each raccoon faces. Emptied of anyone who can't be seen, so it never outlives them.
  const gaits = new Map<number, { x: number; y: number; walk: number; flip: boolean }>();

  // ---- input ----
  let cursor: Vec | null = null;
  const held = new Set<string>(), tapped = new Set<string>();
  const press = (k: string) => { held.add(k); tapped.add(k); };
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') cursor = { x: e.clientX, y: e.clientY }; }, { signal });
  addEventListener('keydown', e => {
    if (!['KeyE', 'KeyQ'].includes(e.code) || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest('button,input,select'))) return;
    e.preventDefault(); press(e.code === 'KeyE' ? 'b' : 'c');
  }, { signal });
  addEventListener('keyup', e => { if (e.code === 'KeyE') held.delete('b'); if (e.code === 'KeyQ') held.delete('c'); }, { signal });
  cv.addEventListener('contextmenu', e => e.preventDefault(), { signal });
  cv.addEventListener('mousedown', e => { if (e.button === 0) press('a'); else if (e.button === 2) press('b'); }, { signal });
  addEventListener('mouseup', e => { if (e.button === 0) held.delete('a'); else if (e.button === 2) held.delete('b'); }, { signal });
  addEventListener('blur', () => held.clear(), { signal });
  function aimFrom(b: Vec): number | null {
    if (!cursor) return null;
    const r = cv.getBoundingClientRect(), dpr = cv.width / r.width || 1;
    return Math.atan2(((cursor.y - r.top) * dpr - eye.y) / eye.k - b.y, ((cursor.x - r.left) * dpr - eye.x) / eye.k - b.x);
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
    if (!me) { body = null; pending = []; err = { x: 0, y: 0 }; return; }
    body = { x: me.x, y: me.y };
    pending = pending.filter(i => i.seq > own.ack);
    if (v.phase === 'play') for (const i of pending) move(body, i.dx, i.dy); else pending = [];
    if (!before) return;
    err.x += before.x - body.x; err.y += before.y - body.y;
    if (Math.hypot(err.x, err.y) > 1.2) err = { x: 0, y: 0 };
  }
  function move(b: Vec, dx: number, dy: number) {
    const { v, own } = snap!;
    if (role === 'guard' && v.guard.stun > 0) return;
    maps[v.map].walk(b, dx, dy, (role === 'guard' ? G.GUARD_SPEED : own.me && own.me.carry >= 0 ? G.carrySpeed(v.thieves.length) : G.THIEF_SPEED) * TICK);
  }
  function tick() {
    const { dx, dy, a } = read();
    const on = (k: string) => held.has(k) || tapped.has(k), keys = { a: a || on('a'), b: on('b'), c: on('c') };
    tapped.clear();
    if (!snap || snap.v.phase !== 'play' || role === 'spectator') return;
    const aim = role === 'guard' && body ? aimFrom(body) : null;
    if (role === 'guard' && snap.v.guard.stun === 0) heading = aim ?? (dx || dy ? Math.atan2(dy, dx) : heading);
    ctx.send({ seq: ++seq, dx, dy, ...keys, aim: role === 'guard' ? heading : null } satisfies G.Input);
    if (!body) return;
    pending.push({ seq, dx, dy });
    if (pending.length > 120) pending.shift();
    move(body, dx, dy);
  }

  function onEvent(e: G.GameEvent, v: G.View, own: G.Own, now: number) {
    const m = maps[v.map], pan = (p: Vec) => (p.x / m.W) * 2 - 1;
    const say = (text: string) => { said = text; saidUntil = now + 2.2; };
    const puff = (p: Vec, text: string, color = '#fff') => puffs.push({ x: p.x, y: p.y, at: now, text, color });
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
    const s = Math.ceil(v.left), m = maps[v.map];
    ctx.clock(v.phase === 'play' ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · ${own.delivered} of ${v.target} stolen` : '');
    const note = (id: number) => (id === v.guard.id ? 'guard' : { free: '', jailed: 'caught' }[v.thieves.find(t => t.id === id)?.status ?? 'free']);
    ctx.marks(new Map(ctx.players().map(p => [p.id, { note: note(p.id) || (v.guard.id === p.id || v.thieves.some(t => t.id === p.id) ? '' : 'watching'), out: v.thieves.find(t => t.id === p.id)?.status === 'jailed' }])));
    intro.hidden = v.phase !== 'intro';
    if (v.phase === 'intro' && !intro.childElementCount) {
      const pic = el('div', ''); pic.innerHTML = icon; // our own file, bundled at build time
      intro.append(...pic.childNodes, ...(role === 'guard' ? [el('b', '', 'You are the guard'), el('small', '', `${m.name}. Keep the raccoons from stealing ${v.target} treasures before dawn.`),
        list('Only your light shows what is there. Aim it with the mouse, walk with WASD.', 'Click or Space grabs whatever is in front of you.', 'Raccoons pose on empty plinths. Remember which were empty: grabbing real art stuns you.', ...(settings.lights ? ['E or right click turns on the lights in your gallery.'] : []))]
        : role === 'thief' ? [el('b', '', 'You are a raccoon'), el('small', '', `${m.name}. Steal ${v.target} treasures between you.`),
          list('Hold Space beside a case to steal, then carry it to a green exit. A used exit jams for a while.', 'E beside an empty plinth turns you into a statue. E again to hop down.', ...(settings.decoys ? ['Q while posing hops down and leaves a decoy behind.'] : []), settings.rescue ? (v.thieves.length > 1 ? 'Hold Space at the cell door to free everyone in it.' : 'You can pick the cell’s lock once.') : 'Getting caught is for good.')]
          : [el('b', '', m.name), el('small', '', ctx.spectating ? 'You see what the guard sees. The rest stays in the dark until it is over.' : 'You are watching tonight. You will play in the next match.')]));
    }
    if (v.report && !report.childElementCount) {
      const r = v.report, t = el('table', '');
      for (const row of r.rows) {
        const i = el('i', ''), p = ctx.players().find(q => q.id === row.id);
        i.style.background = COLORS[p?.color ?? 6];
        t.append(el('tr', '', el('td', '', i, row.id ? nameOf(row.id) : 'Night manager'), el('td', '', row.text)));
      }
      report.append(el('b', '', r.title), t, ...r.awards.map(a => el('p', '', a)), el('p', '', r.tally), ...(r.next ? [el('p', 'next', `Next on guard: ${nameOf(r.next)}`)] : []));
    }
    report.hidden = !v.report;
    ctx.banner(v.phase !== 'play' ? '' : now < saidUntil ? said : started && now - started < 1.2 ? 'Lights out!' : '');
    ctx.hint(v.phase !== 'play' ? '' : hint(v, own));
    if (first && !ctx.spectating && role === 'spectator' && v.phase === 'play') ctx.feed('You will play in the next match');
  }
  function hint(v: G.View, own: G.Own) {
    const m = maps[v.map], alarm = own.alarm >= 0 ? `Alarm in the ${m.galleries[own.alarm][0].replace(/^The /, '')}! ` : '';
    if (role === 'spectator') return alarm + 'You see what the guard sees.' + (ctx.spectating ? '' : ' You will play in the next match.');
    if (role === 'guard') return v.guard.stun > 0 ? 'Embarrassing. You grabbed real art.' : `${alarm}Click or Space to grab.${!settings.lights ? '' : v.guard.lightsIn > 0 ? ` Room lights in ${Math.ceil(v.guard.lightsIn)}.` : ' E for room lights.'}`;
    const me = own.me!;
    if (me.status === 'jailed') return settings.rescue ? 'You are in the cell until someone frees you. Space rattles the bars.' : 'You are in the cell for the night. Space rattles the bars.';
    if (me.posed) return `You are art. Hold still. E to hop down${me.decoys ? `, Q to leave a decoy (${me.decoys} left)` : ''}.`;
    if (!body) return '';
    if (me.goal) return me.goal === 'steal' ? 'Keep holding…' : 'Picking the lock…';
    const job = jobHere(v, own);
    if (job === 'rescue') return 'Hold Space to free everyone in the cell.';
    if (job) return `Hold Space to steal the ${lootName(v, job.case)}.`;
    const pose = plinthHere(v, own) >= 0 ? ' E to pose here.' : '';
    return (me.carry >= 0 ? `Carry the ${lootName(v, me.carry)} to an exit that isn’t jammed.` : 'WASD or arrows to sneak. Find a treasure.') + pose;
  }
  const near = (p: Vec, reach: number) => !!body && Math.hypot(p.x - body.x, p.y - body.y) <= reach;
  function jobHere(v: G.View, own: G.Own) {
    const m = maps[v.map];
    if (!body) return null;
    if (settings.rescue && v.thieves.some(t => t.status === 'jailed') && near(m.door, G.RESCUE_REACH)) return 'rescue' as const;
    if (own.me!.carry >= 0) return null;
    const i = own.cases.filter(([i, full]) => full && near(m.cases[i], G.STEAL_REACH) && m.clear(body!, m.cases[i])).sort(([a], [b]) => away(m.cases[a]) - away(m.cases[b]))[0];
    return i ? { case: i[0] } : null;
  }
  const away = (p: Vec) => Math.hypot(p.x - body!.x, p.y - body!.y);
  function plinthHere(v: G.View, own: G.Own) {
    const m = maps[v.map], taken = new Set(own.statues.map(s => s[0]));
    return !body ? -1 : m.plinths.map((_, i) => i).filter(i => !taken.has(i) && near(m.plinths[i], G.POSE_REACH) && m.clear(body!, m.plinths[i])).sort((a, b) => away(m.plinths[a]) - away(m.plinths[b]))[0] ?? -1;
  }

  // ---- drawing ----
  function build(map: number, k: number) {
    if (layers?.map === map && layers.k === k) return layers;
    const m = maps[map], make = () => { const c = document.createElement('canvas'); c.width = Math.ceil(m.W * k); c.height = Math.ceil(m.H * k); return c; };
    const lit = make(), dark = make(), a = lit.getContext('2d')!, b = dark.getContext('2d')!;
    a.scale(k, k); paintMuseum(a, m);
    b.drawImage(lit, 0, 0);
    b.globalCompositeOperation = 'saturation'; b.fillStyle = '#777'; b.globalAlpha = 0.65; b.fillRect(0, 0, dark.width, dark.height);
    b.globalCompositeOperation = 'multiply'; b.globalAlpha = 1; b.fillStyle = '#7d86d6'; b.fillRect(0, 0, dark.width, dark.height);
    return (layers = { k, map, lit, dark });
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

  function label(p: Vec, text: string, color: string, size = 0.42) {
    const px = g.getTransform().a;
    g.save(); g.translate(p.x, p.y); g.scale(1 / px, 1 / px);
    g.font = `700 ${Math.max(12, px * size)}px "Bricolage Grotesque",sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = '#0c0d1c'; g.fillStyle = color;
    g.strokeText(text, 0, 0); g.fillText(text, 0, 0); g.restore();
  }

  function draw(now: number, dt: number) {
    const { w, h } = fit(g);
    if (!snap) return;
    const { v, own } = snap, m = maps[v.map], k = Math.min(w / (m.W + 0.4), h / (m.H + 0.4));
    eye.k = k; eye.x = (w - m.W * k) / 2; eye.y = (h - m.H * k) / 2;
    const { lit, dark } = build(v.map, k), { a: before, b: after, f } = timeline.at(now);
    const all = role === 'thief' || v.phase === 'over';
    err.x *= Math.exp(-dt * 14); err.y *= Math.exp(-dt * 14);
    const me = body && { x: body.x + err.x, y: body.y + err.y };
    const mix = (a: Vec, b: Vec): Vec => (Math.hypot(a.x - b.x, a.y - b.y) > 1.5 ? b : { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    const iGuard = role === 'guard' && !v.guard.bot, gp = iGuard && me ? me : mix(before.v.guard, after.v.guard);
    const aim = iGuard && v.phase === 'play' && v.guard.stun === 0 ? (me && aimFrom(me)) ?? heading : before.v.guard.aim + G.turn(before.v.guard.aim, after.v.guard.aim) * f;

    g.setTransform(k, 0, 0, k, eye.x, eye.y);
    g.globalAlpha = all ? 0.95 : 0.2; g.drawImage(dark, 0, 0, m.W, m.H); g.globalAlpha = 1;
    // The light itself.
    g.save(); trace(v, gp, aim); g.clip();
    g.drawImage(lit, 0, 0, m.W, m.H);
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
    puffs = puffs.filter(p => now - p.at < 1.4);
    for (const p of puffs) { const u = (now - p.at) / 1.4; g.globalAlpha = 1 - u * u; label({ x: p.x, y: p.y - 0.9 - u * 0.7 }, p.text, p.color, 0.46); g.globalAlpha = 1; }

    // A thief hears their own heart when the light is on them, or close.
    const self = own.posed?.find(p => p.id === myId), spot = self ? m.plinths[self.plinth] : me;
    if (role === 'thief' && spot && v.phase === 'play' && own.me?.status === 'free') {
      const lit = G.inLight(m, v.guard, spot, settings.beam), d = Math.hypot(spot.x - v.guard.x, spot.y - v.guard.y), gap = lit ? 0.55 : d < 5 ? 0.95 : 0;
      if (gap && now > beat + gap) { beat = now; A.effect(S.heartbeat, v.clock); }
      if (lit) { g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = '#ffd97866'; g.lineWidth = k * 0.35; g.strokeRect(0, 0, w, h); }
    }
  }

  return { view, tick, frame: draw };
}

export const nightShift: ClientGame = { info: G.INFO, art, tutorial, open };
