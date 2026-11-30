import type { Kit } from '../../shared/client/audio.ts';

/** A cluck: a quick chirp down, then a short one up. Each chicken has its own pitch. */
export const cluck = (who: number, vol = 0.2) => ({ t, out, tone, hiss, noise }: Kit) => {
  const f = 430 + (who % 8) * 55;
  tone({ wave: 'p25', from: f * 1.5, to: f, t, len: 0.06, vol, out }); tone({ wave: 'p12', from: f * 0.9, to: f * 1.9, t: t + 0.09, len: 0.11, vol, out });
  hiss(noise, t + 0.09, 0.05, vol * 0.4, out, ['bandpass', 1800]);
};
export const squawk = (who: number) => ({ t, out, tone, hiss, noise }: Kit) => {
  const f = 520 + (who % 8) * 45;
  tone({ wave: 'sawtooth', from: f, to: f * 2.1, t, len: 0.07, vol: 0.16, out }); tone({ wave: 'sawtooth', from: f * 2.1, to: f * 0.7, t: t + 0.07, len: 0.2, vol: 0.16, out, vibrato: true });
  hiss(noise, t, 0.2, 0.1, out, ['bandpass', 2600, 900]);
};
export const flap = ({ t, out, hiss, noise }: Kit) => { for (let i = 0; i < 3; i++) hiss(noise, t + i * 0.055, 0.045, 0.2 - i * 0.04, out, ['bandpass', 900 + i * 250]); };
export const land = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 150, to: 70, t, len: 0.07, vol: 0.25, out }); };
export const ramp = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 130, to: 620, t, len: 0.22, vol: 0.35, out }); tone({ wave: 'p12', from: 400, to: 1300, t: t + 0.03, len: 0.2, vol: 0.1, out }); };
export const peck = ({ t, out, tone, hiss, noise }: Kit) => { for (const d of [0, 0.06]) { tone({ wave: 'triangle', from: 1400, to: 500, t: t + d, len: 0.035, vol: 0.4, out }); hiss(noise, t + d, 0.025, 0.25, out, ['highpass', 2200]); } };
export const squash = ({ t, out, tone }: Kit) => { tone({ wave: 'sine', from: 240, to: 70, t, len: 0.13, vol: 0.45, out }); tone({ wave: 'sine', from: 180, to: 520, t: t + 0.12, len: 0.14, vol: 0.3, out }); };
export const thud = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 190, to: 60, t, len: 0.1, vol: 0.35, out }); hiss(noise, t, 0.08, 0.14, out, ['lowpass', 900]); };
export const trip = ({ t, out, tone }: Kit) => { [420, 330, 250].forEach((f, i) => tone({ wave: 'triangle', from: f, to: f * 0.6, t: t + i * 0.07, len: 0.06, vol: 0.32, out })); };
export const finish = (first: boolean) => ({ t, out, n, tone, duck }: Kit) => { (first ? [3, 4, 5, 6, 8] : [4, 6]).forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.08, len: 0.16, vol: 0.2, out })); if (first) duck(); };
export const rescue = ({ t, out, n, tone }: Kit) => { [6, 4, 6].forEach((k, i) => tone({ wave: 'sine', from: n(k), t: t + i * 0.06, len: 0.08, vol: 0.2, out })); };
export const tick = ({ t, out, n, tone }: Kit) => { tone({ wave: 'p50', from: n(3), t, len: 0.1, vol: 0.2, out }); };
export const go = ({ t, out, n, tone }: Kit) => { for (const k of [3, 5, 7]) tone({ wave: 'p25', from: n(k), t, len: 0.5, vol: 0.14, out, hold: true }); };
/** Spades, splashes and the like while the hill is redrawn. */
export const drew = (brush: string) => ({ t, out, n, tone, hiss, noise }: Kit) => {
  if (brush === 'mud') hiss(noise, t, 0.35, 0.3, out, ['lowpass', 700, 200]);
  else if (brush === 'ice') [8, 10, 9].forEach((k, i) => tone({ wave: 'sine', from: n(k) * 2, t: t + i * 0.05, len: 0.2, vol: 0.12, out }));
  else if (brush === 'gale') hiss(noise, t, 0.6, 0.25, out, ['bandpass', 400, 1800]);
  else [0, 0.11, 0.22].forEach(d => { tone({ wave: 'triangle', from: 260, to: 120, t: t + d, len: 0.06, vol: 0.3, out }); hiss(noise, t + d, 0.05, 0.12, out, ['highpass', 1500]); });
};
export const refused = ({ t, out, n, tone }: Kit) => { [2, 1].forEach((k, i) => tone({ wave: 'p50', from: n(k), t: t + i * 0.12, len: 0.12, vol: 0.18, out })); };
