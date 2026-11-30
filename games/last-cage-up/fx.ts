// Dust, chips, coins and floating words. The bits come from a fixed ring, so nothing is made while playing.
import { INK, oreSprite } from './folk.ts';
import type { Eye } from './scene.ts';

const MAX = 420, CHIP = 0, DUST = 1, COIN = 2, SPARK = 3;
export const FONT = '"Bagel Fat One", "Bricolage Grotesque", sans-serif';
/** Outlined writing, in pixels. */
export function words(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, color: string) {
  g.font = `${Math.round(px)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = INK; g.lineWidth = px * 0.26; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
}
type Bit = { on: boolean; k: number; x: number; y: number; vx: number; vy: number; t: number; life: number; r: number; c: string; a: number };
export class Fx {
  private bits: Bit[] = Array.from({ length: MAX }, () => ({ on: false, k: 0, x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 1, r: 0.1, c: '#fff', a: 0 }));
  private next = 0;
  private says: { x: number; y: number; s: string; c: string; at: number; big: number; kind: number; secs: number }[] = [];
  private rings: { x: number; y: number; c: string; at: number }[] = [];
  booms: { x: number; y: number; at: number }[] = [];
  private still: boolean;
  constructor(still: boolean) { this.still = still; }
  private put(k: number, x: number, y: number, vx: number, vy: number, life: number, r: number, c: string) { const b = this.bits[this.next = (this.next + 1) % MAX]; b.on = true; b.k = k; b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.t = 0; b.life = life; b.r = r; b.c = c; b.a = Math.random() * 7; }
  chips(x: number, y: number, n: number, c: readonly string[], v: number) { if (this.still) n = Math.ceil(n / 4); for (let i = 0; i < n; i++) { const a = Math.random() * 7, s = v * (0.3 + Math.random() * 0.7); this.put(CHIP, x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, Math.cos(a) * s, Math.sin(a) * s - v * 0.4, 0.4 + Math.random() * 0.45, 0.06 + Math.random() * 0.12, c[i % c.length]); } }
  dust(x: number, y: number, n: number, c: string, v: number) { if (this.still) return; for (let i = 0; i < n; i++) this.put(DUST, x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 2 * v, (Math.random() - 0.7) * v * 0.6, 0.5 + Math.random() * 0.5, 0.14 + Math.random() * 0.22, c); }
  coins(x: number, y: number, n: number) { for (let i = 0; i < n; i++) this.put(COIN, x, y, (Math.random() - 0.5) * 7, -6 - Math.random() * 7, 0.9 + Math.random() * 0.4, 0.34, ''); }
  spark(x: number, y: number) { this.put(SPARK, x, y, (Math.random() - 0.5) * 4, -2 - Math.random() * 3, 0.3, 0.06, Math.random() < 0.5 ? '#ffe27a' : '#ff9a3c'); }
  ring(x: number, y: number, c: string, at: number) { this.rings.push({ x, y, c, at }); }
  boom(x: number, y: number, at: number) {
    this.booms.push({ x, y, at });
    if (this.still) return;
    for (let i = 0; i < 40; i++) { const a = Math.random() * 7, s = 4 + Math.random() * 13; this.put(i % 3 ? CHIP : SPARK, x, y, Math.cos(a) * s, Math.sin(a) * s - 4, 0.6 + Math.random() * 0.6, 0.1 + Math.random() * 0.2, ['#5b3820', '#c07c3c', '#ffb03c', '#2b1c22'][i % 4]); }
    for (let i = 0; i < 26; i++) { const a = Math.random() * 7, s = Math.random() * 5; this.put(DUST, x + Math.cos(a), y + Math.sin(a), Math.cos(a) * s, Math.sin(a) * s - 1, 0.9 + Math.random() * 0.9, 0.5 + Math.random() * 0.5, i % 2 ? '#6b5560' : '#b08a68'); }
  }
  /** Words that float up from somewhere, with a bit of ore beside them if it is about one. */
  say(x: number, y: number, s: string, c: string, at: number, big = 1, kind = 0, secs = 1.15) {
    // Several at once stack up rather than pile up.
    for (const q of this.says) if (at - q.at < 0.5 && Math.abs(q.x - x) < 2.5 && Math.abs(q.y - y) < 0.7) y -= 0.7;
    this.says.push({ x, y, s, c, at, big, kind, secs }); if (this.says.length > 16) this.says.shift();
  }
  draw(g: CanvasRenderingContext2D, e: Eye, dt: number, now: number) {
    const { k } = e, X = (x: number) => (x - e.x) * k + e.w / 2, Y = (y: number) => (y - e.y) * k + e.h / 2;
    for (const b of this.bits) {
      if (!b.on) continue;
      b.t += dt; if (b.t > b.life) { b.on = false; continue; }
      const u = b.t / b.life;
      if (b.k === DUST) { b.vx *= 1 - dt * 3; b.vy *= 1 - dt * 3; } else b.vy += (b.k === SPARK ? 12 : 26) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      const x = X(b.x), y = Y(b.y), r = b.r * k;
      if (x < -30 || y < -30 || x > e.w + 30 || y > e.h + 30) continue;
      if (b.k === COIN) { g.globalAlpha = 1 - u * u; g.drawImage(oreSprite(3), x - r, y - r, r * 2, r * 2); }
      else if (b.k === DUST) { g.globalAlpha = 0.2 * (1 - u); g.fillStyle = b.c; g.beginPath(); g.arc(x, y, r * (1 + u * 1.6), 0, 7); g.fill(); }
      else { g.globalAlpha = Math.min(1, 2 - u * 2); g.fillStyle = b.c; const a = b.a + b.t * 9, c = Math.cos(a) * r, s = Math.sin(a) * r; g.beginPath(); g.moveTo(x + c, y + s); g.lineTo(x - s, y + c); g.lineTo(x - c * 0.8, y - s); g.lineTo(x + s, y - c * 0.7); g.fill(); }
    }
    g.globalAlpha = 1;
    if (this.rings.length) this.rings = this.rings.filter(q => now - q.at < 0.35);
    for (const q of this.rings) { const u = (now - q.at) / 0.35; g.globalAlpha = 1 - u; g.strokeStyle = q.c; g.lineWidth = k * 0.3 * (1 - u); g.beginPath(); g.arc(X(q.x), Y(q.y), k * (0.4 + u * 1.8), 0, 7); g.stroke(); }
    if (this.booms.length) this.booms = this.booms.filter(q => now - q.at < 0.7);
    for (const q of this.booms) { const u = (now - q.at) / 0.7; for (const [c, r, f] of [['#ff7a2c', 4.2, 1.2], ['#ffcf3a', 3.2, 1.8], ['#fff6d8', 2.2, 2.6]] as const) { if (u * f > 1) continue; g.globalAlpha = 1 - u * f; g.fillStyle = c; g.beginPath(); for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, rr = r * (0.4 + Math.sqrt(u) * 0.8) * (i % 2 ? 0.72 : 1) * k; g.lineTo(X(q.x) + Math.cos(a) * rr, Y(q.y) + Math.sin(a) * rr); } g.fill(); } }
    g.globalAlpha = 1;
  }
  words(g: CanvasRenderingContext2D, e: Eye, now: number, dpr: number) {
    if (this.says.length) this.says = this.says.filter(q => now - q.at < q.secs);
    for (const q of this.says) {
      const u = (now - q.at) / q.secs, pop = this.still ? 1 : u < 0.12 ? 0.6 + u / 0.12 * 0.55 : 1.15 - Math.min(0.15, (u - 0.12) * 1.2), px = Math.max(15 * dpr, e.k * 0.5) * q.big * pop, x = (q.x - e.x) * e.k + e.w / 2, y = (q.y - (this.still ? 0.4 : u * 1.7) - e.y) * e.k + e.h / 2;
      g.globalAlpha = Math.min(1, (1 - u) * 2.5); words(g, q.s, x, y, px, q.c);
      if (q.kind) { const w = g.measureText(q.s).width / 2 + px * 0.6; g.drawImage(oreSprite(q.kind), x - w - px * 0.5, y - px * 0.55, px, px); }
    }
    g.globalAlpha = 1;
  }
}
