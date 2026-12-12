# Moth & Moonstone — a cartographer's maze

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Sheeves-Colessor/moth-moonstone-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Sheeves-Colessor/moth-moonstone-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

You are the moth who maps the vault no one returns from. Fly five seeded
depths of lamplit maze: gather each depth's moonshards to unseal its exit
gate, keep your lantern oil fed with flasks, and dodge the wisps whose
cold hands spill your oil and steal five seconds. Your cartographer's map
inks itself in as you explore — wrong turns cost oil, so mark them in chalk.

## Play

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
node serve.ts
# then open http://localhost:8080
```

- **WASD / arrow keys** — fly; **Shift** — dash
- **Click a corridor** — chart a course there (any key takes back the wings)
- **Space** — compass pulse toward the gate (costs oil)
- **C** — chalk mark · **P** — pause · **R** — restart depth · **M** — sound

Every run is timed and counted: beat par for three stars, but the hard
limit ends the depth. No network, no libraries, no assets — canvas and
synthesised sound only.

Entered in [make.fun's best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200).
MIT licensed.
