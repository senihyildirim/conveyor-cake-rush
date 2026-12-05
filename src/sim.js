// Bots. tools/tune.mjs and the ?sim=1 page use them to pick seeds.

import { Board } from './board.js';
import { mulberry32 } from './generator.js';
import { LEVELS } from './levels.js';
import { greedyMove, solve } from './solver.js';

// Fewest places on the belt the level can be finished with.
export function minCap(level, limit = 60000) {
  for (let cap = 1; cap <= 9; cap++) {
    const result = solve(new Board({ ...level, cap }), limit);
    if (result.solvable) return cap;
    if (!result.complete) return -cap; // ran out of budget at this size
  }
  return 10;
}

// Plays a level: the bot taps, the belt runs until nothing more happens.
function play(level, choose) {
  const board = new Board(level);
  let taps = 0;
  while (board.state === 'playing' && taps < 400) {
    const moves = board.moves();
    if (!moves.length) {
      board.tick(false);
      continue;
    }
    board.tap(choose(board, moves));
    board.settle();
    taps++;
  }
  return { won: board.state === 'won', taps };
}

export const bots = {
  // Taps any stack.
  random: (rng) => (board, moves) => moves[Math.floor(rng() * moves.length)],
  // Taps a stack whose top layer a cake takes next, if there is one.
  match: (rng) => (board, moves) => {
    const needs = board.stands.map((_, stand) => board.need(stand));
    const wanted = moves.filter((stack) => needs.includes(board.top(stack)));
    const pool = wanted.length ? wanted : moves;
    return pool[Math.floor(rng() * pool.length)];
  },
  greedy: () => (board) => greedyMove(board),
};

export function winRate(level, makeBot, rng, trials = 400) {
  let wins = 0;
  for (let i = 0; i < trials; i++) if (play(level, makeBot(rng)).won) wins++;
  return wins / trials;
}

export function greedyWins(level) {
  return play(level, bots.greedy()).won;
}

// ?sim=1: one row per level with how hard the bots find it.
export function renderReport(target) {
  const pct = (v) => `${Math.round(v * 100)}%`;
  const rows = LEVELS.map((spec) => {
    const level = spec.build();
    const rng = mulberry32(spec.seed);
    return [
      spec.name,
      level.orders.length,
      level.stacks.flat().length,
      minCap(level),
      new Board(level).cap,
      pct(winRate(level, bots.random, rng)),
      pct(winRate(level, bots.match, rng)),
      greedyWins(level) ? 'wins' : 'loses',
    ];
  });
  const head = ['Level', 'Cakes', 'Layers', 'Smallest belt that works', 'Belt', 'Random taps win', 'Colour-matching taps win', 'Greedy bot'];
  const table = document.createElement('table');
  const line = (cells, tag) => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
  table.innerHTML = line(head, 'th') + rows.map((r) => line(r, 'td')).join('');
  target.replaceChildren(table);
}
