import type { Kit } from '../../shared/client/audio.ts';

// All of these follow events everyone gets, so nothing a player hears depends on their role.
export const take = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 420, to: 700, t, len: 0.07, vol: 0.18, out }); };
export const put = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 420, to: 190, t, len: 0.08, vol: 0.22, out }); };
export const stamp = ({ t, out, tone, hiss, noise }: Kit) => {
  tone({ wave: 'triangle', from: 190, to: 60, t, len: 0.12, vol: 0.45, out });
  hiss(noise, t, 0.05, 0.12, out, ['lowpass', 1800]);
};
export const wiped = ({ t, out, hiss, noise }: Kit) => { for (let i = 0; i < 2; i++) hiss(noise, t + i * 0.12, 0.1, 0.12, out, ['bandpass', 2600, 4200]); };
export const launch = ({ t, out, hiss, noise }: Kit) => { for (let i = 0; i < 5; i++) hiss(noise, t + i * 0.08, 0.06, 0.22 - i * 0.03, out, ['bandpass', 900, 500]); };
export const home = ({ t, out, n, tone }: Kit) => { [5, 7].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.09, len: 0.22, vol: 0.28, out })); };
export const caught = ({ t, out, tone, hiss, noise, duck }: Kit) => {
  tone({ wave: 'sawtooth', from: 620, to: 260, t, len: 0.55, vol: 0.2, out, vibrato: true, hold: true });
  hiss(noise, t + 0.1, 0.35, 0.16, out, ['highpass', 3000]);
  duck();
};
export const grill = ({ t, out, n, tone, duck }: Kit) => { [0, 0, 3].forEach((k, i) => tone({ wave: 'p50', from: n(k) / 2, t: t + i * 0.22, len: i === 2 ? 0.7 : 0.16, vol: 0.3, out, vibrato: i === 2 })); duck(); };
export const cage = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.12, 0.4, out, ['bandpass', 2000]); tone({ wave: 'p25', from: 900, to: 300, t, len: 0.25, vol: 0.2, out }); };
export const spring = ({ t, out, n, tone }: Kit) => { [2, 4, 6].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.07, len: 0.12, vol: 0.18, out })); };
export const coo = (pitch: number) => ({ t, out, tone }: Kit) => {
  const f = 300 + pitch * 28;
  tone({ wave: 'sine', from: f, to: f * 1.25, t, len: 0.13, vol: 0.25, out, hold: true });
  tone({ wave: 'sine', from: f * 1.2, to: f * 0.9, t: t + 0.15, len: 0.26, vol: 0.25, out, vibrato: true, hold: true });
};
