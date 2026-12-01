// Parts of the page that load when they are first needed: each game, and the heavy half of some.
import { el } from '../../kit/ui/dom.ts';

/** What each part is made of, by its file's path. Put there by the build; empty in development. */
const chunks: Record<string, string[]> = JSON.parse(document.getElementById('chunks')?.textContent || '{}');
/** Trying again won't help: the server has moved on to newer files. Only loading the page again will. */
export class Outdated extends Error {}

export type Part<T> = {
  /** Loads it. Safe to call again: once loaded it stays, and a try that failed is forgotten. */
  (): Promise<T>;
  /** Runs once it has loaded, whoever it was that loaded it. Gives back what calls that off. */
  ready(run: (it: T) => void): () => void;
  /** It, once loaded. */
  now: T | null;
  /** Only brings its files closer, for later. */
  prefetch(): void;
};
/** `path` is from the top of the repository. `get` imports it. */
export function part<T>(path: string, get: () => Promise<T>): Part<T> {
  // A browser remembers for good that an import failed, but not that a fetch did. So the files are fetched first, and the import finds them in its cache.
  const files = () => Promise.all((chunks[path] ?? []).map(async f => {
    const r = await fetch(new URL(f, document.baseURI), { signal: AbortSignal.timeout(90_000) });
    if (r.status === 404) throw new Outdated(`${f} is gone`);
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    await r.arrayBuffer();
  }));
  let loading: Promise<T> | null = null, fetching: Promise<unknown> | null = null;
  const waiting = new Set<(it: T) => void>();
  const fetched = () => fetching ??= files().catch(e => { fetching = null; throw e; });
  const load = () => loading ??= (async () => {
    await fetched();
    try { p.now = await get(); } catch (e) { throw new Outdated(`${path} could not start`, { cause: e }); }
    // Those who asked through a try that failed are told too.
    for (const run of [...waiting]) { waiting.delete(run); queueMicrotask(() => run(p.now!)); }
    return p.now;
  })().catch(e => { loading = null; throw e; });
  const p: Part<T> = Object.assign(load, {
    now: null as T | null,
    ready: (run: (it: T) => void) => { waiting.add(run); return () => void waiting.delete(run); },
    prefetch: () => void fetched().catch(() => {}),
  });
  return p;
}

/** Waits for the fonts that came with a part, since what is painted with one that hasn't arrived stays wrong. A slow one isn't waited for long. */
export const fonts = () => Promise.race([
  Promise.allSettled([...document.fonts].filter(f => f.status !== 'loaded' && f.status !== 'error').map(f => f.load())),
  new Promise(done => setTimeout(done, 3000)),
]);

/** Fills `box` while `p` loads, then calls `then`. If it can't be loaded, says so and how to go on. Once `still` is false it keeps out of the way. */
export function showLoading<T>(box: HTMLElement, name: string, p: Part<T>, still: () => boolean, then: (it: T) => void) {
  const off = p.ready(it => { if (still()) then(it); });
  const say = (...kids: (Node | string)[]) => { const e = el('div', 'loading', ...kids); e.role = 'status'; box.replaceChildren(e); };
  const go = () => {
    say(el('p', '', `Loading ${name}…`));
    p().catch(e => {
      console.error(e);
      if (!still()) return off();
      say(...trouble(e instanceof Outdated ? `${name} didn’t load. Bonus Room may have been updated.` : `${name} didn’t load. Check your connection.`,
      e instanceof Outdated ? null : go));
    });
  };
  go();
}
/** What went wrong, and a button to try again or else reload the page. */
export function trouble(words: string, again: (() => void) | null): [HTMLElement, HTMLElement] {
  const b = el('button', 'go', again ? 'Try again' : 'Reload page');
  b.onclick = again ?? (() => location.reload());
  return [el('p', '', words), b];
}
