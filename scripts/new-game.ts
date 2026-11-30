// npm run new -- moon-race
// Starts a game: copies kit/template, a small one that is whole, under a new name, and adds it where games are listed.
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OLD = { slug: 'acorn-rush', name: 'Acorn Rush', camel: 'acornRush', pascal: 'AcornRush' };
type Names = typeof OLD;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** Everything a game is called, from one name, such as moon-race or "Moon Race". Throws if it won't do. */
export function namesFor(raw: string): Names {
  const slug = raw.trim().toLowerCase().replace(/ +/g, '-'), words = slug.split('-');
  if (!/^[a-z][a-z0-9]*(-[a-z][a-z0-9]*)*$/.test(slug)) throw new Error(`“${raw}” won’t do as a name. Use letters and digits, with words that start with a letter and have one hyphen between them, such as moon-race.`);
  if (slug.length > 24) throw new Error('That name is too long. 24 letters is the most that fits.');
  const pascal = words.map(cap).join(''), camel = words[0] + pascal.slice(words[0].length);
  try { new Function(`'use strict'; let ${camel};`); } catch { throw new Error(`“${camel}” means something in JavaScript. Add another word.`); }
  return { slug, name: words.map(cap).join(' '), camel, pascal };
}
const renamed = (s: string, to: Names) => (['slug', 'name', 'camel', 'pascal'] as const).reduce((t, k) => t.replaceAll(OLD[k], to[k]), s);

/** Writes the game into a checkout, and says what it did. Nothing is written unless all of it can be. */
export function newGame(root: string, raw: string): string[] {
  const to = namesFor(raw), from = join(root, 'kit/template'), dir = join(root, 'games', to.slug);
  if (to.slug === OLD.slug) throw new Error('That is what the template is called. Choose another name.');
  const bare = (s: string) => s.replace(/\.ts$/, '').replaceAll('-', '');
  const taken = readdirSync(join(root, 'games')).find(f => bare(f) === bare(to.slug));
  if (existsSync(dir) || taken) throw new Error(`games/${taken ?? to.slug} is there already. Choose another name.`);
  const files = readdirSync(from).map(f => ({ f, s: readFileSync(join(from, f), 'utf8') }));
  // Its own name must not be one that the code uses for something else.
  if (files.some(({ f, s }) => f.endsWith('.ts') && new RegExp(`\\b${to.camel}\\b`).test(s))) throw new Error(`The code already calls something else “${to.camel}”. Add another word.`);

  /** Puts something before where a list ends. */
  const insert = (file: string, list: RegExp, what: (s: string) => string) => {
    const at = join(root, file), s = readFileSync(at, 'utf8'), m = list.exec(s);
    if (!m) throw new Error(`Couldn’t find where games are listed in ${file}.`);
    const end = m.index + m[0].length;
    return { file, at, s: s.slice(0, end) + what(s) + s.slice(end) };
  };
  const part = (s: string, re: RegExp, file: string) => { const m = re.exec(s); if (!m) throw new Error(`Couldn’t find the template’s entry in ${file}.`); return renamed(m[0], to); };
  const edits = [
    insert('games/server.ts', /const games[^]*?(?=^\];)/m, () => `  (await import('./${to.slug}/match.ts')).${to.camel},\n`),
    insert('shared/test/contract.test.ts', /const PROFILES[^]*?(?=^\};)/m, s => part(s, /^  'acorn-rush': \{[^]*?^  \},\n/m, 'shared/test/contract.test.ts')),
    insert('e2e/games.ts', /const GAMES[^]*?(?=^\];)/m, s => part(s, /^  \{\n    id: 'acorn-rush'[^]*?^  \},\n/m, 'e2e/games.ts')),
  ];
  cpSync(from, dir, { recursive: true });
  for (const { f, s } of files) writeFileSync(join(dir, f), renamed(s, to));
  for (const e of edits) writeFileSync(e.at, e.s);
  return [`games/${to.slug}/`, ...edits.map(e => e.file)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raw = process.argv.slice(2).join(' ');
  try {
    if (!raw) throw new Error('What is it called? For example: npm run new -- moon-race');
    const done = newGame(fileURLToPath(new URL('..', import.meta.url)), raw), { slug, name } = namesFor(raw);
    console.log(`${name} is ready to play and change.\n\n${done.map(d => `  ${d}`).join('\n')}\n\nNext: npm start, npm run check, npm test, and npx playwright test -g "${name}".\nIts place on the shelf is in games/shelf.ts. Describe it in README.md, games/${slug}/icon.svg and art.svg.`);
  } catch (e) { console.error((e as Error).message); process.exitCode = 1; }
}
