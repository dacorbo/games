// What goes on as long as you fly: the engine, the wind past it, and your line flapping behind.
import { bed, type Bed } from '../../shared/client/audio.ts';

type Parts = { b: Bed; a: OscillatorNode; c: OscillatorNode; low: BiquadFilterNode; engine: GainNode; wind: GainNode; flap: GainNode; beat: OscillatorNode; src: AudioBufferSourceNode };
export class Engine {
  private p: Parts | null = null; private signal: AbortSignal;
  constructor(signal: AbortSignal) { this.signal = signal; signal.addEventListener('abort', () => { const p = this.p; if (p) for (const n of [p.a, p.c, p.beat, p.src]) n.stop(); }); }
  private start() {
    const b = bed(this.signal);
    if (!b) return;
    const { ctx, out } = b, gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; }, osc = (type: OscillatorType, f: number) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    const pass = (type: BiquadFilterType, f: number) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; return n; };
    const low = pass('lowpass', 420), engine = gain(), wind = gain(), flap = gain(), a = osc('sawtooth', 50), c = osc('square', 25), beat = osc('sine', 9), src = ctx.createBufferSource();
    a.connect(low); c.connect(low); low.connect(engine).connect(out);
    src.buffer = b.noise; src.loop = true; src.start();
    src.connect(pass('bandpass', 600)).connect(wind).connect(out);
    // Cloth cracks at each beat, rather than swelling.
    const cloth = gain(), depth = gain(0.5); cloth.gain.value = 0.5; beat.connect(depth).connect(cloth.gain);
    src.connect(pass('bandpass', 1500)).connect(cloth).connect(flap).connect(out);
    this.p = { b, a, c, low, engine, wind, flap, beat, src };
  }
  /** `v` is 1 at a cruise, and nothing is heard at 0. `n` is how much is on the line. */
  set(v: number, boost: boolean, n: number) {
    if (!this.p && v) this.start();
    const p = this.p;
    if (!p) return;
    const t = p.b.ctx.currentTime, f = 34 + v * 26 + (boost ? 14 : 0), to = (a: AudioParam, x: number, s = 0.1) => a.setTargetAtTime(x, t, s);
    to(p.a.frequency, f); to(p.c.frequency, f * 0.5 + 0.7); to(p.low.frequency, boost ? 760 : 400);
    to(p.engine.gain, v ? boost ? 0.075 : 0.05 : 0); to(p.wind.gain, v ? 0.02 + 0.05 * Math.max(0, v - 0.8) : 0, 0.15);
    to(p.flap.gain, v ? 0.05 * Math.min(1, n / 14) : 0, 0.2); to(p.beat.frequency, 7 + v * 4);
  }
}
