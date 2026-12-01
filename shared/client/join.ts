// The front page. The form is in index.html, so that it shows at once. The games' covers follow.
import { text } from '../../kit/ui/dom.ts';
import { CODE } from '../protocol.ts';
import { comingBack } from './fresh.ts';
import { startAudio } from './audio.ts';
import { games } from './games.ts';
import { linked } from './links.ts';
import { names } from './memory.ts';
import { $ } from './page.ts';
import type { Session } from './session.ts';

const nameBox = $<HTMLInputElement>('name'), codeBox = $<HTMLInputElement>('room');
const tiles = [...$('tiles').querySelectorAll('i')];
let watching = false;
function showTiles() {
  codeBox.value = codeBox.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  tiles.forEach((t, i) => { t.textContent = codeBox.value[i] ?? ''; t.className = i === Math.min(codeBox.value.length, 2) ? 'at' : ''; });
}
/** Types in the code from the address. */
export function showCode() { codeBox.value = linked(); showTiles(); }
function showMode() {
  const on = watching;
  $('who').hidden = $('create').hidden = nameBox.disabled = on;
  text($('swap'), on ? 'Play instead' : 'Spectate a room');
  text($('enter'), on ? 'Spectate room' : 'Join room');
  text($('codehelp'), on ? 'Type the code of a room to watch it on this screen. If nobody has created it yet, you can wait for it. You won’t take a player’s place.' : 'Type a friend’s code to join them, or make up your own to start a new room.');
}
export function joinScreen(s: Session) {
  function enter(code: string, joining: boolean) {
    if (!nameBox.reportValidity()) return;
    if (joining && !CODE.test(code)) { s.complain('Enter a 3-character room code.'); codeBox.focus(); return; }
    const spectating = watching, name = spectating ? undefined : nameBox.value.trim();
    if (name !== undefined) names.set(name);
    startAudio();
    s.enter({ code, spectating, name });
  }
  nameBox.value = s.name;
  codeBox.oninput = showTiles;
  showCode();
  watching = new URLSearchParams(location.search).has('watch');
  $('swap').onclick = () => { watching = !watching; showMode(); s.complain(''); };
  // As pictures, since art put straight into a page that is hidden later would hide the gradients other copies of it use.
  $('covers').replaceChildren(...games.map(g => Object.assign(new Image(), { alt: '', src: `data:image/svg+xml,${encodeURIComponent(g.art)}` })));
  showMode();
  if (watching) codeBox.focus();
  $('form').onsubmit = e => { e.preventDefault(); enter(codeBox.value, true); };
  $('create').onclick = () => enter('', false);
  const back = comingBack();
  if (back && CODE.test(back.code)) {
    startAudio(); // silent until something is pressed
    s.enter({ ...back, name: back.spectating ? undefined : back.name });
  }
}
