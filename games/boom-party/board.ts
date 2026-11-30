// Draws tanks, bombs and walls. Everything is one square to a unit.
import * as G from './rules.ts';
import { COLORS } from '../../shared/protocol.ts';
import { pen, shade } from '../../shared/client/draw.ts';

export const INK = '#1d1712', KRAFT = '#f0d3a3';
type Ctx = CanvasRenderingContext2D;
/** A tank or ghost at 0,0. */
export function paintTank(g: Ctx, p: Pick<G.PlayerView, 'id' | 'color' | 'life' | 'reload'>, angle: number, aim: number, now: number, turrets: boolean, mine: boolean) {
  const { disc, ring, pill } = pen(g), ghost = p.life === 'ghost', c = COLORS[p.color];
  if (ghost) {
    // An upright ghost: its eyes and a small arrow show where it aims.
    const w = 0.31, h = 0.34;
    g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(-w, h); g.lineTo(-w, -h + w); g.arc(0, -h + w, w, Math.PI, 0); g.lineTo(w, h);
    for (let i = 0; i < 3; i++) { const x0 = w - i * 2 * w / 3, x1 = x0 - 2 * w / 3; g.quadraticCurveTo((x0 + x1) / 2, h - 0.14 - 0.04 * Math.sin(now * 5 + p.id + i * 2), x1, h); }
    g.closePath(); g.lineJoin = 'round';
    g.fillStyle = shade(c, 0.35); g.fill(); g.strokeStyle = shade(c, -0.3); g.lineWidth = 0.045; g.stroke();
    pill(-0.2, -0.27, 0.16, 0.06, 0.03, '#fff9');
    for (const ex of [-0.11, 0.11]) { disc(ex, -0.07, 0.085, '#fff'); disc(ex + Math.cos(angle) * 0.035, -0.07 + Math.sin(angle) * 0.035, 0.045, INK); }
    g.fillStyle = INK; g.beginPath(); g.ellipse(0, 0.1, 0.05, 0.07, 0, 0, 7); g.fill();
    g.save(); g.rotate(angle);
    g.beginPath(); g.moveTo(0.43, -0.07); g.lineTo(0.53, 0); g.lineTo(0.43, 0.07); g.closePath();
    g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.02; g.stroke();
    g.restore();
  } else {
    // A round toy tank facing +x. With turrets on, its gun turns on its own.
    const dark = shade(c, -0.45);
    g.save(); g.rotate(angle);
    g.fillStyle = '#0004'; g.beginPath(); g.ellipse(0, 0.05, 0.42, 0.4, 0, 0, 7); g.fill();
    for (const s of [-0.43, 0.23]) pill(-0.36, s, 0.72, 0.2, 0.1, '#2b2622', INK, 0.04);
    pill(-0.33, -0.3, 0.66, 0.6, 0.17, c, dark);
    pill(-0.22, -0.23, 0.3, 0.08, 0.04, '#fff7');
    for (const ey of [-0.12, 0.12]) { disc(0.19, ey, 0.085, '#fff'); disc(0.215, ey, 0.04, INK); }
    if (!turrets) { disc(-0.1, 0, 0.14, shade(c, 0.3)); ring(-0.1, 0, 0.14, dark, 0.04); }
    g.restore();
    if (turrets) {
      g.save(); g.rotate(aim);
      const kick = Math.max(0, p.reload - G.SHOT_RELOAD + 0.15); // the barrel jerks back after a shot
      pill(0.05 - kick, -0.075, 0.45, 0.15, 0.04, '#c6ced2', INK, 0.04);
      disc(0, 0, 0.17, shade(c, 0.3)); ring(0, 0, 0.17, dark, 0.04);
      if (mine && p.reload > 0) ring(0, 0, 0.1, dark, 0.045, 0, Math.PI * 2 * (1 - p.reload / G.SHOT_RELOAD));
      else disc(0, 0, 0.06, dark);
      g.restore();
    }
  }
}
/** `fuse` seconds left of `full`. */
export function paintBomb(g: Ctx, x: number, y: number, fuse: number, full: number, ghost: boolean, color: number, scale = 1) {
  const { box, disc, ring, pixels } = pen(g);
  const hot = Math.sin((fuse * fuse * -6 + fuse * 2) * 4) > 0.2 || fuse < 0.2;
  const left = fuse / full, c = COLORS[color];
  g.save(); g.translate(x, y); g.scale(scale, scale);
  if (ghost) {
    // A skull ball; the dashed ring is the fuse left.
    disc(0, 0, 0.27, hot ? KRAFT : c); ring(0, 0, 0.27, INK, 0.05);
    disc(-0.1, -0.04, 0.065, INK); disc(0.1, -0.04, 0.065, INK);
    for (const t of [-0.08, 0, 0.08]) box(t - 0.012, 0.1, 0.024, 0.1, INK);
    g.setLineDash([0.08, 0.06]); ring(0, 0, 0.38, KRAFT, 0.045, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
  } else {
    // A pixel bomb; the bar underneath is the fuse left.
    pixels(['........y...', '.......f....', '......f.....', '....kkkk....', '...kkkkkk...', '..kkwkkkkk..', '..kwkkkkkk..', '..kkkkkkkk..', '..kkkkkkkk..', '...kkkkkk...', '....kkkk....', '............'],
      { k: hot ? KRAFT : c, w: hot ? '#fff' : shade(c, 0.5), f: '#c9a36a', y: Math.floor(fuse * 10) % 2 ? '#f2c230' : '#fff' }, 0.84);
    for (let i = 0; i < 8; i++) box(-0.28 + i * 0.07, 0.37, 0.06, 0.06, i < left * 8 ? '#f2c230' : '#3a3a3a');
  }
  g.restore();
}
/** A wooden crate, a little smaller than its square so neighbors don't quite touch. */
export function paintCrate(g: Ctx, x: number, y: number) {
  const { box, disc, line } = pen(g);
  g.save(); g.translate(x + 0.5, y + 0.5);
  const wood = g.createLinearGradient(0, -0.46, 0, 0.46); wood.addColorStop(0, '#b98a4e'); wood.addColorStop(1, '#8a5f2e');
  g.beginPath(); g.roundRect(-0.46, -0.46, 0.92, 0.92, 0.03); g.fillStyle = wood; g.fill();
  for (let i = 1; i < 4; i++) box(-0.468 + i * 0.23, -0.46, 0.016, 0.92, '#0004');
  line(-0.36, -0.36, 0.36, 0.36, '#7a5326', 0.1); line(0.36, -0.36, -0.36, 0.36, '#7a5326', 0.1); line(-0.36, -0.39, 0.39, 0.36, '#d7ab6c55', 0.015);
  g.strokeStyle = '#6e4a22'; g.lineWidth = 0.1; g.strokeRect(-0.41, -0.41, 0.82, 0.82);
  g.strokeStyle = '#d7ab6c66'; g.lineWidth = 0.015; g.strokeRect(-0.455, -0.455, 0.91, 0.91);
  for (const a of [-0.41, 0.41]) for (const b of [-0.41, 0.41]) disc(a, b, 0.025, '#2a1c0c');
  box(-0.46, 0.38, 0.92, 0.08, '#0003');
  g.restore();
}
export function paintSteel(g: Ctx, x: number, y: number) {
  const { box } = pen(g);
  box(x, y, 1, 1, '#737d83');
  box(x, y, 1, 0.125, '#c6ced2'); box(x, y, 0.125, 1, '#c6ced2');
  box(x + 0.875, y, 0.125, 1, '#2b3034'); box(x, y + 0.875, 1, 0.125, '#2b3034');
  for (const a of [0.125, 0.75]) for (const b of [0.125, 0.75]) box(x + a, y + b, 0.125, 0.125, '#3d454a');
}
