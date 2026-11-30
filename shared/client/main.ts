import './style.css';
import './load.css';
import { games } from '../../games/client.ts';
import { CODE, COLORS, MAX_PLAYERS, SPECTATOR, TICK, cleanSettings, type ClientMsg, type RoomView, type ServerMsg, type Settings } from '../protocol.ts';
import * as A from './audio.ts';
import { fonts, part, showLoading, trouble } from './load.ts';
import { menu } from './menu.ts';
import { drawTutorial, showTutorial } from './tutorial.ts';
import type { ClientGame, GameContext, GameScreen, Manifest } from './game.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
const load = (k: string) => { try { return sessionStorage.getItem(k) ?? ''; } catch { return ''; } };
const save = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } };
// A tab keeps its own name; a new tab starts with the last name used in this browser.
const loadName = () => { try { return sessionStorage.getItem('name') || localStorage.getItem('name') || ''; } catch { return ''; } };
const saveName = (n: string) => { save('name', n); try { localStorage.setItem('name', n); } catch { /* private mode */ } };
// Settings this player picked as host. They carry over to the next room they host.
const loadPicks = (g: Manifest): Settings => {
  try { return cleanSettings(g.info.settings, JSON.parse(localStorage.getItem('settings:' + g.info.id) ?? '{}')); } catch { return {}; }
};
const savePicks = (g: Manifest, p: Settings) => { try { localStorage.setItem('settings:' + g.info.id, JSON.stringify(p)); } catch { /* private mode */ } };

let ws: WebSocket | null = null, myId = 0, code = '', token = '', name = loadName(), joined = false, spectating = false, waiting = false, retries = 0;
let room: RoomView | null = null;
let screen: GameScreen | null = null, closing: AbortController | null = null, marks: Parameters<GameContext['marks']>[0] = new Map();
const send = (m: ClientMsg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const current = () => games.find(g => g.info.id === room?.game);
/** Each game's own code, which is only loaded once somebody picks it. */
const parts = new Map(games.map(g => [g, part(`games/${g.info.id}/client.ts`, async () => { const it = await g.load(); await fonts(); return it; })]));
const isHost = () => room?.host === myId;

// ---- joining ----
const nameBox = $<HTMLInputElement>('name'), codeBox = $<HTMLInputElement>('room');
const tiles = [...$('tiles').querySelectorAll('i')];
function showTiles() {
  codeBox.value = codeBox.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  tiles.forEach((t, i) => { t.textContent = codeBox.value[i] ?? ''; t.className = i === Math.min(codeBox.value.length, 2) ? 'at' : ''; });
}
codeBox.oninput = showTiles;
nameBox.value = name;
codeBox.value = location.hash.slice(1, 4);
showTiles();
const modes = [...document.querySelectorAll<HTMLInputElement>('#mode input')], watchMode = () => modes[1].checked;
function showMode() {
  const on = watchMode();
  $('who').hidden = $('create').hidden = nameBox.disabled = on;
  text($('enter'), on ? 'Spectate room' : 'Join room');
  text($('codehelp'), on ? 'Type the code of a room to watch it on this screen. If nobody has created it yet, you can wait for it. You won’t take a player’s place.' : 'Type a friend’s code to join them, or make up your own to start a new room.');
}
modes[+new URLSearchParams(location.search).has('watch')].checked = true;
for (const m of modes) m.onchange = () => { showMode(); text($('error'), ''); };
showMode();
if (watchMode()) codeBox.focus();
$('form').onsubmit = e => { e.preventDefault(); enter(codeBox.value, true); };
$('create').onclick = () => enter('', false);
function enter(to: string, joining: boolean) {
  if (!nameBox.reportValidity()) return;
  if (joining && !CODE.test(to)) { $('error').textContent = 'Enter a 3-character room code.'; codeBox.focus(); return; }
  $('error').textContent = '';
  spectating = watchMode();
  code = to;
  if (!spectating) { name = nameBox.value.trim(); saveName(name); }
  token = load('token:' + code);
  A.startAudio();
  connect();
}

function connect() {
  const prev = ws; ws = null; prev?.close();
  const sock = (ws = new WebSocket(location.origin.replace(/^http/, 'ws') + (import.meta.env.DEV ? '/ws' : '')));
  sock.onopen = () => send(spectating ? { t: 'watch', code } : { t: 'join', name, code, token, back: joined });
  sock.onmessage = e => { if (sock === ws) receive(JSON.parse(e.data)); };
  sock.onclose = e => {
    if (sock !== ws) return;
    if (!joined) { if (!$('error').textContent) $('error').textContent = "Can't reach the server. Try again."; return; }
    if (e.code === 4001) return exit('You opened this room in another tab.');
    if (++retries > 12) return exit('Lost the connection.');
    text($('banner'), 'Reconnecting…');
    text($('notice'), 'Reconnecting…');
    text($('waitstatus'), 'Reconnecting…');
    setTimeout(() => { if (joined && sock === ws) connect(); }, 1000);
  };
}
function exit(message: string) {
  A.stopMusic(); closeGame();
  joined = waiting = false; ws = null; room = null;
  dialog.close();
  $('error').textContent = message;
  document.body.dataset.screen = 'join'; delete document.body.dataset.watching;
  if (document.fullscreenElement) void document.exitFullscreen();
  document.title = 'Game Night'; text($('mark'), 'Game Night');
  codeBox.value = location.hash.slice(1, 4); showTiles();
}

const sync = () => { if (joined) send({ t: 'sync', at: performance.now() / 1000 }); };
setInterval(sync, 2000);

function receive(m: ServerMsg) {
  const sock = ws;
  if (m.t === 'view') seen(m.view, m.own);
  else if (m.t === 'sync') A.clockSample(m.at, m.clock);
  else if (m.t === 'error') { if (joined) { exit(m.text); sock?.close(); } $('error').textContent = m.text; }
  else if (m.t === 'joined' || m.t === 'watching' || m.t === 'waiting') {
    A.resetClock(); for (let i = 0; i < 8; i++) setTimeout(() => { if (ws === sock) sync(); }, i * 120);
    text($('notice'), m.t === 'joined' && m.created && code ? `No one was using ${m.code}, so you started a new room with it.` : '');
    text($('banner'), '');
    closeGame(); // a reconnect starts the game's screen afresh
    joined = true; waiting = m.t === 'waiting'; retries = 0; room = null; code = m.code;
    if (m.t === 'joined') { myId = m.id; token = m.token; save('token:' + code, token); }
    else myId = SPECTATOR;
    history.replaceState(null, '', spectating ? watchLink() : inviteLink());
    document.body.toggleAttribute('data-watching', spectating);
    $('badge').hidden = !spectating; text($('badge'), waiting ? `Waiting for ${code}` : `Spectating ${code}`); $('full').hidden = !spectating || !document.fullscreenEnabled;
    text($('leave'), spectating ? waiting ? 'Stop waiting' : 'Stop watching' : 'Leave room');
    text($('code'), code); $('bigcode').replaceChildren(...[...code].map(c => el('i', '', c)));
    $('error').textContent = '';
    if (waiting) {
      A.stopMusic(); document.title = 'Game Night'; text($('mark'), 'Game Night'); // the room may have just closed
      document.body.dataset.game = '';
      $('waitcode').replaceChildren(...[...code].map(c => el('i', '', c)));
      text($('waithead'), `Waiting for room ${code}`); text($('waitstatus'), 'Nobody is using this code right now. The room will show up here as soon as someone creates it.');
      document.body.dataset.screen = 'waiting';
      (document.activeElement as HTMLElement | null)?.blur();
    }
  } else update(m.room);
}

// ---- the room ----
const SHELF = 9; // slots on the shelf; ones without a game yet stay empty
let shelfKey = '', setupKey = '', seatsKey = '';
function update(next: RoomView) {
  const was = room;
  room = next;
  if (was && next.players.some(p => !was.players.some(q => q.id === p.id))) A.effect(A.joinSound, next.clock);
  A.setCues(next.music);
  const g = current(), playing = !!g && (next.phase === 'match' || next.phase === 'ended');
  document.body.dataset.screen = playing ? 'game' : 'lobby';
  document.body.dataset.phase = next.phase;
  document.body.dataset.game = playing ? g.info.id : '';
  if (was?.phase !== next.phase || was?.matches !== next.matches || was?.game !== next.game) {
    scrollTo(0, 0);
    $('lobby').scrollTop = 0;
    (document.activeElement as HTMLElement | null)?.blur();
    if (next.phase !== 'pick') text($('notice'), '');
  }
  if (!playing) closeGame();
  else if (!closing || was?.matches !== next.matches) openGame(g);
  text($('mark'), playing ? g.info.name : 'Game Night');
  document.title = playing ? g.info.name : 'Game Night';
  $('endmatch').hidden = !isHost() || next.phase !== 'match';
  if ($('endmatch').hidden) armEnd(false);
  const crowd = next.spectators ? `${next.spectators} spectating` : '';
  text($('crowd'), crowd); text($('gamecrowd'), crowd);
  seats(); shelf(); setup(); roster(); heirs();
  if (was && was.host !== next.host) {
    const news = isHost() ? 'You are the host now.' : `${host()} is the host now.`;
    text($('notice'), news); feed(news);
  }
  text($('champ'), next.result ?? '');
  $('endbtns').hidden = !isHost(); $('endwait').hidden = isHost();
  $<HTMLButtonElement>('rematch').disabled = !!blocked(g);
}
const host = () => room!.players.find(p => p.id === room!.host)?.name ?? 'the host';
const headcount = () => room!.players.filter(p => p.connected).length;
/** Why this many people can't play it, if they can't. */
function blocked(g: Manifest | undefined) {
  if (!g) return '';
  const [min, max] = g.info.players, n = headcount();
  return n < min ? `Needs ${min} players` : n > max ? `Only fits ${max} players` : '';
}
const range = ([a, b]: [number, number]) => (a === b ? `${a}` : `${a}–${b}`) + (b === 1 ? ' player' : ' players');

function seats() {
  const r = room!, key = JSON.stringify([r.players, r.host]);
  if (key === seatsKey) return;
  seatsKey = key;
  $('seats').replaceChildren(...Array.from({ length: MAX_PLAYERS }, (_, i) => {
    const p = r.players[i];
    if (!p) { const free = el('li', 'free', el('i', '')); free.ariaHidden = 'true'; return free; }
    const li = el('li', p.connected ? '' : 'away', el('i', ''), el('b', '', p.name), el('small', '', [p.id === myId ? 'You' : '', p.id === r.host ? 'Host' : '', p.connected ? '' : 'Away'].filter(Boolean).join(', ')));
    li.style.setProperty('--c', COLORS[p.color]);
    return li;
  }));
}

// ---- changing the host ----
const dialog = $<HTMLDialogElement>('heirs');
let heirsKey = '';
function heirs() {
  const others = room!.players.filter(p => p.id !== myId);
  const { phase } = room!, inLobby = phase === 'pick' || phase === 'setup';
  $('handover').hidden = !inLobby || !isHost() || !others.some(p => p.connected);
  if ($('handover').hidden) dialog.close();
  const key = JSON.stringify(others);
  if (key === heirsKey) return;
  heirsKey = key;
  const at = (document.activeElement as HTMLElement | null)?.dataset.heir;
  $('heirlist').replaceChildren(...others.map(p => {
    const b = el('button', '', el('i', ''), el('span', '', p.name), el('small', '', p.connected ? '' : 'Away')) as HTMLButtonElement;
    b.style.setProperty('--c', COLORS[p.color]);
    b.dataset.heir = String(p.id); b.disabled = !p.connected;
    b.onclick = () => { send({ t: 'host', id: p.id }); dialog.close(); };
    return el('li', '', b);
  }));
  // Redrawing keeps the keyboard or controller on the same person.
  if (at) (dialog.querySelector<HTMLElement>(`[data-heir="${at}"]:enabled`) ?? $('keephost')).focus();
}
$('handover').onclick = () => dialog.showModal();
$('keephost').onclick = () => dialog.close();

function cover(g: Manifest) {
  const art = el('div', 'art');
  art.innerHTML = g.art; // our own files, bundled at build time
  art.ariaHidden = 'true';
  return art;
}
function shelf() {
  const r = room!;
  text($('pickhead'), isHost() ? 'Choose a game' : `${host()} is choosing a game`);
  const key = JSON.stringify([isHost(), games.map(blocked)]);
  if (key === shelfKey) return;
  shelfKey = key;
  const cards = games.map(g => {
    const why = blocked(g), card = el('button', 'cover', cover(g), el('b', '', g.info.name), el('span', '', g.info.tagline), el('small', '', why || range(g.info.players))) as HTMLButtonElement;
    card.disabled = !isHost(); // one that doesn't fit still opens, to read how to play and set it up
    if (why) card.classList.add('unfit');
    card.onclick = () => { void parts.get(g)!().catch(() => {}); send({ t: 'pick', game: g.info.id, settings: loadPicks(g) }); };
    return card;
  });
  const empty = Array.from({ length: Math.max(0, SHELF - cards.length) }, () => { const e = el('div', 'slot'); e.ariaHidden = 'true'; return e; });
  $('shelf').replaceChildren(...cards, ...empty);
}

let selects: { key: string; select: HTMLSelectElement }[] = [], selectsFor = '';
function setup() {
  const r = room!, g = current();
  if (!g) return;
  if (selectsFor !== g.info.id) {
    selectsFor = g.info.id; setupKey = '';
    $('box').replaceChildren(el('div', 'cover', cover(g), el('b', '', g.info.name), el('span', '', g.info.tagline), el('small', '', range(g.info.players))));
    text($('about'), g.info.about);
    selects = [];
    $('settings').replaceChildren(...Object.entries(g.info.settings).map(([key, s]) => {
      const select = document.createElement('select');
      select.append(...s.options.map(([v, label]) => new Option(label, String(v))));
      select.onchange = () => {
        const value = Number(select.value);
        savePicks(g, { ...loadPicks(g), [key]: value });
        send({ t: 'set', key, value });
      };
      selects.push({ key, select });
      return el('label', '', s.label, select);
    }));
  }
  // Redrawn only on a real change, so a choice doesn't flicker back while it is on its way to the server.
  const key = JSON.stringify([r.settings, isHost()]);
  if (key !== setupKey) {
    setupKey = key;
    for (const { key, select } of selects) { select.value = String(r.settings[key]); select.disabled = !isHost(); }
    teach(g);
    $<HTMLButtonElement>('reset').disabled = selects.every(({ key }) => r.settings[key] === g.info.settings[key].value);
  }
  const why = blocked(g);
  $('reset').hidden = $('start').hidden = $('change').hidden = !isHost();
  $<HTMLButtonElement>('start').disabled = !!why;
  text($('start'), headcount() > 1 || why ? 'Start game' : 'Practice alone');
  text($('wait'), why || (isHost() ? '' : `Waiting for ${host()} to start`));
}
let lesson = 0;
function teach(g: Manifest) {
  const n = ++lesson, it = parts.get(g)!, show = (c: ClientGame) => showTutorial($('howto'), g.info.name, c.tutorial(room!.settings));
  if (it.now) show(it.now);
  // If they have gone elsewhere by then, it is shown when they come back.
  else showLoading($('howto'), g.info.name, it, () => { if (n === lesson && current() !== g) setupKey = ''; return n === lesson && current() === g; }, show);
}
$('reset').onclick = () => { const g = current(); if (g) savePicks(g, {}); send({ t: 'reset' }); };
$('learn').onclick = () => { $('howto').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $('howto').focus({ preventScroll: true }); };
$('start').onclick = () => send({ t: 'start' });
$('rematch').onclick = () => send({ t: 'start' });
$('again').onclick = () => send({ t: 'setup' });
$('change').onclick = $('other').onclick = () => send({ t: 'pick', game: '' });

// ---- the game on screen ----
function closeGame() {
  closing?.abort(); closing = null; screen = null; held = []; marks = new Map();
  $('stage').replaceChildren(); $('feed').replaceChildren();
  for (const id of ['clock', 'hint', 'banner']) text($(id), '');
}
function feed(s: string) { $('feed').prepend(el('p', '', s)); while ($('feed').children.length > 6) $('feed').lastChild!.remove(); }
/** Views that came before the game was ready for them. It may need them all, as each can carry events of its own. */
let held: [view: unknown, own: unknown][] | null = [];
const HOLD = 300;
function seen(view: unknown, own: unknown) {
  if (screen) screen.view(view, own);
  else if (closing && held && held.push([view, own]) > HOLD) held = null;
}
function openGame(g: Manifest) {
  closeGame();
  const c = (closing = new AbortController()), it = parts.get(g)!;
  if (it.now) return showGame(g, it.now, c.signal);
  showLoading($('stage'), g.info.name, it, () => closing === c, game => {
    // Too late to catch up from what was held. Coming back in gets everything afresh.
    if (!held) return connect();
    const early = held;
    $('stage').replaceChildren();
    showGame(g, game, c.signal);
    for (const [v, o] of early) screen?.view(v, o);
  });
}
function showGame(g: Manifest, game: ClientGame, signal: AbortSignal) {
  try {
    screen = game.open({
      stage: $('stage'), myId, spectating, settings: room!.settings, signal,
      players: () => room?.players ?? [],
      send: data => !spectating && send({ t: 'input', data }),
      clock: s => text($('clock'), s), hint: s => text($('hint'), s), banner: s => text($('banner'), s),
      feed,
      marks: m => { marks = m; roster(); },
    });
  } catch (e) {
    console.error(e);
    $('stage').replaceChildren(el('div', 'loading', ...trouble(`${g.info.name} couldn’t start in this browser.`, null)));
  }
}
let rosterKey = '';
function roster() {
  if (!room) return;
  const key = JSON.stringify([room.players, [...marks], myId, spectating]);
  if (key === rosterKey) return;
  rosterKey = key;
  $('roster').replaceChildren(...room.players.map(p => {
    const mark = marks.get(p.id), i = el('i', ''), note = p.connected ? mark?.note : 'away';
    i.style.background = COLORS[p.color];
    if (spectating) {
      const li = el('li', mark?.out ? 'out' : '', i, el('span', '', p.name, el('small', '', note ?? '')));
      li.style.setProperty('--c', COLORS[p.color]);
      return li;
    }
    return el('li', mark?.out ? 'out' : '', i, el('span', '', p.name + (p.id === myId ? ' (you)' : '') + (note ? ` (${note})` : '')));
  }));
}
let last = performance.now(), owed = 0;
function frame(ms: number) {
  const dt = Math.min(0.1, Math.max(0, (ms - last) / 1000));
  last = ms; owed += dt;
  menu(ms / 1000);
  drawTutorial(ms / 1000);
  for (; owed >= TICK; owed -= TICK) if (room?.phase === 'match' && ws?.readyState === 1) screen?.tick?.();
  screen?.frame?.(performance.now() / 1000, dt, owed / TICK);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- toolbar ----
const inviteLink = () => `${location.origin}${location.pathname}#${code}`, watchLink = () => `${location.origin}${location.pathname}?watch#${code}`;
const invite = async (b: HTMLElement, link = inviteLink()) => {
  const old = [...b.childNodes];
  if (b.dataset.copied) return;
  try { await navigator.clipboard.writeText(link); } catch { prompt('Copy this link', link); return; } // clipboard needs https off localhost
  b.dataset.copied = '1'; b.replaceChildren('Copied');
  setTimeout(() => { b.replaceChildren(...old); delete b.dataset.copied; }, 1200);
};
const MUTES: { ch: A.Channel; name: string; code: string }[] = [{ ch: 'music', name: 'Music', code: 'KeyM' }, { ch: 'effects', name: 'Effects', code: 'KeyN' }];
function showMute({ ch, name }: typeof MUTES[number]) { $(ch).textContent = `${name} ${A.isMuted(ch) ? 'off' : 'on'}`; $(ch).setAttribute('aria-pressed', String(A.isMuted(ch))); }
function mute(m: typeof MUTES[number]) { A.toggleMute(m.ch); showMute(m); }
for (const m of MUTES) {
  showMute(m);
  // Focus is dropped so Space goes to the game, not the button.
  $(m.ch).onclick = () => { $(m.ch).blur(); mute(m); };
}
addEventListener('keydown', e => {
  const m = MUTES.find(x => x.code === e.code);
  if (m && joined && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLSelectElement)) mute(m);
});
addEventListener('gamepadconnected', e => {
  if (e.gamepad.mapping !== 'standard') text($('notice'), 'This browser can’t read your controller. Try another browser.');
});
addEventListener('click', e => { if ((e.target as Element).closest?.('button')) A.click(); });
$('copy').onclick = () => invite($('copy'));
$('copywait').onclick = () => invite($('copywait'));
$('waitart').append(document.querySelector('.pieces')!.cloneNode(true));
$('copywatch').onclick = () => invite($('copywatch'), watchLink());
$('full').onclick = () => { $('full').blur(); void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
document.addEventListener('fullscreenchange', () => text($('full'), document.fullscreenElement ? 'Exit full screen' : 'Full screen'));
$('share').onclick = () => { $('share').blur(); void invite($('share')); };
$('leave').onclick = () => { send({ t: 'leave' }); history.replaceState(null, '', location.pathname); exit(''); };
// This ends the match for everyone, so it takes a second click.
let endTimer = 0;
function armEnd(on: boolean) {
  clearTimeout(endTimer);
  endTimer = on ? window.setTimeout(armEnd, 3000, false) : 0;
  text($('endmatch'), on ? 'End for everyone?' : 'End match');
}
$('endmatch').onclick = () => {
  $('endmatch').blur();
  if (endTimer) send({ t: 'setup' });
  armEnd(!endTimer);
};
