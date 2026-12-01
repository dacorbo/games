import type { Kit } from '../../shared/client/audio.ts';

/** Higher the more there is on the line. A peg lets go with a tick. */
export const take = (n: number, vol = 1) => ({ t, out, n: note, tone, hiss, noise }: Kit) => { tone({ wave: 'square', from: 1900, to: 1300, t, len: 0.02, vol: 0.06 * vol, out }); tone({ wave: 'triangle', from: note(Math.min(9, n % 10)) * 2, t: t + 0.015, len: 0.13, vol: 0.22 * vol, out }); hiss(noise, t, 0.07, 0.09 * vol, out, ['highpass', 1800]); };
/** Something caught as it falls: the same, with a lift to it. */
export const grab = (n: number, vol = 1) => ({ t, out, n: note, tone, hiss, noise }: Kit) => { for (const [i, k] of [0, 2].entries()) tone({ wave: 'triangle', from: note(Math.min(9, n % 10) + k) * 2, t: t + i * 0.06, len: 0.12, vol: 0.2 * vol, out }); hiss(noise, t, 0.12, 0.12 * vol, out, ['bandpass', 1200, 2600]); };
/** Two snips and the line letting go. */
export const cut = (mine: boolean, vol = 1) => ({ t, out, tone, hiss, noise, duck }: Kit) => {
  for (const d of [0, 0.06]) { tone({ wave: 'square', from: 2600, to: 900, t: t + d, len: 0.04, vol: 0.12 * vol, out }); hiss(noise, t + d, 0.05, 0.3 * vol, out, ['highpass', 3000]); }
  tone({ wave: 'sawtooth', from: mine ? 420 : 240, to: mine ? 70 : 480, t: t + 0.09, len: 0.22, vol: 0.14 * vol, out });
  hiss(noise, t + 0.1, 0.35, 0.16 * vol, out, ['bandpass', 1800, 500]);
  if (mine) duck();
};
export const pin = (vol = 1) => ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 520, to: 1100, t, len: 0.05, vol: 0.16 * vol, out }); tone({ wave: 'square', from: 900, to: 260, t: t + 0.02, len: 0.06, vol: 0.12 * vol, out }); hiss(noise, t, 0.14, 0.14 * vol, out, ['bandpass', 1500, 3400]); };
/** One that went by. */
export const whizz = (vol: number) => ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.18, 0.3 * vol, out, ['bandpass', 3200, 900]); };
export const empty = ({ t, out, tone }: Kit) => { for (const d of [0, 0.05]) tone({ wave: 'square', from: 180, t: t + d, len: 0.03, vol: 0.09, out }); };
/** A pin is back. */
export const reload = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 700, to: 900, t, len: 0.05, vol: 0.1, out }); };
/** A run up the chord, longer the more was brought, and a bell at the top. */
export const bank = (k: number, vol = 1) => ({ t, out, n, tone, hiss, noise, duck }: Kit) => {
  const steps = Math.min(8, k + 2);
  for (let i = 0; i < steps; i++) tone({ wave: 'p25', from: n(i), t: t + i * 0.06, len: 0.16, vol: 0.17 * vol, out });
  tone({ wave: 'triangle', from: n(steps) * 2, t: t + steps * 0.06, len: 0.7, vol: 0.24 * vol, out, vibrato: true });
  hiss(noise, t, 0.5, 0.1 * vol, out, ['bandpass', 700, 2400]);
  if (vol > 0.9) duck();
};
export const crash = (vol = 1) => ({ t, out, tone, hiss, crunch, noise, duck }: Kit) => {
  tone({ wave: 'triangle', from: 170, to: 34, t, len: 0.45, vol: 0.5 * vol, out }); hiss(crunch, t, 0.5, 0.45 * vol, out, ['lowpass', 1900, 200]);
  for (let i = 0; i < 4; i++) tone({ wave: 'square', from: 500 - i * 90, to: 180, t: t + 0.12 + i * 0.07, len: 0.05, vol: 0.09 * vol, out });
  hiss(noise, t + 0.1, 0.8, 0.14 * vol, out, ['bandpass', 600, 180]);
  if (vol > 0.9) duck();
};
export const roll = ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.3, 0.2, out, ['bandpass', 500, 2200]); hiss(noise, t + 0.26, 0.34, 0.16, out, ['bandpass', 2200, 420]); };
export const boost = ({ t, out, hiss, noise, tone }: Kit) => { hiss(noise, t, 0.45, 0.16, out, ['bandpass', 300, 1500]); tone({ wave: 'sawtooth', from: 70, to: 165, t, len: 0.4, vol: 0.08, out }); };
/** The boost has run out. */
export const spent = ({ t, out, tone, hiss, noise }: Kit) => { for (let i = 0; i < 3; i++) tone({ wave: 'sawtooth', from: 120 - i * 22, t: t + i * 0.09, len: 0.05, vol: 0.1, out }); hiss(noise, t, 0.3, 0.1, out, ['lowpass', 700, 200]); };
export const scrape = (vol = 1) => ({ t, out, hiss, crunch, tone }: Kit) => { hiss(crunch, t, 0.28, 0.24 * vol, out, ['bandpass', 800, 400]); tone({ wave: 'sawtooth', from: 130, to: 80, t, len: 0.16, vol: 0.08 * vol, out }); };
export const splash = (vol = 1) => ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.5, 0.26 * vol, out, ['bandpass', 900, 2600]); hiss(noise, t + 0.05, 0.7, 0.12 * vol, out, ['highpass', 3200]); };
/** Another plane going by, close. */
export const pass = (vol: number) => ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'sawtooth', from: 128, to: 74, t, len: 0.5, vol: 0.13 * vol, out }); hiss(noise, t, 0.55, 0.2 * vol, out, ['bandpass', 1300, 340]); };
export const back = ({ t, out, n, tone }: Kit) => { [0, 2, 4].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.07, len: 0.12, vol: 0.14, out })); };
/** Can be cut again. */
export const bare = ({ t, out, n, tone }: Kit) => { [4, 2].forEach((k, i) => tone({ wave: 'triangle', from: n(k) * 2, t: t + i * 0.08, len: 0.1, vol: 0.1, out })); };
/** The hoop is about to move, and then does. */
export const warn = ({ t, out, n, tone }: Kit) => { [5, 5].forEach((k, i) => tone({ wave: 'triangle', from: n(k) * 2, t: t + i * 0.18, len: 0.14, vol: 0.14, out })); };
export const move = ({ t, out, n, tone }: Kit) => { [4, 2, 5].forEach((k, i) => tone({ wave: 'triangle', from: n(k) * 2, t: t + i * 0.11, len: 0.25, vol: 0.18, out, vibrato: i === 2 })); };
export const tick = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 880, t, len: 0.05, vol: 0.07, out }); };
