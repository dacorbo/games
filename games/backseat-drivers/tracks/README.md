# Adding a track

1. Create `tracks/my-track.ts` like the others here, with `defineTrack` (documented in [track.ts](../track.ts)).
2. Import it in `tracks/index.ts`, and add its name to `tracks/names.ts` in the same place. It joins the host's Track menu by itself.
3. Run `npm test`. Every track is checked: no corner is impossibly tight, no two parts of the road are close enough to drive across, every shortcut is shorter, and robots finish it, mirrored or not.

Units are metres. A car is about 2 metres wide, the road 10, and a lap takes a good pair about 40 seconds.

Browsers must never import `tracks/index.ts` or a track: the road is kept from drivers by being sent a piece at a time.
