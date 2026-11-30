import type { IncomingMessage } from 'node:http';

export const LIMITS = {
  connections: 500, perIp: 24, // a full household or classroom behind one address, with spare tabs
  connectsPerMin: 60, createsPer10Min: 10, openRoomsPerIp: 5, badCodesPerMin: 15,
};

/** At most `max` uses per key in any `windowMs`. */
export class Window {
  private uses = new Map<string, number[]>();
  private max: number; private windowMs: number; private now: () => number;
  constructor(max: number, windowMs: number, now: () => number = Date.now) { this.max = max; this.windowMs = windowMs; this.now = now; }
  private recent(key: string) { return (this.uses.get(key) ?? []).filter(t => t > this.now() - this.windowMs); }
  full(key: string) { return this.recent(key).length >= this.max; }
  take(key: string): boolean {
    const r = this.recent(key);
    if (r.length >= this.max) return false;
    this.uses.set(key, [...r, this.now()]);
    return true;
  }
  sweep() { for (const k of this.uses.keys()) if (!this.recent(k).length) this.uses.delete(k); }
}

/**
 * The visitor's address. Headers count when TRUST_PROXY=1, or when it is unset and
 * compose publishes the port on loopback only, where just a local proxy can reach it. The tunnel's header is believed
 * only for the tunnel's hostname, which Caddy doesn't route, so LAN visitors can't forge it.
 */
export function visitor(req: Pick<IncomingMessage, 'headers' | 'socket'>, env: Record<string, string | undefined> = process.env): string {
  const h = req.headers;
  let ip = req.socket.remoteAddress ?? 'unknown';
  if (env.TRUST_PROXY ? env.TRUST_PROXY === '1' : /^(127\.\d+\.\d+\.\d+|\[?::1\]?|localhost)$/.test(env.HOST_BIND ?? '')) {
    const tunnel = env.TUNNEL_HOST && (h.host ?? '').toLowerCase() === env.TUNNEL_HOST;
    const v = tunnel ? h['cf-connecting-ip'] : h['x-forwarded-for'];
    const last = String(v ?? '').split(',').at(-1)!.trim();
    if (last) ip = last;
  }
  ip = ip.replace(/^::ffff:/i, '');
  if (!ip.includes(':')) return ip;
  // One home usually owns a whole IPv6 /64, so count it as one visitor.
  const [a, b] = ip.toLowerCase().split('%')[0].split('::');
  const left = a ? a.split(':') : [], right = b ? b.split(':') : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map(p => p.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
