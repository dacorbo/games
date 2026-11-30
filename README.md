<img src="assets/icon.svg" width="64" height="64" alt="">

# Boom Party

A multiplayer tank game: bomb your way out of your corner of a random brick-walled map and blow up everyone else. The server runs the game; browsers only send inputs and draw.

- Run: `npm install && npm start`, then open http://localhost:3000 (set `PORT` to change it). Needs Node 22.18+.
- Test: `npm test` and `npm run check`
- Drive with WASD or arrows, drop a timed bomb with Space. Dead players become ghosts: hold Space to aim a lob, release to throw.
- Poison gas closes in on a random spot in stages until it covers the map. The white line shows where it stops next. A tank lasts 4 seconds in it. Bricks crumble just ahead of it. Tune it with `GAS_STAGES` in `shared/game.ts`.
- Press M to mute. Music is generated from a seed in `shared/music.ts` and played against the server's clock, so everyone hears the same thing at once.
- The admin sets map size, walls, time limit, gas, speed, bombs and ghosts in the lobby. Add or change options in `SETTINGS` in `shared/game.ts`.
- The admin can quit a game early with Quit game, which sends everyone back to the lobby.
- Other tuning values are at the top of `shared/game.ts`.
- Docker: `docker compose up -d --build`. Set `HOST_BIND=0.0.0.0 TRUST_PROXY=0` to allow other computers, and `HOST_PORT` to change the port.
- Per-visitor connection and game limits are in `server/limits.ts`.
