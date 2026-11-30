import type { Kit } from '../../shared/client/audio.ts';

// Engines, tyres and dragging go on for as long as they last, so they are in rig.ts.
/** Struck steel: partials that don't belong together, ringing off one by one. */
const steel = ({ out, tone, hiss, noise }: Kit, t: number, f: number, vol: number, len = 0.5) => {
  for (const [m, v, l] of [[1, 0.2, 1], [1.51, 0.15, 0.8], [2.32, 0.12, 0.6], [3.57, 0.08, 0.42], [5.13, 0.05, 0.28]]) tone({ wave: 'triangle', from: f * m, to: f * m * 0.988, t, len: len * l, vol: v * vol, out });
  hiss(noise, t, 0.035, 0.3 * vol, out, ['highpass', 2600]);
};
const thud = ({ out, tone, hiss, noise }: Kit, t: number, vol: number, len = 0.25) => { tone({ wave: 'sine', from: 150, to: 34, t, len, vol, out }); hiss(noise, t, len * 0.6, vol * 0.35, out, ['lowpass', 900, 120]); };
/** Bits coming down afterwards. */
const debris = (k: Kit, n: number, vol: number) => { for (let i = 0; i < n; i++) steel(k, k.t + 0.1 + i * 0.06 + Math.random() * 0.06, 500 + Math.random() * 900, vol * (1 - i / n), 0.14); };
/** A few notes as hard as the music. */
const riff = ({ t, out, n, tone }: Kit, notes: number[], gap: number, vol: number) => notes.forEach((k, i) => { const end = i === notes.length - 1; for (const [m, v] of [[0.5, 1], [0.7492, 0.7], [1.003, 0.6]]) tone({ wave: 'sawtooth', from: n(k) * m, t: t + 0.04 + i * gap, len: end ? gap * 3 : gap * 1.1, vol: vol * v, out, hold: true }); });

export const fire = (k: Kit) => { k.hiss(k.noise, k.t, 0.18, 0.4, k.out, ['bandpass', 700, 3600]); thud(k, k.t, 0.45, 0.12); for (let i = 0; i < 5; i++) steel(k, k.t + 0.03 + i * 0.026, 1500 + i * 60, 0.12, 0.04); };
export const miss = (k: Kit) => { steel(k, k.t, 620, 0.5, 0.2); k.hiss(k.noise, k.t + 0.03, 0.18, 0.16, k.out, ['bandpass', 2600, 900]); };
/** A line has been put on the wreck. Louder for whoever might lose it. */
export const line = (alarm: boolean) => (k: Kit) => { steel(k, k.t, 540, 0.8, 0.35); if (alarm) for (const d of [0.05, 0.27, 0.49]) for (const f of [415, 440]) k.tone({ wave: 'sawtooth', from: f, t: k.t + d, len: 0.16, vol: 0.12, out: k.out, hold: true }); };
export const snap = (k: Kit) => { k.tone({ wave: 'sawtooth', from: 2400, to: 70, t: k.t, len: 0.2, vol: 0.2, out: k.out }); k.hiss(k.noise, k.t, 0.09, 0.5, k.out, ['highpass', 2400]); steel(k, k.t + 0.07, 880, 0.35, 0.3); };
export const hook = (k: Kit) => { steel(k, k.t, 430, 1); thud(k, k.t, 0.5); riff(k, [0, 3], 0.11, 0.1); };
export const steal = (mine: boolean, lost: boolean) => (k: Kit) => { steel(k, k.t, 390, 1, 0.6); thud(k, k.t, 0.6); riff(k, lost ? [4, 3, 0] : mine ? [3, 4, 6] : [3, 4], 0.1, mine || lost ? 0.13 : 0.06); if (mine || lost) k.duck(); };
export const loose = (k: Kit) => { steel(k, k.t, 350, 1, 0.6); for (const [d, v] of [[0.13, 0.6], [0.22, 0.4], [0.28, 0.25]]) steel(k, k.t + d, 470, v, 0.25); thud(k, k.t, 0.5); };
export const wham = (k: Kit) => { k.hiss(k.crunch, k.t, 0.5, 0.36, k.out, ['lowpass', 2600, 200]); thud(k, k.t, 0.6, 0.4); steel(k, k.t, 190, 0.8, 0.8); steel(k, k.t + 0.03, 317, 0.6, 0.5); debris(k, 5, 0.35); k.duck(); };
export const bump = (k: Kit) => { thud(k, k.t, 0.55, 0.16); steel(k, k.t, 270, 0.5, 0.2); k.hiss(k.crunch, k.t, 0.13, 0.25, k.out, ['lowpass', 1900, 500]); };
export const scrape = (k: Kit) => { k.hiss(k.crunch, k.t, 0.32, 0.22, k.out, ['bandpass', 2600, 1000]); k.hiss(k.noise, k.t, 0.35, 0.22, k.out, ['bandpass', 3400, 2100]); steel(k, k.t, 720, 0.35, 0.3); };
export const post = (k: Kit) => { thud(k, k.t, 0.5, 0.28); steel(k, k.t, 210, 0.9, 0.6); k.hiss(k.crunch, k.t, 0.2, 0.35, k.out, ['lowpass', 2000, 300]); debris(k, 3, 0.25); };
export const magnet = (k: Kit) => { for (const f of [49, 98, 147.5]) k.tone({ wave: 'sawtooth', from: f, t: k.t, len: 0.5, vol: 0.15, out: k.out, hold: true }); steel(k, k.t, 230, 0.75, 0.8); thud(k, k.t, 0.6); };
export const burn = (k: Kit) => { thud(k, k.t, 0.6, 0.2); k.hiss(k.noise, k.t, 0.7, 0.4, k.out, ['bandpass', 300, 3000]); k.hiss(k.crunch, k.t, 0.18, 0.3, k.out, ['lowpass', 1600, 300]); };
export const land = (k: Kit) => { thud(k, k.t, 0.5, 0.2); k.hiss(k.noise, k.t, 0.14, 0.2, k.out, ['lowpass', 900, 200]); steel(k, k.t + 0.02, 330, 0.3, 0.15); for (const d of [0.08, 0.15]) steel(k, k.t + d, 560, 0.14, 0.08); };
export const lap = (mine: boolean) => (k: Kit) => { thud(k, k.t, 0.7, 0.4); steel(k, k.t, 300, 0.8, 0.9); riff(k, [3, 4, 5, 6], 0.13, mine ? 0.14 : 0.08); k.hiss(k.noise, k.t, 1.1, 0.16, k.out, ['highpass', 4000]); if (mine) k.duck(); };
/** Another quarter of a lap is safe. */
export const quarter = (k: Kit) => { for (const d of [0, 0.06]) steel(k, k.t + d, 820, 0.45, 0.12); riff(k, [3, 5], 0.09, 0.07); };
/** A helicopter bringing the wreck back. */
export const airlift = (k: Kit) => { for (let i = 0; i < 16; i++) { const v = 1 - Math.abs(i - 6) / 12; k.hiss(k.noise, k.t + i * 0.085, 0.07, 0.4 * v, k.out, ['lowpass', 420, 110]); k.tone({ wave: 'sine', from: 70, to: 42, t: k.t + i * 0.085, len: 0.07, vol: 0.35 * v, out: k.out }); } };
export const drop = (k: Kit) => { thud(k, k.t, 0.6, 0.45); steel(k, k.t, 170, 0.7, 0.9); k.hiss(k.crunch, k.t, 0.35, 0.25, k.out, ['lowpass', 1800, 250]); debris(k, 4, 0.3); };
export const rescue = (k: Kit) => { k.hiss(k.noise, k.t, 0.3, 0.25, k.out, ['bandpass', 1400, 4200]); thud(k, k.t + 0.12, 0.4, 0.15); };
export const tick = (k: Kit) => { for (const f of [440, 443]) k.tone({ wave: 'p50', from: f, t: k.t, len: 0.18, vol: 0.13, out: k.out, hold: true }); thud(k, k.t, 0.4, 0.15); };
export const go = (k: Kit) => { for (const f of [880, 885, 440]) k.tone({ wave: 'p50', from: f, t: k.t, len: 0.7, vol: 0.1, out: k.out, hold: true }); thud(k, k.t, 0.6, 0.4); k.hiss(k.noise, k.t, 0.9, 0.2, k.out, ['bandpass', 900, 3500]); };
/** Air horns, each truck's a little different. */
export const horn = (who: number) => ({ t, out, tone, hiss, noise }: Kit) => { const f = 138 + (who % 8) * 7; for (const m of [1, 1.004, 1.26, 1.5, 2.01]) tone({ wave: 'sawtooth', from: f * m * 0.96, to: f * m, t, len: 0.55, vol: 0.075, out, hold: true }); hiss(noise, t, 0.5, 0.05, out, ['bandpass', 1800]); };
