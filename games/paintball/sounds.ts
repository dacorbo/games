import type { Kit } from '../../shared/client/audio.ts';

/** A puff of air and a pop. */
export const shot = (vol: number) => ({ t, out, tone, hiss, noise }: Kit) => {
  tone({ wave: 'triangle', from: 620, to: 150, t, len: 0.07, vol: vol * 0.34, out }); tone({ wave: 'sine', from: 210, to: 90, t, len: 0.09, vol: vol * 0.4, out });
  hiss(noise, t, 0.06, vol * 0.2, out, ['bandpass', 2400, 900]);
};
/** The sniper's: a sharper crack, and a longer tail. */
export const snipe = (vol: number) => ({ t, out, tone, hiss, noise }: Kit) => {
  tone({ wave: 'triangle', from: 1100, to: 110, t, len: 0.13, vol: vol * 0.4, out }); tone({ wave: 'sine', from: 150, to: 50, t, len: 0.18, vol: vol * 0.5, out });
  hiss(noise, t, 0.2, vol * 0.26, out, ['bandpass', 3200, 500]);
};
/** A grenade leaves the hand, and goes off. */
export const toss = (vol: number) => ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.16, vol * 0.2, out, ['bandpass', 500, 1500]); };
export const boom = (vol: number) => ({ t, out, tone, hiss, noise, crunch }: Kit) => {
  tone({ wave: 'sine', from: 170, to: 32, t, len: 0.45, vol: vol * 0.7, out }); hiss(crunch, t, 0.4, vol * 0.5, out, ['lowpass', 1600, 160]); hiss(noise, t, 0.12, vol * 0.3, out, ['bandpass', 2600, 700]);
};
/** A sentry is put down. */
export const placed = (vol: number) => ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 120, to: 60, t, len: 0.1, vol: vol * 0.4, out }); for (const i of [1, 2]) tone({ wave: 'p25', from: 440 * i, t: t + 0.1 + i * 0.1, len: 0.06, vol: vol * 0.16, out }); };
/** A streak has paid. */
export const earn = ({ t, out, n, tone }: Kit) => { [2, 4, 6, 9].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.07, len: 0.14, vol: 0.2, out })); };
/** Changing guns. */
export const swap = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 170, to: 260, t, len: 0.04, vol: 0.16, out }); tone({ wave: 'p50', from: 260, to: 190, t: t + 0.2, len: 0.05, vol: 0.2, out }); };
export const splat = (vol: number) => ({ t, out, tone, hiss, crunch }: Kit) => {
  hiss(crunch, t, 0.09, vol * 0.28, out, ['lowpass', 1500, 300]); tone({ wave: 'sine', from: 260, to: 70, t, len: 0.1, vol: vol * 0.34, out });
};
/** You hit someone. */
export const splatted = ({ t, out, n, tone, hiss, noise, duck }: Kit) => { [3, 5, 8].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.06, len: 0.12, vol: 0.22, out })); hiss(noise, t, 0.12, 0.16, out, ['lowpass', 1800, 400]); duck(); };
/** It didn't count. */
export const safe = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 340, to: 300, t, len: 0.08, vol: 0.3, out }); };
export const out = ({ t, out, n, tone, hiss, crunch, duck }: Kit) => { hiss(crunch, t, 0.3, 0.5, out, ['lowpass', 1100, 160]); [6, 4, 2, 0].forEach((k, i) => tone({ wave: 'p50', from: n(k), t: t + 0.05 + i * 0.09, len: 0.12, vol: 0.2, out })); duck(); };
/** As long as the reload, in seconds, so anyone near can hear when it will be over. */
export const reload = (vol: number, long: number) => ({ t, out, tone, hiss, noise }: Kit) => {
  tone({ wave: 'p50', from: 190, to: 120, t, len: 0.05, vol: vol * 0.3, out });
  for (let i = 0; i * 0.065 < long - 0.75; i++) { tone({ wave: 'triangle', from: 900 + (i * 137) % 500, to: 500, t: t + 0.4 + i * 0.065, len: 0.04, vol: vol * 0.22, out }); hiss(noise, t + 0.4 + i * 0.065, 0.02, vol * 0.08, out, ['highpass', 3000]); }
  tone({ wave: 'p50', from: 160, to: 320, t: t + long - 0.12, len: 0.06, vol: vol * 0.3, out });
};
export const click = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 900, to: 620, t, len: 0.02, vol: 0.14, out }); };
export const empty = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 240, to: 200, t, len: 0.03, vol: 0.2, out }); };
/** One beat of the rotor. */
export const chop = (vol: number) => ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.07, vol * 0.16, out, ['lowpass', 620, 160]); tone({ wave: 'sine', from: 92, to: 48, t, len: 0.07, vol: vol * 0.2, out }); };
/** Paint on its hull. */
export const clang = (vol: number) => ({ t, out, tone, hiss, crunch }: Kit) => { tone({ wave: 'triangle', from: 820, to: 560, t, len: 0.16, vol: vol * 0.24, out }); hiss(crunch, t, 0.06, vol * 0.18, out, ['bandpass', 1800, 700]); };
/** The helicopter is on its way, or down. */
export const arrives = ({ t, out, n, tone }: Kit) => { [1, 5, 1, 5, 8].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.1, len: 0.12, vol: 0.16, out })); };
/** The hill is yours, or it isn't. */
export const hill = (mine: boolean) => ({ t, out, n, tone }: Kit) => { (mine ? [3, 5, 7, 8] : [5, 3, 2]).forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.09, len: 0.16, vol: 0.18, out })); };
export const point = ({ t, out, n, tone }: Kit) => { tone({ wave: 'sine', from: n(8), t, len: 0.06, vol: 0.14, out }); };
export const back = ({ t, out, n, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.25, 0.1, out, ['bandpass', 600, 2600]); [2, 4, 6].forEach((k, i) => tone({ wave: 'triangle', from: n(k), t: t + i * 0.06, len: 0.14, vol: 0.28, out })); };
export const land = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 130, to: 60, t, len: 0.07, vol: 0.25, out }); };
export const foot = (vol: number, wet: boolean) => ({ t, out, hiss, noise, tone }: Kit) => { if (wet) hiss(noise, t, 0.12, vol * 0.16, out, ['bandpass', 1100, 500]); else { hiss(noise, t, 0.035, vol * 0.1, out, ['lowpass', 700]); tone({ wave: 'sine', from: 110, to: 60, t, len: 0.04, vol: vol * 0.16, out }); } };
export const tick = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p50', from: n(3), t, len: 0.1, vol: 0.2, out }); };
export const go = ({ t, out, n, tone }: Kit) => { for (const k of [3, 5, 7]) tone({ wave: 'p25', from: n(k), t, len: 0.5, vol: 0.14, out, hold: true }); };
export const over = ({ t, out, n, tone, duck }: Kit) => { [7, 7, 8].forEach((k, i) => tone({ wave: 'sawtooth', from: n(k), t: t + i * 0.16, len: i === 2 ? 0.6 : 0.12, vol: 0.2, out, hold: true })); duck(); };
