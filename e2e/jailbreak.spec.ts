// What JailBreak can't be won without, on each device: looking, using things, and working its shops and inventory.
import { CROPS } from '../games/jailbreak/level.ts';
import { colors, create, expect, finger, pad, painted, pick, start, test, told, until, type Guest } from './kit.ts';

const me = (g: Guest) => g.last!.view.players.find((p: any) => p.id === g.id);
const sent = (g: Guest) => g.inputs as any[];
const panel = (g: Guest) => g.page.locator('.ld-panel');
async function play(g: Guest) {
  await create(g); await pick(g, 'JailBreak'); await start(g);
  await told(g, () => g.last?.view.phase === 'play', 'the match is going', 40_000);
  await expect.poll(() => painted(g), { timeout: 60_000 }).toBeGreaterThan(8);
}
/** The Trader is straight ahead of where everyone wakes up. */
async function toTrader(g: Guest) {
  await g.page.keyboard.down('KeyW');
  await told(g, () => me(g).y < 39.6, 'walked to the Trader');
  await g.page.keyboard.up('KeyW');
  await told(g, () => sent(g).at(-1).dy === 0, 'stopped');
}

test('JailBreak: a shop button works however long it is held, and keys are left to the browser', async ({ visit }) => {
  const g = await visit();
  await play(g); await toTrader(g);
  await g.page.keyboard.press('KeyF', { delay: 120 });
  await expect(panel(g)).toContainText('Trader');
  for (const ms of [20, 300, 700]) {
    const b = (await g.page.locator('.ld-buy').first().boundingBox())!;
    g.inputs.length = 0;
    await g.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await g.page.mouse.down(); await g.page.waitForTimeout(ms); await g.page.mouse.up();
    await told(g, () => sent(g).filter(k => k.deal).length === 1, `one deal for a click held ${ms} ms`);
  }
  await g.page.keyboard.press('KeyE');
  await expect(panel(g)).toBeHidden();
  await g.page.keyboard.press('Meta+KeyE'); await g.page.keyboard.press('Control+KeyE');
  await g.page.waitForTimeout(200);
  await expect(panel(g)).toBeHidden();
  // The inventory: click one slot and then another, then drag it back.
  await g.page.keyboard.press('KeyE');
  const slot = (n: number) => g.page.locator(`[data-focus=slot${n}]`);
  await slot(0).click(); await slot(20).click();
  await told(g, () => !g.last!.own.inv[0] && g.last!.own.inv[20], 'moved');
  await slot(20).dragTo(slot(3));
  await told(g, () => !g.last!.own.inv[20] && g.last!.own.inv[3], 'dragged');
  await slot(3).hover(); await g.page.keyboard.press('Digit1');
  await told(g, () => g.last!.own.inv[0], 'sent to the hotbar');
  await g.page.keyboard.press('Escape');
  await expect(panel(g)).toBeHidden();
});

test('JailBreak: a controller can trade and move things', async ({ visit }) => {
  const g = await visit('Host', { pad: true });
  await play(g);
  await until(g, () => me(g).y < 39.6, () => pad(g, [], 200, [0, -1]));
  await pad(g, ['RT'], 200);
  await expect(panel(g)).toContainText('Trader');
  await expect(g.page.locator('[data-focus=offer0]')).toBeFocused();
  g.inputs.length = 0;
  await pad(g, ['down'], 120); await pad(g, ['down'], 120);
  await expect(g.page.locator('[data-focus=offer2]')).toBeFocused();
  await pad(g, ['A'], 120);
  await told(g, () => sent(g).some(k => k.deal === 3), 'asked for the third offer');
  await pad(g, ['B'], 120);
  await expect(panel(g)).toBeHidden();
  await pad(g, ['Y'], 120);
  const slot = (n: number) => g.page.locator(`[data-focus=slot${n}]`);
  await slot(0).focus(); await pad(g, ['A'], 120);
  await pad(g, ['right'], 120); await pad(g, ['A'], 120);
  await told(g, () => !g.last!.own.inv[0] && g.last!.own.inv[1], 'moved');
  expect(sent(g).some(k => k.jump), 'A in a menu doesn’t jump').toBe(false);
});

for (const viewport of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) test(`JailBreak: wheat can be harvested and slots picked by touch, ${viewport.width} wide`, async ({ visit }) => {
  const g = await visit('Host', { hasTouch: true, isMobile: true, viewport });
  await play(g);
  const face = async (yaw: number, pitch: number) => {
    for (let i = 0; i < 25; i++) {
      const k = sent(g).at(-1), dx = -(yaw - k.look) / 0.0065, dy = (pitch - k.pitch) / 0.0065;
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      const r = (await g.page.locator('#stage').boundingBox())!, lim = (v: number, m: number) => Math.max(-m, Math.min(m, v));
      await finger(g, [0.45, 0.3], [0.45 + lim(dx, 100) / r.width, 0.3 + lim(dy, 50) / r.height], 60);
      await g.page.waitForTimeout(80);
    }
    throw new Error(`couldn’t look there: ${JSON.stringify(sent(g).at(-1))}`);
  };
  const walk = (ok: () => boolean) => until(g, ok, () => finger(g, [0.15, 0.75], [0.15, 0.62], 120));
  await walk(() => me(g).y < 42.6);
  await face(Math.PI / 2, 0.6);
  await walk(() => me(g).x > 21.6);
  const at = me(g), far = (c: { x: number; y: number }) => Math.hypot(c.x - at.x, c.y - at.y);
  const crop = CROPS.filter(c => far(c) > 1.2).sort((a, b) => far(a) - far(b))[0];
  await face(Math.atan2(crop.x - at.x, crop.y - at.y), Math.atan2(1.3, far(crop)));
  await until(g, s => s.own.inv.some((x: any) => x?.[0] === 3), () => g.page.locator('.ld-pads > *').first().tap());
  await g.page.screenshot({ path: `node_modules/.cache/jailbreak-${viewport.width}.png` });
  await g.page.locator('.ld-hotbar .ld-slot').nth(4).tap();
  await told(g, () => sent(g).at(-1).slot === 4, 'picked a slot');
  // Nothing on screen lies over anything else there is to press.
  const boxes = await Promise.all([...await g.page.locator('.ld-pads > *').all(), g.page.locator('.ld-hotbar'), g.page.locator('.ld-hud')].map(async e => (await e.boundingBox())!));
  for (const [i, a] of boxes.entries()) {
    expect(a.x >= 0 && a.x + a.width <= viewport.width, 'on the screen').toBe(true);
    for (const b of boxes.slice(i + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, 'apart').toBe(true);
  }
  await g.page.locator('.ld-pads > *').nth(3).tap();
  await expect(panel(g)).toBeVisible();
  await g.page.locator('[data-focus=slot0]').tap(); await g.page.locator('[data-focus=slot20]').tap();
  await told(g, () => g.last!.own.inv[20], 'moved by touch');
  await g.page.locator('.ld-close').tap();
  await expect(panel(g)).toBeHidden();
  expect(await colors(g.page.locator('#stage'))).toBeGreaterThan(8);
});
