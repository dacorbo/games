// Draws the course, the loads and the crew.
import { COLORS } from '../../shared/protocol.ts';
import { hash, pen, shade } from '../../shared/client/draw.ts';
import type { Level } from './level.ts';
import type { LoadId } from './loads.ts';
import * as P from './physics.ts';

export const INK = '#10233f', PAPER = '#f7f0dd', HIVIS = '#ff7a2f';
type Look = { floor: string; alt: string; wall: string; side: string };
const LOOKS: Record<Level['theme'], Look> = {
  house: { floor: '#d9a066', alt: '#cf945a', wall: '#f7f0dd', side: '#c9b794' },
  office: { floor: '#7fa9a3', alt: '#779f9a', wall: '#e8eef0', side: '#a6b6bd' },
  depot: { floor: '#b4b6b0', alt: '#adafa9', wall: '#e9b62f', side: '#a97c14' },
  cold: { floor: '#c3d3dc', alt: '#b8cad5', wall: '#f4fbff', side: '#9db8c8' },
  woods: { floor: '#94b765', alt: '#8bae5d', wall: '#3f7a4a', side: '#28543a' },
};

export function paintCourse(g: CanvasRenderingContext2D, c: P.Course) {
  const { box, disc, line } = pen(g), look = LOOKS[c.level.theme], theme = c.level.theme;
  const wallAt = (x: number, y: number) => c.solid(x, y);
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) {
    if (wallAt(x, y)) continue;
    const t = c.tile(x, y), h = hash(y * 97 + x);
    box(x, y, 1.02, 1.02, (theme === 'house' ? y : x + y) % 2 ? look.floor : look.alt);
    if (theme === 'house') { box(x, y + 0.97, 1.02, 0.03, '#a8703d55'); if (h > 0.6) box(x + 0.5, y, 0.03, 1, '#a8703d55'); }
    else if (theme === 'depot' && h > 0.9) disc(x + 0.4, y + 0.5, 0.16, '#00000012');
    else if (theme === 'woods') for (let i = 0; i < 2; i++) { const px = x + hash(h * 99 + i), py = y + hash(h * 55 + i); line(px, py, px + 0.08, py - 0.17, '#6f954a', 0.05); }
    if (t === '~') {
      box(x, y, 1.02, 1.02, '#a9e2f7');
      if (h > 0.5) line(x + 0.15, y + 0.75, x + 0.15 + h * 0.6, y + 0.75 - h * 0.6, '#fff', 0.06);
    } else if (t === ',') {
      box(x, y, 1.02, 1.02, '#76512f');
      disc(x + 0.2 + h * 0.5, y + 0.3 + h * 0.4, 0.16, '#5f3f22'); disc(x + 0.7 - h * 0.4, y + 0.2 + h * 0.5, 0.1, '#8d6439');
    } else if ('<>^v'.includes(t)) box(x, y, 1.02, 1.02, '#4b5560');
    if (c.tile(x, y) === 'D') {
      box(x, y, 1.02, 1.02, '#ffffff40');
      if ((x + y) % 2) box(x, y, 1, 1, '#ffffff1c');
    }
  }
  // The drop-off's border, in tape.
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) if (c.tile(x, y) === 'D')
    for (const [dx, dy, ax, ay, bx, by] of [[-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1], [0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1]])
      if (c.tile(x + dx, y + dy) !== 'D') for (let i = 0; i < 4; i++) line(x + ax + (bx - ax) * i / 4, y + ay + (by - ay) * i / 4, x + ax + (bx - ax) * (i + 1) / 4, y + ay + (by - ay) * (i + 1) / 4, i % 2 ? INK : HIVIS, 0.16);
  // Shade under walls, then the walls themselves. Solid ground away from any floor stays bare blueprint.
  const edge = (x: number, y: number) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!wallAt(x + i, y + j)) return true; return false; };
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) if (wallAt(x, y) && edge(x, y)) {
    if (!wallAt(x, y + 1)) { box(x, y + 1, 1, 0.22, '#10233f30'); }
    if (!wallAt(x + 1, y)) box(x + 1, y, 0.14, 1, '#10233f22');
  }
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) if (wallAt(x, y) && edge(x, y)) {
    const face = !wallAt(x, y + 1);
    box(x, y, 1.01, 1.01, look.wall);
    if (face) box(x, y + 0.7, 1.01, 0.3, look.side);
    if (theme === 'woods') for (let i = 0; i < 4; i++) { const h = hash(x * 13 + y * 71 + i); disc(x + h, y + hash(h * 77) * 0.7, 0.2, i % 2 ? '#4c8d57' : '#356b41'); }
    g.strokeStyle = INK; g.lineWidth = 0.07; g.lineCap = 'round';
    for (const [dx, dy, ax, ay, bx, by] of [[-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1], [0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1]])
      if (!wallAt(x + dx, y + dy)) line(x + ax, y + ay, x + bx, y + by, INK, 0.07);
  }
  for (const [x, y] of c.posts) {
    disc(x + 0.08, y + 0.12, P.POST, '#10233f40');
    disc(x, y, P.POST, INK); disc(x, y, P.POST - 0.06, theme === 'woods' ? '#8a5a33' : look.wall);
    disc(x, y, P.POST - 0.2, theme === 'woods' ? '#b98552' : look.side);
  }
  for (const p of c.parts) if (p.kind === 'cart') { g.setLineDash([0.3, 0.3]); line(...p.from as [number, number], ...p.to as [number, number], '#10233f55', 0.1); g.setLineDash([]); }
}
/** Belts move, so they are drawn every frame. */
export function paintBelts(g: CanvasRenderingContext2D, c: P.Course, t: number) {
  const f = ((t * P.BELT) % 1 + 1) % 1;
  g.save(); g.strokeStyle = '#ffd24a'; g.lineWidth = 0.09; g.lineCap = 'round';
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) {
    const i = '>v<^'.indexOf(c.tile(x, y));
    if (i < 0) continue;
    g.save(); g.beginPath(); g.rect(x, y, 1, 1); g.clip(); g.translate(x + 0.5, y + 0.5); g.rotate(i * Math.PI / 2); g.globalAlpha = 0.75;
    for (const o of [f - 1, f]) { g.beginPath(); g.moveTo(o - 0.12, -0.2); g.lineTo(o + 0.1, 0); g.lineTo(o - 0.12, 0.2); g.stroke(); }
    g.restore();
  }
  g.restore();
}

export function paintPart(g: CanvasRenderingContext2D, p: P.Course['parts'][number], t: number) {
  const { disc, pill, line } = pen(g), s = P.pose(p, t);
  if (p.kind === 'spinner') {
    line(s.x - s.ex, s.y - s.ey + 0.12, s.x + s.ex, s.y + s.ey + 0.12, '#10233f40', s.r * 2);
    g.lineCap = 'round';
    line(s.x - s.ex, s.y - s.ey, s.x + s.ex, s.y + s.ey, INK, s.r * 2);
    line(s.x - s.ex, s.y - s.ey, s.x + s.ex, s.y + s.ey, '#e84a3c', s.r * 2 - 0.12);
    g.lineCap = 'butt';
    disc(s.x, s.y, 0.28, INK); disc(s.x, s.y, 0.18, PAPER);
    return;
  }
  g.save(); g.translate(s.x, s.y);
  disc(0.07, 0.12, s.r, '#10233f40');
  g.rotate(Math.atan2(p.to[1] - p.from[1], p.to[0] - p.from[0]));
  disc(0, 0, s.r, INK); disc(0, 0, s.r - 0.07, '#f2c230');
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? INK : '#f2c230'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, s.r - 0.08, i * Math.PI / 4, (i + 1) * Math.PI / 4); g.fill(); }
  disc(0, 0, s.r * 0.66, '#f2c230');
  pill(-s.r * 0.3, -s.r * 0.35, s.r * 0.6, s.r * 0.7, 0.1, '#5c6672', INK, 0.05);
  // A blinking light says it won't stop.
  disc(0, 0, 0.1, Math.sin(t * 9) > 0 ? '#ff3b2f' : '#7c1f18');
  g.restore();
}

/** `l.slosh` shifts the water; `hp` is 100 to 0. Drawn in the load's own frame, centered like its physics shape. */
export function paintLoad(g: CanvasRenderingContext2D, c: P.Course, l: P.World['load'], hp: number, now: number, ruined = false) {
  const { disc, pill, line, box, ring } = pen(g), id = c.level.load as LoadId, cos = Math.cos(l.a), sin = Math.sin(l.a);
  const path = (k = 1) => { g.beginPath(); for (const [x, y] of c.shape) g.lineTo(x * k, y * k); g.closePath(); };
  g.save(); g.lineJoin = 'round';
  g.save(); g.translate(l.x + 0.1, l.y + 0.2); g.rotate(l.a); path(1.02); g.fillStyle = '#10233f4d'; g.fill(); g.restore();
  g.translate(l.x, l.y); g.rotate(l.a);
  if (ruined) g.scale(1.03, 0.97);
  const fill = (color: string, edge = INK, w = 0.1) => { g.save(); path(); g.clip(); g.fillStyle = color; g.fill(); g.strokeStyle = edge; g.lineWidth = w * 2; g.stroke(); g.restore(); };
  const [cx, cy] = c.center; // loads.ts's numbers are about here
  if (id === 'piano') {
    fill('#23242c', '#0b0c10');
    g.save(); path(); g.clip(); g.translate(-cx, -cy);
    box(-1.0, -0.9, 0.34, 1.8, PAPER);
    for (let i = 0; i < 14; i++) { box(-1.0, -0.9 + i * 1.8 / 14, 0.34, 0.02, '#777'); if (![2, 6, 9, 13].includes(i)) box(-0.86, -0.82 + i * 1.8 / 14, 0.2, 0.07, '#111'); }
    for (let i = 0; i < 6; i++) line(-0.5, -0.75 + i * 0.2, 1.1 - i * 0.22, -0.75 + i * 0.2, '#c99a3d', 0.03);
    line(-0.55, -0.9, -0.55, 0.85, '#c99a3d', 0.05); line(-0.4, -0.88, 1.0, -0.88, '#ffffff22', 0.05);
    g.restore();
  } else if (id === 'aquarium') {
    fill('#dff6ff');
    g.save(); path(); g.clip();
    const sx = (l.sx * cos + l.sy * sin) * 1.6, sy = (l.sy * cos - l.sx * sin) * 1.6, level = hp / 100;
    pill(-1.3 + sx * 0.45, -0.55 + sy * 0.45, 2.6, 1.1, 0.12, level > 0.1 ? '#3fb4e6' : '#9cdcf2');
    pill(-1.15 + sx, -0.42 + sy, 2.3, 0.84, 0.25, '#63c9f0');
    for (let i = 0; i < 4; i++) disc(-0.9 + i * 0.6, 0.35 - (i % 2) * 0.1, 0.09, '#d9c28a');
    for (let i = 0; i < 3; i++) {
      const a = now * (0.7 + i * 0.2) + i * 2, x = Math.cos(a) * 0.8 + sx * 0.6, y = Math.sin(a * 1.6) * 0.25 + sy * 0.6, f = Math.sin(a) > 0 ? -1 : 1;
      g.fillStyle = ['#ff8a2b', '#ffd23f', '#f2557a'][i]; g.beginPath(); g.ellipse(x, y, 0.17, 0.1, 0, 0, 7); g.fill();
      g.beginPath(); g.moveTo(x - f * 0.13, y); g.lineTo(x - f * 0.3, y - 0.1); g.lineTo(x - f * 0.3, y + 0.1); g.fill();
      disc(x + f * 0.08, y - 0.02, 0.03, INK);
    }
    line(-1.2, -0.5, -0.7, -0.5, '#ffffffcc', 0.06);
    g.restore();
  } else if (id === 'bear') {
    const breath = 1 + Math.sin(now * 1.6) * 0.02, angry = hp < 35;
    fill('#7a4d2b');
    g.save(); g.scale(breath, breath);
    disc(-0.1, 0, 0.72, '#8e5c35');
    for (const [x, y] of [[-0.85, -0.6], [-0.85, 0.6], [0.45, -0.72], [0.45, 0.72]]) { disc(x, y, 0.22, INK); disc(x, y, 0.17, '#6b4224'); }
    disc(0.62, -0.42, 0.18, INK); disc(0.62, 0.42, 0.18, INK); disc(0.62, -0.42, 0.12, '#b98552'); disc(0.62, 0.42, 0.12, '#b98552');
    disc(0.78, 0, 0.48, INK); disc(0.78, 0, 0.42, '#8e5c35'); disc(0.98, 0, 0.23, '#d9ae7c'); disc(1.1, 0, 0.09, INK);
    for (const s of [-1, 1]) if (angry || ruined) { disc(0.76, s * 0.22, 0.09, '#fff'); disc(0.79, s * 0.2, 0.045, ruined ? '#e2402b' : INK); } else line(0.74, s * 0.15, 0.78, s * 0.29, INK, 0.05);
    g.restore();
  } else if (id === 'sofa') {
    fill('#c2405f');
    g.save(); g.translate(-1.4 - cx, -1.4 - cy);
    pill(0.12, 0.12, 2.56, 0.26, 0.1, '#9c2c49'); pill(0.12, 0.12, 0.26, 2.56, 0.1, '#9c2c49');
    for (const [x, y] of [[0.42, 0.42], [1.18, 0.42], [1.94, 0.42], [0.42, 1.16], [0.42, 1.9]]) pill(x, y, x > 1.1 ? 0.7 : 0.48, x > 1.1 ? 0.46 : 0.7, 0.1, '#dc6280', '#9c2c49', 0.04);
    pill(0.45, 0.45, 0.42, 0.42, 0.08, '#f2c230', INK, 0.05);
    g.restore();
  } else if (id === 'cake') {
    fill('#e9ddd0');
    for (const [r, a] of [[0.94, '#fff8ee'], [0.68, '#ffd9e3'], [0.42, '#fff8ee']] as const) { disc(0.02, 0.04, r, '#10233f30'); disc(0, 0, r, a); ring(0, 0, r, '#e7a8ba', 0.05); }
    for (let i = 0; i < 12; i++) disc(Math.cos(i * Math.PI / 6) * 0.8, Math.sin(i * Math.PI / 6) * 0.8, 0.08, i % 2 ? '#f2557a' : '#8ed04b');
    const tilt = (100 - hp) / 100 * 0.2;
    disc(-0.1 + tilt, 0, 0.12, INK); disc(0.12 + tilt, tilt, 0.12, '#fff'); disc(-0.1 + tilt, 0, 0.06, '#d9a066'); disc(0.12 + tilt, tilt, 0.06, '#d9a066');
  } else {
    fill('#c9853e');
    g.save(); path(); g.clip();
    pill(-2.0, -0.24, 4, 0.4, 0.2, '#e0a55c');
    for (let i = 0; i < 8; i++) line(-1.75 + i * 0.5, -0.2, -1.5 + i * 0.5, 0.18, '#f4d39a', 0.12);
    g.restore();
  }
  // Wear: cracks gather, always in the same places.
  g.save(); path(); g.clip();
  for (let i = 0, n = Math.floor((100 - hp) / 11); i < n; i++) {
    let x = (hash(i + 3) - 0.5) * c.radius * 1.7, y = (hash(i + 40) - 0.5) * c.radius * 1.2;
    g.strokeStyle = id === 'piano' ? '#8f93a8' : '#10233fb0'; g.lineWidth = 0.05; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 3; k++) { x += (hash(i * 7 + k) - 0.5) * 0.6; y += (hash(i * 11 + k) - 0.5) * 0.6; g.lineTo(x, y); }
    g.stroke();
  }
  g.restore();
  path(); g.strokeStyle = INK; g.lineWidth = 0.09; g.stroke();
  g.restore();
  if (id === 'bear' && !ruined && hp >= 35) {
    g.fillStyle = PAPER; g.strokeStyle = INK; g.lineWidth = 0.08; g.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const f = (now * 0.4 + i / 3) % 1;
      g.globalAlpha = 1 - f; g.font = `700 ${0.3 + f * 0.35}px "Bagel Fat One"`;
      g.strokeText('Z', l.x + cos * 0.8 + f * 0.8, l.y + sin * 0.8 - 0.3 - f * 1.3); g.fillText('Z', l.x + cos * 0.8 + f * 0.8, l.y + sin * 0.8 - 0.3 - f * 1.3);
    }
    g.globalAlpha = 1;
  }
}

export function paintRope(g: CanvasRenderingContext2D, l: P.World['load'], m: P.Mover) {
  if (!m.hold) return;
  const [x, y] = P.toWorld(l, m.hold), d = Math.hypot(m.x - x, m.y - y), slack = Math.max(0, P.ROPE - d), taut = Math.min(1, m.strain);
  // A slack rope hangs in a lazy curve; a straining one is straight, thin and red.
  const px = d ? -(m.y - y) / d : 0, py = d ? (m.x - x) / d : 0, bend = Math.sqrt(slack * ROPE_BEND);
  const curve = (c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + m.x) / 2 + px * bend, (y + m.y) / 2 + py * bend + slack * 0.2, m.x, m.y); g.stroke(); };
  g.lineCap = 'round';
  curve(INK, 0.17 - taut * 0.04); curve(taut > 0.75 ? '#ff6a4d' : taut > 0.3 ? '#f0b35e' : '#e8d3a2', 0.09 - taut * 0.02);
  g.fillStyle = INK; g.beginPath(); g.arc(x, y, 0.13, 0, 7); g.fill();
  g.fillStyle = '#e8d3a2'; g.beginPath(); g.arc(x, y, 0.07, 0, 7); g.fill();
  g.lineCap = 'butt';
}
const ROPE_BEND = 0.35;

/** `face` is where they look; `phase` swings their feet. */
export function paintMover(g: CanvasRenderingContext2D, l: P.World['load'], m: P.Mover, color: number, face: number, phase: number, now: number, mine: boolean) {
  const { disc, pill, line, ring } = pen(g), c = COLORS[color];
  g.save(); g.globalAlpha = m.away ? 0.35 : 1; g.translate(m.x, m.y);
  disc(0.05, 0.1, 0.36, '#10233f40');
  if (mine) ring(0, 0, 0.52, '#fff', 0.07);
  if (m.flat) g.scale(1.25, 1.25);
  g.rotate(face);
  if (!m.flat) for (const s of [-1, 1]) pill(-0.16 + Math.sin(phase) * s * 0.17, s * 0.17 - 0.1, 0.36, 0.2, 0.1, INK);
  // Arms reach for the rope.
  if (m.hold) {
    const [x, y] = P.toWorld(l, m.hold), a = Math.atan2(y - m.y, x - m.x) - face;
    g.save(); g.rotate(a); for (const s of [-1, 1]) { line(0, s * 0.2, 0.42, s * 0.06, INK, 0.17); line(0, s * 0.2, 0.42, s * 0.06, c, 0.1); } disc(0.43, 0, 0.12, INK); disc(0.43, 0, 0.08, '#f0c9a0'); g.restore();
  } else if (!m.flat) for (const s of [-1, 1]) { disc(0.16 - Math.sin(phase) * s * 0.1, s * 0.34, 0.11, INK); disc(0.16 - Math.sin(phase) * s * 0.1, s * 0.34, 0.07, '#f0c9a0'); }
  pill(-0.24, -0.35, 0.46, 0.7, 0.2, c, INK, 0.07);
  for (const s of [-1, 1]) line(-0.22, s * 0.17, 0.2, s * 0.17, shade(c, -0.35), 0.07);
  disc(0.02, 0, 0.22, INK); disc(0.02, 0, 0.17, m.flat ? '#f0c9a0' : c);
  pill(0.1, -0.13, 0.2, 0.26, 0.08, shade(c, -0.25), INK, 0.05);
  g.restore();
  if (m.stun > 0) for (let i = 0; i < 3; i++) { const a = now * 5 + i * 2.1; disc(m.x + Math.cos(a) * 0.42, m.y - 0.15 + Math.sin(a) * 0.2, 0.08, '#ffe14d'); }
}
