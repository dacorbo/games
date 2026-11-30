# Adding a track

1. Create `tracks/my-track.ts` like the others here, with `defineTrack` (documented in [track.ts](../track.ts)).
2. Import it in `tracks/index.ts` and put it in the list. It joins the host's Track menu by itself.
3. Run `npm test`. Every track is checked: no corner too tight, no two stretches too close, nothing blocking the road, and every ride gets round it.

Units are metres. `path` is the loop in driving order, and the start line is at its first corner, so give the cars about 35 metres of straight before it. Corners are rounded off for you. A lap of 850 to 1250 takes 32 to 48 seconds.
