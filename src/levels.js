// The three demo levels. Each one is generated from its seed (see
// generator.js). Seeds were picked with tools/tune.mjs: a bot that taps any
// stack wins them about 100% / 45% / 5% of the time, and one that prefers a
// layer a cake takes next 100% / 90% / 45%. The belt carries 6 / 5 / 4
// layers, and the levels can be won with as few as 1 / 2 / 2 of them riding.
//
// orders: how many cakes are ordered. size: fewest and most layers of a cake.
// stacks / height: how many stacks there are and how high they may be.
// cap: how many layers the belt carries.
// stick: how strongly the built-in solution finishes one cake before the other.
// park / hold: how often that solution taps a layer before a cake wants it,
// and how many it lets ride the belt at once. reach: how many layers ahead of
// its turn such a layer is, at least and at most.

import { generateLevel } from './generator.js';

export const LEVEL_SPECS = [
  {
    id: 'easy',
    name: 'EASY',
    seed: 1,
    colors: ['pink', 'yellow', 'purple'],
    orders: 5,
    size: [2, 3],
    stacks: 4,
    height: 4,
    cap: 6,
    stick: 0.7,
    park: 0.2,
    hold: 2,
    reach: [1, 4],
    reward: 50,
  },
  {
    id: 'medium',
    name: 'MEDIUM',
    seed: 16,
    colors: ['pink', 'yellow', 'purple', 'choco'],
    orders: 7,
    size: [3, 4],
    stacks: 4,
    height: 6,
    cap: 5,
    stick: 0.5,
    park: 0.6,
    hold: 4,
    reach: [3, 10],
    reward: 100,
  },
  {
    id: 'hard',
    name: 'HARD',
    seed: 45,
    colors: ['pink', 'yellow', 'purple', 'choco', 'mint'],
    orders: 8,
    size: [3, 4],
    stacks: 5,
    height: 6,
    cap: 4,
    stick: 0.35,
    park: 0.8,
    hold: 5,
    reach: [4, 12],
    reward: 200,
  },
];

export const LEVELS = LEVEL_SPECS.map((spec) => ({ ...spec, build: () => generateLevel(spec) }));
