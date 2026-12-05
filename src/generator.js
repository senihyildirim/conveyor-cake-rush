// Builds a level from a seed: the orders, and stacks of layers that hold
// exactly what those orders need.
//
// The orders are baked once on paper, which gives the order the layers go
// onto the cakes in. From that comes an order to tap them in: mostly the
// same, but now and then a layer is tapped early and has to ride the belt
// until its turn (`park`, at most `hold` at once). The stacks are then piled
// up so their tops come off in exactly that order. The solver checks the
// result, because on the real belt a layer goes to whichever cake it passes
// first.

import { Board } from './board.js';
import { STANDS } from './config.js';
import { solve } from './solver.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build(spec, rng) {
  const pick = (list) => list[Math.floor(rng() * list.length)];

  // The cakes. No two layers of the same colour lie on each other.
  const [lo, hi] = spec.size;
  const orders = [];
  for (let i = 0; i < spec.orders; i++) {
    const size = lo + Math.floor(rng() * (hi - lo + 1));
    const cake = [];
    while (cake.length < size) {
      const color = pick(spec.colors);
      if (color !== cake[cake.length - 1]) cake.push(color);
    }
    orders.push(cake);
  }

  // Bake them on paper: which layer goes onto a cake when.
  const wanted = [];
  const stands = [];
  let next = 0;
  for (let s = 0; s < STANDS; s++) stands.push({ order: next < orders.length ? next++ : -1, progress: 0 });
  let current = 0;
  for (;;) {
    const open = stands.filter((stand) => stand.order >= 0);
    if (!open.length) break;
    const stand = stands[current].order >= 0 && rng() < spec.stick ? stands[current] : pick(open);
    current = stands.indexOf(stand);
    const order = orders[stand.order];
    wanted.push(order[stand.progress++]);
    if (stand.progress === order.length) {
      stand.order = next < orders.length ? next++ : -1;
      stand.progress = 0;
    }
  }

  // The order to tap them in.
  const total = wanted.length;
  const tapped = new Array(total).fill(false);
  const taps = []; // { layer, early }
  let due = 0; // the next layer a cake takes
  let parked = 0;
  while (taps.length < total) {
    while (due < total && tapped[due]) {
      due++;
      parked--;
    }
    if (due >= total) break;
    if (parked < spec.hold && rng() < spec.park) {
      const early = [];
      for (let i = due + spec.reach[0]; i <= Math.min(total - 1, due + spec.reach[1]); i++) if (!tapped[i]) early.push(i);
      if (early.length) {
        const i = pick(early);
        tapped[i] = true;
        taps.push({ layer: i, early: true });
        parked++;
        continue;
      }
    }
    tapped[due] = true;
    taps.push({ layer: due, early: false });
    due++;
  }

  // Pile the stacks up from the last tap to the first. A layer that is
  // tapped early goes on top of the one tapped after it, so it really is in
  // the way.
  if (total > spec.stacks * spec.height) throw new Error('the stacks cannot hold that many layers');
  const stacks = Array.from({ length: spec.stacks }, () => []);
  let last = null; // the stack the tap after this one comes off
  for (let i = taps.length - 1; i >= 0; i--) {
    let chosen = null;
    if (taps[i].early && last && last.length < spec.height) chosen = last;
    if (!chosen) {
      const open = stacks.filter((stack) => stack.length < spec.height);
      const weights = open.map((stack) => (spec.height - stack.length) ** 2);
      let roll = rng() * weights.reduce((sum, w) => sum + w, 0);
      chosen = open[open.length - 1];
      for (let k = 0; k < open.length; k++) {
        roll -= weights[k];
        if (roll < 0) {
          chosen = open[k];
          break;
        }
      }
    }
    chosen.push(wanted[taps[i].layer]);
    last = chosen;
  }
  if (stacks.some((stack) => !stack.length)) return null;

  return { stacks, orders, cap: spec.cap, colors: spec.colors };
}

// spec: { seed, colors, stacks, height, orders, size: [min, max], cap, stick, park, hold, reach: [min, max] }
export function generateLevel(spec) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const level = build(spec, mulberry32(spec.seed * 1009 + attempt * 7919));
    if (level && solve(new Board(level), 30000).solvable) return level;
  }
  throw new Error(`no level for seed ${spec.seed}`);
}
