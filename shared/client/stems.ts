// Recorded music, for songs whose notes aren't played in the browser. A song is a few layers that loop together, and
// how many of them are heard depends on how intense the game says things are.
import type { Cue, Mode } from '../music.ts';

/** A layer is silent up to intensity `from` and all there at `to`. One that is always heard has both below 0. */
export type Layer = { url: string; from: number; to: number };
/** `loop` is in seconds, or 0 for something played once. The files start `pad` seconds before it and end as long after, so that no browser's decoder can leave a gap at the seam. */
export type Recording = { layers: Layer[]; loop: number; pad: number; gain: number; /** Files to have ready for what plays next. */ soon?: string[] };

const recordings = new Map<Mode, (seed: number) => Recording | undefined>();
/** What to play for a mode. The mode itself is made with `register`, on both sides, with no notes. */
export function record(mode: Mode, of: (seed: number) => Recording | undefined) { recordings.set(mode, of); }
export const recordingOf = (c: Cue) => recordings.get(c.mode)?.(c.seed);

/** How much of a layer is heard. */
export function loudness({ from, to }: Pick<Layer, 'from' | 'to'>, intensity: number) {
  const x = to <= from ? +(intensity >= to) : Math.max(0, Math.min(1, (intensity - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

/** Decoded songs are big, so only those in use are kept. */
const decoded = new Map<string, Promise<AudioBuffer>>();
const RATE = 32000;
function get(url: string) {
  let p = decoded.get(url);
  if (!p) {
    p = (async () => {
      const r = await fetch(url, { signal: AbortSignal.timeout(90_000) });
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return new OfflineAudioContext(2, 1, RATE).decodeAudioData(await r.arrayBuffer());
    })();
    decoded.set(url, p);
  }
  return p;
}

/** Seconds it takes to reach about two thirds of the way to louder, and to quieter. */
const RISE = 1.5, FALL = 2.5, RETRY = 5000, DRIFT = 0.12;
type Voice = { layer: Layer; gain: GainNode; buffer: AudioBuffer | null; source: AudioBufferSourceNode | null; /** The audio time its beginning was, or would have been, at. */ zero: number };

/** One cue's recording, playing. */
export class Stems {
  private voices: Voice[];
  private gone = false;
  private level: number;
  private loading = false;
  private c: AudioContext; private rec: Recording; private out: GainNode;
  constructor(c: AudioContext, rec: Recording, into: AudioNode, level: number) {
    this.c = c; this.rec = rec; this.level = level;
    this.out = c.createGain(); this.out.gain.value = rec.gain; this.out.connect(into);
    this.voices = rec.layers.map(layer => {
      const gain = c.createGain(); gain.gain.value = loudness(layer, level); gain.connect(this.out);
      return { layer, gain, buffer: null, source: null, zero: 0 };
    });
    for (const url of decoded.keys()) if (!rec.layers.some(l => l.url === url) && !rec.soon?.includes(url)) decoded.delete(url);
  }
  /** The layers come one at a time, quietest first, and each joins in as soon as it can. */
  private async load() {
    this.loading = true;
    for (const v of this.voices) while (!v.buffer && !this.gone) {
      try { v.buffer = await get(v.layer.url); } catch (e) { console.warn(e); decoded.delete(v.layer.url); await new Promise(r => setTimeout(r, RETRY)); }
    }
    if (!this.gone) for (const url of this.rec.soon ?? []) get(url).catch(() => decoded.delete(url));
  }
  /** Call often. `zero` is the audio time the cue starts at, which may change as clocks are compared. `wanted` is false while the music is off, when nothing is fetched. */
  keep(zero: number, level: number, wanted: boolean) {
    if (wanted && !this.loading) void this.load();
    // Small changes wait until they add up, rather than fill the timeline.
    if (Math.abs(level - this.level) < 0.02 && level > 0 && level < 1) level = this.level;
    const now = this.c.currentTime, { loop, pad } = this.rec;
    for (const v of this.voices) {
      if (level !== this.level) { const a = loudness(v.layer, level), b = loudness(v.layer, this.level); v.gain.gain.setTargetAtTime(a, now, a > b ? RISE : FALL); }
      if (!v.buffer || v.source && Math.abs(zero - v.zero) < DRIFT) continue;
      const at = Math.max(now + 0.03, zero), into = at - zero;
      if (v.source) this.end(v, at);
      v.zero = zero;
      if (!loop && into >= v.buffer.duration - pad) { v.source = null; continue; }
      const s = v.source = this.c.createBufferSource(), soft = this.c.createGain();
      s.buffer = v.buffer;
      if (loop) { s.loop = true; s.loopStart = pad; s.loopEnd = pad + loop; }
      soft.gain.setValueAtTime(into > 0.1 ? 0 : 1, at);
      if (into > 0.1) soft.gain.linearRampToValueAtTime(1, at + 0.6);
      s.connect(soft).connect(v.gain); s.onended = () => { s.disconnect(); soft.disconnect(); };
      s.start(at, pad + (loop ? into % loop : into));
    }
    this.level = level;
  }
  private end(v: Voice, t: number) { v.source?.stop(t); v.source = null; }
  stop() {
    if (this.gone) return;
    this.gone = true;
    const t = this.c.currentTime + 0.3;
    for (const v of this.voices) this.end(v, t);
    setTimeout(() => this.out.disconnect(), 400);
  }
}
