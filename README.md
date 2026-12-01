# Bonus Room

Multiplayer browser games that friends play together in a room. The server runs the games; browsers only send inputs and draw.

- Run: `npm install && npm start`, then open http://localhost:3000 (set `PORT` to change it). Needs Node 22.18+.
- Test: `npm test`, `npm run check` and `npm run e2e`
- Join room joins the room with that code, or starts one if nobody is using it. Create room makes up a code.
- Spectate on the front page (or a `?watch#CODE` link) shows a room on any screen without taking a seat: its lobby, then each match. Until someone creates the room, and again once it closes, a waiting screen shows. Up to 20 at once. They see only what isn't secret, so a second tab can't be used to cheat.
- The host chooses a game, sets it up, and can end a match, switch games, or (from the lobby) make someone else the host. Anyone can leave partway through a match, which carries on without them. Sound has sliders for music and effects, remembered for each game and for the lobby. M and N turn either off and back on.
- Join call starts talking with everyone else in the room's call, which lasts from game to game until you hang up or leave. J, or Mic on, mutes you. During a call, Sound has a slider for each other person in it, which changes only what you hear and is remembered by their name. Browsers send the sound straight to each other (WebRTC, in `shared/client/voice.ts`), so each can see the others' network address, and the server only introduces them. Public STUN servers help them find each other, and nothing is relayed, so some networks can't connect. Microphones need `https` or `localhost`. Spectators aren't in the call.
- Xbox controllers plugged in over USB work on Windows and Mac: click into the page and press any button. Outside a match the stick moves, A selects, B goes back, and LB and RB change a setting. Browsers only allow controllers on `https` or `localhost`, and each player needs their own browser.
- Music is generated from a seed in `shared/music.ts` and played against the server's clock, so everyone hears the same thing at once.
- Each Boom Party match plays one of the songs in `shared/songs.ts`, or a generated one, never the same twice in a row.
- Docker: `docker compose up -d --build`. Set `HOST_BIND=0.0.0.0` to allow other computers (add `TRUST_PROXY=1` only if a proxy is the only way in), and `HOST_PORT` to change the port.
- Per-visitor connection and room limits are in `shared/server/limits.ts`.

## Layout

Terms are defined in [CONTEXT.md](CONTEXT.md).

- `shared/`: rooms, joining, the game shelf, settings, results, sound, and the server.
- [`kit/`](kit/README.md): what games are made of: controls, canvas, cards, seats, robots, lag hiding, tests. It knows no game.
- `games/<name>/`: one folder per game.

## Adding a game

1. `npm run new -- moon-race` copies a small whole game (`kit/template/`) to `games/moon-race/` and lists it in `games/server.ts`, the contract tests and the e2e tests. The lobby finds its `manifest.ts` by itself. Its place on the shelf is in `games/shelf.ts`.
2. Change its rules, art and [pieces from the kit](kit/README.md). The settings screen is built from `SETTINGS` in `rules.ts`, the card from `art.svg` (500x200), and how to play from `tutorial.ts`, drawn with the game's own art and rules.
3. `npm run dev` serves the page and reloads it as you work. Run `npm start` beside it for the server, and again after changing what the server runs.
4. `npm test`, `npm run check`, and `npm run e2e` (once `npx playwright install chromium` has been run).

## Boom Party

<img src="games/boom-party/icon.svg" width="64" height="64" alt="">

Bomb your way out of your corner of a random brick-walled map and blow up everyone else.

- Drive with WASD or arrows, drop a timed bomb with Space. With the Turrets setting on, the turret follows the mouse and a click or F fires a shot that bounces up to twice. Turning off Bombs each makes it shooting only: no bricks, no ghosts, and turrets always on. Bombs set off every bomb their blast reaches. Dead players become ghosts: hold Space to aim a lob, release to throw.
- Controller: left stick or D-pad drives, A, LB or LT drops a bomb, right stick aims, RT or RB fires.
- Touch (iPad and iPhone): drag on the left to drive, tap the bomb to drop it (ghosts hold and release to lob), drag above it to aim and let go to fire. Drag back to the middle to call off a shot, or tap to fire where you last aimed. Works either way up; on maps too big for the screen the view follows your tank.
- Lives lets tanks come back somewhere safe, shielded for 2 seconds or until they shoot. If time runs out, most lives wins, then most kills. With Friendly fire off, your own bombs and shots can't kill you.
- Robots (`robot.ts`) press the same buttons as people, by the same rules. By default three join someone who is alone. Robots and Robots are set how many and how good. With Robots on None, playing alone is practice.
- Poison gas closes in on a random spot in stages until it covers the map. The white line shows where it stops next. A tank lasts 4 seconds in it. Bricks crumble just ahead of it. Tune it with `GAS_STAGES`.
- Tuning values and the host's options (`SETTINGS`) are in `games/boom-party/rules.ts`.

## Divot Derby

<img src="games/divot-derby/icon.svg" width="64" height="64" alt="">

Competitive mini golf. Everyone putts at once, balls knock each other around, and the lowest total wins.

- Drag back anywhere and let go to putt, or aim with arrows and putt with Space. Keys 1 to 4 heckle.
- Controller: left stick aims, right stick or D-pad sets power (up and down) and turns finely, A or RT putts, B cancels. X, Y, LB and RB heckle.
- Touch: drag back anywhere and let go; a second finger cancels; tap a remark to heckle.
- Levels are one data file each. See [adding a level](games/divot-derby/levels/README.md).
- Rules and the host's options (`SETTINGS`) are in `games/divot-derby/rules.ts`; ball physics in `physics.ts`.

## Off Beat

<img src="games/off-beat/icon.svg" width="64" height="64" alt="">

A brawl between percussion instruments on a drum machine. Moves only count on the beat, and each section of the song changes the floor.

- WASD steps, arrows strike, Space blocks. A block stops a strike, stepping into someone shoves them through a block, and a strike stops a shove. Pressing off the beat trips you; resting is safe. Staying on the beat earns a solo strike.
- Controller: D-pad or stick steps, face buttons strike, bumpers block. Touch: two pads and Block.
- Everyone's moves for a beat happen together once all have arrived, or 0.2 seconds after its window shuts. Browsers report when a key went down, so ping doesn't change a verdict.
- The soundcheck moves your beat if you are steadily early or late, such as on Bluetooth. `[` and `]` move it by hand.
- Songs are in `games/off-beat/music.ts`. Rules, section set lists, and the host's options (`SETTINGS`) are in `games/off-beat/rules.ts`.

## Pecking Order

<img src="games/pecking-order/icon.svg" width="64" height="64" alt="">

Chickens race downhill. After each lap, last place redraws the hill for the next one.

- A/D or arrows steer, W tucks for speed, S brakes, Space flaps (hold to glide). Run up behind someone to peck them aside, or land on them to squash them.
- Controller: left stick steers, RT tucks, LT brakes, A flaps; when editing the stick moves the brush, hold A to draw, LB and RB change brush, right stick looks, B undoes, Y is done. Touch: hold the sides to steer, tap the middle to flap, Tuck and Brake buttons, drag to draw.
- The editor is bottom of the standings, not whoever lost one lap. They drag strokes of hedge, log, mud, ice, gale or ramp, or rake some away. With the builder's pass, their own work doesn't slow them on the next lap. If they idle or leave, the farmer draws instead.
- An edit that would leave no route down, without climbing, is refused. Finishing above last scores, and the last lap counts double.
- Each browser runs the race ahead of the server to hide lag (`predict.ts`), so anything that moves a chicken belongs in `physics.ts`.
- Courses are one data file each. See [adding a course](games/pecking-order/courses/README.md). The host's options (`SETTINGS`) are in `rules.ts`.

## Night Shift

<img src="games/night-shift/icon.svg" width="64" height="64" alt="">

One badger guards a dark museum with a flashlight. Everyone else is a raccoon who poses as a statue and steals the exhibits. Guarding takes turns from match to match.

- Raccoons: WASD or arrows, hold Space to steal or free the cell, E to pose on an empty plinth and hop down, Q to leave a decoy there. Guard: aim with the mouse, click or Space to grab, E or right click for room lights.
- Controller: sticks move and aim, A acts, X poses or works the lights, Y drops a decoy. Touch: thumbs and buttons.
- Raccoons win by carrying enough loot out. The guard wins by locking up everyone at once or lasting until dawn. Grabbing real art stuns the guard.
- The server sends the guard, and anyone watching, only what the light touches. Alarms and the loot count reach them late.
- The night manager, a robot, guards in practice and covers for a guard who leaves.
- Museums are one data file each. See [adding a museum](games/night-shift/maps/README.md). Rules and the host's options (`SETTINGS`) are in `games/night-shift/rules.ts`.

## Dead Weight

<img src="games/dead-weight/icon.svg" width="64" height="64" alt="">

Co-op furniture moving for 2 to 6, or practice alone. Everyone is roped to one ridiculous thing and wins or loses together.

- Walk with WASD or arrows. Space ties your rope to the nearest bit of the load, or lets go. Ropes only pull; stand still on a taut one to brake.
- Controller: left stick or D-pad walks, A, RB or RT ties on and lets go. Touch: drag on the left, tap Rope.
- Bumps cost condition. At 0%, or out of time, the job is lost and uses up a second chance. A job's score is its seconds plus its percent damage.
- Each browser runs the same physics ahead on its own player's keys, then settles with the server, so pulling feels immediate.
- Levels are one data file each. See [adding a level](games/dead-weight/levels/README.md).
- Rules and the host's options (`SETTINGS`) are in `games/dead-weight/rules.ts`; ropes and the load in `physics.ts`; loads in `loads.ts`.

## Repo Derby

<img src="games/repo-derby/icon.svg" width="64" height="64" alt="">

Tow trucks on a looping track fight over one prized wreck. Only laps completed while towing it score.

- W gas, S brake, A/D steer, Space fires the hook, Shift (or K or X) drifts, and letting go burns the gas that built up. T switches to pointing where to go. The view follows you but never turns.
- Controller: left stick steers, RT gas, LT brake, X or LB hook, RB or Y drift. Touch: left thumb steers with the gas always on, and there are Hook and Drift buttons.
- A loose wreck is hooked at once. A towed one takes a line that holds for 0.9 seconds, so it can be outrun or swung away. A thief is safe for 5 seconds (longer in a crowd) and the victim can't fire for 4.
- A lap starts wherever you hook the wreck. Lose it and you keep full quarters. A wreck nobody reaches is airlifted to where everyone has about as far to go. Whoever is hauling when time runs out may finish that lap if they hold on.
- Robots fill empty seats and give them up to people. Alone without them, it's a time trial.
- Songs are in `games/repo-derby/music.ts`. Engines and everything else that sounds continuously are in `rig.ts` and `engine.ts`, one-off sounds in `sounds.ts`.
- Each browser runs the race ahead of the server to hide lag (`predict.ts`), so anything that moves a truck belongs in `physics.ts`.
- Tracks are one data file each. See [adding a track](games/repo-derby/tracks/README.md). The host's options (`SETTINGS`) are in `rules.ts`.

## Short Circuit

<img src="games/short-circuit/icon.svg" width="64" height="64" alt="">

Toy cars race round one room, seen whole from straight above. Batteries drain, and anyone but the leader can turn out the lights.

- W or up drives, A/D or left and right steer (relative to your car), S or down brakes. Hold Space to drift, which fills your boost, and Shift or E to use it. H or a click honks. Your car has the white ring.
- Controller: left stick steers, A, RT drives, B, LT brakes, X, RB drifts, Y, LB boosts, D-pad up honks.
- Touch: the left thumb steers and pulls back to brake, the car drives itself, and the right thumb drifts and boosts.
- Green pads charge but drag. Bumping someone takes some of their charge. A flat battery means a crawl, not the end. Drafting halves the drain.
- A switch darkens the room for 7 seconds, leaving headlights. Steals double, the leader can't reach it, and whoever hit it gets long beams. It then rests for 18 seconds.
- Bots fill the grid, drive for anyone who drops, and hand their car to latecomers. Alone with no bots it is a time trial.
- Each browser runs the race ahead of the server to hide lag (`predict.ts`), so anything that moves a car belongs in `physics.ts`.
- Rooms are one data file each. See [adding a track](games/short-circuit/tracks/README.md). Rules and the host's options (`SETTINGS`) are in `rules.ts`; lighting is in `scene.ts` and `light.ts`.

## Hand-Me-Downs

<img src="games/hand-me-downs/icon.svg" width="64" height="64" alt="">

Race a lap in a bathtub, a hearse or a shopping cart, then everyone swaps. Last place picks first and the winner gets what's left.

- W or up is gas, S or down brakes, A/D or arrows steer. Hold Space in a corner to drift and let go to boost. H honks. In the garage, arrows and Space or a click choose a ride.
- Controller: RT or A gas, LT or B brake, left stick steers, RB or X drifts, Y honks. Touch: drag on the left to steer; the gas is always on.
- Damage stays with the ride, and only some is mended between laps. You score one point for each driver you beat plus one, and last scores nothing, so coming last on purpose or wrecking everything loses to just racing. `match.test.ts` plays whole matches to check that stays true.
- Robots fill the road, drive for anyone who drops out, and give up their seats to newcomers. Alone, there are always three.
- Each browser runs the race ahead of the server to hide lag (`predict.ts`), so anything that moves a ride belongs in `physics.ts`.
- Rides are in `rides.ts` and how they look in `models.ts`. Tracks are one data file each. See [adding a track](games/hand-me-downs/tracks/README.md). The host's options (`SETTINGS`) are in `rules.ts`.

## Chess Club

<img src="games/chess-club/icon.svg" width="64" height="64" alt="">

Chess for up to eight at once, or Bughouse: two against two, where every piece you capture goes to your partner to drop on their own board.

- Pick a seat first. Robots fill the rest, and latecomers can take over a robot's seat. Anyone without one watches every board.
- Drag a piece, or click it and then a square. Drag or click one in your pocket to drop it, or press 1 to 5. Moves can be lined up while it's their turn; right-click or Esc calls one off. Arrows and Enter work too. Right-drag draws arrows.
- Shift and 1 to 5 asks your partner for a piece. Z, X, C, V and B are the other calls.
- Controller: stick or D-pad and A move, B cancels, LB and RB pick a piece to drop, Y reaches the buttons. Touch: drag or tap.
- In Bughouse it's only checkmate if no piece that could ever be handed over would help. Until one arrives, your clock runs.
- Browsers check moves with the server's own rules (`chess.ts`), so moves show at once. `layout.ts` fits the boards to the screen, and `board.ts` has the pieces.
- Seating, clocks and the host's options (`SETTINGS`) are in `rules.ts`.

## Paintball

<img src="games/paintball/icon.svg" width="64" height="64" alt="">

Paintball, in first or third person, over five blocky maps full of tunnels, rooftops and ladders. Splat the other side, hold the hill, or capture their flag. Play it alone against robots for practice.

- Click the game to play. WASD moves, the mouse looks, click fires, Space jumps, C or Shift crouches, R reloads, 1 to 3 or Q select from the hotbar (1 is the gun, 2 grenades, 3 sentries, and 1 again switches guns while there is a choice), right-click or F uses it (guns zoom in, grenades are thrown, sentries are placed), hold Tab for scores while playing. V goes from first person to third person, then to facing yourself, and round again (`behind.ts`). Zooming in is always first person, and balls always leave from your eye, so the crosshair moves to where one would land. Esc opens the menu, which has look speed, field of view and what you wear (Pro, Trooper or Rookie, kept on that device and seen by everyone; robots each wear one by their id); `[` and `]` change look speed while playing.
- Controller: sticks move and look, RT fires, A jumps, B crouches, LT uses the selected item, LB selects the next, X reloads, Down changes the view, Y shows scores, the Menu button opens the menu, where left and right change what you wear. Touch: drag on the left to move and on the right to look, with buttons for the rest.
- Each life has one gun, the standard or the sniper (`GUNS` in `rules.ts`), chosen in the countdown, while out, or until you fire or first leave your base (without teams, until your shield is gone). While out you watch whoever splatted you.
- Without teams everyone comes in at places all over the map (`free-for-all-spawn`), and nobody starts in a base. On teams each side comes in inside its base (`spawn-base`). Only that side can enter it, or anyone without teams, and no paint gets in or out. Every 3 splats in a row earn a grenade and every 10 a sentry (`gear.ts`), which the server alone runs. A sentry lasts 90 seconds, its splats don't add to the streak, and it can't be put near its own side's others or the other side's base. Robots only use the marker.
- In Capture the Flag (`flags.ts`), touch the other side's flag to take it and bring it to your own stand, with your own flag there, to score. A carrier who is splatted, leaves or goes into a base drops it. Its own side sends it home by touching it, and it goes by itself after 20 seconds. Everyone sees where both flags are. Score to win is a fifth of the number chosen: 2, 5 or 10.
- On teams one helicopter (`copter.ts`) lands on the map's pad (`helipad`) after 30 seconds, unless the host turns it off. Hold E, Left or Right on a controller, or Fly on touch beside it to get in, and again to get out. Space and C go up and down. Its pilot keeps the gun they came with and nothing else. It is moved in `physics.ts` like a player, as the body of its pilot, and burns fuel (40 seconds) whenever it is flown off its pad. Splatting the pilot drops it for anyone to take. Each hit on the hull makes it answer slower, stray and drift more (`harm` in `physics.ts`, `HARM` and `WILD` in `rules.ts`). After 8 it flies out of control until it crashes, and after 10, or out of fuel, it has no power and sinks. It keeps 20 metres from the other side's base, and so does its paint. Splats from it don't add to the streak, and it doesn't hold the hill. Robots fight over it and shoot at it, but don't fly. Its numbers are in `rules.ts`.
- The host can make it night (`time` in `rules.ts`). Lanterns (`Kit.lantern`, `bracket`, `hang`, `post`) hang on every map and are lit only then. T, or Up on a controller, turns on a flashlight others can see, 4 takes out thermal binoculars, zooming the standard turns on its light, and the sniper's scope has night vision. What can be made out in the dark is in `night.ts`, and how it looks in `scene.ts`.
- How far a ball may stray depends on stance, speed, zoom and barrel heat (`looseOf` and `spreadOf` in `physics.ts`, numbers in `rules.ts`), and the crosshair shows it. Zoom is part of each control, so both sides agree on it.
- Balls are real and take time to arrive. The server tests them against where everyone was 0.1 seconds earlier, because that is where browsers draw them: keep `REWIND` in `match.ts` and `BEHIND` in `arena.ts` the same.
- Each browser runs its own player ahead of the server (`predict.ts`), so anything that moves a player or a ball belongs in `physics.ts`. What the two say to each other is in `protocol.ts`.
- It draws with three.js. `client.ts` loads `arena.ts` and all it imports the first time the game is opened. Nothing else may import `arena.ts`, `scene.ts` or three.js, or everyone would download them.
- Robots (`robot.ts`) play by the same physics and rules, and see, hear and turn like people. By default three join someone who is alone. They find their way with `nav.ts`, which is slow to work out, so a match does it a few milliseconds at a time and keeps it for every room. `bot.ts` is only for tests.
- Each map has a song of recorded layers (`songs/`, made by `music/paintball`). The server's clock keeps everyone at the same moment of it, and `tension.ts` decides how many layers each player hears, from the state of the match, their streak, and the enemies near them. Its weights are at the top. Other games can do the same with `record` (`shared/client/stems.ts`) and `setIntensity` (`shared/client/audio.ts`).
- Castle Creek is a large map (`isLarge` in `world.ts`): 320 by 280 m, with hills. On teams it seats 24 (`mostFor` in `rules.ts`), though a room still holds 8 people, so robots fill the rest. A surprise is only that map when there are at least 10 to play. On maps with hills, upstairs and underground are told by `lieAt`, not by height alone.
- Light is baked into each map's corners when it loads (`bake.ts`), and its shadow map is drawn once. Maps are data: see [levels](games/paintball/levels/README.md). Their pieces are in `pieces/`, made with `kit.ts`. The host's options (`SETTINGS`) are in `rules.ts`.

## Last Cage Up

<img src="games/last-cage-up/icon.svg" width="64" height="64" alt="">

Greedy prospectors mine one shared mountain. Only ore aboard the cage when it leaves is yours, and if the cage is too heavy, the heaviest cart is cut loose.

- WASD or arrows walk, dig (push into rock) and climb (push up any wall). Space rams, E throws out the cheapest ore for its weight, Q drops dynamite.
- Controller: left stick moves, A rams, B throws out ore, Y drops dynamite. Touch: drag on the left, with buttons on the right.
- Nobody is sent terrain, people, loads or ore they can't see (`sight.ts`). Sounds arrive as an eighth of the compass and one of three strengths. Spectators get the shaft, the surface and whoever is in the cage.
- Bots fill empty seats, play by the same sight, and drive for anyone who drops out or whose browser goes quiet for two seconds. Someone gone for good leaves their seat and bank to a bot. `node games/last-cage-up/sim.ts` plays whole matches of them to tune the numbers in `rules.ts`.
- Each browser digs and moves ahead of the server to hide lag (`predict.ts`), so anything that moves a miner belongs in `physics.ts`.
- The mountain is generated in `mine.ts` and drawn, cut like paper, in `scene.ts`. People, carts and ore are in `folk.ts`. The host's options (`SETTINGS`) are in `rules.ts`.

## Hung Out to Dry

<img src="games/hung-out-to-dry/icon.svg" width="64" height="64" alt="">

Biplanes over a fjord island trail clotheslines. Take laundry from the lines strung around it, cut other people's, catch what falls, and fly it all through the hoop. Most delivered wins, alone or in two teams.

- WASD or arrows steer, Shift boosts, Space fires a clothespin, Q or E rolls. I inverts up and down, T steers with the mouse (click fires, right-click boosts). Both are kept on that device.
- Controller: left stick steers, A or RT boosts, X fires, LB, RB or B rolls, Menu inverts up and down. Touch: drag on the left to steer, with Boost, Pin and Roll on the right, and a button for options.
- A wing or a pin through a line drops everything behind it. Pins pass by someone who is rolling. Crashing drops the whole line. The hoop moves every `STAY` seconds and says where to `WARN` seconds before. On a team nobody can cut their own side's lines, and what a team has delivered outlasts whoever did. Teams are always even: a robot fills the gap, even with robots off (`robotsFor`, `even`), unless one person chose to fly alone. Which team starts at which end of the row is down to luck.
- A line goes exactly the way its plane went, out to its right (`line.ts`), so browsers work it out for themselves and are only told what hangs on it. Falling laundry is sent once, as how it started (`falling`).
- Each browser runs its own plane ahead of the server (`predict.ts`), so anything that moves a plane belongs in `physics.ts`, which has the flight feel at its top. The camera's is at the top of `flight.ts`. The ground, village, bridge and lines are in `land.ts`, the same on both sides.
- It draws with three.js. Only `flight.ts`, `scene.ts`, `craft.ts` and `paint.ts` may import it, and only `client.ts` may load `flight.ts`. The palette is in `look.ts`, and the paint and ink in `paint.ts`. What it should look like is in [docs/hung-out-to-dry](docs/hung-out-to-dry/README.md). A slow machine loses resolution first, then the brush, and never the ink (`pace.ts`).
- The tutorial draws the same island, planes and laundry flat (`sketch.ts`), and flies them by the same physics. Someone watching sees whatever `director.ts` finds most interesting.
- Robots (`robot.ts`) use the same controls and see what everyone is sent. `node games/hung-out-to-dry/sim.ts` plays whole matches of them to tune the numbers in `rules.ts` and how good each skill is (`sim.ts 40 5 mixed` has all three in one sky). The host's options (`SETTINGS`) are in `rules.ts`, and its songs in `music.ts`.

## JailBreak

<img src="games/lockdown/icon.svg" width="64" height="64" alt="">

Blocky inmates work their way out of prison: farm, mine and smelt for money, buy keycards to get further in, beat the Warden, then get through town to the getaway car. Up to 8 players. Its folder and id are still `lockdown`.

- WASD moves, the mouse looks (click to lock it, or drag), click uses what you hold, right click wears armor or the disguise and eats burgers, 1-9 or the wheel pick from the hotbar, E opens the inventory, Space jumps, V switches between first person and over the shoulder.
- Controller: sticks move and look, RT or X uses, LT wears or eats, LB and RB pick, A jumps, Y opens the inventory. In a menu the stick or D-pad moves, A chooses and B closes. Touch: drag on the left to move and anywhere else to look, tap a slot to hold it, with buttons for the rest.
- Money: the Trader buys wheat (16 for $1), seeds (32 for $1), coal ($2), iron ore ($4) and iron ingots ($8), and sells a wooden pickaxe ($100, coal only) and a stone one ($200, iron too). Furnaces smelt iron ore into ingots, 4 seconds each. The Money setting multiplies what selling pays, for testing.
- Keycard 1 ($50, Chill room) opens the No Guards room, which sells Keycard 2 ($300); its door leads to Room 3, which sells Keycard 3 ($500), for the No Escape Zone. The Angry Man trades iron ingots for the aggressive sword (10) and armor (5 a piece).
- Past the red line the guards attack; they stay down once beaten. The Warden fights without them in his room, and is tougher the more people (not robots) the match starts with. Once he is down everyone gets an escape key as soon as they are up and have room for it, latecomers too. It opens the way out to the road and the town.
- In town, police on patrol chase anyone not in disguise back to the Hall (inventory kept). Clothes Carla sells the disguise ($75), Burger Bob burgers ($5, right click to eat), and Mechanic Mo car keys ($150) and gas ($50). Clicking the getaway car with both wins.
- It draws with three.js. Only `prison.ts`, `scene.ts` and `models.ts` may import it, and only `client.ts` may load `prison.ts`.
- Trades and inventory moves are a one-off number in the controls (`deal`), used only when a control is new: a repeated one must not trade again.
- Prices, yields and times are in `items.ts`; the map, the crosshair's ray (`aim`) and pathfinding in `level.ts`. Each browser moves inmates ahead of the server (`predict.ts`), so anything that moves one belongs in `physics.ts`.
