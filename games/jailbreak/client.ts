// The prison itself, with three.js, is fetched once this has loaded, so that the tutorial doesn't wait for it.
import './style.css';
import { replay } from '../../shared/client/replay.ts';
import { Outdated, part } from '../../shared/client/load.ts';
import * as G from './rules.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import type { Context, Screen } from '../../kit/game.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, h } from '../../kit/ui/parts.ts';

type Prison = typeof import('./prison.ts');
const prison = part('games/jailbreak/prison.ts', (): Promise<Prison> => import('./prison.ts'));
prison.prefetch(); // this game has been picked, so it will be wanted soon

function open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own> {
  const card = mount<{ words: string; retry?: boolean }>(ctx.stage, ctx.signal, m => [h('p', null, m.words), m.retry && h(Button, { act: () => void start(), children: 'Try again' })], { cls: 'ld-load' });
  card.root.role = 'status';
  let screen: Screen<G.View, G.Own> | null = null, waiting: [G.View, G.Own][] = [], gone = false;
  ctx.signal.addEventListener('abort', () => { gone = true; waiting = []; });
  async function start() {
    card.show({ words: 'Locking the doors…' });
    let it: Prison;
    try { it = await prison(); } catch (e) {
      console.error(e);
      if (!gone) card.show(e instanceof Outdated ? { words: 'The game didn’t load. Reload the page to try again.' } : { words: 'The game didn’t load. Check your connection.', retry: true });
      return;
    }
    if (gone) return;
    try {
      const s = it.prison(ctx);
      card.show(null);
      replay(waiting, ([v, o]) => s.view(v, o));
      waiting = []; screen = s;
    } catch (e) {
      console.error(e);
      card.show({ words: 'JailBreak needs WebGL, which your browser has turned off or doesn’t have. Try turning on hardware acceleration, or another browser.' });
    }
  }
  void start();
  return {
    view(v, o) {
      if (screen) return screen.view(v, o);
      waiting.push([v, o]);
      if (waiting.length > 600) waiting = waiting.slice(-300);
    },
    tick() { screen?.tick?.(); },
    frame(now, dt, part) { screen?.frame?.(now, dt, part); },
  };
}

export const jailbreak = G.GAME.client({ art, tutorial, open });
