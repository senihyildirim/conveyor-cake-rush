# Conveyor Cake Rush

A small HTML5 puzzle demo. Two cakes are being built in the middle of a
conveyor belt, each from its order card, bottom layer first. Stacks of cake
layers wait in front of the belt. Tap a stack and its top layer rides the
belt round the cakes; when it passes a cake that needs exactly that layer
next, it hops on. Every other layer keeps riding and takes up one of the
belt's places. A finished cake gets its cherry, is served, and the stand
takes the next order. Serve every order before the belt is full of layers no
cake can use.

**Play:** https://senihyildirim.github.io/conveyor-cake-rush/

Three levels: Easy, Medium and Hard.

## Run locally

The game is plain static files with no build step. ES modules do not load from
`file://`, so start the small local server:

```
python serve.py
```

Then open http://localhost:8774.

## Handy URLs

- `?level=1` … `?level=3` starts a level directly.
- `?sim=1` shows how the tuning bots do on each level.

## How it works

The belt moves one cell every 0.2 seconds, and the rules (`src/board.js`) only
ever change on such a tick: a layer lands in the first free place to come past
its stack, and leaves the belt at the cell beside a cake. So a level plays out
the same way every time, and the hint solver (`src/solver.js`) can play ahead
on a copy of the board. The scene (`src/scene.js`) keeps the clock and shows
what the board decided.

## Tuning levels

Levels are generated from a seed (`src/generator.js`, specs in
`src/levels.js`). The generator bakes the orders once on paper, turns that
into an order to tap the layers in, with some layers tapped before their turn,
and piles the stacks up so their tops come off in that order; the solver then
checks that the level can be won on the real belt. `cap` is how many layers
the belt carries, `park` and `hold` how often and how many layers that
solution sends early. To look for other seeds:

```
node tools/tune.mjs hard 50
```

It prints, per seed, the smallest belt the level can be won with and how often
a bot that taps any stack and a colour-matching bot win. A third argument
overrides the spec, and `show` prints each level:

```
node tools/tune.mjs hard 20 '{"cap":5}' show
```

## Credits

- [three.js](https://threejs.org) (MIT), vendored in `vendor/three`.
- [Fredoka](https://fonts.google.com/specimen/Fredoka) font (OFL), vendored in `vendor/fonts`.

All models and the order cards are generated in code (`src/models.js`) and all
sounds are synthesized with WebAudio (`src/audio.js`).
