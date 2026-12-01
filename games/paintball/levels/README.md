# Paintball levels

One JSON file each, listed in `../maps/index.ts`. A level is its size in metres (even numbers), its colours, its `surroundings`, and a list of pieces, one to a line:

```json
{"piece":"cottage","x":-9,"z":-32,"turn":2,"set":{"walls":"#a9d2e8"}}
```

- `surroundings` is what lies beyond the fence: `valley`, `alpine`, `canyon` or `coast`, or a flat meadow if left out. Each brings its own sky, fence and scenery, only to look at, and fits any size of map. They are in `../surroundings.ts`, and `../land.ts` draws them. A creek that leaves the map runs on into the valley and the peaks.
- `x` is east and `z` south, from the middle of the map. Pieces that dig stand on whole metres.
- `turn` is quarter turns clockwise, as seen from above. A piece's front is to the south until it is turned.
- `y` is what it stands on. Leave it out for things on the ground. Anything underground or upstairs needs one.
- `set` changes any of the piece's fields. The pieces and their fields are in `../pieces/`.
- Landforms (`hill`, `ridge`, `rolling-ground`, `valley`, `level-ground`) shape the land before anything else. Heights add up, then valleys cut through them, then ground is levelled. The result is in half metre steps that can always be walked up, and comes down to 0 at the fence. Give a digging piece the `y` of the ground it is dug from. A tunnel through a hill is roofed wherever there is headroom, and open where it comes out.
- Ground is made first, then what is dug under it, then what joins the two, then the rest, so order matters only among those.
- Tunnels and rooms join wherever they overlap, and take the ground above them as their roof. Nothing can be dug under anything else dug.

`judge.ts` checks a level: that it is written properly, all of it can be walked to and left, neither side is nearer the hill or the flags (`flag-stand`, one a side, out in the open) or sees the other's spawns, one `helipad` in the open about as far from each, and a walker gets all over it. `level.test.ts` judges every level with it, and the editor judges levels as they are drawn.

## Editor

Press Level editor where paintball is set up in the lobby, or open the site with `?edit` on the end of its address (`http://localhost:5173/?edit` under `npm run dev`, or `http://localhost:3000/?edit`). It works on the level's text alone and sends nothing anywhere: the level you are working on is kept in your browser until you start another.

- Start from a shipped level or a new one, then put pieces down from the library along the bottom (click one, then click the map, or drag it there; in 3D too). The panels at the sides fold away (T and N), and so does the library. The controls are Blender's, in the plan and in 3D alike. Click to select, or drag a marquee round things (Shift adds, Ctrl or Cmd takes away; B draws one whatever it starts on). A marquee takes whatever it touches, except what it was drawn wholly within. A selects everything, Alt+A nothing. G moves: click or Enter puts down, Esc or right-click cancels, X, Y or (in 3D) Z keeps to an axis, Z being height, and Alt moves freely. Shift+D copies and moves. R turns a quarter, X or Delete removes, Ctrl+D duplicates, arrows nudge (Shift for ten), copy and paste work as usual, and Ctrl+Z undoes (Cmd on a Mac).
- In 3D, middle-drag (or Alt-drag, or two fingers) turns, with Shift pans, with Ctrl zooms; numpad 1, 3 and 7 look from the front, right and top (Ctrl for the other side), and F or numpad . frames the selection. On the plan, middle-drag or two fingers pan. Wheel or pinch zooms in both. 1 to 4 show underground, the ground, upstairs or the roofs; 0 or Home shows the whole map.
- Touch (iPad, finger or Pencil): tap to select, drag what is selected to move it, and drag anywhere else to pan the plan or turn the 3D view. Two fingers pan and pinch to zoom; a second finger calls off a move. Tap a piece in the library, then tap where it goes. The bar over the view does what the keys do: adding to the selection, a marquee, one axis or height, nudging, turning, copying and deleting. Walk has a stick and buttons.
- Faults are listed down the right whenever there are any. A level with faults can still be exported, but the tests below will refuse it.
- Export copies the text or downloads it. To put it in the game, save it as `levels/<name>.json`, list it in `../maps/index.ts`, and run `node --test games/paintball/level.test.ts`.

The editor is in `../editor/`; how to add to it (field editors, things drawn on the plan, panels, views) is at the top of `seams.ts`.
