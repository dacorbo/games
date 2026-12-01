// Says when the server has moved on to a newer Bonus Room than this page.
import { BUILD, reload, stale, tried } from './fresh.ts';
import type { Session } from './session.ts';

const now = (s: Session) => (s.joined ? stale(BUILD, s.build, document.body.dataset.screen, tried()) : '');
const go = (s: Session) => reload({ code: s.code, spectating: s.spectating, name: s.name }, s.build);
export const Update = ({ s }: { s: Session }) => now(s) ? <>
  <span>The game was updated. Reload to keep playing.</span>
  <button id="reload" onClick={() => go(s)}>Reload<kbd> (Menu button)</kbd></button>
</> : null;
/** Nothing is lost by reloading in the lobby, so there it happens by itself. */
export function act(s: Session) { if (now(s) === 'reload') go(s); }
