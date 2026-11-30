// Serves the page: whatever the build put in dist/, and nothing else.
import { fileURLToPath } from 'node:url';
import serve from '@fastify/static';
import fastify from 'fastify';

/** The names of built files change with their contents, so a browser (and Cloudflare, which overrides no-cache on scripts) may keep them for good. Only the page itself is asked for anew. */
const PAGE = /^\/(index\.html)?$/, BUILT = /^\/assets\/[\w-]+(\.[\w-]+)*$/;

/** Anyone's address is worked out from the request itself, in limits.ts: Fastify isn't told to trust a proxy. */
export async function web(dist = new URL('../../dist/', import.meta.url)) {
  // A request has no body, and has to arrive in good time. An idle connection is let go as quickly as Node would.
  const app = fastify({ bodyLimit: 1024, requestTimeout: 30_000, keepAliveTimeout: 5000, exposeHeadRoutes: true });
  await app.register(serve, {
    root: fileURLToPath(dist), suppressWarning: true, dotfiles: 'ignore', cacheControl: false,
    preCompressed: true, // the build leaves .br and .gz beside each file
    allowedPath: path => PAGE.test(path) || BUILT.test(path),
    setHeaders: (res, path) => { res.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'); },
  });
  // Nobody may remember that something wasn't there: the next version may have it.
  app.setNotFoundHandler((req, res) => {
    const unbuilt = req.method === 'GET' && PAGE.test(req.url.split('?')[0]);
    return res.code(unbuilt ? 500 : 404).header('cache-control', 'no-store').type('text/plain; charset=utf-8').send(unbuilt ? 'Run npm run build first' : 'Not found');
  });
  app.setErrorHandler((e: { statusCode?: number }, _req, res) => {
    const code = e.statusCode ?? 500;
    if (code >= 500) console.error(e);
    return res.code(code).header('cache-control', 'no-store').type('text/plain; charset=utf-8').send(code >= 500 ? 'Something went wrong' : 'Not found');
  });
  await app.ready();
  return app.server;
}
