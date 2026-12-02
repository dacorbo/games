// The game on screen. Fetched with three.js the first time it is opened, so nothing else may import it.
import * as G from './rules.ts';
import * as I from './items.ts';
import * as L from './level.ts';
import * as P from './physics.ts';
import * as S from './sounds.ts';
import * as M from './models.ts';
import { World } from './scene.ts';
import { predict } from './predict.ts';
import { COLORS, TICK } from '../../shared/protocol.ts';
import * as A from '../../shared/client/audio.ts';
import type { Context, Screen } from '../../kit/game.ts';
import { actions, button, stick } from '../../kit/input/actions.ts';
import { capture } from '../../kit/input/capture.ts';
import { device, forDevice } from '../../kit/input/device.ts';
import { nextSpot, reachable, stepping } from '../../kit/input/focus.ts';
import { onKey, onLeave } from '../../kit/input/guard.ts';
import { oneOf, preference } from '../../kit/input/store.ts';
import { angle, clamp } from '../../kit/math.ts';
import { isRobot, robotName } from '../../kit/robots.ts';
import { el, text } from '../../kit/ui/dom.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, Card, Countdown, Fragment, Intro, Scores, h, type ComponentChild } from '../../kit/ui/parts.ts';

/** While the inventory or a shop is open. */
const MENU_HINT = { keys: 'Press E or Esc to close.', pad: 'The stick moves, A chooses, B closes.', touch: 'Tap Close when you are done.' };
const kept = preference<'eyes' | 'behind'>('jailbreak-view', 'eyes', oneOf('eyes', 'behind'));
const HINT = {
  keys: 'WASD moves, the mouse looks. Click uses what you hold, right click puts on armor, 1–9 picks, E is your inventory, Space jumps, V changes the view.',
  pad: 'Left stick moves, right stick looks. RT uses, LT wears or eats, LB and RB pick, Y is your inventory, A jumps.',
  touch: 'Drag on the left to move and on the right to look. Tap a slot to hold it, and Use to use it.',
};
const ease = (t: number) => 1 - (1 - t) * (1 - t);
/** Radians the view turns for each pixel the mouse moves, and how far up and down it can look. Fingers and dragging turn it further. */
const MOUSE = 0.0026, DRAG = 0.0042, FINGER = 0.0065, LOW = -1.3, HIGH = 1.45;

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

export function prison(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const { myId, signal, spectating } = ctx;
  const field = el('div', 'ld-field'), canvas = document.createElement('canvas'), over = el('div', 'ld-over'), red = el('div', 'ld-red');
  field.append(canvas, over, red);
  ctx.stage.append(field);
  canvas.tabIndex = -1; canvas.setAttribute('aria-label', 'A prison');
  let world: World;
  try { world = new World(canvas); } catch (e) { field.remove(); throw e; }
  signal.addEventListener('abort', () => world.dispose());
  const pad = (text: string) => ({ label: text, text, in: 'ld-pads', cls: 'ld-pad' });
  const input = actions(ctx, {
    way: stick({ keys: 'wasd', touch: { label: 'Move' } }),
    turn: stick({ keys: 'arrows', pad: 'right' }),
    hit: button({ mouse: 0, keys: ['KeyF'], pad: ['RT', 'X'], touch: pad('Use') }),
    alt: button({ mouse: 2, keys: ['KeyR'], pad: ['LT'], touch: pad('Wear') }),
    jump: button({ keys: ['Space'], pad: ['A'], touch: pad('Jump') }),
    bag: button({ pad: ['Y'], touch: pad('Bag') }),
    prev: button({ pad: ['LB'] }), next: button({ pad: ['RB'] }),
    menuWay: stick({ keys: 'none' }), choose: button({ pad: ['A'] }), close: button({ pad: ['B'] }),
  }, { surface: field });

  // ---- looking round: the mouse held where the browser allows it, else dragging, the arrow keys, or a finger ----
  let yaw = Math.PI, pitch = 0.1, aimed = false, dragging = false;
  let behind = kept.get() === 'behind';
  let slot = 0, menu: 'bag' | 'shop' | null = null, shop = -1, picked = -1, deal = 0, dragFrom = -1, hovered = -1;
  const turnBy = (x: number, y: number, k: number) => { if (!menu) { yaw -= x * k; pitch = clamp(pitch + y * k, LOW, HIGH); } };
  const playing = () => !spectating && snap?.phase === 'play';
  const mouse = capture(canvas, {
    moved: (x, y) => turnBy(x, y, MOUSE),
    changed: () => { if (!mouse.locked) return; if (playing() && !menu) canvas.focus({ preventScroll: true }); else mouse.free(); },
  }, signal);
  const toTake = () => playing() && !menu && device() === 'keys' && !mouse.locked && !mouse.loose;
  const take = () => { if (toTake()) { canvas.focus({ preventScroll: true }); mouse.take(); } };
  const click = el('div', 'ld-click', 'Click to look around with the mouse');
  field.append(click);
  // The click that takes the mouse isn't one to swing with.
  canvas.addEventListener('mousedown', e => { dragging = true; if (e.button === 0 && toTake()) { e.stopImmediatePropagation(); e.preventDefault(); } }, { signal, capture: true });
  canvas.addEventListener('click', take, { signal });
  addEventListener('mouseup', () => { dragging = false; dragFrom = -1; }, { signal });
  document.addEventListener('mousemove', e => { if (!mouse.locked && dragging && e.buttons && device() === 'keys') turnBy(e.movementX, e.movementY, DRAG); }, { signal });
  // A finger anywhere that isn't a control looks around.
  let finger = -1, fx = 0, fy = 0;
  field.addEventListener('touchstart', e => e.preventDefault(), { signal, passive: false });
  field.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' || finger >= 0 || spectating) return; finger = e.pointerId; fx = e.clientX; fy = e.clientY; try { field.setPointerCapture(finger); } catch { /* already lifted */ } }, { signal });
  field.addEventListener('pointermove', e => { if (e.pointerId !== finger) return; turnBy(e.clientX - fx, e.clientY - fy, FINGER); fx = e.clientX; fy = e.clientY; }, { signal });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) field.addEventListener(t, e => { if (e.pointerId === finger) finger = -1; }, { signal });
  onLeave(() => { finger = -1; dragging = false; }, signal);

  // ---- the hotbar, the inventory and the shops ----
  type Hud = { money: number; room: string; hearts: number; armor: number; out: boolean; smelt: number; smeltT: number };
  type Aim = { words: string; progress: number };
  const bar = (value: number) => h('div', { class: 'ld-bar' }, h('div', { style: { width: `${Math.round(value * 100)}%` } }));
  const hud = mount<Hud>(ctx.stage, signal, m => {
    const full = Math.floor(m.hearts), half = m.hearts > full, worn = I.PIECES.filter(([b]) => b < 8 && m.armor & b).map(([, id]) => itemName(I.item(id)).replace('Aggressive ', ''));
    return [
      h('b', null, `$${m.money}`), h('span', null, m.room),
      h('div', { class: 'ld-hearts' }, '♥'.repeat(full), half && h('i', null, '♥'), h('em', null, '♥'.repeat(Math.max(0, 10 - full - +half)))),
      worn.length > 0 && h('div', { class: 'ld-armor' }, `Armor: ${worn.join(', ')}`),
      m.armor & 8 ? h('div', { class: 'ld-armor' }, 'Disguised: the police ignore you') : m.out && h('div', { class: 'ld-smelt' }, 'No disguise: police will chase you!'),
      m.smelt > 0 && h('div', { class: 'ld-smelt' }, m.smeltT >= 1 ? `Furnace: ${m.smelt} waiting for room` : `Smelting: ${m.smelt} left`, bar(m.smeltT)),
    ];
  }, { cls: 'ld-hud' });
  const hotbar = el('div', 'ld-hotbar'), held = el('div', 'ld-held'), cross = el('div', 'ld-cross');
  ctx.stage.append(hotbar, held, cross);
  const aimAt = mount<Aim>(ctx.stage, signal, m => [m.words, m.progress >= 0 && bar(m.progress)], { cls: 'ld-aim' });
  type Panel = { menu: 'bag' | 'shop'; shop: number; money: number; inv: I.Slot[]; armor: number; picked: number; device: string };
  const panel = mount<Panel>(ctx.stage, signal, drawPanel, { cls: 'ld-panel' });
  const toast = el('div', 'ld-toast'), dead = el('div', 'ld-dead', 'You were knocked out! Waking up in the hall…');
  ctx.stage.append(toast, dead);
  for (const e of [hud.root, hotbar, held, cross, aimAt.root, panel.root, dead, toast]) e.hidden = true;
  const slotEls = Array.from({ length: I.HOTBAR }, (_, i) => {
    const b = el('div', 'ld-slot');
    b.setAttribute('role', 'button'); b.ariaLabel = `Slot ${i + 1}`;
    b.addEventListener('pointerdown', () => pick(i), { signal });
    hotbar.append(b);
    return b;
  });
  let heldShown = -2, heldAt = 0;
  const pick = (i: number) => { slot = (i + I.HOTBAR) % I.HOTBAR; };
  const digits = Object.fromEntries(Array.from({ length: I.HOTBAR }, (_, to) => [`Digit${to + 1}`, () => {
    if (!playing()) return false;
    if (menu === 'bag' && hovered >= 0) { if (hovered !== to) deal = I.swapDeal(hovered, to); hovered = to; } else pick(to);
  }]));
  onKey(signal, {
    ...digits,
    KeyE: () => { if (!playing()) return false; toggle(menu ? null : 'bag'); take(); },
    Escape: () => { if (!menu) return false; toggle(null); },
    KeyV: () => { if (!playing() || menu) return false; behind = !behind; kept.set(behind ? 'behind' : 'eyes'); },
  }, { buttons: true });
  field.addEventListener('wheel', e => { if (!menu) pick(slot + Math.sign(e.deltaY)); }, { signal, passive: true });
  /** What was held to open or close a menu does nothing until it is let go. */
  let spent = false;
  function toggle(m: 'bag' | 'shop' | null, npc = -1) {
    if (!m && panel.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    menu = m; shop = npc; picked = -1; dragFrom = -1; hovered = -1; spent = true; finger = -1;
    if (m) mouse.free();
    showPanel();
    if (m && device() === 'pad') buttons()[0]?.focus({ preventScroll: true });
  }
  const buttons = () => reachable(panel.root.querySelectorAll('button'));
  const showPanel = () => {
    panel.show(menu && own ? { menu, shop, money: own.money, inv: own.inv, armor: ahead.find(myId)?.armor ?? 0, picked, device: device() } : null);
    input.show(playing() && !menu);
  };
  const picture = (k: number) => h('img', { src: icon(k), alt: '', draggable: false });
  const move = (a: number, b: number) => { if (a !== b) deal = I.swapDeal(a, b); picked = -1; };
  // Click one then another, or drag one onto another, as hotbars usually work. Hovering over one and pressing 1-9 sends it to that slot.
  const slotEl = (s: I.Slot, i: number, on: boolean) => h('button', {
    key: i, type: 'button', class: on ? 'ld-slot picked' : 'ld-slot', title: s ? itemName(s[0]) : undefined, 'aria-label': s ? `${itemName(s[0])}, ${s[1]}` : 'Empty slot', 'data-focus': `slot${i}`,
    onMouseDown: (e: MouseEvent) => { e.preventDefault(); dragFrom = s ? i : -1; },
    onMouseUp: () => { if (dragFrom >= 0 && dragFrom !== i) { move(dragFrom, i); showPanel(); } dragFrom = -1; },
    onClick: () => { if (picked >= 0) move(picked, i); else if (s) picked = i; showPanel(); },
    onMouseEnter: () => { hovered = i; }, onMouseLeave: () => { if (hovered === i) hovered = -1; },
  }, s && picture(s[0]), s && s[1] > 1 && h('span', null, s[1]));
  function drawPanel(m: Panel): ComponentChild {
    const close = h(Button, { cls: 'ld-close', keep: true, focus: 'close', act: () => { toggle(null); take(); }, children: forDevice({ keys: 'Close (E)', pad: 'Close (B)', touch: 'Close' }) });
    if (m.menu === 'bag') {
      const row = (from: number, to: number) => m.inv.slice(from, to).map((s, i) => slotEl(s, from + i, from + i === m.picked));
      return h(Fragment, { key: 'bag' },
        h('h3', null, 'Inventory'), h('p', { class: 'ld-sub' }, `${forDevice({ keys: 'Drag an item where it should go, or click it and then click the slot. Hover over one and press 1–9 to put it on that hotbar slot.', pad: 'Choose an item, then the slot it should go in.', touch: 'Tap an item, then the slot it should go in.' })} Money: $${m.money}`),
        h('p', { class: 'ld-sub' }, forDevice({ keys: 'Worn (hold a piece and right click to put it on)', pad: 'Worn (hold a piece and press LT to put it on)', touch: 'Worn (hold a piece and tap Wear to put it on)' })),
        h('div', { class: 'ld-grid worn' }, I.PIECES.map(([bit, id]) => { const on = !!(m.armor & bit), name = itemName(I.item(id)); return h(Button, { key: id, cls: 'ld-slot', keep: true, focus: id, label: on ? `Take off the ${name.toLowerCase()}` : `No ${name.toLowerCase()} worn`, title: on ? `${name}: choose it to take it off` : 'Nothing worn here', act: () => { if (on) deal = I.unequipDeal(bit); }, children: on ? picture(I.item(id)) : null }); })),
        h('div', { class: 'ld-grid' }, row(I.HOTBAR, I.SLOTS)), h('p', { class: 'ld-sub' }, 'Hotbar'), h('div', { class: 'ld-grid hot' }, row(0, I.HOTBAR)), close);
    }
    const npc = L.NPCS[m.shop], s = I.SHOPS[npc.id];
    return h(Fragment, { key: npc.id },
      h('h3', null, npc.name), h('p', { class: 'ld-sub' }, `“${s.hello}” You have $${m.money}.`),
      h('div', { class: 'ld-offers' }, s.offers.map((o, i) => {
        const [gw, gn] = o.give, [tw, tn] = o.get, have = gw === '$' ? m.money : I.count(m.inv, gw), can = have >= gn, thing = I.item((tw === '$' ? gw : tw) as I.ItemId);
        return h('div', { key: i, class: 'ld-offer' }, picture(thing),
          h('span', null, o.all ? `Sell ${what(gw, gn)} for $${tn * ctx.settings.pay}` : `${itemName(thing)} for ${what(gw, gn)}`),
          h(Button, { cls: can ? 'ld-buy' : 'ld-buy no', keep: true, focus: `offer${i}`, act: () => { deal = I.shopDeal(m.shop, i); }, children: o.all ? (can ? `Sell all (${have})` : `You have ${have}`) : can ? (gw === '$' ? 'Buy' : 'Trade') : `Need ${what(gw, gn)}` }));
      })), close);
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
    const ring = M.ring(COLORS[s.color]);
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
    if (was !== a.hurt > 0) M.tint(f, a.hurt > 0 ? M.RED : null);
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
    card.show(m.phase === 'over' ? { title: m.won ? `${m.escapee} escaped!` : 'Still locked up', rows: m.players.map(s => ({ id: s.id, name: who(s.id), color: s.color, kills: s.kills })) } : null);
    dead.hidden = !me?.dead;
    if (m.phase !== 'play') mouse.free();
    if (menu && m.phase !== 'play') toggle(null); else showPanel();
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
      case 'boss': play(S.slam(true)); say('The Warden! Beat him for the escape key.', true, 3.5); break;
      case 'key': if (mine) play(S.level); if (mine) say('You got the ESCAPE KEY! Go out the door in the top wall of the Warden’s room, into town. Get a disguise, then the car keys and gas, and drive away!', true, 8); break;
      case 'won': play(S.level); break;
      case 'drive': play(S.open); say(mine ? 'You start the car and drive off down the highway. FREE!' : `${who(e.id)} drove off in the getaway car!`, true, 6); break;
      case 'spotted': play(S.call, e.x); float('!', e.x, e.y, '#ff3b2f', true, 2.8); if (mine) { flash = 0.4; say('The police saw you! Run, or get a disguise!', false, 2.5); } break;
      case 'busted': play(S.down, e.x); if (mine) say('BUSTED! The police took you back to the Hall. You kept your stuff.', false, 4); else float(`${who(e.id)} got busted!`, e.x, e.y, '#ff6a5a', true); break;
      case 'lost': float('?', e.x, e.y, '#ffd75a', true, 2.8); break;
    }
  }

  // ---- every tick: controls ----
  let wasHit = false;
  const steps = stepping();
  function tick() {
    const { way, turn, hit, alt, jump, bag, prev, next, menuWay, choose, close } = input.read();
    const step = steps(menu ? menuWay.dx : 0, menu ? menuWay.dy : 0, now0());
    if (snap?.phase !== 'play') return;
    if (spectating) { ahead.run(ahead.send(P.IDLE, false)); return; } // the server never answers a spectator
    if (menu && device() === 'pad') {
      const all = buttons(), at = all.find(b => b === document.activeElement), to = !at ? all[0] : step ? nextSpot(all, at, menuWay.dx, menuWay.dy) : null;
      if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' }); }
      if (at && choose.hit) at.click();
      if (menu && close.hit) toggle(null);
    }
    if (bag.hit) toggle(menu ? null : 'bag');
    if (!menu && prev.hit) pick(slot - 1);
    if (!menu && next.hit) pick(slot + 1);
    const body = ahead.find(myId);
    if (body && !aimed) { yaw = body.face; aimed = true; }
    if (!menu) { yaw -= turn.x * 2.6 * TICK; pitch = clamp(pitch + turn.y * 1.6 * TICK, LOW, HIGH); }
    // A click on a shopkeeper opens their shop.
    if (!menu && hit.on && !wasHit && !spent && body && target(body)?.kind === 'npc') toggle('shop', target(body)!.i);
    wasHit = hit.on;
    if (!hit.on && !alt.on && !jump.on) spent = false;
    const free = !menu, act = free && !spent, fwd = free ? -way.y : 0, side = free ? way.x : 0, s = Math.sin(yaw), c = Math.cos(yaw);
    // As the server will read it, so both walk the very same way.
    const n = Math.max(1, Math.hypot(fwd, side)), axis = (v: number) => Math.round(v / n * 16) / 16;
    const k = ahead.send({
      dx: axis(fwd * s - side * c), dy: axis(fwd * c + side * s), hit: act && hit.on, alt: act && alt.on, jump: act && jump.on,
      look: yaw, pitch, slot, deal,
    });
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
    click.hidden = spectating || mouse.locked || !!menu || snap.phase !== 'play' || device() !== 'keys';
    text(click, mouse.loose ? 'Hold a mouse button and drag to look around' : 'Click to look around with the mouse');
    if (now - hudAt > 0.08) { hudAt = now; drawHud(body); }
    world.render(field.clientWidth, field.clientHeight);
  }
  function drawHud(body: G.Inmate | undefined) {
    const on = playing() && !!body && !!own;
    for (const e of [hotbar, held, cross]) e.hidden = !on;
    if (!on || !body || !own) { hud.show(null); aimAt.show(null); return; }
    hud.show({ money: own.money, room: L.roomAt(body), hearts: Math.ceil(body.hp) / 2, armor: body.armor, out: L.outside(body), smelt: own.smelt, smeltT: own.smeltT });
    // The hotbar.
    slotEls.forEach((b, i) => {
      const s = own!.inv[i];
      b.className = `ld-slot${i === slot ? ' on' : ''}`;
      const want = s ? `${s[0]}:${s[1]}` : '';
      if (b.dataset.k !== want) { b.dataset.k = want; b.replaceChildren(); if (s) { const img = el('img'); img.src = icon(s[0]); b.append(img); if (s[1] > 1) b.append(el('span', '', String(s[1]))); } }
    });
    const inHand = own.inv[slot]?.[0] ?? -1;
    const wearable = I.PIECES.some(([, id]) => I.item(id) === inHand);
    if (inHand !== heldShown) { heldShown = inHand; heldAt = now0(); held.textContent = inHand >= 0 ? itemName(inHand) + (wearable ? forDevice({ keys: ' (right click to put it on)', pad: ' (LT to put it on)', touch: ' (tap Wear to put it on)' }) : '') : ''; }
    held.style.opacity = String(wearable ? 1 : clamp(2.5 - (now0() - heldAt), 0, 1));
    // What the crosshair is on.
    const t = menu ? null : target(body);
    let words = '', progress = -1;
    if (t?.kind === 'crop') words = snap!.crops[t.i] >= 10 ? (inHand === I.item('hoe') ? 'Wheat: ready! Use your hoe' : 'Wheat: ready (hold your hoe)') : `Wheat: growing ${snap!.crops[t.i] * 10}%`;
    else if (t?.kind === 'ore') {
      const o = L.ORES[t.i];
      words = o.iron ? 'Iron ore' : 'Coal ore';
      if (own.mine > 0) progress = own.mine;
      else words += inHand === I.item('stone_pick') || (inHand === I.item('wood_pick') && !o.iron) ? ': hold the button to mine' : o.iron ? ': needs a stone pickaxe' : ': needs a pickaxe';
    }
    else if (t?.kind === 'npc') words = `${L.NPCS[t.i].name}: use to trade`;
    else if (t?.kind === 'furnace') words = inHand === I.item('iron_ore') ? 'Furnace: use to smelt your iron ore' : 'Furnace: hold iron ore and use it';
    else if (t?.kind === 'guard') words = snap!.guards[t.i].warden ? 'The Warden' : 'Guard';
    else if (t?.kind === 'car') { const ready = I.has(own.inv, 'car_keys') && I.has(own.inv, 'gas'); words = ready ? 'Getaway car: use it to drive away!' : `Getaway car: needs ${[I.has(own.inv, 'car_keys') ? '' : 'car keys', I.has(own.inv, 'gas') ? '' : 'a gas can'].filter(Boolean).join(' and ')}`; }
    aimAt.show(words ? { words, progress: progress >= 0 ? Math.round(progress * 50) / 50 : -1 } : null);
    cross.className = t ? 'ld-cross on' : 'ld-cross';
    ctx.hint(forDevice(menu ? MENU_HINT : HINT));
  }
  return { view, tick, frame };
}
