# Adding a track

1. Create `tracks/my-room.ts` like the others here. Its type is `TrackDef` in [track.ts](../track.ts).
2. Import it in `tracks/index.ts` and put it in the list. It joins the host's Room menu and the house tour by itself.
3. Run `npm test`. Every track is checked: it fits the room, roads only cross with clear height between them, no bend is too tight, nothing solid is on the road, and bots can finish it.

- Rooms are 128 by 72 and always on screen whole. Cars are 2 by 3.4 and do 18 a second. X runs right, y up, z off the floor.
- `knots` are joined smoothly into a loop; the first is the start line, with a clear straight behind it. Give a knot a height to climb. Road at 2.6 or more is a bridge, and should be at 4.5 or more where it crosses.
- Zones, ramps, blocks and switches are placed by `s`, how far round from the line, and `d`, how far right of the middle.
- Put pads and switches on the outside of bends, so that using them costs time.
- `props` and `overs` (furniture over the road) are placed by x and y. Keep an over's four legs off the road.
