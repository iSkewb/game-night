# Fit to Be Tied

A rubber hose cartoon boss fight for one to four players. Plain JavaScript, no build step.

- `src/world.js` rules, attacks and the host's script (all timed in beats at 160 BPM)
- `src/player.js` punching, grabbing, swinging, tying. `src/bot.js` a practice partner
- `src/ink.js`, `hero.js`, `boss.js`, `fx.js` the drawing. `src/post.js` the film look
- `src/audio.js` music stems and sounds. `src/net.js` online rooms through `../kit/party.js`
- `tools/` how the background (`bg.py`), music and sounds (`music.py`) were made, and the bot simulator (`sim.mjs PLAYERS GAMES BUTTONS SKILL`)

Address options: `?local` rooms between tabs of one browser, `?bot` the game plays itself, `?room=CODE` join link.
