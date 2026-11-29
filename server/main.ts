import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { WebSocketServer, type WebSocket } from 'ws';
import { TICK, allowed, defaults, type ServerMsg } from '../shared/game.ts';
import { Room, clock, type Player } from './room.ts';
import { LIMITS, Window, visitor } from './limits.ts';

const port = Number(process.env.PORT ?? 3000);
const dist = new URL('../dist/', import.meta.url);
const files: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/main.js': ['main.js', 'text/javascript'], '/main.css': ['main.css', 'text/css'],
};
// Cloudflare overrides no-cache on scripts and styles, so their addresses change whenever their contents do.
async function page(html: string) {
  for (const name of ['main.js', 'main.css']) {
    const v = createHash('sha256').update(await readFile(new URL(name, dist))).digest('hex').slice(0, 12);
    html = html.replace(`"${name}"`, `"${name}?v=${v}"`);
  }
  return html;
}
const http = createServer(async (req, res) => {
  const f = files[(req.url ?? '/').split('?')[0]];
  if (!f) { res.writeHead(404).end('Not found'); return; }
  try { const raw = await readFile(new URL(f[0], dist)), body = f[0] === 'index.html' ? await page(String(raw)) : raw; res.writeHead(200, { 'content-type': f[1], 'cache-control': 'no-cache' }).end(body); }
  catch { res.writeHead(500).end('Run npm run build first'); }
});

const rooms = new Map<string, Room>();
const creator = new Map<Room, string>();
const online = new Map<string, number>();
const connects = new Window(LIMITS.connectsPerMin, 60_000);
const creates = new Window(LIMITS.createsPer10Min, 600_000);
const badCodes = new Window(LIMITS.badCodesPerMin, 60_000);
setInterval(() => { connects.sweep(); creates.sweep(); badCodes.sweep(); }, 60_000);
const sockets = new Map<Player, WebSocket>();
const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I mix-ups
function newCode(): string {
  for (;;) {
    const c = Array.from({ length: 3 }, () => letters[randomInt(letters.length)]).join('');
    if (!rooms.has(c)) return c;
  }
}

const wss = new WebSocketServer({ server: http, maxPayload: 1024 });
wss.on('connection', (ws, req) => {
  const ip = visitor(req), open = online.get(ip) ?? 0;
  const refuse = (text: string) => {
    ws.on('error', () => ws.terminate());
    ws.send(JSON.stringify({ t: 'error', text })); ws.close(1013);
    setTimeout(() => ws.terminate(), 2000);
  };
  if (wss.clients.size > LIMITS.connections) return refuse('The server is full. Try again soon.');
  if (open >= LIMITS.perIp || !connects.take(ip)) return refuse('Too many connections from your network. Try again in a minute.');
  online.set(ip, open + 1);
  // Sockets that never join a game don't get to hold a slot.
  const joinBy = setTimeout(() => { if (!me) ws.terminate(); }, 10_000);
  let room: Room | undefined, me: Player | undefined, budget = 200, alive = true;
  const refill = setInterval(() => (budget = 200), 1000);
  const beat = setInterval(() => { if (!alive) ws.terminate(); alive = false; ws.ping(); }, 10000);
  const fail = (text: string) => ws.send(JSON.stringify({ t: 'error', text }));
  ws.on('pong', () => (alive = true));
  ws.on('error', () => ws.terminate());
  ws.on('close', () => {
    clearTimeout(joinBy);
    const left = online.get(ip)! - 1;
    if (left) online.set(ip, left); else online.delete(ip);
    clearInterval(refill); clearInterval(beat);
    if (me && sockets.get(me) === ws) { sockets.delete(me); room!.leave(me); }
  });
  ws.on('message', data => {
    if (--budget < 0) { ws.close(4002, 'too many messages'); return; }
    let m: any;
    try { m = JSON.parse(String(data)); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join' && !me) {
      const name = String(m.name ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 14);
      if (!name) return fail('Enter a name first.');
      let code = String(m.code ?? '').toUpperCase();
      if (!code) {
        if (rooms.size >= 200) return fail('The server is full. Try again soon.');
        if ([...creator.values()].filter(v => v === ip).length >= LIMITS.openGamesPerIp) return fail('Your network has too many open games. Close one, or wait a minute.');
        if (!creates.take(ip)) return fail('Too many new games. Try again in a few minutes.');
        code = newCode();
        const made = new Room(code);
        rooms.set(code, made); creator.set(made, ip);
      }
      if (badCodes.full(ip)) return fail('Too many wrong codes. Try again in a minute.');
      room = rooms.get(code);
      if (!room) badCodes.take(ip);
      if (!room) return fail(`No game called ${code.slice(0, 3)}. Check the code.`);
      const token = typeof m.token === 'string' && m.token ? m.token.slice(0, 64) : randomUUID();
      const r = room.join(name, token, s => { if (ws.bufferedAmount < 65536) ws.send(s); else ws.terminate(); });
      if (typeof r === 'string') return fail(r);
      const old = sockets.get(r);
      me = r; sockets.set(me, ws);
      old?.close(4001, 'opened in another tab');
      ws.send(JSON.stringify({ t: 'joined', id: me.id, code, token }));
    } else if (me && room && sockets.get(me) === ws) {
      if (m.t === 'sync' && Number.isFinite(m.at)) ws.send(JSON.stringify({ t: 'sync', at: m.at, clock: clock() } satisfies ServerMsg));
      else if (m.t === 'start') room.start(me);
      else if (m.t === 'set') { if (allowed(m.key, m.value)) room.configure(me, { [m.key]: m.value }); }
      else if (m.t === 'reset') room.configure(me, defaults());
      else if (m.t === 'lobby') room.toLobby(me);
      else if (m.t === 'leave') { sockets.delete(me); room.leave(me, true); me = undefined; ws.close(); }
      else if (m.t === 'input' && Number.isSafeInteger(m.seq)) {
        const axis = (v: unknown) => (v === 1 || v === -1 ? v : 0);
        room.input(me, { seq: m.seq, dx: axis(m.dx), dy: axis(m.dy), a: m.a === true });
      }
    }
  });
});

let last = performance.now(), owed = 0;
setInterval(() => {
  const now = performance.now();
  owed = Math.min(0.1, owed + (now - last) / 1000);
  last = now;
  for (; owed >= TICK; owed -= TICK)
    for (const r of rooms.values()) { r.tick(); if (r.empty > 60) { rooms.delete(r.code); creator.delete(r); } }
}, 4);

http.listen(port, () => {
  console.log(`Boom Party: http://localhost:${port}`);
  for (const a of Object.values(networkInterfaces()).flat()) if (a?.family === 'IPv4' && !a.internal) console.log(`  on network: http://${a.address}:${port}`);
});
