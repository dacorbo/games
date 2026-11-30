import type { Kit } from '../../shared/client/audio.ts';
import type { LoadId } from './loads.ts';

export const grab = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.07, 0.16, out, ['bandpass', 1800, 700]); tone({ wave: 'triangle', from: 260, to: 420, t: t + 0.02, len: 0.07, vol: 0.28, out }); };
export const drop = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 400, to: 190, t, len: 0.1, vol: 0.24, out }); };
export const miss = ({ t, out, tone }: Kit) => { tone({ wave: 'sine', from: 180, to: 140, t, len: 0.08, vol: 0.16, out }); };
export const flat = ({ t, out, tone, hiss, noise }: Kit) => {
  tone({ wave: 'triangle', from: 700, to: 90, t, len: 0.22, vol: 0.4, out });
  hiss(noise, t + 0.12, 0.25, 0.2, out, ['bandpass', 900, 300]);
  tone({ wave: 'p25', from: 190, to: 520, t: t + 0.9, len: 0.2, vol: 0.12, out, vibrato: true });
};
export const knock = ({ t, out, tone }: Kit) => { [0, 1, 2].forEach(i => tone({ wave: 'sine', from: 900 - i * 160, to: 500, t: t + i * 0.09, len: 0.1, vol: 0.2, out })); };
export const creak = (strain: number) => ({ t, out, tone }: Kit) => { tone({ wave: 'sawtooth', from: 85 + strain * 30, to: 70 + strain * 55, t, len: 0.16, vol: 0.035, out, vibrato: true }); };
/** Every load complains in its own voice. */
export const bump = (load: LoadId, v: number) => ({ t, out, n, tone, hiss, crunch, noise, duck }: Kit) => {
  const g = Math.min(1, 0.35 + v * 0.2);
  hiss(crunch, t, 0.16, 0.3 * g, out, ['lowpass', 1600, 200]);
  tone({ wave: 'triangle', from: 130, to: 38, t, len: 0.2, vol: 0.6 * g, out });
  if (load === 'piano') [0, 1, 6, 7].forEach((k, i) => tone({ wave: 'p25', from: n(k) * (i % 2 ? 1.06 : 1), t: t + i * 0.012, len: 0.9, vol: 0.1 * g, out }));
  else if (load === 'aquarium') { hiss(noise, t + 0.04, 0.4, 0.22 * g, out, ['bandpass', 1500, 400]); [0, 1, 2].forEach(i => tone({ wave: 'sine', from: 420 + i * 170, to: 800 + i * 160, t: t + 0.1 + i * 0.06, len: 0.06, vol: 0.14 * g, out })); }
  else if (load === 'bear') tone({ wave: 'sawtooth', from: 95, to: 62, t: t + 0.05, len: 0.4, vol: 0.28 * g, out, vibrato: true, hold: true });
  else if (load === 'sofa') [0, 0.1].forEach(d => tone({ wave: 'p12', from: 240, to: 360, t: t + d, len: 0.09, vol: 0.12 * g, out }));
  else if (load === 'cake') { tone({ wave: 'sine', from: 300, to: 80, t: t + 0.02, len: 0.2, vol: 0.35 * g, out }); tone({ wave: 'p12', from: 2100, t: t + 0.04, len: 0.2, vol: 0.06 * g, out }); }
  else hiss(crunch, t + 0.03, 0.25, 0.3 * g, out, ['highpass', 1800]);
  if (v > 1.6) duck();
};
export const tick = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 880, t, len: 0.05, vol: 0.14, out }); };
export const start = ({ t, out, n, tone }: Kit) => { tone({ wave: 'sine', from: 2300, t, len: 0.28, vol: 0.2, out, vibrato: true }); [3, 5].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + 0.28 + i * 0.09, len: 0.12, vol: 0.18, out })); };
export const delivered = ({ t, out, n, tone, duck }: Kit) => { duck(); [3, 4, 5, 7, 6, 8].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.1, len: i === 5 ? 0.5 : 0.1, vol: 0.2, out })); };
export const failed = ({ t, out, n, tone, hiss, crunch, duck }: Kit) => {
  duck(); hiss(crunch, t, 0.7, 0.4, out, ['lowpass', 3000, 150]);
  [4, 3, 2, 0].forEach((k, i) => tone({ wave: 'p50', from: n(k), t: t + 0.15 + i * 0.2, len: i === 3 ? 0.7 : 0.18, vol: 0.18, out, vibrato: i === 3 }));
};
