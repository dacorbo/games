# kit/ui

Cards, tables and meters in Preact, without JSX, and helpers for building the page by hand. Every component takes `cls`, and every rule in `style.css` is (or is one class plus) `:where()` and reads `--card`, `--card-ink`, `--edge`, `--go`, `--text`, `--deep`, `--display`, so a game keeps its own look.

```ts
const sheet = mount<G.View>(room, signal, m => [
  h('h2', null, 'Results'),
  Scores({ rows: m.players, id: p => p.id, me: p => p.id === myId, color: p => p.color,
    columns: [{ cell: (_, i) => nth(i + 1) }, { name: true, cell: p => who(p.id) }, { cls: 'score', cell: p => p.score }] }),
], { cls: 'sc-card' });
sheet.show(m.phase === 'over' ? m : null);
```

- `mount.ts`: `mount<D>(into, signal, draw: (data: D) => ComponentChild, { cls?, tag? }?)` gives `{ root, show(data | null), stale() }`.
  - Mount once, when the game opens. It goes when `signal` aborts.
  - `show` draws only when the data differs (by value, so a view changed in place counts). Pass just what is drawn: a whole view with a clock in it differs every time. `null` hides it.
  - Functions in the data don't count as a change, and neither does anything else `draw` reads, such as names: put those in the data, or call `stale()`.
  - Focus stays through a redraw. Give keyed items a `key`, and buttons that may be replaced a `focus`.
- `parts.ts`: `h, Fragment`, and the components below. None use hooks, so they can be called like functions, which keeps `Scores` typed by its rows.
  - `Scores({ rows, columns, id, me?, color?, cls?, caption? })`, with `Column = { head?, cls?, name?, cell(row, i) }`
  - `Card({ title?, cls?, children? })`, `Intro({ over?, name, tip?, cls?, children? })`
  - `Meter({ value, label, text?, color?, low?, cls? })`, `Countdown({ left, from?, go?, cls? })`
  - `Button({ act, over?, label?, title?, pressed?, disabled?, focus?, color?, cls?, children? })`
  - `Dot({ color, cls? })`, `Name({ color, children? })`, `Icon({ svg, label?, cls? })` (our own art only)
- `dom.ts`, for hot paths and games that build the page by hand (no Preact):
  - `el(tag, cls?, ...kids)`, `button(cls, act, ...kids)`, `drawn(cls, svg, label?)` (our own art only), `dot(color, cls?)`
  - `text(e, s)`, `show(e, on)`, `press(button, on)`, `changed(e, key)`, `keyed()` gives `(name, from, draw)`, `replay(e, cls)`, `same(data)`, `unfocus(event)`

Buttons give up focus when clicked, so Space and the letters go back to the game, and keep it when pressed by key or controller.
