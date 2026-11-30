// Parts of a page, made with Preact. Each takes a class to pass a game's own look through, and reads its colors from CSS variables.
import { h, type ComponentChild, type ComponentChildren, type VNode } from 'preact';
import { COLORS } from '../../shared/protocol.ts';
import { unfocus } from './dom.ts';

export { h, Fragment, type ComponentChild, type ComponentChildren } from 'preact';
const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ') || undefined;

/** A player's color, by its number. */
export const Dot = ({ color, cls }: { color: number; cls?: string }) => h('i', { class: cx('kit-dot', cls), style: { background: COLORS[color] }, 'aria-hidden': 'true' });
export const Name = ({ color, children }: { color: number; children?: ComponentChildren }) => h('span', { class: 'kit-name' }, h(Dot, { color }), h('span', null, children));
/** A picture from our own art. Never give it anything a player wrote. */
export const Icon = ({ svg, cls, label }: { svg: string; cls?: string; label?: string }) =>
  h('span', { class: cx('kit-icon', cls), ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' }), dangerouslySetInnerHTML: { __html: svg } });
/** `label` is for one that only has a picture. `pressed` makes it a switch. `focus` names it, so a redraw gives the focus back to it. `over` runs when a mouse moves onto it. */
export const Button = ({ act, over, cls, label, title, pressed, disabled, focus, color, children }: { act: () => void; over?: () => void; cls?: string; label?: string; title?: string; pressed?: boolean; disabled?: boolean; focus?: string; color?: number; children?: ComponentChildren }) =>
  h('button', {
    type: 'button', class: cls || undefined, 'aria-label': label, title, 'aria-pressed': pressed === undefined ? undefined : pressed ? 'true' : 'false', disabled, 'data-focus': focus,
    style: color === undefined ? undefined : { '--c': COLORS[color] }, onClick: (e: MouseEvent) => { unfocus(e); act(); },
    // Browsers also say so when it is the button that moved.
    onPointerEnter: over && ((e: PointerEvent) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) over(); }),
  }, children);

/** A panel over the middle of the stage. */
export const Card = ({ cls, title, children }: { cls?: string; title?: ComponentChildren; children?: ComponentChildren }) =>
  h('section', { class: cx('kit-card', cls) }, title === undefined ? null : h('h2', null, title), children);
/** What is about to be played: a small line, its name, and a word about it. */
export const Intro = ({ cls, over, name, tip, children }: { cls?: string; over?: ComponentChildren; name: ComponentChildren; tip?: ComponentChildren; children?: ComponentChildren }) =>
  h('div', { class: cx('kit-intro', cls) }, over ? h('small', null, over) : null, h('b', null, name), tip ? h('p', null, tip) : null, children);

export type Column<R> = {
  head?: string;
  cls?: string | ((row: R, i: number) => string);
  /** The cell that names the row. */
  name?: boolean;
  cell: (row: R, i: number) => ComponentChildren;
};
/** Standings. `me` marks a row as yours, and `color` puts a dot before its name. */
export function Scores<R>({ rows, columns, id, me, color, cls, caption }: { rows: readonly R[]; columns: readonly Column<R>[]; id: (row: R) => string | number; me?: (row: R) => boolean; color?: (row: R) => number; cls?: string; caption?: string }): VNode<any> {
  const td = (c: Column<R>, r: R, i: number) => {
    const k = cx(typeof c.cls === 'function' ? c.cls(r, i) : c.cls), kids = c.cell(r, i);
    return c.name ? h('th', { scope: 'row', class: k }, color ? h(Dot, { color: color(r) }) : null, kids) : h('td', { class: k }, kids);
  };
  return h('table', { class: cx('kit-scores', cls) },
    caption ? h('caption', null, caption) : null,
    columns.some(c => c.head) ? h('thead', null, h('tr', null, columns.map(c => h('th', { scope: 'col', class: cx(c.name && 'kit-left', typeof c.cls === 'string' && c.cls) }, c.head)))) : null,
    h('tbody', null, rows.map((r, i) => h('tr', { key: id(r), class: me?.(r) ? 'me' : undefined }, columns.map(c => td(c, r, i))))));
}
/** A bar, `value` from 0 to 1. `text` is written beside it and read out. */
export function Meter({ value, label, text, cls, color, low }: { value: number; label: string; text?: string; cls?: string; color?: string; low?: boolean }) {
  const n = Math.round(Math.min(1, Math.max(0, value || 0)) * 100);
  return h('div', { class: cx('kit-meter', low && 'low', cls), role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': n, 'aria-valuetext': text, style: { '--c': color } },
    h('span', null, text ?? label), h('i', null, h('b', { style: { width: `${n}%` } })));
}
/** The last few seconds, as big numbers, then a word for a moment after if it is given one. Nothing before that. */
export function Countdown({ left, from = 3, go = '', cls }: { left: number; from?: number; go?: string; cls?: string }): VNode<any> | null {
  const s = Math.ceil(left), show: ComponentChild = s > from ? '' : s > 0 ? String(s) : go;
  return show ? h('div', { class: cx('kit-count', cls), 'aria-hidden': 'true', key: show }, h('b', { key: show }, show)) : null;
}
