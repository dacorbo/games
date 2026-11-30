// The field itself, with three.js, is fetched once this has loaded, so that the tutorial doesn't wait for it.
import './style.css';
import './recordings.ts';
import { replay } from '../../shared/client/replay.ts';
import { Outdated, part } from '../../shared/client/load.ts';
import { GAME, type Settings } from './rules.ts';
import type { Own, View } from './protocol.ts';
import type { Input } from './wire.ts';
import { tutorial } from './tutorial.ts';
import art from './art.svg';
import type { Context, Screen } from '../../kit/game.ts';
import { mount } from '../../kit/ui/mount.ts';
import { Button, h } from '../../kit/ui/parts.ts';

type Arena = typeof import('./arena.ts');

const field = part('games/paintball/arena.ts', (): Promise<Arena> => import('./arena.ts'));
field.prefetch(); // this game has been picked, so it will be wanted soon

function open(ctx: Context<Settings, Input>): Screen<View, Own> {
  const card = mount<{ words: string; retry?: boolean }>(ctx.stage, ctx.signal, m => [
    h('p', null, m.words), m.retry && h(Button, { act: () => void start(), children: 'Try again' }),
  ], { cls: 'pb-load' });
  card.root.role = 'status';
  let screen: Screen<View, Own> | null = null, waiting: [View, Own][] = [], gone = false;
  ctx.signal.addEventListener('abort', () => { gone = true; waiting = []; });
  async function start() {
    card.show({ words: 'Getting the field ready…' });
    let arena: Arena;
    try { arena = await field(); } catch (e) {
      console.error(e);
      if (!gone && e instanceof Outdated) card.show({ words: 'The field didn’t load. Reload the page to try again.' }); else if (!gone) card.show({ words: 'The field didn’t load. Check your connection.', retry: true });
      return;
    }
    if (gone) return;
    try {
      const s = arena.arena(ctx, words => card.show(words === null ? null : { words }));
      replay(waiting, ([v, o]) => s.view(v, o));
      waiting = []; screen = s;
    } catch (e) {
      console.error(e);
      card.show({ words: 'This game needs WebGL, which your browser has turned off or doesn’t have. Try turning on hardware acceleration, or another browser.' });
    }
  }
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

export const paintball = GAME.client({ art, tutorial, open });
