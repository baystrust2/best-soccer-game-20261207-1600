# best-soccer-game-20261207-1600

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/baystrust2/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/baystrust2/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Lantern Yard Soccer — a complete, original five-a-side soccer game that plays offline in a desktop browser from its own static files. Ember Rovers vs Tide United under the floodlights: full match flow (kick-off, goals, half-time, full-time, restarts), AI teammates and opponents, a diving goalkeeper, passing, charged shooting, stamina and sprinting, throw-ins, corners and goal kicks, a living crowd, and synthesised whistle, kick and crowd sound. Pick a difficulty (Amateur / Pro / Legend) and a match length (3 or 6 minutes), then take the pitch.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Play with keyboard and mouse: WASD or arrows to move, Shift to sprint, X to pass, hold Space to charge a shot, Q to switch player, click the pitch to pass toward a spot, P to pause, M to mute, R to restart after full-time.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with `buildDossier` from `vendor/makefun-game.ts`:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=zjeq8z4z&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
