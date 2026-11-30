// Building and touching the page by hand, for what changes too often to render.
import { COLORS } from '../../shared/protocol.ts';

type Kid = Node | string;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
/** Writes only when the words differ, so selections, screen readers and layout are left alone. */
export function text(e: Element, s: string) { if (e.textContent !== s) e.textContent = s; }
export function show(e: HTMLElement, on: boolean) { if (e.hidden === on) e.hidden = !on; }
/** Whether what an element shows has changed since this was last asked about it. */
export const changed = (e: HTMLElement, key: string) => e.dataset.key !== key && ((e.dataset.key = key), true);
/** Runs each named piece of drawing only when what it draws from has changed, so buttons keep their focus and clicks. */
export function keyed() {
  const keys = new Map<string, string>();
  return (name: string, from: unknown, draw: () => void) => { const k = same(from); if (keys.get(name) !== k) { keys.set(name, k); draw(); } };
}
/** Data as words, to tell whether it changed. Functions and elements don't count. */
export const same = (data: unknown) => JSON.stringify(data, (_, v) => (v instanceof Map || v instanceof Set ? [...v] : typeof v === 'function' || (typeof Node === 'function' && v instanceof Node) ? undefined : v)) ?? '';
/** A button gives the keys back to the game once pressed. `keep` is for games that are all menus, where one pressed with a key or a controller keeps them. */
export const unfocus = (e: MouseEvent, keep = false) => { if (e.detail || !keep) (e.currentTarget as HTMLElement | null)?.blur(); };
export function button(cls: string, act: () => void, ...kids: Kid[]) {
  const b = el('button', cls, ...kids);
  b.type = 'button';
  b.onclick = e => { unfocus(e); act(); };
  return b;
}
export const press = (b: HTMLElement, on: boolean) => { const s = String(on); if (b.getAttribute('aria-pressed') !== s) b.setAttribute('aria-pressed', s); };
/** A picture from our own art. Never give it anything a player wrote. */
export function drawn(cls: string, svg: string, label = '') {
  const e = el('span', cls);
  e.innerHTML = svg;
  if (label) { e.setAttribute('role', 'img'); e.ariaLabel = label; } else e.ariaHidden = 'true';
  return e;
}
export function dot(color: number, cls = 'kit-dot') { const i = el('i', cls); i.style.background = COLORS[color] ?? ''; return i; }
/** Starts an element's animation over. */
export function replay(e: HTMLElement, cls: string) { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }
