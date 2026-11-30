import type { Kit } from '../../shared/client/audio.ts';

/** Higher the more they carry. */
export const pick = (n: number) => ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 380 + n * 110, to: 620 + n * 150, t, len: 0.09, vol: 0.25, out }); };
export const home = (k: number) => ({ t, out, n, tone }: Kit) => { for (let i = 0; i < k + 1; i++) tone({ wave: 'p25', from: n(i * 2), t: t + i * 0.07, len: 0.1, vol: 0.16, out }); };
export const dash = ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.16, 0.12, out, ['bandpass', 900, 2600]); };
export const bump = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 240, to: 70, t, len: 0.1, vol: 0.34, out }); hiss(noise, t, 0.05, 0.14, out, ['lowpass', 1400]); };
export const tick = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 880, t, len: 0.05, vol: 0.07, out }); };
