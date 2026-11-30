import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { games } from '../../games/server.ts';
import { SHELF, onShelf } from '../../games/shelf.ts';

const at = new URL('../../games/', import.meta.url);
test('every game is whole, and both halves know it by its folder', () => {
  const folders = readdirSync(at, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
  assert.deepEqual(games.map(g => g.info.id).sort(), folders.sort());
  for (const f of ['manifest.ts', 'client.ts', 'match.ts', 'rules.ts', 'art.svg']) for (const id of folders) assert.ok(existsSync(new URL(`${id}/${f}`, at)), `${id}/${f}`);
  assert.deepEqual(games.map(g => g.info.id).filter(id => SHELF.includes(id)), SHELF);
});
// The lobby is sent it as JSON (vite.config.ts).
test('what the lobby is told of a game survives being written down', async () => {
  for (const g of games) {
    assert.deepEqual(JSON.parse(JSON.stringify(g.info)), g.info, g.info.id);
    assert.equal((await import(new URL(`${g.info.id}/rules.ts`, at).href)).INFO, g.info, g.info.id);
  }
});
test('a game that has no place on the shelf yet comes last', () => {
  assert.deepEqual(onShelf({ './zebra/manifest.ts': 'z', './boom-party/manifest.ts': 'b', './aardvark/manifest.ts': 'a', './sealed-bid/manifest.ts': 's' }), ['b', 's', 'a', 'z']);
});
