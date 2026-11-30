import type { Kit } from '../../shared/client/audio.ts';

/** The motor: a short whirr, played over and over while driving. `v` is 0 to 1. */
export const whirr = (v: number, boost: boolean, flat: boolean) => ({ t, out, tone }: Kit) => {
  const f = (flat ? 70 : 95) + v * 210 + (boost ? 90 : 0);
  tone({ wave: 'p12', from: f, to: f * (flat ? 0.8 : 1.03), t, len: 0.17, vol: flat ? 0.025 : 0.03, out, hold: true });
  if (boost) tone({ wave: 'sawtooth', from: f * 3, to: f * 3.2, t, len: 0.16, vol: 0.016, out, hold: true });
};
/** Each car has its own horn. */
export const honk = (who: number) => ({ t, out, tone }: Kit) => { const f = 330 + (Math.abs(who) % 8) * 47; for (const d of [0, 0.13]) for (const m of [1, 1.26]) tone({ wave: 'p25', from: f * m, t: t + d, len: 0.1, vol: 0.12, out, hold: true }); };
export const thud = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 210, to: 70, t, len: 0.08, vol: 0.28, out }); hiss(noise, t, 0.05, 0.1, out, ['lowpass', 1200]); };
export const bump = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 300, to: 120, t, len: 0.07, vol: 0.2, out }); };
/** A crackle, then up for the thief or down for the victim. */
export const steal = (won: boolean) => ({ t, out, tone, hiss, noise }: Kit) => {
  for (let i = 0; i < 5; i++) hiss(noise, t + i * 0.035, 0.025, 0.28, out, ['highpass', 2600]);
  tone({ wave: 'sawtooth', from: won ? 260 : 900, to: won ? 1100 : 180, t, len: 0.24, vol: 0.13, out });
};
export const zip = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'p12', from: 260, to: 1200, t, len: 0.22, vol: 0.14, out }); hiss(noise, t, 0.25, 0.13, out, ['bandpass', 700, 3000]); };
export const jump = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 180, to: 640, t, len: 0.2, vol: 0.28, out }); };
export const land = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 150, to: 60, t, len: 0.09, vol: 0.32, out }); };
export const plug = ({ t, out, n, tone }: Kit) => { [2, 4, 6].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.06, len: 0.12, vol: 0.22, out })); };
/** Still charging. */
export const sip = (charge: number) => ({ t, out, tone }: Kit) => { tone({ wave: 'sine', from: 300 + charge * 700, to: 360 + charge * 760, t, len: 0.08, vol: 0.09, out }); };
export const dead = ({ t, out, tone }: Kit) => { tone({ wave: 'p25', from: 420, to: 45, t, len: 0.9, vol: 0.2, out }); };
export const low = ({ t, out, tone }: Kit) => { for (const d of [0, 0.12]) tone({ wave: 'p50', from: 880, t: t + d, len: 0.05, vol: 0.07, out }); };
/** The click of the switch, then everything winding down. */
export const lightsOut = ({ t, out, tone, hiss, noise, duck }: Kit) => {
  hiss(noise, t, 0.03, 0.5, out, ['highpass', 1800]); tone({ wave: 'triangle', from: 1200, to: 300, t, len: 0.03, vol: 0.4, out });
  tone({ wave: 'sawtooth', from: 240, to: 40, t: t + 0.06, len: 0.8, vol: 0.14, out }); duck();
};
export const lightsOn = ({ t, out, n, tone, hiss, noise }: Kit) => { for (const d of [0, 0.09, 0.15]) hiss(noise, t + d, 0.025, 0.22, out, ['highpass', 3000]); [3, 5, 7].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + 0.18 + i * 0.05, len: 0.2, vol: 0.16, out })); };
export const dud = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.02, 0.25, out, ['highpass', 1800]); tone({ wave: 'p50', from: 160, t: t + 0.04, len: 0.1, vol: 0.1, out }); };
export const lap = (best: boolean) => ({ t, out, n, tone }: Kit) => { (best ? [3, 5, 7] : [3, 5]).forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.08, len: 0.14, vol: 0.17, out })); };
export const finish = (first: boolean) => ({ t, out, n, tone, duck }: Kit) => { (first ? [3, 4, 5, 6, 8] : [4, 6]).forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.08, len: 0.16, vol: 0.2, out })); if (first) duck(); };
export const rescue = ({ t, out, n, tone }: Kit) => { [6, 4, 6].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.06, len: 0.08, vol: 0.2, out })); };
export const tick = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p50', from: n(3), t, len: 0.1, vol: 0.2, out }); };
export const go = ({ t, out, n, tone }: Kit) => { for (const k of [3, 5, 7]) tone({ wave: 'p25', from: n(k), t, len: 0.5, vol: 0.14, out, hold: true }); };
