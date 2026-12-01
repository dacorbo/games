import type { Kit } from '../../shared/client/audio.ts';

export const swing = (sword: boolean) => ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, sword ? 0.16 : 0.09, sword ? 0.16 : 0.1, out, ['bandpass', sword ? 2400 : 1200, 3]); };
export const hit = (big: boolean) => ({ t, out, tone, hiss, noise }: Kit) => {
  tone({ wave: 'triangle', from: big ? 260 : 200, to: 70, t, len: 0.1, vol: 0.32, out });
  hiss(noise, t, 0.06, 0.18, out, ['lowpass', 1600]);
};
export const ouch = ({ t, out, tone }: Kit) => { tone({ wave: 'p25', from: 180, to: 70, t, len: 0.14, vol: 0.2, out }); };
export const shot = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'sine', from: 900, to: 380, t, len: 0.08, vol: 0.12, out }); hiss(noise, t, 0.04, 0.08, out, ['highpass', 2500]); };
export const splat = ({ t, out, hiss, noise }: Kit) => { hiss(noise, t, 0.1, 0.12, out, ['lowpass', 900]); };
export const fell = ({ t, out, tone, hiss, noise }: Kit) => { tone({ wave: 'triangle', from: 320, to: 60, t, len: 0.35, vol: 0.28, out }); hiss(noise, t + 0.25, 0.12, 0.16, out, ['lowpass', 500]); };
export const slam = (big: boolean) => ({ t, out, tone, hiss, noise }: Kit) => {
  tone({ wave: 'sine', from: big ? 110 : 160, to: 40, t, len: big ? 0.35 : 0.18, vol: big ? 0.5 : 0.3, out });
  hiss(noise, t, big ? 0.3 : 0.12, big ? 0.3 : 0.16, out, ['lowpass', big ? 700 : 1200]);
};
export const pick = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 520, to: 880, t, len: 0.1, vol: 0.24, out }); tone({ wave: 'triangle', from: 780, to: 1240, t: t + 0.08, len: 0.1, vol: 0.2, out }); };
export const level = ({ t, out, n, tone }: Kit) => { for (let i = 0; i < 4; i++) tone({ wave: 'p25', from: n(i * 4), t: t + i * 0.08, len: 0.14, vol: 0.16, out }); };
export const down = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 300, to: 60, t, len: 0.6, vol: 0.2, out }); };
export const back = ({ t, out, n, tone }: Kit) => { for (let i = 0; i < 3; i++) tone({ wave: 'triangle', from: n(i * 5), t: t + i * 0.06, len: 0.1, vol: 0.18, out }); };
export const open = ({ t, out, tone, hiss, noise }: Kit) => { hiss(noise, t, 0.5, 0.12, out, ['bandpass', 600, 2]); for (let i = 0; i < 3; i++) tone({ wave: 'p25', from: 520 + i * 140, t: t + 0.3 + i * 0.1, len: 0.14, vol: 0.18, out }); };
export const call = ({ t, out, tone }: Kit) => { for (let i = 0; i < 3; i++) tone({ wave: 'sawtooth', from: 440, to: 330, t: t + i * 0.28, len: 0.24, vol: 0.12, out }); };
export const tick = ({ t, out, tone }: Kit) => { tone({ wave: 'p50', from: 880, t, len: 0.05, vol: 0.07, out }); };
