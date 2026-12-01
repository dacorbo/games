// The volume sliders.
import { render } from 'preact';
import { click, startAudio } from './audio.ts';
import { gameOf } from './games.ts';
import { $ } from './page.ts';
import { CHANNELS, MAX, onVolume, setVolume, toggleMute, volume, volumePlace, type Channel } from './volume.ts';

export const MUTES: Record<string, Channel> = { KeyM: 'music', KeyN: 'effects' };
const NAMES = { music: 'Music', effects: 'Effects' }, KEYS = { music: 'M', effects: 'N' };
const dialog = $<HTMLDialogElement>('volume');

export function openSound() { draw(); dialog.showModal(); }
export const closeSound = () => dialog.close();
/** What the button that opens them says, so that M and N can be seen to work. */
export function soundLabel() {
  const music = !volume('music'), effects = !volume('effects');
  return music && effects ? 'Sound off' : music ? 'Music off' : effects ? 'Effects off' : 'Sound';
}
function release(ch: Channel, to: number) {
  setVolume(ch, to, true);
  if (ch === 'effects') { startAudio(); click(); }
}
function draw() {
  render(<>
    <h2 id="volumehead">{`${gameOf(volumePlace())?.info.name ?? 'Lobby'} volume`}</h2>
    {CHANNELS.map(ch => <label key={ch}><span>{NAMES[ch]} <kbd>{KEYS[ch]}</kbd></span>
      <input type="range" data-channel={ch} min={0} max={MAX} step={1} value={volume(ch)} aria-label={NAMES[ch]}
        onInput={e => setVolume(ch, +e.currentTarget.value)} onChange={e => release(ch, +e.currentTarget.value)} />
      <output>{volume(ch) ? `${volume(ch)}%` : 'Off'}</output>
    </label>)}
    <button id="closevolume" onClick={closeSound}>Done</button>
  </>, dialog);
}
onVolume(() => { if (dialog.open) draw(); });
// Anywhere outside it closes it. A press that began on a slider and ended out there doesn't.
dialog.addEventListener('pointerdown', e => {
  const r = dialog.getBoundingClientRect();
  if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) closeSound();
});
// Keys are the dialog's while it is up, so these two are done here.
dialog.addEventListener('keydown', e => {
  const ch = MUTES[e.code];
  if (ch && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); toggleMute(ch); }
});
// The browser gives focus back to the button, where Space would press it again instead of going to the game.
dialog.addEventListener('close', () => { if (document.body.dataset.screen === 'game') (document.activeElement as HTMLElement | null)?.blur(); });
$('joinsound').onclick = openSound;
