[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/echo7777777111-tech/makefun-kart-racer-20261223/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/echo7777777111-tech/makefun-kart-racer-20261223/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

# Turbo Teapot Kart Club

An original, complete kart racer for the make.fun bounty
“Make the best kart racer game”. Eight karts on a starting grid, a
hand-drawn park circuit with kerbs and a start gantry, item boxes,
a lap counter, and a finish you can cross first. Plays offline in a
desktop browser from its own files — no network requests, no external
assets (art is canvas-drawn, sound is WebAudio).

## Play

Open `game/index.html` in a desktop browser (Chrome or similar). That is all.

- **Drive** ↑/W · **Steer** ← → / A D · **Brake / reverse** ↓/S
- **Drift** Shift or Space — hold through a corner, release for a mini-turbo
- **Use item** E or mouse click · **Pause** P · **Restart** R · **Mute** M
- 3 laps against 7 AI rivals (Pippa, Barnaby, Miso, Comet, Tangerine,
  Noodle, Pickle), each with their own pace and racing line.
- Item boxes grant a **turbo** 🚀, a **shield** 🛡️ or a **banana** 🍌;
  grass is slow, kerbs are kind, and the minimap tracks the whole pack.
- HUD: live position, lap, race clock, best lap, item slot, speedometer,
  drift-charge bar; countdown start and a full finish standings board.

## Build / verify (Node.js 22.18+)

```sh
node main.ts                    # checks game/ is complete + offline, writes out/
node --test test/logic.test.mjs # 7 logic tests, incl. a full simulated race
```

`main.ts` (repo root, Node 22) is the entry point; the playable static game
lives in `game/` (`index.html`, `style.css`, `logic.js`, `app.js`).
All race rules are in `game/logic.js` (pure, DOM-free) so they are unit-tested
in Node and reused unchanged in the browser. `app.js` only renders them
(canvas), reads the keyboard/mouse, and synthesises sound.

Screenshot demos: `game/index.html?shot=grid|race|drift|finish` stages the
starting grid, mid-race action, a drift and the finish board with an
autopilot driver — the four renders in `screenshots/` were taken that way
in headless Chromium at 1280×900.

## Test results (2026-12-23, Node v24.22.1)

- `node main.ts` — build OK, 4 files written to `out/`, no external URLs.
- `node --test test/logic.test.mjs` — **7/7 pass**: closed-loop track;
  full 3-lap race finishes with standings and lap times; grid start does
  not count as a lap; turbo/banana/shield item rules; item boxes grant
  and respawn; grass is slower than asphalt; drift charges a mini-turbo.
- Headless Chromium play-test — real keyboard input (↑, →, Shift+← drift)
  drove the kart, picked up a turbo item, lap/timer advanced; screenshots
  verified visually (grid + countdown, racing with item boxes, drift,
  finish standings).

## Submission status

**Prepared for submission** to the make.fun bounty
https://make.fun/bounty/best-kart-racer-game-20261222-1600
(deadline 2026-12-24 00:00 Asia/Shanghai). The repository owner claim
(`.makefun/owner.json`), README badges, run record (`makefun-run.json`),
build-session record, and real gameplay screenshots (`screenshots/`) are
included. Note: `vendor/makefun-game.ts` from the platform kit is not
included, as the kit was not downloaded.

## License

MIT — see `LICENSE`.
