import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { same } from '../../kit/ui/dom.ts';
import { COLORS, MAX_PLAYERS, type Person, type RoomView } from '../protocol.ts';
import { TalkMark } from './call.tsx';
import { Copy } from './copy.tsx';
import { blocked, crowd, headcount, hostName, isHost, range } from './facts.ts';
import type { Manifest } from './game.ts';
import { games, partOf } from './games.ts';
import { clear, teach } from './howto.tsx';
import { inviteLink, watchLink } from './links.ts';
import { picks } from './memory.ts';
import { HomeTip } from './home.tsx';
import type { Session } from './session.ts';
import type { Talk, Voice } from './voice.ts';

/** What the lobby draws from. Its parts are only drawn once there is a room. */
type In = { s: Session; room: RoomView };
const at = ({ s, room }: In) => ({ room, id: s.id });

export const Tiles = ({ code }: { code: string }) => <>{[...code].map((c, i) => <i key={i}>{c}</i>)}</>;

// ---- who is here ----
function Seat({ p, me, host, talk }: { p: Person; me: boolean; host: boolean; talk: Talk }) {
  return <li class={p.connected ? '' : 'away'} data-who={p.id} style={{ '--c': COLORS[p.color] }}>
    <i /><TalkMark talk={talk} /><b>{p.name}</b><small>{[me && 'You', host && 'Host', !p.connected && 'Away'].filter(Boolean).join(', ')}</small>
  </li>;
}
export const Party = ({ s, room, v }: In & { v: Voice }) => <>
  {!s.spectating && <HomeTip />}
  <div id="invite">
    <p>Room code<span id="crowd">{crowd(room)}</span></p><div class="tiles" id="bigcode"><Tiles code={s.code} /></div>
    <Copy id="copy" link={() => inviteLink(s.code)}>Copy invite link</Copy><Copy id="copywatch" link={() => watchLink(s.code)}>Copy spectator link</Copy>
  </div>
  <ul id="seats" aria-label="Players">
    {room.players.map(p => <Seat key={p.id} p={p} me={p.id === s.id} host={p.id === room.host} talk={v.talk(p.id)} />)}
    {Array.from({ length: MAX_PLAYERS - room.players.length }, (_, i) => <li key={`free${i}`} class="free" aria-hidden="true"><i /></li>)}
  </ul>
</>;

// ---- choosing a game ----
const SHELF = 9; // slots on the shelf; ones without a game yet stay empty
/** A game's box, as on the shelf. Its art is our own file, bundled at build time. */
const Cover = ({ g, note }: { g: Manifest; note: string }) => <>
  <div class="art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: g.art }} /><b>{g.info.name}</b><span>{g.info.tagline}</span><small>{note}</small>
</>;
export function Pick({ s, room }: In) {
  const host = isHost(at({ s, room }));
  const pick = (g: Manifest) => { void partOf(g)().catch(() => {}); s.send({ t: 'pick', game: g.info.id, settings: picks(g.info).get() }); };
  return <>
    <h2 id="pickhead">{host ? 'Choose a game' : `${hostName(room)} is choosing a game`}</h2>
    <div id="shelf">
      {games.map(g => {
        const why = blocked(room, g.info);
        // One that doesn't fit still opens, to read how to play and set it up.
        return <button key={g.info.id} class={why ? 'cover unfit' : 'cover'} disabled={!host} onClick={() => pick(g)}><Cover g={g} note={why || range(g.info.players)} /></button>;
      })}
      {Array.from({ length: Math.max(0, SHELF - games.length) }, (_, i) => <div key={i} class="slot" aria-hidden="true" />)}
    </div>
  </>;
}

// ---- setting it up ----
function learn() {
  const e = document.getElementById('howto')!;
  e.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  e.focus({ preventScroll: true });
}
function Choices({ s, room, g: { info } }: In & { g: Manifest }) {
  const host = isHost(at({ s, room }));
  const set = (k: string, value: number) => {
    picks(info).set({ ...picks(info).get(), [k]: value });
    s.send({ t: 'set', key: k, value });
  };
  return <>{Object.entries(info.settings).map(([k, { label, options }]) => <label key={k}>{label}
    <select value={String(room.settings[k])} disabled={!host} onChange={e => set(k, Number(e.currentTarget.value))}>
      {options.map(([v, words]) => <option key={v} value={String(v)}>{words}</option>)}
    </select>
  </label>)}</>;
}
/** Keyed by its game, so each one starts afresh. */
export function Setup({ s, room, g }: In & { g: Manifest }) {
  const { info } = g, host = isHost(at({ s, room })), why = blocked(room, info), key = same([room.settings, host]), howto = useRef<HTMLElement>(null);
  // Redrawn only on a real change, so a choice doesn't flicker back while it is on its way to the server. Preact skips a component that is the very same one as before, but not plain elements.
  const settings = useMemo(() => <Choices s={s} room={room} g={g} />, [key]);
  useLayoutEffect(() => teach(howto.current!, info.name, partOf(g), () => room.settings), [key]);
  useLayoutEffect(() => { const box = howto.current!; return () => clear(box); }, []);
  return <>
    <button id="change" hidden={!host} onClick={() => s.send({ t: 'pick', game: '' })}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M17 10H4m6-6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" /></svg>Back to games</button>
    <div id="chosen"><div id="box"><div class="cover"><Cover g={g} note={range(info.players)} /></div></div><p id="about">{info.about}</p><div id="more"><button id="learn" onClick={learn}>How to play</button>{g.extra && <button id="extra" title="Opens in a new tab" onClick={() => window.open(g.extra!.href, '_blank', 'noopener')}>{g.extra.label}</button>}</div></div>
    <div id="rules">
      <h2>Settings</h2><div id="settings" role="group" aria-label="Game settings">{settings}</div>
      <button id="reset" hidden={!host} disabled={Object.entries(info.settings).every(([k, v]) => room.settings[k] === v.value)} onClick={() => { picks(info).set({}); s.send({ t: 'reset' }); }}>Reset settings</button>
      <button id="start" class="go" hidden={!host} disabled={!!why} onClick={() => s.send({ t: 'start' })}>{headcount(room) > 1 || why ? 'Start game' : 'Practice alone'}</button>
      <p id="wait" role="status">{why || (host ? '' : `Waiting for ${hostName(room)} to start`)}</p>
    </div>
    <article id="howto" tabIndex={-1} ref={howto} />
  </>;
}
