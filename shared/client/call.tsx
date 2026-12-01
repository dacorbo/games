// What the voice call looks like: its buttons, and the mark beside everyone who is in it.
import type { Talk, Voice } from './voice.ts';

const MIC = 'M10 2.5a2.5 2.5 0 0 0-2.5 2.5v4.5a2.5 2.5 0 0 0 5 0V5A2.5 2.5 0 0 0 10 2.5zM5 9a5 5 0 0 0 10 0M10 14v3.5', PHONE = 'M4 3h3l1.5 4-2 1.5a9 9 0 0 0 5 5l1.5-2 4 1.5v3a1 1 0 0 1-1 1A13 13 0 0 1 3 4a1 1 0 0 1 1-1z';
const Icon = ({ d, off }: { d: string; off?: boolean }) => <svg class="icon" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={d} />{off && <path d="M3 3l14 14" />}</svg>;

export const MUTE_KEY = 'KeyJ';
/** Focus is dropped, so Space goes to the game and not the button. */
const press = (run: () => void) => (e: { currentTarget: HTMLElement }) => { e.currentTarget.blur(); run(); };
export function Call({ v }: { v: Voice }) {
  const mic = v.listening ? 'No mic' : v.muted ? 'Mic off' : 'Mic on';
  return v.on ? <>
    <button id="mic" key="mic" title={v.listening ? 'You can only listen' : 'Turn your microphone on or off (J)'} aria-label={mic} aria-pressed={v.muted ? 'true' : 'false'} disabled={v.listening} onClick={press(() => v.toggleMute())}><Icon d={MIC} off={v.muted} /><span>{mic}</span></button>
    <button id="hangup" key="hangup" title="Leave the voice call" aria-label="Leave call" onClick={press(() => v.leave())}><Icon d={PHONE} off /><span>Leave call</span></button>
  </> : <button id="call" key="call" title="Talk with everyone in the room" aria-label="Join call" onClick={press(() => void v.join())}><Icon d={PHONE} /><span>Join call</span></button>;
}

const WORDS: Record<Exclude<Talk, ''>, string> = { on: 'In the call', muted: 'Muted', connecting: 'Connecting to the call', unreachable: 'Your networks can’t connect a call' };
export const TalkMark = ({ talk }: { talk: Talk }) => talk ? <em class={`talk ${talk}`} role="img" aria-label={WORDS[talk]} title={WORDS[talk]}><Icon d={MIC} off={talk === 'muted' || talk === 'unreachable'} /></em> : null;
