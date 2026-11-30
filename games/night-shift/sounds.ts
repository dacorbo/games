import type { Kit } from '../../shared/client/audio.ts';

export const grab = ({ t, out, hiss, noise }: Kit) => hiss(noise, t, 0.12, 0.25, out, ['bandpass', 900, 2600]);
export const caught = ({ t, out, n, tone, duck }: Kit) => {
  // The cell door slams, then a whistle.
  tone({ wave: 'triangle', from: 160, to: 40, t, len: 0.3, vol: 0.8, out });
  for (let i = 0; i < 4; i++) tone({ wave: 'sine', from: n(9 + (i % 2)), t: t + 0.12 + i * 0.07, len: 0.07, vol: 0.28, out, hold: true });
  duck();
};
export const fooled = ({ t, out, hiss, crunch, tone }: Kit) => {
  hiss(crunch, t, 0.35, 0.4, out, ['lowpass', 3000, 400]);
  tone({ wave: 'sawtooth', from: 240, to: 120, t: t + 0.15, len: 0.55, vol: 0.16, out, vibrato: true });
};
export const lights = ({ t, out, hiss, noise, tone }: Kit) => {
  tone({ wave: 'p12', from: 1400, t, len: 0.03, vol: 0.2, out });
  hiss(noise, t + 0.04, 0.7, 0.1, out, ['bandpass', 4200, 3000]);
};
export const alarm = ({ t, out, tone }: Kit) => { for (let i = 0; i < 6; i++) tone({ wave: 'p25', from: i % 2 ? 660 : 880, t: t + i * 0.16, len: 0.15, vol: 0.13, out, hold: true }); };
export const spotted = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p25', from: n(6), t, len: 0.06, vol: 0.2, out }); tone({ wave: 'p25', from: n(8), t: t + 0.07, len: 0.16, vol: 0.22, out }); };
export const stole = ({ t, out, n, tone }: Kit) => [4, 6, 8].forEach((k, i) => tone({ wave: 'sine', from: n(k) * 2, t: t + i * 0.06, len: 0.2, vol: 0.2, out }));
export const delivered = ({ t, out, n, tone }: Kit) => [3, 4, 5, 6, 8].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.06, len: 0.12, vol: 0.16, out }));
export const pose = ({ t, out, hiss, noise }: Kit) => hiss(noise, t, 0.16, 0.14, out, ['highpass', 2500]);
export const hop = ({ t, out, tone }: Kit) => tone({ wave: 'sine', from: 260, to: 420, t, len: 0.09, vol: 0.2, out });
export const freed = ({ t, out, n, tone, hiss, crunch }: Kit) => {
  hiss(crunch, t, 0.2, 0.3, out, ['bandpass', 1800, 600]);
  [2, 4, 6, 7].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + 0.08 + i * 0.05, len: 0.1, vol: 0.18, out }));
};
export const rattle = ({ t, out, tone }: Kit) => { for (let i = 0; i < 5; i++) tone({ wave: 'triangle', from: 900 + (i % 2) * 300, to: 700, t: t + i * 0.08, len: 0.05, vol: 0.35, out }); };
export const heartbeat = ({ t, out, tone }: Kit) => { for (const d of [0, 0.16]) tone({ wave: 'sine', from: 72, to: 42, t: t + d, len: 0.13, vol: d ? 0.4 : 0.6, out }); };
export const bell = ({ t, out, tone }: Kit) => { for (const m of [1, 2.76, 5.4]) tone({ wave: 'sine', from: 196 * m, t, len: 1.8, vol: 0.28 / m, out }); };
