# Adding a level

1. Create `levels/my-level.ts` (below).
2. Import it in `levels/index.ts` and put it in the list. It joins the course and the host's Course menu by itself.
3. Run `npm test`. Every level is checked: the tee, cup and parts are in clear spots, nothing leaks, and a robot can make par.
4. To play just that hole, choose it under Course.

```ts
import { bumper, defineLevel, rect, sand } from '../level.ts';

export default defineLevel({
  name: 'My Level', tip: 'Shown before the hole.', par: 3, theme: 'meadow',
  green: [rect(0, 0, 8, 5), rect(8, 0, 4, 12)],
  tee: [2, 2.5], cup: [10, 10],
  zones: [sand(rect(8, 5, 2, 2))],
  parts: [bumper(6, 1.5)],
});
```

- A unit is a bit more than two balls wide. X goes right and y goes down. Levels scale to fit the screen; about 22 by 12 fills it.
- `green` pieces that touch join up, and rails go around the outside by themselves. `blocks` are cut out of it.
- Shapes: `rect`, `circle`, `poly`, and `lane` (a path with a width).
- Zones: `sand`, `water`, `ice`, `slope`, `boost`. Later ones lie on top.
- Parts: `bumper`, `spinner`, `mover`, `gopher`, `burrow`, `goody`.
- Themes: `meadow`, `desert`, `ice`, `candy`, `night`.

Every option is documented in [level.ts](../level.ts).

## Adding a kind of zone or part

Add it to the types and a helper in `level.ts`, its behavior to `physics.ts`, and its look to `board.ts`.
