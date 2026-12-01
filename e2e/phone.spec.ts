import { create, endMatch, expect, pick, start, test, told, type Guest } from './kit.ts';

const insets = async (g: Guest, o: Record<string, number>) => { const c = await g.ctx.newCDPSession(g.page); await c.send('Emulation.setSafeAreaInsetsOverride' as any, { insets: o } as any); };
const box = async (g: Guest, at: string) => { const r = (await g.page.locator(at).first().boundingBox())!; return { at, l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height }; };

for (const [width, height, notch] of [[874, 290, 62], [874, 402, 62], [667, 240, 0]]) test(`Hung Out to Dry fills a ${width}x${height} phone and nothing covers anything`, async ({ visit }, info) => {
  test.slow();
  const g = await visit('Wilhelmina Long', { viewport: { width, height }, hasTouch: true, isMobile: true });
  await create(g); await insets(g, { left: notch, right: notch, bottom: notch && 21 });
  await pick(g, 'Hung Out to Dry'); await start(g);
  await told(g, () => g.last?.view.phase === 'play', 'playing', 60_000);
  await expect(g.page.locator('.hd-fuel')).toBeVisible({ timeout: 60_000 });
  expect(await box(g, '.hd-box canvas')).toMatchObject({ l: 0, t: 0, r: width, b: height });
  await g.page.locator('.hd-gear').tap(); await expect(g.page.locator('#leave')).toBeVisible();
  await g.page.screenshot({ path: info.outputPath('open.png') });
  for (const id of ['#leave', '#endmatch', '#sound', '#share']) await expect(g.page.locator(id)).toBeInViewport({ ratio: 0.99 });
  await g.page.locator('.hd-gear').tap(); await expect(g.page.locator('#leave')).toBeHidden();
  // In the call, the microphone can still be reached.
  await g.page.locator('.hd-gear').tap(); await g.page.locator('#call').tap(); await expect(g.page.locator('#mic')).toBeVisible();
  for (const id of ['#leave', '#hangup', '#endmatch']) await expect(g.page.locator(id)).toBeInViewport({ ratio: 0.99 });
  await g.page.locator('.hd-gear').tap();
  const all = []; for (const at of ['.hd-line', '.hd-fuel', '.hd-board', '.hd-gear', '#mic', '.kit-stick .stick', '.hd-boost', '.hd-fire', '.hd-roll']) all.push(await box(g, at));
  await g.page.screenshot({ path: info.outputPath('play.png') });
  for (const [i, a] of all.entries()) {
    expect.soft(a.l >= notch && a.r <= width - notch && a.t >= 0 && a.b <= height, `${a.at} is clear of the notch`).toBe(true);
    for (const b of all.slice(i + 1)) expect.soft(a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b, `${a.at} over ${b.at}`).toBe(false);
  }
  await g.page.locator('.hd-gear').tap(); await endMatch(g);
});

test('an iPhone is told once how to lose the browser bars, and only outside the Home Screen', async ({ visit }, info) => {
  const iPhone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)', viewport: { width: 402, height: 812 }, hasTouch: true, isMobile: true }, tip = (g: Guest) => g.page.locator('#hometip');
  const g = await visit('Phone', iPhone);
  await create(g); await insets(g, { bottom: 34 });
  await expect(tip(g)).toBeVisible();
  expect((await box(g, '#lobby')).b).toBe(812);
  await g.page.screenshot({ path: info.outputPath('lobby.png') });
  await tip(g).getByRole('button').tap(); await expect(tip(g)).toHaveCount(0);
  await g.page.reload(); await create(g); await expect(tip(g)).toHaveCount(0);
  const home = await visit('Home', iPhone);
  await home.page.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); });
  await create(home); await expect(tip(home)).toHaveCount(0);
});

test('a player with a touch screen can go full screen, and leaving the room ends it', async ({ visit }) => {
  const g = await visit('Tablet', { viewport: { width: 1000, height: 700 }, hasTouch: true, isMobile: true });
  await create(g);
  await g.page.locator('#full').tap(); await expect.poll(() => g.page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await g.page.locator('#leave').tap(); await expect.poll(() => g.page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  const desk = await visit('Desk'); await create(desk); await expect(desk.page.locator('#full')).toBeHidden();
});
