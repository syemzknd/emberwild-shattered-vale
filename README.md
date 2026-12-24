# Emberwild — The Shattered Vale

[![make.fun bounty](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/syemzknd/emberwild-shattered-vale/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/syemzknd/emberwild-shattered-vale/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)

An original open-world adventure for the desktop browser, built for the
[make.fun open world game bounty](https://make.fun/bounty/best-open-world-game-20261224-0000).
It plays offline from its own static files: every sprite is drawn in code on a
canvas and every sound is synthesized live with WebAudio. No external assets,
no build step, no network requests.

![The village](screenshots/01-village.jpg)

## The story

The great Ember Beacon has shattered, scattering eight burning shards across
the vale. Shadow wisps drift through the pines. You are Wren, the Emberkeeper:
talk with Elder Maren, gather the shards from snowfield, ruins, lakeshore and
desert, drive back the wisps, and relight the beacon.

## Play

Serve the folder with any static server and open `game/index.html`:

```bash
python3 -m http.server 8080
# then visit http://localhost:8080/game/index.html
```

Node 22.18 or later can also run the hand-in program, which copies `game/` and
`screenshots/` to an output folder and writes the dossier the judge reads:

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## What's in the vale

- **A real open world** — 4800×3600, five biomes (snowfield, pine forest,
  grassland, desert, lake and river), a village, ancient ruins, a bridge, and
  dirt routes joining every landmark, all grown from seeded noise so every
  run crosses the same world.
- **A full quest line** — five villagers with dialogue and hints, eight ember
  shards to recover, shadow wisps to scatter, and the Beacon to relight.
  Win and lose screens included.
- **A living sky** — a six-minute day/night cycle with dawn and dusk gold,
  stars, fireflies and lit windows; weather turns between clear, rain and
  fog; birdsong by day, wind that rises with the rain.
- **Combat and progression** — mouse-aimed ember-blade swings, a dodge dash,
  stamina, knockback, damage numbers, wisp AI that hunts harder at night,
  XP and levels, healing herbs and coins.
- **HUD and minimap** — quest tracker, clock and weather, and a live map with
  shard glints and a pulsing goal ring.

## Controls

| Key | Action |
|---|---|
| `W A S D` / Arrows | Move |
| `Shift` | Run (drains stamina) |
| `E` | Talk / interact / relight |
| `Space` / Mouse click | Swing ember blade (aims at cursor) |
| `F` | Dodge dash |
| `Esc` / `P` | Pause |
| `M` | Mute |

## Screenshots

| | |
|---|---|
| ![Village](screenshots/01-village.jpg) | ![Beacon at dusk](screenshots/02-beacon.jpg) |
| ![Lake in the rain](screenshots/03-lake.jpg) | ![Ruins in fog](screenshots/04-ruins.jpg) |

## How it's built

- `game/index.html` — page shell, HUD and overlays.
- `game/src/world.js` — seeded world generation: biomes, routes, landmarks,
  villagers, shards and wisp spawns.
- `game/src/render.js` — terrain painting, depth-sorted entities, day/night
  lighting, weather, and the minimap.
- `game/src/main.js` — game state, input, quest line, combat and the loop.
- `game/src/audio.js` — the synthesized sound bank.
- `game/src/rng.js` — deterministic randomness and value noise.
- `main.ts` — the hand-in program; `vendor/makefun-game.ts` is the kit's
  dossier library, copied unchanged.
- Built-in self-test: open `game/index.html?test=1` and read the result in
  the page title; `game/index.html?shot=village|beacon|lake|ruins` stages the
  scenes the screenshots were taken from.

## License

MIT — see `LICENSE`. All art, text and audio are generated in code; no
third-party or copyrighted assets are used.
