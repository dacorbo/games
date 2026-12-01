import type { Kit } from '../../shared/client/audio.ts';

/** Higher the more there is on the line. */
export const take = (n: number, vol = 1) => ({ t, out, n: note, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: note(Math.min(9, n % 10)) * 2, t, len: 0.12, vol: 0.22 * vol, out }); hiss(noise, t, 0.07, 0.1 * vol, out, ['highpass', 1800]); };
export const cut = (mine: boolean, vol = 1) => ({ t, out, tone, hiss, noise, duck }: Kit) => {
  for (const d of [0, 0.06]) { tone({ wave: 'square', from: 2600, to: 900, t: t + d, len: 0.04, vol: 0.12 * vol, out }); hiss(noise, t + d, 0.05, 0.3 * vol, out, ['highpass', 3000]); }
  tone({ wave: 'sawtooth', from: mine ? 420 : 240, to: mine ? 70 : 480, t: t + 0.09, len: 0.22, vol: 0.14 * vol, out });
  if (mine) duck();
};
export const pin = (vol = 1) => ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'square', from: 900, to: 260, t, len: 0.06, vol: 0.14 * vol, out }); hiss(noise, t, 0.12, 0.14 * vol, out, ['bandpass', 1500, 3400]); };
export const empty = ({ t, out, tone }: Kit) => { tone({ wave: 'square', from: 180, t, len: 0.04, vol: 0.1, out }); };
export const bank = (k: number, vol = 1) => ({ t, out, n, tone }: Kit) => { for (let i = 0; i < Math.min(8, k + 2); i++) tone({ wave: 'p25', from: n(i), t: t + i * 0.06, len: 0.16, vol: 0.17 * vol, out }); };
export const crash = (vol = 1) => ({ t, out, tone, hiss, crunch, duck }: Kit) => { tone({ wave: 'triangle', from: 170, to: 34, t, len: 0.4, vol: 0.5 * vol, out }); hiss(crunch, t, 0.5, 0.45 * vol, out, ['lowpass', 1900, 200]); if (vol > 0.9) duck(); };
export const roll = ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.5, 0.22, out, ['bandpass', 500, 2200]); };
export const boost = ({ t, out, hiss, noise, tone }: Kit) => { hiss(noise, t, 0.4, 0.16, out, ['bandpass', 300, 1300]); tone({ wave: 'sawtooth', from: 80, to: 150, t, len: 0.35, vol: 0.07, out }); };
export const back = ({ t, out, n, tone }: Kit) => { [0, 2, 4].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.07, len: 0.12, vol: 0.14, out })); };
export const move = ({ t, out, n, tone }: Kit) => { [4, 2, 5].forEach((k, i) => tone({ wave: 'triangle', from: n(k) * 2, t: t + i * 0.11, len: 0.25, vol: 0.18, out })); };
export const tick = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 880, t, len: 0.05, vol: 0.07, out }); };
