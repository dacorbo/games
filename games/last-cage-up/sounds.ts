import type { Kit } from '../../shared/client/audio.ts';

type Sound = (k: Kit) => void;
/** A pick on dirt, rock, hard rock. */
export const chip = (mat: number): Sound => ({ t, out, tone, hiss, noise }) => { const f = [0, 260, 520, 900, 300, 240][mat] ?? 300; tone({ wave: 'triangle', from: f * (0.9 + Math.random() * 0.2), to: f * 0.5, t, len: 0.05, vol: mat === 1 || mat === 5 ? 0.14 : 0.2, out }); hiss(noise, t, 0.04, 0.07, out, [mat === 3 ? 'highpass' : 'bandpass', mat === 3 ? 4200 : 900]); };
export const crumble = (mat: number, vol = 1): Sound => ({ t, out, tone, hiss, crunch }) => { hiss(crunch, t, 0.12 + mat * 0.03, 0.12 * vol, out, ['lowpass', 1500 + mat * 500, 400]); tone({ wave: 'triangle', from: 150 + mat * 30, to: 60, t, len: 0.08, vol: 0.18 * vol, out }); };
/** Ore into the cart. Each kind rings its own way, dearer ones longer. */
export const ore = (kind: number): Sound => ({ t, out, n, tone }) => {
  if (kind === 1) tone({ wave: 'triangle', from: n(5), t, len: 0.12, vol: 0.26, out });
  else if (kind === 2) for (const [i, k] of [6, 8].entries()) tone({ wave: 'p25', from: n(k), t: t + i * 0.05, len: 0.14, vol: 0.13, out });
  else for (const [i, k] of (kind === 4 ? [9, 11, 10, 12] : kind === 5 ? [5, 7, 9, 11, 12] : [5, 7, 9]).entries()) { tone({ wave: 'sine', from: n(k), t: t + i * 0.055, len: 0.32, vol: 0.24, out }); tone({ wave: 'p12', from: n(k), t: t + i * 0.055, len: 0.1, vol: 0.06, out }); }
};
export const steal: Sound = ({ t, out, n, tone }) => { [4, 5, 7, 10].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.05, len: 0.1, vol: 0.17, out })); };
export const full: Sound = ({ t, out, tone, hiss, noise }) => { tone({ wave: 'sawtooth', from: 120, to: 78, t, len: 0.22, vol: 0.14, out, vibrato: true }); hiss(noise, t, 0.12, 0.08, out, ['bandpass', 500]); };
export const ram: Sound = ({ t, out, tone, hiss, noise }) => { hiss(noise, t, 0.18, 0.2, out, ['bandpass', 600, 2400]); tone({ wave: 'sawtooth', from: 130, to: 300, t, len: 0.15, vol: 0.1, out }); };
export const hit: Sound = ({ t, out, tone, hiss, crunch, duck }) => { duck(); tone({ wave: 'triangle', from: 190, to: 40, t, len: 0.2, vol: 0.6, out }); hiss(crunch, t, 0.16, 0.26, out, ['bandpass', 1500, 500]); for (let i = 0; i < 6; i++) tone({ wave: 'p12', from: 900 + Math.random() * 1600, t: t + 0.04 + i * 0.045, len: 0.06, vol: 0.07, out }); };
export const spill: Sound = ({ t, out, tone }) => { for (let i = 0; i < 4; i++) tone({ wave: 'p12', from: 700 + Math.random() * 1300, t: t + i * 0.05, len: 0.05, vol: 0.06, out }); };
export const dump: Sound = ({ t, out, tone, hiss, noise }) => { tone({ wave: 'triangle', from: 420, to: 190, t, len: 0.07, vol: 0.24, out }); hiss(noise, t + 0.05, 0.05, 0.08, out, ['bandpass', 1800]); };
export const land = (drop: number): Sound => ({ t, out, tone, hiss, noise }) => { tone({ wave: 'triangle', from: 130, to: 45, t, len: 0.12, vol: Math.min(0.45, 0.08 + drop * 0.02), out }); hiss(noise, t, 0.08, 0.08, out, ['lowpass', 700]); };
export const step: Sound = ({ t, out, hiss, noise }) => { hiss(noise, t, 0.025, 0.028, out, ['bandpass', 500 + Math.random() * 400]); };
/** Wheels that want oil, worse the more they carry. */
export const squeak = (load: number): Sound => ({ t, out, tone }) => { tone({ wave: 'p12', from: 620 + Math.random() * 160, to: 700, t, len: 0.07, vol: 0.012 + load * 0.045, out, vibrato: true }); };
export const fuse: Sound = ({ t, out, hiss, noise }) => { hiss(noise, t, 1.5, 0.13, out, ['highpass', 5000]); };
export const blast: Sound = ({ t, out, tone, hiss, noise, crunch, duck }) => { duck(); tone({ wave: 'sine', from: 120, to: 24, t, len: 0.8, vol: 0.95, out }); hiss(noise, t, 0.7, 0.55, out, ['lowpass', 2600, 140]); hiss(crunch, t + 0.12, 0.8, 0.2, out, ['lowpass', 900, 200]); };
/** Things heard through rock: picks, wheels, powder. */
export const far = (k: 'dig' | 'cart' | 'blast', loud: number): Sound => ({ t, out, tone, hiss, noise }) => {
  if (k === 'dig') for (const d of [0, 0.16]) tone({ wave: 'triangle', from: 190, to: 120, t: t + d, len: 0.05, vol: 0.04 * loud, out });
  else if (k === 'cart') { hiss(noise, t, 0.25, 0.018 * loud, out, ['bandpass', 420]); tone({ wave: 'p12', from: 480, to: 520, t, len: 0.06, vol: 0.01 * loud, out }); }
  else tone({ wave: 'sine', from: 70, to: 26, t, len: 0.7, vol: 0.2 * loud, out });
};
const gong = ({ t, out, tone }: Kit, f: number, vol: number, at = 0) => { for (const [m, v] of [[1, 1], [2.4, 0.45], [3.9, 0.22]]) tone({ wave: 'sine', from: f * m, t: t + at, len: 1.1 / m + 0.3, vol: vol * v, out }); };
export const arrive: Sound = k => { gong(k, 520, 0.26); gong(k, 390, 0.26, 0.28); k.hiss(k.noise, k.t, 0.4, 0.12, k.out, ['lowpass', 500]); };
export const bell: Sound = k => { k.duck(); for (let i = 0; i < 4; i++) gong(k, 620, 0.3, i * 0.17); };
export const board: Sound = ({ t, out, n, tone }) => { tone({ wave: 'triangle', from: 220, to: 90, t, len: 0.08, vol: 0.3, out }); tone({ wave: 'p25', from: n(6), t: t + 0.06, len: 0.12, vol: 0.12, out }); };
export const off: Sound = ({ t, out, tone }) => { tone({ wave: 'triangle', from: 120, to: 170, t, len: 0.08, vol: 0.22, out }); };
/** The last seconds. Higher each time. */
export const tick = (left: number, hot: boolean): Sound => ({ t, out, tone }) => { const f = 660 + (10 - left) * 46; for (const d of left <= 3 ? [0, 0.12] : [0]) { tone({ wave: 'p25', from: f, t: t + d, len: 0.07, vol: hot ? 0.2 : 0.11, out }); tone({ wave: 'triangle', from: f / 2, t: t + d, len: 0.07, vol: 0.2, out }); } };
export const overload: Sound = ({ t, out, tone, hiss, noise, duck }) => { duck(); for (let i = 0; i < 3; i++) { tone({ wave: 'sawtooth', from: 330, to: 320, t: t + i * 0.3, len: 0.14, vol: 0.2, out, hold: true }); tone({ wave: 'sawtooth', from: 233, to: 228, t: t + 0.15 + i * 0.3, len: 0.14, vol: 0.2, out, hold: true }); } hiss(noise, t, 0.9, 0.1, out, ['bandpass', 300]); };
/** The rope gives a little. */
export const creak: Sound = ({ t, out, tone }) => { tone({ wave: 'sawtooth', from: 86, to: 122, t, len: 0.42, vol: 0.1, out, vibrato: true }); };
/** Snip. Then a long way down. */
export const cut: Sound = ({ t, out, tone, hiss, noise, crunch, duck }) => {
  duck(); for (const d of [0, 0.09]) hiss(noise, t + d, 0.05, 0.4, out, ['highpass', 5200]);
  tone({ wave: 'p25', from: 1300, to: 900, t: t + 0.1, len: 0.06, vol: 0.2, out });
  tone({ wave: 'sine', from: 1500, to: 170, t: t + 0.18, len: 0.85, vol: 0.2, out });
  tone({ wave: 'triangle', from: 120, to: 36, t: t + 1.02, len: 0.3, vol: 0.7, out }); hiss(crunch, t + 1.02, 0.5, 0.3, out, ['lowpass', 1800, 300]);
  for (let i = 0; i < 9; i++) tone({ wave: 'p12', from: 600 + Math.random() * 1800, t: t + 1.06 + i * 0.06, len: 0.06, vol: 0.06, out });
};
export const rise: Sound = ({ t, out, n, tone, hiss, noise }) => { hiss(noise, t, 2.4, 0.1, out, ['bandpass', 240, 620]); for (let i = 0; i < 12; i++) tone({ wave: 'triangle', from: 150 + i * 14, t: t + i * 0.2, len: 0.05, vol: 0.14, out }); [3, 5, 7].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.09, len: 0.16, vol: 0.14, out })); };
export const bank: Sound = ({ t, out, n, tone }) => { for (let i = 0; i < 9; i++) tone({ wave: 'sine', from: n(5 + (i % 5)) * (i > 4 ? 2 : 1), t: t + i * 0.06, len: 0.12, vol: 0.17, out }); for (const k of [3, 5, 7, 9]) tone({ wave: 'p25', from: n(k), t: t + 0.56, len: 0.5, vol: 0.1, out, hold: true }); };
export const missed: Sound = ({ t, out, tone }) => { [330, 294, 247].forEach((f, i) => tone({ wave: 'p25', from: f, to: f * 0.96, t: t + i * 0.2, len: 0.26, vol: 0.14, out, vibrato: true })); };
export const go: Sound = k => { gong(k, 520, 0.22); k.tone({ wave: 'p25', from: k.n(5), t: k.t, len: 0.2, vol: 0.14, out: k.out }); };
export const mother: Sound = ({ t, out, n, tone, hiss, crunch, duck }) => { duck(); hiss(crunch, t, 1.2, 0.2, out, ['lowpass', 500, 120]); tone({ wave: 'sine', from: 50, to: 30, t, len: 1.4, vol: 0.5, out }); [3, 5, 7, 9, 10, 12].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + 0.5 + i * 0.08, len: 0.4, vol: 0.12, out })); };
export const award: Sound = ({ t, out, n, tone }) => { [5, 7, 9].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.07, len: 0.22, vol: 0.13, out })); };
