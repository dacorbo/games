import { GAMES } from './games.ts';
import { card, create, drawn, endMatch, expect, hold, join, pad, pick, screen, start, test, told, until, watch, type Guest } from './kit.ts';

test('every game on the shelf has a row here', async ({ visit }) => {
  const g = await visit();
  await create(g);
  const names = await g.page.locator('#shelf button b').allTextContents();
  expect(names.sort()).toEqual(GAMES.map(r => r.name).sort());
  for (const r of GAMES) await expect(card(g, r.name)).toBeEnabled();
});

test('settings reach everyone, only the host sets them, and they come back in the next room', async ({ visit }) => {
  const host = await visit('Host'), guest = await visit('Guest');
  await join(guest, await create(host));
  await pick(host, 'Boom Party');
  const lives = (g: typeof host) => g.page.getByLabel('Lives');
  await expect(lives(guest)).toBeDisabled();
  await expect(guest.page.locator('#start')).toBeHidden();
  await expect(host.page.locator('#reset')).toBeDisabled();
  const before = await lives(host).inputValue(), other = await lives(host).locator('option').evaluateAll((o, was) => o.map(x => (x as HTMLOptionElement).value).find(v => v !== was)!, before);
  await lives(host).selectOption(other);
  await expect(lives(guest)).toHaveValue(other);
  expect(guest.room!.settings.lives).toBe(Number(other));
  await start(host, [host, guest]);
  await endMatch(host);
  await expect(lives(host)).toHaveValue(other);
  await host.page.locator('#change').click();
  await pick(host, 'Boom Party');
  await expect(lives(host)).toHaveValue(other);
  await host.page.locator('#leave').click();
  await expect(screen(host)).toHaveAttribute('data-screen', 'join');
  await create(host);
  await pick(host, 'Boom Party');
  await expect(lives(host)).toHaveValue(other);
  await host.page.locator('#reset').click();
  await expect(lives(host)).toHaveValue(before);
});

test('paintball offers its level editor in a new tab, and the room stays', async ({ visit }) => {
  const host = await visit('Host');
  await create(host);
  await pick(host, 'Boom Party');
  await expect(host.page.locator('#extra')).toHaveCount(0);
  await host.page.locator('#change').click();
  await pick(host, 'Paintball');
  const opened = host.ctx.waitForEvent('page');
  await host.page.locator('#extra').click();
  const tab = await opened;
  await expect(tab.locator('.pe-top')).toBeVisible();
  await expect(host.page.locator('#setup')).toBeVisible();
  await expect(screen(host)).toHaveAttribute('data-screen', 'lobby');
});

test('a choice on its way to the server stays put when the room is redrawn', async ({ visit }) => {
  const host = await visit('Host'), guest = await visit('Guest');
  // Like a slow connection, but only for the choice.
  await host.page.addInitScript(() => {
    const send = WebSocket.prototype.send, w = window as any, held: (() => void)[] = [];
    WebSocket.prototype.send = function (m) { if (w.hold && JSON.parse(String(m)).t === 'set') held.push(() => send.call(this, m)); else send.call(this, m); };
    w.letGo = () => { w.hold = false; for (const go of held) go(); };
  });
  const code = await create(host);
  await pick(host, 'Boom Party');
  const lives = host.page.getByLabel('Lives'), before = await lives.inputValue(), other = await lives.locator('option').evaluateAll((o, was) => o.map(x => (x as HTMLOptionElement).value).find(v => v !== was)!, before);
  await host.page.evaluate(() => { (window as any).hold = true; });
  await lives.selectOption(other);
  await join(guest, code);
  await told(host, () => host.room!.players.length === 2, 'the guest is here');
  await expect(host.page.locator('#seats li:not(.free)')).toHaveCount(2);
  expect(String(host.room!.settings.lives)).toBe(before);
  expect(await lives.inputValue()).toBe(other);
  await host.page.evaluate(() => (window as any).letGo());
  await expect(guest.page.getByLabel('Lives')).toHaveValue(other);
  await expect(lives).toHaveValue(other);
});

const slider = (g: Guest, ch: string) => g.page.locator(`#volume [data-channel=${ch}]`);
const levels = async (g: Guest, title: string, music: number, effects: number) => {
  await g.page.locator('#sound').click();
  await expect(g.page.locator('#volumehead')).toHaveText(title);
  await expect(slider(g, 'music')).toHaveValue(String(music)); await expect(slider(g, 'effects')).toHaveValue(String(effects));
  await g.page.locator('#closevolume').click();
};
const again = async (g: Guest) => {
  await g.page.reload();
  await g.page.locator('#enter').click();
  await expect(g.page.locator('#sound')).toBeVisible();
};
const turn = async (g: Guest, music: number, effects: number) => {
  await g.page.locator('#sound').click();
  await slider(g, 'music').fill(String(music)); await slider(g, 'effects').fill(String(effects));
  await g.page.keyboard.press('Escape');
  await expect(g.page.locator('#volume')).toBeHidden();
};
test('the lobby and each game remember their own volumes', async ({ visit }) => {
  const g = await visit('Vol');
  await g.page.goto('/');
  await g.page.locator('#joinsound').click();
  await slider(g, 'music').fill('40'); await g.page.locator('#closevolume').click();
  await create(g); await levels(g, 'Lobby volume', 40, 50);
  await turn(g, 20, 80);
  await pick(g, 'Boom Party'); await levels(g, 'Lobby volume', 20, 80);
  await start(g); await levels(g, 'Boom Party volume', 50, 50);
  await turn(g, 90, 10);
  await expect(g.page.locator('#sound')).not.toBeFocused(); // keys are the game's again
  await again(g); await levels(g, 'Boom Party volume', 90, 10);
  await endMatch(g); await levels(g, 'Lobby volume', 20, 80);
  await g.page.locator('#change').click(); await pick(g, 'Divot Derby'); await start(g);
  await levels(g, 'Divot Derby volume', 50, 50);
  await turn(g, 0, 100); await levels(g, 'Divot Derby volume', 0, 100);
  await endMatch(g); await again(g); await levels(g, 'Lobby volume', 20, 80);
});

test('M and N turn music and effects off and back on, but not while typing', async ({ visit }) => {
  const g = await visit('Moaning');
  await g.page.goto('/');
  await g.page.locator('#name').pressSequentially('nm');
  await create(g);
  const says = (t: string) => expect(g.page.locator('#sound')).toHaveText(t);
  await says('Sound');
  await turn(g, 70, 50);
  await g.page.keyboard.press('KeyM'); await says('Music off');
  await g.page.keyboard.press('KeyN'); await says('Sound off');
  await g.page.keyboard.press('Control+KeyM'); await says('Sound off');
  await again(g); await says('Sound off');
  await g.page.keyboard.press('KeyM'); await says('Effects off');
  await levels(g, 'Lobby volume', 70, 0);
  await g.page.locator('#sound').click(); await g.page.keyboard.press('KeyN');
  await expect(slider(g, 'effects')).toHaveValue('50');
  await g.page.keyboard.press('Escape');
  await pick(g, 'Boom Party'); await start(g); await says('Sound');
  await g.page.keyboard.press('KeyM'); await says('Music off');
  await endMatch(g); await says('Sound');
});

test('a controller works the volume sliders', async ({ visit }) => {
  const g = await visit('Pad', { pad: true });
  await create(g);
  await g.page.locator('#sound').focus();
  await pad(g, ['A'], 120);
  await expect(g.page.locator('#volume')).toBeVisible();
  await slider(g, 'music').focus();
  await pad(g, ['RB'], 120); await expect(slider(g, 'music')).toHaveValue('55');
  await pad(g, ['left'], 120); await expect(slider(g, 'music')).toHaveValue('50');
  await pad(g, ['down'], 120); await expect(slider(g, 'effects')).toBeFocused();
  await pad(g, ['B'], 120); await expect(g.page.locator('#volume')).toBeHidden();
});

test('Paintball has the sliders in its own menu', async ({ visit }) => {
  const g = await visit('Painter');
  await create(g); await pick(g, 'Paintball'); await start(g);
  const music = g.page.locator('.pb-menu').getByLabel('Music');
  await music.fill('30');
  await levels(g, 'Paintball volume', 30, 50);
  await g.page.keyboard.press('KeyM');
  await expect(music).toHaveValue('0');
});

test('the host can make someone else the host, and it moves on when the host goes for good', async ({ visit }) => {
  const a = await visit('Ann'), b = await visit('Bea');
  await join(b, await create(a));
  await expect(b.page.locator('#handover')).toBeHidden();
  await a.page.locator('#handover').click();
  await a.page.locator('#heirs').getByRole('button', { name: 'Bea' }).click();
  await told(a, () => a.room!.host === b.id, 'Bea is host');
  await expect(a.page.locator('#notice')).toHaveText('Bea is the host now.');
  await expect(b.page.locator('#notice')).toHaveText('You are the host now.');
  await expect(card(a, 'Boom Party')).toBeDisabled();
  await pick(b, 'Boom Party'); await start(b, [a, b]);
  await expect(a.page.locator('#endmatch')).toBeHidden();
  await expect(b.page.locator('#handover')).toBeHidden();
  await endMatch(b);
  await b.page.locator('#leave').click();
  await told(a, () => a.room!.host === a.id && a.room!.players.length === 1, 'Ann is host again');
  await expect(card(a, 'Boom Party')).toBeHidden(); // still on the settings Bea had open
  await start(a); await endMatch(a);
});

test('a match that ends by itself shows the result, and Rematch plays another', async ({ visit }) => {
  const g = await visit('Solo');
  await create(g); await pick(g, 'Boom Party'); await g.page.getByLabel(/^Robots(?! are)/).selectOption('0'); await start(g);
  await told(g, () => g.last!.view.phase === 'play', 'under way');
  // Standing on your own bomb.
  await until(g, s => s.view.phase === 'over', () => hold(g, ['Space'], 100), 20);
  await told(g, () => g.room!.phase === 'ended', 'a result');
  await expect(g.page.locator('#champ')).toHaveText('Practice over');
  await g.page.locator('#rematch').click();
  await told(g, () => g.room!.matches === 2 && g.room!.phase === 'match', 'another match');
  await drawn(g);
  await endMatch(g);
});

test('a controller gets around the lobby', async ({ visit }) => {
  const g = await visit('Pad', { pad: true });
  await create(g);
  await pad(g, ['A'], 120); // lands on the first game
  await expect(card(g, 'Boom Party')).toBeFocused();
  await pad(g, ['A'], 120);
  await told(g, () => g.room!.phase === 'setup', 'picked');
  await pad(g, ['A'], 120);
  await expect(g.page.locator('#start')).toBeFocused();
  await pad(g, ['B'], 120);
  await told(g, () => g.room!.phase === 'pick', 'back on the shelf');
});

test('a spectator can wait for a room, and takes no seat in it', async ({ visit }) => {
  const fan = await visit('Fan'), host = await visit('Host'), code = `Z${Math.floor(Math.random() * 36 ** 2).toString(36).padStart(2, '0').toUpperCase()}`;
  await fan.page.goto('/?watch#' + code);
  await fan.page.locator('#enter').click();
  await expect(screen(fan)).toHaveAttribute('data-screen', 'waiting');
  await join(host, code);
  await told(fan, () => fan.room, 'let in');
  await expect(screen(fan)).toHaveAttribute('data-screen', 'lobby');
  await told(host, () => host.room!.spectators === 1 && host.room!.players.length === 1, 'one watching');
  await expect(host.page.locator('#crowd')).toHaveText('1 spectating');
  await expect(fan.page.locator('#shelf button').first()).toBeDisabled();
  await fan.page.locator('#leave').click();
  await told(host, () => host.room!.spectators === 0, 'nobody watching');
});

test('a dropped connection picks the match up where it was', async ({ visit }) => {
  const g = await visit('Wifi'), other = await visit('Other');
  await join(other, await create(g));
  await pick(g, 'Last Cage Up'); await start(g, [g, other]);
  await told(g, () => g.last!.view.phase === 'play', 'under way');
  const id = g.id;
  // Closing the socket from inside, as a network would.
  await g.page.evaluate(() => (window as any).dropAll());
  await told(other, () => other.room!.players.some(p => p.id === id && !p.connected), 'seen to be away');
  g.last = null;
  await told(g, () => g.last, 'back');
  expect(g.id).toBe(id);
  await told(other, () => other.room!.players.every(p => p.connected), 'seen to be back');
  const was: { x?: number } = {};
  await until(g, s => { was.x ??= s.own.body.x; return s.own.ack > 5 && Math.abs(s.own.body.x - was.x!) > 0.3; }, () => hold(g, [Math.random() < 0.5 ? 'KeyA' : 'KeyD'], 400));
});

test('someone who arrives mid-match is shown it', async ({ visit }) => {
  const host = await visit('Host'), late = await visit('Late');
  await create(host); await pick(host, 'Boom Party'); await start(host);
  await told(host, () => host.last!.view.phase === 'play', 'under way');
  await join(late, host.code);
  await told(late, () => late.last, 'shown the match');
  await drawn(late);
  await watch(await visit('Fan'), host.code);
  await told(host, () => host.room!.players.length === 2 && host.room!.spectators === 1, 'both there');
});

test('anyone can leave partway through a match, on a second click, and it carries on', async ({ visit }) => {
  const host = await visit('Host'), guest = await visit('Guest');
  const code = await create(host);
  await join(guest, code);
  await pick(host, 'Boom Party'); await start(host, [host, guest]);
  const leave = async (g: typeof host) => {
    const b = g.page.locator('#leave');
    // It only waits three seconds for the second click.
    await expect(async () => {
      if (await b.isVisible()) { await b.dispatchEvent('click'); await expect(b).toHaveText('Sure?', { timeout: 1000 }); await expect(screen(g)).toHaveAttribute('data-screen', 'game'); await b.dispatchEvent('click'); }
      await expect(screen(g)).toHaveAttribute('data-screen', 'join', { timeout: 1000 });
    }).toPass({ timeout: 40_000 });
  };
  await leave(host);
  await told(guest, () => guest.room!.players.length === 1 && guest.room!.host === guest.id, 'the host has gone for good');
  expect(guest.room!.phase).toBe('match');
  await join(host, code);
  await told(host, () => host.last && host.room!.players.length === 2, 'back in the match');
  await leave(host);
  await told(guest, () => guest.room!.players.length === 1, 'gone again');
  await leave(guest);
});

test('on a phone, every button fits beside a match', async ({ visit }) => {
  const g = await visit('Thumbs', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const other = await visit('Other');
  await join(other, await create(g));
  for (const r of GAMES.filter(r => (r.needs ?? 1) <= 2)) {
    await pick(g, r.name); await start(g);
    await expect(g.page.locator('#leave')).toBeInViewport({ ratio: 0.99 });
    await expect(g.page.locator('#endmatch')).toBeInViewport({ ratio: 0.99 });
    await endMatch(g);
    await g.page.locator('#change').tap();
  }
});
