// Plays the shared soundtrack and the sound effects, locked to the server's clock.
import * as M from '../music.ts';

const AHEAD = 0.3, HIDDEN_AHEAD = 2.5; // hidden tabs wake about once a second, so they queue further ahead
let ctx: AudioContext | null = null, music: GainNode, fx: GainNode, room: DelayNode;
let noise: AudioBuffer, crunch: AudioBuffer, waves: Record<string, PeriodicWave>;
let cues: M.Cue[] = [];
const buses = new Map<string, { cue: M.Cue; gain: GainNode; next: number; until: number }>();
const key = (c: M.Cue) => `${c.mode},${c.seed},${c.start}`;
export type Channel = 'music' | 'effects';
const muted: Record<Channel, boolean> = { music: false, effects: false };
try {
  // A single 'muted' setting used to cover both.
  for (const ch of ['music', 'effects'] as const) muted[ch] = (localStorage.getItem('muted:' + ch) ?? localStorage.getItem('muted')) === '1';
} catch { /* private mode */ }
// Separate from the music and fx gains, because ducking moves the music gain.
let gates: Record<Channel, GainNode>;

// ---- clock: server seconds = local seconds + offset ----
const local = () => performance.now() / 1000;
let samples: { rtt: number; off: number }[] = [], offset: number | null = null, lag: number | null = null;
export const resetClock = () => { samples = []; };
export function clockSample(sent: number, server: number) {
  const now = local(), rtt = now - sent;
  samples.push({ rtt, off: server - (sent + now) / 2 });
  if (samples.length > 12) samples.shift();
  // The quickest round trip had the least queueing, so its midpoint is the most trustworthy.
  const best = samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).off;
  offset = offset === null || Math.abs(best - offset) > 0.03 ? best : offset + (best - offset) * 0.3;
}
/** Local seconds to audio time, counting the delay before the speakers actually sound. */
function measure() {
  if (!ctx) return;
  const ts = ctx.getOutputTimestamp?.(), now = local();
  let v = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - now;
  if (ts?.contextTime && ts.performanceTime && Math.abs(now - ts.performanceTime / 1000) < 1) v = ts.contextTime - ts.performanceTime / 1000;
  lag = lag === null || Math.abs(v - lag) > 0.05 ? v : lag + (v - lag) * 0.1;
}
const audioTime = (server: number) => (offset === null || lag === null ? null : server - offset + lag);
const serverNow = () => local() + (offset ?? 0);
/** Server time at a moment on this page's own clock (seconds), or null until it is known. Music is heard at the server time it is cued for. */
export const serverTime = (at = local()) => (offset === null ? null : at + offset);

// ---- setup ----
export function startAudio() {
  try {
    if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); build(ctx); setInterval(pump, 50); }
    void ctx.resume();
  } catch { ctx = null; }
}
// iOS only lets a finger start sound as it lifts.
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, () => { if (ctx && ctx.state !== 'running') void ctx.resume(); });
document.addEventListener('visibilitychange', () => pump());

function build(c: AudioContext) {
  const squash = c.createDynamicsCompressor();
  squash.threshold.value = -14; squash.ratio.value = 8; squash.attack.value = 0.003; squash.release.value = 0.12;
  const master = c.createGain(); master.gain.value = 0.8; master.connect(squash).connect(c.destination);
  const gate = (ch: Channel) => { const g = c.createGain(); g.gain.value = muted[ch] ? 0 : 1; g.connect(master); return g; };
  gates = { music: gate('music'), effects: gate('effects') };
  music = c.createGain(); music.gain.value = 0.5; music.connect(gates.music);
  fx = c.createGain(); fx.gain.value = 0.8; fx.connect(gates.effects);
  // One short echo gives the thin chip voices some space.
  room = c.createDelay(1); room.delayTime.value = 0.19;
  const back = c.createGain(), wet = c.createGain(); back.gain.value = 0.3; wet.gain.value = 0.22;
  room.connect(back).connect(room); room.connect(wet).connect(music);
  const make = (hold: number) => {
    const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0, v = 0; i < d.length; i++) { if (i % hold === 0) v = Math.random() < 0.5 ? -1 : 1; d[i] = v; }
    return b;
  };
  noise = make(2); crunch = make(Math.round(c.sampleRate / 3000));
  const pulse = (duty: number) => {
    const n = 24, im = new Float32Array(n), re = new Float32Array(n);
    for (let h = 1; h < n; h++) { re[h] = (2 / (h * Math.PI)) * Math.sin(2 * Math.PI * h * duty); im[h] = (2 / (h * Math.PI)) * (1 - Math.cos(2 * Math.PI * h * duty)); }
    return c.createPeriodicWave(re, im);
  };
  waves = { p12: pulse(0.125), p25: pulse(0.25), p50: pulse(0.5) };
}

export const isMuted = (ch: Channel) => muted[ch];
export function toggleMute(ch: Channel) {
  muted[ch] = !muted[ch];
  if (ch === 'effects' && muted.effects) hush();
  try { localStorage.setItem('muted:' + ch, muted[ch] ? '1' : '0'); } catch { /* private mode */ }
  if (ctx) gates[ch].gain.setTargetAtTime(muted[ch] ? 0 : 1, ctx.currentTime, 0.02);
}

/** Somewhere for a game to keep sounds that never stop, such as engines. Silent while the page is hidden, since nothing is steering them then. */
export type Bed = { ctx: AudioContext; out: GainNode; noise: AudioBuffer };
export function bed(signal: AbortSignal): Bed | null {
  if (!ctx || ctx.state !== 'running' || signal.aborted) return null;
  const c = ctx, out = c.createGain(), seen = () => out.gain.setTargetAtTime(document.hidden ? 0 : 1, c.currentTime, 0.05);
  out.gain.value = 0; out.connect(gates.effects); seen();
  document.addEventListener('visibilitychange', seen, { signal });
  signal.addEventListener('abort', () => { out.gain.cancelScheduledValues(c.currentTime); out.gain.setTargetAtTime(0, c.currentTime, 0.03); setTimeout(() => out.disconnect(), 300); }, { once: true });
  return { ctx: c, out, noise };
}

// ---- voices ----
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
type Tone = { wave: string; from: number; to?: number; t: number; len: number; vol: number; out: AudioNode; hold?: boolean; vibrato?: boolean };
function tone({ wave, from, to, t, len, vol, out, hold, vibrato }: Tone) {
  const c = ctx!, o = c.createOscillator(), g = c.createGain();
  if (waves[wave]) o.setPeriodicWave(waves[wave]); else o.type = wave as OscillatorType;
  o.frequency.setValueAtTime(from, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  if (vibrato && len > 0.25) {
    const l = c.createOscillator(), a = c.createGain();
    l.frequency.value = 6; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(14, t + len);
    l.connect(a).connect(o.detune); l.start(t); l.stop(t + len);
  }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004);
  if (hold) g.gain.setValueAtTime(vol * 0.8, t + Math.max(0.005, len - 0.03));
  g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.02, len));
  o.connect(g).connect(out); o.start(t); o.stop(t + Math.max(0.02, len) + 0.01);
  o.onended = () => { o.disconnect(); g.disconnect(); };
  return g;
}
function hiss(buf: AudioBuffer, t: number, len: number, vol: number, out: AudioNode, filter?: [BiquadFilterType, number, number?]) {
  const c = ctx!, n = c.createBufferSource(), g = c.createGain();
  n.buffer = buf; n.loop = true;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  if (filter) {
    const f = c.createBiquadFilter();
    f.type = filter[0]; f.frequency.setValueAtTime(filter[1], t);
    if (filter[2]) f.frequency.exponentialRampToValueAtTime(filter[2], t + len);
    n.connect(f).connect(g);
  } else n.connect(g);
  g.connect(out); n.start(t, Math.random() * 0.5); n.stop(t + len);
  n.onended = () => { n.disconnect(); g.disconnect(); };
}
/** Guitar amps, made for each song that has guitars: a hard-driven one at either side for the riff, and a smoother one for the lead. */
const amps = new WeakMap<AudioNode, { left: AudioNode; right: AudioNode; lead: AudioNode }>();
function ampsFor(out: AudioNode) {
  const c = ctx!;
  const amp = (drive: number, vol: number, pan: number, low: number, high: number) => {
    const into = c.createGain(), shape = c.createWaveShaper(), cut = c.createBiquadFilter(), bite = c.createBiquadFilter(), cab = c.createBiquadFilter(), side = c.createStereoPanner(), g = c.createGain();
    shape.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(drive * (i / 512 - 1))); shape.oversample = '2x';
    cut.type = 'highpass'; cut.frequency.value = low;
    bite.type = 'peaking'; bite.frequency.value = 1700; bite.gain.value = 4; bite.Q.value = 0.8;
    cab.type = 'lowpass'; cab.frequency.value = high; cab.Q.value = 0.9;
    side.pan.value = pan; g.gain.value = vol;
    into.connect(shape).connect(cut).connect(bite).connect(cab).connect(side).connect(g).connect(out);
    return into;
  };
  let a = amps.get(out);
  if (!a) amps.set(out, (a = { left: amp(9, 0.17, -0.75, 85, 3600), right: amp(9, 0.17, 0.75, 85, 3900), lead: amp(4, 0.24, 0, 250, 4600) }));
  return a;
}
function play(x: M.Note, t: number, step: number, out: AudioNode) {
  const len = x.d * step, f = hz(x.n);
  switch (x.v) {
    case 'lead': tone({ wave: 'p25', from: f, t, len, vol: x.g * 0.3, out, hold: true, vibrato: true }).connect(room); break;
    case 'harm': tone({ wave: 'p50', from: f, t, len, vol: x.g * 0.22, out, hold: true }); break;
    case 'arp': tone({ wave: 'p12', from: f, t, len, vol: x.g * 0.3, out }).connect(room); break;
    case 'bass': tone({ wave: 'triangle', from: f, t, len, vol: x.g * 0.7, out, hold: true }); tone({ wave: 'p50', from: f, t, len, vol: x.g * 0.1, out }); break;
    case 'bell':
      tone({ wave: 'sine', from: f, t, len: len + 0.25, vol: x.g * 0.4, out }).connect(room);
      tone({ wave: 'sine', from: f * 4, t, len: 0.09, vol: x.g * 0.12, out }); break;
    case 'twang': tone({ wave: 'sawtooth', from: f * 1.015, to: f, t, len: len + 0.12, vol: x.g * 0.3, out }).connect(room); break;
    case 'horn': for (const off of [0.996, 1.004]) tone({ wave: 'sawtooth', from: f * off, t, len, vol: x.g * 0.16, out, hold: true, vibrato: true }); break;
    case 'stab': tone({ wave: 'p25', from: f, t, len: Math.min(len, 0.12), vol: x.g * 0.3, out }); break;
    case 'sub': tone({ wave: 'sine', from: f, t, len, vol: x.g * 0.7, out, hold: true }); tone({ wave: 'sawtooth', from: f, t, len, vol: x.g * 0.14, out, hold: true }); break;
    case 'kick': tone({ wave: 'triangle', from: 170, to: 38, t, len: 0.16, vol: x.g * 0.95, out }); break;
    case 'snare': hiss(noise, t, 0.13, x.g * 0.35, out, ['highpass', 1200]); tone({ wave: 'triangle', from: hz(x.n) * 1.5, to: 80, t, len: 0.08, vol: x.g * 0.4, out }); break;
    case 'hat': hiss(noise, t, 0.02 + 0.04 * x.d, x.g * 0.22, out, ['highpass', 7000]); break;
    case 'tom': tone({ wave: 'triangle', from: f, to: f / 3, t, len: 0.16, vol: x.g * 0.8, out }); break;
    case 'crash': hiss(noise, t, len, x.g * 0.3, out, ['highpass', 4000]); break;
    case 'chug': case 'power': {
      const a = ampsFor(out), hold = x.v === 'power', l = hold ? len : Math.min(len, 0.085);
      for (const [to, off] of [[a.left, 0.997], [a.right, 1.003]] as const) for (const [m, v] of hold ? [[1, 0.24], [1.4983, 0.2], [2, 0.12]] : [[1, 0.3], [1.4983, 0.14]]) tone({ wave: 'sawtooth', from: f * m * off, t, len: l, vol: x.g * v, out: to, hold });
      if (!hold) tone({ wave: 'triangle', from: f * 1.2, to: f, t, len: 0.07, vol: x.g * 0.16, out });
      break;
    }
    case 'growl': for (const [off, v] of [[0.994, 0.13], [1.006, 0.13]]) tone({ wave: 'sawtooth', from: f * off, t, len, vol: x.g * v, out, hold: true }); tone({ wave: 'sine', from: f, t, len, vol: x.g * 0.34, out, hold: true }); break;
    case 'shred': { const a = ampsFor(out).lead; for (const off of [0.996, 1.004]) tone({ wave: 'sawtooth', from: f * off, t, len, vol: x.g * 0.2, out: a, hold: true, vibrato: true }); break; }
    case 'boom': tone({ wave: 'sine', from: 190, to: 43, t, len: 0.2, vol: x.g * 0.85, out }); tone({ wave: 'triangle', from: 2600, to: 300, t, len: 0.02, vol: x.g * 0.3, out }); break;
    case 'crack': hiss(noise, t, 0.19, x.g * 0.3, out, ['bandpass', 2600, 1300]); hiss(noise, t, 0.07, x.g * 0.2, out, ['highpass', 5000]); tone({ wave: 'triangle', from: 290, to: 165, t, len: 0.12, vol: x.g * 0.42, out }); break;
    case 'riser': tone({ wave: 'p12', from: f, to: f * 8, t, len, vol: x.g * 0.1, out, hold: true }); break;
  }
}

// ---- music ----
export function setCues(c: M.Cue[]) { cues = c; pump(); }
export function stopMusic() {
  cues = []; resetClock(); offset = null;
  if (ctx) for (const [k, b] of buses) { fade(b.gain, ctx.currentTime); buses.delete(k); }
}
function fade(g: GainNode, t: number) {
  g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.008);
  setTimeout(() => g.disconnect(), Math.max(0, t - ctx!.currentTime) * 1000 + 300);
}
function pump() {
  if (!ctx || ctx.state !== 'running') { lag = null; return; }
  measure();
  if (offset === null) return;
  const now = serverNow(), live = new Set<string>();
  const horizon = now + (document.hidden ? HIDDEN_AHEAD : AHEAD) + (ctx.outputLatency || 0);
  cues.forEach((cue, i) => {
    const end = cues[i + 1]?.start ?? Infinity;
    if (cue.start > horizon || end <= now) return;
    const id = key(cue);
    live.add(id);
    let b = buses.get(id);
    if (!b) {
      const gain = ctx!.createGain(); gain.connect(music);
      b = { cue, gain, next: Math.max(0, Math.floor((now - cue.start) / M.stepLen(cue))), until: Infinity };
      buses.set(id, b);
    }
    // Notes may already be queued past the point where the next cue takes over.
    if (b.until !== end) {
      b.until = end;
      b.gain.gain.cancelScheduledValues(0); b.gain.gain.setValueAtTime(1, ctx!.currentTime);
      if (end < Infinity) b.gain.gain.setTargetAtTime(0, Math.max(ctx!.currentTime, audioTime(end)! - 0.005), 0.008);
    }
    const step = M.stepLen(cue);
    // Long gaps (sleep, suspended audio) are skipped, never caught up.
    b.next = Math.max(b.next, Math.floor((now - cue.start) / step) - 1);
    for (; M.stepTime(cue, b.next) < Math.min(horizon, end - 0.001); b.next++) {
      const t = audioTime(M.stepTime(cue, b.next))!;
      if (t < ctx!.currentTime - 0.04) continue;
      for (const n of M.notes(cue, b.next)) play(n, Math.max(t, ctx!.currentTime), step, b.gain);
    }
  });
  for (const [k, b] of buses) if (!live.has(k)) { fade(b.gain, ctx.currentTime); buses.delete(k); }
}

// ---- effects ----
/** What a game draws its sounds with. `n` gives notes of the chord now playing; `duck` pulls the music back for a moment. */
export type Kit = { t: number; out: AudioNode; n: (i: number) => number; tone: typeof tone; hiss: typeof hiss; noise: AudioBuffer; crunch: AudioBuffer; duck: () => void };
/** Plays at the same instant everywhere: a moment after server time `clock`. `x` is -1 left to 1 right. */
export function effect(sound: (k: Kit) => void, clock: number, x = 0) {
  if (!ctx || ctx.state !== 'running') return;
  if (lag === null) measure();
  const at = clock + M.LEAD, t = Math.max(audioTime(at) ?? 0, ctx.currentTime);
  const out = ctx.createStereoPanner(), cue = M.cueAt(cues, at);
  out.pan.value = x * 0.6; out.connect(fx);
  setTimeout(() => out.disconnect(), 3000);
  const duck = () => { music.gain.cancelScheduledValues(t); music.gain.setTargetAtTime(0.26, t, 0.01); music.gain.setTargetAtTime(0.5, t + 0.12, 0.12); };
  sound({ t, out, n: i => hz(M.chordTone(cue, at, i)), tone, hiss, noise, crunch, duck });
}

// ---- speech ----
const synth = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
let saying: SpeechSynthesisUtterance | null = null, primed = false; // held on to, or Chrome may collect it before it ends
let voice: SpeechSynthesisVoice | null = null;
function chooseVoice() {
  // Only voices on this device: ones fetched over the network are too slow to be of use.
  const list = synth!.getVoices().filter(v => v.localService && /^en\b/i.test(v.lang));
  voice = list.find(v => v.default) ?? list.find(v => /^en[-_](US|GB)/i.test(v.lang)) ?? list[0] ?? null;
}
if (synth) {
  chooseVoice();
  synth.addEventListener?.('voiceschanged', chooseVoice);
  // Like sound, iOS only lets speech start once a touch or key has started some.
  for (const e of ['pointerup', 'keydown']) addEventListener(e, () => {
    if (primed) return;
    primed = true;
    const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u);
  });
}
/** Says something aloud at once, cutting off anything being said. `failed` is called if this device can't. */
export function speak(text: string, failed: () => void) {
  if (muted.effects) return;
  if (!synth || !voice) return failed();
  hush();
  const u = saying = new SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = voice.lang; u.rate = 1.1;
  u.onerror = e => { if (saying === u && e.error !== 'interrupted' && e.error !== 'canceled') failed(); };
  u.onend = () => { if (saying === u) saying = null; };
  if (synth.paused) synth.resume();
  synth.speak(u);
  if (!ctx) return;
  const t = ctx.currentTime;
  music.gain.cancelScheduledValues(t); music.gain.setTargetAtTime(0.18, t, 0.03); music.gain.setTargetAtTime(0.5, t + 1.2, 0.15);
}
/** Stops whatever is being said. */
export function hush() {
  saying = null;
  if (synth && (synth.speaking || synth.pending)) synth.cancel();
}
export const joinSound = ({ t, out, n, tone }: Kit) => [0, 1, 2, 3].forEach(i => tone({ wave: 'p25', from: n(i + 3), t: t + i * 0.07, len: 0.12, vol: 0.2, out }));
/** Button blip: only the person who clicked hears it. */
export function click() {
  if (!ctx || ctx.state !== 'running') return;
  const cue = M.cueAt(cues, serverNow()), t = ctx.currentTime;
  [3, 5].forEach((i, k) => tone({ wave: 'p25', from: hz(M.chordTone(cue, serverNow(), i)), t: t + k * 0.05, len: 0.08, vol: 0.16, out: fx }));
}
