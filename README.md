# Game Night

One page to browse and pick tonight's game: **https://iskewb.github.io/game-night/**

Filter by how many people are playing and how much time you have, or press **Pick for us**. To add a game or change a link or status, edit the `GAMES` list at the top of the script in `index.html` (status: `live`, `setup` or `dev`). Card screenshots live in `shots/` (960×600 WebP) and are set with the `img` field.

## Merchant Tides online rooms

Merchant Tides (`merchant-tides/`) saves online rooms to the Herd Mind Firebase project under `merchant-tides/games/`. The `merchant-tides` block in `merchant-tides/database.rules.json` must be added to that project's Realtime Database rules, alongside the existing `rooms`, `overclock` and `starjack` blocks. Add `?emu=localhost` to the page address to test against the Firebase emulator.
