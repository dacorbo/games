// Serves the page: whatever the build put in dist/, and nothing else.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import serve from '@fastify/static';
import fastify, { type FastifyReply } from 'fastify';

/** The names of built files change with their contents, so a browser (and Cloudflare, which overrides no-cache on scripts) may keep them for good. Only the page itself is asked for anew. */
const PAGE = /^\/(index\.html)?$/, BUILT = /^\/assets\/[\w-]+(\.[\w-]+)*$/;

const DIST = new URL('../../dist/', import.meta.url);
/** Which build is being served, as the page knows its own (vite.config.ts). Nothing in development. */
export function buildOf(dist = DIST) {
  try { return readFileSync(new URL('build.txt', dist), 'utf8').trim(); } catch { return ''; }
}
/** Nobody may remember that something wasn't there: the next version may have it. */
const say = (res: FastifyReply, code: number, text: string) => res.code(code).header('cache-control', 'no-store').type('text/plain; charset=utf-8').send(text);

/** Anyone's address is worked out from the request itself, in limits.ts: Fastify isn't told to trust a proxy. */
export async function web(dist = DIST) {
  // A request has no body, and has to arrive in good time. An idle connection is let go as quickly as Node would.
  const app = fastify({
    bodyLimit: 1024, requestTimeout: 30_000, keepAliveTimeout: 5000, exposeHeadRoutes: true,
    // A path it can't even read, which it would otherwise answer by itself and repeat back.
    frameworkErrors: (_e, _req, res) => { say(res as unknown as FastifyReply, 404, 'Not found'); },
  });
  await app.register(serve, {
    root: fileURLToPath(dist), suppressWarning: true, dotfiles: 'ignore', cacheControl: false,
    preCompressed: true, // the build leaves .br and .gz beside each file
    allowedPath: path => PAGE.test(path) || BUILT.test(path),
    setHeaders: (res, path) => { res.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'); },
  });
  app.setNotFoundHandler((req, res) => {
    const unbuilt = req.method === 'GET' && PAGE.test(req.url.split('?')[0]);
    return unbuilt ? say(res, 500, 'Run npm run build first') : say(res, 404, 'Not found');
  });
  app.setErrorHandler((e: { statusCode?: number }, _req, res) => {
    const code = e.statusCode ?? 500;
    if (code >= 500) console.error(e);
    return say(res, code, code >= 500 ? 'Something went wrong' : 'Not found');
  });
  await app.ready();
  return app.server;
}
