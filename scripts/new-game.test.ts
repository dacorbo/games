import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { namesFor, newGame } from './new-game.ts';

const here = fileURLToPath(new URL('..', import.meta.url));
/** A checkout with just what it touches. */
function checkout() {
  const root = mkdtempSync(join(tmpdir(), 'new-game-'));
  for (const f of ['kit/template', 'shared/test/contract.test.ts', 'e2e/games.ts', 'games/server.ts', 'games/shelf.ts', 'games/boom-party/rules.ts']) cpSync(join(here, f), join(root, f), { recursive: true });
  return { root, read: (f: string) => readFileSync(join(root, f), 'utf8'), drop: () => rmSync(root, { recursive: true }) };
}
test('a new game is the template under another name, listed wherever games are', () => {
  const { root, read, drop } = checkout();
  try {
    newGame(root, 'Moon Race');
    assert.deepEqual(readdirSync(join(root, 'games/moon-race')).sort(), readdirSync(join(root, 'kit/template')).sort());
    for (const f of readdirSync(join(root, 'games/moon-race'))) assert.doesNotMatch(read(`games/moon-race/${f}`), /acorn-?rush|Acorn Rush/i, f);
    assert.match(read('games/server.ts'), /  \(await import\('\.\/moon-race\/match\.ts'\)\)\.moonRace,\n\];/);
    assert.match(read('games/moon-race/match.ts'), /export class MoonRaceMatch[^]*export const moonRace = /);
    assert.match(read('shared/test/contract.test.ts'), /  'moon-race': \{/);
    assert.match(read('e2e/games.ts'), /id: 'moon-race', name: 'Moon Race'/);
    assert.match(read('e2e/games.ts'), /id: 'acorn-rush'/);
    newGame(root, 'mud-pie');
    assert.match(read('games/server.ts'), /moonRace,\n.*mudPie,\n\];/);
  } finally { drop(); }
});
test('names that won’t do are refused, and nothing is touched', () => {
  const { root, read, drop } = checkout(), listed = read('games/server.ts');
  try {
    for (const bad of ['', ' ', '-x', 'x-', 'a--b', '2-fast', 'moon-2', 'Ünder', '../up', 'a/b', 'a_b', 'a.b', 'new', 'class', 'await', 'boom-party', 'Boom Party', 'boomparty', 'acorn-rush', 'server', 'shelf', 'art', 'tutorial', 'predict', 'x'.repeat(25)])
      assert.throws(() => newGame(root, bad), /\w/, bad);
    assert.equal(read('games/server.ts'), listed);
    assert.deepEqual(readdirSync(join(root, 'games')).sort(), ['boom-party', 'server.ts', 'shelf.ts']);
  } finally { drop(); }
  assert.deepEqual(namesFor('moon-race'), { slug: 'moon-race', name: 'Moon Race', camel: 'moonRace', pascal: 'MoonRace' });
});
