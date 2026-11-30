import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import WebSocket from 'ws';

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
    assert.equal(safe.reply.t, 'joined');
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
  } finally {
    for (const ws of opened) ws.terminate();
    child.kill();
  }
});
