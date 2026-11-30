import type { Gadget } from './rules.ts';

const svg = (body: string) => `<svg viewBox="0 0 120 64" aria-hidden="true"><g stroke="#33202a" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
/** The navigator's controls, as they look screwed to the dashboard. */
export const GEAR: Record<Gadget, string> = {
  horn: svg('<path fill="#e0b34a" d="M50 26 88 10q10 22 0 44L50 38z"/><path fill="#f7dd8a" stroke="none" d="m54 28 30-12q1 4 1 6z"/><ellipse cx="90" cy="32" rx="7" ry="23" fill="#b9842c"/><rect x="42" y="25" width="11" height="14" rx="3" fill="#c9b48a"/><circle cx="26" cy="32" r="18" fill="#2f2730"/><path fill="none" stroke="#7a6676" d="M17 24a12 12 0 0 1 8-5"/>'),
  wipers: svg('<circle cx="60" cy="33" r="28" fill="#c9b48a"/><circle cx="60" cy="33" r="19" fill="#3fa7e0"/><path fill="none" stroke="#fff3dc" stroke-width="5" d="M60 33 47 17"/><path fill="none" d="M18 54q10-20 22-28m62 28Q92 34 80 26"/><path fill="none" stroke="#a9dbe8" d="M26 14v9m70-9v9M14 34v8m92-8v8"/>'),
  nitro: svg('<rect x="32" y="18" width="62" height="40" rx="15" fill="#2a1d28"/><clipPath id="bd-n"><rect x="32" y="18" width="62" height="40" rx="15"/></clipPath><rect class="liquid" x="32" y="18" width="62" height="40" fill="#8ed04b" stroke="none" clip-path="url(#bd-n)"/><rect x="32" y="18" width="62" height="40" rx="15" fill="none"/><rect x="20" y="31" width="13" height="14" rx="3" fill="#c9b48a"/><circle cx="15" cy="38" r="9" fill="#e2402b"/><path fill="#ffd34d" d="m68 24-14 17h10l-5 13 16-18H64z"/><path class="two" visibility="hidden" fill="#ffd34d" d="m84 24-14 17h10l-5 13 16-18H80z"/>'),
  anchor: svg('<path fill="none" stroke-width="6" stroke="#c9a36a" d="M60 4q-18 2-30 10T6 12"/><g fill="none" stroke-width="12"><path d="M60 20v36M44 28h32M34 40q2 17 26 17t26-17"/></g><g fill="none" stroke="#d8d2c8" stroke-width="6"><path d="M60 20v36M44 28h32M34 40q2 17 26 17t26-17"/></g><circle cx="60" cy="12" r="7" fill="#d8d2c8"/>'),
};
