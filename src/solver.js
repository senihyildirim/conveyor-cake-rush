// Looks ahead for the hints and the level generator. It plays the way a
// patient player would: tap a stack, let the belt run until nothing more
// happens, tap again.

function search(board, memo, budget) {
  if (board.state === 'won') return true;
  if (board.state === 'lost') return false;
  const key = board.key();
  const known = memo.get(key);
  if (known !== undefined) return known >= 0;
  if (budget.left-- <= 0) {
    budget.spent = true;
    return false;
  }
  const options = [];
  for (const stack of board.moves()) {
    const next = board.clone();
    next.tap(stack);
    next.settle();
    if (next.state !== 'lost') options.push({ stack, next });
  }
  options.sort((a, b) => a.next.count - b.next.count || a.next.ordersLeft() - b.next.ordersLeft());
  for (const option of options) {
    if (search(option.next, memo, budget)) {
      memo.set(key, option.stack);
      return true;
    }
    if (budget.spent) return false; // unfinished search: do not record a verdict
  }
  memo.set(key, -1);
  return false;
}

// Is there an order of taps from this position that serves every cake?
// Returns { solvable, move, complete } where move is the stack to tap first.
export function solve(board, limit = 60000) {
  const start = board.clone();
  start.settle();
  const memo = new Map();
  const budget = { left: limit, spent: false };
  const solvable = search(start, memo, budget);
  return { solvable, move: solvable ? memo.get(start.key()) ?? -1 : -1, complete: !budget.spent };
}

// The tap that leaves the fewest layers riding the belt.
export function greedyMove(board) {
  let best = -1;
  let bestScore = Infinity;
  for (const stack of board.moves()) {
    const next = board.clone();
    next.tap(stack);
    next.settle();
    const score = next.count * 100 + next.ordersLeft() * 10 + (next.state === 'lost' ? 1e6 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = stack;
    }
  }
  return best;
}

// Hint: a tap that keeps the level winnable, or the least bad one. -1 when
// there is nothing to tap.
export function bestMove(board, limit = 6000) {
  if (!board.moves().length) return -1;
  const { solvable, move } = solve(board, limit);
  return solvable && move >= 0 ? move : greedyMove(board);
}
