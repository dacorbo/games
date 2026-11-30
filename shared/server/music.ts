import * as M from '../music.ts';

export const clock = () => performance.now() / 1000;

export class Music {
  cues: M.Cue[] = [];
  dirty = true;
  readonly now: () => number;
  constructor(now: () => number = clock) { this.now = now; }
  playing() { return M.cueAt(this.cues, this.now()); }
  /** Announces a song slightly early so every client can start it together. */
  cue(mode: M.Mode, start = this.now() + M.LEAD, seed = Math.floor(Math.random() * 2 ** 31), from = 0): M.Cue {
    const c = { mode, seed, start, from }, kept = this.cues.filter(q => q.start < start), playing = M.cueAt(kept, this.now());
    this.cues = [...kept.filter(q => q === playing || q.start > this.now()), c];
    this.dirty = true;
    return c;
  }
}
