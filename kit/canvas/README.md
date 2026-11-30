# kit/canvas

Small parts for a 2D canvas. Use any without the rest. Everything but `stage.ts` runs in node.

```ts
const s = new Stage(board, 'The loft'), shake = new Shake(), bits = new Particles({ max: 160 }), floats = new Floats();
function frame(now: number, dt: number) {
  if (!s.begin()) return;
  const v = fitWorld(s, { x: 0, y: 0, w: 18, h: 10 }, { room: 0.5 });
  s.still('room', v, paintRoom);              // painted once
  v.apply(s.g, shake.step(dt, v.k));          // world units, shaken
  labelAt(s.g, 'Ann', 3, 4, 0.4, { font: BODY });
  bits.step(dt); bits.draw(s.g, v.at); floats.draw(s.g, v.at, now);
}
```

- `stage.ts`: `new Stage(into, label, { opaque?, cls? }?)` has `cv, g, w, h, dpr, begin(): boolean, pixels(), still(key, view, paint, name?)`. Put it in a box, not straight in a grid.
- `view.ts`: `fitWorld(size, box, { room?, px?, turn?, most? }?): View`. `View` has `k, x, y, turned, apply(g, offset?), at(x, y, z?), world(point)`. `at` and `world` can be passed about on their own.
  `Camera` has `x, y, k, follow(to, dt, { rate?, zoom?, jump? }?), view(size), cut()`. `ahead(body, secs, most?)` looks ahead, `within(at, size, k, box)` keeps to the world. Games with their own projection can use just `follow`.
- `motion.ts`: `still(): boolean` (live, so ask each time).
- `smooth.ts`: `ease, glide, glideAngle, mix, mixAngle, mixPoint(a, b, f, jump?)`, and `Owed`: `tick()` in the tick, `frame(dt)` for seconds to carry on by. Correction smoothing is in kit/net.
- `fx.ts`
  - `Shake(fade?)`: `hit(n), step(dt, size?): { x, y, z }, stop()`. Call `step` once a frame.
  - `Particles({ max?, calm?, floor?, fall? }?)`: `add(bit), burst(at, n, colors, { speed?, up?, r?, life?, gravity?, drag?, grow?, more? }?), step(dt), draw(g, project), clear(), bits`. `Particles.look(bit)` is its size and clearness. Check `still()` yourself before adding steady trails.
  - `Floats({ max?, secs?, rise?, size?, stack? }?)`: `add(text, x, y, { z?, color?, size?, secs? }?), draw(g, project, now, ink?), clear()`.
  - `Flash`: `say(text, sub?, color?, secs?), on(), pop(), draw(g, x, y, px, now, ink?), stop()`, and `text, sub, color` to put it on the page instead.
  - `Project` is `(x, y, z) => { x, y, k } | null` in pixels: `view.at`, or a game's own eye. Words rise and `burst` throws up along `z`.
- `text.ts`: `label(g, s, x, y, px, ink?)` in pixels, `labelAt(g, s, x, y, size, ink & { min? })` in world units, `nameTags(g, tags, ink?)` nearest first, `clip(g, s, px, most, ink?)`, `widthOf`. `Ink` is `{ color, edge, thick, font, weight, align, base }`. Letters sit on their middle: pass `base: 'alphabetic'` where a game's didn't.

## Pitfalls

- `still` is a function: a bare `still` is always true. `shake.hit` and `particles.burst` ask it themselves. Steady trails must ask.
- `gravity` and `drag` belong to each bit or burst, and `burst` throws at 0.3 to 1 of its `speed`.
- A game with its own eye gives `Floats` a `Project` that returns null behind the camera. A room whose y runs up has `at = (x, y, z) => ({ y: top + (H - y - z) * k, ... })`.
- `label` draws at any size, so skip what is too small to read.
- `stage.dpr` may change from frame to frame.
