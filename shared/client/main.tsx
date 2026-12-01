import './style.css';
import './load.css';
import './touch.ts'; // says whether a finger is used, before any game has loaded
import { render, type ComponentChild } from 'preact';
import { onKey } from '../../kit/input/guard.ts';
import { same, text } from '../../kit/ui/dom.ts';
import { TICK, type RoomView } from '../protocol.ts';
import * as A from './audio.ts';
import { Update, act } from './update.tsx';
import { crowd, inGame, moved } from './facts.ts';
import { gameOf } from './games.ts';
import { drawHeirs, handOver } from './heirs.tsx';
import { drawPictures } from './howto.tsx';
import { joinScreen, showCode } from './join.ts';
import { part, showLoading } from './load.ts';
import { inviteLink, watchLink } from './links.ts';
import { Party, Pick, Setup } from './lobby.tsx';
import { End, Roster } from './match.tsx';
import { names, tokens } from './memory.ts';
import { menu } from './menu.ts';
import { $ } from './page.ts';
import { Play } from './play.ts';
import { Session } from './session.ts';
import { MUTE_KEY } from './call.tsx';
import { MUTES, closeSound, drawSound } from './sound.tsx';
import { Title, Tools, pageName } from './toolbar.tsx';
import { LOBBY, onVolume, toggleMute, useVolume } from './volume.ts';
import { Voice } from './voice.ts';
import { Waiting } from './waiting.tsx';

const now = () => performance.now() / 1000;
const s = new Session({
  open: () => new WebSocket(location.origin.replace(/^http/, 'ws') + (import.meta.env.DEV ? '/ws' : '')),
  now, later: (run, ms) => void setTimeout(run, ms), tokens,
  clock: { reset: A.resetClock, sample: A.clockSample },
}, { changed: draw, entered, room: update, view: (v, own) => play.seen(v, own), news: t => play.feed(t), call: c => voice.joined(c), signal: (from, c, data) => voice.heard(from, c, data), adrift: () => play.banner('Reconnecting…'), left });
const play = new Play(s, roster);
const voice = new Voice({ send: m => s.send(m), changed: draw, tell: t => { s.tell(t); play.feed(t); } });
s.name = names.get();

const blur = () => (document.activeElement as HTMLElement | null)?.blur();
function entered() {
  voice.entered();
  play.close(); // a reconnect starts the game's screen afresh
  history.replaceState(null, '', s.spectating ? watchLink(s.code) : inviteLink(s.code));
  document.body.toggleAttribute('data-watching', s.spectating);
  if (!s.waiting) return;
  useVolume(LOBBY);
  A.stopMusic(); // the room may have just closed
  document.body.dataset.game = '';
  document.body.dataset.screen = 'waiting';
  blur();
}
function update(room: RoomView, was: RoomView | null) {
  if (was && room.players.some(p => !was.players.some(q => q.id === p.id))) A.effect(A.joinSound, room.clock);
  // Before the music, which isn't fetched where it is turned off.
  useVolume(inGame(room) ? room.game : LOBBY);
  voice.saw(room, s.id);
  A.setCues(room.music);
  const g = gameOf(room.game), playing = !!g && inGame(room), { dataset } = document.body;
  dataset.screen = playing ? 'game' : 'lobby';
  dataset.phase = room.phase;
  dataset.game = playing ? g.info.id : '';
  if (moved(was, room)) {
    closeSound();
    scrollTo(0, 0);
    $('lobby').scrollTop = 0;
    blur();
  }
  if (!playing) play.close();
  else if (!play.on || was?.matches !== room.matches) play.open(g);
}
function left() {
  closeSound(); useVolume(LOBBY);
  voice.leave();
  A.stopMusic(); play.close();
  document.body.dataset.screen = 'join'; delete document.body.dataset.watching;
  if (document.fullscreenElement) void document.exitFullscreen();
  showCode();
}
function leave() {
  history.replaceState(null, '', location.pathname);
  s.leave();
}

// ---- drawing ----
const put = (id: string, what: ComponentChild) => render(what, $(id));
function draw() {
  const { room } = s;
  text($('error'), s.error); text($('notice'), s.notice);
  // Back from a reconnect, what was there stays until the first word of the room.
  if (s.joined && !s.waiting && !room) return;
  document.title = pageName(s);
  drawSound(voice);
  put('title', <Title s={s} />);
  put('tools', <Tools s={s} v={voice} handOver={handOver} leave={leave} />);
  if (s.waiting) put('waiting', <Waiting s={s} />);
  drawHeirs(s);
  put('update', <Update s={s} />);
  act(s);
  if (!room) return;
  const g = gameOf(room.game);
  put('party', <Party s={s} v={voice} room={room} />);
  put('pick', <Pick s={s} room={room} />);
  put('setup', g && <Setup key={g.info.id} s={s} room={room} g={g} />);
  put('end', <End s={s} room={room} />);
  text($('gamecrowd'), crowd(room));
  roster();
}
let listed = '';
/** Games mark players as often as they like, so this only draws when something differs. */
function roster() {
  if (!s.room) return;
  const key = same([s.room.players, play.marks, s.id, s.spectating, s.room.players.map(p => voice.talk(p.id))]);
  if (key === listed) return;
  listed = key;
  put('roster', <Roster s={s} v={voice} room={s.room} marks={play.marks} />);
}
/** `?edit` opens paintball's level editor in place of the join screen, without a room. Only then is it fetched. */
const editor = part('games/paintball/editor/editor.tsx', () => import('../../games/paintball/editor/editor.tsx'));
if (new URLSearchParams(location.search).has('edit')) {
  document.body.dataset.screen = 'edit';
  const box = document.body.appendChild(document.createElement('main'));
  box.id = 'edit';
  showLoading(box, 'The level editor', editor, () => true, it => it.open(box));
} else {
  draw();
  joinScreen(s);
}

let last = performance.now(), owed = 0;
function frame(ms: number) {
  const dt = Math.min(0.1, Math.max(0, (ms - last) / 1000));
  last = ms; owed += dt;
  menu(ms / 1000);
  drawPictures(ms / 1000);
  for (; owed >= TICK; owed -= TICK) if (s.room?.phase === 'match' && s.connected) play.screen?.tick?.();
  play.screen?.frame?.(now(), dt, owed / TICK);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
setInterval(() => s.sync(), 2000);

// ---- everywhere ----
onKey(new AbortController().signal, Object.fromEntries(Object.entries(MUTES).map(([code, ch]) => [code, () => {
  if (!s.joined) return false;
  toggleMute(ch);
}])), { buttons: true });
onVolume(draw);
onKey(new AbortController().signal, { [MUTE_KEY]: () => { if (!voice.on) return false; voice.toggleMute(); } }, { buttons: true });
addEventListener('gamepadconnected', e => {
  if (e.gamepad.mapping !== 'standard') s.tell('This browser can’t read your controller. Try another browser.');
});
addEventListener('click', e => { if ((e.target as Element).closest?.('button')) A.click(); });
document.addEventListener('fullscreenchange', draw);
