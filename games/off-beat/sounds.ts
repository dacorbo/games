import type { Kit } from '../../shared/client/audio.ts';

/** Every fighter sounds like the instrument they are. */
const VOICES: ((k: Kit) => void)[] = [
  ({ t, out, tone }) => { tone({ wave: 'triangle', from: 300, to: 190, t, len: 0.14, vol: 0.6, out }); }, // bongo
  ({ t, out, tone, hiss, noise }) => { hiss(noise, t, 0.11, 0.22, out, ['highpass', 1800]); tone({ wave: 'triangle', from: 260, to: 120, t, len: 0.07, vol: 0.4, out }); }, // snare
  ({ t, out, tone }) => { tone({ wave: 'p50', from: 562, t, len: 0.16, vol: 0.14, out }); tone({ wave: 'p50', from: 845, t, len: 0.1, vol: 0.12, out }); }, // cowbell
  ({ t, out, hiss, noise }) => { hiss(noise, t, 0.05, 0.3, out, ['highpass', 6000]); hiss(noise, t + 0.05, 0.06, 0.2, out, ['highpass', 7000]); }, // maraca
  ({ t, out, tone, hiss, noise }) => { hiss(noise, t, 0.16, 0.18, out, ['highpass', 8000]); tone({ wave: 'sine', from: 5200, t, len: 0.12, vol: 0.08, out }); }, // tambourine
  ({ t, out, tone }) => { tone({ wave: 'sine', from: 900, to: 780, t, len: 0.07, vol: 0.5, out }); }, // woodblock
  ({ t, out, tone }) => { tone({ wave: 'sine', from: 2640, t, len: 0.4, vol: 0.14, out }); tone({ wave: 'sine', from: 4190, t, len: 0.3, vol: 0.07, out }); }, // triangle
  ({ t, out, hiss, noise }) => { hiss(noise, t, 0.34, 0.2, out, ['highpass', 4500]); }, // cymbal
];
export const voice = (color: number) => (k: Kit) => VOICES[color % VOICES.length](k);
export const trip = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p50', from: n(3), to: n(0) / 2, t, len: 0.22, vol: 0.18, out }); };
export const hit = (solo: boolean) => ({ t, out, n, tone, hiss, crunch, duck }: Kit) => {
  hiss(crunch, t, solo ? 0.35 : 0.14, 0.4, out, ['lowpass', 3500, 400]);
  tone({ wave: 'triangle', from: 220, to: 50, t, len: 0.16, vol: 0.7, out });
  if (solo) { for (let i = 0; i < 5; i++) tone({ wave: 'p25', from: n(4 + i), t: t + i * 0.05, len: 0.1, vol: 0.2, out }); duck(); }
};
export const blocked = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p12', from: n(9), t, len: 0.12, vol: 0.25, out }); tone({ wave: 'p12', from: n(9) * 1.5, t: t + 0.03, len: 0.12, vol: 0.18, out }); };
export const shove = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.12, 0.25, out, ['bandpass', 500, 1500]); tone({ wave: 'triangle', from: 130, to: 60, t, len: 0.1, vol: 0.5, out }); };
export const out = (mine: boolean) => ({ t, out, n, tone, hiss, noise, duck }: Kit) => {
  for (let i = 0; i < 7; i++) tone({ wave: mine ? 'p50' : 'p25', from: n(8 - i), t: t + i * 0.06, len: 0.07, vol: 0.2, out });
  hiss(noise, t, 0.6, 0.22, out, ['highpass', 3500]);
  if (mine) duck();
};
export const lights = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.25, 0.22, out, ['bandpass', 5000, 900]); tone({ wave: 'sawtooth', from: 1400, to: 160, t, len: 0.2, vol: 0.12, out }); };
export const ready = ({ t, out, n, tone }: Kit) => { [5, 7, 9].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.06, len: 0.1, vol: 0.16, out })); };
export const section = ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.5, 0.2, out, ['bandpass', 800, 5000]); };
