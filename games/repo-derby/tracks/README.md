# Adding a track

1. Create `tracks/my-track.ts` like the others here, with `defineTrack` (documented in [track.ts](../track.ts)).
2. Import it in `tracks/index.ts` and put it in the list. It joins the host's Track menu by itself.
3. Run `npm test`. Every track is checked: the road never crosses itself, corners can be driven, everything on it is on the road, and robots get round it, towing and not.

Units are metres, and `at` is how far round the lap, 0 to 1. A truck is 2 metres wide and covers about 22 metres a second. Laps of 500 to 700 metres work best.
