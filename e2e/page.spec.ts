// How the page itself behaves around a game: keys, focus, loading and updates.
import { create, drawn, endMatch, expect, join, pad, painted, pick, start, test, told, watch, type Guest } from './kit.ts';

const GAME = /\/assets\/boom-party-.*\.js$/;
const offline = (g: Guest) => { const all = g.problems.splice(0); expect(all.every(p => /Failed to load resource|Failed to fetch|TypeError/.test(p)), all.join()).toBe(true); };
const play = async (g: Guest) => { await told(g, () => ['play', 'race'].includes(g.last?.view.phase), 'under way', 40_000); };
/** Down again without having come up, which is how a held key repeats. */
const repeat = async (g: Guest, key: string, n = 6) => { for (let i = 0; i < n; i++) { await g.page.keyboard.down(key); await g.page.waitForTimeout(40); } };
const steers = (g: Guest) => g.inputs.some((i: any) => i.dx === 1);

test('a key held since before the match, or through a dropped connection, still counts', async ({ visit }) => {
  const g = await visit();
  await create(g); await pick(g, 'Boom Party');
  await g.page.keyboard.down('KeyD');
  await start(g); await play(g);
  g.inputs.length = 0;
  await repeat(g, 'KeyD');
  await expect.poll(() => steers(g)).toBe(true);
  const { sock } = g;
  await g.page.evaluate(() => (window as any).dropAll());
  await told(g, () => g.sock !== sock, 'trying again'); g.last = null;
  await told(g, () => g.last, 'back'); await g.page.waitForTimeout(200); g.inputs.length = 0;
  await repeat(g, 'KeyD');
  await expect.poll(() => steers(g)).toBe(true);
  await g.page.keyboard.up('KeyD'); await g.page.waitForTimeout(150); g.inputs.length = 0;
  await g.page.waitForTimeout(200);
  expect(steers(g)).toBe(false);
});

const taunts = (g: Guest) => g.inputs.filter((i: any) => i.a === 'taunt').length;
test('a repeating key does not press its button again, nor does a page button keep the keys', async ({ visit }) => {
  const g = await visit();
  await create(g); await pick(g, 'Divot Derby'); await start(g); await play(g);
  await repeat(g, 'Digit1');
  await expect.poll(() => taunts(g)).toBe(1);
  await g.page.keyboard.up('Digit1');
  const b = g.page.locator('.dd-taunts button').first();
  await b.focus();
  await g.page.keyboard.press('Enter');
  await expect.poll(() => taunts(g)).toBe(2);
  await expect(b).not.toBeFocused();
  for (let i = 0; i < 3; i++) await g.page.keyboard.press('Space', { delay: 60 });
  expect(taunts(g)).toBe(2);
  await told(g, () => g.last!.view.players[0].strokes > 0 || g.inputs.some((i: any) => i.a === 'shot'), 'Space putted');
});
test('a game that is all menus leaves the focus on what was pressed', async ({ visit }) => {
  const g = await visit(), other = await visit('Other');
  await join(other, await create(g)); await pick(g, 'Chess Club'); await start(g, [g, other]);
  const ready = g.page.locator('#stage .cc-ready');
  await ready.focus(); await g.page.keyboard.press('Enter');
  await expect(ready).toHaveText('Not ready');
  await expect(ready).toBeFocused();
});

test('a stick steers while the D-pad is pressed up', async ({ visit }) => {
  const g = await visit('Pad', { pad: true });
  await create(g); await pick(g, 'Repo Derby'); await start(g); await play(g);
  g.inputs.length = 0;
  await pad(g, ['up'], 300, [0.6, 0]);
  await expect.poll(() => g.inputs.some((i: any) => i.dx > 0.3 && i.dx < 1)).toBe(true);
});

test('how to play turns up once the match has brought the game', async ({ visit }) => {
  const g = await visit();
  await create(g);
  await g.page.route(GAME, r => r.abort());
  await pick(g, 'Boom Party');
  await expect(g.page.locator('#howto')).toContainText('didn’t load');
  await g.page.unroute(GAME);
  await start(g); await drawn(g);
  await endMatch(g);
  await expect(g.page.locator('#howto')).toContainText('How to play Boom Party');
  await expect(g.page.locator('#howto')).not.toContainText('didn’t load');
  offline(g);
});
test('a controller can try again when a game didn’t load for the match', async ({ visit }) => {
  const g = await visit('Pad', { pad: true });
  await create(g);
  await g.page.route(GAME, r => r.abort());
  await pick(g, 'Boom Party');
  await start(g);
  const again = g.page.locator('#stage').getByRole('button', { name: 'Try again' });
  await expect(again).toBeVisible();
  await g.page.unroute(GAME);
  await pad(g, ['A'], 120);
  await expect(again).toBeFocused();
  await pad(g, ['A'], 120);
  await drawn(g);
  offline(g);
});

test('what happened while a game loaded is not all told at once', async ({ visit }) => {
  const host = await visit('Host'), late = await visit('Late');
  let go = () => {};
  const held = new Promise<void>(done => { go = done; });
  await join(late, await create(host));
  await late.page.route(/\/assets\/divot-derby-.*\.js$/, async r => { await held; await r.continue(); });
  await pick(host, 'Divot Derby'); await start(host, [host, late]); await play(host);
  for (let i = 0; i < 4; i++) { await host.page.keyboard.press('Digit1'); await host.page.waitForTimeout(400); }
  await late.page.evaluate(() => {
    // Each sound effect has one of these of its own.
    const w = window as any, make = AudioContext.prototype.createStereoPanner;
    w.sounds = 0;
    AudioContext.prototype.createStereoPanner = function () { w.sounds++; return make.call(this); };
  });
  await host.page.waitForTimeout(400);
  expect(late.views).toBeLessThan(290); // all of it was held
  go();
  await drawn(late);
  expect(await late.page.evaluate(() => (window as any).sounds)).toBeLessThan(2);
  await host.page.keyboard.press('Digit1');
  await expect.poll(() => late.page.evaluate(() => (window as any).sounds)).toBeGreaterThan(0);
});

test('nothing on the page is written again without having changed', async ({ visit }) => {
  const g = await visit();
  await create(g); await pick(g, 'Chess Club'); await start(g);
  const ready = g.page.locator('#stage').getByRole('button', { name: /^Ready$/ });
  for (let i = 0; i < 5 && g.last!.view.phase === 'seat'; i++) { await ready.press('Enter').catch(() => {}); await g.page.waitForTimeout(400); }
  await told(g, () => g.last!.view.phase === 'play', 'under way', 40_000);
  await g.page.waitForTimeout(600);
  const again = await g.page.evaluate(() => new Promise<string[]>(done => {
    const all: string[] = [], o = new MutationObserver(list => {
      for (const m of list) if (m.type === 'attributes' && m.oldValue === (m.target as Element).getAttribute(m.attributeName!)) all.push(`${(m.target as Element).className} ${m.attributeName}`);
    });
    o.observe(document.getElementById('stage')!, { subtree: true, attributes: true, attributeOldValue: true });
    setTimeout(() => { o.disconnect(); done([...new Set(all)]); }, 1500);
  }));
  expect(again).toEqual([]);
});

/** Makes what the server says about its build be something else. */
const says = (g: Guest) => g.ctx.addInitScript(() => {
  const real = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(WebSocket.prototype), 'onmessage')!; // under the one that can be dropped
  Object.defineProperty(WebSocket.prototype, 'onmessage', { configurable: true, get: real.get, set(f) {
    real.set!.call(this, (e: MessageEvent) => {
      const build = localStorage.getItem('e2e-build'), m = JSON.parse(e.data);
      f(build && ['joined', 'watching', 'waiting'].includes(m.t) ? { data: JSON.stringify({ ...m, build }) } : e);
    });
  } });
  (window as any).loads = +(sessionStorage.getItem('e2e-loads') ?? 0) + 1;
  sessionStorage.setItem('e2e-loads', (window as any).loads);
});
const update = (g: Guest, build: string) => g.page.evaluate(b => localStorage.setItem('e2e-build', b), build);
const loads = (g: Guest) => g.page.evaluate(() => (window as any).loads).catch(() => 0);
const bar = (g: Guest) => g.page.locator('#update');
const drop = async (g: Guest) => { g.room = null; await g.page.evaluate(() => (window as any).dropAll()); await told(g, () => g.room, 'back'); };

test('a page older than the server reloads itself in the lobby, once, into the same room', async ({ visit }) => {
  const g = await visit('Old'), other = await visit('Other');
  await says(g);
  await join(other, await create(g));
  const id = g.id, code = g.code, was = await loads(g);
  await expect(bar(g)).toBeHidden();
  await update(g, 'newer');
  await drop(g);
  await expect.poll(() => loads(g)).toBe(was + 1);
  await expect(g.page.locator('body')).toHaveAttribute('data-screen', 'lobby');
  expect([g.id, g.code]).toEqual([id, code]);
  // It is still the old page, and doesn't go round in circles.
  await expect(bar(g)).toContainText('The game was updated. Reload to keep playing.');
  await g.page.waitForTimeout(1500);
  expect(await loads(g)).toBe(was + 1);
  // Any time it is asked to.
  await bar(g).getByRole('button', { name: 'Reload' }).click();
  await expect.poll(() => loads(g)).toBe(was + 2);
  await expect(g.page.locator('body')).toHaveAttribute('data-screen', 'lobby');
  expect(g.id).toBe(id);
});
test('in a match it only says so, and a key, a controller or a finger reloads', async ({ visit }) => {
  for (const how of ['keys', 'pad', 'touch'] as const) {
    const g = await visit(how, { pad: how === 'pad', hasTouch: how === 'touch', isMobile: how === 'touch', viewport: { width: 420, height: 760 } });
    await says(g);
    await create(g); await pick(g, 'Boom Party'); await start(g); await play(g);
    await update(g, 'newer');
    const id = g.id, was = await loads(g);
    await drop(g);
    await expect(bar(g)).toContainText('The game was updated');
    await drawn(g);
    if (how === 'pad') { await pad(g, ['A'], 120); await pad(g, ['A'], 120); }
    expect(await loads(g)).toBe(was);
    g.last = null;
    const b = bar(g).getByRole('button', { name: 'Reload' });
    if (how === 'keys') await b.press('Enter'); else if (how === 'touch') await b.tap(); else await pad(g, ['menu'], 120).catch(() => {}); // the page goes away under it
    await expect.poll(() => loads(g)).toBe(was + 1);
    await told(g, () => g.last, 'back in the match'); expect(g.id).toBe(id);
    await drawn(g);
  }
});
test('a spectator comes back as one', async ({ visit }) => {
  const host = await visit('Host'), fan = await visit('Fan');
  await says(fan);
  await create(host); await watch(fan, host.code);
  const was = await loads(fan);
  await update(fan, 'newer'); await drop(fan);
  await expect.poll(() => loads(fan)).toBe(was + 1);
  await expect(fan.page.locator('body')).toHaveAttribute('data-watching', '');
  await told(host, () => host.room!.spectators === 1 && host.room!.players.length === 1, 'still watching');
});

test('a field that isn’t drawn is taken for a blank screen', async ({ visit }) => {
  const g = await visit('Field', { viewport: { width: 500, height: 350 } });
  await g.ctx.addInitScript(() => {
    const draw = WebGL2RenderingContext.prototype;
    for (const f of ['drawElements', 'drawElementsInstanced', 'drawArrays'] as const) { const real = draw[f] as any; (draw as any)[f] = function (...a: unknown[]) { if (!(window as any).blank) real.apply(this, a); }; }
  });
  await create(g); await pick(g, 'Saturday Field'); await start(g); await drawn(g);
  await g.page.evaluate(() => { (window as any).blank = true; });
  await expect.poll(() => painted(g), { timeout: 30_000 }).toBeLessThan(4);
  await g.page.evaluate(() => { (window as any).blank = false; document.querySelector<HTMLElement>('#stage canvas')!.style.opacity = '0'; });
  expect(await painted(g)).toBe(0);
});
