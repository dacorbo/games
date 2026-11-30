# Adding a level

1. Create `levels/my-level.ts` (below).
2. Import it in `levels/index.ts` and put it in the list, which goes from easiest to hardest. Matches draw from it by themselves.
3. Run `npm test`. Every level is checked: the map is closed and tidy, and simulated crews of two and six can deliver it, and one mover alone on the relaxed clock unless the level is listed in `NEEDS_HELP`.
4. To play just that job, pass its index to the match for now: `new HaulMatch(ctx, [8])` at the end of `match.ts`.

```ts
import { cart, defineLevel } from '../level.ts';

export default defineLevel({
  name: 'My Level', tip: 'Shown before the job.', theme: 'house', load: 'piano', time: 90, par: 35,
  map: [
    '################',
    '#.s...........##',
    '#....LL.......##',
    '#....LL......DD#',
    '#.s..........DD#',
    '################',
  ],
  parts: [cart([9, 1.6], [9, 4.4])],
});
```

- A square is a meter. About 28 by 16 fills the screen. Every row has the same length, and walls close off the edge.
- Tiles: `#` wall, `.` floor, `o` post, `~` ice, `,` mud, `<` `>` `^` `v` conveyor belt, `D` drop-off, `s` mover start (six or more), `L` load start.
- `turn` starts the load some quarter turns round. `par` is the score, in seconds plus percent damage, for three stars.
- Parts: `cart` drives back and forth, `spinner` goes round. Both push the load and bowl over movers.
- Loads are in [loads.ts](../loads.ts). Leave corridors about a meter wider than the load, so movers can get round it.
- Themes: `house`, `office`, `depot`, `cold`, `woods`.

## Adding a kind of tile, part or load

Tiles and parts: add them to `level.ts`, their behavior to `physics.ts`, and their look to `board.ts`. Loads: add an outline to `loads.ts`, a look to `board.ts`, and a voice to `sounds.ts`.
