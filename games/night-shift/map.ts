// A museum's floor plan, and everything that depends only on it: walking, light, and paths.
export type Vec = { x: number; y: number };
export type Gallery = [name: string, x: number, y: number, w: number, h: number];
export type Plan = { name: string; tiles: string; galleries: Gallery[] };
export type Museum = ReturnType<typeof defineMap>;

export const RADIUS = 0.3;

export function defineMap({ name, tiles, galleries }: Plan) {
  const rows = tiles.trim().split('\n'), H = rows.length, W = rows[0].length, plan = rows.join('');
  const center = (c: number): Vec => ({ x: (c % W) + 0.5, y: Math.floor(c / W) + 0.5 });
  const cellOf = (p: Vec) => Math.floor(p.y) * W + Math.floor(p.x);
  const all = (ch: string) => [...plan].flatMap((t, c) => (t === ch ? [c] : []));
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? '#' : plan[y * W + x]);
  const wall = (x: number, y: number) => at(x, y) === '#';
  const solid = (x: number, y: number) => '#PCJ'.includes(at(x, y));
  const spots = (ch: string) => all(ch).map(center);
  const jail = spots('J');

  /** Walks one step of `dist`, sliding along anything solid. */
  function walk(b: Vec, dx: number, dy: number, dist: number) {
    if (!dx && !dy) return;
    const n = Math.hypot(dx, dy);
    b.x += (dx / n) * dist; b.y += (dy / n) * dist;
    for (let pass = 0; pass < 2; pass++)
      for (let y = Math.floor(b.y) - 1; y <= Math.floor(b.y) + 1; y++) for (let x = Math.floor(b.x) - 1; x <= Math.floor(b.x) + 1; x++) {
        if (!solid(x, y)) continue;
        const px = Math.max(x, Math.min(x + 1, b.x)), py = Math.max(y, Math.min(y + 1, b.y)), d = Math.hypot(b.x - px, b.y - py);
        if (d >= RADIUS || d === 0) continue;
        b.x = px + ((b.x - px) / d) * RADIUS; b.y = py + ((b.y - py) / d) * RADIUS;
      }
  }

  /** How far light from `from` gets in this direction before a wall stops it, up to `max`. */
  function ray(from: Vec, angle: number, max: number): number {
    const dx = Math.cos(angle), dy = Math.sin(angle), sx = Math.sign(dx), sy = Math.sign(dy);
    let x = Math.floor(from.x), y = Math.floor(from.y);
    const ex = dx ? Math.abs(1 / dx) : Infinity, ey = dy ? Math.abs(1 / dy) : Infinity;
    let tx = dx ? (dx > 0 ? x + 1 - from.x : from.x - x) * ex : Infinity, ty = dy ? (dy > 0 ? y + 1 - from.y : from.y - y) * ey : Infinity;
    for (;;) {
      const t = Math.min(tx, ty);
      if (t >= max) return max;
      if (tx <= ty) { x += sx; tx += ex; } else { y += sy; ty += ey; }
      if (wall(x, y)) return t;
    }
  }
  const clear = (a: Vec, b: Vec) => { const d = Math.hypot(b.x - a.x, b.y - a.y); return d < 1e-9 || ray(a, Math.atan2(b.y - a.y, b.x - a.x), d) >= d; };

  const paths = new Map<number, readonly number[]>();
  /** Walking distance from everywhere to a spot, by cell. */
  function distances(to: Vec): readonly number[] {
    const known = paths.get(cellOf(to));
    if (known) return known;
    const out: number[] = Array(W * H).fill(Infinity), queue = [cellOf(to)];
    out[queue[0]] = 0;
    paths.set(queue[0], out);
    for (const c of queue) {
      const x = c % W, y = Math.floor(c / W);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]])
        if (!solid(nx, ny) && out[ny * W + nx] === Infinity) { out[ny * W + nx] = out[c] + 1; queue.push(ny * W + nx); }
    }
    return out;
  }

  return {
    name, galleries, W, H, plan, at, wall, solid, center, cellOf, walk, ray, clear, distances,
    plinths: spots('P'), cases: spots('C'), exits: spots('X'), jail,
    door: spots('D')[0], post: spots('G')[0],
    cell: { x: jail.reduce((a, p) => a + p.x, 0) / jail.length, y: jail.reduce((a, p) => a + p.y, 0) / jail.length },
    galleryAt: (p: Vec) => galleries.findIndex(([, x, y, w, h]) => p.x >= x && p.y >= y && p.x < x + w && p.y < y + h),
  };
}
