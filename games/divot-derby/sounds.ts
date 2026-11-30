import type { Kit } from '../../shared/client/audio.ts';

export const putt = (power: number) => ({ t, out, tone, hiss, noise }: Kit) => {
  tone({ wave: 'triangle', from: 900, to: 240, t, len: 0.07, vol: 0.25 + power * 0.4, out });
  hiss(noise, t, 0.03, 0.1 + power * 0.15, out, ['highpass', 2500]);
};
export const rail = (v: number) => ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 320, to: 150, t, len: 0.06, vol: Math.min(0.4, 0.06 + v * 0.025), out }); };
export const knock = (v: number) => ({ t, out, tone }: Kit) => { tone({ wave: 'sine', from: 1500, to: 900, t, len: 0.06, vol: Math.min(0.5, 0.15 + v * 0.03), out }); };
export const bump = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p25', from: n(5), to: n(8), t, len: 0.12, vol: 0.2, out }); };
export const sink = ({ t, out, n, tone }: Kit) => {
  [320, 260, 300, 240].forEach((f, i) => tone({ wave: 'triangle', from: f, to: f * 0.7, t: t + i * 0.06, len: 0.05, vol: 0.35, out }));
  [3, 4, 5, 6].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + 0.25 + i * 0.07, len: 0.14, vol: 0.2, out }));
};
export const ace = (k: Kit) => { sink(k); [6, 7, 8, 9, 10, 9, 10].forEach((i, j) => k.tone({ wave: 'p25', from: k.n(i), t: k.t + 0.55 + j * 0.08, len: 0.16, vol: 0.2, out: k.out })); k.duck(); };
export const splash = ({ t, out, tone, hiss, noise }: Kit) => {
  hiss(noise, t, 0.5, 0.35, out, ['bandpass', 2400, 500]);
  for (let i = 0; i < 3; i++) tone({ wave: 'sine', from: 260 + i * 110, to: 520 + i * 140, t: t + 0.14 + i * 0.09, len: 0.07, vol: 0.22, out });
};
export const burrow = ({ t, out, n, tone }: Kit) => { for (let i = 0; i < 6; i++) tone({ wave: 'p50', from: n(i % 2 ? 4 : 1), t: t + i * 0.04, len: 0.04, vol: 0.14, out }); };
export const goody = ({ t, out, n, tone }: Kit) => { for (let i = 0; i < 4; i++) tone({ wave: 'p12', from: n(4 + i), t: t + i * 0.05, len: 0.1, vol: 0.24, out }); };
export const dizzy = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p25', from: n(6), to: n(1), t, len: 0.6, vol: 0.2, out, vibrato: true, hold: true }); };
export const failed = ({ t, out, n, tone }: Kit) => { [4, 3, 1].forEach((k, i) => tone({ wave: 'p50', from: n(k), t: t + i * 0.2, len: i === 2 ? 0.5 : 0.18, vol: 0.2, out, vibrato: i === 2 })); };
export const taunt = (k: number) => ({ t, out, n, tone }: Kit) => { [k, k + 2].forEach((i, j) => tone({ wave: 'p50', from: n(i + 3), t: t + j * 0.08, len: 0.08, vol: 0.14, out })); };
