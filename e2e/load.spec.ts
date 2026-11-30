// Games load when they are picked. What happens when that is slow, or goes wrong.
import { create, drawn, endMatch, expect, join, pick, start, test, told, watch, type Guest } from './kit.ts';

const GAME = /\/assets\/boom-party-.*\.js$/;
/** Holds up a game's files until told to let them through. */
async function slow(g: Guest, what = GAME) {
  let go = () => {};
  const until = new Promise<void>(done => { go = done; });
  await g.page.route(what, async r => { await until; await r.continue(); });
  return () => go();
}
const loading = (g: Guest) => g.page.locator('#stage .loading');
/** Complaints that the test brings about itself. */
const forgive = (g: Guest) => { const all = g.problems.splice(0); expect(all.every(p => /Failed to load resource|Failed to fetch|TypeError|is gone/.test(p)), all.join()).toBe(true); };

test('the lobby brings no game with it, and a pick brings one to everybody', async ({ visit }) => {
  const host = await visit('Host'), guest = await visit('Guest'), got: string[] = [];
  for (const g of [host, guest]) g.page.on('request', r => { if (r.url().includes('/assets/')) got.push(r.url()); });
  await join(guest, await create(host));
  expect(got.filter(u => /boom-party|arena/.test(u))).toEqual([]);
  got.length = 0;
  await pick(host, 'Boom Party');
  for (const g of [host, guest]) await expect(g.page.locator('#howto')).toContainText('How to play Boom Party');
  expect(got.some(u => GAME.test(u))).toBe(true);
  expect(got.filter(u => /arena|chess-club/.test(u))).toEqual([]);
});

test('a match that starts first is caught up on, and missed by nobody', async ({ visit }) => {
  const host = await visit('Host'), guest = await visit('Guest'), fan = await visit('Fan');
  const go = [await slow(guest), await slow(fan)];
  await join(guest, await create(host)); await watch(fan, host.code);
  await pick(host, 'Boom Party'); await start(host, [host, guest, fan]);
  await drawn(host);
  for (const g of [guest, fan]) await expect(loading(g)).toHaveText('Loading Boom Party…');
  for (const g of go) g();
  for (const g of [guest, fan]) { await drawn(g); await expect(loading(g)).toHaveCount(0); }
  await expect(guest.page.locator('#howto')).toContainText('How to play Boom Party');
});

test('one that takes very long comes back in afresh', async ({ visit }) => {
  const host = await visit('Host'), guest = await visit('Guest'), go = await slow(guest);
  await join(guest, await create(host));
  await pick(host, 'Boom Party'); await start(host, [host, guest]);
  const id = guest.id, first = guest.sock;
  await told(guest, () => guest.views > 330, 'more views than are kept', 40_000);
  go();
  await drawn(guest);
  expect([guest.id, guest.sock === first]).toEqual([id, false]);
});

test('changes of mind while a game loads leave the right one showing', async ({ visit }) => {
  const host = await visit('Host'), go = await slow(host);
  await create(host); await pick(host, 'Boom Party'); await start(host);
  await expect(loading(host)).toBeVisible();
  // The connection goes and comes back while it loads.
  host.room = host.last = null;
  await host.page.evaluate(() => (window as any).dropAll());
  await told(host, () => host.room?.phase === 'match' && host.last, 'back'); await expect(loading(host)).toBeVisible();
  await endMatch(host);
  await expect(host.page.locator('#stage')).toBeEmpty();
  await host.page.locator('#change').click();
  await pick(host, 'Off Beat');
  await expect(host.page.locator('#howto')).toContainText('How to play Off Beat');
  go();
  await host.page.waitForTimeout(800);
  await expect(host.page.locator('#howto')).toContainText('How to play Off Beat');
  await expect(host.page.locator('#stage')).toBeEmpty();
  await host.page.locator('#change').click();
  await pick(host, 'Boom Party');
  await expect(host.page.locator('#howto')).toContainText('How to play Boom Party');
  await start(host); await drawn(host);
});

test('one that did not arrive can be tried again', async ({ visit }) => {
  const g = await visit();
  await create(g);
  await g.page.route(GAME, r => r.abort());
  await pick(g, 'Boom Party');
  const howto = g.page.locator('#howto');
  await expect(howto).toContainText('Boom Party didn’t load. Check your connection.');
  await g.page.unroute(GAME);
  await howto.getByRole('button', { name: 'Try again' }).click();
  await expect(howto).toContainText('How to play Boom Party');
  await start(g); await drawn(g);
  forgive(g);
});

test('a page older than the server is asked to reload', async ({ visit }) => {
  const g = await visit();
  await create(g);
  await g.page.route(GAME, r => r.fulfill({ status: 404, body: 'Not found' }));
  await pick(g, 'Boom Party'); await start(g);
  await expect(loading(g)).toContainText('Game Night may have been updated.');
  forgive(g);
  await g.page.unroute(GAME);
  await g.page.locator('#stage').getByRole('button', { name: 'Reload page' }).click();
  await expect(g.page.locator('#room')).toHaveValue(g.code);
  g.last = null;
  await g.page.locator('#enter').click();
  await told(g, () => g.last, 'back in the match'); await drawn(g);
});

test('half of a game that did not arrive can be tried again too', async ({ visit }) => {
  const g = await visit('Field', { viewport: { width: 500, height: 350 } });
  await create(g);
  await g.page.route(/arena-/, r => r.abort());
  await pick(g, 'Saturday Field');
  await expect(g.page.locator('#howto')).toContainText('How to play Saturday Field');
  await start(g);
  await expect(g.page.locator('#stage')).toContainText('The field didn’t load. Check your connection.');
  await g.page.unroute(/arena-/);
  await g.page.locator('#stage').getByRole('button', { name: 'Try again' }).click();
  await drawn(g);
  forgive(g);
});
