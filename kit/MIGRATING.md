# Moving a game onto the kit

Short Circuit and Hand-Me-Downs are done: copy from them. `README.md` here and in `input`, `canvas` and `ui` says what each piece takes.

**First** make a fingerprint of the old physics, tracks and one whole match with seeded luck, and compare it after every step. Then: track and physics, input and rules, match, its tests, predict, client, css, screenshots beside the old game.

## Protocol
- New `input.ts`: `export const read = V.messages({...}); export type Input = V.Parsed<typeof read>`. Everything else imports it with `import type`. Only `match.ts` imports `read`, so Zod stays off the page: check the built chunk.
- `rules.ts`: drop the Input type and end with `export type Own`, `export type { Input }` and `export const GAME = defineGame<Settings, View, Own, Input>(INFO)`. `INFO` must stay exported and `rules.ts` must load without the DOM: the build runs it to make the manifest.
- `match.ts`: `class X implements GameMatch<G.View, G.Own, G.Input>`, `constructor(ctx: ServerContext<G.Settings>)`, last line `G.GAME.server({ input: read, start: ctx => new X(ctx) })`. Hand checks go, checks against the match stay.
- `const { a: _, seq, ...k } = i` before `inbox.push(seq, k)`: controls are spread into views, and must not carry `a` and `seq` there.
- `client.ts`: `open(ctx: Context<G.Settings, G.Input>): Screen<G.View, G.Own>`, and `satisfies G.Input` and `as G.Settings` go, from `tutorial.ts` too.

## Match
| before | after |
| --- | --- |
| `racers: Racer[]`, `find`, `connected`, `spare`, `nextBot` | `racers = new Seats(ctx, (id, color) => ..., NAMES)`, `.list`, `.people`, `.robots` |
| `for (p of players()) if (p.connected) push` | `racers.addPeople()` |
| takeover and color clashes in `join` | `racers.newcomer(id, color, take, hand)`. `hand` fixes whatever else is filed by id |
| `phase`, `left` | `phase = new Phases(...)`: `.is()`, `.enter()`, `.hurry()`. `const up = phase.tick()` first thing in `tick` |
| `[...].sort((a, b) => ...)` | `ranked(list, ...keys)`, higher is better, so negate times and ids |
| champion and lobby cues; `* SONGS + SONGS - 1` | `endMusic`, `generated()` |
| `events = []`, `length < 80` | `add` for what physics makes, `must` for what a browser can't miss, `take()` in `view` |
| rounding loops in `view` | `tidy({ ...car, ...control })` |
| `bot: boolean`, `id < 0`, `id >= 100` | `isRobot(id)` on both sides, `byId` for ties |

- Make Seats in the constructor, after what its `make` reads.
- `connected(id)` is false for robots, so `!connected(id)` is "a robot drives". `here(id)` counts robots in.
- Keys `-r.id` (not `byId`) where robots were already negative and must sort as before.
- A race that restarts the same song at once is not `shift`, which waits for the bar line.

## Prediction
- A browser that runs everybody: `predict.ts` becomes one function making an `Ahead`, whose `step` is the only code of its own. Its Inbox is `new Inbox(P.IDLE)` from the kit. `cars` is `bodies`, `cars.find` is `find(id)`, `fade` is `off.fade`.
- Spectators: `ahead.send(k, !ctx.spectating)`. `off.get(id)` is never undefined, so `o?.x ?? 0` is `o.x`.
- Keep the game's own angle rule and jump in `smooth`.

## Track
- `class Track extends Loop`, with the game's `locate`, `height` and so on as methods. `T.build(d)` is `new T.Track(d)`, `T.gap(a, b, t.len)` is `t.gap(a, b)`, `mod(x, t.len)` is `t.wrap(x)`. `mod`, `turn`, `clamp` and `toward` come from `kit/math.ts`.
- `scan` gives a sample outside 0..n on purpose. Wrap it only if the game did, or the last digit moves.

## Controls
- One `actions()` map. The same key may be in several actions, so make separate ones for driving and for a menu. Steering is `stick({ across: true })`, the pedals an `axis` with `less` the brake.
- Read once a tick, in every phase, even when unused.
- "Always on the gas" is `gas || +(device() === 'touch')`. Scale by `way.from` where pads and thumbs had factors of their own.
- `run` is for what happens at once (a honk). Spectators don't run it, so no check is needed. A canvas a finger may tap: `touch: areas(cv, signal, () => 'x')('x')`, as `mouse` ignores fingers.
- Call it where the touch controls belong among the stage's children. In the css drop `display`, `touch-action`, `position` and round stick rules the kit has, and `:has()` rules that hid controls under cards: `input.show(on)`.
- `touch.ts`, `pad.ts` and `controls.ts` are no longer imported. Hints are `forDevice({ keys, pad, touch })`.

## Canvas
- `fit` is `stage.begin()` and `stage.dpr`, taken anew each frame. `still` is a function now: `still()`, everywhere, or it is always true. `shake.hit` and `particles.burst` ask it themselves; trails must ask.
- Old bursts map to `burst` as `speed` times 0.8 to 1.25 (it throws at 0.3 to 1 of it), `up` for the upward throw, and `gravity` and `drag` per burst: they are per bit, not global.
- A game with its own eye gives `Floats` a `Project` that returns null behind the camera. A room whose y runs up has `at = (x, y, z) => ({ y: top + (H - y - z) * k, ... })`.
- `label`'s edge is `#33202a` and 0.24 thick unless told, and it draws at any size: skip text too small to read yourself. Where a game never set `textBaseline`, pass `base: 'alphabetic'`.
- A canvas HUD that scales with the picture may stay on the canvas. Anything in HTML becomes Preact.

## Page
- `mount` once per part, in the order they belong on the stage, and `show(data | null)` from `view`. Cards: the mount's root has no class and `Card`/`Intro` draw inside it. Panels and lists: give the root the class (`{ cls, tag }`). One that starts hidden and has a look of its own needs `root.hidden = true`.
- Names and colors go in the data. Put in only what is drawn, rounded as it is drawn: a clock to the thousandth redraws 30 times a second.
- Canvases inside: `h('canvas', null)` with a `key` on the item, drawn each frame through `root.querySelectorAll`, with `changed()` to skip.
- Hidden traps in css: the page's own `h1,h2,p,ul,ol` rules beat anything wholly inside `:where()`. Compare weights and margins in screenshots, on a phone both ways up as well.
- A missing `}` in one of these one-line stylesheets shows nowhere. Count them.
- Best times and choices: `preference(key, ...)` under the old key.

## Tests
- `const t = testMatch(game, n, settings), { m } = t`, and spread `t` into what `setup` gives. Don't read `time`, `ticks` or `over` off the spread copy: they are getters.
- Raw junk goes to `t.input`, never `m.input`. People are p1, p2... `run` and `tick` stop at a result. Luck is seeded: pass `{ seed }` rather than replacing `Math.random`.
- Un-todo the game's lines in `shared/test/contract.test.ts`.
