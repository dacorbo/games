import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin, type Rolldown } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

/** An SVG is imported as text, to go straight into the page. */
const svgText: Plugin = {
  name: 'svg-text', enforce: 'pre',
  async load(id) { if (id.endsWith('.svg')) return { code: `export default ${JSON.stringify(await readFile(id, 'utf8'))}`, moduleType: 'js' }; },
};

/** `./rules.ts?info` is a game's INFO written out, so that the shelf doesn't bring every game's rules, levels and tracks with it. */
const gameInfo: Plugin = {
  name: 'game-info', enforce: 'pre',
  async load(id) {
    if (!id.endsWith('?info')) return;
    const file = id.slice(0, -5);
    if (this.environment.mode === 'dev') return { code: `export { INFO as default } from ${JSON.stringify(file)}`, moduleType: 'js' };
    const { INFO } = await import(pathToFileURL(file).href);
    return { code: `export default ${JSON.stringify(INFO)}`, moduleType: 'js' };
  },
};

/** Every browser that can play knows woff2. */
const onlyWoff2: Plugin = {
  name: 'only-woff2', apply: 'build', enforce: 'post',
  generateBundle(_o, bundle) {
    for (const [name, f] of Object.entries(bundle)) {
      if (name.endsWith('.woff')) delete bundle[name];
      else if (f.type === 'asset' && name.endsWith('.css')) f.source = String(f.source).replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]?woff['"]?\)/g, '');
    }
  },
};

/**
 * Tells the page which files each part that loads later is made of, so it can fetch them first (shared/client/load.ts).
 * Also has the lobby's fonts fetched along with the page.
 */
const chunkList: Plugin = {
  name: 'chunk-list', apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle }) {
      const chunks = Object.values(bundle!).filter(c => c.type === 'chunk'), by = new Map(chunks.map(c => [c.fileName, c]));
      const meta = (c: Rolldown.OutputChunk) => (c as any).viteMetadata as { importedCss: Set<string>; importedAssets: Set<string> };
      const all = (c: Rolldown.OutputChunk, found = new Set<Rolldown.OutputChunk>()) => {
        if (!found.has(c)) { found.add(c); for (const i of c.imports) if (by.has(i)) all(by.get(i)!, found); }
        return found;
      };
      const entry = all(chunks.find(c => c.isEntry)!), assets = [...entry].flatMap(c => [...meta(c).importedAssets]);
      const list = Object.fromEntries(chunks.filter(c => c.isDynamicEntry && c.facadeModuleId).map(c => {
        const files = [...all(c)].filter(d => !entry.has(d)).flatMap(d => [d.fileName, ...meta(d).importedCss, ...meta(d).importedAssets]);
        return [relative(root, c.facadeModuleId!), [...new Set(files)].filter(f => !assets.includes(f) && !/\.(woff|mp3)$/.test(f))];
      }));
      return [
        ...assets.filter(a => a.endsWith('.woff2')).map(href => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: './' + href }, injectTo: 'head' as const })),
        { tag: 'script', attrs: { type: 'application/json', id: 'chunks' }, children: JSON.stringify(list), injectTo: 'body' as const },
      ];
    },
  },
};

/** Compressed once here, hard, rather than by the server every time. */
const precompress: Plugin = {
  name: 'precompress', apply: 'build',
  async writeBundle({ dir }) {
    for (const f of await readdir(dir!, { recursive: true })) if (/\.(js|css|html|svg)$/.test(f)) {
      const at = join(dir!, f), raw = await readFile(at);
      await Promise.all([writeFile(at + '.br', brotliCompressSync(raw)), writeFile(at + '.gz', gzipSync(raw, { level: 9 }))]);
    }
  },
};

/** The same for the same source, so that a rebuild or a restart without changes reloads nobody. */
async function buildId() {
  const all = await Promise.all(['shared', 'kit', 'games'].map(async d => (await readdir(join(root, d), { recursive: true, withFileTypes: true })).filter(f => f.isFile()).map(f => join(f.parentPath, f.name))));
  const files = [...all.flat(), join(root, 'package-lock.json'), join(root, 'vite.config.ts')].filter(f => !/(\.test\.ts|\.md)$/.test(f)), hash = createHash('sha256');
  for (const f of files.sort()) hash.update(relative(root, f) + '\0').update(createHash('sha256').update(await readFile(f)).digest());
  return hash.digest('hex').slice(0, 12);
}
let id = '';
/** Tells the page which build it is, and leaves the same where the server reads it (shared/server/web.ts). Nobody is served that file. */
const build: Plugin = {
  name: 'build-id',
  async config(_config, { command }) { id = command === 'build' ? await buildId() : ''; return { define: { __BUILD__: JSON.stringify(id) } }; },
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'build.txt', source: id }); },
};

const server = `http://localhost:${process.env.PORT ?? 3000}`;
export default defineConfig({
  root: join(root, 'shared/client'),
  base: './', // works wherever the page is served from
  plugins: [svgText, gameInfo, preact(), chunkList, onlyWoff2, precompress, build],
  build: {
    outDir: join(root, 'dist'), emptyOutDir: true, target: 'esnext', assetsInlineLimit: 0, chunkSizeWarningLimit: 800,
    // Named after the game it is for.
    rolldownOptions: { output: { chunkFileNames: c => `assets/${c.name === 'client' ? c.facadeModuleId?.split('/').at(-2) ?? c.name : c.name}-[hash].js` } },
  },
  server: { fs: { allow: [root] }, proxy: { '/ws': { target: server, ws: true } } },
});
