# Game Night

One page to browse and pick tonight's game: **https://iskewb.github.io/game-night/**

Filter by how many people are playing and how much time you have, or press **Pick for us**. To add a game or change a link or status, edit the `GAMES` list at the top of the script in `index.html` (status: `live`, `setup` or `dev`). Card screenshots live in `shots/` (960×600 WebP) and are set with the `img` field. Each game also has an `icon` emoji (card suit and roulette pocket) and `screens` emoji (what you play on). The red velvet casino look uses the fonts in `fonts/`.

## Merchant Tides online rooms

Merchant Tides (`merchant-tides/`) saves online rooms to the Herd Mind Firebase project under `merchant-tides/games/`. The `merchant-tides` block in `merchant-tides/database.rules.json` must be added to that project's Realtime Database rules, alongside the existing `rooms`, `overclock` and `starjack` blocks. Add `?emu=localhost` to the page address to test against the Firebase emulator.

## Tongue Tied and the party kit

Tongue Tied (`tongue-tied/`) is a Taboo-style team word game for Discord nights. It is built on `kit/party.js`, a shared kit for the talking games (Firebase rooms, a `?local` test mode for several tabs of one browser, and sounds). Rooms use the Herd Mind Firebase project under `rooms/CODE`, with Herd Mind's existing rules, so no rules change is needed. Cards live in `tongue-tied/deck.js`, one per line: `WORD | five banned words | three sabotage words`. Test with `?local&fast` (15-second turns) in four tabs.

## Name Drop

Name Drop (`name-drop/`) is a three-round fishbowl-style game (talk, one word, then draw) on the same party kit and Firebase rooms as Tongue Tied. Cards live in `name-drop/deck.js`, one per line: `NAME | hint | points`. Players can also write in their own cards during the draft. Round 3 defaults to a shared sketch pad, so no cameras are needed. Test with `?local&fast` in four tabs.
