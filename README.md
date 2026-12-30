# Game Night

One page to browse and pick tonight's game: **https://iskewb.github.io/game-night/**

Filter by how many people are playing and how much time you have, or press **Pick for us**. To add a game or change a link or status, edit the `GAMES` list at the top of the script in `index.html` (status: `live`, `setup` or `dev`). Card screenshots live in `shots/` (960×600 WebP) and are set with the `img` field. Each game also has an `icon` emoji (card suit and roulette pocket) and `screens` emoji (what you play on). The red velvet casino look uses the fonts in `fonts/`.

## Downloadable games

The Windows games are listed in `DOWNLOADS` in `index.html`, with up to three 960×540 pictures each in `shots/`. Do not upload or link the game files here; they are for friends only. A friend presses **I want this one**, which copies a request to paste in Discord, and the file is sent by hand.

## Merchant Tides online rooms

The main game (`merchant-tides/index.html`) uses the party kit and the shared `rooms/CODE` rooms, so it needs no rules change. The captain whose turn it is writes the whole game state to `pub/s`; there is no host. Test with `?local` in several tabs (`&fast` shortens the away timer); `window.MT` exposes the state.

Merchant Tides: Classic (`merchant-tides/classic.html`) saves online rooms to the Herd Mind Firebase project under `merchant-tides/games/`. The `merchant-tides` block in `merchant-tides/database.rules.json` must be added to that project's Realtime Database rules, alongside the existing `rooms`, `overclock` and `starjack` blocks. Add `?emu=localhost` to the page address to test against the Firebase emulator.

## Tongue Tied and the party kit

Tongue Tied (`tongue-tied/`) is a Taboo-style team word game for Discord nights. It is built on `kit/party.js`, a shared kit for the talking games (Firebase rooms, a `?local` test mode for several tabs of one browser, and sounds). Rooms use the Herd Mind Firebase project under `rooms/CODE`, with Herd Mind's existing rules, so no rules change is needed. Cards live in `tongue-tied/deck.js`, one per line: `WORD | five banned words | three sabotage words`. Test with `?local&fast` (15-second turns) in four tabs.

## Name Drop

Name Drop (`name-drop/`) is a three-round fishbowl-style game (talk, one word, then draw) on the same party kit and Firebase rooms as Tongue Tied. Players write their own cards (any word or phrase) at the start; `name-drop/deck.js` (`NAME | hint | points`) supplies the Idea button and fills slots for anyone who doesn't lock in. Every card is worth 1 point. Round 3 defaults to a shared sketch pad, so no cameras are needed. Test with `?local&fast` in four tabs.

## Nothing to Declare

Nothing to Declare (`nothing-to-declare/`) is a bluffing card game for 3 to 6 on the party kit and the same Firebase rooms as Tongue Tied (no rules change needed). Pack a crate, claim one legal good, and get it past the inspector by talking, bribing or luck. The balance numbers (card values, deck, fines, payouts, bonuses) live in `nothing-to-declare/rules.js`, which the page and the bot sim share. `node nothing-to-declare/sim/sim.js 3000 4 '{"BAL":{"fineC":5}}'` plays bot games and prints how honest, sneaky and smuggler styles score against lazy to strict inspectors (100% = table average) and what an inspector earns per crate opened; `sim/grid.sh` sweeps several numbers. Hands and crates are stored in the room's shared data and hidden only by the page, so it relies on friends not peeking with browser tools. Test with `?local` in several tabs (`&fast` shortens the timers); `window.NTD` exposes the game state.

## Crooked Crown

Crooked Crown (`crooked-crown/`) is a trick-taking card game for 3 to 6 on the party kit and the same Firebase rooms as Tongue Tied (no rules change needed). Bid exactly how many tricks you will take (10 + 2 per trick for a hit, minus 2 per trick off), and before every hand after the first, the player in last place picks one of two twist cards. Twists, timers and scoring are constants at the top of `crooked-crown/app.js`; the host's tab runs the game. It links `tongue-tied/style.css` for the shared look. Hands and bids sit in the room's shared data and are hidden only by the page. Test with `?local` in several tabs (`&fast` shortens the timers); `window.CC` exposes the game state.


## Wildcrown

Wildcrown (`wildcrown/`) is a medieval real-time strategy game for 1 to 6, using three.js and the same Firebase rooms as Tongue Tied (no rules change needed). All the numbers are in `wildcrown/src/data.js`. The game is bundled: edit `src/`, run `tools/build.sh` (needs esbuild and three@0.170 on `NODE_PATH`), then bump `?v=` in `wildcrown/index.html`. The simulation is deterministic, so `sim.js`, `map.js` and `ai.js` must never use `Math.random`, `Date` or `Math.sin`. Only orders are sent: the host stamps them into numbered turns, and every browser runs the same steps. After a rules change also bump `VERSION` in `src/net.js`. Tests: `node test/match.mjs 1 4 hard 30` plays a bot match, `node test/balance.mjs 0 1 2 | node test/tally.mjs` runs a faction round robin, and `?local` plays online in several tabs of one browser. Icons are from game-icons.net (CC BY 3.0), credited in the game under How to play.

## Crosstown

Crosstown (`crosstown/`) is a route-building board game for 2 to 6 on the party kit and the same Firebase rooms as Tongue Tied (no rules change needed). Everyone builds tram and metro track on their own copy of one seeded 7x7 city (stations, a river, four landmarks) from the same four dice, at the same time, for 7 rounds. After each build, every player closes one empty square on a neighbour's map (roadworks). Rules, pieces, cities and scoring live in `crosstown/logic.js` with no DOM, so sims can import it; the host's tab rolls dice, checks goals and runs the clock in `crosstown/app.js`. Each player writes their own map to `pub/b/<uid>`. Test with `?local` in several tabs (`&fast` shortens the timers); `window.CT` exposes the game state, plus `autoBuild()` and `rwAny()` for scripted players.

## Delta

Delta (`delta/`) is a strategy board game for 1 to 4 on the party kit and the same Firebase rooms as Tongue Tied (no rules change needed). Computer players fill empty seats. All the rules and the numbers to tune (`BAL`) live in `delta/rules.js` with no DOM; `delta/bot.js` is the computer player; `delta/app.js` is the page. The host's tab runs the game and writes the whole state as one JSON string to `pub/game/j`. Orders are secret for real: each player publishes salted fingerprints (`pub/com/<uid>`) and opens them one slot at a time (`pub/rev/<uid>`), and the host checks them. The season cards still to come are in the shared state and hidden only by the page. `node delta/sim/sim.mjs 300 4 1 '{"farmVP":2}'` plays bot games with changed numbers and prints scores and wins by seat and city. Test with `?local` in several tabs (`&fast` shortens the clocks and the river); `window.DELTA` exposes the game state, and `DELTA.auto()` makes your next decision.

## Season Mode

`season/` keeps score across game nights. Log each finished game (or use the 🏆 Log link on a card), and a season of 4, 6 or 8 nights builds a standings race, badges, rivalries and a hall of fame. The last night is the finale (points ×2). Anyone who misses a night gets that night's lowest score as catch-up points. Scoring and badges live in `season/core.js`; game ids there match the cards by `icon`.

Data is saved to the Herd Mind Firebase project under `season/v1`. Add the `season` block from `season/database.rules.json` to that project's Realtime Database rules. Until then the page saves on the one computer that uses it and says so. Test with `?local` (several tabs, no internet).
