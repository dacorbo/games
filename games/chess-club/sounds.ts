import type { Kit } from '../../shared/client/audio.ts';

// Felt-bottomed plastic on a school desk.
const knock = ({ out, tone, hiss, noise }: Kit, t: number, pitch: number, vol: number) => {
  tone({ wave: 'triangle', from: pitch, to: pitch * 0.4, t, len: 0.07, vol, out });
  hiss(noise, t, 0.03, vol * 0.55, out, ['bandpass', pitch * 5]);
};
export const move = (k: Kit) => knock(k, k.t, 330, 0.4);
export const castle = (k: Kit) => { knock(k, k.t, 330, 0.4); knock(k, k.t + 0.11, 280, 0.4); };
export const capture = (k: Kit) => { knock(k, k.t, 520, 0.36); knock(k, k.t + 0.06, 210, 0.5); };
/** Another board's move, heard from across the desk. */
export const far = (k: Kit) => knock(k, k.t, 400, 0.11);
export const drop = (k: Kit) => {
  k.tone({ wave: 'sine', from: 900, to: 240, t: k.t, len: 0.09, vol: 0.22, out: k.out });
  knock(k, k.t + 0.08, 180, 0.55);
};
export const check = ({ t, out, n, tone }: Kit) => { [4, 6].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + 0.06 + i * 0.09, len: 0.16, vol: 0.2, out })); };
/** Slides across the desk, then lands. */
export const arrive = (k: Kit) => {
  k.hiss(k.noise, k.t, 0.4, 0.12, k.out, ['bandpass', 600, 1900]);
  [2, 4, 6].forEach((i, j) => k.tone({ wave: 'sine', from: k.n(i), t: k.t + 0.38 + j * 0.06, len: 0.2, vol: 0.24, out: k.out }));
  knock(k, k.t + 0.4, 260, 0.35);
};
export const low = ({ t, out, tone }: Kit) => { for (const d of [0, 0.12]) tone({ wave: 'p25', from: 1480, t: t + d, len: 0.06, vol: 0.17, out }); };
export const tick = ({ t, out, tone }: Kit) => { tone({ wave: 'sine', from: 1200, to: 900, t, len: 0.04, vol: 0.2, out }); };
/** A desk bell. */
export const call = ({ t, out, tone }: Kit) => { for (const [f, v] of [[1760, 0.2], [2637, 0.1], [4420, 0.05]]) for (const d of [0, 0.13]) tone({ wave: 'sine', from: f, t: t + d, len: 0.35, vol: v, out }); };
export const refuse = ({ t, out, tone }: Kit) => { tone({ wave: 'triangle', from: 150, to: 110, t, len: 0.14, vol: 0.35, out }); };
export const ready = (k: Kit) => { knock(k, k.t, 600, 0.2); knock(k, k.t + 0.07, 800, 0.2); };
export const win = ({ t, out, n, tone, duck }: Kit) => { [2, 4, 5, 7, 9].forEach((k, i) => tone({ wave: 'p25', from: n(k), t: t + i * 0.1, len: i === 4 ? 0.7 : 0.16, vol: 0.22, out, vibrato: i === 4 })); duck(); };
export const lose = ({ t, out, n, tone, duck }: Kit) => { [5, 4, 2, 0].forEach((k, i) => tone({ wave: 'triangle', from: n(k), t: t + i * 0.17, len: i === 3 ? 0.6 : 0.2, vol: 0.3, out })); duck(); };
