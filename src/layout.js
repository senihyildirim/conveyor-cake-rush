// Where things are: the belt's path, its cells, the cake stands and the
// stacks. Plain numbers only, so the rules and the node tools can use it too.
//
// The belt is a rounded rectangle round the origin. It runs clockwise seen
// from above: to the left along the bottom, up the left side, to the right
// along the top and down the right side.

import { STANDS } from './config.js';

export const BELT = {
  a: 2.55, // half width of its centre line
  b: 3.1, // half height
  r: 1.15, // corner radius
  half: 0.75, // from the centre line to the outside of the rim
  band: 0.61, // from the centre line to the edge of the moving band
};

export const CELLS = 18; // places on the belt; an even number keeps top and bottom alike

const SX = BELT.a - BELT.r;
const SY = BELT.b - BELT.r;
const ARC = (Math.PI / 2) * BELT.r;
export const PERIMETER = 4 * SX + 4 * SY + 4 * ARC;
export const CELL_PITCH = PERIMETER / CELLS;

// The point `s` units along the belt from the middle of the bottom run, and
// the direction it moves in there.
export function beltPoint(s) {
  const { a, b, r } = BELT;
  s = ((s % PERIMETER) + PERIMETER) % PERIMETER;
  if (s < SX) return { x: -s, y: -b, angle: Math.PI };
  s -= SX;
  if (s < ARC) return corner(-SX, -SY, -Math.PI / 2 - s / r);
  s -= ARC;
  if (s < 2 * SY) return { x: -a, y: -SY + s, angle: Math.PI / 2 };
  s -= 2 * SY;
  if (s < ARC) return corner(-SX, SY, Math.PI - s / r);
  s -= ARC;
  if (s < 2 * SX) return { x: -SX + s, y: b, angle: 0 };
  s -= 2 * SX;
  if (s < ARC) return corner(SX, SY, Math.PI / 2 - s / r);
  s -= ARC;
  if (s < 2 * SY) return { x: a, y: SY - s, angle: -Math.PI / 2 };
  s -= 2 * SY;
  if (s < ARC) return corner(SX, -SY, -s / r);
  s -= ARC;
  return { x: SX - s, y: -b, angle: Math.PI };
}

function corner(cx, cy, theta) {
  return { x: cx + BELT.r * Math.cos(theta), y: cy + BELT.r * Math.sin(theta), angle: theta - Math.PI / 2 };
}

// Where the middle of a cell is at the moment of a tick.
export function cellPos(cell) {
  return beltPoint(cell * CELL_PITCH);
}

function nearestCell(x, y) {
  let best = 0;
  let bestDist = Infinity;
  for (let cell = 0; cell < CELLS; cell++) {
    const p = cellPos(cell);
    const dist = Math.hypot(p.x - x, p.y - y);
    if (dist < bestDist - 1e-6) {
      bestDist = dist;
      best = cell;
    }
  }
  return best;
}

// ---------------------------------------------------------------- stands ----

export const STAND_X = 1.0;
export const STAND_Y = -0.3;

export function standPos(stand) {
  return { x: (stand - (STANDS - 1) / 2) * 2 * STAND_X, y: STAND_Y };
}

// The cells a layer can leave the belt from to reach a stand: the ones that
// pass it on the top run and on the bottom run.
export function stationCells(stand) {
  const { x } = standPos(stand);
  return [nearestCell(x, BELT.b), nearestCell(x, -BELT.b)];
}

// ---------------------------------------------------------------- stacks ----

export const STACK_Y = -(BELT.b + BELT.half) - 1.3;

export function stackPitch(count) {
  return count >= 5 ? 1.32 : 1.6;
}

export function stackX(stack, count) {
  return (stack - (count - 1) / 2) * stackPitch(count);
}

// The cell a stack's layers get onto the belt at: the nearest on the bottom run.
export function entryCell(stack, count) {
  return nearestCell(stackX(stack, count), -BELT.b - 0.6);
}
