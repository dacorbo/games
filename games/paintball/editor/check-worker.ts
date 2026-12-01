// Judges levels for the editor's Check panel off the page, so drawing never stalls. Only the latest level asked about is worked on:
// between steps it lets newer asks in, and drops what it was doing if one came.
import { judgeSteps } from '../judge.ts';
import type { Ask, Reply } from './check.ts';

let latest = 0;
const say = (r: Reply) => postMessage(r);
/** Lets messages in. A channel, not a timeout, which is slowed when nested. */
const breathe = () => new Promise<void>(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

onmessage = async ({ data: { id, level } }: MessageEvent<Ask>) => {
  latest = id;
  const t = performance.now(), it = judgeSteps(level);
  let rest = t;
  try {
    for (;;) {
      const r = it.next();
      if (r.done) return say({ id, problems: r.value, ms: performance.now() - t });
      if (performance.now() - rest > 30) {
        say({ id, progress: r.value });
        await breathe(); rest = performance.now();
        if (latest !== id) return;
      }
    }
  } catch (e) { say({ id, failed: e instanceof Error ? e.message : String(e) }); }
};
