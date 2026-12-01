import './style.css';
import * as G from './rules.ts';
import * as I from './items.ts';
import * as L from './level.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import * as M from './models.ts';
import { World } from './scene.ts';
import { predict } from './predict.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import { Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { angle, clamp } from '../../kit/math.ts';
import { isRobot, robotName } from '../../kit/robots.ts';
import { el } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Card, Countdown, Intro, Scores } from '../../kit/ui/parts.ts';

const HINT = {
  keys: 'WASD moves, the mouse looks. Click uses what you hold, right click puts on armor, 1–9 picks, E is your inventory, Space jumps, V changes the view.',
  pad: 'Left stick moves, right stick looks. RT uses, LT puts on armor, LB and RB pick, Y is your inventory, A jumps.',
  touch: 'Drag on the left to move.',
};
const RED = new MeshBasicMaterial({ color: '#ff3b2f' });
const ease = (t: number) => 1 - (1 - t) * (1 - t);
/** Radians the view turns for each pixel the mouse moves, and how far up and down it can look. */
const MOUSE = 0.0026, LOW = -1.3, HIGH = 1.45;

// ---- item pictures for the hotbar, drawn once each ----
const icons = new Map<number, string>();
function icon(k: number) {
  let url = icons.get(k);
  if (url) return url;
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d')!, id = I.ITEMS[k].id, px = (x: number, y: number, w: number, h: number, col: string) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const stick = () => { for (let i = 0; i < 10; i++) px(3 + i, 12 - i, 2, 2, '#8a5a35'); };
  if (id === 'hoe') { stick(); px(9, 2, 6, 2, '#8a9099'); px(13, 2, 2, 4, '#8a9099'); }
  else if (id === 'wood_pick' || id === 'stone_pick') { stick(); const h = id === 'wood_pick' ? '#a87a4a' : '#7d8288'; px(6, 1, 9, 2, h); px(5, 2, 2, 4, h); px(14, 2, 2, 5, h); }
  else if (id === 'sword') { for (let i = 0; i < 9; i++) px(5 + i, 10 - i, 2, 2, '#dfe3e8'); px(3, 10, 5, 2, '#b23a3a'); px(2, 12, 3, 3, '#3a2a1a'); }
  else if (id === 'wheat') { for (const x of [4, 7, 10]) { px(x, 6, 2, 9, '#c9a43a'); px(x - 1, 2, 4, 5, '#e8c45a'); } }
  else if (id === 'seeds') { for (const [x, y] of [[4, 5], [9, 4], [6, 9], [11, 9], [8, 12]]) px(x, y, 2, 2, '#6aa84f'); }
  else if (id === 'coal') { px(3, 4, 10, 9, '#2b2b2b'); px(5, 5, 3, 2, '#555'); }
  else if (id === 'iron_ore') { px(2, 2, 12, 12, '#7d8288'); for (const [x, y] of [[4, 4], [9, 6], [5, 10], [10, 11]]) px(x, y, 3, 2, '#d8a06a'); }
  else if (id === 'iron') { px(2, 6, 12, 5, '#c9ced4'); px(3, 6, 10, 2, '#eef1f4'); }
  else if (id.startsWith('kc')) { px(2, 4, 12, 8, M.ITEM_COLORS[id]); px(4, 6, 3, 3, '#f2c230'); px(9, 9, 4, 1, '#fff'); }
  else if (id === 'escape') { px(3, 3, 5, 5, '#f2c230'); px(4, 4, 3, 3, '#a8801a'); px(7, 5, 7, 2, '#f2c230'); px(11, 7, 2, 3, '#f2c230'); }
  else if (id === 'chest') { px(3, 3, 10, 11, '#c4c9cf'); px(6, 3, 4, 3, '#2a2d33'); px(7, 8, 2, 2, '#b23a3a'); }
  else if (id === 'legs') { px(4, 2, 8, 4, '#9aa1a8'); px(4, 5, 3, 9, '#9aa1a8'); px(9, 5, 3, 9, '#9aa1a8'); px(4, 3, 8, 1, '#b23a3a'); }
  else if (id === 'disguise') { px(3, 3, 10, 11, '#b23a3a'); px(1, 4, 3, 6, '#8e2f2f'); px(12, 4, 3, 6, '#8e2f2f'); for (let y = 5; y < 14; y += 3) px(3, y, 10, 1, '#5a1a1a'); px(6, 3, 4, 2, '#2a2d33'); }
  else if (id === 'burger') { px(2, 4, 12, 3, '#d9a050'); px(2, 7, 12, 2, '#6aa84f'); px(2, 9, 12, 2, '#5a3a2a'); px(2, 11, 12, 3, '#d9a050'); }
  else if (id === 'car_keys') { px(2, 3, 5, 5, '#c8ccd2'); px(3, 4, 3, 3, '#888'); px(6, 5, 7, 2, '#c8ccd2'); px(11, 7, 2, 3, '#c8ccd2'); px(8, 7, 2, 2, '#c8ccd2'); }
  else if (id === 'gas') { px(3, 4, 10, 10, '#d8403a'); px(9, 2, 3, 3, '#222'); px(5, 7, 6, 4, '#f2c230'); }
  else if (id === 'boots') { px(2, 6, 4, 8, '#c4c9cf'); px(10, 6, 4, 8, '#c4c9cf'); px(1, 12, 6, 2, '#9aa1a8'); px(9, 12, 6, 2, '#9aa1a8'); }
  icons.set(k, url = c.toDataURL());
  return url;
}
const itemName = (k: number) => I.ITEMS[k].name;
const what = (w: I.ItemId | '$', n: number) => (w === '$' ? `$${n}` : `${n} ${itemName(I.item(w)).toLowerCase()}`);

type Actor = { fig: M.Figure; key: string; x: number; y: number; face: number; hurt: number; slam: number; fall: number; tag: HTMLElement; fill: HTMLElement; seen: boolean };
type Float = { el: HTMLElement; x: number; y: number; z: number; t: number };

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, spectating } = ctx;
  const field = el('div', 'ld-field'), canvas = document.createElement('canvas'), over = el('div', 'ld-over'), red = el('div', 'ld-red');
  field.append(canvas, over, red);
  ctx.stage.append(field);
  let world: World;
  try { world = new World(canvas); } catch {
    field.append(el('p', 'ld-nogl', 'JailBreak needs WebGL, which this browser has turned off.'));
    return { view() {} };
  }
  signal.addEventListener('abort', () => world.dispose());
  const input = actions(ctx, {
    way: stick({ keys: 'wasd', touch: { label: 'Move' } }),
    turn: stick({ keys: 'arrows', pad: 'right' }),
    hit: button({ mouse: 0, keys: ['KeyF'], pad: ['RT', 'X'], touch: { label: 'Use', text: 'Use' } }),
    alt: button({ mouse: 2, keys: ['KeyR'], pad: ['LT'], touch: { label: 'Wear', text: 'Wear' } }),
    jump: button({ keys: ['Space'], pad: ['A'], touch: { label: 'Jump', text: 'Jump' } }),
    bag: button({ pad: ['Y'], touch: { label: 'Bag', text: 'Bag' } }),
    prev: button({ pad: ['LB'] }), next: button({ pad: ['RB'] }),
  }, { surface: field });

  // ---- looking round: mouse lock where the browser allows it, else drag, and the arrow keys ----
  let yaw = Math.PI, pitch = 0.1, aimed = false, dragging = false;
  let behind = localStorage.getItem('lockdown-view') === 'behind';
  let slot = 0, menu: 'bag' | 'shop' | null = null, shop = -1, picked = -1, deal = 0, dragFrom = -1, hovered = -1;
  const locked = () => document.pointerLockElement === canvas;
  const click = el('div', 'ld-click', 'Click to look around with the mouse (or hold a button and drag)');
  field.append(click);
  canvas.addEventListener('mousedown', () => { dragging = true; if (!spectating && !locked() && !menu) try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* dragging still turns */ } }, { signal });
  addEventListener('mouseup', () => { dragging = false; }, { signal });
  canvas.addEventListener('contextmenu', e => e.preventDefault(), { signal });
  document.addEventListener('mousemove', e => {
    if (menu || (!locked() && !(dragging && e.buttons))) return;
    const k = locked() ? MOUSE : MOUSE * 1.6;
    yaw -= e.movementX * k; pitch = clamp(pitch + e.movementY * k, LOW, HIGH);
  }, { signal });
  signal.addEventListener('abort', () => { if (locked()) document.exitPointerLock(); });

  // ---- the hotbar, the inventory and the shops ----
  const hud = el('div', 'ld-hud'), bar = el('div', 'ld-hotbar'), held = el('div', 'ld-held'), cross = el('div', 'ld-cross'), aimAt = el('div', 'ld-aim');
  const panel = el('div', 'ld-panel'), toast = el('div', 'ld-toast'), dead = el('div', 'ld-dead', 'You were knocked out! Waking up in the hall…');
  ctx.stage.append(hud, bar, held, cross, aimAt, panel, toast, dead);
  panel.hidden = true; dead.hidden = true; toast.hidden = true;
  const slotEls: HTMLElement[] = [];
  for (let i = 0; i < I.HOTBAR; i++) { const b = el('div', 'ld-slot'); bar.append(b); slotEls.push(b); }
  let heldShown = -2, heldAt = 0;
  const pick = (i: number) => { slot = (i + I.HOTBAR) % I.HOTBAR; };
  addEventListener('keydown', e => {
    if (spectating || snap?.phase !== 'play') return;
    if (/^Digit[1-9]$/.test(e.code)) {
      const to = +e.code.slice(5) - 1;
      if (menu === 'bag' && hovered >= 0) { if (hovered !== to) deal = I.swapDeal(hovered, to); hovered = to; } else pick(to);
    }
    else if (e.code === 'KeyE' && !e.repeat) toggle(menu ? null : 'bag');
    else if (e.code === 'Escape' && menu) toggle(null);
    else if (e.code === 'KeyV' && !e.repeat && !menu) { behind = !behind; localStorage.setItem('lockdown-view', behind ? 'behind' : 'eyes'); }
  }, { signal });
  field.addEventListener('wheel', e => { if (!menu) pick(slot + Math.sign(e.deltaY)); }, { signal, passive: true });
  function toggle(m: 'bag' | 'shop' | null, npc = -1) {
    menu = m; shop = npc; picked = -1; dragFrom = -1; hovered = -1;
    if (m && locked()) document.exitPointerLock();
    drawPanel();
  }
  const slotEl = (s: I.Slot, i: number) => {
    const b = el('button', `ld-slot${i === picked ? ' picked' : ''}`);
    b.type = 'button';
    if (s) { const img = el('img'); img.src = icon(s[0]); img.alt = itemName(s[0]); b.append(img); if (s[1] > 1) b.append(el('span', '', String(s[1]))); b.title = itemName(s[0]); }
    // Click one then another, or drag one onto another, as in Minecraft. Hovering over one and pressing 1-9 sends it to that hotbar slot.
    b.addEventListener('mousedown', e => { e.preventDefault(); dragFrom = s ? i : -1; }, { signal });
    b.addEventListener('mouseup', () => {
      if (dragFrom >= 0 && dragFrom !== i) { deal = I.swapDeal(dragFrom, i); picked = -1; dragFrom = -1; drawPanel(); return; }
      dragFrom = -1;
      if (picked < 0) picked = s ? i : -1; else { if (picked !== i) deal = I.swapDeal(picked, i); picked = -1; }
      drawPanel();
    }, { signal });
    b.addEventListener('mouseenter', () => { hovered = i; }, { signal });
    b.addEventListener('mouseleave', () => { if (hovered === i) hovered = -1; }, { signal });
    return b;
  };
  function drawPanel() {
    panel.hidden = !menu;
    panel.replaceChildren();
    if (!menu || !own) return;
    const close = el('button', 'ld-close', 'Close (E)');
    close.addEventListener('click', () => toggle(null), { signal });
    if (menu === 'bag') {
      panel.append(el('h3', '', 'Inventory'), el('p', 'ld-sub', `Drag an item where it should go, or click it and then click the slot. Hover over one and press 1–9 to put it on that hotbar slot. Money: $${own.money}`));
      const grid = el('div', 'ld-grid');
      for (let i = I.HOTBAR; i < I.SLOTS; i++) grid.append(slotEl(own.inv[i] ?? null, i));
      const hot = el('div', 'ld-grid hot');
      for (let i = 0; i < I.HOTBAR; i++) hot.append(slotEl(own.inv[i] ?? null, i));
      const worn = el('div', 'ld-grid worn'), wearing = ahead.find(myId)?.armor ?? 0;
      for (const [bit, id] of I.PIECES) {
        const on = !!(wearing & bit), b = el('button', 'ld-slot');
        b.type = 'button';
        if (on) { const img = el('img'); img.src = icon(I.item(id)); b.append(img); b.title = `${itemName(I.item(id))}: click to take it off`; b.addEventListener('click', () => { deal = I.unequipDeal(bit); }, { signal }); }
        else b.title = 'Nothing worn here';
        worn.append(b);
      }
      panel.append(el('p', 'ld-sub', 'Armor you are wearing (hold a piece and right click to put it on)'), worn, grid, el('p', 'ld-sub', 'Hotbar'), hot, close);
      return;
    }
    const npc = L.NPCS[shop], s = I.SHOPS[npc.id];
    panel.append(el('h3', '', npc.name), el('p', 'ld-sub', `“${s.hello}” You have $${own.money}.`));
    const list = el('div', 'ld-offers');
    s.offers.forEach((o, i) => {
      const [gw, gn] = o.give, [tw, tn] = o.get, have = gw === '$' ? own!.money : I.count(own!.inv, gw), can = have >= gn;
      const row = el('div', 'ld-offer'), pic = el('img');
      pic.src = icon(I.item((tw === '$' ? gw : tw) as I.ItemId));
      const words = el('span', '', o.all ? `Sell ${what(gw, gn)} for $${tn * ctx.settings.pay}` : `${itemName(I.item(tw as I.ItemId))} for ${what(gw, gn)}`);
      const go = el('button', can ? 'ld-buy' : 'ld-buy no', o.all ? (can ? `Sell all (${have})` : `You have ${have}`) : can ? (gw === '$' ? 'Buy' : 'Trade') : `Need ${what(gw, gn)}`);
      go.addEventListener('click', () => { deal = I.shopDeal(shop, i); }, { signal });
      row.append(pic, words, go);
      list.append(row);
    });
    panel.append(list, close);
  }

  const intro = mount<number>(ctx.stage, signal, left => [left > 2 ? Intro({ name: 'JailBreak', tip: spectating ? '' : 'Farm the wheat with your hoe and sell it to the Trader.' }) : null, Countdown({ left, from: 2 })]);
  type Standing = { id: number; name: string; color: number; kills: number };
  const card = mount<{ title: string; rows: Standing[] }>(ctx.stage, signal, ({ title, rows }) => Card({ title, children: Scores({
    rows, id: r => r.id, me: r => r.id === myId, color: r => r.color, columns: [{ name: true, cell: r => r.name }, { cell: r => `${r.kills} knocked out` }],
  }) }));

  let snap: G.View | null = null, own: G.Own | null = null, arrived = 0, level = -1, flash = 0, toastUntil = 0;
  const ahead = predict(myId);
  const inmates = new Map<number, Actor>(), guards = new Map<number, Actor>(), cops = new Map<number, Actor>(), floats: Float[] = [];
  let hand: ReturnType<World['hand']> | null = null, handKey = '';
  const now0 = () => performance.now() / 1000;
  const who = (id: number) => (isRobot(id) ? robotName(G.NAMES, id) : ctx.players().find(p => p.id === id)?.name ?? 'Someone');
  const camX = () => world.cam.position.x;
  const play = (s: Parameters<typeof A.effect>[0], x = camX()) => { if (snap) A.effect(s, snap.clock + now0() - arrived, clamp((x - camX()) / 12, -1, 1)); };
  const say = (text: string, good = true, seconds = 2.6) => { toast.textContent = text; toast.className = good ? 'ld-toast' : 'ld-toast bad'; toast.hidden = false; toastUntil = now0() + seconds; };
  const float = (text: string, x: number, y: number, color: string, big = false, z = 2.3) => {
    const f = el('div', big ? 'ld-float big' : 'ld-float', text);
    f.style.color = color;
    over.append(f);
    floats.push({ el: f, x, y: z, z: y, t: 0 });
  };

  // The shopkeepers stand still, so they are made once.
  const npcTags = L.NPCS.map(n => {
    const f = M.figure(M.npcLook(n.id));
    f.root.position.set(n.x, 0, n.y); f.root.rotation.y = n.y > 30 ? Math.PI : 0;
    world.scene.add(f.root);
    const t = el('div', 'ld-tag npc', n.name);
    over.append(t);
    return { n, t };
  });

  function actor(table: Map<number, Actor>, id: number, key: string, make: () => M.Figure, guard: boolean): Actor {
    let a = table.get(id);
    if (a && a.key === key) return a;
    const fig = make();
    if (a) { world.scene.remove(a.fig.root); fig.root.position.copy(a.fig.root.position); fig.root.rotation.y = a.fig.root.rotation.y; }
    world.scene.add(fig.root);
    if (!a) {
      const tag = el('div', guard ? 'ld-tag guard' : 'ld-tag'), bar = el('div', 'ld-bar'), fill = el('div');
      if (!guard) tag.append(el('span', '', who(id)));
      bar.append(fill); tag.append(bar); over.append(tag);
      a = { fig, key, x: 0, y: 0, face: 0, hurt: 0, slam: 0, fall: 0, tag, fill, seen: true };
      table.set(id, a);
    } else { a.fig = fig; a.key = key; }
    return a;
  }
  const inmateFigure = (s: G.Inmate) => () => {
    const f = M.figure(M.inmateLook(Math.abs(s.id), s.armor));
    if (s.held >= 0) M.heldItem(f.held, I.ITEMS[s.held].id);
    const ring = new Mesh(new RingGeometry(0.5, 0.64, 24), new MeshBasicMaterial({ color: COLORS[s.color], transparent: true, opacity: 0.6, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
    f.root.add(ring);
    return f;
  };
  const bare = (g: G.Guard) => g.warden && g.hp <= g.max * G.WARDEN.bare;
  const guardFigure = (g: G.Guard) => () => {
    const f = M.figure(M.guardLook(g.warden, g.id, bare(g)), g.warden ? M.WARDEN_SIZE : 1);
    if (g.warden) M.keys(f.held); else M.baton(f.held);
    return f;
  };
  function pose(a: Actor, dt: number, moving: number, swing: number, tool: boolean, wind: number, down: boolean) {
    const f = a.fig;
    f.walk += dt * 11 * moving;
    const s = Math.sin(f.walk) * 0.75 * moving;
    f.legs[0].rotation.x = s; f.legs[1].rotation.x = -s; f.arms[0].rotation.x = -s * 0.8;
    f.arms[1].rotation.x = wind > 0 ? -2.9 * ease(wind) : swing >= 0 ? (tool ? -2.9 + 2.7 * ease(swing) : -1.6 * Math.sin(Math.PI * swing)) : s * 0.8;
    a.fall = down ? Math.min(1, a.fall + dt * 3) : Math.max(0, a.fall - dt * 4);
    f.body.rotation.x = -Math.PI / 2 * ease(a.fall); f.body.position.y = 0.25 * a.fall;
    const was = a.hurt > 0;
    a.hurt -= dt;
    if (was !== a.hurt > 0) M.tint(f, a.hurt > 0 ? RED : null);
  }
  /** Puts a label over a spot in the world, with a health bar filled `hp` of the way if it has one. */
  function tag(t: HTMLElement, x: number, h: number, z: number, show: boolean, hp = -1, fill?: HTMLElement) {
    const p = show ? world.screen(x, h, z) : null;
    t.hidden = !p;
    if (!p) return;
    t.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    if (fill && hp >= 0) { fill.style.width = `${Math.round(clamp(hp, 0, 1) * 100)}%`; fill.className = hp < 0.35 ? 'low' : ''; }
  }

  // ---- what the server says ----
  let panelDue = 0;
  function view(m: G.View, o: G.Own) {
    const was = snap;
    snap = m; own = o; arrived = now0();
    ahead.snap(m.players, m.time, o.ack, m.phase === 'play');
    world.setFarm(m.crops, m.ores);
    const me = m.players.find(p => p.id === myId), lv = me?.level ?? 0;
    if (lv !== level) { level = lv; world.setLevel(level); }
    for (const e of m.events) happen(e);
    if (was?.phase === 'ready' && m.phase === 'play') say('Farm wheat with your hoe, then sell it to the Trader in the hall.', true, 5);
    ctx.clock(m.phase === 'play' && me ? `$${o.money} · ${L.roomAt(me)}` : '');
    ctx.marks(new Map(m.players.map(s => [s.id, { out: s.dead, note: '' }])));
    intro.show(m.phase === 'ready' ? Math.ceil(m.left) : null);
    card.show(m.phase === 'over' ? { title: m.won ? `${who(m.winner)} escaped!` : 'Still locked up', rows: m.players.map(s => ({ id: s.id, name: who(s.id), color: s.color, kills: s.kills })) } : null);
    input.show(m.phase === 'play');
    dead.hidden = !me?.dead;
    // The panel shows what you have, so it is redrawn as that changes, but not every view.
    if (menu && arrived > panelDue) { panelDue = arrived + 0.25; drawPanel(); }
  }
  function happen(e: G.Event) {
    const mine = 'id' in e && e.id === myId;
    switch (e.e) {
      case 'swing': if (!mine) play(S.swing(e.armed), e.x); break;
      case 'hit': { const a = guards.get(e.id); if (a) a.hurt = 0.12; play(S.hit(e.n >= I.SWORD), e.x); float(`-${e.n}`, e.x, e.y, '#fff'); break; }
      case 'hurt': { const a = inmates.get(e.id); if (a) a.hurt = 0.12; play(S.ouch, e.x); if (mine) flash = 0.4; float(`-${e.n / 2}♥`, e.x, e.y, '#ff6a5a'); break; }
      case 'fell': play(S.fell, e.x); float(e.warden ? 'The Warden is down!' : 'Knocked out!', e.x, e.y, '#ffd75a', true); break;
      case 'slam': { const a = guards.get(e.id); if (a) a.slam = 0.25; play(S.slam(e.warden), e.x); break; }
      case 'dead': play(S.down, e.x); if (!mine) float(`${who(e.id)} is out!`, e.x, e.y, '#ff6a5a', true); break;
      case 'back': play(S.back, e.x); break;
      case 'harvest': case 'mined': if (mine) { play(S.pick, e.x); float(e.text, e.x, e.y, '#8ef06a', false, 1); } break;
      case 'smelted': if (mine) { play(S.open, e.x); say(e.text); } break;
      case 'deal': if (mine) { play(e.ok ? S.pick : S.ouch); say(e.text, e.ok); } break;
      case 'boss': play(S.slam(true)); say('The Warden! One on one: beat him for the escape key.', true, 3.5); break;
      case 'call': play(S.call, e.x); float('Guards! Help!', e.x, e.y, '#ffd75a', true, 3.4); break;
      case 'key': play(S.level); say('You got the ESCAPE KEY! Go out the door in the top wall of the Warden’s room, into town. Get a disguise, then the car keys and gas, and drive away!', true, 8); break;
      case 'won': play(S.level); break;
      case 'drive': play(S.open); say(mine ? 'You start the car and drive off down the highway. FREE!' : `${who(e.id)} drove off in the getaway car!`, true, 6); break;
      case 'spotted': play(S.call, e.x); float('!', e.x, e.y, '#ff3b2f', true, 2.8); if (mine) { flash = 0.4; say('The police saw you! Run, or get a disguise!', false, 2.5); } break;
      case 'busted': play(S.down, e.x); if (mine) say('BUSTED! The police took you back to the Hall. You kept your stuff.', false, 4); else float(`${who(e.id)} got busted!`, e.x, e.y, '#ff6a5a', true); break;
      case 'lost': float('?', e.x, e.y, '#ffd75a', true, 2.8); break;
    }
  }

  // ---- every tick: controls ----
  let wasHit = false;
  function tick() {
    const { way, turn, hit, alt, jump, bag, prev, next } = input.read();
    if (snap?.phase !== 'play') return;
    if (bag.hit) toggle(menu ? null : 'bag');
    if (prev.hit) pick(slot - 1);
    if (next.hit) pick(slot + 1);
    const body = ahead.find(myId), touch = device() === 'touch';
    if (body && !aimed) { yaw = body.face; aimed = true; }
    if (!menu) { yaw -= turn.x * 2.6 * TICK; pitch = clamp(pitch + turn.y * 1.6 * TICK, LOW, HIGH); }
    if (touch && body) yaw += clamp(angle(body.face - yaw), -2 * TICK, 2 * TICK);
    const free = !menu, fwd = free ? -way.y : 0, side = free ? way.x : 0, s = Math.sin(yaw), c = Math.cos(yaw);
    // A click on a shopkeeper opens their shop.
    if (free && hit.on && !wasHit && body) { const t = target(body); if (t?.kind === 'npc') toggle('shop', t.i); }
    wasHit = hit.on;
    const k = ahead.send({
      dx: clamp(fwd * s - side * c, -1, 1), dy: clamp(fwd * c + side * s, -1, 1), hit: !menu && hit.on, alt: free && alt.on, jump: free && jump.on,
      look: touch ? null : yaw, pitch, slot, deal,
    }, !spectating); // the server never answers a spectator
    deal = 0;
    ctx.send(k);
    for (const h of ahead.run(k)) if (h.e === 'swing' && h.id === myId) play(S.swing(!!ahead.find(myId)?.armed));
  }
  /** What the crosshair is on, worked out here too so it can be named. */
  function target(b: G.Inmate) {
    if (!snap) return null;
    const bodies = snap.guards.map(g => (g.state === 'down' ? null : { x: g.x, y: g.y, r: g.warden ? G.WARDEN.r : G.GUARD.r, tall: g.warden ? 2.9 : 1.9 }));
    return L.aim(b.x, b.y, 1.62 + b.z, yaw, pitch, snap.ores.map(o => !!o), bodies, b.level);
  }

  // ---- every frame: drawing ----
  let hudAt = 0;
  function frame(now: number, dt: number) {
    if (!snap) return;
    ahead.off.fade(dt);
    if (toastUntil && now0() > toastUntil) { toastUntil = 0; toast.hidden = true; }
    for (const a of [...inmates.values(), ...guards.values(), ...cops.values()]) a.seen = false;
    for (const s of ahead.bodies) {
      const a = actor(inmates, s.id, `${s.armor}:${s.held}`, inmateFigure(s), false), o = ahead.off.get(s.id);
      const x = s.x + o.x, y = s.y + o.y, moved = Math.hypot(x - a.x, y - a.y) / Math.max(dt, 1e-3);
      a.x = x; a.y = y; a.seen = true;
      a.fig.root.position.set(x, s.z, y);
      a.face += clamp(angle(s.face - a.face), -dt * 18, dt * 18);
      a.fig.root.rotation.y = a.face;
      pose(a, dt, clamp(moved / P.SPEED, 0, 1), s.swing > 0 ? 1 - s.swing / P.SWING : -1, s.held >= 0, 0, s.dead);
      tag(a.tag, x, 2.25 + s.z, y, s.id !== myId || spectating || behind, s.hp / G.HEALTH, a.fill);
    }
    for (const g of snap.guards) {
      const fresh = !guards.has(g.id), was = guards.get(g.id)?.key, a = actor(guards, g.id, g.warden ? (bare(g) ? 'w-bare' : 'w') : 'g', guardFigure(g), true);
      if (fresh) { a.x = g.x; a.y = g.y; a.face = g.face; }
      if (was === 'w' && a.key === 'w-bare') {
        const h = M.helmet(); h.position.set(a.x + 1.2, 0, a.y + 0.6); h.rotation.set(0.4, 1, 0.3); h.scale.setScalar(M.WARDEN_SIZE);
        world.scene.add(h);
        play(S.slam(false), a.x); float('His helmet came off!', a.x, a.y, '#ffd75a', true, 3.6);
      }
      const k = Math.min(1, dt * 14);
      a.x += (g.x - a.x) * k; a.y += (g.y - a.y) * k; a.seen = true;
      a.face += clamp(angle(g.face - a.face), -dt * 12, dt * 12);
      a.fig.root.position.set(a.x, 0, a.y); a.fig.root.rotation.y = a.face;
      a.slam -= dt;
      pose(a, dt, g.moving ? 1 : 0, a.slam > 0 ? 1 - a.slam / 0.25 : -1, true, g.wind, g.state === 'down');
      tag(a.tag, a.x, g.warden ? 3.1 : 2.2, a.y, g.state !== 'down' && g.hp < g.max, g.hp / g.max, a.fill);
    }
    for (const c of snap.cops ?? []) {
      const fresh = !cops.has(c.id), a = actor(cops, c.id, 'cop', () => { const f = M.figure(M.copLook(c.id)); M.baton(f.held); return f; }, true);
      if (fresh) { a.x = c.x; a.y = c.y; a.face = c.face; }
      const k = Math.min(1, dt * 14);
      a.x += (c.x - a.x) * k; a.y += (c.y - a.y) * k; a.seen = true;
      a.face += clamp(angle(c.face - a.face), -dt * 12, dt * 12);
      a.fig.root.position.set(a.x, 0, a.y); a.fig.root.rotation.y = a.face;
      pose(a, dt, c.moving ? (c.state === 'chase' ? 1 : 0.6) : 0, -1, true, 0, false);
      a.tag.dataset.note = c.state === 'chase' ? '!' : '';
      a.fill.parentElement!.hidden = true;
      tag(a.tag, a.x, 2.2, a.y, c.state === 'chase');
    }
    for (const table of [inmates, guards, cops]) for (const [id, a] of table) if (!a.seen) { world.scene.remove(a.fig.root); a.tag.remove(); table.delete(id); }
    // Shopkeepers' names show only in the room you are in, never through a wall.
    const here = ahead.find(myId);
    for (const { n, t } of npcTags) tag(t, n.x, 2.3, n.y, !here || L.roomAt(here) === L.roomAt(n));
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt; f.y += dt * 1.2;
      const p = world.screen(f.x, f.y, f.z);
      if (f.t > 1.3 || !p) { f.el.remove(); floats.splice(i, 1); continue; }
      f.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(Math.min(1, (1.3 - f.t) * 3));
    }
    // The camera: your eyes, over your shoulder, or from above for spectators.
    const mine = inmates.get(myId), body = ahead.find(myId), firstPerson = !!(mine && body && !spectating && !behind);
    if (mine && body && !spectating) {
      if (behind) world.behind(mine.x, body.z, mine.y, yaw, pitch, L.blocks(level)); else world.eyes(mine.x, body.z, mine.y, yaw, pitch);
      mine.fig.root.visible = behind;
    } else {
      const all = [...inmates.values()];
      if (all.length) world.above(all.reduce((s, a) => s + a.x, 0) / all.length, all.reduce((s, a) => s + a.y, 0) / all.length);
    }
    // Your own hand, and what it holds.
    const handWant = firstPerson && body && !body.dead ? `${body.held}` : '';
    if (handWant !== handKey) { hand?.root.removeFromParent(); hand = null; if (handWant && body) { hand = world.hand(); if (body.held >= 0) M.heldItem(hand.item, I.ITEMS[body.held].id); } handKey = handWant; }
    if (hand && body && mine) {
      const p = body.swing > 0 ? 1 - body.swing / P.SWING : -1, bob = Math.sin(mine.fig.walk) * 0.015;
      hand.arm.position.set(0.3, -0.32 + bob, p >= 0 ? -0.32 - 0.25 * Math.sin(Math.PI * p) : -0.32);
      hand.arm.rotation.x = p >= 0 && body.held >= 0 ? 0.9 * Math.sin(Math.PI * p) : 0;
    }
    flash = Math.max(0, flash - dt);
    red.style.opacity = String(flash * 1.6);
    click.hidden = spectating || locked() || !!menu || snap.phase !== 'play' || device() !== 'keys';
    if (now - hudAt > 0.08) { hudAt = now; drawHud(body); }
    world.render(field.clientWidth, field.clientHeight);
  }
  function drawHud(body: G.Inmate | undefined) {
    const playing = snap?.phase === 'play' && !spectating && !!body && !!own;
    for (const e of [hud, bar, held, cross, aimAt]) e.hidden = !playing;
    if (!playing || !body || !own) return;
    // Money, room, health and what is smelting.
    const hearts = Math.ceil(body.hp) / 2, full = Math.floor(hearts), half = hearts - full >= 0.5;
    hud.innerHTML = `<b>$${own.money}</b><span>${L.roomAt(body)}</span><div class="ld-hearts">${'♥'.repeat(full)}${half ? '<i>♥</i>' : ''}<em>${'♥'.repeat(Math.max(0, 10 - full - (half ? 1 : 0)))}</em></div>`
      + (body.armor & 7 ? `<div class="ld-armor">Armor: ${[body.armor & 1 ? 'chestplate' : '', body.armor & 2 ? 'leggings' : '', body.armor & 4 ? 'boots' : ''].filter(Boolean).join(', ')}</div>` : '')
      + (body.armor & 8 ? '<div class="ld-armor">Disguised: the police ignore you</div>' : L.outside(body) ? '<div class="ld-smelt">No disguise: police will chase you!</div>' : '')
      + (own.smelt ? `<div class="ld-smelt">Smelting: ${own.smelt} left<div class="ld-bar"><div style="width:${Math.round(own.smeltT * 100)}%"></div></div></div>` : '');
    // The hotbar.
    slotEls.forEach((b, i) => {
      const s = own!.inv[i];
      b.className = `ld-slot${i === slot ? ' on' : ''}`;
      const want = s ? `${s[0]}:${s[1]}` : '';
      if (b.dataset.k !== want) { b.dataset.k = want; b.replaceChildren(); if (s) { const img = el('img'); img.src = icon(s[0]); b.append(img); if (s[1] > 1) b.append(el('span', '', String(s[1]))); } }
    });
    const inHand = own.inv[slot]?.[0] ?? -1;
    const wearable = I.PIECES.some(([, id]) => I.item(id) === inHand);
    if (inHand !== heldShown) { heldShown = inHand; heldAt = now0(); held.textContent = inHand >= 0 ? itemName(inHand) + (wearable ? ' (right click to put it on)' : '') : ''; }
    held.style.opacity = String(wearable ? 1 : clamp(2.5 - (now0() - heldAt), 0, 1));
    // What the crosshair is on.
    const t = menu ? null : target(body);
    let words = '', progress = -1;
    if (t?.kind === 'crop') words = snap!.crops[t.i] >= 10 ? (inHand === I.item('hoe') ? 'Wheat: ready! Click to harvest' : 'Wheat: ready (hold your hoe)') : `Wheat: growing ${snap!.crops[t.i] * 10}%`;
    else if (t?.kind === 'ore') {
      const o = L.ORES[t.i];
      words = o.iron ? 'Iron ore' : 'Coal ore';
      if (own.mine > 0) progress = own.mine;
      else words += inHand === I.item('stone_pick') || (inHand === I.item('wood_pick') && !o.iron) ? ': hold the button to mine' : o.iron ? ': needs a stone pickaxe' : ': needs a pickaxe';
    }
    else if (t?.kind === 'npc') words = `${L.NPCS[t.i].name}: click to trade`;
    else if (t?.kind === 'furnace') words = inHand === I.item('iron_ore') ? 'Furnace: click to smelt your iron ore' : 'Furnace: hold iron ore and click';
    else if (t?.kind === 'guard') words = snap!.guards[t.i].warden ? 'The Warden' : 'Guard';
    else if (t?.kind === 'car') { const ready = I.has(own.inv, 'car_keys') && I.has(own.inv, 'gas'); words = ready ? 'Getaway car: click to drive away!' : `Getaway car: needs ${[I.has(own.inv, 'car_keys') ? '' : 'car keys', I.has(own.inv, 'gas') ? '' : 'a gas can'].filter(Boolean).join(' and ')}`; }
    aimAt.hidden = !words;
    aimAt.innerHTML = words + (progress >= 0 ? `<div class="ld-bar"><div style="width:${Math.round(progress * 100)}%"></div></div>` : '');
    cross.className = t ? 'ld-cross on' : 'ld-cross';
    ctx.hint(menu ? 'Press E or Esc to close.' : forDevice(HINT));
  }
  return { view, tick, frame };
}

export const lockdown = G.GAME.client({ art, tutorial, open });
