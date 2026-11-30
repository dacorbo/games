// Pieces of page that seats, strips and panels share.
import { unfocus } from '../../kit/ui/dom.ts';
import { h, type ComponentChildren } from '../../kit/ui/parts.ts';

/** A picture from our own art. */
export const Pic = ({ svg, cls }: { svg: string; cls?: string }) => h('i', { class: cls, dangerouslySetInnerHTML: { __html: svg } });
/** A button with whatever attributes the kit's doesn't take. One with nothing to do for now is hidden rather than gone, as the layout counts them. */
export const Btn = ({ act, children, ...more }: { act: () => void; children?: ComponentChildren } & Record<string, unknown>) =>
  h('button', { type: 'button', ...more, onClick: (e: MouseEvent) => { unfocus(e, true); act(); } }, children);
