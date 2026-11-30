import type { Kit } from '../../shared/client/audio.ts';

/** An old bell: two strikes of a trill. Kept short because people are talking over it. */
export const bell = ({ t, out, tone }: Kit) => { for (let i = 0; i < 10; i++) tone({ wave: 'sine', from: i % 2 ? 1180 : 1480, t: t + i * 0.045 + (i > 4 ? 0.14 : 0), len: 0.09, vol: 0.16, out }); };
export const plug = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.025, 0.2, out, ['highpass', 2200]); tone({ wave: 'triangle', from: 260, to: 120, t: t + 0.015, len: 0.06, vol: 0.3, out }); };
export const pull = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 150, to: 300, t, len: 0.06, vol: 0.2, out }); };
export const through = ({ t, out, n, tone }: Kit) => { [3, 5, 7].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.08, len: 0.16, vol: 0.18, out })); };
export const wrong = ({ t, out, tone }: Kit) => { for (let i = 0; i < 2; i++) for (const from of [480, 620]) tone({ wave: 'sine', from, t: t + i * 0.3, len: 0.2, vol: 0.16, out, hold: true }); };
export const lost = (k: Kit) => { k.tone({ wave: 'sine', from: 320, to: 70, t: k.t, len: 0.6, vol: 0.3, out: k.out }); k.hiss(k.noise, k.t + 0.1, 0.9, 0.35, k.out, ['lowpass', 1600, 200]); k.duck(); };
export const thunder = (k: Kit) => { k.hiss(k.crunch, k.t, 0.12, 0.25, k.out, ['lowpass', 900]); k.hiss(k.noise, k.t + 0.08, 2.2, 0.5, k.out, ['lowpass', 420, 60]); k.duck(); };
export const slip = ({ t, out, hiss, noise }: Kit) => { for (let i = 0; i < 3; i++) hiss(noise, t + i * 0.06, 0.05, 0.14, out, ['bandpass', 3000]); };
export const fizz = ({ t, out, hiss, crunch }: Kit) => hiss(crunch, t, 0.7, 0.3, out, ['bandpass', 2600, 300]);
