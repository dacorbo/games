import { useEffect, useState } from 'preact/hooks';
import { isMuted, toggleMute, type Channel } from './audio.ts';
import { canHandOver, inGame, isHost } from './facts.ts';
import { gameOf } from './games.ts';
import { Copy } from './copy.tsx';
import { inviteLink } from './links.ts';
import type { Session } from './session.ts';

export const MUTES: { ch: Channel; name: string; code: string; title: string }[] = [
  { ch: 'music', name: 'Music', code: 'KeyM', title: 'Turn music on or off (M)' },
  { ch: 'effects', name: 'Effects', code: 'KeyN', title: 'Turn sound effects on or off (N)' },
];
/** What the page is called: the game being played, if there is one. */
export const pageName = ({ room }: Session) => (room && inGame(room) && gameOf(room.game)?.info.name) || 'Game Night';

export const Title = ({ s }: { s: Session }) => <>
  <b id="mark">{pageName(s)}</b><span id="badge" hidden={!s.spectating}>{s.waiting ? `Waiting for ${s.code}` : `Spectating ${s.code}`}</span>
</>;

/** This ends the match for everyone, so it takes a second click. */
function EndMatch({ act }: { act: () => void }) {
  const [armed, arm] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(arm, 3000, false);
    return () => clearTimeout(t);
  }, [armed]);
  return <button id="endmatch" onClick={e => { e.currentTarget.blur(); if (armed) act(); arm(!armed); }}>{armed ? 'End for everyone?' : 'End match'}</button>;
}

export function Tools({ s, redraw, handOver, leave }: { s: Session; redraw: () => void; handOver: () => void; leave: () => void }) {
  const { room, id } = s, here = room && { room, id };
  // Focus is dropped so Space goes to the game, not the button.
  const full = (e: { currentTarget: HTMLElement }) => { e.currentTarget.blur(); void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
  return <>
    {here && canHandOver(here) && <button id="handover" onClick={handOver}>Change host</button>}
    {here && isHost(here) && room.phase === 'match' && <EndMatch act={() => s.send({ t: 'setup' })} />}
    <button id="full" hidden={!s.spectating || !document.fullscreenEnabled} onClick={full}>{document.fullscreenElement ? 'Exit full screen' : 'Full screen'}</button>
    {MUTES.map(({ ch, name, title }) =>
      <button key={ch} id={ch} title={title} aria-pressed={isMuted(ch) ? 'true' : 'false'} onClick={e => { e.currentTarget.blur(); toggleMute(ch); redraw(); }}>{`${name} ${isMuted(ch) ? 'off' : 'on'}`}</button>)}
    <Copy id="share" title="Copy invite link" link={() => inviteLink(s.code)} blur>Code <b id="code">{s.code}</b></Copy>
    <button id="leave" onClick={leave}>{s.spectating ? (s.waiting ? 'Stop waiting' : 'Stop watching') : 'Leave room'}</button>
  </>;
}
