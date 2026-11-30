// The field itself, with three.js, is fetched once this has loaded, so that the tutorial doesn't wait for it.
import './style.css';
import * as A from '../../shared/client/audio.ts';
import { Outdated, part } from '../../shared/client/load.ts';
import { padReader, usingPad } from '../../shared/client/pad.ts';
import { touchButton, touchStick, usingTouch } from '../../shared/client/touch.ts';
import { GAME, type Settings } from './rules.ts';
import type { Own, View } from './protocol.ts';
import type { Input } from './wire.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import type { Context, Screen } from '../../kit/game.ts';

/** The platform's own parts, handed over so the field doesn't bring second copies with it. */
const tools = { effect: A.effect, padReader, usingPad, touchButton, touchStick, usingTouch };
export type Tools = typeof tools;
type Arena = typeof import('./arena.ts');

const field = part('games/saturday-field/arena.ts', (): Promise<Arena> => import('./arena.ts'));
field.prefetch(); // this game has been picked, so it will be wanted soon

function open(ctx: Context<Settings, Input>): Screen<View, Own> {
  const card = document.createElement('div'), words = document.createElement('p'), again = document.createElement('button');
  card.className = 'sf-load'; card.role = 'status'; again.textContent = 'Try again'; again.hidden = true;
  card.append(words, again); ctx.stage.append(card);
  let screen: Screen<View, Own> | null = null, waiting: [View, Own][] = [], gone = false;
  ctx.signal.addEventListener('abort', () => { gone = true; waiting = []; });
  const say = (s: string) => { words.textContent = s; };
  const fail = (s: string, retry: boolean) => { say(s); again.hidden = !retry; card.hidden = false; card.classList.add('bad'); };
  async function start() {
    again.hidden = true; card.classList.remove('bad'); say('Getting the field ready…');
    let arena: Arena;
    try { arena = await field(); } catch (e) {
      console.error(e);
      if (!gone && e instanceof Outdated) fail('The field didn’t load. Reload the page to try again.', false); else if (!gone) fail('The field didn’t load. Check your connection.', true);
      return;
    }
    if (gone) return;
    try {
      const s = arena.arena(ctx, tools, (text, bad) => { if (text === null) card.hidden = true; else if (bad) fail(text, false); else { card.hidden = false; say(text); } });
      for (const [v, o] of waiting) s.view(v, o);
      waiting = []; screen = s;
    } catch (e) {
      console.error(e);
      fail('This game needs WebGL, which your browser has turned off or doesn’t have. Try turning on hardware acceleration, or another browser.', false);
    }
  }
  again.onclick = () => { again.blur(); void start(); };
  void start();
  return {
    view(v, o) {
      if (screen) return screen.view(v, o);
      waiting.push([v, o]);
      // Only what happened lately matters, but a whole view must not be lost.
      if (waiting.length > 900) waiting = [...waiting.filter(([w]) => w.full).slice(-1), ...waiting.slice(-450)];
    },
    tick() { screen?.tick?.(); },
    // Newer platforms also say how far into a tick this is. The field keeps its own count.
    frame(now: number, dt: number, part = 0) { (screen?.frame as ((now: number, dt: number, part: number) => void) | undefined)?.(now, dt, part); },
  };
}

export const saturdayField = GAME.client({ art, tutorial, open });
