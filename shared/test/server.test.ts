import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { buildOf } from '../server/web.ts';

/** The real server, with rooms that can be made to break: BAD on every tick, BYE when someone leaves. */
async function serve() {
  const s = createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const { port } = s.address() as AddressInfo;
  s.close(); await once(s, 'close');
  const room = new URL('../server/room.ts', import.meta.url).href;
  const rig = `import { Room } from ${JSON.stringify(room)};
    for (const [on, code] of [['tick', 'BAD'], ['leave', 'BYE']]) {
      const real = Room.prototype[on];
      Room.prototype[on] = function (...a) { if (this.code === code) throw new Error('rigged'); return real.apply(this, a); };
    }`;
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(rig), new URL('../server/main.ts', import.meta.url).pathname],
    { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'ignore'] });
  await Promise.race([once(child.stdout!, 'data'), once(child, 'exit').then(() => { throw new Error('server did not start'); })]);
  child.stdout!.resume();
  return { child, port };
}
/** Sends one message and returns the first thing that comes back and how to watch the socket. */
async function say(port: number, msg: object) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const closed = once(ws, 'close').then(([code]) => code as number);
  const reply = new Promise<any>(done => { ws.once('message', d => done(JSON.parse(String(d)))); closed.then(code => done({ t: 'closed', code })); });
  await once(ws, 'open');
  ws.send(JSON.stringify(msg));
  return { ws, closed, reply: await reply };
}
const join = (name: unknown, code: unknown) => ({ t: 'join', name, code, token: '' });

test('bad messages and broken rooms never take the server down', { timeout: 20_000 }, async () => {
  const { child, port } = await serve();
  const opened: WebSocket[] = [];
  const go = async (m: object) => { const r = await say(port, m); opened.push(r.ws); return r; };
  try {
    const safe = await go(join('Safe', 'AAA'));
    const build = buildOf(); // whatever is in dist, if anything
    assert.equal(safe.reply.t, 'joined'); assert.equal(safe.reply.build, build);
    const hostile = { toString: 1, valueOf: 1 };
    assert.equal((await go(join(hostile, 'AAA'))).reply.text, 'Enter a name first.');
    assert.equal((await go(join('Eve', hostile))).reply.t, 'joined');

    const bad = await go(join('Bad', 'BAD'));
    assert.equal(await bad.closed, 1011);
    assert.equal((await go({ ...join('Bad', 'BAD'), back: true })).reply.text, 'That room has closed.');

    const bye = await go(join('Bye', 'BYE'));
    assert.equal(bye.reply.t, 'joined');
    bye.ws.close(); await bye.closed;
    assert.equal((await go({ ...join('Bye', 'BYE'), back: true })).reply.text, 'That room has closed.');

    assert.equal(safe.ws.readyState, WebSocket.OPEN);
    assert.equal(child.exitCode, null);
    assert.equal((await go(join('Friend', 'AAA'))).reply.created, false);

    const watch = (code: unknown) => go({ t: 'watch', code });
    assert.equal((await watch(hostile)).reply.text, 'Room codes are 3 letters or numbers.');
    assert.equal((await watch('??')).reply.text, 'Room codes are 3 letters or numbers.');
    const gone = await watch('new'), early = await watch('new');
    assert.deepEqual(gone.reply, { t: 'waiting', code: 'NEW', build });
    assert.deepEqual(early.reply, { t: 'waiting', code: 'NEW', build });
    for (const m of [join('Sneak', 'NEW'), { t: 'watch', code: 'AAA' }]) early.ws.send(JSON.stringify(m)); // ignored while waiting
    gone.ws.send(JSON.stringify({ t: 'leave' })); await gone.closed;
    const heard = new Promise<any[]>(done => { const all: any[] = []; early.ws.on('message', d => { all.push(JSON.parse(String(d))); if (all.length === 2) done(all); }); });
    assert.equal((await go(join('Maker', 'new'))).reply.created, true);
    const [first, second] = await heard;
    assert.deepEqual(first, { t: 'watching', code: 'NEW', build });
    assert.deepEqual([second.t, second.room.spectators, second.room.players.length], ['room', 1, 1]);
    // Spectators of a room that closes wait for the next one, without reconnecting.
    const again = await go(join('Bye', 'BYE')), fan = await watch('BYE');
    assert.equal(fan.reply.t, 'watching');
    const told = (t: string) => new Promise<void>(done => fan.ws.on('message', d => { if (JSON.parse(String(d)).t === t) done(); }));
    const closedOn = told('waiting');
    again.ws.close(); await closedOn;
    const reopened = told('watching');
    assert.equal((await go(join('Bye', 'BYE'))).reply.created, true);
    await reopened;
    const eye = await watch('aaa');
    assert.deepEqual(eye.reply, { t: 'watching', code: 'AAA', build });
    for (const m of [{ t: 'pick', game: 'boom-party' }, join('Sneak', 'AAA'), { t: 'start' }, { t: 'host', id: 1 }, { t: 'input', data: 1 }]) eye.ws.send(JSON.stringify(m));
    const back = new Promise<any[]>(done => { const all: any[] = []; eye.ws.on('message', d => { const r = JSON.parse(String(d)); all.push(r); if (r.t === 'sync') done(all); }); });
    eye.ws.send(JSON.stringify({ t: 'sync', at: 1 }));
    assert.ok((await back).every(r => r.t === 'sync' || (r.t === 'room' && r.room.phase === 'pick')));
    eye.ws.send(JSON.stringify({ t: 'leave' }));
    await eye.closed;
    assert.equal(safe.ws.readyState, WebSocket.OPEN);
  } finally {
    for (const ws of opened) ws.terminate();
    child.kill();
  }
});
