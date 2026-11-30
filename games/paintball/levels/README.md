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

`level.test.ts` checks every level: that it is written properly, all of it can be walked to and left, neither side is nearer the hill or sees the other's spawns, and a walker gets all over it.
