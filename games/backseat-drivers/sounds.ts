import type { Kit } from '../../shared/client/audio.ts';

/** One puff of the engine. Played over and over, quicker and higher with speed. */
export const putt = (v: number, boost: boolean, drift: boolean) => ({ t, out, tone, hiss, noise }: Kit) => {
  const f = 46 + v * 2.6;
  tone({ wave: 'triangle', from: f * 1.25, to: f, t, len: 0.11, vol: 0.12, out }); tone({ wave: 'p25', from: f * 2, to: f * 1.9, t: t + 0.01, len: 0.07, vol: 0.02, out });
  if (boost) hiss(noise, t, 0.12, 0.07, out, ['bandpass', 1500, 700]);
  if (drift) hiss(noise, t, 0.11, 0.05, out, ['bandpass', 2600, 2100]);
};
/** Every car's horn has its own two notes. */
export const horn = (who: number, vol = 0.22) => ({ t, out, tone }: Kit) => { const f = 250 + (who % 6) * 34; for (const [k, d] of [[1, 0], [1.26, 0], [1, 0.2], [1.26, 0.2]]) tone({ wave: 'sawtooth', from: f * k, to: f * k * 0.97, t: t + d, len: d ? 0.34 : 0.13, vol: vol * 0.5, out, hold: true }); };
export const wipers = ({ t, out, tone, hiss, noise }: Kit) => { for (const d of [0, 0.4, 0.8]) { hiss(noise, t + d, 0.22, 0.12, out, ['bandpass', 700, 1500]); tone({ wave: 'sine', from: 900, to: 1500, t: t + d + 0.18, len: 0.07, vol: 0.05, out }); } };
export const nitro = ({ t, out, n, tone, hiss, noise, duck }: Kit) => { hiss(noise, t, 0.9, 0.3, out, ['bandpass', 500, 3200]); tone({ wave: 'sawtooth', from: 90, to: 420, t, len: 0.6, vol: 0.16, out }); tone({ wave: 'p12', from: n(5), to: n(5) * 2, t: t + 0.05, len: 0.4, vol: 0.1, out }); duck(); };
export const anchor = ({ t, out, tone, hiss, noise }: Kit) => { for (let i = 0; i < 6; i++) tone({ wave: 'triangle', from: 1700 - i * 130, to: 800, t: t + i * 0.045, len: 0.04, vol: 0.14, out }); tone({ wave: 'triangle', from: 160, to: 50, t: t + 0.26, len: 0.2, vol: 0.4, out }); hiss(noise, t + 0.28, 0.5, 0.2, out, ['bandpass', 2400, 1300]); };
export const drift = ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.25, 0.12, out, ['bandpass', 2800, 2000]); };
export const turbo = (big: boolean) => ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'p25', from: 260, to: big ? 1100 : 760, t, len: 0.22, vol: 0.16, out }); hiss(noise, t, big ? 0.5 : 0.28, 0.16, out, ['highpass', 1500]); };
export const pad = ({ t, out, n, tone }: Kit) => { [4, 6, 8].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.05, len: 0.1, vol: 0.14, out })); };
export const thud = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 170, to: 45, t, len: 0.16, vol: 0.45, out }); hiss(noise, t, 0.12, 0.2, out, ['lowpass', 1100]); };
export const clank = ({ t, out, tone }: Kit) => { for (const [f, d] of [[820, 0], [540, 0.02], [300, 0.04]]) tone({ wave: 'p50', from: f, to: f * 0.7, t: t + d, len: 0.07, vol: 0.12, out }); };
export const oil = ({ t, out, tone }: Kit) => { tone({ wave: 'sine', from: 900, to: 260, t, len: 0.55, vol: 0.2, out, vibrato: true }); tone({ wave: 'sine', from: 700, to: 1100, t: t + 0.1, len: 0.3, vol: 0.08, out }); };
export const splat = ({ t, out, hiss, noise, tone }: Kit) => { hiss(noise, t, 0.3, 0.35, out, ['lowpass', 1400, 250]); tone({ wave: 'sine', from: 240, to: 80, t, len: 0.14, vol: 0.2, out }); };
export const cones = ({ t, out, tone }: Kit) => { [0, 0.06, 0.13].forEach((d, i) => tone({ wave: 'triangle', from: 520 - i * 90, to: 260, t: t + d, len: 0.07, vol: 0.28, out })); };
export const moo = ({ t, out, tone }: Kit) => { tone({ wave: 'sawtooth', from: 150, to: 205, t, len: 0.25, vol: 0.13, out, hold: true }); tone({ wave: 'sawtooth', from: 205, to: 120, t: t + 0.24, len: 0.5, vol: 0.13, out, vibrato: true }); };
export const land = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 110, to: 50, t, len: 0.12, vol: 0.4, out }); };
export const rescue = ({ t, out, n, tone }: Kit) => { [6, 4, 6].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.06, len: 0.08, vol: 0.2, out })); };
/** A robot's voice where the browser has none: a chirrup for each word, higher when it matters. */
export const speak = (urgent: boolean, words: number) => ({ t, out, tone }: Kit) => { for (let i = 0; i < Math.min(5, words); i++) tone({ wave: 'p25', from: (urgent ? 620 : 420) * (1 + (i % 2) * 0.18), to: urgent ? 780 : 460, t: t + i * 0.09, len: 0.07, vol: 0.1, out }); };
export const swap = ({ t, out, n, tone }: Kit) => { [3, 5, 4, 6, 5, 7].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.07, len: 0.1, vol: 0.18, out })); };
export const finish = (first: boolean) => ({ t, out, n, tone, duck }: Kit) => { (first ? [3, 4, 5, 6, 8] : [4, 6]).forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.08, len: 0.18, vol: 0.2, out })); if (first) duck(); };
export const tick = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p50', from: n(3), t, len: 0.1, vol: 0.2, out }); };
export const go = ({ t, out, n, tone }: Kit) => { for (const k of [3, 5, 7]) tone({ wave: 'p25', from: n(k), t, len: 0.5, vol: 0.14, out, hold: true }); };
export const no = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 130, to: 100, t, len: 0.09, vol: 0.12, out }); };
