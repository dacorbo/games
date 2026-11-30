import type { Kit } from '../../shared/client/audio.ts';

/** One putt of an old engine. Faster and higher with speed. */
export const putt = (v: number, boost: boolean) => ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 52 + v * 2.6 + (boost ? 18 : 0), to: 40 + v * 1.8, t, len: 0.09, vol: 0.1, out }); tone({ wave: 'p12', from: 70 + v * 3.2, t, len: 0.035, vol: 0.025, out }); };
/** A dreary two-note horn. Each hearse has its own. */
export const horn = (who: number) => ({ t, out, tone }: Kit) => { const f = 150 + ((who % 8) + 8) % 8 * 14; for (const [d, k, len] of [[0, 1, 0.22], [0.26, 0.79, 0.5]] as const) for (const m of [1, 1.5]) tone({ wave: 'sawtooth', from: f * k * m, t: t + d, len, vol: 0.07, out, hold: true, vibrato: true }); };
export const creak = (k: number) => ({ t, out, tone }: Kit) => { tone({ wave: 'sawtooth', from: 190 + k * 150, to: 250 + k * 240, t, len: 0.1, vol: 0.05 + k * 0.05, out, vibrato: true }); };
export const slide = (hard: number) => ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 130, to: 70, t, len: 0.07, vol: Math.min(0.4, 0.1 + hard * 0.12), out }); hiss(noise, t, 0.05, 0.08, out, ['bandpass', 900]); };
export const thud = (v = 5) => ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 160, to: 45, t, len: 0.13, vol: Math.min(0.5, 0.14 + v * 0.03), out }); hiss(noise, t, 0.08, 0.14, out, ['lowpass', 800]); };
export const crash = ({ t, out, tone, hiss, crunch }: Kit) => { hiss(crunch, t, 0.4, 0.35, out, ['lowpass', 1600, 300]); for (const [i, f] of [320, 220, 140].entries()) tone({ wave: 'triangle', from: f, to: f * 0.4, t: t + i * 0.08, len: 0.1, vol: 0.32, out }); };
export const ram = (v: number) => ({ t, out, tone, hiss, crunch }: Kit) => { hiss(crunch, t, 0.14, Math.min(0.4, 0.12 + v * 0.03), out, ['bandpass', 1400, 500]); tone({ wave: 'p25', from: 210, to: 80, t, len: 0.1, vol: 0.2, out }); };
export const log = ({ t, out, tone }: Kit) => { for (const d of [0, 0.07]) tone({ wave: 'triangle', from: 330, to: 110, t: t + d, len: 0.06, vol: 0.35, out }); };
export const grave = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.3, 0.3, out, ['lowpass', 600, 150]); tone({ wave: 'sine', from: 300, to: 55, t, len: 0.3, vol: 0.4, out }); };
export const petals = ({ t, out, n, tone }: Kit) => { [5, 6, 8, 9].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.045, len: 0.12, vol: 0.2, out })); };
/** A candle catching, then a low organ chord behind it. */
export const boost = ({ t, out, n, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.5, 0.22, out, ['bandpass', 500, 2400]); for (const k of [0, 2, 4]) tone({ wave: 'p50', from: n(k + 3), t, len: 0.55, vol: 0.06, out, hold: true }); };
export const clean = (two: boolean) => ({ t, out, n, tone }: Kit) => { (two ? [4, 6, 7, 9] : [5, 7]).forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.06, len: 0.14, vol: 0.16, out })); };
/** Doors bang, and away it goes. */
export const drop = ({ t, out, tone, hiss, noise, duck }: Kit) => { for (const d of [0, 0.09]) { tone({ wave: 'triangle', from: 240, to: 70, t: t + d, len: 0.08, vol: 0.45, out }); hiss(noise, t + d, 0.06, 0.22, out, ['highpass', 1400]); } tone({ wave: 'sine', from: 900, to: 240, t: t + 0.15, len: 0.6, vol: 0.16, out, vibrato: true }); duck(); };
export const load = ({ t, out, n, tone }: Kit) => { tone({ wave: 'triangle', from: 180, to: 90, t, len: 0.1, vol: 0.4, out }); [3, 5, 7].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + 0.08 + i * 0.07, len: 0.16, vol: 0.18, out })); };
export const knock = ({ t, out, tone }: Kit) => { for (const d of [0, 0.1, 0.2]) tone({ wave: 'triangle', from: 260, to: 150, t: t + d, len: 0.05, vol: 0.32, out }); };
export const boing = ({ t, out, tone }: Kit) => { tone({ wave: 'sine', from: 170, to: 520, t, len: 0.18, vol: 0.35, out }); };
export const sexton = ({ t, out, n, tone }: Kit) => { [7, 4, 5].forEach((k, i) => tone({ wave: 'sine', from: n(k) / 2, t: t + i * 0.16, len: 0.3, vol: 0.18, out })); };
/** A church bell. */
export const bell = (first: boolean) => ({ t, out, tone, duck }: Kit) => { for (let i = 0; i < (first ? 3 : 1); i++) for (const [m, v] of [[1, 0.22], [2.4, 0.1], [3.9, 0.05]]) tone({ wave: 'sine', from: 330 * m, t: t + i * 0.32, len: 1.2, vol: v, out }); if (first) duck(); };
export const tick = ({ t, out, tone }: Kit) => { for (const m of [1, 2.4]) tone({ wave: 'sine', from: 220 * m, t, len: 0.4, vol: 0.2 / m, out }); };
export const go = ({ t, out, n, tone }: Kit) => { for (const k of [3, 5, 7]) tone({ wave: 'p25', from: n(k), t, len: 0.6, vol: 0.14, out, hold: true }); };
export const rescue = ({ t, out, n, tone }: Kit) => { [6, 4, 6].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.06, len: 0.08, vol: 0.2, out })); };
