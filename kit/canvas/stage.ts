import { fit } from '../../shared/client/draw.ts';
import type { View } from './view.ts';

/** A canvas that keeps to its size on screen. `label` says what it shows, for anyone who can't see it. */
export class Stage {
  readonly cv: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  /** In the canvas's own pixels, of which there are `dpr` to one on the page. */
  w = 0; h = 0; dpr = 1;
  private layers = new Map<string, { cv: HTMLCanvasElement; g: CanvasRenderingContext2D; key: string }>();
  /** `into` gets the canvas. Give it a box rather than a grid: WebKit sizes a canvas placed straight in a grid wrongly. */
  constructor(into: HTMLElement, label: string, o: { opaque?: boolean; cls?: string } = {}) {
    this.cv = document.createElement('canvas');
    this.cv.setAttribute('role', 'img'); this.cv.ariaLabel = label;
    if (o.cls) this.cv.className = o.cls;
    this.g = this.cv.getContext('2d', { alpha: !o.opaque })!;
    into.append(this.cv);
  }
  /** Call first in every frame. Fits and clears it, and says whether there is anything to draw on. */
  begin() {
    const { w, h } = fit(this.g);
    this.w = w; this.h = h; this.dpr = w / this.cv.clientWidth || devicePixelRatio || 1;
    return w > 0 && h > 0;
  }
  /** Draws in plain pixels from now on. */
  pixels() { this.g.setTransform(1, 0, 0, 1, 0, 0); }
  /**
   * Draws something that seldom changes, painting it only when `key`, the view or the size does. Give it a view that keeps
   * still: the shake belongs on what moves. `name` tells one such layer from another.
   */
  still(key: string, view: View, paint: (g: CanvasRenderingContext2D) => void, name = '') {
    const { w, h } = this, full = `${key},${w},${h},${view.k},${view.x},${view.y},${view.turned}`;
    let l = this.layers.get(name);
    if (!l) { const cv = document.createElement('canvas'); l = { cv, g: cv.getContext('2d')!, key: '' }; this.layers.set(name, l); }
    if (l.key !== full) {
      l.key = full;
      l.cv.width = w; l.cv.height = h; // also clears it
      view.apply(l.g); paint(l.g);
    }
    this.g.save(); this.pixels(); this.g.drawImage(l.cv, 0, 0); this.g.restore();
  }
}
