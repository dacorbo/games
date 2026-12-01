# kit/input

Keyboard, controller, touch and mouse as one typed state per tick. Browser only, except `keys.ts` and `store.ts`.

```ts
const input = actions(ctx, {
  way: stick({ touch: { label: 'Steer', cls: 'sc-thumb sc-drive' } }),             // { x, y, dx, dy, from }
  gas: axis({ less: { pad: ['B', 'LT'] }, more: { pad: ['A', 'RT'] } }),           // -1 to 1
  drift: button({ keys: ['Space'], pad: ['X'], touch: { label: 'Drift', text: 'Drift' } }), // { on, hit }
  honk: button({ keys: ['KeyH'], pad: ['up'], run: honk }),                        // runs at once
  aim: aim({ touch: { label: 'Aim, let go to fire' } }),                           // { cursor, way, released }
}, { surface: cv });
const { way, gas, drift } = input.read(); // once every tick, in every phase
```

## actions.ts

- `actions(ctx, map, { surface?, into? }?)` gives `{ read(), zone(name), show(on), name(action, device?), clear() }`. Touch controls are added to `into` (the stage) at that moment, so call it where they belong among the stage's children. Spectators get none. `show(false)` hides them while a card is up.
- `button({ keys?, pad?, touch?, mouse?, run?, watching? })`: `on` is held, or tapped since the last read. `hit` is a new press. `run` happens on the key or mouse press itself, and at the next read for a controller or touch. Spectators don't run it unless `watching`.
- `stick({ across?, keys?, pad?, dpad?, touch?, release? })`: `keys` is `'both' | 'wasd' | 'arrows' | 'none'` or four lists. `pad` is `'left' | 'right' | 'none'` or a function. `x, y` are analog, `dx, dy` whole steps. Keys win over the controller, which wins over touch. `from` says which it was. `hit` is a new way pushed, for menus. `across` is for steering: only left and right count, so W, S and the rest of the D-pad are free, though `y` still says how far a stick is pulled.
- `axis({ less, more, pad? })`: two presses that oppose. Keys cancel out; on a controller or touch `less` wins, so make it the brake.
- `aim({ pad?, touch? })`, and `aimAngle(aim, from, toWorld): number | null`.
- `pad` and `touch` also take functions: `pad: p => p.left.y > 0.5`, or `touch: area('mid')` from `areas`.
- A touch `Zone` is `{ label, text?, cls?, in? }`. With no `cls` it gets the kit's look. `in` gathers zones into one box of that class. Every rule in `style.css` is `:where()`, so the game's CSS wins. Game rules that show touch controls belong under `.touch:not(.pad,[data-watching])`.

## device.ts

- `device(): 'keys' | 'pad' | 'touch'`: what was used last. Ask every time; never keep it.
- `forDevice({ keys, pad?, touch? }, device?)`: picks words for a hint.
- `onDevice(run, signal)`: now, and on every switch. For what is written only once.

## guard.ts

- `playable(event, buttons?)`: the one rule for whether a key is the game's. Never with Ctrl, Alt or Command, in a field, under a dialog, or (unless `buttons`) on a focused button.
- `onKey(signal, { KeyQ: run, Enter: () => false }, { buttons?, repeat? }?)`: one-off keys. Returning false leaves the key to the browser.
- `busy(target, buttons?)`, `onLeave(run, signal)`.

## pointer.ts

- `cursor(signal, moved?)` gives `{ page(), on(canvas), clear() }`. `pointIn(canvas, event)` is in the canvas's own pixels.
- `areas(element, signal, (x, y) => name | null)` gives `name => () => boolean`, for touch zones that are parts of the board.

## capture.ts

- `capture(canvas, { moved, changed }, signal)` gives `{ locked, loose, take(), free() }`: the mouse held by the game. Call `take()` from a click or a key. Where the browser won't allow it `loose` is true, so play from `cursor` instead.

## store.ts

- `preference(key, fallback, check)` gives `{ get(), set(value) }` and never throws. Plain words stored before are read too. Checks: `numberIn(min, max)`, `oneOf(...words)`.

## focus.ts

For moving about buttons with a controller, as the lobby does.

- `reachable(elements)`: those that are shown and enabled.
- `nextSpot(spots, at, dx, dy)`: the nearest that way on the screen, or null.
- `stepping(next?)` gives `(dx, dy, now) => boolean`: whether a held direction takes a step now. Ask every tick, even when nothing is held.

## Pitfalls

- The same key may be in several actions, so make separate ones for driving and for a menu.
- "Always on the gas" on a touch screen is `gas || +(device() === 'touch')`.
- Controls for a finger anywhere on a canvas are `touch: areas(cv, signal, () => 'x')('x')`. `mouse` ignores fingers.
- The kit's stylesheet already has `display`, `touch-action`, `position` and round sticks. Hide controls under a card with `input.show(on)`, not `:has()`.
- Hide the page's `#title` on a phone, not `#mark`: an empty `#title` still takes up a place in `#bar`.
- A module loaded on its own, such as Paintball's arena, can import this like any other: Vite shares the one copy.
