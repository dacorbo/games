import { expect, test } from './kit.ts';

type Ed = { sel: number[]; level: { pieces: { piece: string; x: number; z: number; y?: number }[] }; hands: { grabbing: boolean }; placing: unknown; select(s: number[]): void; history: { canUndo: boolean } };
const ed = <T>(page: import('@playwright/test').Page, f: (e: Ed) => T) => page.evaluate(`(${f})(window.levelEditor)`) as Promise<T>;

test('the level editor: a marquee, a grab, the trackpad and the library, in the plan and in 3D', async ({ visit }) => {
  const { page } = await visit();
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/?edit');
  const card = page.locator('.pe-card', { hasText: 'Cottage' });
  await expect(page.locator('.pe-card img')).toHaveCount(117, { timeout: 60_000 });
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/plan.png' });
  for (const view of ['Plan', '3D']) {
    await page.getByRole('button', { name: view, exact: true }).click();
    const c = page.locator('.pe-main canvas');
    await expect(c).toBeVisible();
    if (view === '3D') await page.waitForFunction('!!window.preview3d?.world', null, { timeout: 60_000 });
    if (view === '3D') await expect(page.locator('.pe-baking')).toHaveCount(0, { timeout: 60_000 });
    const b = (await c.boundingBox())!, at = (fx: number, fy: number) => [b.x + b.width * fx, b.y + b.height * fy] as const;
    await ed(page, e => e.select([]));
    const drag = async (from: readonly [number, number], to: readonly [number, number]) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 6 }); await page.mouse.up(); };
    await drag(at(0.3, 0.3), at(0.6, 0.6));
    const some = await ed(page, e => e.sel.length), all = await ed(page, e => e.level.pieces.length);
    expect(some).toBeGreaterThan(3); expect(some).toBeLessThan(all);
    await page.keyboard.down('Shift'); await drag(at(0.6, 0.3), at(0.75, 0.6)); await page.keyboard.up('Shift');
    expect(await ed(page, e => e.sel.length)).toBeGreaterThan(some);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/sel-${view}.png` });
    await page.keyboard.down('Control'); await drag(at(0.05, 0.15), at(0.95, 0.9)); await page.keyboard.up('Control');
    expect(await ed(page, e => e.sel.length)).toBeLessThan(some);

    // G: cancelled, it goes back; clicked, it stays and is one step.
    await ed(page, e => e.select([e.level.pieces.findIndex(p => p.piece === 'cottage')]));
    const where = () => ed(page, e => { const p = e.level.pieces[e.sel[0]]; return [p.x, p.z, p.y ?? null]; });
    const was = await where();
    await page.mouse.move(...at(0.5, 0.5)); await page.keyboard.press('g'); await page.mouse.move(...at(0.55, 0.55), { steps: 4 });
    expect(await where()).not.toEqual(was);
    await page.keyboard.press('Escape');
    expect(await where()).toEqual(was);
    await page.keyboard.press('g'); await page.keyboard.press('x'); await page.mouse.move(...at(0.6, 0.6), { steps: 4 }); await page.mouse.click(...at(0.6, 0.6));
    const now = await where();
    expect(now[0]).not.toBe(was[0]); expect(now[1]).toBe(was[1]);
    if (view === '3D') { await page.keyboard.press('g'); await page.keyboard.press('z'); await page.mouse.move(...at(0.6, 0.5), { steps: 4 }); await page.keyboard.press('Enter'); expect((await where())[2]).toBeGreaterThan(0); await page.keyboard.press('Control+z'); }
    await page.keyboard.press('Control+z');
    expect((await ed(page, e => e.level.pieces.find(p => p.piece === 'cottage')!)).x).toBe(was[0]);

    // Shift+D then Esc leaves no copy.
    await ed(page, e => e.select([0])); await page.keyboard.press('Shift+D'); await page.keyboard.press('Escape');
    expect(await ed(page, e => e.level.pieces.length)).toBe(all);

    // From the library.
    await card.first().click(); await page.mouse.click(...at(0.5, 0.45));
    expect(await ed(page, e => e.level.pieces.at(-1)!.piece)).toBe('cottage');
    expect(await ed(page, e => e.level.pieces.length)).toBe(all + 1);
    await page.keyboard.press('Control+z');

    if (view === '3D') {
      await page.mouse.move(...at(0.5, 0.5));
      const eye = () => page.evaluate('({ ...window.preview3d.eye })') as Promise<{ yaw: number; el: number; dist: number; x: number }>;
      const a = await eye();
      // Fingers moving right scroll by less than nothing, and turn the level as dragging right does.
      await page.mouse.wheel(-40, 0); await page.waitForTimeout(300);
      const z = await eye();
      expect(z.yaw).toBeLessThan(a.yaw);
      await page.mouse.move(...at(0.5, 0.5)); await page.mouse.down({ button: 'middle' }); await page.mouse.move(...at(0.55, 0.5), { steps: 4 }); await page.mouse.up({ button: 'middle' });
      expect((await eye()).yaw).toBeLessThan(z.yaw);
    }
  }
  await page.mouse.move(700, 400);
  await page.keyboard.press('t'); await page.keyboard.press('n');
  await expect(page.locator('.pe-list')).toHaveCount(0); await expect(page.locator('.pe-inspector')).toHaveCount(0);
  await page.locator('.pe-library .pe-fold').click();
  await expect(page.locator('.pe-cards')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/shut.png' });
  await page.reload();
  await expect(page.locator('.pe-left.pe-shut')).toBeVisible(); await expect(page.locator('.pe-cards')).toHaveCount(0);
});
