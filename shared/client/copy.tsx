import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';

/** A button that copies a link, and says so for a moment. `blur` gives the keys back to the game. */
export function Copy({ id, title, link, blur, children }: { id: string; title?: string; link: () => string; blur?: boolean; children: ComponentChildren }) {
  const [copied, say] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(say, 1200, false);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async (b: HTMLElement) => {
    if (blur) b.blur();
    if (copied) return;
    try { await navigator.clipboard.writeText(link()); } catch { prompt('Copy this link', link()); return; } // clipboard needs https off localhost
    say(true);
  };
  return <button id={id} title={title} onClick={e => void copy(e.currentTarget)}>{copied ? 'Copied' : children}</button>;
}
