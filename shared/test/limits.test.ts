import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Window, visitor } from '../server/limits.ts';

test('a window refuses past its limit, per key, then recovers', () => {
  let t = 0;
  const w = new Window(2, 1000, () => t);
  assert.ok(w.take('a') && w.take('a'));
  assert.ok(!w.take('a') && w.full('a') && w.take('b'));
  t = 1001;
  assert.ok(w.take('a'));
});

const req = (headers: object) => ({ headers, socket: { remoteAddress: '::ffff:172.18.0.1' } }) as any;
const env = { TRUST_PROXY: '1', TUNNEL_HOST: 'games.example' };
test('visitor address comes from the right proxy and cannot be forged from the LAN', () => {
  assert.equal(visitor(req({ host: 'games.example', 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9' }), env), '1.2.3.4');
  assert.equal(visitor(req({ host: '192.168.1.2', 'cf-connecting-ip': '6.6.6.6', 'x-forwarded-for': '6.6.6.6, 192.168.1.5' }), env), '192.168.1.5');
  assert.equal(visitor(req({ host: 'games.example', 'cf-connecting-ip': '1.2.3.4' }), {}), '172.18.0.1');
});
test('proxy headers are trusted by default only on a local port', () => {
  const v = (e: Record<string, string>) => visitor(req({ 'x-forwarded-for': '6.6.6.6' }), e);
  for (const e of [{ HOST_BIND: '127.0.0.1' }, { HOST_BIND: '127.0.0.1', TRUST_PROXY: '' }, { HOST_BIND: '0.0.0.0', TRUST_PROXY: '1' }] as Record<string, string>[]) assert.equal(v(e), '6.6.6.6');
  for (const e of [{}, { HOST_BIND: '0.0.0.0' }, { HOST_BIND: '192.168.1.2', TRUST_PROXY: '' }, { HOST_BIND: '127.0.0.1', TRUST_PROXY: '0' }] as Record<string, string>[]) assert.equal(v(e), '172.18.0.1');
});
test('one IPv6 network counts as one visitor', () => {
  const v = (ip: string) => visitor(req({ host: 'games.example', 'cf-connecting-ip': ip }), env);
  assert.equal(v('2001:db8:1:2::5'), v('2001:0db8:1:2:aaaa:bbbb:cccc:dddd'));
  assert.notEqual(v('2001:db8:1:2::5'), v('2001:db8:1:3::5'));
});
