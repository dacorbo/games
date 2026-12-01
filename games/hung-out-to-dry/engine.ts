// The engine and the wind past it, which never stop while flying.
import { bed, type Bed } from '../../shared/client/audio.ts';

export class Engine {
  private b: Bed | null = null; private signal: AbortSignal;
  private a?: OscillatorNode; private c?: OscillatorNode; private gain?: GainNode; private low?: BiquadFilterNode; private wind?: GainNode;
  constructor(signal: AbortSignal) { this.signal = signal; signal.addEventListener('abort', () => { for (const o of [this.a, this.c]) try { o?.stop(); } catch { /* never began */ } this.src?.stop(); }); }
  private src?: AudioBufferSourceNode;
  private start() {
    const b = this.b = bed(this.signal);
    if (!b) return;
    const { ctx, out } = b;
    this.gain = ctx.createGain(); this.gain.gain.value = 0; this.low = ctx.createBiquadFilter(); this.low.type = 'lowpass'; this.low.frequency.value = 420;
    this.a = ctx.createOscillator(); this.c = ctx.createOscillator(); this.a.type = 'sawtooth'; this.c.type = 'square';
    for (const o of [this.a, this.c]) { o.frequency.value = 50; o.connect(this.low); o.start(); }
    this.low.connect(this.gain).connect(out);
    this.src = ctx.createBufferSource(); this.src.buffer = b.noise; this.src.loop = true;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 600;
    this.wind = ctx.createGain(); this.wind.gain.value = 0; this.src.connect(band).connect(this.wind).connect(out); this.src.start();
  }
  /** `v` is 1 at a cruise. Nothing is heard at 0. */
  set(v: number, boost: boolean) {
    if (!this.b) { if (v) this.start(); if (!this.b) return; }
    const t = this.b!.ctx.currentTime, f = 34 + v * 26 + (boost ? 14 : 0);
    this.a!.frequency.setTargetAtTime(f, t, 0.1); this.c!.frequency.setTargetAtTime(f * 0.5 + 0.7, t, 0.1);
    this.low!.frequency.setTargetAtTime(boost ? 760 : 400, t, 0.1);
    this.gain!.gain.setTargetAtTime(v ? boost ? 0.075 : 0.05 : 0, t, 0.1); this.wind!.gain.setTargetAtTime(v ? 0.02 + 0.05 * Math.max(0, v - 0.8) : 0, t, 0.15);
  }
}
