import type { Kit } from '../../shared/client/audio.ts';

/** One putter of your own engine, played over and over. `rev` is 0 to 1. */
export const engine = (rev: number, towing: boolean) => ({ t, out, tone }: Kit) => { const f = (towing ? 44 : 52) + rev * 62; tone({ wave: 'sawtooth', from: f, to: f * 0.92, t, len: 0.15, vol: 0.05, out }); tone({ wave: 'triangle', from: f / 2, t, len: 0.15, vol: 0.09, out }); };
export const squeal = (charge: number) => ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.13, 0.07, out, ['bandpass', 1300 + charge * 900]); tone({ wave: 'sawtooth', from: 620 + charge * 360, to: 660 + charge * 380, t, len: 0.12, vol: 0.018, out }); };
export const fire = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.14, 0.3, out, ['bandpass', 900, 3200]); tone({ wave: 'p25', from: 260, to: 900, t, len: 0.13, vol: 0.14, out }); };
const clank = ({ out, tone, hiss, noise }: Kit, t: number, vol = 1) => { for (const [f, v] of [[740, 0.24], [1130, 0.16], [1980, 0.08]]) tone({ wave: 'triangle', from: f, to: f * 0.985, t, len: 0.22, vol: v * vol, out }); hiss(noise, t, 0.04, 0.3 * vol, out, ['highpass', 2500]); };
export const miss = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.06, 0.16, out, ['highpass', 2200]); tone({ wave: 'triangle', from: 320, to: 120, t: t + 0.03, len: 0.12, vol: 0.2, out }); };
/** A line has been put on the wreck. Louder for whoever might lose it. */
export const line = (alarm: boolean) => (k: Kit) => { clank(k, k.t, 0.7); if (alarm) for (const d of [0.05, 0.25, 0.45]) k.tone({ wave: 'p50', from: 880, to: 660, t: k.t + d, len: 0.14, vol: 0.16, out: k.out }); };
export const snap = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'sawtooth', from: 1800, to: 140, t, len: 0.16, vol: 0.18, out }); hiss(noise, t, 0.05, 0.3, out, ['highpass', 3000]); };
export const hook = (k: Kit) => { clank(k, k.t); [3, 5, 7].forEach((i, n) => k.tone({ wave: 'p25', from: k.n(i), t: k.t + 0.05 + n * 0.07, len: 0.13, vol: 0.16, out: k.out })); };
export const steal = (mine: boolean, lost: boolean) => (k: Kit) => { clank(k, k.t); (lost ? [6, 4, 2, 0] : mine ? [3, 5, 7, 10] : [4, 6]).forEach((i, n) => k.tone({ wave: 'p25', from: k.n(i), t: k.t + 0.05 + n * 0.075, len: 0.14, vol: mine || lost ? 0.22 : 0.11, out: k.out })); };
export const loose = (k: Kit) => { for (const [d, v] of [[0, 1], [0.12, 0.6], [0.2, 0.35]]) clank(k, k.t + d, v * 0.7); k.tone({ wave: 'triangle', from: 420, to: 110, t: k.t, len: 0.3, vol: 0.24, out: k.out }); };
export const wham = ({ t, out, tone, hiss, noise, crunch, duck }: Kit) => { hiss(crunch, t, 0.35, 0.5, out, ['lowpass', 1800, 300]); tone({ wave: 'triangle', from: 150, to: 34, t, len: 0.3, vol: 0.8, out }); hiss(noise, t, 0.09, 0.35, out, ['highpass', 1600]); duck(); };
export const bump = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 170, to: 60, t, len: 0.11, vol: 0.35, out }); hiss(noise, t, 0.07, 0.15, out, ['lowpass', 1100]); };
export const scrape = ({ t, out, hiss, crunch }: Kit) => { hiss(crunch, t, 0.22, 0.22, out, ['bandpass', 2300, 1200]); };
export const post = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 250, to: 70, t, len: 0.16, vol: 0.5, out }); hiss(noise, t, 0.08, 0.28, out, ['lowpass', 1600]); };
export const magnet = ({ t, out, tone }: Kit) => { for (const f of [92, 138, 185]) tone({ wave: 'sawtooth', from: f, t, len: 0.3, vol: 0.12, out, hold: true }); tone({ wave: 'triangle', from: 700, to: 660, t, len: 0.35, vol: 0.25, out }); };
export const burn = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.5, 0.26, out, ['bandpass', 500, 2600]); tone({ wave: 'sawtooth', from: 90, to: 300, t, len: 0.35, vol: 0.13, out }); };
export const land = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 130, to: 45, t, len: 0.13, vol: 0.5, out }); hiss(noise, t, 0.08, 0.14, out, ['lowpass', 700]); };
export const lap = (mine: boolean) => ({ t, out, n, tone, duck }: Kit) => { [3, 5, 7, 8, 10].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.08, len: 0.2, vol: mine ? 0.24 : 0.12, out })); tone({ wave: 'sine', from: n(10) * 2, t: t + 0.4, len: 0.5, vol: 0.16, out }); if (mine) duck(); };
/** Another quarter of a lap is safe. */
export const quarter = ({ t, out, n, tone }: Kit) => { [5, 8].forEach((k, i) => tone({ wave: 'sine', from: n(k) * 2, t: t + i * 0.07, len: 0.14, vol: 0.16, out })); };
/** A helicopter bringing the wreck back. */
export const airlift = ({ t, out, hiss, noise }: Kit) => { for (let i = 0; i < 9; i++) hiss(noise, t + i * 0.075, 0.05, 0.2 - i * 0.015, out, ['lowpass', 500]); };
export const drop = ({ t, out, tone, hiss, crunch }: Kit) => { tone({ wave: 'triangle', from: 110, to: 30, t, len: 0.3, vol: 0.5, out }); hiss(crunch, t, 0.2, 0.25, out, ['lowpass', 1400]); };
export const rescue = ({ t, out, n, tone }: Kit) => { [6, 4, 6].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.06, len: 0.08, vol: 0.2, out })); };
export const tick = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p50', from: n(3), t, len: 0.1, vol: 0.2, out }); };
export const go = ({ t, out, n, tone }: Kit) => { for (const k of [3, 5, 7]) tone({ wave: 'p25', from: n(k), t, len: 0.5, vol: 0.14, out, hold: true }); };
export const horn = (who: number) => ({ t, out, tone }: Kit) => { const f = 210 + (who % 8) * 17; for (const k of [1, 1.26]) tone({ wave: 'sawtooth', from: f * k, t, len: 0.32, vol: 0.11, out, hold: true }); };
