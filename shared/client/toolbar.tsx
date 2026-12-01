import { useEffect, useState } from 'preact/hooks';
import { canHandOver, inGame, isHost } from './facts.ts';
import { EXPAND, Icon } from './icon.tsx';
import { gameOf } from './games.ts';
import { Call } from './call.tsx';
import { Copy } from './copy.tsx';
import { inviteLink } from './links.ts';
import { openSound, soundLabel } from './sound.tsx';
import type { Session } from './session.ts';
import { Voice } from './voice.ts';

/** What the page is called: the game being played, if there is one. */
export const pageName = ({ room }: Session) => (room && inGame(room) && gameOf(room.game)?.info.name) || 'Bonus Room';

export const Title = ({ s }: { s: Session }) => <>
  <b id="mark">{pageName(s)}</b><span id="badge" hidden={!s.spectating}>{s.waiting ? `Waiting for ${s.code}` : `Spectating ${s.code}`}</span>
</>;

/** For what can't be taken back partway through a match, so it takes a second click. */
function Twice({ id, sure, act, children }: { id: string; sure: string; act: () => void; children: string }) {
  const [armed, arm] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(arm, 3000, false);
    return () => clearTimeout(t);
  }, [armed]);
  return <button id={id} onClick={e => { e.currentTarget.blur(); if (armed) act(); arm(!armed); }}>{armed ? sure : children}</button>;
}

export function Tools({ s, v, handOver, leave }: { s: Session; v: Voice; handOver: () => void; leave: () => void }) {
  const { room, id } = s, here = room && { room, id };
  const fullName = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  // Focus is dropped so Space goes to the game, not the button.
  const full = (e: { currentTarget: HTMLElement }) => { e.currentTarget.blur(); void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); };
  return <>
    {here && canHandOver(here) && <button id="handover" onClick={handOver}>Change host</button>}
    {here && isHost(here) && room.phase === 'match' && <Twice id="endmatch" sure="End for everyone?" act={() => s.send({ t: 'setup' })}>End match</Twice>}
    <button id="full" hidden={!here && !s.spectating || !document.fullscreenEnabled} aria-label={fullName} onClick={full}><Icon d={EXPAND} /><span>{fullName}</span></button>
    {Voice.works && here && !s.spectating && <Call v={v} />}
    <button id="sound" title="Volume of music, effects and voices" onClick={e => { e.currentTarget.blur(); openSound(); }}>{soundLabel()}</button>
    <Copy id="share" title="Copy invite link" link={() => inviteLink(s.code)} blur>Code <b id="code">{s.code}</b></Copy>
    {!s.spectating && room?.phase === 'match'
      ? <Twice key="sure" id="leave" sure="Sure?" act={leave}>Leave</Twice>
      : <button key="leave" id="leave" onClick={leave}>{s.spectating ? (s.waiting ? 'Stop waiting' : 'Stop watching') : 'Leave room'}</button>}
  </>;
}
