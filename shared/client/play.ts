// Puts a game on screen.
import { el, text } from '../../kit/ui/dom.ts';
import type { ClientGame, GameScreen, Manifest } from './game.ts';
import { partOf } from './games.ts';
import { showLoading, trouble } from './load.ts';
import type { Marks } from './match.tsx';
import { $ } from './page.ts';
import { replay, replaying } from './replay.ts';
import type { Session } from './session.ts';

const HOLD = 300, LINES = 6;
export class Play {
  screen: GameScreen | null = null;
  marks: Marks = new Map();
  private closing: AbortController | null = null;
  /** Views that came before the game was ready for them. It may need them all, as each can carry events of its own. */
  private held: [view: unknown, own: unknown][] | null = [];
  private s: Session;
  /** Runs when a game marks players. */
  private marked: () => void;
  constructor(s: Session, marked: () => void) { this.s = s; this.marked = marked; }
  /** Whether a game is on screen, or on its way there. */
  get on() { return !!this.closing; }
  close() {
    this.closing?.abort(); this.closing = null; this.screen = null; this.held = []; this.marks = new Map();
    $('stage').replaceChildren(); $('feed').replaceChildren();
    for (const id of ['clock', 'hint', 'banner']) text($(id), '');
  }
  feed(s: string) { if (replaying()) return; $('feed').prepend(el('p', '', s)); while ($('feed').children.length > LINES) $('feed').lastChild!.remove(); }
  banner(s: string) { text($('banner'), s); }
  seen(view: unknown, own: unknown) {
    if (this.screen) this.screen.view(view, own);
    else if (this.closing && this.held && this.held.push([view, own]) > HOLD) this.held = null;
  }
  open(g: Manifest) {
    this.close();
    const c = (this.closing = new AbortController()), it = partOf(g);
    if (it.now) return this.show(g, it.now, c.signal);
    showLoading($('stage'), g.info.name, it, () => this.closing === c, game => {
      // Too late to catch up from what was held, and old ones can't just be left out: some games' views say only what has
      // changed, and nothing here knows which. Coming back in gets everything afresh.
      if (!this.held) return this.s.reconnect();
      const early = this.held;
      $('stage').replaceChildren();
      this.show(g, game, c.signal);
      replay(early, ([v, o]) => this.screen?.view(v, o));
    });
  }
  private show(g: Manifest, game: ClientGame, signal: AbortSignal) {
    const { s } = this;
    try {
      this.screen = game.open({
        stage: $('stage'), myId: s.id, spectating: s.spectating, settings: s.room!.settings, signal,
        players: () => s.room?.players ?? [],
        send: data => !s.spectating && s.send({ t: 'input', data }),
        clock: t => text($('clock'), t), hint: t => text($('hint'), t), banner: t => this.banner(t),
        feed: t => this.feed(t),
        marks: m => { this.marks = m; this.marked(); },
      });
    } catch (e) {
      console.error(e);
      $('stage').replaceChildren(el('div', 'loading', ...trouble(`${g.info.name} couldn’t start in this browser.`, null)));
    }
  }
}
