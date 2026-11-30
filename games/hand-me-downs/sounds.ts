import type { Kit } from '../../shared/client/audio.ts';

/** One moment of an engine. Each ride has its own idea of what an engine is. */
export const engine = (ride: number, v: number, boost: boolean, skid: boolean, cond: number) => ({ t, out, tone, hiss, noise, crunch }: Kit) => {
  const [wave, low, high, vol] = ([['sawtooth', 62, 190, 0.07], ['sawtooth', 52, 140, 0.06], ['triangle', 44, 120, 0.16], ['triangle', 38, 100, 0.18], ['sine', 120, 260, 0.06], ['p25', 70, 170, 0.035], ['sawtooth', 36, 92, 0.08], ['p50', 60, 150, 0.04], ['p12', 48, 130, 0.06], ['', 0, 0, 0]] as const)[ride];
  const sick = 1 - cond / 100, f = (low + (high - low) * Math.min(1.25, v)) * (boost ? 1.18 : 1) * (1 + (Math.random() - 0.5) * (0.02 + sick * 0.16));
  if (wave) tone({ wave, from: f, t, len: 0.12, vol: vol * (0.5 + Math.min(1, v) * 0.6), out, hold: true });
  if (ride === 9) hiss(crunch, t, 0.05 + Math.random() * 0.04, 0.05 + v * 0.1, out, ['bandpass', 1800 + v * 1600]); // loose wheels
  if (ride === 5 && Math.random() < 0.3) tone({ wave: 'sine', from: 260 + Math.random() * 200, to: 620 + Math.random() * 300, t, len: 0.06, vol: 0.05, out });
  if (ride === 8 && Math.random() < 0.6) hiss(crunch, t, 0.05, 0.05, out, ['bandpass', 700]);
  if (sick > 0.6 && Math.random() < 0.12) { hiss(crunch, t, 0.07, 0.22, out, ['lowpass', 900]); }
  if (skid) hiss(noise, t, 0.11, 0.07, out, ['bandpass', 1500 + Math.random() * 500]);
};
export const honk = (ride: number) => ({ t, out, tone }: Kit) => {
  const two = (f: number, len: number, wave = 'p25', vol = 0.16) => { tone({ wave, from: f, t, len, vol, out, hold: true }); tone({ wave, from: f * 1.26, t, len, vol, out, hold: true }); };
  if (ride === 0) { two(520, 0.12); tone({ wave: 'p25', from: 655, t: t + 0.15, len: 0.2, vol: 0.18, out, hold: true }); }
  else if (ride === 2) two(290, 0.45); else if (ride === 3) [196, 185, 147].forEach((f, i) => tone({ wave: 'sawtooth', from: f, t: t + i * 0.17, len: 0.18, vol: 0.13, out, hold: true }));
  else if (ride === 4) tone({ wave: 'p12', from: 900, to: 860, t, len: 0.16, vol: 0.2, out, hold: true });
  else if (ride === 5) { tone({ wave: 'sine', from: 900, to: 1500, t, len: 0.07, vol: 0.25, out }); tone({ wave: 'sine', from: 1400, to: 700, t: t + 0.08, len: 0.12, vol: 0.25, out }); }
  else if (ride === 6) [784, 659, 698, 880, 784].forEach((f, i) => tone({ wave: 'sine', from: f, t: t + i * 0.1, len: 0.22, vol: 0.18, out }));
  else if (ride === 7) tone({ wave: 'sawtooth', from: 130, to: 70, t, len: 0.3, vol: 0.2, out }); else if (ride === 8) tone({ wave: 'p50', from: 240, to: 215, t, len: 0.22, vol: 0.18, out, hold: true });
  else if (ride === 9) [0, 0.09].forEach(d => tone({ wave: 'sine', from: 1900, t: t + d, len: 0.14, vol: 0.18, out })); else two(370, 0.28);
};
export const pad = (v: number) => ({ t, out, n, tone, hiss, noise }: Kit) => { [4, 6, 8].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.045, len: 0.1, vol: 0.15 * v, out })); hiss(noise, t, 0.4, 0.16 * v, out, ['bandpass', 600, 2600]); };
export const ramp = (v: number) => ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 120, to: 560, t, len: 0.28, vol: 0.34 * v, out }); };
export const boost = (n: number, v: number) => ({ t, out, n: note, tone, hiss, noise }: Kit) => { for (let i = 0; i <= n; i++) tone({ wave: 'p25', from: note(3 + i * 2), t: t + i * 0.05, len: 0.14, vol: 0.15 * v, out }); hiss(noise, t, 0.3 + n * 0.15, 0.2 * v, out, ['bandpass', 400, 3000]); };
export const skid = (v: number) => ({ t, out, hiss, noise }: Kit) => hiss(noise, t, 0.16, 0.16 * v, out, ['bandpass', 1900]);
export const splash = (v: number) => ({ t, out, hiss, noise }: Kit) => hiss(noise, t, 0.35, 0.26 * v, out, ['lowpass', 2600, 400]);
export const land = (v: number) => ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 140, to: 50, t, len: 0.14, vol: 0.4 * v, out }); hiss(noise, t, 0.08, 0.14 * v, out, ['lowpass', 900]); };
export const crunch = (n: number) => ({ t, out, tone, hiss, crunch: c }: Kit) => { const v = Math.min(1, 0.25 + n / 16); tone({ wave: 'triangle', from: 170, to: 45, t, len: 0.14, vol: 0.45 * v, out }); hiss(c, t, 0.1 + v * 0.12, 0.35 * v, out, ['lowpass', 2400]); if (v > 0.6) tone({ wave: 'p12', from: 1400, to: 700, t: t + 0.04, len: 0.12, vol: 0.09, out }); };
export const mend = ({ t, out, n, tone }: Kit) => { [0, 0.12, 0.24].forEach((d, i) => { tone({ wave: 'p12', from: n(6 + i), t: t + d, len: 0.07, vol: 0.16, out }); tone({ wave: 'triangle', from: 900, to: 400, t: t + d, len: 0.04, vol: 0.2, out }); }); };
export const wreck = ({ t, out, tone, hiss, crunch: c, duck }: Kit) => { hiss(c, t, 0.6, 0.4, out, ['lowpass', 1800, 200]); tone({ wave: 'sawtooth', from: 300, to: 40, t, len: 0.6, vol: 0.25, out }); [0.3, 0.45, 0.6].forEach(d => tone({ wave: 'p12', from: 1100 - d * 700, to: 500, t: t + d, len: 0.08, vol: 0.12, out })); duck(); };
export const finish = (first: boolean) => ({ t, out, n, tone, duck }: Kit) => { (first ? [3, 4, 5, 6, 8] : [4, 6]).forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.08, len: 0.16, vol: 0.2, out })); if (first) duck(); };
export const rescue = ({ t, out, n, tone }: Kit) => { [6, 4, 6].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.06, len: 0.08, vol: 0.2, out })); };
export const tick = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p50', from: n(3), t, len: 0.1, vol: 0.2, out }); };
export const go = ({ t, out, n, tone }: Kit) => { for (const k of [3, 5, 7]) tone({ wave: 'p25', from: n(k), t, len: 0.5, vol: 0.14, out, hold: true }); };
/** Keys off the hook. */
export const took = ({ t, out, n, tone, hiss, noise }: Kit) => { [0, 0.06, 0.11].forEach((d, i) => tone({ wave: 'sine', from: 2100 + i * 340, t: t + d, len: 0.09, vol: 0.13, out })); hiss(noise, t, 0.06, 0.08, out, ['highpass', 5000]); tone({ wave: 'triangle', from: n(1), t: t + 0.12, len: 0.18, vol: 0.25, out }); };
