import { Copy } from './copy.tsx';
import { inviteLink } from './links.ts';
import { Tiles } from './lobby.tsx';
import type { Session } from './session.ts';

/** Waiting for someone to create a room. */
export function Waiting({ s }: { s: Session }) {
  return <>
    <div class="tiles" id="waitcode" aria-hidden="true"><Tiles code={s.code} /></div>
    <div role="status"><h2 id="waithead">{`Waiting for room ${s.code}`}</h2><p id="waitstatus">{s.status}</p></div>
    <div id="waitbar" aria-hidden="true" />
    <Copy id="copywait" link={() => inviteLink(s.code)}>Copy invite link</Copy>
  </>;
}
