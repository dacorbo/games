// How to play, below a game's settings: words, and moving pictures drawn with the game's own artwork.
import { fit, pen } from './draw.ts';

/** Draws one moment of a picture. `t` counts up to the picture's `loop` in seconds, then starts again. */
export type Picture = {
  /** The part of the game's world to show: its left and top edge, and how wide it is. Pictures are 16 by 9. */
  view: [x: number, y: number, w: number];
  loop: number;
  /** The moment shown to people who have asked for less motion. */
  still: number;
  draw: (k: Kit, t: number) => void;
};
/** In `text`, [Space] is drawn as a key and **this** is bold. */
export type Step = { title: string; text: string; picture: Picture };
export type Tutorial = {
  goal: string;
  controls: [what: string, how: string][];
  chapters: { title: string; steps: Step[] }[];
  /** Short advice that needs no picture. */
  tips: string[];
};

// ---- for drawing pictures ----
const INK = '#1d1712', FONT = '"Bricolage Grotesque"';
type Say = { size?: number; color?: string; edge?: string | null; align?: CanvasTextAlign };
export type Kit = ReturnType<typeof kit>;
/** Everything written or pointed at is sized by the picture (`u` is a hundredth of its width), not by the game's units. */
function kit(g: CanvasRenderingContext2D, [x0, y0, w]: Picture['view']) {
  const p = pen(g), u = w / 100, scale = () => g.getTransform().a;
  /** Canvas spaces letters badly at tiny sizes, so they are set in real pixels. */
  const real = (x: number, y: number, size: number, draw: (px: number) => void) => {
    const k = scale();
    g.save(); g.translate(x, y); g.scale(1 / k, 1 / k);
    g.font = `700 ${size * u * k}px ${FONT}`; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.setLineDash([]);
    draw(size * u * k); g.restore();
  };
  const say = (s: string, x: number, y: number, o: Say = {}) => real(x, y, o.size ?? 4, px => {
    g.textAlign = o.align ?? 'center';
    if (o.edge !== null) { g.lineWidth = px * 0.3; g.strokeStyle = o.edge ?? INK; g.strokeText(s, 0, 0); }
    g.fillStyle = o.color ?? '#fff'; g.fillText(s, 0, 0);
  });
  /** A label on a solid background. */
  const tag = (s: string, x: number, y: number, o: { size?: number; color?: string; ink?: string } = {}) => real(x, y, o.size ?? 3.8, px => {
    const tw = g.measureText(s).width + px * 1.1, h = px * 1.6;
    g.beginPath(); g.roundRect(-tw / 2, -h / 2, tw, h, px * 0.4); g.fillStyle = o.color ?? '#fff6e0'; g.fill();
    g.lineWidth = px * 0.12; g.strokeStyle = INK; g.stroke();
    g.textAlign = 'center'; g.fillStyle = o.ink ?? INK; g.fillText(s, 0, px * 0.04);
  });
  /** Speech from someone below. */
  const bubble = (s: string, x: number, y: number, size = 3.6) => real(x, y, size, px => {
    const lines = s.split('\n'), tw = Math.max(...lines.map(l => g.measureText(l).width)) + px * 1.4, h = lines.length * px * 1.2 + px * 0.7;
    g.beginPath(); g.moveTo(-px * 0.5, -px * 0.8); g.lineTo(0, 0); g.lineTo(px * 0.5, -px * 0.8);
    g.fillStyle = '#fff6e0'; g.strokeStyle = INK; g.lineWidth = px * 0.24; g.stroke(); g.fill();
    g.beginPath(); g.roundRect(-tw / 2, -h - px * 0.6, tw, h, px * 0.5); g.stroke(); g.fill();
    g.fillStyle = INK; g.textAlign = 'center'; lines.forEach((l, i) => g.fillText(l, 0, -h - px * 0.6 + px * (0.98 + i * 1.2)));
  });
  /** A keyboard key, pressed in or not. */
  const key = (s: string, x: number, y: number, down = false) => real(x, y, 4, px => {
    const tw = Math.max(px * 1.9, g.measureText(s).width + px * 1.1), h = px * 1.8, dip = down ? px * 0.22 : 0;
    g.beginPath(); g.roundRect(-tw / 2, -h / 2 + px * 0.28, tw, h, px * 0.4); g.fillStyle = INK; g.fill();
    g.beginPath(); g.roundRect(-tw / 2, -h / 2 + dip, tw, h, px * 0.4); g.fillStyle = down ? '#f7c531' : '#fff6e0'; g.fill();
    g.lineWidth = px * 0.14; g.strokeStyle = INK; g.stroke();
    g.textAlign = 'center'; g.fillStyle = INK; g.fillText(s, 0, dip + px * 0.04);
  });
  /** A mouse pointer, ringed while its button is down. */
  const mouse = (x: number, y: number, down = false) => {
    if (down) p.ring(x, y, u * 3.4, '#fff', u * 0.8);
    g.save(); g.translate(x, y); g.scale(u, u); g.lineJoin = 'round';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 6.4); g.lineTo(1.7, 5); g.lineTo(2.9, 7.4); g.lineTo(4.1, 6.8); g.lineTo(3, 4.5); g.lineTo(5, 4.3); g.closePath();
    g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke(); g.fillStyle = '#fff'; g.fill(); g.restore();
  };
  const arrow = (x1: number, y1: number, x2: number, y2: number, color = '#fff') => {
    const a = Math.atan2(y2 - y1, x2 - x1), h = u * 2.6;
    g.save(); g.lineCap = g.lineJoin = 'round';
    for (const [c, lw] of [[INK, u * 2], [color, u]] as const) {
      p.line(x1, y1, x2, y2, c, lw); g.beginPath();
      g.moveTo(x2 - Math.cos(a - 0.6) * h, y2 - Math.sin(a - 0.6) * h); g.lineTo(x2, y2); g.lineTo(x2 - Math.cos(a + 0.6) * h, y2 - Math.sin(a + 0.6) * h); g.stroke();
    }
    g.restore();
  };
  /** A tick or a cross. */
  const mark = (yes: boolean, x: number, y: number, size = 5) => {
    const r = (size / 2) * u;
    p.disc(x, y, r * 1.12, INK); p.disc(x, y, r, yes ? '#4ea651' : '#e2402b');
    g.save(); g.strokeStyle = '#fff'; g.lineWidth = r * 0.3; g.lineCap = g.lineJoin = 'round'; g.beginPath();
    if (yes) { g.moveTo(x - r * 0.45, y); g.lineTo(x - r * 0.1, y + r * 0.38); g.lineTo(x + r * 0.5, y - r * 0.35); }
    else for (const s of [-1, 1]) { g.moveTo(x - r * 0.4, y - s * r * 0.4); g.lineTo(x + r * 0.4, y + s * r * 0.4); }
    g.stroke(); g.restore();
  };
  return { ...p, g, u, x: x0, y: y0, w, h: (w * 9) / 16, real, say, tag, bubble, key, mouse, arrow, mark };
}

/** How far `t` is from `from` to `to`, 0 to 1. */
export const ramp = (t: number, from: number, to: number) => Math.max(0, Math.min(1, (t - from) / (to - from)));
/** Where something is that passes each spot at each time. */
export function along(t: number, ...stops: [t: number, x: number, y: number][]) {
  const i = stops.findIndex(s => s[0] > t), [a, b] = i < 0 ? [stops.at(-1)!, stops.at(-1)!] : i ? [stops[i - 1], stops[i]] : [stops[0], stops[0]];
  const f = a === b ? 0 : (t - a[0]) / (b[0] - a[0]), dx = b[1] - a[1], dy = b[2] - a[2];
  return { x: a[1] + dx * f, y: a[2] + dy * f, dx, dy, angle: Math.atan2(dy, dx), moving: dx !== 0 || dy !== 0 };
}
/** Plays back a run of the real rules. `run` sets it up and returns what plays one tick and says how things are; it must return copies. */
export function film<T>(seconds: number, run: () => (t: number) => T): (t: number) => T {
  let frames: T[] | null = null;
  return t => {
    if (!frames) { const step = run(); frames = Array.from({ length: Math.ceil(seconds * 60) + 1 }, (_, i) => step(i / 60)); }
    return frames[Math.max(0, Math.min(frames.length - 1, Math.round(t * 60)))];
  };
}

// ---- the page ----
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };
const rich = (s: string) => s.split(/(\[[^\]]+\]|\*\*[^*]+\*\*)/).filter(Boolean).map(x =>
  x[0] === '[' ? el('kbd', '', x.slice(1, -1)) : x.startsWith('**') ? el('b', '', x.slice(2, -2)) : x);
const showing = new Map<Element, { g: CanvasRenderingContext2D; picture: Picture; kit: Kit }>(), all = new Map<Element, Picture>();
const watch = new IntersectionObserver(list => {
  for (const { target, isIntersecting } of list) {
    const picture = all.get(target);
    if (!picture || !isIntersecting) { showing.delete(target); continue; }
    const g = (target as HTMLCanvasElement).getContext('2d')!;
    showing.set(target, { g, picture, kit: kit(g, picture.view) });
  }
});
export function showTutorial(box: HTMLElement, name: string, { goal, controls, chapters, tips }: Tutorial) {
  watch.disconnect(); showing.clear(); all.clear();
  const step = (s: Step) => {
    const cv = document.createElement('canvas');
    cv.ariaHidden = 'true'; // the words beside it say the same
    all.set(cv, s.picture); watch.observe(cv);
    return el('li', '', cv, el('h4', '', s.title), el('p', '', ...rich(s.text)));
  };
  const keys = el('dl', 'keys', ...controls.map(([what, how]) => el('div', '', el('dt', '', what), el('dd', '', ...rich(how)))));
  box.replaceChildren(
    el('header', '', el('h2', '', `How to play ${name}`), el('p', 'goal', ...rich(goal)), keys),
    ...chapters.filter(c => c.steps.length).map(c => el('section', '', el('h3', '', c.title), el('ol', '', ...c.steps.map(step)))),
    el('section', '', el('h3', '', 'Good to know'), el('ul', 'tips', ...tips.map(t => el('li', '', ...rich(t))))));
}
/** Draws the pictures that are on screen. Call once a frame. */
export function drawTutorial(now: number) {
  for (const [cv, { g, picture, kit }] of showing) {
    if (!cv.isConnected) { showing.delete(cv); continue; }
    const { w } = fit(g), [x, y, wide] = picture.view, k = w / wide;
    g.setTransform(k, 0, 0, k, -x * k, -y * k);
    g.save();
    // A picture that can't be drawn must not stop the game's own drawing.
    try { picture.draw(kit, reduced ? picture.still : now % picture.loop); } catch (e) { showing.delete(cv); all.delete(cv); console.error(e); }
    g.restore();
  }
}
