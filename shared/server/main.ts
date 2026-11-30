import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { WebSocketServer, type WebSocket } from 'ws';
import { CODE, MAX_SPECTATORS, TICK, type ServerMsg } from '../protocol.ts';
import { games } from '../../games/server.ts';
import { clock } from './music.ts';
import { Room, type Player, type Spectator } from './room.ts';
import { LIMITS, Window, visitor } from './limits.ts';

const port = Number(process.env.PORT ?? 3000);
const dist = new URL('../../dist/', import.meta.url);
const files: Record<string, [string, string]> = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/main.js': ['main.js', 'text/javascript'], '/main.css': ['main.css', 'text/css'],
  '/saturday-field.js': ['saturday-field.js', 'text/javascript'], // only fetched by people who open it
};
// Cloudflare overrides no-cache on scripts and styles, so their addresses change whenever their contents do.
async function page(html: string) {
  for (const name of ['main.js', 'main.css', 'saturday-field.js']) {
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
/** Would-be spectators of rooms nobody has created yet, by code. Each is called once its room is. */
const waiting = new Map<string, Set<(r: Room) => void>>();
const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I mix-ups
function newCode(): string {
  for (;;) {
    const c = Array.from({ length: 3 }, () => letters[randomInt(letters.length)]).join('');
    if (!rooms.has(c)) return c;
  }
}

/** Closes a room whose game broke, so the others carry on. */
function shut(r: Room, why: unknown) {
  console.error(`Room ${r.code} closed:`, why);
  if (rooms.get(r.code) === r) rooms.delete(r.code);
  creator.delete(r);
  for (const s of r.spectators) s.close();
  for (const p of r.players) {
    const ws = sockets.get(p);
    sockets.delete(p); // first, so closing doesn't call back into the broken room
    ws?.close(1011);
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
  // Sockets that never join a room don't get to hold a slot.
  const joinBy = setTimeout(() => { if (!me && !spectator && !unwait) ws.terminate(); }, 10_000);
  let room: Room | undefined, me: Player | undefined, spectator: Spectator | undefined, unwait: (() => void) | undefined, budget = 200, alive = true;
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
    unwait?.();
    if (spectator) room!.unwatch(spectator);
    if (me && sockets.get(me) === ws) {
      sockets.delete(me);
      try { room!.leave(me); } catch (e) { shut(room!, e); }
    }
  });
  ws.on('message', data => {
    // One visitor's bad message must never take the server down for everyone.
    try { receive(String(data)); } catch (e) { console.error(e); ws.terminate(); }
  });
  const deliver = (s: string) => { if (ws.bufferedAmount < 65536) ws.send(s); else ws.terminate(); };
  const wait = (code: string) => {
    const queue = waiting.get(code) ?? new Set();
    if (queue.size >= MAX_SPECTATORS) return fail('That room has too many spectators.');
    const ready = (r: Room) => { unwait = undefined; watch(r); };
    unwait = () => { queue.delete(ready); if (!queue.size && waiting.get(code) === queue) waiting.delete(code); };
    waiting.set(code, queue.add(ready));
    deliver(JSON.stringify({ t: 'waiting', code } satisfies ServerMsg));
  };
  const watch = (found: Room) => {
    // When the room closes, they wait on the same socket for the next one with its code.
    const close = () => { room = spectator = undefined; if (ws.readyState === ws.OPEN) wait(found.code); };
    const s: Spectator = { send: deliver, close }, no = found.watch(s);
    if (no) return fail(no);
    room = found; spectator = s;
    deliver(JSON.stringify({ t: 'watching', code: found.code } satisfies ServerMsg));
  };
  const receive = (data: string) => {
    if (--budget < 0) { ws.close(4002, 'too many messages'); return; }
    let m: any;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'sync' && Number.isFinite(m.at) && (spectator || (me && sockets.get(me) === ws))) ws.send(JSON.stringify({ t: 'sync', at: m.at, clock: clock() } satisfies ServerMsg));
    else if (spectator || unwait) { if (m.t === 'leave') ws.close(); } // anything else is for players
    else if (m.t === 'watch' && !me) {
      const code = (typeof m.code === 'string' ? m.code : '').toUpperCase();
      if (!CODE.test(code)) return fail('Room codes are 3 letters or numbers.');
      if (badCodes.full(ip)) return fail('Too many tries. Try again in a minute.');
      const found = rooms.get(code);
      if (found) return watch(found);
      badCodes.take(ip); // waiting also tells them nobody is using it
      wait(code);
    } else if (m.t === 'join' && !me) {
      const name = (typeof m.name === 'string' ? m.name : '').replace(/[\p{C}]/gu, '').trim().slice(0, 14);
      if (!name) return fail('Enter a name first.');
      let code = (typeof m.code === 'string' ? m.code : '').toUpperCase(), created = false;
      if (code && !CODE.test(code)) return fail('Room codes are 3 letters or numbers.');
      if (badCodes.full(ip)) return fail('Too many tries. Try again in a minute.');
      // An unused code starts a new room, so refused ones count as guesses at other people's codes.
      if (!rooms.has(code)) {
        const no = (text: string) => { if (code) badCodes.take(ip); fail(text); };
        if (m.back === true) return no('That room has closed.');
        if (rooms.size >= 200) return no('The server is full. Try again soon.');
        if ([...creator.values()].filter(v => v === ip).length >= LIMITS.openRoomsPerIp) return no('Your network has too many open rooms. Close one, or wait a minute.');
        if (!creates.take(ip)) return no('Too many new rooms. Try again in a few minutes.');
        code ||= newCode();
        const made = new Room(code, games);
        rooms.set(code, made); creator.set(made, ip);
        created = true;
      }
      room = rooms.get(code)!;
      const token = typeof m.token === 'string' && m.token ? m.token.slice(0, 64) : randomUUID();
      const r = room.join(name, token, deliver);
      if (typeof r === 'string') return fail(r);
      const old = sockets.get(r);
      me = r; sockets.set(me, ws);
      old?.close(4001, 'opened in another tab');
      ws.send(JSON.stringify({ t: 'joined', id: me.id, code, token, created } satisfies ServerMsg));
      if (created) {
        const queue = waiting.get(code);
        waiting.delete(code);
        for (const ready of queue ?? []) ready(room);
      }
    } else if (me && room && sockets.get(me) === ws) {
      if (m.t === 'start') room.start(me);
      else if (m.t === 'pick') room.pick(me, m.game, m.settings);
      else if (m.t === 'set') room.configure(me, m.key, m.value);
      else if (m.t === 'reset') room.reset(me);
      else if (m.t === 'setup') room.toSetup(me);
      else if (m.t === 'host') room.handOver(me, m.id);
      else if (m.t === 'input') room.input(me, m.data);
      else if (m.t === 'leave') { sockets.delete(me); room.leave(me, true); me = undefined; ws.close(); }
    }
  };
});

let last = performance.now(), owed = 0;
setInterval(() => {
  const now = performance.now();
  owed = Math.min(0.1, owed + (now - last) / 1000);
  last = now;
  for (; owed >= TICK; owed -= TICK)
    for (const r of rooms.values()) {
      try { r.tick(); } catch (e) { shut(r, e); continue; }
      if (r.empty > 60) { rooms.delete(r.code); creator.delete(r); for (const s of r.spectators) s.close(); }
    }
}, 4);

http.listen(port, () => {
  console.log(`Games: http://localhost:${port}`);
  for (const a of Object.values(networkInterfaces()).flat()) if (a?.family === 'IPv4' && !a.internal) console.log(`  on network: http://${a.address}:${port}`);
});
