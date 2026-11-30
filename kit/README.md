# Kit

Pieces shared by the games. Nothing in here imports `games/`, and every piece can be used without the others.

## Net, match, racing, validate, game

`template/` is a small game made of all this, which `npm run new -- <name>` copies. The rest is in [input](input/README.md), [canvas](canvas/README.md) and [ui](ui/README.md).

Type-only imports of `validate.ts` (and any file that uses it) are the most a browser may have. Everything else here is safe on both sides, though of `match/` only `standings.ts` is much use to a browser.

### `kit/game.ts`: one protocol, typed at both ends

```ts
defineGame<Settings, View, Own, Input>(info): Game
ServerContext<Settings>, Context<Settings, Input>   // what a match and a screen are given
game.server({ input: Parse<Input>, start(ctx): GameMatch<View, Own, Input> }): ParsedGame   // ctx.settings: Settings
game.client({ art, tutorial(settings), open(ctx: Context<Settings, Input>): Screen<View, Own> }): ClientGame
deliver(game, match, id, data): void   // what the room does with an input: parse, then match.input unless it was null
```

1. `input.ts` (server): `export const read = V.messages({...}); export type Input = V.Parsed<typeof read>;`
2. `rules.ts`: `import type { Input } from './input.ts'` and `export const GAME = defineGame<Settings, View, Own, Input>(INFO)`. Own is `null` if there is no `viewFor`.
3. `match.ts`: `class X implements GameMatch<G.View, G.Own, G.Input>` with `input(id, i: G.Input)`, and `export const x = G.GAME.server({ input: read, start: ctx => new X(ctx) })`. Delete the hand checks, but keep every check against the state of the match.
4. `client.ts`: `export const x = G.GAME.client({ art, tutorial, open })`, with `open(ctx: Context<G.Settings, G.Input>)`.

- Only `match.ts` imports `read`. Everything else has `import type`, or Zod ends up on the page.
- `rules.ts` must export `INFO` and load without the DOM: the build runs it to make the manifest.
- Take `a` and `seq` off a control before `inbox.push`: controls are spread into views.

Own is what `viewFor` returns, for spectators too. An off-beat heartbeat (`{}` or nothing) counts as news, so a game like that gives its own `Parse`.

### `kit/validate.ts` (Zod, server only)

```ts
message(shape): Parse<Out>            // no `a`. Make parsers once, at the top of a file
messages({ a: shape }): Parse<Out>    // told apart by `a`; {} for a kind with no fields
type Parsed<typeof parser>
// forgive: wrong or missing becomes nothing pressed
step                 // -1 | 0 | 1, else 0 (typed as number)
axis(per)            // -1..1 to the nearest 1/per; out of range becomes 0   (short-circuit: 16)
stick(per)           // the same, but out of range is clamped                 (hand-me-downs: 10, repo-derby: 100)
flag                 // only true is true
aim                  // finite number, else null
raw                  // anything, for the game to read
// refuse: wrong or missing drops the message
seq, id              // safe integers
index(n)             // 0..n-1
dir                  // exactly -1, 0 or 1
finite, within(lo, hi)   // a finite number; within clamps it
oneOf(words), text(most)
```

`parse(data)` never throws and gives null for anything refused. Unlisted fields are dropped. Any Zod schema can be a field, but wrap an optional one as `z.x().optional()`: a missing key is refused otherwise. Avoid `.catch()` and `z.union`: they cost two to three times as much when the data is bad.

### `kit/net`

```ts
class Inbox<C>(idle: C, merge?: (next: C, skipped: C) => C)      // the five racers
  push(seq: unknown, k: C): void   next(): C   reset(): void   ack: number
class Metered<C>({ queue = 12, credit = 12, perTick = 2, cushion = 1, full = 'oldest' })   // boom-party, night-shift, stool-pigeon
  push(seq: unknown, k: C): void   drain(apply: (k: C) => void): void   drop(): void   reset(): void   ack
class Predictor<C>(limit = AHEAD /* 45 */)
  send(k: C, keep = true): C & { seq }    // numbers it and keeps it
  full: boolean                           // too far behind to guess further
  snap(ack: number, step: ((k: C & { seq }) => void) | null): void   // forget what is used, run the rest
  clear(): void   pending: readonly (C & { seq })[]   seq: number
class Smooth<Axis, Id = number>({ axes, angles?, angle?, jump?, across?, far?, rate })
  shift(id, was | null, now): void        // drawn at `was`, belongs at `now`; null forgets it
  shiftAll(was[], now[], on?): void       // by id; anything not `on` before and after has no offset
  get(id): Readonly<Record<Axis, number>> // never undefined, never to be written to
  has(id)   forget(id)   clear()   fade(dt)
```

```ts
class Ahead<B, K, H>({ step(bodies, mine, t): H[], smooth, shown? })   // Predictor and Smooth together, for a browser that runs everybody
  bodies: B[]   t   off: Smooth   keys: Predictor   find(id)
  snap(bodies, t, ack, going)   send(k, keep): k & { seq }   run(sent): H[]
```

- Pecking-order, repo-derby, short-circuit and hand-me-downs: `predict.ts` is one function that makes an Ahead. The rest use the Predictor itself.
- Spectators are never answered: `ahead.send(k, !ctx.spectating)`. `off.get(id)` is never undefined.
- Order for racers: `sent = p.send(k)`, then `if (!p.full) step(sent)`. Saturday Field reads `full` before `send`. Last Cage Up doesn't send at all when full. Dead Weight (60), Boom Party, Night Shift and Stool Pigeon (120) never look, and call `clear()` when nothing moves.
- Where an original wrote `pending = []` it must still `clear()`. The racers never do.
- Repo Derby: `new Inbox(P.IDLE, (next, skipped) => ({ ...next, f: next.f || skipped.f }))`.
- Smooth by game: short-circuit wraps as it comes. repo-derby (`across: ['x', 'y', 'z']`) gives `angle: (o, w, c) => angle(o + w - c)`, hand-me-downs `angle: (o, w, c) => o + angle(w - c)`. saturday-field judges a jump by the correction alone, `far: (_, moved) => ...`. last-cage-up forgets its offset while riding. Things fading at different speeds, or with different axes, get a Smooth each. A repo-derby wreck is another body, with an id of its own.
- `saturday-field/inbox.ts` and Last Cage Up's Inbox stay as they are.

### `kit/robots.ts`, `kit/match`

```ts
// robots.ts, for both sides
robotId(n)  robotOf(id)  isRobot(id)  byId(a, b)  robotName(names, id)  freeName(names, taken, random?)
// seats.ts
class Seats<S extends { id; color }>(ctx, make: (id, color) => S, names = [])
  list: S[]   people: S[]   robots: S[]   find(id)   person(id)   connected(id)   here(id)   name(id)
  spare({ not?, but?, from? }): color | -1
  addPeople()   add(id, color): S   addRobot(color?): S   newRobotId(): number   drop(s)
  staff(want, { worst?, gone? })                // makes there be `want` robots
  newcomer(id, color, take?: (robots) => S | undefined, hand?: (s, fromId) => void): S
  vacate(s, hand?)                              // a robot takes their seat
// phase.ts
class Phases<P>(phase, left = 0): name  left  t  is(...phases)  enter(phase, left?)  tick(dt?): out of time  hurry(seconds): changed
// standings.ts (keys: higher is better)
ranked(list, ...keys): T[]   leaders(list, ...keys): T[]   placeOf(list, t, ...keys): number
outcome(names, { win?(a), pair?(a, b), tie?(n), none? }): string
// music.ts
endMusic(ctx, mode, { start?, seed? }): Cue     // the fanfare, then the lobby 4 seconds on
countIn(ctx, seconds, then = 'battle', { start?, seed? }): Cue
generated(random?): seed                        // always a generated song
shift(ctx, mode, from?: modes): boolean         // same song, next bar
cutTo(ctx, mode): Cue                           // new song, next bar
class NotTwice: pick(ctx, count, random?)  seed(ctx, seed, count, random?)  note(ctx, n)  last(ctx)
// events.ts
class Events<E>(most = 80): add(e)  must(...e)  latest(e)  take(): E[]  size
```

- Robots are negative, people positive, 0 nobody. Sort ties with `byId(a, b)`, as `a.id - b.id` puts robots first and newest first. `%` of a negative is negative: use `mod`.
- Make Seats in the constructor, after whatever its `make` reads.
- `connected(id)` is false for robots, so `!connected(id)` is "a robot drives". `here(id)` counts robots in.
- A race that restarts the same song at once is not `shift`, which waits for the bar line.
- Seats decides nothing about when. Policies: take over at once (short-circuit, last-cage-up: give `take`), wait (hand-me-downs: call `newcomer` when the waiting is over), or replace (saturday-field, repo-derby: `drop` then `add`).
- `hand` runs after the seat has its new id and color. Move whatever else is filed under the old id there. `newcomer` trades colors with the robot taken over.
- A dropped player keeps their seat: run the bot when `!isRobot(id) && !connected(id)`.
- A headline with special cases (alone, nobody scored) checks those before calling `outcome`. Map names first if the game says 'Someone'.
- `events`: `add` for what physics makes, `must` for what a browser can't miss.
- `const up = phase.tick()` comes first in `tick`. A view is `tidy({ ...body, ...control })` for each.

### `kit/racing`

```ts
// loop.ts. Curves: uniform, centripetal, straight, eased
sample(path: Row[], columns: Curve[], us = evenly(48)): Row[]   soften(rows, w, passes): Row[]   evenly(n)
class Loop(rows, step): n  step  length  X  Y  heading  bend  columns[]   i  j  f
  wrap(s)  gap(a, b)            // gap is from b forward to a
  seek(s, wrapped?)  read(column, s)  mix(column)  along(s)  facing()  point(s, d): { x, y, h }
  scan(x, y, mid?, reach?): sample      // nearest in a window, or anywhere
  walk(x, y, from, most?): sample       // nearest, downhill from a hint
// race.ts
grid(i, n, { start, row, wide, apart, stagger?, center? }): { s, d }   lapsDone(prog, length)   faster(a, b)
// curve.ts
eased(points, column?): f   table(n, cell, f): { values, at }   read(values, cells)
```

To the last digit, on every track there is:

- short-circuit: `new Loop(sample(knots.map(k => [k[0], k[1], k[2] ?? 0, k[3] ?? half]), [centripetal, centripetal, eased, eased]), 1.5)`, `scan(x, y)` or `scan(x, y, Math.round(near / step), 4)`.
- hand-me-downs: `us` made by `for (let u = 0; u < 1; u += 0.01)`, then `new Loop(soften(sample(path, [uniform, uniform, straight], us), 26, 2), 2)`, `walk(x, y, from)`, `scan` when there is no hint (wrap what it returns).
- repo-derby: `new Loop(sample(path, [uniform, uniform, uniform]), 1)`, `walk(x, y, from, 60)`. It keeps its own TX and TY, and reads with `seek(s, s - Math.floor(s / length) * length)`. Its `gap(t, a, b)` is `loop.gap(b, a)`.
- Grids: short-circuit `{ start: -3, row: 4.1, wide: 2, apart: 4, stagger: 1.2 }`, hand-me-downs `{ start: -5, row: 8, wide: 2, apart: 2 * half, stagger: 4 }`, repo-derby `{ start: -5, row: 7, wide: 4, apart: 3.2, center: true }`.
- Courses: pecking-order `table(n, 0.5, eased(edge, column))`.
- `scan` gives a sample outside 0..n on purpose. Wrapping it moves the last digit.
- What is left to a game: refining what `scan` or `walk` found, ramps, zones, walls and rises in the ground.

### `kit/math.ts`, `kit/format.ts`

```ts
clamp(v, lo, hi)  lerp(a, b, f)  mod(v, n)  gap(a, b, len)  turn(a)  angle(a)  toward(v, to, by)
round(n, per = 1000)  tidy(o, per = 1000)  shuffle(list, random?)  pick(list, random?)  seeded(seed)
mmss(seconds, whole = Math.ceil)  nth(n)  plural(n, one, many?)  list(names)
```

`shuffle` gives back a copy, though hand-me-downs, chess-club and switchboard used to shuffle in place. `turn` and `angle` agree but for the last digit: physics keeps whichever it had. stool-pigeon's secrets stay on `node:crypto`.

### `kit/testing`

```ts
testMatch(game, people, settings?, { seed?, firstId?, music? })
  m  people  music  view()  own(id)  seen(...ids)  time  ticks  over
  tick(n?)  run(seconds)  until(m => bool, seconds?)  input(id, raw)  join(id?, color?)  leave(id)  remove(id)  watch()  lucky(f)
lagged(t, { id: { view, tick } }, { delay, jitter?, stall? }).run(seconds, each?)
```

Raw junk goes to `t.input`, never `m.input`. People are p1, p2 and so on. `time`, `ticks` and `over` are getters, so a spread copy keeps their old values. Luck is seeded: pass `{ seed }` rather than replacing `Math.random`.

`m` is the game's own class. Time stops once there is a result. `music` is another match's, for a rematch in the same room.
