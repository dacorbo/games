// Changing the host.
import { render } from 'preact';
import { COLORS } from '../protocol.ts';
import { canHandOver, heirs } from './facts.ts';
import { $ } from './page.ts';
import type { Session } from './session.ts';

const dialog = $<HTMLDialogElement>('heirs');
export const handOver = () => dialog.showModal();
$('keephost').onclick = () => dialog.close();
export function drawHeirs(s: Session) {
  const { room, id } = s;
  if (!room || !canHandOver({ room, id })) dialog.close();
  if (!room) return;
  const at = (document.activeElement as HTMLElement | null)?.dataset.heir;
  const pick = (to: number) => { s.send({ t: 'host', id: to }); dialog.close(); };
  render(heirs({ room, id }).map(p => <li key={p.id}>
    <button data-heir={p.id} disabled={!p.connected} style={{ '--c': COLORS[p.color] }} onClick={() => pick(p.id)}><i /><span>{p.name}</span><small>{p.connected ? '' : 'Away'}</small></button>
  </li>), $('heirlist'));
  // Redrawing keeps the keyboard or controller on the same person, or else somewhere in here.
  const to = at && (dialog.querySelector<HTMLElement>(`[data-heir="${at}"]:enabled`) ?? $('keephost'));
  if (to && to !== document.activeElement) to.focus();
}
