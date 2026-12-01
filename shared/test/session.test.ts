import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../client/session.ts';
import type { Socket } from '../client/connection.ts';
import { blocked, canHandOver, moved, range } from '../client/facts.ts';
import { SPECTATOR, type ClientMsg, type RoomView, type ServerMsg } from '../protocol.ts';

type Fake = Socket & { said: ClientMsg[]; closed: boolean; opens(): void; hears(m: ServerMsg): void; dies(code?: number): void };
function fake(): Fake {
  const f: Fake = {
    readyState: 0, said: [], closed: false, onopen: null, onmessage: null, onclose: null,
    send: s => { f.said.push(JSON.parse(s)); }, close: () => { f.closed = true; (f as any).readyState = 2; },
    opens: () => { (f as any).readyState = 1; f.onopen?.({}); },
    hears: m => f.onmessage?.({ data: JSON.stringify(m) }),
    dies: (code = 1006) => { (f as any).readyState = 3; f.onclose?.({ code }); },
  };
  return f;
}
const person = (id: number, connected = true) => ({ id, name: `P${id}`, color: id, connected });
const room = (o: Partial<RoomView> = {}): RoomView => ({ phase: 'pick', game: '', settings: {}, host: 1, players: [person(1), person(2)], spectators: 0, matches: 0, result: null, music: [], clock: 0, ...o });
function page() {
  const socks: Fake[] = [], log: string[] = [], kept = new Map<string, string>();
  let due: [() => void, number][] = [];
  const s = new Session({
    open: () => { const f = fake(); socks.push(f); return f; },
    now: () => 5, later: (run, ms) => { due.push([run, ms]); },
    tokens: { get: c => kept.get(c) ?? '', set: (c, t) => { kept.set(c, t); } },
    clock: { reset: () => log.push('reset'), sample: (a, b) => log.push(`sample ${a} ${b}`) },
  }, {
    changed: () => log.push('changed'), entered: () => log.push('entered'), room: (now, was) => log.push(`room ${was?.phase ?? 'none'} ${now.phase}`),
    view: (v, own) => log.push(`view ${v} ${own}`), news: t => log.push(`news ${t}`), call: c => log.push(`call ${c}`), signal: (f, c, d) => log.push(`signal ${f} ${c} ${d}`), adrift: () => log.push('adrift'), left: () => log.push('left'),
  });
  const sock = () => socks.at(-1)!;
  return { s, socks, sock, log, kept, take: () => log.splice(0), wait: () => { const d = due; due = []; for (const [run] of d) run(); } };
}
function inRoom(code = 'ABC') {
  const p = page();
  p.s.enter({ code, spectating: false, name: 'Ann' });
  p.sock().opens(); p.sock().hears({ t: 'joined', id: 1, code: 'ABC', token: 'key', created: false }); p.sock().hears({ t: 'room', room: room() });
  p.take();
  return p;
}

test('getting in: who is asking, where, and with the key from last time', () => {
  const p = page();
  p.kept.set('ABC', 'old');
  p.s.enter({ code: 'ABC', spectating: false, name: 'Ann' });
  p.sock().opens();
  assert.deepEqual(p.sock().said, [{ t: 'join', name: 'Ann', code: 'ABC', token: 'old', back: false }]);
  p.sock().hears({ t: 'joined', id: 7, code: 'ABC', token: 'key', created: true });
  assert.deepEqual([p.s.id, p.s.joined, p.kept.get('ABC'), p.s.notice], [7, true, 'key', 'No one was using ABC, so you started a new room with it.']);
  assert.deepEqual(p.take(), ['changed', 'reset', 'entered', 'changed']);
  p.sock().hears({ t: 'room', room: room() });
  assert.deepEqual(p.take(), ['room none pick', 'changed']);
  p.wait();
  assert.equal(p.sock().said.filter(m => m.t === 'sync' && m.at === 5).length, 8);
});
test('the build the server is on is kept, whichever way in', () => {
  const p = page(), as = (m: object) => { p.sock().hears(m as ServerMsg); return p.s.build; };
  p.s.enter({ code: 'ABC', spectating: false, name: 'Ann' }); p.sock().opens();
  assert.equal(as({ t: 'joined', id: 1, code: 'ABC', token: 'k', created: false, build: 'a1' }), 'a1');
  assert.equal(as({ t: 'waiting', code: 'ABC', build: 'b2' }), 'b2');
  assert.equal(as({ t: 'watching', code: 'ABC', build: 'c3' }), 'c3');
  assert.equal(as({ t: 'watching', code: 'ABC' }), '', 'an older server does not say');
});
test('a room whose code was made up is not news', () => {
  const p = page();
  p.s.enter({ code: '', spectating: false, name: 'Ann' });
  p.sock().opens(); p.sock().hears({ t: 'joined', id: 1, code: 'QQQ', token: 'key', created: true });
  assert.deepEqual([p.s.code, p.s.notice], ['QQQ', '']);
});
test('a spectator waits, gets in, and waits again when it closes', () => {
  const p = page();
  p.s.enter({ code: 'ABC', spectating: true });
  p.sock().opens();
  assert.deepEqual(p.sock().said, [{ t: 'watch', code: 'ABC' }]);
  p.sock().hears({ t: 'waiting', code: 'ABC' });
  assert.deepEqual([p.s.waiting, p.s.id, p.s.status.slice(0, 6)], [true, SPECTATOR, 'Nobody']);
  p.sock().hears({ t: 'watching', code: 'ABC' }); p.sock().hears({ t: 'room', room: room() });
  assert.deepEqual([p.s.waiting, p.s.room?.phase, p.s.status], [false, 'pick', '']);
  p.sock().hears({ t: 'waiting', code: 'ABC' });
  assert.deepEqual([p.s.waiting, p.s.room], [true, null]);
});
test('a lost connection is tried again, and comes back as the same player', () => {
  const p = inRoom(), first = p.sock();
  first.dies();
  assert.deepEqual([p.take(), p.s.notice, p.s.room?.phase, p.s.connected], [['adrift', 'changed'], 'Reconnecting…', 'pick', false]);
  p.wait();
  assert.equal(p.socks.length, 2);
  p.sock().opens();
  assert.deepEqual(p.sock().said, [{ t: 'join', name: 'Ann', code: 'ABC', token: 'key', back: true }]);
  p.sock().hears({ t: 'joined', id: 1, code: 'ABC', token: 'key', created: false });
  assert.deepEqual([p.s.notice, p.s.room, p.take()], ['', null, ['reset', 'entered', 'changed']]);
  first.hears({ t: 'view', view: 'late', own: null }); first.dies();
  assert.deepEqual(p.take(), []);
});
test('it gives up after twelve tries, counted afresh once one works', () => {
  const p = inRoom();
  const fail = (n: number) => { for (let i = 0; i < n; i++) { p.sock().dies(); p.wait(); } };
  fail(12);
  assert.ok(p.s.joined);
  p.sock().opens(); p.sock().hears({ t: 'joined', id: 1, code: 'ABC', token: 'key', created: false });
  fail(12);
  assert.ok(p.s.joined);
  p.sock().dies();
  assert.deepEqual([p.s.joined, p.s.error, p.s.room], [false, 'Lost the connection.', null]);
  const n = p.socks.length; p.wait();
  assert.equal(p.socks.length, n);
});
test('another tab, and leaving, both end it for good', () => {
  const p = inRoom();
  p.sock().dies(4001);
  assert.deepEqual([p.s.joined, p.s.error, p.take()], [false, 'You opened this room in another tab.', ['left', 'changed']]);
  const q = inRoom(), sock = q.sock();
  q.s.leave();
  assert.deepEqual([sock.said.at(-1), sock.closed, q.s.joined, q.s.error], [{ t: 'leave' }, true, false, '']);
  sock.dies(); q.wait();
  assert.equal(q.socks.length, 1);
});
test('leaving while it is being tried again stops that', () => {
  const p = inRoom();
  p.sock().dies(); p.s.leave(); p.wait();
  assert.deepEqual([p.socks.length, p.s.joined], [1, false]);
});
test('the server saying no: before getting in, and after', () => {
  const p = page();
  p.s.enter({ code: 'ABC', spectating: false, name: 'Ann' });
  p.sock().opens(); p.sock().hears({ t: 'error', text: 'Full.' }); p.sock().dies(1013);
  assert.equal(p.s.error, 'Full.'); // rather than that it can't be reached
  p.s.enter({ code: 'ABC', spectating: false });
  assert.deepEqual([p.s.error, p.s.name], ['', 'Ann']);
  p.sock().dies();
  assert.equal(p.s.error, "Can't reach the server. Try again.");
  const q = inRoom(), sock = q.sock();
  sock.hears({ t: 'error', text: 'That room has closed.' });
  assert.deepEqual([q.s.joined, q.s.error, sock.closed], [false, 'That room has closed.', true]);
});
test('views, the clock, and words from a newer server', () => {
  const p = inRoom();
  p.sock().hears({ t: 'view', view: 'v', own: 'o' }); p.sock().hears({ t: 'sync', at: 1, clock: 2 });
  for (const t of ['hats', 'constructor', undefined]) p.sock().hears({ t } as any);
  assert.deepEqual(p.take(), ['view v o', 'sample 1 2']);
});
test('a new host is news, and a notice goes once the room moves on', () => {
  const p = inRoom();
  p.sock().hears({ t: 'room', room: room({ host: 2 }) });
  assert.deepEqual([p.s.notice, p.take()], ['P2 is the host now.', ['room pick pick', 'news P2 is the host now.', 'changed']]);
  p.sock().hears({ t: 'room', room: room({ host: 2, spectators: 1 }) });
  assert.equal(p.s.notice, 'P2 is the host now.');
  p.sock().hears({ t: 'room', room: room({ host: 2, phase: 'setup', game: 'x' }) });
  assert.equal(p.s.notice, '');
  p.sock().hears({ t: 'room', room: room({ host: 1, phase: 'setup', game: 'x' }) });
  assert.equal(p.s.notice, 'You are the host now.');
});
test('what follows from a room', () => {
  const info = (min: number, max: number) => ({ players: [min, max] }) as any;
  const r = room({ players: [person(1), person(2), person(3, false)] });
  assert.deepEqual([blocked(r, info(3, 8)), blocked(r, info(1, 1)), blocked(r, info(2, 2)), blocked(r, undefined)], ['Needs 3 players', 'Only fits 1 players', '', '']);
  assert.deepEqual([range([1, 1]), range([2, 2]), range([1, 8])], ['1 player', '2 players', '1–8 players']);
  assert.ok(canHandOver({ room: r, id: 1 }) && !canHandOver({ room: r, id: 2 }) && !canHandOver({ room: { ...r, phase: 'match' }, id: 1 }));
  assert.ok(!canHandOver({ room: room({ players: [person(1), person(2, false)] }), id: 1 }));
  assert.ok(moved(null, r) && !moved(r, { ...r, spectators: 3 }) && moved(r, { ...r, matches: 1 }) && moved(r, { ...r, phase: 'setup' }) && moved(r, { ...r, game: 'x' }));
});
