# Paintball levels

One JSON file each, listed in `../maps/index.ts`. A level is its size in metres (even numbers), its colours, and a list of pieces, one to a line:

```json
{"piece":"cottage","x":-9,"z":-32,"turn":2,"set":{"walls":"#a9d2e8"}}
```

- `x` is east and `z` south, from the middle of the map. Pieces that dig stand on whole metres.
- `turn` is quarter turns clockwise, as seen from above. A piece's front is to the south until it is turned.
- `y` is what it stands on. Leave it out for things on the ground. Anything underground or upstairs needs one.
- `set` changes any of the piece's fields. The pieces and their fields are in `../pieces/`.
- Ground is made first, then what is dug under it, then what joins the two, then the rest, so order matters only among those.
- Tunnels and rooms join wherever they overlap, and take the ground above them as their roof. Nothing can be dug under anything else dug.

`judge.ts` checks a level: that it is written properly, all of it can be walked to and left, neither side is nearer the hill or sees the other's spawns, and a walker gets all over it. `level.test.ts` judges every level with it, and the editor judges levels as they are drawn.

## Editor

Open the site with `?edit` on the end of its address (`http://localhost:5173/?edit` under `npm run dev`, or `http://localhost:3000/?edit`). It works on the level's text alone and sends nothing anywhere: the level you are working on is kept in your browser until you start another.

- Start from a shipped level or a new one, then put pieces down from the palette (click one, then click the map, or drag it there). Click to select, Shift-click to add, Shift-drag to select an area. Drag to move; Alt moves freely. R turns, Delete removes, Ctrl+D duplicates, arrows nudge (Shift for ten), copy and paste work as usual, and Ctrl+Z undoes (Cmd on a Mac). 1 to 4 show underground, the ground, upstairs or the roofs; 0 shows the whole map.
- Faults are listed down the right whenever there are any. A level with faults can still be exported, but the tests below will refuse it.
- Export copies the text or downloads it. To put it in the game, save it as `levels/<name>.json`, list it in `../maps/index.ts`, and run `node --test games/paintball/level.test.ts`.

The editor is in `../editor/`; how to add to it (field editors, things drawn on the plan, panels, views) is at the top of `seams.ts`.
