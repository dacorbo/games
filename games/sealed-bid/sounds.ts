import type { Kit } from '../../shared/client/audio.ts';

const knock = ({ out, tone, hiss, noise }: Kit, t: number, vol: number) => {
  tone({ wave: 'triangle', from: 420, to: 90, t, len: 0.09, vol, out });
  hiss(noise, t, 0.04, vol * 0.5, out, ['bandpass', 1400]);
};
export const gavel = (k: Kit) => { knock(k, k.t, 0.5); knock(k, k.t + 0.17, 0.6); k.duck(); };
export const seal = ({ t, out, tone, hiss, noise }: Kit) => {
  hiss(noise, t, 0.07, 0.18, out, ['highpass', 2600]);
  tone({ wave: 'sine', from: 180, to: 70, t: t + 0.06, len: 0.1, vol: 0.5, out });
};
export const treasure = ({ t, out, n, tone }: Kit) => { [4, 6, 8].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.06, len: 0.14, vol: 0.2, out })); };
export const junk = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 150, to: 70, t, len: 0.18, vol: 0.5, out }); };
export const pest = (k: Kit) => { [5, 4, 3, 1].forEach((i, j) => k.tone({ wave: 'sawtooth', from: k.n(i) * 0.5, t: k.t + j * 0.09, len: 0.12, vol: 0.2, out: k.out })); k.duck(); };
export const tick = ({ t, out, tone }: Kit) => { tone({ wave: 'sine', from: 1100, to: 800, t, len: 0.04, vol: 0.18, out }); };
