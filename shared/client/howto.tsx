// The page that teaches a game (tutorial.ts).
import { render } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Settings } from '../protocol.ts';
import { fit } from './draw.ts';
import type { ClientGame } from './game.ts';
import { showLoading, type Part } from './load.ts';
import { kit, type Kit, type Picture, type Step, type Tutorial } from './tutorial.ts';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const showing = new Map<Element, { g: CanvasRenderingContext2D; picture: Picture; kit: Kit }>(), all = new Map<Element, Picture>();
const watch = new IntersectionObserver(list => {
  for (const { target, isIntersecting } of list) {
    const picture = all.get(target);
    if (!picture || !isIntersecting) { showing.delete(target); continue; }
    const g = (target as HTMLCanvasElement).getContext('2d')!;
    showing.set(target, { g, picture, kit: kit(g, picture.view) });
  }
});
/** Draws the pictures that are on screen. Call once a frame. */
export function drawPictures(now: number) {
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

const Rich = ({ text }: { text: string }) => <>{text.split(/(\[[^\]]+\]|\*\*[^*]+\*\*)/).filter(Boolean).map(x =>
  x[0] === '[' ? <kbd>{x.slice(1, -1)}</kbd> : x.startsWith('**') ? <b>{x.slice(2, -2)}</b> : x)}</>;
/** Hidden from screen readers, since the words beside it say the same. */
function Moving({ picture }: { picture: Picture }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const cv = ref.current!;
    all.set(cv, picture); watch.observe(cv);
    return () => { watch.unobserve(cv); all.delete(cv); showing.delete(cv); };
  }, []);
  return <canvas aria-hidden="true" ref={ref} />;
}
// A canvas is only ever used for one picture, which may leave it in any state.
const Lesson = ({ step }: { step: Step }) => <li><Moving key={step.picture} picture={step.picture} /><h4>{step.title}</h4><p><Rich text={step.text} /></p></li>;
const Page = ({ name, t: { goal, controls, chapters, tips } }: { name: string; t: Tutorial }) => <>
  <header>
    <h2>{`How to play ${name}`}</h2><p class="goal"><Rich text={goal} /></p>
    <dl class="keys">{controls.map(([what, how]) => <div><dt>{what}</dt><dd><Rich text={how} /></dd></div>)}</dl>
  </header>
  {chapters.filter(c => c.steps.length).map(c => <section><h3>{c.title}</h3><ol>{c.steps.map(step => <Lesson step={step} />)}</ol></section>)}
  <section><h3>Good to know</h3><ul class="tips">{tips.map(t => <li><Rich text={t} /></li>)}</ul></section>
</>;

/** Fills `box` with how to play, once the game has loaded. Gives back what calls that off. */
export function teach(box: HTMLElement, name: string, game: Part<ClientGame>, settings: () => Settings) {
  let on = true;
  const show = (g: ClientGame) => { box.querySelector(':scope > .loading')?.remove(); render(<Page name={name} t={g.tutorial(settings())} />, box); };
  if (game.now) show(game.now);
  else showLoading(box, name, game, () => on, show);
  return () => { on = false; };
}
export const clear = (box: HTMLElement) => render(null, box);
