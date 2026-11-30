// Everything on the track that makes noise for as long as it goes on: engines, tyres, the road, and the wreck being dragged.
import * as E from './engine.ts';
import type { Bed } from '../../shared/client/audio.ts';
import { random } from '../../shared/music.ts';

export type Heard = {
  id: number; color: number; x: number; y: number; vx: number; vy: number; v: number; side: number;
  gas: boolean; brake: boolean; drift: boolean; charge: number; burn: boolean; air: boolean; rough: boolean; tug: number; towing: boolean; pan: number;
};
/** Distance at which another truck is half as loud, and beyond which it can't be heard. */
const NEAR = 11, FAR = 75;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const recorded = new WeakMap<BaseAudioContext, AudioBuffer[]>();
function record(c: BaseAudioContext) {
  let b = recorded.get(c);
  if (!b) recorded.set(c, (b = E.LOOPS.map((rpm, i) => { const d = E.engineLoop(c.sampleRate, rpm, random(90 + i)), o = c.createBuffer(1, d.length, c.sampleRate); o.copyToChannel(d, 0); return o; })));
  return b;
}

type Engine = { box: E.Gearbox; sources: AudioBufferSourceNode[]; gains: GainNode[]; tone: BiquadFilterNode; level: GainNode; side: StereoPannerNode; seen: boolean };
export function rig({ ctx: c, out, noise }: Bed, signal: AbortSignal) {
  const engines = new Map<number, Engine>(), playing = new Set<AudioScheduledSourceNode>();
  const set = (p: AudioParam, v: number, slow = 0.03) => p.setTargetAtTime(v, c.currentTime, slow);
  const start = <N extends AudioScheduledSourceNode>(n: N) => { playing.add(n); n.start(); return n; };
  const end = (n: AudioScheduledSourceNode) => { playing.delete(n); n.stop(); n.disconnect(); };
  signal.addEventListener('abort', () => setTimeout(() => { for (const n of playing) end(n); }, 300), { once: true });

  function engine(): Engine {
    const tone = c.createBiquadFilter(), level = c.createGain(), side = c.createStereoPanner();
    tone.type = 'lowpass'; tone.frequency.value = 600; tone.Q.value = 0.9; level.gain.value = 0;
    tone.connect(level).connect(side).connect(out);
    const gains = E.LOOPS.map(() => { const g = c.createGain(); g.gain.value = 0; g.connect(tone); return g; });
    const sources = record(c).map((b, i) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(gains[i]); return start(s); });
    return { box: new E.Gearbox(), sources, gains, tone, level, side, seen: true };
  }
  /** A steady hiss to be shaped. */
  function wash(type: BiquadFilterType, hz: number, q = 0.7) {
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner();
    s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = hz; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g).connect(pan).connect(out); start(s);
    return { f, g: g.gain, pan: pan.pan };
  }
  function whine(type: OscillatorType, ...detune: number[]) {
    const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.Q.value = 1.2; g.gain.value = 0; f.connect(g).connect(out);
    const os = detune.map(d => { const o = c.createOscillator(); o.type = type; o.detune.value = d; o.connect(f); return start(o); });
    return { hz: (v: number) => { set(f.frequency, v); for (const o of os) set(o.frequency, v); }, g: g.gain };
  }
  const road = wash('lowpass', 300), wind = wash('bandpass', 700, 0.5), gravel = wash('bandpass', 950, 0.6), jet = wash('bandpass', 420, 0.8), drag = wash('bandpass', 1500, 1.6), grind = wash('lowpass', 260);
  const tyres = wash('bandpass', 1150, 7), squeal = whine('sawtooth', 0, 23, -31), blower = whine('triangle', 0), winch = whine('sawtooth', 0, 12);

  /** One noise, gone as soon as it is made. */
  function puff(type: BiquadFilterType, from: number, to: number, len: number, vol: number, after = 0) {
    const t = c.currentTime + after, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + len); s.onended = () => { s.disconnect(); g.disconnect(); };
  }
  let popped = 0;
  /** Unburnt fuel going off in the exhaust. */
  function pops(n: number) { for (let i = 0; i < n; i++) { const after = 0.03 + i * 0.075 + Math.random() * 0.05; puff('bandpass', 1000, 170, 0.06, 0.34 * (1 - i / (n + 2)), after); puff('lowpass', 420, 90, 0.07, 0.4, after); } }

  /** `at` is where it is heard from, and `own` the truck heard from the driver's seat. Silent unless `live`. */
  function update(trucks: readonly Heard[], own: number, at: { x: number; y: number; vx: number; vy: number }, wreck: { x: number; y: number; v: number; side: number; hauled: boolean; air: boolean; pan: number }, racing: boolean, live: boolean, dt: number) {
    for (const e of engines.values()) e.seen = false;
    for (const b of trucks) {
      let e = engines.get(b.id);
      if (!e) engines.set(b.id, (e = engine()));
      e.seen = true;
      const did = e.box.step({ v: b.v, gas: b.gas, drift: b.drift, burn: b.burn, air: b.air, racing }, dt), mine = b.id === own, { rpm, load } = e.box;
      const dx = b.x - at.x, dy = b.y - at.y, d = Math.hypot(dx, dy) || 1, apart = mine ? 0 : ((b.vx - at.vx) * dx + (b.vy - at.vy) * dy) / d;
      const loud = !live || d > FAR ? 0 : mine ? 0.5 : 0.36 / (1 + (d / NEAR) ** 2), rev = clamp(rpm / E.REDLINE, 0, 1), parts = E.mix(rpm);
      // Every colour has its own note, and a passing truck drops in pitch.
      const note = (0.94 + (b.color % 8) * 0.018) * (b.towing ? 0.93 : 1) / (1 + clamp(apart / 110, -0.3, 0.3));
      e.sources.forEach((s, i) => { set(s.playbackRate, rpm * note / E.LOOPS[i], 0.02); set(e!.gains[i].gain, parts[i]); });
      set(e.tone.frequency, (380 + rev * 1500 + load * (900 + rev * 2600) + (b.towing ? 250 : 0)) / (mine ? 1 : 1 + d / 30), 0.025);
      set(e.level.gain, loud * (0.5 + load * 0.35 + rev * 0.15)); set(e.side.pan, mine ? 0 : clamp(b.pan, -1, 1) * 0.8);
      if (!mine || !live) continue;
      if (did === 'up') { puff('bandpass', 3200, 900, 0.16, 0.12); puff('lowpass', 300, 60, 0.07, 0.4); if (rev > 0.7) pops(1); }
      else if (did === 'down') puff('lowpass', 260, 70, 0.05, 0.25);
      else if (did === 'lift' && c.currentTime - popped > 0.7) { popped = c.currentTime; pops(2 + Math.floor(Math.random() * 3)); puff('highpass', 2200, 5200, 0.22, 0.07); }
      blower.hz(380 + rpm * 0.28);
    }
    for (const [id, e] of engines) if (!e.seen) { e.sources.forEach(end); e.side.disconnect(); engines.delete(id); }

    const b = live && racing ? trucks.find(t => t.id === own) : undefined, fast = b ? clamp(Math.abs(b.v) / 22, 0, 1.4) : 0, down = b && !b.air ? 1 : 0, e = engines.get(own);
    set(blower.g, b && e ? 0.035 * e.box.load * (e.box.rpm / E.REDLINE) ** 2 : 0);
    set(road.g, 0.1 * fast * down); set(road.f.frequency, 160 + fast * 420);
    set(wind.g, 0.045 * fast ** 2 * (b?.air ? 1.8 : 1)); set(wind.f.frequency, 400 + fast * 700);
    set(gravel.g, b?.rough ? 0.2 * Math.min(1, fast * 1.6) * down : 0);
    set(jet.g, b?.burn ? 0.26 : 0, b?.burn ? 0.03 : 0.12); set(jet.f.frequency, b?.burn ? 620 + fast * 260 : 260, 0.15);
    // Tyres cry out when sliding or braking hard, higher as a drift builds up.
    const slide = b && !b.rough ? Math.max(b.drift ? 0.55 : 0, clamp((b.side - 3) / 7, 0, 1), b.brake && b.v > 8 ? 0.45 : 0) * down * Math.min(1, fast * 2) : 0, cry = 640 + (b?.charge ?? 0) * 230 + fast * 60;
    set(squeal.g, slide * 0.055); squeal.hz(cry + Math.sin(c.currentTime * 31) * 14); set(tyres.g, slide * 0.3); set(tyres.f.frequency, cry * 1.5);
    const far = Math.hypot(wreck.x - at.x, wreck.y - at.y), close = live && racing && far < FAR ? 1 / (1 + (far / NEAR) ** 2) : 0, scrape = wreck.hauled && !wreck.air ? clamp((wreck.v - 2) / 18, 0, 1) : 0, swing = clamp(wreck.side / 9, 0, 1);
    // Dragged steel shrieks as it swings, and clatters unevenly.
    const clatter = 0.75 + 0.25 * Math.sin(c.currentTime * 47) * Math.sin(c.currentTime * 13.7);
    set(drag.g, close * scrape * (0.09 + swing * 0.28) * clatter); set(drag.f.frequency, 1300 + swing * 1500); set(drag.pan, clamp(wreck.pan, -1, 1) * 0.6);
    set(grind.g, close * scrape * 0.22 * clatter); set(grind.pan, clamp(wreck.pan, -1, 1) * 0.6);
    const pull = live && racing ? trucks.find(t => t.tug > 0 && (t.id === own || wreck.hauled && trucks.find(o => o.towing)?.id === own)) : undefined;
    set(winch.g, pull ? 0.09 : 0); if (pull) winch.hz(230 + pull.tug * 420);
  }
  return { update };
}
export type Rig = ReturnType<typeof rig>;
