// Level tuning helper:
//   node tools/tune.mjs [easy|medium|hard|all] [seedCount] [specOverridesJson] [show|sum]
// For each seed it prints the size of the level, the smallest belt it can be
// won with, and how often simple bots win it. Seeds in src/levels.js were
// picked here. "show" also prints each level; "sum" prints only the totals.

import { generateLevel, mulberry32 } from '../src/generator.js';
import { LEVEL_SPECS } from '../src/levels.js';
import { bots, greedyWins, minCap, winRate } from '../src/sim.js';

const which = process.argv[2];
const seedCount = Number(process.argv[3] ?? 30);
const overrides = JSON.parse(process.argv[4] ?? '{}');
const mode = process.argv[5] ?? '';
const pct = (v) => `${Math.round(v * 100)}%`.padStart(4);
const letter = { pink: 'P', yellow: 'Y', purple: 'U', choco: 'C', mint: 'M', blue: 'B' };

// Stacks standing up, tops at the top, and the cakes in the order they come.
function draw(level) {
  const height = Math.max(...level.stacks.map((stack) => stack.length));
  for (let row = height - 1; row >= 0; row--) {
    console.log('     ' + level.stacks.map((stack) => (stack[row] ? letter[stack[row]] : '.')).join(' '));
  }
  console.log('     cakes (bottom to top): ' + level.orders.map((cake) => cake.map((c) => letter[c]).join('')).join(' '));
}

for (const base of LEVEL_SPECS) {
  if (which && which !== 'all' && base.id !== which) continue;
  const spec = { ...base, ...overrides };
  console.log(`\n== ${spec.id}  cakes=${spec.orders}  colors=${spec.colors.length}  belt=${spec.cap}  (current seed ${base.seed})`);
  if (mode !== 'sum') console.log('seed layers minCap | random match greedy');
  const tally = {};
  let random = 0;
  let match = 0;
  let made = 0;
  for (let seed = 1; seed <= seedCount; seed++) {
    let level;
    try {
      level = generateLevel({ ...spec, seed });
    } catch (error) {
      console.log(String(seed).padStart(4), ' ', error.message);
      continue;
    }
    const rng = mulberry32(seed);
    const least = minCap(level, 40000);
    const r = winRate(level, bots.random, rng, 300);
    const m = winRate(level, bots.match, rng, 300);
    tally[least] = (tally[least] ?? 0) + 1;
    random += r;
    match += m;
    made++;
    if (mode === 'sum') continue;
    console.log(String(seed).padStart(4), String(level.stacks.flat().length).padStart(6), String(least).padStart(6), '|', pct(r), pct(m), greedyWins(level) ? '  wins' : '  loses');
    if (mode === 'show') draw(level);
  }
  console.log(`minCap ${JSON.stringify(tally)}  random ${pct(random / made)}  match ${pct(match / made)}`);
}
