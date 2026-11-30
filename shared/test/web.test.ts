import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { buildOf, web } from '../server/web.ts';

/** fetch() would tidy the path first. */
const get = (port: number, path: string, headers: Record<string, string> = {}, method = 'GET') => new Promise<{ code: number; headers: Record<string, any>; body: Buffer }>((done, no) => {
  const r = request({ port, path, headers, method }, res => { const all: Buffer[] = []; res.on('data', d => all.push(d)).on('end', () => done({ code: res.statusCode!, headers: res.headers, body: Buffer.concat(all) })); });
  r.on('error', no).end();
});
test('serves what was built and nothing else', async () => {
  const top = mkdtempSync(join(tmpdir(), 'web-')), dist = join(top, 'dist'), page = '<p>page</p>', js = 'let x = 1;';
  mkdirSync(join(dist, 'assets'), { recursive: true });
  for (const [f, s] of [['index.html', page], ['assets/a-1B_2.js', js], ['assets/a-1B_2.js.gz', gzipSync(js)], ['assets/.env', 'secret'], ['.env', 'secret'], ['notes.txt', 'secret'], ['../secret.js', 'secret']] as const) writeFileSync(join(dist, f), s);
  const http = await web(pathToFileURL(dist + '/'));
  http.listen(0); await once(http, 'listening');
  const { port } = http.address() as AddressInfo;
  try {
    for (const path of ['/', '/?watch', '/?a=../x']) {
      const r = await get(port, path);
      assert.deepEqual([r.code, r.headers['cache-control'], String(r.body)], [200, 'no-cache', page]);
      assert.match(r.headers['content-type'], /^text\/html/);
    }
    const plain = await get(port, '/assets/a-1B_2.js'), small = await get(port, '/assets/a-1B_2.js', { 'accept-encoding': 'gzip, deflate, br' });
    for (const r of [plain, small]) {
      assert.deepEqual([r.code, r.headers['cache-control']], [200, 'public, max-age=31536000, immutable']);
      assert.match(r.headers['content-type'], /javascript/); assert.match(r.headers.vary, /accept-encoding/i);
    }
    assert.equal(String(plain.body), js);
    assert.equal(small.headers['content-encoding'], 'gzip'); assert.equal(String(gunzipSync(small.body)), js);
    assert.equal((await get(port, '/', {}, 'HEAD')).code, 200);
    for (const path of ['/assets/b.js', '/assets', '/assets/', '/assets/.env', '/.env', '/%2eenv', '/notes.txt', '/../secret.js', '/assets/../../secret.js', '/assets/%2e%2e/%2e%2e/secret.js', '/assets/..%2f..%2fsecret.js', '/assets/..\\..\\secret.js',
      '//etc/passwd', '/%00', '/%', '/assets/a-1B_2.js%00', '/index.html/']) {
      const r = await get(port, path);
      assert.ok(r.code >= 400 && r.code < 500, `${path} ${r.code}`);
      assert.ok(!/immutable/.test(r.headers['cache-control'] ?? '') && !/secret/.test(String(r.body)), path);
    }
    const gone = await get(port, '/assets/b.js');
    assert.deepEqual([gone.code, gone.headers['cache-control']], [404, 'no-store']); // or an old page's miss would outlive the next version
    assert.equal((await get(port, '/', {}, 'POST')).code, 404);
    // Fastify turns these away before any handler, and would repeat the path back.
    for (const path of ['/%', '/%zz<b>', '/assets/%E0%A4%A', '/assets/%c0%ae.js', '/%?x=1', '/' + '%'.repeat(300)]) for (const method of ['GET', 'HEAD', 'POST']) {
      const r = await get(port, path, {}, method);
      assert.deepEqual([r.code, r.headers['cache-control'], r.headers['content-type'], String(r.body)], [404, 'no-store', 'text/plain; charset=utf-8', method === 'HEAD' ? '' : 'Not found'], `${method} ${path}`);
    }
  } finally { http.close(); http.closeAllConnections(); rmSync(top, { recursive: true }); }
});
test('says so when nothing was built', async () => {
  const http = await web(new URL('file:///nowhere/at/all/'));
  http.listen(0); await once(http, 'listening');
  try { const r = await get((http.address() as AddressInfo).port, '/'); assert.deepEqual([r.code, String(r.body)], [500, 'Run npm run build first']); }
  finally { http.close(); http.closeAllConnections(); }
});
test('the server knows which build it serves, if any', () => {
  const top = mkdtempSync(join(tmpdir(), 'web-')), dist = pathToFileURL(top + '/');
  try {
    assert.equal(buildOf(dist), '');
    writeFileSync(join(top, 'build.txt'), 'abc123\n'); assert.equal(buildOf(dist), 'abc123');
  } finally { rmSync(top, { recursive: true }); }
  assert.equal(buildOf(new URL('file:///nowhere/at/all/')), '');
});
