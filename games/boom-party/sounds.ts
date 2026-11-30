import type { Kit } from '../../shared/client/audio.ts';

export const drop = ({ t, out, n, tone }: Kit) => {
  tone({ wave: 'p25', from: n(4), t, len: 0.06, vol: 0.22, out });
  tone({ wave: 'p25', from: n(2), to: n(0), t: t + 0.05, len: 0.1, vol: 0.22, out });
};
export const shot = ({ t, out, n, tone }: Kit) => {
  tone({ wave: 'p25', from: n(9) * 2, to: n(1), t, len: 0.12, vol: 0.2, out });
};
export const bounce = ({ t, out, n, tone }: Kit) => {
  tone({ wave: 'p12', from: n(8), t, len: 0.04, vol: 0.09, out });
};
export const boom = (size: number) => ({ t, out, n, tone, hiss, crunch, duck }: Kit) => {
  hiss(crunch, t, 0.6 + size * 0.03, 0.5, out, ['lowpass', 5000, 200]);
  tone({ wave: 'triangle', from: 190, to: 28, t, len: 0.5, vol: 0.9, out });
  tone({ wave: 'p50', from: 110, to: 30, t, len: 0.25, vol: 0.2, out });
  for (let i = 0; i < Math.min(5, size); i++) tone({ wave: 'p12', from: n(6 - i), t: t + 0.12 + i * 0.045, len: 0.05, vol: 0.1, out });
  duck();
};
export const dead = ({ t, out, n, tone }: Kit) => {
  for (let i = 0; i < 6; i++) tone({ wave: 'p25', from: n(8 - i), t: t + i * 0.07, len: 0.08, vol: 0.2, out });
};
export const myDeath = ({ t, out, n, tone }: Kit) => {
  for (let i = 0; i < 9; i++) tone({ wave: 'p50', from: n(9) / 2 ** (i / 6), t: t + i * 0.06, len: 0.07, vol: 0.26, out });
  tone({ wave: 'triangle', from: 220, to: 40, t: t + 0.54, len: 0.7, vol: 0.5, out, vibrato: true });
};
export const lob = ({ t, out, n, tone }: Kit) => {
  tone({ wave: 'p12', from: n(7) * 2, to: n(1), t, len: 0.85, vol: 0.16, out, hold: true, vibrato: true });
};
export const gas = ({ t, out, n, tone, hiss, noise }: Kit) => {
  hiss(noise, t, 1.4, 0.25, out, ['bandpass', 500, 3500]);
  for (let i = 0; i < 3; i++) tone({ wave: 'p25', from: n(2), to: n(5), t: t + i * 0.3, len: 0.25, vol: 0.2, out, hold: true });
};
