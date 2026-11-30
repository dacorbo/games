import './style.css';
import * as G from '../shared/game.ts';
import * as A from './audio.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const COLORS = ['#e2402b', '#3fa7e0', '#f2c230', '#b06be0', '#ff8ab5', '#8ed04b', '#f5f1e6', '#f08a24'];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const load = (k: string) => { try { return sessionStorage.getItem(k) ?? ''; } catch { return ''; } };
const save = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } };
// Settings this player picked as admin. They carry over to the next game they create.
const loadPicks = (): Partial<G.Settings> => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem('settings') ?? '{}');
    return Object.fromEntries(Object.entries(raw ?? {}).filter(([k, v]) => G.allowed(k, v)));
  } catch { return {}; }
};
const savePicks = (p: Partial<G.Settings>) => { try { localStorage.setItem('settings', JSON.stringify(p)); } catch { /* private mode */ } };

let ws: WebSocket | null = null, myId = 0, code = '', token = '', name = load('name'), joined = false, retries = 0;
let grid = G.makeGrid(0, 0), settings = G.defaults();
let map: number[] = [], snaps: { at: number; s: G.Snapshot }[] = [], snap: G.Snapshot | null = null;
let seq = 0, pending: { seq: number; dx: number; dy: number }[] = [], body: G.Body | null = null, bodyLife: G.Life = 'spectator';
let gasDist: number[] = [];
let err = { x: 0, y: 0 }, offset = Infinity, shake = 0, lastPhase = '';
let booms: { cells: number[]; at: number }[] = [], bits: { x: number; y: number; vx: number; vy: number; at: number; r: number }[] = [];
const keys = new Set<string>();
let tapped = false;

$<HTMLInputElement>('name').value = name;
$<HTMLInputElement>('room').value = location.hash.slice(1, 4).toUpperCase();
$('form').onsubmit = e => { e.preventDefault(); enter($<HTMLInputElement>('room').value.trim().toUpperCase(), true); };
$('create').onclick = () => enter('', false);
function enter(to: string, joining: boolean) {
  if (!$<HTMLInputElement>('name').reportValidity()) return;
  if (joining && to.length !== 3) { $('error').textContent = 'Enter the 3-character game code.'; $('room').focus(); return; }
  $('error').textContent = '';
  name = $<HTMLInputElement>('name').value.trim();
  code = to;
  save('name', name);
  token = load('token:' + code);
  A.startAudio();
  connect();
}

function connect() {
  const prev = ws; ws = null; prev?.close();
  const sock = (ws = new WebSocket(location.origin.replace(/^http/, 'ws')));
  sock.onopen = () => sock.send(JSON.stringify({ t: 'join', name, code, token } satisfies G.ClientMsg));
  sock.onmessage = e => { if (sock === ws) receive(JSON.parse(e.data)); };
  sock.onclose = e => {
    if (sock !== ws) return;
    if (!joined) { if (!$('error').textContent) $('error').textContent = "Can't reach the server. Try again."; return; }
    if (e.code === 4001) return exit('You opened this game in another tab.');
    if (++retries > 12) return exit('Lost the connection.');
    $('banner').textContent = 'Reconnecting…';
    setTimeout(connect, 1000);
  };
}
function exit(text: string) {
  A.stopMusic();
  joined = false; ws = null; snap = null; snaps = []; body = null;
  $('error').textContent = text; document.body.dataset.screen = 'join';
}

const sync = () => { if (joined && ws?.readyState === 1) ws.send(JSON.stringify({ t: 'sync', at: performance.now() / 1000 } satisfies G.ClientMsg)); };
setInterval(sync, 2000);

function receive(m: G.ServerMsg) {
  const sock = ws;
  if (m.t === 'sync') { A.clockSample(m.at, m.clock); return; }
  if (m.t === 'error') { if (joined) { const s = ws; exit(m.text); s?.close(); } $('error').textContent = m.text; return; }
  if (m.t === 'joined') {
    A.resetClock(); for (let i = 0; i < 8; i++) setTimeout(() => { if (ws === sock) sync(); }, i * 120);
    // No code yet means we just created this game. Joining or reconnecting keeps the game's own settings.
    if (!code) for (const [key, value] of Object.entries(loadPicks())) sock?.send(JSON.stringify({ t: 'set', key: key as keyof G.Settings, value } satisfies G.ClientMsg));
    joined = true; retries = 0; myId = m.id; code = m.code; token = m.token; seq = 0; pending = []; snaps = []; snap = null; offset = Infinity; body = null; lastPhase = ''; settingsKey = '';
    save('token:' + code, token);
    history.replaceState(null, '', '#' + code);
    $('code').textContent = $('bigcode').textContent = code; $('error').textContent = '';
    document.body.dataset.screen = 'game';
    (document.activeElement as HTMLElement)?.blur();
    return;
  }
  const now = performance.now() / 1000;
  if (m.map) {
    map = m.map.cells;
    if (grid.W !== m.map.w || grid.H !== m.map.h) grid = G.makeGrid(m.map.w, m.map.h);
  }
  if (m.settings) settings = m.settings;
  if (m.map) gasDist = m.gas ? grid.gasDistances(map, m.gas.center) : [];
  if (m.music) A.setCues(m.music);
  // The smallest delay seen is the best estimate of the clock difference.
  offset = Math.min(offset + 0.0002, now - m.time);
  snap = m;
  snaps.push({ at: m.time, s: m });
  if (snaps.length > 30) snaps.shift();
  for (const e of m.events) onEvent(e, now, m.clock);
  reconcile(m);
  hud(m);
}

function reconcile(m: G.Snapshot) {
  const me = m.players.find(p => p.id === myId);
  if (!me || (me.life !== 'alive' && me.life !== 'ghost')) { body = null; pending = []; return; }
  const before = body;
  body = { x: me.x, y: me.y, angle: me.angle };
  pending = pending.filter(i => i.seq > m.ack);
  if (m.phase === 'play') for (const i of pending) move(body, i.dx, i.dy, me.life, m);
  else pending = [];
  if (before && bodyLife === me.life) {
    err.x += before.x - body.x; err.y += before.y - body.y;
    if (Math.hypot(err.x, err.y) > 1.5) err = { x: 0, y: 0 };
  } else err = { x: 0, y: 0 };
  bodyLife = me.life;
}
function move(b: G.Body, dx: number, dy: number, life: G.Life, s: G.Snapshot) {
  if (life === 'alive') grid.moveTank(b, dx, dy, myId, map, s.bombs, settings.speed);
  else grid.moveGhost(b, dx, dy);
}

const BINDS: Record<string, string> = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'a' };
addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !(e.target instanceof HTMLSelectElement) && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && document.body.dataset.screen === 'game') mute();
  const k = BINDS[e.code];
  if (!k || document.body.dataset.screen !== 'game' || snap?.phase === 'lobby' || snap?.phase === 'ended') return;
  e.preventDefault();
  if (!e.repeat && k === 'a') tapped = true;
  keys.add(k);
});
addEventListener('keyup', e => keys.delete(BINDS[e.code]));
addEventListener('blur', () => keys.clear());

function tick() {
  if (!snap || snap.phase !== 'play' || ws?.readyState !== 1) { tapped = false; return; }
  const dx = +keys.has('r') - +keys.has('l'), dy = +keys.has('d') - +keys.has('u');
  const a = keys.has('a') || tapped;
  tapped = false;
  ws.send(JSON.stringify({ t: 'input', seq: ++seq, dx, dy, a } satisfies G.ClientMsg));
  if (!body) return;
  pending.push({ seq, dx, dy });
  if (pending.length > 120) pending.shift();
  move(body, dx, dy, bodyLife, snap);
}

// ---- panels ----
const text = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };
let rosterKey = '', settingsKey = '';
const selects = G.KEYS.map(key => {
  const label = document.createElement('label'), select = document.createElement('select');
  select.append(...G.SETTINGS[key].options.map(([v, name]) => new Option(name, String(v))));
  select.onchange = () => {
    const value = Number(select.value);
    savePicks({ ...loadPicks(), [key]: value });
    ws?.send(JSON.stringify({ t: 'set', key, value } satisfies G.ClientMsg));
  };
  label.append(G.SETTINGS[key].label, select);
  $('settings').append(label);
  return { key, select };
});
$('reset').onclick = () => { savePicks({}); ws?.send(JSON.stringify({ t: 'reset' } satisfies G.ClientMsg)); };
function hud(s: G.Snapshot) {
  document.body.dataset.phase = s.phase;
  const me = s.players.find(p => p.id === myId);
  const t = Math.ceil(s.left);
  const mmss = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  const gasNote = !s.gas ? '' : s.gas.wait > 0 ? ` · Gas in ${mmss(Math.ceil(s.gas.wait))}` : s.gas.radius > s.gas.next ? ' · Gas closing in!' : '';
  text($('clock'), s.phase === 'play' ? mmss(t) + gasNote : '');
  const choking = !!me && !!s.gas && me.life === 'alive' && gasDist[grid.cellOf(me.x, me.y)] > s.gas.radius;
  const key = JSON.stringify(s.players.map(p => [p.id, p.name, p.life, p.connected, s.host]));
  if (key !== rosterKey) {
    rosterKey = key;
    $('roster').replaceChildren(...s.players.map(p => {
      const li = document.createElement('li'), i = document.createElement('i'), n = document.createElement('span');
      i.style.background = COLORS[p.color];
      n.textContent = p.name + (p.id === myId ? ' (you)' : '') + (!p.connected ? ' (away)' : p.life === 'ghost' ? ' (ghost)' : '');
      li.className = p.life === 'alive' || s.phase === 'lobby' ? '' : 'out';
      li.append(i, n);
      return li;
    }));
  }
  const isHost = s.host === myId;
  const canQuit = isHost && s.phase !== 'lobby' && s.phase !== 'ended';
  $('quit').hidden = !canQuit;
  if (!canQuit) armQuit(false);
  // Redrawn only on a real change, so a choice doesn't flicker back while it is on its way to the server.
  const chosen = JSON.stringify([settings, isHost, s.phase]);
  if (chosen !== settingsKey) {
    settingsKey = chosen;
    for (const { key, select } of selects) { select.value = String(settings[key]); select.disabled = !isHost; }
    $('reset').hidden = !isHost;
    $<HTMLButtonElement>('reset').disabled = G.KEYS.every(k => settings[k] === G.SETTINGS[k].value);
  }
  $('start').hidden = !isHost;
  text($('start'), s.players.length > 1 ? 'Start' : 'Practice alone');
  text($('wait'), isHost ? 'Last tank standing wins' : 'Waiting for the admin to start');
  const win = s.players.find(p => p.id === s.winner);
  text($('banner'), s.phase === 'countdown' ? String(Math.max(1, t))
    : s.phase === 'over' ? (win ? `${win.name} wins!` : s.solo ? 'Boom! Practice over' : 'Draw!')
    : s.phase === 'play' && s.left > settings.time - 0.8 ? 'DIG!' : '');
  text($('champ'), win ? `${win.name} wins!` : s.solo ? 'Practice over' : 'Draw!');
  $('endbtns').hidden = !isHost;
  text($('endwait'), isHost ? 'New game goes back to the lobby' : 'Waiting for the admin to pick rematch or new game');
  text($('hint'), s.phase === 'lobby' || s.phase === 'ended' || !me ? '' : choking ? 'You are in the gas! Get back to clear ground.' : me.life === 'alive' ? 'WASD or arrows to drive. Space drops a bomb. Get out of the marked squares!'
    : me.life === 'ghost' ? (me.cooldown > 0 ? `Next lob in ${Math.ceil(me.cooldown)}` : 'You are a ghost. Drive around the rim, hold Space to aim, release to lob.')
    : me.life === 'dying' ? settings.lobs ? 'You blew up. Coming back as a ghost…' : 'You blew up.' : 'You are in the next game.');
  if (s.phase !== lastPhase) { lastPhase = s.phase; if (s.phase === 'countdown') { $('feed').replaceChildren(); booms = []; bits = []; } }
}
const invite = async (b: HTMLElement) => {
  const old = b.innerHTML;
  try { await navigator.clipboard.writeText(location.href); b.textContent = 'Copied'; }
  catch { prompt('Copy this link', location.href); return; } // clipboard needs https off localhost
  setTimeout(() => (b.innerHTML = old), 1200);
};
function mute() { A.toggleMute(); showMute(); }
function showMute() { $('mute').textContent = A.isMuted() ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', String(A.isMuted())); }
showMute();
$('mute').onclick = () => { $('mute').blur(); mute(); };
addEventListener('click', e => { if ((e.target as Element).closest?.('button')) A.click(); });
$('copy').onclick = () => invite($('copy'));
$('share').onclick = () => { $('share').blur(); prompt('Invite link', location.href); };
$('rematch').onclick = () => { ws?.send('{"t":"start"}'); $('rematch').blur(); };
$('new').onclick = () => ws?.send('{"t":"lobby"}');
$('leave').onclick = () => { ws?.send('{"t":"leave"}'); history.replaceState(null, '', location.pathname); exit(''); };
// Quitting ends the game for everyone, so it takes a second click.
let quitTimer = 0;
function armQuit(on: boolean) {
  clearTimeout(quitTimer);
  quitTimer = on ? window.setTimeout(armQuit, 3000, false) : 0;
  text($('quit'), on ? 'End for everyone?' : 'Quit game');
}
$('quit').onclick = () => {
  $('quit').blur(); // so Space keeps dropping bombs
  if (quitTimer) ws?.send('{"t":"lobby"}');
  armQuit(!quitTimer);
};
$('start').onclick = () => { ws?.send('{"t":"start"}'); $('start').blur(); };

// ---- events ----
const pan = (c: number) => (grid.center(c).x / grid.W) * 2 - 1;
function debris(cells: number[], count: number, now: number) {
  for (const c of cells) for (let i = 0; i < count; i++) {
    const p = grid.center(c), a = Math.random() * 7, v = 1 + Math.random() * 3;
    bits.push({ ...p, vx: Math.cos(a) * v, vy: Math.sin(a) * v, at: now, r: 0.08 + Math.random() * 0.14 });
  }
}
function onEvent(e: G.GameEvent, now: number, clock: number) {
  if (e.e === 'drop' || e.e === 'lob') A.effect(e.e, clock, pan(e.cell));
  else if (e.e === 'join') A.effect('join', clock);
  else if (e.e === 'boom') {
    booms.push({ cells: e.cells, at: now });
    if (!reduced) shake = 0.25;
    A.effect('boom', clock, pan(e.cells[0]), e.boxes.length);
    debris(e.boxes, 6, now);
  } else if (e.e === 'crumble') debris(e.cells, 3, now);
  else if (e.e === 'gas') A.effect('gas', clock);
  else {
    A.effect(e.id === myId ? 'mydeath' : 'dead', clock);
    const find = (id: number) => snap?.players.find(p => p.id === id)?.name ?? 'Someone';
    const p = document.createElement('p');
    p.textContent = !e.by ? `The gas got ${find(e.id)}` : e.id === e.by ? `${find(e.id)} blew themselves up` : `${find(e.by)} got ${find(e.id)}`;
    $('feed').prepend(p);
    while ($('feed').children.length > 6) $('feed').lastChild!.remove();
  }
}

// ---- drawing ----
const INK = '#1d1712', KRAFT = '#f0d3a3', RED = '#e2402b';
const cv = $<HTMLCanvasElement>('c'), g = cv.getContext('2d')!;
const box = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const disc = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const ring = (x: number, y: number, r: number, c: string, w: number, from = 0, to = 7) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, from, to); g.stroke(); };
const pill = (x: number, y: number, w: number, h: number, r: number, c: string, edge?: string, lw = 0.05) => {
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = c; g.fill();
  if (edge) { g.strokeStyle = edge; g.lineWidth = lw; g.stroke(); }
};
const line = (x1: number, y1: number, x2: number, y2: number, c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
// Lighten (f > 0) or darken (f < 0) a #rrggbb colour.
const shade = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16), to = f < 0 ? 0 : 255, a = Math.abs(f);
  const ch = (s: number) => Math.round(((n >> s) & 255) * (1 - a) + to * a);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};
// Pixel art from rows of letters, centred on 0,0; each letter picks a colour from pal.
const pixels = (rows: string[], pal: Record<string, string>, size: number) => {
  const s = size / rows.length;
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) box(-size / 2 + x * s, -size / 2 + y * s, s + 0.004, s + 0.004, pal[ch]); }));
};
// Stable per-cell variety without storing anything.
const hash = (c: number) => { const v = Math.sin(c * 127.1 + 3.7) * 43758.5; return v - Math.floor(v); };

function tank(p: G.PlayerView, x: number, y: number, angle: number, now: number) {
  const ghost = p.life === 'ghost', c = COLORS[p.color];
  g.save();
  g.translate(x, y + (ghost ? Math.sin(now * 3 + p.id) * 0.08 : 0));
  if (ghost) {
    // An upright ghost: its eyes and a small arrow show where it aims.
    const w = 0.31, h = 0.34;
    g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(-w, h); g.lineTo(-w, -h + w); g.arc(0, -h + w, w, Math.PI, 0); g.lineTo(w, h);
    for (let i = 0; i < 3; i++) { const x0 = w - i * 2 * w / 3, x1 = x0 - 2 * w / 3; g.quadraticCurveTo((x0 + x1) / 2, h - 0.14 - 0.04 * Math.sin(now * 5 + p.id + i * 2), x1, h); }
    g.closePath(); g.lineJoin = 'round';
    g.fillStyle = shade(c, 0.35); g.fill(); g.strokeStyle = shade(c, -0.3); g.lineWidth = 0.045; g.stroke();
    pill(-0.2, -0.27, 0.16, 0.06, 0.03, '#fff9');
    for (const ex of [-0.11, 0.11]) { disc(ex, -0.07, 0.085, '#fff'); disc(ex + Math.cos(angle) * 0.035, -0.07 + Math.sin(angle) * 0.035, 0.045, INK); }
    g.fillStyle = INK; g.beginPath(); g.ellipse(0, 0.1, 0.05, 0.07, 0, 0, 7); g.fill();
    g.save(); g.rotate(angle);
    g.beginPath(); g.moveTo(0.43, -0.07); g.lineTo(0.53, 0); g.lineTo(0.43, 0.07); g.closePath();
    g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 0.02; g.stroke();
    g.restore();
  } else {
    // A round toy tank facing +x. No gun: it drops bombs.
    const dark = shade(c, -0.45);
    g.save(); g.rotate(angle);
    g.fillStyle = '#0004'; g.beginPath(); g.ellipse(0, 0.05, 0.42, 0.4, 0, 0, 7); g.fill();
    for (const s of [-0.43, 0.23]) pill(-0.36, s, 0.72, 0.2, 0.1, '#2b2622', INK, 0.04);
    pill(-0.33, -0.3, 0.66, 0.6, 0.17, c, dark);
    pill(-0.22, -0.23, 0.3, 0.08, 0.04, '#fff7');
    disc(-0.1, 0, 0.14, shade(c, 0.3)); ring(-0.1, 0, 0.14, dark, 0.04);
    for (const ey of [-0.12, 0.12]) { disc(0.19, ey, 0.085, '#fff'); disc(0.215, ey, 0.04, INK); }
    g.restore();
  }
  g.globalAlpha = p.connected ? 1 : 0.5;
  if (p.gas > 0 && p.life === 'alive') { box(-0.42, 0.46, 0.84, 0.16, '#1d1712'); box(-0.38, 0.5, 0.76 * Math.max(0, 1 - p.gas / G.GAS_LIMIT), 0.08, '#d6e04f'); }
  // Canvas spaces letters badly at sub-pixel font sizes, so set the label in real pixels.
  const px = g.getTransform().a;
  g.scale(1 / px, 1 / px);
  g.font = `700 ${Math.max(12, px * 0.48)}px "Courier Prime"`; g.textAlign = 'center'; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = '#1d1712'; g.fillStyle = '#fff';
  g.strokeText(p.name, 0, -0.55 * px); g.fillText(p.name, 0, -0.55 * px);
  g.restore();
}
function bomb(x: number, y: number, fuse: number, ghost: boolean, color: number, scale = 1) {
  const hot = Math.sin((fuse * fuse * -6 + fuse * 2) * 4) > 0.2 || fuse < 0.2;
  const left = fuse / (ghost ? G.LOB_FUSE : settings.fuse), c = COLORS[color];
  g.save(); g.translate(x, y); g.scale(scale, scale);
  if (ghost) {
    // A skull ball; the dashed ring is the fuse left.
    disc(0, 0, 0.27, hot ? KRAFT : c); ring(0, 0, 0.27, INK, 0.05);
    disc(-0.1, -0.04, 0.065, INK); disc(0.1, -0.04, 0.065, INK);
    for (const t of [-0.08, 0, 0.08]) box(t - 0.012, 0.1, 0.024, 0.1, INK);
    g.setLineDash([0.08, 0.06]); ring(0, 0, 0.38, KRAFT, 0.045, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
  } else {
    // A pixel bomb; the bar underneath is the fuse left.
    pixels(['........y...', '.......f....', '......f.....', '....kkkk....', '...kkkkkk...', '..kkwkkkkk..', '..kwkkkkkk..', '..kkkkkkkk..', '..kkkkkkkk..', '...kkkkkk...', '....kkkk....', '............'],
      { k: hot ? KRAFT : c, w: hot ? '#fff' : shade(c, 0.5), f: '#c9a36a', y: Math.floor(fuse * 10) % 2 ? '#f2c230' : '#fff' }, 0.84);
    for (let i = 0; i < 8; i++) box(-0.28 + i * 0.07, 0.37, 0.06, 0.06, i < left * 8 ? '#f2c230' : '#3a3a3a');
  }
  g.restore();
}
// A wooden crate, a little smaller than its square so neighbors don't quite touch.
function crate(x: number, y: number) {
  g.save(); g.translate(x + 0.5, y + 0.5);
  const wood = g.createLinearGradient(0, -0.46, 0, 0.46); wood.addColorStop(0, '#b98a4e'); wood.addColorStop(1, '#8a5f2e');
  g.beginPath(); g.roundRect(-0.46, -0.46, 0.92, 0.92, 0.03); g.fillStyle = wood; g.fill();
  for (let i = 1; i < 4; i++) box(-0.468 + i * 0.23, -0.46, 0.016, 0.92, '#0004');
  line(-0.36, -0.36, 0.36, 0.36, '#7a5326', 0.1); line(0.36, -0.36, -0.36, 0.36, '#7a5326', 0.1); line(-0.36, -0.39, 0.39, 0.36, '#d7ab6c55', 0.015);
  g.strokeStyle = '#6e4a22'; g.lineWidth = 0.1; g.strokeRect(-0.41, -0.41, 0.82, 0.82);
  g.strokeStyle = '#d7ab6c66'; g.lineWidth = 0.015; g.strokeRect(-0.455, -0.455, 0.91, 0.91);
  for (const a of [-0.41, 0.41]) for (const b of [-0.41, 0.41]) disc(a, b, 0.025, '#2a1c0c');
  box(-0.46, 0.38, 0.92, 0.08, '#0003');
  g.restore();
}

function drawGas(gas: G.Gas, now: number) {
  const closing = gas.wait === 0 && gas.radius > gas.next;
  g.beginPath();
  map.forEach((_, c) => {
    const x = c % grid.W, y = Math.floor(c / grid.W), d = gasDist[c];
    // The next squares to go fill up gradually, so the edge reads as moving.
    const a = Math.max(0, Math.min(1, d - gas.radius + (closing ? 1 : 0)));
    if (d > gas.radius) {
      box(x, y, 1, 1, `rgba(166,178,44,${0.46 + (reduced ? 0 : Math.sin(now * 1.6 + hash(c) * 7) * 0.08)})`);
      g.fillStyle = '#e6ec8b2e';
      g.fillRect(x + 0.15 + hash(c) * 0.3, y + 0.15 + hash(c + 999) * 0.3, 0.4, 0.4);
    } else if (a) box(x, y, 1, 1, `rgba(214,224,79,${a * 0.3})`);
    // Outline of where the gas will stop: every side between a square that stays clear and one that doesn't.
    if (d > gas.next) return;
    const out = (cx: number, cy: number) => cx < 0 || cy < 0 || cx >= grid.W || cy >= grid.H || gasDist[cy * grid.W + cx] > gas.next;
    if (out(x, y - 1)) { g.moveTo(x, y); g.lineTo(x + 1, y); }
    if (out(x, y + 1)) { g.moveTo(x, y + 1); g.lineTo(x + 1, y + 1); }
    if (out(x - 1, y)) { g.moveTo(x, y); g.lineTo(x, y + 1); }
    if (out(x + 1, y)) { g.moveTo(x + 1, y); g.lineTo(x + 1, y + 1); }
  });
  g.strokeStyle = '#1d1712'; g.lineWidth = 0.2; g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 0.09; g.stroke();
}

function draw(now: number, dt: number) {
  const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  const pw = Math.round(r.width * dpr), ph = Math.round(r.height * dpr);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pw, ph);
  if (!snap || !map.length) return;
  const k = Math.min(pw / (grid.W + 4.4), ph / (grid.H + 4.4));
  shake = Math.max(0, shake - dt);
  g.setTransform(k, 0, 0, k, (pw - grid.W * k) / 2 + (Math.random() - 0.5) * shake * k * 0.8, (ph - grid.H * k) / 2 + (Math.random() - 0.5) * shake * k * 0.8);

  g.strokeStyle = '#f0d3a355'; g.lineWidth = 0.06; g.setLineDash([0.3, 0.3]); g.strokeRect(-G.RIM, -G.RIM, grid.W + 2 * G.RIM, grid.H + 2 * G.RIM); g.setLineDash([]);
  box(-0.3, -0.3, grid.W + 0.6, grid.H + 0.6, '#2a2a2a');
  box(0, 0, grid.W, grid.H, '#0e0d0c');
  for (let i = 0; i <= grid.W; i++) for (let j = 0; j <= grid.H; j++) { box(i - 0.07, j - 0.009, 0.14, 0.018, '#f0d3a33d'); box(i - 0.009, j - 0.07, 0.018, 0.14, '#f0d3a33d'); }

  // Squares about to be blasted get red stripes that darken as the fuse runs down.
  const slide = reduced ? 0 : (now * 0.3) % 0.25;
  for (const b of snap.bombs) for (const c of grid.blast(map, b.cell, b.range).cells) {
    const x = c % grid.W, y = Math.floor(c / grid.W);
    g.save(); g.beginPath(); g.rect(x, y, 1, 1); g.clip();
    g.globalAlpha = 0.35 + (1 - b.fuse / settings.fuse) * 0.6; g.fillStyle = RED;
    for (let i = -6; i < 6; i++) { const l = x + i * 0.25 + slide; g.beginPath(); g.moveTo(l, y); g.lineTo(l + 0.12, y); g.lineTo(l + 1.12, y + 1); g.lineTo(l + 1, y + 1); g.fill(); }
    g.restore();
  }
  map.forEach((v, c) => {
    if (v === G.FLOOR) return;
    const x = c % grid.W, y = Math.floor(c / grid.W);
    if (v === G.BOX) crate(x, y);
    else {
      box(x, y, 1, 1, '#737d83');
      box(x, y, 1, 0.125, '#c6ced2'); box(x, y, 0.125, 1, '#c6ced2');
      box(x + 0.875, y, 0.125, 1, '#2b3034'); box(x, y + 0.875, 1, 0.125, '#2b3034');
      for (const a of [0.125, 0.75]) for (const b of [0.125, 0.75]) box(x + a, y + b, 0.125, 0.125, '#3d454a');
    }
  });
  booms = booms.filter(b => now - b.at < 0.4);
  for (const b of booms) {
    const a = 1 - (now - b.at) / 0.4;
    for (const c of b.cells) { const p = grid.center(c), s = 0.5 * (0.6 + a * 0.4); box(p.x - s, p.y - s, s * 2, s * 2, `rgba(242,138,36,${a})`); box(p.x - s / 2, p.y - s / 2, s, s, `rgba(255,243,200,${a})`); }
  }
  bits = bits.filter(b => now - b.at < 0.7);
  for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; box(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2, `rgba(169,122,62,${1 - (now - b.at) / 0.7})`); }
  if (snap.gas) drawGas(snap.gas, now);
  for (const b of snap.bombs) { const p = grid.center(b.cell); bomb(p.x, p.y, b.fuse, b.ghost, b.color); }

  // Everyone else is drawn slightly in the past, blended between two known positions.
  const t = now - offset - 0.1;
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].at > t) i--;
  const A = snaps[i].s, B = (snaps[i + 1] ?? snaps[i]).s;
  const f = B.time > A.time ? Math.max(0, Math.min(1, (t - A.time) / (B.time - A.time))) : 0;
  err.x *= Math.exp(-dt * 14); err.y *= Math.exp(-dt * 14);
  for (const p of snap.players) {
    if (p.life === 'spectator' || p.life === 'dying') continue;
    if (p.id === myId && body) { tank(p, body.x + err.x, body.y + err.y, body.angle, now); continue; }
    const a = A.players.find(q => q.id === p.id) ?? p, b = B.players.find(q => q.id === p.id) ?? a;
    const jump = a.life !== b.life || Math.hypot(a.x - b.x, a.y - b.y) > 2;
    tank(p, jump ? b.x : a.x + (b.x - a.x) * f, jump ? b.y : a.y + (b.y - a.y) * f, b.angle, now);
  }
  for (const l of snap.lobs) {
    const to = grid.center(l.cell), u = 1 - l.left / G.LOB_FLIGHT;
    g.save(); g.shadowColor = '#ff4d3d'; g.shadowBlur = 0.14 * k; g.setLineDash([0.16, 0.1]); g.lineDashOffset = reduced ? 0 : -now * 0.5;
    ring(to.x, to.y, 0.36, '#ff4d3d', 0.05); disc(to.x, to.y, 0.05, '#ff4d3d'); g.restore();
    bomb(l.from.x + (to.x - l.from.x) * u, l.from.y + (to.y - l.from.y) * u - Math.sin(u * Math.PI) * 2, G.LOB_FUSE, true, l.color, 1 + Math.sin(u * Math.PI) * 0.5);
  }
  const me = snap.players.find(p => p.id === myId);
  if (me?.life === 'ghost' && me.charge && body) {
    const c = grid.lobTarget(body, me.charge, map);
    if (c >= 0) { const p = grid.center(c); g.setLineDash([0.1, 0.08]); ring(p.x, p.y, 0.38, '#fff', 0.06); g.setLineDash([]); disc(p.x, p.y, 0.05, '#fff'); }
  }
}

let last = performance.now(), owed = 0;
function frame(ms: number) {
  const dt = Math.min(0.1, Math.max(0, (ms - last) / 1000));
  last = ms; owed += dt;
  for (; owed >= G.TICK; owed -= G.TICK) tick();
  draw(performance.now() / 1000, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
