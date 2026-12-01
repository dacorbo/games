// Everyone and everything, out of blocks. Figures face +z with their feet at 0, about 1.85 tall.
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, RingGeometry, type Material, type Object3D } from 'three';

const GEO = new BoxGeometry(1, 1, 1);
const mats = new Map<string, MeshLambertMaterial>();
export const mat = (c: string) => { let m = mats.get(c); if (!m) mats.set(c, m = new MeshLambertMaterial({ color: c })); return m; };
/** What someone who was just hit is shown in. */
export const RED = new MeshBasicMaterial({ color: '#ff3b2f' });
const RING = new RingGeometry(0.5, 0.64, 24), rings = new Map<string, MeshBasicMaterial>();
/** Whose color it is, on the floor round them. Figures are made anew for whatever they hold, so they share these. */
export function ring(color: string) {
  let m = rings.get(color);
  if (!m) rings.set(color, m = new MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
  const r = new Mesh(RING, m);
  r.rotation.x = -Math.PI / 2; r.position.y = 0.03;
  return r;
}
/** Lets go of what every match shares, which the next one makes again. */
export function release() { for (const x of [GEO, RING, RED, ...mats.values(), ...rings.values()]) x.dispose(); }
/** A block, `w` wide, `h` tall and `d` deep, with its middle at x, y, z. */
export function block(parent: Object3D, w: number, h: number, d: number, c: string, x = 0, y = 0, z = 0, shadow = true) {
  const m = new Mesh(GEO, mat(c));
  m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}
export const group = (parent?: Object3D, x = 0, y = 0, z = 0) => { const g = new Group(); g.position.set(x, y, z); parent?.add(g); return g; };

export type Look = {
  skin: string; shirt: string; sleeve?: string; pants: string; shoes: string;
  hair?: string; beard?: string; mustache?: string; scar?: boolean;
  /** A guard's cap, or a hood with a slit for the eyes, or a helmet with a cross. */
  cap?: string; hood?: string; helmet?: string;
  pads?: string; badge?: string; star?: boolean; belt?: string; straps?: string; knees?: string; patch?: string;
  /** Brows down in a scowl, and an apron over the shirt. */
  angry?: boolean; apron?: string;
};
export type Figure = { root: Group; body: Group; legs: [Group, Group]; arms: [Group, Group]; head: Group; held: Group; off: Group; walk: number };

/** Someone, standing. Arms and legs swing at the shoulder and hip. */
export function figure(l: Look, size = 1): Figure {
  const root = new Group(), body = group(root);
  body.scale.setScalar(size);
  const legs: [Group, Group] = [group(body, -0.13, 0.75, 0), group(body, 0.13, 0.75, 0)];
  for (const leg of legs) {
    block(leg, 0.24, 0.62, 0.26, l.pants, 0, -0.31, 0);
    block(leg, 0.26, 0.15, 0.32, l.shoes, 0, -0.67, 0.03);
    if (l.knees) block(leg, 0.2, 0.16, 0.06, l.knees, 0, -0.33, 0.15);
  }
  block(body, 0.54, 0.64, 0.3, l.shirt, 0, 1.06, 0);
  if (l.belt) block(body, 0.56, 0.08, 0.32, l.belt, 0, 0.8, 0);
  if (l.patch) block(body, 0.2, 0.06, 0.02, l.patch, 0.1, 1.2, 0.16);
  if (l.apron) { block(body, 0.44, 0.7, 0.02, l.apron, 0, 0.98, 0.16); block(body, 0.56, 0.05, 0.32, l.apron, 0, 1.22, 0); }
  if (l.straps) {
    for (const x of [-0.13, 0.13]) block(body, 0.06, 0.64, 0.32, l.straps, x, 1.06, 0);
    block(body, 0.56, 0.06, 0.32, l.straps, 0, 0.98, 0);
    for (const x of [-0.17, 0.17]) block(body, 0.12, 0.12, 0.06, '#4a3426', x, 0.9, 0.17);
  }
  if (l.badge) block(body, 0.08, 0.1, 0.02, l.badge, 0.14, 1.22, 0.16);
  if (l.star) { block(body, 0.12, 0.04, 0.02, '#f2c230', -0.14, 1.22, 0.16); block(body, 0.04, 0.12, 0.02, '#f2c230', -0.14, 1.22, 0.16); }
  const arms: [Group, Group] = [group(body, -0.35, 1.34, 0), group(body, 0.35, 1.34, 0)];
  for (const arm of arms) {
    block(arm, 0.16, 0.5, 0.2, l.sleeve ?? l.shirt, 0, -0.25, 0);
    block(arm, 0.16, 0.13, 0.2, l.skin, 0, -0.56, 0);
    if (l.pads) { block(arm, 0.24, 0.16, 0.3, l.pads, 0, 0, 0); if (l.hood) block(arm, 0.2, 0.14, 0.24, l.pads, 0, -0.36, 0); }
  }
  const head = group(body, 0, 1.38, 0);
  if (l.helmet) {
    // A bucket helm with a gold cross; the eye slits sit in the middle of the cross's two side arms.
    block(head, 0.52, 0.52, 0.52, l.helmet, 0, 0.26, 0);
    block(head, 0.46, 0.1, 0.02, '#f2c230', 0, 0.27, 0.265); block(head, 0.1, 0.42, 0.02, '#f2c230', 0, 0.23, 0.265);
    block(head, 0.08, 0.045, 0.02, '#1a1a1a', -0.1, 0.27, 0.272); block(head, 0.08, 0.045, 0.02, '#1a1a1a', 0.1, 0.27, 0.272);
  } else {
    block(head, 0.46, 0.46, 0.46, l.hood ?? l.skin, 0, 0.23, 0);
    if (l.hood) {
      block(head, 0.36, 0.11, 0.02, l.skin, 0, 0.27, 0.235);
      for (const x of [-0.08, 0.08]) block(head, 0.05, 0.05, 0.02, '#1a1a1a', x, 0.27, 0.247);
    } else {
      for (const x of [-0.1, 0.1]) block(head, 0.06, 0.06, 0.02, '#1a1a1a', x, 0.27, 0.235);
      for (const x of [-0.1, 0.1]) { const brow = block(head, 0.12, 0.035, 0.02, '#3a2a20', x, l.angry ? 0.32 : 0.33, 0.235); if (l.angry) brow.rotation.z = x < 0 ? -0.45 : 0.45; }
      if (l.angry) block(head, 0.16, 0.03, 0.02, '#5a1a1a', 0, 0.12, 0.235);
      if (l.hair) { block(head, 0.48, 0.1, 0.48, l.hair, 0, 0.45, 0); block(head, 0.48, 0.2, 0.08, l.hair, 0, 0.35, -0.21); }
      if (l.beard) block(head, 0.46, 0.14, 0.04, l.beard, 0, 0.07, 0.23);
      if (l.mustache) block(head, 0.22, 0.05, 0.03, l.mustache, 0, 0.17, 0.24);
      if (l.scar) block(head, 0.03, 0.14, 0.02, '#a33', -0.12, 0.3, 0.237);
      if (l.cap) { block(head, 0.5, 0.14, 0.5, l.cap, 0, 0.5, 0); block(head, 0.5, 0.04, 0.2, '#22344c', 0, 0.44, 0.32); block(head, 0.08, 0.08, 0.02, '#c8ccd2', 0, 0.5, 0.255); }
    }
  }
  // What is held in each hand hangs from it, pointing on down the arm.
  const held = group(arms[1], 0, -0.6, 0), off = group(arms[0], 0, -0.6, 0);
  root.traverse(o => { if (o instanceof Mesh) o.userData.mat = o.material; });
  return { root, body, legs, arms, head, held, off, walk: 0 };
}
/** Everyone shown in red, or back as they were. */
export function tint(f: Figure, m: Material | null) { f.root.traverse(o => { if (o instanceof Mesh && o.userData.mat) o.material = m ?? o.userData.mat; }); }

// ---- things held: each hangs from the hand ----
export function baton(parent: Object3D) {
  const g = group(parent);
  g.rotation.x = Math.PI / 2;
  block(g, 0.08, 0.16, 0.08, '#3a2a1a', 0, 0, 0);
  block(g, 0.09, 0.62, 0.09, '#222', 0, 0.36, 0);
  return g;
}
export const KEY_COLORS = { red: '#d8403a', blue: '#3f8fe0', gold: '#f2c230' } as const;
/** A key: a ring and a blade with teeth, standing up. */
export function key(parent: Object3D, color: string, size = 1) {
  const g = group(parent);
  g.scale.setScalar(size);
  for (const [x, y] of [[-0.1, 0.1], [0.1, 0.1], [0, 0.2], [0, 0]]) block(g, 0.1, 0.1, 0.05, color, x, y + 0.1, 0);
  block(g, 0.06, 0.4, 0.05, color, 0, -0.15, 0);
  block(g, 0.1, 0.05, 0.05, color, 0.07, -0.3, 0); block(g, 0.08, 0.05, 0.05, color, 0.06, -0.2, 0);
  return g;
}
export function keys(parent: Object3D) {
  const g = group(parent);
  block(g, 0.04, 0.5, 0.04, '#777', 0, -0.25, 0);
  const ring = group(g, 0, -0.68, 0);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; block(ring, 0.08, 0.08, 0.08, '#c9a227', Math.sin(a) * 0.2, Math.cos(a) * 0.2, 0); }
  for (let i = 0; i < 4; i++) { const a = (i / 4 + 0.1) * Math.PI * 2; block(ring, 0.06, 0.3, 0.03, '#d8dce0', Math.sin(a) * 0.3, Math.cos(a) * 0.3 - 0.1, 0.03).rotation.z = -a; }
  return g;
}

// ---- who wears what ----
const SKIN = ['#e8b58f', '#8d5a3b', '#f0c29e', '#6e4630', '#c99470'];
const HAIR = ['#6b4a2f', '#2b2b2b', '#c9772f', '#9a9a9a', '#3d2a1e'];
/** `armor` is the aggressive pieces worn: chestplate, leggings and boots as bits 1, 2 and 4. */
export function inmateLook(n: number, armor = 0): Look {
  const skin = SKIN[n % SKIN.length];
  // The disguise: a flannel shirt, jeans and a cap, over whatever else is worn.
  if (armor & 8) return { skin, hair: HAIR[n % HAIR.length], cap: '#2f7a4a', shirt: '#b23a3a', sleeve: '#8e2f2f', pants: '#3a5a8a', shoes: '#5b3f26', belt: '#3a2a1a' };
  return {
    skin, hair: HAIR[n % HAIR.length], beard: n % 3 === 1 ? HAIR[n % HAIR.length] : undefined, scar: n % 4 === 2,
    shirt: armor & 1 ? IRON : '#f08a24', sleeve: armor & 1 ? IRON_DARK : '#e57f1c', pants: armor & 2 ? IRON_DARK : '#f08a24', shoes: armor & 4 ? IRON : '#1e1e1e',
    patch: armor & 1 ? '#b23a3a' : '#3a2a1a', belt: armor & 2 ? '#b23a3a' : undefined,
  };
}
const IRON = '#c4c9cf', IRON_DARK = '#9aa1a8';
/** Police in town: navy, with a gold badge. */
export function copLook(n: number): Look {
  return { skin: SKIN[n % SKIN.length], mustache: n % 2 ? '#3a2a20' : undefined, cap: '#14213d', shirt: '#1f3a6e', pants: '#14213d', shoes: '#111', badge: '#f2c230', belt: '#111' };
}
/** The people who run the shops. */
export function npcLook(id: string): Look {
  if (id === 'trader') return { skin: '#e8b58f', hair: '#9a9a9a', mustache: '#9a9a9a', shirt: '#4f7a4a', pants: '#5b4636', shoes: '#2a1f1a', apron: '#e8dcc2' };
  if (id === 'clothes') return { skin: '#f0c29e', hair: '#c9772f', shirt: '#6a4a8a', pants: '#2b2b2b', shoes: '#1d1d1d' };
  if (id === 'food') return { skin: '#8d5a3b', hair: '#2b2b2b', shirt: '#fafafa', pants: '#3a3a3a', shoes: '#1d1d1d', apron: '#c8553d' };
  if (id === 'garage') return { skin: '#e8b58f', hair: '#3d2a1e', beard: '#3d2a1e', shirt: '#3a5a8a', pants: '#3a5a8a', shoes: '#2a1f1a', patch: '#f2c230' };
  if (id === 'angry') return { skin: '#e0907a', hair: '#2b2b2b', beard: '#2b2b2b', angry: true, shirt: '#8e2f2f', pants: '#3d2b28', shoes: '#1d1d1d', straps: '#2a1f1a' };
  const card = id === 'kc1' ? '#3fa7e0' : id === 'kc2' ? '#8ed04b' : '#e2402b';
  return { skin: id === 'kc2' ? '#8d5a3b' : '#f0c29e', mustache: '#6b4a2f', cap: '#2f4a6b', shirt: '#56626d', pants: '#47525c', shoes: '#1e1e1e', badge: card, belt: '#1e1e1e' };
}
/** `bare` is the Warden once his helmet has come off. */
export function guardLook(warden: boolean, n: number, bare = false): Look {
  const skin = SKIN[n % SKIN.length];
  if (warden && bare) return { skin: '#f0c29e', hair: '#6b4a2f', beard: '#6b4a2f', shirt: '#2c3e7a', pants: '#24315f', shoes: '#1a1a1a', pads: '#b8bec6', star: true, belt: '#1a1a1a' };
  if (warden) return { skin: '#f0c29e', helmet: '#8a9099', shirt: '#2c3e7a', pants: '#24315f', shoes: '#1a1a1a', pads: '#b8bec6', star: true, belt: '#1a1a1a' };
  return { skin, mustache: n % 2 ? '#7a4a26' : undefined, beard: n % 5 === 3 ? '#2b2b2b' : undefined, cap: '#2f4a6b', shirt: '#56626d', pants: '#47525c', shoes: '#1e1e1e', badge: '#c8ccd2', belt: '#1e1e1e' };
}
export const WARDEN_SIZE = 1.55;

// ---- things lying about ----
/** The Warden's helmet, lying where it fell. */
export function helmet() {
  const g = new Group();
  block(g, 0.52, 0.52, 0.52, '#8a9099', 0, 0.26, 0);
  block(g, 0.46, 0.1, 0.02, '#f2c230', 0, 0.27, 0.265); block(g, 0.1, 0.42, 0.02, '#f2c230', 0, 0.23, 0.265);
  return g;
}
export function item(kind: 'baton' | 'gold') {
  const g = new Group();
  if (kind === 'baton') { const b = baton(g); b.rotation.set(0, 0, Math.PI / 2.4); }
  else key(g, KEY_COLORS.gold, 1.4);
  return g;
}

// ---- tools and things in hand ----
/** Something on a stick, pointing ahead from the hand: a pickaxe, a hoe or the sword. */
function onStick(parent: Object3D, head: (g: Group) => void, stick = '#8a5a35') {
  const g = group(parent);
  g.rotation.x = Math.PI / 2;
  block(g, 0.07, 0.7, 0.07, stick, 0, 0.25, 0);
  head(g);
  return g;
}
export const ITEM_COLORS: Record<string, string> = {
  wheat: '#d9b44a', seeds: '#6aa84f', coal: '#2b2b2b', iron_ore: '#c49a6c', iron: '#dfe3e8', kc1: '#3fa7e0', kc2: '#8ed04b', kc3: '#e2402b', escape: '#f2c230',
  chest: IRON, legs: IRON_DARK, boots: IRON, disguise: '#b23a3a', burger: '#c8853d', car_keys: '#c8ccd2', gas: '#d8403a',
};
/** Whatever is in hand, as seen on someone or in your own. */
export function heldItem(parent: Object3D, id: string) {
  if (id === 'hoe') return onStick(parent, g => { block(g, 0.07, 0.06, 0.3, '#8a9099', 0, 0.58, 0.12); });
  if (id === 'wood_pick' || id === 'stone_pick') return onStick(parent, g => { block(g, 0.5, 0.08, 0.09, id === 'wood_pick' ? '#a87a4a' : '#7d8288', 0, 0.58, 0); for (const x of [-0.28, 0.28]) block(g, 0.08, 0.12, 0.08, id === 'wood_pick' ? '#a87a4a' : '#7d8288', x, 0.53, 0); });
  if (id === 'sword') {
    const g = group(parent);
    g.rotation.x = Math.PI / 2;
    block(g, 0.07, 0.2, 0.07, '#3a2a1a', 0, 0, 0); block(g, 0.3, 0.06, 0.08, '#b23a3a', 0, 0.12, 0);
    block(g, 0.1, 0.85, 0.04, IRON, 0, 0.58, 0); block(g, 0.04, 0.8, 0.045, '#eef1f4', 0.02, 0.55, 0);
    return g;
  }
  const g = group(parent), c = ITEM_COLORS[id] ?? '#888';
  if (id.startsWith('kc')) { block(g, 0.22, 0.03, 0.3, c, 0, -0.05, 0.05); block(g, 0.08, 0.035, 0.08, '#f2c230', 0.05, -0.05, 0.1); }
  else if (id === 'escape' || id === 'car_keys') key(g, c, 0.6).position.set(0, -0.1, 0.05);
  else if (id === 'burger') { block(g, 0.22, 0.06, 0.22, '#d9a050', 0, -0.03, 0.06); block(g, 0.22, 0.05, 0.22, '#5a3a2a', 0, -0.08, 0.06); block(g, 0.22, 0.06, 0.22, '#d9a050', 0, -0.13, 0.06); }
  else if (id === 'gas') { block(g, 0.2, 0.26, 0.12, c, 0, -0.1, 0.06); block(g, 0.05, 0.08, 0.05, '#222', 0.06, 0.06, 0.06); }
  else block(g, 0.2, 0.2, 0.2, c, 0, -0.08, 0.06);
  return g;
}

// ---- the mine and the farm ----
/** An ore block: stone with flecks of coal or iron, which go when it is mined. */
export function oreBlock(iron: boolean) {
  const g = new Group(), flecks = new Group();
  block(g, 1.2, 1.2, 1.2, '#7d8288', 0, 0.6, 0);
  const c = iron ? '#d8a06a' : '#1e1e1e';
  for (const [x, y, z] of [[-0.3, 0.9, 0.61], [0.25, 0.4, 0.61], [0.1, 0.95, 0.61], [-0.2, 0.3, 0.61], [0.61, 0.7, -0.2], [0.61, 0.3, 0.25], [-0.61, 0.8, 0.1], [-0.61, 0.35, -0.25], [0.2, 1.21, 0.1], [-0.25, 1.21, -0.3]])
    block(flecks, Math.abs(x) > 0.6 ? 0.02 : 0.2, y > 1.2 ? 0.02 : 0.18, Math.abs(z) > 0.6 ? 0.02 : 0.2, c, x, y, z, false);
  g.add(flecks);
  return { root: g, flecks };
}
/** A tile of farmland with wheat on it. `grow` takes 0 to 1: green shoots, then tall and gold. */
export function crop() {
  const g = new Group(), stalks = new Group();
  block(g, 1.5, 0.12, 1.5, '#5b3f26', 0, 0.06, 0);
  for (let i = 0; i < 9; i++) { const x = (i % 3 - 1) * 0.45, z = (Math.floor(i / 3) - 1) * 0.45; block(stalks, 0.1, 1, 0.1, '#7fb24d', x, 0.5, z, false); }
  stalks.position.y = 0.12;
  g.add(stalks);
  const grow = (t: number) => {
    stalks.scale.y = 0.1 + t * 0.6;
    const ripe = t >= 1;
    stalks.children.forEach(m => { (m as Mesh).material = mat(ripe ? '#d9b44a' : t > 0.6 ? '#a8b84a' : '#7fb24d'); });
  };
  return { root: g, grow };
}
