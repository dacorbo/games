// The volume sliders.
import { render } from 'preact';
import { click, startAudio } from './audio.ts';
import { gameOf } from './games.ts';
import { $ } from './page.ts';
import { TalkMark } from './call.tsx';
import type { Voice } from './voice.ts';
import { voiceLevel } from './voices.ts';
import { CHANNELS, MAX, onVolume, setVolume, toggleMute, volume, volumePlace, type Channel } from './volume.ts';

export const MUTES: Record<string, Channel> = { KeyM: 'music', KeyN: 'effects' };
const NAMES = { music: 'Music', effects: 'Effects' }, KEYS = { music: 'M', effects: 'N' };
const dialog = $<HTMLDialogElement>('volume');
let voice: Voice | null = null;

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
const percent = (level: number) => (level ? `${level}%` : 'Off');
/** Brings the sliders for people in the call up to date. */
export function drawSound(v: Voice) { voice = v; if (dialog.open) draw(); }
function Voices({ v }: { v: Voice }) {
  const people = v.others();
  return people.length ? <section aria-labelledby="voiceshead">
    <h3 id="voiceshead">Voice call</h3>
    {people.map(p => {
      const level = voiceLevel(p.name), set = (e: { currentTarget: HTMLInputElement }) => v.setLevel(p.name, +e.currentTarget.value);
      return <label key={p.id} data-who={p.id}><span><b>{p.name}</b><TalkMark talk={v.talk(p.id)} /></span>
        <input type="range" data-voice={p.id} min={0} max={MAX} step={1} value={level} aria-label={`${p.name}’s voice`} onInput={set} onChange={set} />
        <output>{percent(level)}</output>
      </label>;
    })}
  </section> : null;
}
function draw() {
  render(<>
    <h2 id="volumehead">{`${gameOf(volumePlace())?.info.name ?? 'Lobby'} volume`}</h2>
    {CHANNELS.map(ch => <label key={ch}><span>{NAMES[ch]} <kbd>{KEYS[ch]}</kbd></span>
      <input type="range" data-channel={ch} min={0} max={MAX} step={1} value={volume(ch)} aria-label={NAMES[ch]}
        onInput={e => setVolume(ch, +e.currentTarget.value)} onChange={e => release(ch, +e.currentTarget.value)} />
      <output>{percent(volume(ch))}</output>
    </label>)}
    {voice && <Voices key="voices" v={voice} />}
    <button id="closevolume" key="close" onClick={closeSound}>Done</button>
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
