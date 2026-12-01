// The voice call, between real browsers with a pretend microphone that beeps.
import { create, drawn, endMatch, expect, join, pick, start, test, told, type Guest } from './kit.ts';

const hearing = (g: Guest) => g.page.evaluate(async () => {
  const w = window as any;
  return Promise.all((w.pcs as RTCPeerConnection[]).filter(p => p.connectionState === 'connected').map(async p => [...(await p.getStats()).values()].find((r: any) => r.type === 'inbound-rtp')?.totalAudioEnergy ?? 0));
});
const listenIn = (g: Guest) => g.page.addInitScript(() => {
  const Real = RTCPeerConnection, all: RTCPeerConnection[] = [];
  (window as any).pcs = all;
  window.RTCPeerConnection = class extends Real { constructor(c?: RTCConfiguration) { super({ ...c, iceServers: [] }); all.push(this); } };
});
/** Sound arrives from this many people, and keeps coming. */
async function hears(g: Guest, n: number) {
  await expect.poll(async () => (await hearing(g)).filter(e => e > 0).length, { message: `${g.name} hears ${n}`, timeout: 30_000 }).toBe(n);
  const before = await hearing(g);
  await expect.poll(async () => (await hearing(g)).every((e, i) => e > before[i]), { message: `${g.name} still hears them`, timeout: 15_000 }).toBe(true);
}
const speaking = (g: Guest, who: Guest) => g.page.locator(`#seats [data-who="${who.id}"][data-speaking]`);

test('a call in the room goes on through games, dropped connections and people coming and going', async ({ visit }) => {
  const a = await visit('Ann'), b = await visit('Bea'), c = await visit('Cal'), all = [a, b, c];
  for (const g of all) await listenIn(g);
  const code = await create(a);
  await join(b, code); await join(c, code);
  for (const g of all) { await expect(g.page.locator('#call')).toBeVisible(); await g.page.locator('#call').click(); }
  for (const g of all) await hears(g, 2);
  await expect(speaking(a, b)).toHaveCount(1); await expect(speaking(a, a)).toHaveCount(1);

  await b.page.keyboard.press('KeyJ');
  await expect(b.page.locator('#mic')).toHaveAttribute('aria-pressed', 'true');
  await expect(a.page.locator(`#seats [data-who="${b.id}"] .talk`)).toHaveClass(/muted/);
  await expect(speaking(a, b)).toHaveCount(0);
  await b.page.locator('#mic').click();

  await pick(a, 'Boom Party'); await start(a, all); await drawn(a);
  for (const g of all) await hears(g, 2);
  await endMatch(a); await a.page.locator('#change').click();
  await pick(a, 'Chess Club'); await start(a, all);
  for (const g of all) await hears(g, 2);
  await endMatch(a);

  const { sock } = b;
  await b.page.evaluate(() => (window as any).dropAll());
  await told(b, () => b.sock !== sock, 'back');
  await expect.poll(() => b.page.locator('.talk:is(.on)').count(), { timeout: 30_000 }).toBeGreaterThan(2);
  for (const g of all) await hears(g, 2);

  await c.page.locator('#hangup').click();
  await expect(c.page.locator('#call')).toBeVisible();
  for (const g of [a, b]) await hears(g, 1);
  expect(await hearing(c)).toEqual([]);
  await c.page.locator('#call').click();
  for (const g of all) await hears(g, 2);
  await c.page.locator('#leave').click();
  for (const g of [a, b]) await hears(g, 1);
});

const output = (g: Guest) => g.page.evaluate(async () => {
  // The newest mixed voice, and whether each person's own <audio> is muted. Chrome's own count of sound received stops for one that is.
  const w = window as any, rms = (n: AnalyserNode) => { const d = new Float32Array(n.fftSize); n.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length); };
  let loudest = 0;
  for (let i = 0; i < 60; i++) { const n = (w.mixed as AnalyserNode[]).at(-1); if (n) loudest = Math.max(loudest, rms(n)); await new Promise(go => setTimeout(go, 30)); }
  return { loudest, muted: (w.sounds as HTMLAudioElement[]).filter(a => a.srcObject).map(a => a.muted) };
});
test('each person has their own volume, kept when they come back and after a reload', async ({ visit }) => {
  const a = await visit('Ann'), b = await visit('Bea'), c = await visit('Cal'), all = [a, b, c];
  for (const g of all) await listenIn(g);
  await a.page.addInitScript(() => {
    const w = window as any, RealAudio = Audio, source = AudioContext.prototype.createMediaStreamSource, connect = AudioNode.prototype.connect as any, voices = new WeakSet<AudioNode>();
    w.sounds = []; w.mixed = [];
    w.Audio = function () { const e = new RealAudio(); w.sounds.push(e); return e; };
    AudioContext.prototype.createMediaStreamSource = function (s) { const n = source.call(this, s); voices.add(n); return n; };
    AudioNode.prototype.connect = function (this: AudioNode, to: any, ...rest: any[]) {
      if (voices.has(this) && to instanceof GainNode) { const tap = this.context.createAnalyser(); connect.call(to, tap); w.mixed.push(tap); }
      return connect.call(this, to, ...rest);
    } as any;
  });
  const code = await create(a);
  await join(b, code); await join(c, code);
  const slider = (g: Guest) => a.page.locator(`#volume [data-voice="${g.id}"]`), sound = a.page.locator('#sound');
  await sound.click(); await expect(a.page.locator('#volume [data-voice]')).toHaveCount(0); await a.page.locator('#closevolume').click();
  for (const g of all) await g.page.locator('#call').click();
  for (const g of all) await hears(g, 2);
  expect(await output(a)).toEqual({ loudest: 0, muted: [false, false] });

  await sound.click();
  await expect(slider(b)).toHaveValue('50'); await expect(slider(a)).toHaveCount(0);
  await slider(b).fill('0');
  expect(await output(a)).toEqual({ loudest: 0, muted: expect.arrayContaining([true, false]) });
  await expect(speaking(a, b)).toHaveCount(1);
  await slider(b).fill('25');
  await expect.poll(async () => (await output(a)).loudest).toBeGreaterThan(0.001);
  const quiet = (await output(a)).loudest;
  await slider(b).fill('100');
  await expect.poll(async () => (await output(a)).loudest).toBeGreaterThan(quiet * 8);
  await expect(slider(c)).toHaveValue('50');

  // Someone leaving or coming back while it is open.
  await b.page.locator('#hangup').click(); await expect(slider(b)).toHaveCount(0);
  await a.page.evaluate(() => { (window as any).mixed.length = 0; });
  await b.page.locator('#call').click(); await expect(slider(b)).toHaveValue('100');
  await expect(speaking(a, b)).toHaveCount(1);
  await expect.poll(async () => (await output(a)).loudest).toBeGreaterThan(quiet * 8);
  await a.page.locator('#closevolume').click();
  await a.page.reload(); await join(a, code);
  await a.page.locator('#call').click();
  await expect.poll(async () => (await output(a)).loudest).toBeGreaterThan(quiet * 8);
  await expect.poll(async () => (await output(a)).muted.filter(m => m).length).toBe(1);
  await sound.click(); await expect(slider(b)).toHaveValue('100'); await expect(slider(c)).toHaveValue('50');
  await a.page.setViewportSize({ width: 360, height: 400 });
  expect(await a.page.locator('#volume').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
});

test('someone without a microphone can still listen', async ({ visit }) => {
  const a = await visit('Ann'), b = await visit('Bea');
  for (const g of [a, b]) await listenIn(g);
  await b.page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotFoundError'); }; });
  await join(b, await create(a));
  // Whoever offers, whether it is the one who can speak or not.
  for (const order of [[a, b], [b, a]]) {
    for (const g of order) await g.page.locator('#call').click();
    await hears(b, 1);
    await expect(b.page.locator('#mic')).toBeDisabled();
    await expect(b.page.locator('#notice')).toContainText('You can hear the call but not speak.');
    await expect(a.page.locator(`#seats [data-who="${b.id}"] .talk`)).toHaveClass(/muted/);
    for (const g of order) await g.page.locator('#hangup').click();
  }
});

test('turned away while waiting for the microphone, nothing is left on', async ({ visit }) => {
  const a = await visit('Ann');
  await a.page.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), w = window as any;
    navigator.mediaDevices.getUserMedia = async o => { await new Promise<void>(go => { w.allow = go; }); return (w.mic = await get(o)); };
  });
  await create(a);
  await a.page.locator('#call').click(); await a.page.locator('#hangup').click();
  await a.page.evaluate(() => (window as any).allow());
  await expect.poll(() => a.page.evaluate(() => (window as any).mic?.getTracks().every((t: MediaStreamTrack) => t.readyState === 'ended'))).toBe(true);
  await expect(a.page.locator('#call')).toBeVisible();
  expect(a.room!.players[0].voice).toBeUndefined();
});

test('the bar has room for the call on a phone', async ({ visit }) => {
  test.setTimeout(400_000);
  const g = await visit('Thumbs', { viewport: { width: 360, height: 667 }, hasTouch: true, isMobile: true });
  await listenIn(g);
  await create(g);
  const { GAMES } = await import('./games.ts');
  for (const { name } of GAMES) {
    await pick(g, name);
    if (await g.page.locator('#start').isDisabled()) { await g.page.locator('#change').tap(); continue; }
    await start(g);
    for (const call of [false, true]) for (const [width, height] of [[360, 667], [667, 360]]) {
      if (call && await g.page.locator('#call').isVisible()) { await g.page.locator('#call').tap(); await expect(g.page.locator('#mic')).toBeVisible(); }
      await g.page.setViewportSize({ width, height });
      await g.page.waitForTimeout(300);
      const bad = await g.page.locator('#tools').evaluate((t, wide) => [...t.children].filter(e => (e as HTMLElement).getClientRects().length).filter(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > wide + 1 || r.top < -1; }).map(e => `${e.id} ${e.getBoundingClientRect().left}-${e.getBoundingClientRect().right}`), width);
      expect.soft(bad, `${name} at ${width}${call ? ' in the call' : ''}`).toEqual([]);
    }
    await g.page.setViewportSize({ width: 360, height: 667 });
    await endMatch(g); await g.page.locator('#hangup').tap(); await g.page.locator('#change').tap();
  }
});
