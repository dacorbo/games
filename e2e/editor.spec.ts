import { expect, test } from './kit.ts';

type Ed = { sel: number[]; level: { pieces: { piece: string; x: number; z: number; y?: number }[] }; hands: { grabbing: boolean }; placing: unknown; select(s: number[]): void; history: { canUndo: boolean } };
const ed = <T>(page: import('@playwright/test').Page, f: (e: Ed) => T) => page.evaluate(`(${f})(window.levelEditor)`) as Promise<T>;

test('the level editor: a marquee, a grab, the trackpad and the library, in the plan and in 3D', async ({ visit }) => {
  const { page } = await visit();
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/?edit');
  const card = page.locator('.pe-card', { hasText: 'Cottage' });
  await expect(page.locator('.pe-card img')).toHaveCount(118, { timeout: 60_000 });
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

for (const [way, width, height] of [['landscape', 1180, 820], ['portrait', 820, 1180]] as const) test(`the level editor by touch, ${way}`, async ({ visit }) => {
  const { page, ctx } = await visit('Finger', { hasTouch: true, isMobile: true, viewport: { width, height } });
  await page.goto('/?edit');
  await expect(page.locator('.pe-tbar')).toBeVisible();
  const cdp = await ctx.newCDPSession(page);
  type P = readonly [number, number];
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ps: P[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ps.map(([x, y], id) => ({ x, y, id })) });
  const drag = async (...fingers: [P, P][]) => {
    for (let n = 1; n <= fingers.length; n++) await send('touchStart', fingers.slice(0, n).map(f => f[0]));
    for (let s = 1; s <= 6; s++) await send('touchMove', fingers.map(([a, b]) => [a[0] + (b[0] - a[0]) * s / 6, a[1] + (b[1] - a[1]) * s / 6]));
    await send('touchEnd', []);
  };
  const shot = (n: string) => process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/touch-${way}-${n}.png` }) : null;
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  // Start from a map with nothing but a cottage near the middle, so every tap is known.
  await page.evaluate(`(() => { const e = window.levelEditor; e.load({ name: 'T', w: 60, d: 60, pieces: [{ piece: 'cottage', x: 0, z: 0 }, { piece: 'hill-zone', x: 20, z: 20 }] }); e.rebuild(); })()`);
  for (const view of ['Plan', '3D']) {
    await btn(view).tap();
    const c = page.locator('.pe-main canvas');
    await expect(c).toBeVisible();
    if (view === '3D') { await page.waitForFunction('!!window.preview3d?.world', null, { timeout: 60_000 }); await expect(page.locator('.pe-baking')).toHaveCount(0, { timeout: 60_000 }); await btn('Overview').tap(); }
    const b = (await c.boundingBox())!, at = (fx: number, fy: number): P => [b.x + b.width * fx, b.y + b.height * fy];
    const eye = () => page.evaluate(view === '3D' ? '({ ...window.preview3d.eye })' : '(({ x, z, scale }) => ({ x, z, scale }))(window.levelEditor.plan)') as Promise<Record<string, number>>;
    const pieces = () => ed(page, e => e.level.pieces.map(p => [p.piece, p.x, p.z, p.y ?? null] as const));
    const tap = async (p: P) => { await send('touchStart', [p]); await send('touchEnd', []); };
    await ed(page, e => e.select([]));
    const mid: P = view === 'Plan' ? await page.evaluate(`(() => { const p = window.levelEditor.plan, r = p.canvas.getBoundingClientRect(), [x, y] = p.toScreen(0, 0); return [x + r.left, y + r.top]; })()`) as P : at(0.5, 0.5);
    const off = (p: P, x: number, y: number): P => [p[0] + x, p[1] + y];
    const before = await pieces(), e0 = await eye();

    // One finger off the selection looks about and moves nothing.
    await drag([at(0.15, 0.4), at(0.3, 0.45)]);
    const e1 = await eye();
    expect(e1).not.toEqual(e0); expect(await pieces()).toEqual(before); expect(await ed(page, e => e.sel)).toEqual([]);
    await drag([at(0.3, 0.45), at(0.15, 0.4)]);
    // Tap selects. Dragging what is selected moves it, as one step.
    await tap(mid);
    expect(await ed(page, e => e.sel)).toEqual([0]);
    await shot(view + '-sel');
    await drag([mid, off(mid, 40, 0)]);
    const moved = await pieces();
    expect(moved[0][1]).toBeGreaterThan(1);
    expect(await ed(page, e => e.hands.grabbing)).toBe(false);
    await btn('Undo').tap();
    expect(await pieces()).toEqual(before);
    // Keeping to one way.
    await btn('Drag it north and south only').tap(); await drag([mid, off(mid, 40, 40)]);
    expect((await pieces())[0][1]).toBe(0); expect((await pieces())[0][2]).toBeGreaterThan(0);
    await btn('Undo').tap();
    if (view === '3D') { await btn('Drag it up and down').tap(); await drag([mid, off(mid, 0, -40)]); expect((await pieces())[0][3]).toBeGreaterThan(0); await btn('Undo').tap(); }
    await btn('Drag the selection any way').tap();
    // A second finger calls a move off, and pinches instead.
    await send('touchStart', [mid]); await send('touchMove', [off(mid, 40, 0)]);
    expect(await pieces()).not.toEqual(before);
    const e2 = await eye();
    await send('touchStart', [off(mid, 40, 0), off(mid, 100, 0)]); await send('touchMove', [off(mid, 0, 0), off(mid, 140, 0)]); await send('touchEnd', []);
    expect(await pieces()).toEqual(before);
    const e3 = await eye();
    if (view === '3D') expect(e3.dist).toBeLessThan(e2.dist); else expect(e3.scale).toBeGreaterThan(e2.scale);
    if (view === '3D') await btn('Overview').tap(); else await btn('Fit').tap();
    // Nudge, turn, copy, delete.
    await btn('Nudge east').tap(); expect((await pieces())[0][1]).toBeCloseTo(0.1); await btn('Undo').tap();
    await btn('Copy the selection').tap(); expect(await pieces()).toHaveLength(3);
    await btn('Delete the selection').tap(); expect(await pieces()).toHaveLength(2);
    // A box, then more, then nothing.
    await btn('Box').tap(); await drag([at(0.02, 0.2), at(0.98, 0.8)]);
    expect((await ed(page, e => e.sel)).length).toBeGreaterThan(0);
    await btn('Select nothing').tap();
    await btn('Select more').tap(); await tap(mid); expect(await ed(page, e => e.sel)).toContain(0); await tap(mid); expect(await ed(page, e => e.sel)).not.toContain(0); await btn('Select more').tap();
    // From the library: dragging looks about, a tap puts it down.
    await page.locator('.pe-card', { hasText: 'Cottage' }).first().tap();
    await shot(view + '-place');
    await drag([at(0.3, 0.5), at(0.35, 0.5)]); expect(await pieces()).toHaveLength(2); await drag([at(0.35, 0.5), at(0.3, 0.5)]);
    await tap(at(0.4, 0.6)); expect(await pieces()).toHaveLength(3); expect(await ed(page, e => e.placing)).toBe(null);
    await btn('Undo').tap();
    const wide = await page.evaluate('document.documentElement.scrollWidth'); expect(wide).toBe(width);
    // Everything can be reached and pressed, with the bar at its fullest.
    await ed(page, e => e.select([0])); await expect(btn('Delete the selection')).toBeVisible();
    const boxes = await page.locator('.pe-top button, .pe-top select, .pe-tbar button, .pe-planbar button').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return { what: e.textContent, ok: r.left >= 0 && r.right <= innerWidth && r.height >= 38 && (document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) === e || e.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2))) || (e as HTMLButtonElement).disabled }; }));
    expect(boxes.filter(b => !b.ok)).toEqual([]);
    if (view === '3D') {
      await ed(page, e => e.select([])); await btn('Walk').tap();
      await expect(page.locator('.pe-zone.move')).toBeVisible(); await expect(page.locator('.pe-tbar')).toBeHidden();
      const body = () => page.evaluate('({ x: preview3d.body.x, z: preview3d.body.z, yaw: preview3d.input.yaw })') as Promise<{ x: number; z: number; yaw: number }>;
      const w0 = await body();
      await send('touchStart', [at(0.15, 0.6)]); await send('touchMove', [at(0.15, 0.75)]); await page.waitForTimeout(700); await shot('walk'); await send('touchEnd', []);
      const w1 = await body(); expect(Math.hypot(w1.x - w0.x, w1.z - w0.z)).toBeGreaterThan(0.5);
      await drag([at(0.6, 0.4), at(0.7, 0.4)]); expect((await body()).yaw).not.toBe(w1.yaw);
      await btn('Look round').tap(); await expect(page.locator('.pe-tbar')).toBeVisible();
    }
  }
  await btn('Plan').tap();
  // Panels, unfolded one after the other.
  const set = page.locator('.pe-right .pe-fold'); if (await set.getAttribute('aria-expanded') === 'false') await set.tap();
  await ed(page, e => e.select([0])); await expect(page.locator('.pe-inspector')).toBeVisible(); await shot('settings');
  await page.locator('.pe-left .pe-fold').tap(); await expect(page.locator('.pe-list')).toBeVisible(); await shot('objects');
});
